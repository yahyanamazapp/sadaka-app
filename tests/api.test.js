'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { createApp } = require('../server/app');
const { FileStore } = require('../server/store');

let dataDir;
let filePath;
let store;
let server;
let baseUrl;

const INGUSH_CITIES = ['Карабулак', 'Магас', 'Малгобек', 'Назрань', 'Сунжа'];

before(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sadaka-api-'));
  filePath = path.join(dataDir, 'addresses.json');
  store = new FileStore({ filePath, seed: true });
  await store.init();
  const app = createApp({ store, storage: { mode: 'file', persistent: false } });
  server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(dataDir, { recursive: true, force: true });
});

async function getAddresses() {
  const response = await fetch(`${baseUrl}/api/addresses`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /application\/json/);
  return response.json();
}

async function postAddress(payload) {
  return fetch(`${baseUrl}/api/addresses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

function validPayload(overrides = {}) {
  return {
    city: 'Назрань',
    address: 'ул. Мира, 15',
    who: 'Семья с детьми',
    category: 'food',
    description: 'Нужны продукты на неделю для семьи.',
    contact: '',
    consent: true,
    ...overrides,
  };
}

test('GET /api/addresses отдаёт демо-адреса, справочник Ингушетии и сведения о хранилище', async () => {
  const response = await fetch(`${baseUrl}/api/addresses`);
  assert.equal(response.status, 200);
  const csp = response.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');

  const data = await response.json();
  assert.equal(data.storage.mode, 'file');
  assert.equal(data.storage.persistent, false);
  assert.equal(data.addresses.length, 9);
  assert.ok(data.addresses.every((item) => item.isDemo === true));

  const counts = {};
  for (const item of data.addresses) counts[item.city] = (counts[item.city] || 0) + 1;
  assert.deepEqual(counts, {
    Назрань: 3,
    Сунжа: 1,
    Магас: 1,
    Карабулак: 1,
    Малгобек: 1,
    Экажево: 1,
    Джейрах: 1,
  });

  const categories = new Set(data.addresses.map((item) => item.category));
  assert.deepEqual(
    [...categories].sort(),
    ['clothing', 'food', 'housing', 'medicine', 'other'],
  );

  // Справочник: 5 городов и 117 сельских населённых пунктов Ингушетии.
  assert.ok(Array.isArray(data.settlements));
  assert.equal(data.settlements.length, 122);
  const names = data.settlements.map((item) => item.name);
  assert.equal(new Set(names).size, 122);
  const types = data.settlements.reduce((acc, item) => {
    acc[item.type] = (acc[item.type] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(types, { city: 5, village: 114, stanitsa: 3 });

  for (const city of INGUSH_CITIES) {
    assert.ok(data.settlements.some((item) => item.name === city && item.type === 'city'), city);
  }
  for (const name of [
    'Джейрах',
    'Экажево',
    'Вознесенская',
    'Али-Юрт',
    'Гейрбек-Юрт',
    'Новый Редант',
    'Нижние Ачалуки',
    'Яндаре',
    'Нестеровская',
    'Троицкая',
    'Фуртоуг',
  ]) {
    assert.ok(names.includes(name), `в справочнике нет населённого пункта ${name}`);
  }
});

test('POST /api/addresses проверяет обязательные поля', async () => {
  const response = await postAddress({});
  assert.equal(response.status, 400);
  const data = await response.json();
  for (const field of ['city', 'address', 'who', 'category', 'description', 'consent']) {
    assert.equal(typeof data.errors[field], 'string', `нет ошибки для поля ${field}`);
  }
  assert.equal(data.errors.contact, undefined);

  const shortResponse = await postAddress(
    validPayload({ category: 'unknown', description: 'мало', consent: false }),
  );
  assert.equal(shortResponse.status, 400);
  const shortData = await shortResponse.json();
  assert.ok(shortData.errors.category);
  assert.ok(shortData.errors.description);
  assert.ok(shortData.errors.consent);
});

test('POST /api/addresses добавляет адрес в Назрань и отдаёт его первым', async () => {
  const before = await getAddresses();
  const response = await postAddress(
    validPayload({ city: 'назрань', address: 'ул. Мира, 15', contact: '' }),
  );
  assert.equal(response.status, 201);
  const { address } = await response.json();
  assert.ok(address.id);
  assert.equal(address.city, 'Назрань');
  assert.equal(address.isDemo, false);
  assert.equal(address.contact, '');
  assert.equal(address.category, 'food');

  const afterData = await getAddresses();
  assert.equal(afterData.addresses.length, before.addresses.length + 1);
  assert.equal(afterData.addresses[0].id, address.id);
  assert.equal(afterData.addresses[0].isDemo, false);
  assert.equal(afterData.addresses[0].city, 'Назрань');
});

test('POST /api/addresses создаёт новый город, сохраняет контакт и произвольный текст', async () => {
  const description = '<script>alert(1)</script> Нужна помощь с переездом.';
  const response = await postAddress(
    validPayload({
      city: 'нальчик',
      address: 'ул. Толстого, 5',
      who: 'Пожилой человек',
      category: 'other',
      description,
      contact: '+7 (999) 111-22-33',
    }),
  );
  assert.equal(response.status, 201);
  const { address } = await response.json();
  assert.equal(address.city, 'Нальчик');
  assert.equal(address.description, description);
  assert.equal(address.contact, '+7 (999) 111-22-33');

  const data = await getAddresses();
  const found = data.addresses.find((item) => item.id === address.id);
  assert.ok(found);
  assert.equal(found.city, 'Нальчик');
  const cities = new Set(data.addresses.map((item) => item.city));
  assert.ok(cities.has('Нальчик'));
});

test('новое название села из справочника приводится к официальному написанию', async () => {
  const response = await postAddress(
    validPayload({
      city: 'али-юрт',
      address: 'ул. Школьная, 3',
      who: 'Семья с детьми',
      category: 'clothing',
      description: 'Нужна детская одежда для двоих детей.',
      contact: '',
    }),
  );
  assert.equal(response.status, 201);
  const { address } = await response.json();
  assert.equal(address.city, 'Али-Юрт');
  assert.equal(address.isDemo, false);

  const data = await getAddresses();
  const inCity = data.addresses.filter((item) => item.city === 'Али-Юрт');
  assert.equal(inCity.length, 1);
  assert.equal(inCity[0].address, 'ул. Школьная, 3');
  assert.equal(data.addresses.some((item) => item.city === 'али-юрт'), false);
});

test('ловушка для ботов не сохраняет адрес', async () => {
  const before = await getAddresses();
  const response = await postAddress(validPayload({ website: 'https://spam.example' }));
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.address.id, '00000000-0000-4000-8000-000000000000');
  const afterData = await getAddresses();
  assert.equal(afterData.addresses.length, before.addresses.length);
});

test('адреса сохраняются в файле и переживают повторное открытие хранилища', async () => {
  const before = await getAddresses();
  const realCount = before.addresses.filter((item) => !item.isDemo).length;
  assert.ok(realCount >= 3);

  const reopened = new FileStore({ filePath, seed: true });
  await reopened.init();
  const list = await reopened.list();
  assert.equal(list.length, before.addresses.length);
  assert.ok(list.some((item) => item.city === 'Нальчик'));
  assert.ok(list.some((item) => item.city === 'Али-Юрт'));
  assert.ok(list.some((item) => item.address === 'ул. Толстого, 5'));
  assert.equal(list[0].isDemo, false);
});

test('слишком длинные поля отклоняются, служебные адреса отвечают корректно', async () => {
  const longResponse = await postAddress(validPayload({ address: 'а'.repeat(161) }));
  assert.equal(longResponse.status, 400);
  const longData = await longResponse.json();
  assert.ok(longData.errors.address);

  const badJson = await fetch(`${baseUrl}/api/addresses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not-json',
  });
  assert.equal(badJson.status, 400);
  assert.equal(typeof (await badJson.json()).message, 'string');

  const missing = await fetch(`${baseUrl}/api/unknown`);
  assert.equal(missing.status, 404);
  assert.equal(typeof (await missing.json()).message, 'string');

  const health = await fetch(`${baseUrl}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, storage: 'file' });
});

test('статика отдаётся с корректными типами и заголовками', async () => {
  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type') || '', /text\/html/);
  const html = await page.text();
  assert.match(html, /<html lang="ru"/);
  assert.match(html, /Садака — помощь рядом/);
  assert.match(html, /id="add-form"/);
  assert.match(html, /id="city-dialog"/);
  assert.match(html, /id="scroll-top"/);
  assert.match(html, /Города и сёла/);
  assert.match(html, /Помощь Безликим/);
  assert.match(html, /href="https:\/\/bezlikie\.com\/"/);
  assert.match(html, /rel="canonical" href="https:\/\/yahyanamazapp\.github\.io\/sadaka-app\/"/);
  assert.match(html, /type="application\/ld\+json"/);
  assert.match(html, /property="og:site_name"/);
  assert.doesNotMatch(html, /style="/);

  const robots = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robots.status, 200);
  const robotsText = await robots.text();
  assert.match(robotsText, /Allow: \//);
  assert.match(robotsText, /Sitemap: https:\/\/yahyanamazapp\.github\.io\/sadaka-app\/sitemap\.xml/);

  const sitemap = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(sitemap.status, 200);
  const sitemapText = await sitemap.text();
  assert.match(sitemapText, /<loc>https:\/\/yahyanamazapp\.github\.io\/sadaka-app\/<\/loc>/);
  assert.match(sitemapText, /help\.html/);

  const script = await fetch(`${baseUrl}/app.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type') || '', /javascript/);

  const styles = await fetch(`${baseUrl}/styles.css`);
  assert.equal(styles.status, 200);
  assert.match(styles.headers.get('content-type') || '', /text\/css/);

  const missingPage = await fetch(`${baseUrl}/no-such-page`);
  assert.equal(missingPage.status, 404);
});

