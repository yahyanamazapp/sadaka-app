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

async function mockSupabase(page, initialRows, { fail = false } = {}) {
  let rows = [...initialRows];
  const posted = [];

  await page.route(`${SUPABASE_URL}/rest/v1/addresses**`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders(request) });
      return;
    }
    if (fail) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ message: 'Service unavailable' }),
      });
      return;
    }
    if (request.method() === 'POST') {
      const body = JSON.parse(request.postData());
      posted.push(body);
      const row = {
        id: '22222222-2222-4222-8222-222222222222',
        ...body,
        is_demo: false,
        created_at: '2026-12-28T12:00:00+00:00',
      };
      rows = [row, ...rows];
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify([row]),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(rows),
    });
  });

  return { posted };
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

  test('читает общие адреса и публикует новый адрес в общую базу', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const { posted } = await mockSupabase(page, [
      {
        id: '11111111-1111-4111-8111-111111111111',
        city: 'Сунжа',
        address: 'ул. Общая, 5',
        who: 'Семья из пяти человек',
        category: 'food',
        description: 'Нужны продукты на неделю, помогаем адресно.',
        contact: '',
        is_demo: false,
        created_at: '2026-12-01T10:00:00+00:00',
      },
    ]);

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#storage-note-text')).toHaveText(
      'Адреса хранятся в общей базе и видны всем посетителям.',
    );
    await expect(page.locator('#stat-total')).toHaveText('10');

    // Общий адрес из базы появляется в своём городе вместе с демо-адресом
    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await expect(cityDialog).toBeVisible();
    await cityDialog.locator('#city-search-sheet').fill('сунжа');
    await expect(cityDialog.locator('.city-row')).toHaveCount(1);
    await cityDialog.locator('.city-row').click();
    await expect(cityDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#cards .card')).toHaveCount(2);
    const sharedCard = page.locator('#cards .card', { hasText: 'ул. Общая, 5' });
    await expect(sharedCard).toHaveCount(1);
    await expect(sharedCard).not.toHaveClass(/card--demo/);
    await expect(sharedCard).toContainText('Семья из пяти человек');

    // Новый адрес уходит в общую базу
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
    await expect(page.locator('#stat-total')).toHaveText('11');
    await expect(page.locator('#cards .card', { hasText: 'ул. Новая, 7' })).toHaveCount(1);

    expect(posted).toHaveLength(1);
    expect(posted[0]).toEqual({
      city: 'Сунжа',
      address: 'ул. Новая, 7',
      who: 'Пожилой человек',
      category: 'medicine',
      description: 'Нужны лекарства на месяц по назначению врача.',
      contact: '+7 (900) 000-00-08',
    });

    // После перезагрузки общий адрес приходит из базы, а не из localStorage
    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#stat-total')).toHaveText('11');
    await expect(page.locator('#cards .card', { hasText: 'ул. Новая, 7' })).toHaveCount(1);
    await expect(page.locator('#cards .card', { hasText: 'ул. Общая, 5' })).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('если общая база недоступна, сохраняет адреса на устройстве', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));

    await mockSupabase(page, [], { fail: true });

    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#storage-note-text')).toContainText('GitHub Pages');
    await expect(page.locator('#stat-total')).toHaveText('9');
    await expect(page.locator('#cards .card.card--demo')).toHaveCount(3);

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
    await expect(page.locator('#cards .card', { hasText: 'ул. Запасная, 2' })).toHaveCount(1);

    await page.reload();
    await expect(page.locator('#cards .card', { hasText: 'ул. Запасная, 2' })).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});
