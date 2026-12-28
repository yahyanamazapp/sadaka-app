'use strict';

const path = require('node:path');
const express = require('express');

const { validateAddress } = require('./validate');
const { SETTLEMENTS, findSettlement } = require('./settlements');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_POSTS = 15;
const WINDOW_MS = 10 * 60 * 1000;

function contentSecurityPolicy() {
  return [
    "default-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "img-src 'self' data:",
    "style-src 'self'",
    "script-src 'self'",
    "connect-src 'self'",
    "font-src 'self'",
  ].join('; ');
}

function rateLimiter({ max = MAX_POSTS, windowMs = WINDOW_MS } = {}) {
  const hits = new Map();
  return function limit(req, res, next) {
    const now = Date.now();
    const key = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
    const recent = (hits.get(key) || []).filter((time) => now - time < windowMs);

    if (recent.length >= max) {
      const retryAfter = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        message: 'Слишком много адресов за короткое время. Попробуйте через несколько минут.',
      });
    }

    recent.push(now);
    hits.set(key, recent);

    if (hits.size > 5000) {
      for (const [ip, times] of hits) {
        if (!times.length || now - times[times.length - 1] > windowMs) hits.delete(ip);
      }
    }
    return next();
  };
}

function createApp({ store, storage }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', contentSecurityPolicy());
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

  app.use(express.json({ limit: '24kb' }));

  app.get('/healthz', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, storage: storage.mode });
  });

  app.get('/api/addresses', async (req, res, next) => {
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

  const limitPosts = rateLimiter();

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