test('ограничение частоты запросов защищает сайт и API от нагрузки', async () => {
  const listen = (app) =>
    new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
  const fakeStore = {
    list: async () => [],
    add: async (data) => ({ id: 'fake-id', ...data }),
  };
  const storage = { mode: 'file', persistent: false };

  const siteServer = await listen(
    createApp({
      store: fakeStore,
      storage,
      env: {
        RATE_LIMIT_SITE: '3',
        RATE_LIMIT_API: '100',
        RATE_LIMIT_POSTS: '100',
      },
    }),
  );
  const apiServer = await listen(
    createApp({
      store: fakeStore,
      storage,
      env: {
        RATE_LIMIT_SITE: '100',
        RATE_LIMIT_API: '2',
        RATE_LIMIT_POSTS: '100',
      },
    }),
  );
  const postServer = await listen(
    createApp({
      store: fakeStore,
      storage,
      env: {
        RATE_LIMIT_SITE: '100',
        RATE_LIMIT_API: '100',
        RATE_LIMIT_POSTS: '2',
      },
    }),
  );
  try {
    const siteBase = `http://127.0.0.1:${siteServer.address().port}`;
    for (let index = 0; index < 3; index += 1) {
      const response = await fetch(`${siteBase}/healthz`);
      assert.equal(response.status, 200);
    }
    const siteLimited = await fetch(`${siteBase}/healthz`);
    assert.equal(siteLimited.status, 429);
    assert.match(siteLimited.headers.get('retry-after') || '', /^\d+$/);
    assert.match((await siteLimited.json()).message, /Слишком много запросов/);

    const apiBase = `http://127.0.0.1:${apiServer.address().port}`;
    for (let index = 0; index < 2; index += 1) {
      const response = await fetch(`${apiBase}/api/addresses`);
      assert.equal(response.status, 200);
    }
    const apiLimited = await fetch(`${apiBase}/api/addresses`);
    assert.equal(apiLimited.status, 429);
    assert.match(apiLimited.headers.get('retry-after') || '', /^\d+$/);
    assert.match((await apiLimited.json()).message, /Слишком много запросов/);

    const postBase = `http://127.0.0.1:${postServer.address().port}`;
    for (let index = 0; index < 2; index += 1) {
      const response = await fetch(`${postBase}/api/addresses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(response.status, 400);
    }
    const postLimited = await fetch(`${postBase}/api/addresses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(postLimited.status, 429);
    assert.match(postLimited.headers.get('retry-after') || '', /^\d+$/);
    assert.match((await postLimited.json()).message, /Слишком много адресов/);
  } finally {
    await new Promise((resolve) => siteServer.close(resolve));
    await new Promise((resolve) => apiServer.close(resolve));
    await new Promise((resolve) => postServer.close(resolve));
  }
});

test('SQL счётчика посещений ограничивает частоту по IP', async () => {
  const sql = await fs.readFile(path.join(__dirname, '..', 'supabase', 'visits.sql'), 'utf8');
  assert.match(sql, /create table if not exists public\.site_visit_rate/);
  assert.match(sql, /current_setting\('request\.headers', true\)/);
  assert.match(sql, /md5\(v_ip/);
  assert.match(sql, /v_hits > 5/);
  assert.match(sql, /interval '10 minutes'/);
});

test('Яндекс Метрика подключается по номеру из окружения и разрешена в CSP', async () => {
  const listen = (app) =>
    new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
  const plainServer = await listen(
    createApp({
      store,
      storage: { mode: 'file', persistent: false },
      env: {},
    }),
  );
  const metrikaServer = await listen(
    createApp({
      store,
      storage: { mode: 'file', persistent: false },
      env: { YANDEX_METRIKA_ID: '12345678' },
    }),
  );
  try {
    const plainBase = `http://127.0.0.1:${plainServer.address().port}`;
    const metrikaBase = `http://127.0.0.1:${metrikaServer.address().port}`;

    const plainConfig = await fetch(`${plainBase}/metrika-config.js`);
    assert.equal(plainConfig.status, 200);
    assert.match(plainConfig.headers.get('content-type') || '', /javascript/);
    assert.equal(await plainConfig.text(), 'window.SADAKA_METRIKA_ID = "";\n');
    const plainHome = await fetch(`${plainBase}/`);
    const plainCsp = plainHome.headers.get('content-security-policy') || '';
    assert.doesNotMatch(plainCsp, /mc\.yandex\.ru/);
    await plainHome.text();

    const config = await fetch(`${metrikaBase}/metrika-config.js`);
    assert.equal(config.status, 200);
    assert.match(config.headers.get('content-type') || '', /javascript/);
    assert.equal(await config.text(), 'window.SADAKA_METRIKA_ID = "12345678";\n');
    const home = await fetch(`${metrikaBase}/`);
    const csp = home.headers.get('content-security-policy') || '';
    await home.text();
    for (const directive of ['script-src', 'img-src', 'connect-src', 'frame-src']) {
      const line = csp.split('; ').find((part) => part.startsWith(`${directive} `));
      assert.ok(line, `нет директивы ${directive}`);
      assert.match(line, /https:\/\/mc\.yandex\.ru/);
      assert.match(line, /https:\/\/mc\.yandex\.com/);
    }
  } finally {
    await new Promise((resolve) => plainServer.close(resolve));
    await new Promise((resolve) => metrikaServer.close(resolve));
  }
});
