'use strict';

const path = require('node:path');
const express = require('express');

const { validateAddress } = require('./validate');
const { SETTLEMENTS, findSettlement } = require('./settlements');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_SITE_REQUESTS = 300;
const SITE_WINDOW_MS = 60 * 1000;
const MAX_API_READS = 120;
const API_WINDOW_MS = 60 * 1000;
const MAX_POSTS = 15;
const WINDOW_MS = 10 * 60 * 1000;
const METRIKA_ORIGINS = 'https://mc.yandex.ru https://mc.yandex.com';

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeMetrikaId(value) {
  const id = String(value || '').trim();
  return /^\d{1,12}$/.test(id) ? id : '';
}

function contentSecurityPolicy({ metrika = false } = {}) {
  const yandex = metrika ? ` ${METRIKA_ORIGINS}` : '';
  const directives = [
    "default-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    `img-src 'self' data:${yandex}`,
    "style-src 'self'",
    `script-src 'self'${yandex}`,
    `connect-src 'self'${yandex}`,
    "font-src 'self'",
  ];
  if (metrika) directives.push(`frame-src 'self' ${METRIKA_ORIGINS}`);
  return directives.join('; ');
}

function rateLimiter({
  max = MAX_POSTS,
  windowMs = WINDOW_MS,
  message = 'Слишком много адресов за короткое время. Попробуйте через несколько минут.',
} = {}) {
  const hits = new Map();
  return function limit(req, res, next) {
    const now = Date.now();
    const key = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
    const recent = (hits.get(key) || []).filter((time) => now - time < windowMs);

    if (recent.length >= max) {
      const retryAfter = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({ message });
    }

    recent.push(now);
    hits.set(key, recent);

    if (hits.size > 5000) {
      for (const [ip, times] of hits) {
        if (!times.length || now - times[times.length - 1] > windowMs) hits.delete(ip);
      }
      while (hits.size > 10000) {
        const oldest = hits.keys().next().value;
        if (oldest === undefined) break;
        hits.delete(oldest);
      }
    }
    return next();
  };
}

function createApp({ store, storage, env = process.env }) {
  const metrikaId = normalizeMetrikaId(env.YANDEX_METRIKA_ID);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const limitSite = rateLimiter({
    max: positiveInt(env.RATE_LIMIT_SITE, MAX_SITE_REQUESTS),
    windowMs: SITE_WINDOW_MS,
    message: 'Слишком много запросов к сайту. Попробуйте чуть позже.',
  });
  const limitApiReads = rateLimiter({
    max: positiveInt(env.RATE_LIMIT_API, MAX_API_READS),
    windowMs: API_WINDOW_MS,
    message: 'Слишком много запросов к сайту. Попробуйте через минуту.',
  });
  const limitPosts = rateLimiter({
    max: positiveInt(env.RATE_LIMIT_POSTS, MAX_POSTS),
    windowMs: WINDOW_MS,
  });

  app.use((req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      contentSecurityPolicy({ metrika: Boolean(metrikaId) }),
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(limitSite);
  app.use(express.json({ limit: '24kb' }));

  app.get('/healthz', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, storage: storage.mode });
  });

  app.get('/metrika-config.js', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/javascript').send(
      `window.SADAKA_METRIKA_ID = ${JSON.stringify(metrikaId)};\n`,
    );
  });

  app.get('/api/addresses', limitApiReads, async (req, res, next) => {
    try {
      const addresses = await store.list();
      res.json({
        addresses,
        settlements: SETTLEMENTS,
        storage: { mode: storage.mode, persistent: storage.persistent },
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/addresses', limitPosts, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { data, errors } = validateAddress(body);

      if (Object.keys(errors).length > 0) {
        return res.status(400).json({
          message: 'Проверьте выделенные поля.',
          errors,
        });
      }

      // Ловушка для ботов: поле скрыто от людей. Ответ как у успешной отправки.
      if (typeof body.website === 'string' && body.website.trim() !== '') {
        return res.status(201).json({
          address: {
            ...data,
            id: '00000000-0000-4000-8000-000000000000',
            isDemo: false,
            createdAt: new Date().toISOString(),
          },
        });
      }

      // Если такой город уже есть в адресах или в справочнике Ингушетии,
      // используем его написание, чтобы не плодить дубли в другом регистре.
      const existing = await store.list();
      const cityKey = data.city.toLocaleLowerCase('ru-RU');
      const knownCity = existing.find(
        (item) => item.city.toLocaleLowerCase('ru-RU') === cityKey,
      );
      const knownSettlement = findSettlement(data.city);
      if (knownCity) data.city = knownCity.city;
      else if (knownSettlement) data.city = knownSettlement.name;

      const address = await store.add(data);
      return res.status(201).json({ address });
    } catch (error) {
      return next(error);
    }
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ message: 'Не найдено.' });
  });

  app.use(
    express.static(PUBLIC_DIR, {
      index: 'index.html',
      etag: true,
      setHeaders(res) {
        res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  app.use((req, res) => {
    res.status(404).type('text/plain; charset=utf-8').send('Страница не найдена');
  });

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    if (error && error.type === 'entity.too.large') {
      return res.status(413).json({ message: 'Слишком большой запрос.' });
    }
    if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
      return res.status(400).json({ message: 'Некорректный формат данных.' });
    }

    console.error(`[sadaka] ${req.method} ${req.originalUrl}: ${error && error.stack ? error.stack : error}`);

    if (req.originalUrl.startsWith('/api/')) {
      return res.status(500).json({
        message: 'Не удалось сохранить адрес. Попробуйте ещё раз чуть позже.',
      });
    }
    return res.status(500).type('text/plain; charset=utf-8').send('Ошибка сервера');
  });

  return app;
}

module.exports = { createApp };
