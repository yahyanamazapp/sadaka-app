'use strict';

const { test, expect } = require('@playwright/test');

const SUPABASE_URL = 'https://demo-project.supabase.co';

function corsHeaders(request) {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': request.headers()['access-control-request-headers'] || '*',
  };
}

function makeSupabaseMock(initialRows, options = {}) {
  if (options.fail === undefined) options.fail = false;
  let rows = initialRows.map((row) => ({ ...row }));
  const reports = new Map();
  const posted = [];
  const rpcCalls = [];

  async function handleRest(route) {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders(request) });
      return;
    }
    if (options.fail) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ message: 'Service unavailable' }),
      });
      return;
    }

    const json = (status, body) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body),
      });

    const pathname = new URL(request.url()).pathname;
    if (pathname.endsWith('/rpc/record_visit')) {
      const body = JSON.parse(request.postData() || '{}');
      rpcCalls.push({ name: 'record_visit', body });
      return json(200, true);
    }
    if (pathname.endsWith('/rpc/set_address_help_done')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'set_address_help_done', body });
      const row = rows.find((item) => item.id === body.p_address_id);
      if (!row) return json(200, false);
      row.help_done = Boolean(body.p_done);
      return json(200, true);
    }
    if (pathname.endsWith('/rpc/report_address')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'report_address', body });
      const row = rows.find((item) => item.id === body.p_address_id);
      if (!row) return json(200, { ok: false, error: 'not_found' });
      if (!reports.has(row.id)) reports.set(row.id, new Set());
      const devices = reports.get(row.id);
      if (devices.has(body.p_device_id)) {
        return json(200, { ok: true, already: true, hidden: false, reports: 0 });
      }
      devices.add(body.p_device_id);
      const count = devices.size;
      const hidden = count >= 3;
      if (hidden) row.hidden = true;
      return json(200, { ok: true, already: false, hidden, reports: count });
    }
    if (pathname.endsWith('/rpc/confirm_address')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'confirm_address', body });
      const row = rows.find((item) => item.id === body.p_address_id);
      if (!row || row.hidden) return json(200, { ok: false, error: 'not_found' });
      row.confirmed_at = new Date().toISOString();
      row.help_done = false;
      return json(200, { ok: true, confirmed_at: row.confirmed_at });
    }
    if (pathname.endsWith('/rpc/submit_feedback')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'submit_feedback', body });
      if (body.p_message === 'too_soon') {
        return json(200, { ok: false, error: 'too_soon' });
      }
      return json(200, { ok: true });
    }
    if (request.method() === 'POST') {
      const body = JSON.parse(request.postData());
      posted.push(body);
      const row = {
        id: '22222222-2222-4222-8222-222222222222',
        ...body,
        is_demo: false,
        help_done: false,
        hidden: false,
        created_at: '2026-12-28T12:00:00+00:00',
      };
      rows = [row, ...rows];
      return json(201, [row]);
    }
    return json(200, rows);
  }

  return { handleRest, posted, rpcCalls, options };
}

async function mockSupabase(page, initialRows, options) {
  const mock = makeSupabaseMock(initialRows, options);
  await page.route(`${SUPABASE_URL}/rest/v1/**`, mock.handleRest);
  return mock;
}

