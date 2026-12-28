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
    city: 'Грозный',
    address: 'ул. Мира, 15',
    who: 'Семья с детьми',
    category: 'food',
    description: 'Нужны продукты на неделю для семьи.',
    contact: '',
    consent: true,
    ...overrides,
  };
}

test('GET /api/addresses отдаёт демо-адреса и сведения о хранилище', async () => {
  const response = await fetch(`${baseUrl}/api/addresses`);
  assert.equal(response.status, 200);
  const csp = response.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');

  const data = await response.json();
  assert.equal(data.storage.mode, 'file');
  assert.equal(data.storage.persistent, false);
  assert.equal(data.addresses.length, 6);
  assert.ok(data.addresses.every((item) => item.isDemo === true));

  const counts = {};
  for (const item of data.addresses) counts[item.city] = (counts[item.city] || 0) + 1;
  assert.deepEqual(counts, { Грозный: 3, Махачкала: 2, Казань: 1 });
  const categories = new Set(data.addresses.map((item) => item.category));
  assert.deepEqual(
    [...categories].sort(),
    ['clothing', 'food', 'housing', 'medicine', 'other'],
  );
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

test('POST /api/addresses добавляет адрес в существующий город и отдаёт его первым', async () => {
  const before = await getAddresses();
  const response = await postAddress(
    validPayload({ city: 'грозный', address: 'ул. Мира, 15', contact: '' }),
  );
  assert.equal(response.status, 201);
  const { address } = await response.json();
  assert.ok(address.id);
  assert.equal(address.city, 'Грозный');
  assert.equal(address.isDemo, false);
  assert.equal(address.contact, '');
  assert.equal(address.category, 'food');

  const afterData = await getAddresses();
  assert.equal(afterData.addresses.length, before.addresses.length + 1);
  assert.equal(afterData.addresses[0].id, address.id);
  assert.equal(afterData.addresses[0].isDemo, false);
  assert.equal(afterData.addresses[0].city, 'Грозный');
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
  assert.ok(realCount >= 2);

  const reopened = new FileStore({ filePath, seed: true });
  await reopened.init();
  const list = await reopened.list();
  assert.equal(list.length, before.addresses.length);
  assert.ok(list.some((item) => item.city === 'Нальчик'));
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
  assert.doesNotMatch(html, /style="/);

  const script = await fetch(`${baseUrl}/app.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type') || '', /javascript/);

  const styles = await fetch(`${baseUrl}/styles.css`);
  assert.equal(styles.status, 200);
  assert.match(styles.headers.get('content-type') || '', /text\/css/);

  const missingPage = await fetch(`${baseUrl}/no-such-page`);
  assert.equal(missingPage.status, 404);
});