test.describe('Садака — GitHub Pages с общей базой Supabase', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((config) => {
      window.SADAKA_BACKEND = config;
    }, {
      type: 'supabase',
      url: SUPABASE_URL,
      anonKey: 'sb_publishable_test_key',
    });
  });

  test('читает общие адреса, отмечает помощь оказанной и принимает жалобы', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const { rpcCalls } = await mockSupabase(page, [
      {
        id: '11111111-1111-4111-8111-111111111111',
        city: 'Сунжа',
        address: 'ул. Общая, 5',
        who: 'Семья из пяти человек',
        category: 'food',
        description: 'Нужны продукты на неделю, помогаем адресно.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        created_at: '2026-12-01T10:00:00+00:00',
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        city: 'Назрань',
        address: 'ул. Скрытая, 1',
        who: 'Скрытый адрес',
        category: 'other',
        description: 'Скрыт после трёх жалоб до проверки.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: true,
        created_at: '2026-11-01T10:00:00+00:00',
      },
    ]);

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#storage-note-text')).toHaveText(
      'Адреса хранятся в общей базе и видны всем посетителям.',
    );
    await expect(page.locator('#stat-total')).toHaveText('1');
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    const card = page.locator('#cards .card', { hasText: 'ул. Общая, 5' });
    await expect(card).toHaveCount(1);
    await expect(card).not.toHaveClass(/card--demo/);
    await expect(card.getByRole('button', { name: 'Помощь оказана' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Пожаловаться' })).toBeVisible();

    // Отметка «Помощь оказана»: карточка уходит в отдельный блок, действие можно отменить
    await card.getByRole('button', { name: 'Помощь оказана' }).click();
    await expect(page.locator('#toast')).toHaveText('Отмечено: помощь оказана');
    const doneBlock = page.locator('#done-block');
    await expect(doneBlock).toBeVisible();
    await expect(doneBlock).toHaveAttribute('open', '');
    await expect(doneBlock.locator('.done-summary')).toContainText('Помощь оказана · 1 адрес');
    await expect(doneBlock.locator('.card')).toHaveCount(1);
    await expect(doneBlock.locator('.card')).toHaveClass(/card--done/);
    await expect(doneBlock.locator('[data-slot="done-badge"]')).toBeVisible();

    // Фильтр «Нужна помощь» не показывает адреса с оказанной помощью
    await page.locator('#category-filters').getByRole('button', { name: 'Нужна помощь' }).click();
    await expect(page.locator('#done-block')).toHaveCount(0);
    await expect(page.locator('#cards .card')).toHaveCount(0);
    await expect(page.locator('#empty-state')).toBeVisible();
    await page.locator('#category-filters').getByRole('button', { name: 'Все' }).click();
    await expect(page.locator('#done-block')).toBeVisible();

    // Отмена отметки возвращает адрес в список
    await page
      .locator('#done-block .card')
      .getByRole('button', { name: 'Отменить отметку «Помощь оказана»' })
      .click();
    await expect(page.locator('#toast')).toHaveText('Адрес снова в списке нуждающихся');
    await expect(page.locator('#done-block')).toHaveCount(0);
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).not.toHaveClass(/card--done/);

    const helpCalls = rpcCalls.filter((call) => call.name === 'set_address_help_done');
    expect(helpCalls.map((call) => call.body.p_done)).toEqual([true, false]);
    expect(helpCalls[0].body.p_address_id).toBe('11111111-1111-4111-8111-111111111111');

    // Жалоба: выбор причины обязателен
    await page.locator('#cards .card').getByRole('button', { name: 'Пожаловаться' }).click();
    const reportDialog = page.locator('#report-dialog');
    await expect(reportDialog).toBeVisible();
    await expect(reportDialog.locator('#report-address')).toContainText('ул. Общая, 5');
    await reportDialog.locator('#report-submit').click();
    await expect(reportDialog.locator('#err-report-reason')).toHaveText('Выберите причину.');

    await reportDialog.locator('label.choice', { hasText: 'Спам или ошибка' }).click();
    await expect(reportDialog.locator('#err-report-reason')).toBeHidden();
    await reportDialog.locator('#report-comment').fill('Похоже на ошибку в номере дома.');
    await reportDialog.locator('#report-submit').click();
    await expect(reportDialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Жалоба отправлена');

    const firstReport = rpcCalls.find((call) => call.name === 'report_address');
    expect(firstReport.body).toMatchObject({
      p_address_id: '11111111-1111-4111-8111-111111111111',
      p_reason: 'spam',
      p_comment: 'Похоже на ошибку в номере дома.',
    });
    expect(firstReport.body.p_device_id.length).toBeGreaterThanOrEqual(8);

    // Повторная жалоба с того же устройства не создаётся
    await page.locator('#cards .card').getByRole('button', { name: 'Пожаловаться' }).click();
    await expect(reportDialog).toBeVisible();
    await reportDialog.locator('label.choice', { hasText: 'Адрес не существует' }).click();
    await reportDialog.locator('#report-submit').click();
    await expect(page.locator('#toast')).toHaveText('Вы уже отправляли жалобу на этот адрес');

    // Жалобы с других устройств: после третьей адрес скрывается до проверки
    await page.evaluate(() => localStorage.setItem('sadaka.deviceId.v1', 'device-0002'));
    await page.locator('#cards .card').getByRole('button', { name: 'Пожаловаться' }).click();
    await reportDialog.locator('label.choice', { hasText: 'Адрес не существует' }).click();
    await reportDialog.locator('#report-submit').click();
    await expect(page.locator('#toast')).toHaveText('Жалоба отправлена');

    await page.evaluate(() => localStorage.setItem('sadaka.deviceId.v1', 'device-0003'));
    await page.locator('#cards .card').getByRole('button', { name: 'Пожаловаться' }).click();
    await reportDialog.locator('label.choice', { hasText: 'Спам или ошибка' }).click();
    await reportDialog.locator('#report-submit').click();
    await expect(page.locator('#toast')).toHaveText('Жалоба отправлена. Адрес скрыт до проверки.');
    await expect(page.locator('#cards .card')).toHaveCount(0);
    await expect(page.locator('#stat-total')).toHaveText('0');

    expect(errors).toEqual([]);
  });

  test('публикует новый адрес в общую базу', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const { posted } = await mockSupabase(page, []);

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#storage-note-text')).toHaveText(
      'Адреса хранятся в общей базе и видны всем посетителям.',
    );
    await expect(page.locator('#stat-total')).toHaveText('0');

    await page.locator('#add-open').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('#add-city-select').selectOption('Сунжа');
    await dialog.locator('#add-address').fill('ул. Новая, 7');
    await dialog.locator('#add-who').fill('Пожилой человек');
    await dialog.locator('label.choice', { hasText: 'Лекарства' }).click();
    await dialog.locator('#add-description').fill('Нужны лекарства на месяц по назначению врача.');
    await dialog.locator('#add-contact').fill('+7 (900) 000-00-08');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес опубликован');
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#stat-total')).toHaveText('1');
    await expect(page.locator('#cards .card', { hasText: 'ул. Новая, 7' })).toHaveCount(1);

    expect(posted).toHaveLength(1);
    expect(posted[0]).toEqual({
      city: 'Сунжа',
      address: 'ул. Новая, 7',
      who: 'Пожилой человек',
      category: 'medicine',
      description: 'Нужны лекарства на месяц по назначению врача.',
      contact: '+7 (900) 000-00-08',
      needed_until: null,
    });

    // После перезагрузки общий адрес приходит из базы
    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#stat-total')).toHaveText('1');
    await expect(page.locator('#cards .card', { hasText: 'ул. Новая, 7' })).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('если общая база недоступна, сохраняет адреса на устройстве', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));

    await mockSupabase(page, [], { fail: true });

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#storage-note-text')).toContainText('GitHub Pages');
    await expect(page.locator('#stat-total')).toHaveText('0');
    await expect(page.locator('#empty-title')).toHaveText('Пока нет адресов');

    await page.locator('#add-open').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('#add-city-select').selectOption('Назрань');
    await dialog.locator('#add-address').fill('ул. Запасная, 2');
    await dialog.locator('#add-who').fill('Мать с ребёнком');
    await dialog.locator('label.choice', { hasText: 'Одежда' }).click();
    await dialog.locator('#add-description').fill('Нужна тёплая одежда для ребёнка на зиму.');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён на этом устройстве');
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#cards .card', { hasText: 'ул. Запасная, 2' })).toHaveCount(1);

    await page.reload();
    await expect(page.locator('#cards .card', { hasText: 'ул. Запасная, 2' })).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('офлайн-режим: предупреждение, отключение действий и сохранённые данные', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));

    const mock = await mockSupabase(page, [
      {
        id: '11111111-1111-4111-8111-111111111111',
        city: 'Сунжа',
        address: 'ул. Общая, 5',
        who: 'Семья из пяти человек',
        category: 'food',
        description: 'Нужны продукты на неделю, помогаем адресно.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        verified_at: '2026-12-20T10:00:00+00:00',
        created_at: '2026-12-01T10:00:00+00:00',
      },
    ]);

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#stat-total')).toHaveText('1');
    await expect(page.locator('#offline-bar')).toBeHidden();
    const verifiedLabel = `Проверен администратором · ${new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date('2026-12-20T10:00:00+00:00'))}`;
    await expect(page.locator('#cards .card [data-slot="verified-row"]')).toBeVisible();
    await expect(page.locator('#cards .card [data-slot="verified"]')).toHaveText(verifiedLabel);
    expect(
      await page.evaluate(() => Boolean(localStorage.getItem('sadaka.sharedCache.v1'))),
    ).toBe(true);
    expect(
      await page.evaluate(() => Boolean(localStorage.getItem('sadaka.settlementsCache.v1'))),
    ).toBe(true);

    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await expect(page.locator('#offline-bar')).toContainText(
      'Нет соединения — показаны сохранённые данные',
    );
    await expect(page.locator('#add-open')).toBeDisabled();
    const card = page.locator('#cards .card').first();
    await expect(card.getByRole('button', { name: 'Помощь оказана' })).toBeDisabled();
    await expect(card.getByRole('button', { name: 'Пожаловаться' })).toBeDisabled();
    await expect(page.locator('#cards .card [data-slot="verified-row"]')).toBeHidden();

    // «Повторить» без сети показывает сохранённые на устройстве данные
    mock.options.fail = true;
    await page.locator('#offline-retry').click();
    await expect(page.locator('#storage-note-text')).toHaveText(
      'Нет соединения — показаны сохранённые данные.',
    );
    await expect(page.locator('#stat-total')).toHaveText('1');
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#cards .card', { hasText: 'ул. Общая, 5' })).toHaveCount(1);
    await expect(page.locator('#offline-bar')).toBeVisible();

    // После возврата связи данные снова приходят из общей базы
    mock.options.fail = false;
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    await expect(page.locator('#storage-note-text')).toHaveText(
      'Адреса хранятся в общей базе и видны всем посетителям.',
    );
    await expect(page.locator('#add-open')).toBeEnabled();
    await expect(
      page.locator('#cards .card').getByRole('button', { name: 'Помощь оказана' }),
    ).toBeEnabled();
    await expect(page.locator('#cards .card [data-slot="verified-row"]')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('поиск по всей Ингушетии, переход в город и ссылки на адрес', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const now = new Date().toISOString();
    await mockSupabase(page, [
      {
        id: '11111111-1111-4111-8111-111111111111',
        city: 'Сунжа',
        address: 'ул. Школьная, 3',
        who: 'Семья в Сунже',
        category: 'food',
        description: 'Нужны продукты на неделю для семьи.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        confirmed_at: now,
        created_at: now,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        city: 'Назрань',
        address: 'ул. Школьная, 9',
        who: 'Семья в Назрани',
        category: 'medicine',
        description: 'Нужны лекарства на месяц по рецепту.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        confirmed_at: now,
        created_at: now,
      },
    ]);

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#stat-total')).toHaveText('2');
    await expect(page.locator('#mobile-city-name')).not.toHaveText('Поиск везде');

    await page.locator('#search-scope label.segmented-option', { hasText: 'Везде' }).click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Поиск везде');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');
    const cards = page.locator('#cards .card');
    await expect(cards).toHaveCount(2);
    await expect(
      cards.filter({ hasText: 'Семья в Сунже' }).locator('[data-slot="city-name"]'),
    ).toHaveText('Сунжа');
    await expect(
      cards.filter({ hasText: 'Семья в Назрани' }).locator('[data-slot="city-name"]'),
    ).toHaveText('Назрань');

    await page.locator('#address-search').fill('Школьная');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');
    await page.locator('#category-filters').getByRole('button', { name: 'Лекарства' }).click();
    await expect(page.locator('#results-info')).toHaveText('Найдено: 1');
    await expect(page.locator('#cards .card')).toContainText('Семья в Назрани');
    await page.locator('#category-filters').getByRole('button', { name: 'Все' }).click();
    await page.locator('#address-search').fill('несуществующий');
    await expect(page.locator('#empty-title')).toHaveText('Ничего не найдено');
    await expect(page.locator('#empty-state')).toBeVisible();
    await page.locator('#empty-action').click();
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');

    const target = page.locator('#cards .card', { hasText: 'Семья в Сунже' });
    await target.getByRole('button', { name: 'Перейти в город' }).click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toHaveClass(/card--new/);
    const url = new URL(page.url());
    expect(url.searchParams.get('city')).toBe('Сунжа');
    expect(url.searchParams.get('address')).toBe('11111111-1111-4111-8111-111111111111');

    await page.goto(
      `/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}&address=11111111-1111-4111-8111-111111111111`,
    );
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#cards .card')).toHaveClass(/card--new/);

    await page.goto(
      `/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}&address=00000000-0000-0000-0000-000000000000`,
    );
    await expect(page.locator('#toast')).toContainText('Адрес не найден');

    expect(errors).toEqual([]);
  });

  test('подтверждение актуальности адреса', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const now = Date.now();
    const fresh = new Date(now - 2 * 86400000).toISOString();
    const old = new Date(now - 45 * 86400000).toISOString();
    const { rpcCalls } = await mockSupabase(page, [
      {
        id: '11111111-1111-4111-8111-111111111111',
        city: 'Сунжа',
        address: 'ул. Свежая, 1',
        who: 'Свежий адрес',
        category: 'food',
        description: 'Нужны продукты на неделю для семьи.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        confirmed_at: null,
        created_at: fresh,
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        city: 'Назрань',
        address: 'ул. Старая, 2',
        who: 'Старый адрес',
        category: 'food',
        description: 'Нужны продукты на неделю для семьи.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        confirmed_at: null,
        created_at: old,
      },
    ]);

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#stat-total')).toHaveText('2');
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    const staleCard = page.locator('#cards .card');
    await expect(staleCard).toContainText('Старый адрес');
    await expect(staleCard.locator('[data-slot="stale-badge"]')).toBeVisible();
    await expect(staleCard.locator('[data-slot="stale-badge"]')).toHaveText('Давно не подтверждался');

    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await cityDialog.locator('#city-search-sheet').fill('сунжа');
    await cityDialog.locator('.city-row').click();
    await expect(cityDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');

    const card = page.locator('#cards .card');
    await expect(card).toContainText('Свежий адрес');
    await expect(card.locator('[data-slot="stale-badge"]')).toBeHidden();
    await card.getByRole('button', { name: 'Адрес актуален' }).click();
    await expect(page.locator('#toast')).toHaveText('Спасибо! Адрес подтверждён');
    await expect(page.locator('#cards .card [data-slot="confirmed"]')).toHaveText(
      'Подтверждён сегодня',
    );
    await expect(page.locator('#cards .card [data-slot="confirmed-row"]')).toBeVisible();
    const confirmCall = rpcCalls.find((call) => call.name === 'confirm_address');
    expect(confirmCall.body.p_address_id).toBe('11111111-1111-4111-8111-111111111111');
    expect(confirmCall.body.p_device_id.length).toBeGreaterThanOrEqual(8);

    // Подтверждение возвращает адрес из блока «Помощь оказана» в основной список
    const freshCard = page.locator('#cards .card');
    await freshCard.getByRole('button', { name: 'Помощь оказана' }).click();
    await expect(page.locator('#done-block')).toBeVisible();
    await page.locator('#done-block').getByRole('button', { name: 'Адрес актуален' }).click();
    await expect(page.locator('#toast')).toHaveText('Спасибо! Адрес подтверждён');
    await expect(page.locator('#done-block')).toHaveCount(0);
    await expect(page.locator('#cards .card')).not.toHaveClass(/card--done/);

    expect(errors).toEqual([]);
  });

  test('срок помощи, скорый архив и обратная связь', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const future = new Date();
    future.setDate(future.getDate() + 10);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const futureLabel = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      ...(future.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
    }).format(future);
    const oldCreated = new Date(Date.now() - 50 * 86400000).toISOString();
    const now = new Date().toISOString();
    const { rpcCalls } = await mockSupabase(page, [
      {
        id: '11111111-1111-4111-8111-111111111111',
        city: 'Сунжа',
        address: 'ул. Будущая, 1',
        who: 'Семья в Сунже',
        category: 'food',
        description: 'Нужны продукты до указанной даты для семьи.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        needed_until: fmt(future),
        confirmed_at: now,
        created_at: now,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        city: 'Назрань',
        address: 'ул. Просроченная, 2',
        who: 'Семья в Назрани',
        category: 'medicine',
        description: 'Нужны лекарства, срок уже прошёл по дате.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        needed_until: fmt(yesterday),
        confirmed_at: null,
        created_at: oldCreated,
      },
    ]);

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    const expiredCard = page.locator('#cards .card');
    await expect(expiredCard).toContainText('Просроченная');
    await expect(expiredCard.locator('[data-slot="expired-badge"]')).toBeVisible();
    await expect(expiredCard.locator('[data-slot="expired-badge"]')).toHaveText('Срок истёк');
    await expect(expiredCard.locator('[data-slot="soon-badge"]')).toBeVisible();
    await expect(expiredCard.locator('[data-slot="soon-badge"]')).toHaveText(
      'Скоро в архив — подтвердите адрес',
    );

    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await cityDialog.locator('#city-search-sheet').fill('сунжа');
    await cityDialog.locator('.city-row').click();
    await expect(cityDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    const freshCard = page.locator('#cards .card');
    await expect(freshCard).toContainText('Будущая');
    await expect(freshCard.locator('[data-slot="needed"]')).toHaveText(`Нужно до ${futureLabel}`);
    await expect(freshCard.locator('[data-slot="expired-badge"]')).toBeHidden();
    await expect(freshCard.locator('[data-slot="soon-badge"]')).toBeHidden();

    // Обратная связь: кнопка в подвале и лист отправки
    await expect(page.locator('#feedback-open')).toBeVisible();
    await page.locator('#feedback-open').click();
    const feedbackDialog = page.locator('#feedback-dialog');
    await expect(feedbackDialog).toBeVisible();
    await feedbackDialog.locator('#feedback-submit').click();
    await expect(feedbackDialog.locator('#err-feedback-message')).toHaveText('Напишите сообщение.');
    await feedbackDialog.locator('#feedback-message').fill('На сайте всё работает, спасибо!');
    await feedbackDialog.locator('#feedback-contact').fill('+7 900 000-00-11');
    await feedbackDialog.locator('#feedback-submit').click();
    await expect(feedbackDialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Сообщение отправлено');
    const call = rpcCalls.find((entry) => entry.name === 'submit_feedback');
    expect(call.body).toMatchObject({
      p_message: 'На сайте всё работает, спасибо!',
      p_contact: '+7 900 000-00-11',
      p_website: '',
    });
    expect(call.body.p_device_id.length).toBeGreaterThanOrEqual(8);

    await page.locator('#feedback-open').click();
    await expect(feedbackDialog).toBeVisible();
    await feedbackDialog.locator('#feedback-message').fill('too_soon');
    await feedbackDialog.locator('#feedback-submit').click();
    await expect(feedbackDialog.locator('#feedback-error')).toContainText(
      'уже отправляли сообщение недавно',
    );

    expect(errors).toEqual([]);
  });

  test('сортировка «Сначала давно не подтверждённые» в версии с общей базой', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const isoAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Продукты для семьи на неделю.',
      contact: '',
      is_demo: false,
      help_done: false,
      hidden: false,
    };
    await mockSupabase(page, [
      {
        ...base,
        id: '11111111-1111-4111-8111-111111111111',
        address: 'ул. Свежая, 1',
        who: 'Свежий адрес',
        confirmed_at: isoAgo(2),
        created_at: isoAgo(60),
      },
      {
        ...base,
        id: '22222222-2222-4222-8222-222222222222',
        address: 'ул. Старая, 2',
        who: 'Старый адрес',
        confirmed_at: isoAgo(50),
        created_at: isoAgo(60),
      },
      {
        ...base,
        id: '33333333-3333-4333-8333-333333333333',
        address: 'ул. Забытая, 3',
        who: 'Никогда не подтверждался',
        confirmed_at: null,
        created_at: isoAgo(80),
      },
      {
        ...base,
        id: '44444444-4444-4444-8444-444444444444',
        address: 'ул. Скрытая, 4',
        who: 'Скрытый адрес',
        confirmed_at: isoAgo(90),
        created_at: isoAgo(90),
        hidden: true,
      },
      {
        ...base,
        id: '55555555-5555-4555-8555-555555555555',
        address: 'ул. Завершённая, 5',
        who: 'Завершённый адрес',
        confirmed_at: null,
        created_at: isoAgo(100),
        help_done: true,
      },
    ]);

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const titles = page.locator('#cards > .card .card-title');
    const sortSelect = page.locator('#sort-select');
    await expect(sortSelect).toBeVisible();
    expect(await sortSelect.locator('option').allTextContents()).toEqual([
      'По умолчанию',
      'Сначала новые',
      'Сначала срочные',
      'Сначала давно не подтверждённые',
    ]);
    await expect(titles).toHaveText(['Свежий адрес', 'Старый адрес', 'Никогда не подтверждался']);

    await sortSelect.selectOption('stale');
    await expect(sortSelect).toHaveValue('stale');
    expect(await page.evaluate(() => localStorage.getItem('sadaka.sort.v1'))).toBe('stale');
    await expect(titles).toHaveText([
      'Никогда не подтверждался',
      'Старый адрес',
      'Свежий адрес',
    ]);
    await expect(page.locator('#cards')).not.toContainText('Скрытый адрес');
    await expect(page.locator('#done-block')).toContainText('Завершённый адрес');

    await page.reload();
    await expect(page.locator('#sort-select')).toHaveValue('stale');
    await expect(titles).toHaveText([
      'Никогда не подтверждался',
      'Старый адрес',
      'Свежий адрес',
    ]);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });

  test('учитывает открытие сайта в общей базе', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const { rpcCalls } = await mockSupabase(page, []);

    await page.goto('/sadaka-app/?static=1');
    await expect
      .poll(() => rpcCalls.filter((call) => call.name === 'record_visit').length)
      .toBe(1);
    const visitCall = rpcCalls.find((call) => call.name === 'record_visit');
    expect(visitCall.body).toEqual({});
    expect(errors).toEqual([]);
  });
});
