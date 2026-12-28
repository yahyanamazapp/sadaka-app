'use strict';

const { test, expect } = require('@playwright/test');

const SUPABASE_URL = 'https://demo-project.supabase.co';
const ADMIN_PASSWORD = 'test-admin-password';

function corsHeaders(request) {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': request.headers()['access-control-request-headers'] || '*',
  };
}

test.describe('Садака — админ-панель', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((config) => {
      window.SADAKA_BACKEND = config;
    }, {
      type: 'supabase',
      url: SUPABASE_URL,
      anonKey: 'sb_publishable_test_key',
    });
  });

  test('вход по паролю, список адресов, поиск и удаление', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    let rows = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        city: 'Сунжа',
        address: 'ул. Общая, 5',
        who: 'Семья из пяти человек',
        category: 'food',
        description: 'Нужны продукты на неделю.',
        contact: '',
        is_demo: false,
        help_done: false,
        hidden: false,
        created_at: '2026-12-01T10:00:00+00:00',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        city: 'Назрань',
        address: 'ул. Скрытая, 1',
        who: 'Скрытый адрес',
        category: 'other',
        description: 'Скрыт до проверки после жалоб.',
        contact: '+7 (900) 000-00-09',
        is_demo: false,
        help_done: true,
        hidden: true,
        created_at: '2026-12-02T10:00:00+00:00',
      },
    ];
    const deleted = [];

    await page.route(`${SUPABASE_URL}/rest/v1/**`, async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: corsHeaders(request) });
        return;
      }
      const respond = (status, body) =>
        route.fulfill({
          status,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify(body),
        });
      const pathname = new URL(request.url()).pathname;
      if (pathname.endsWith('/rpc/admin_check_password')) {
        const body = JSON.parse(request.postData());
        return respond(200, body.p_password === ADMIN_PASSWORD);
      }
      if (pathname.endsWith('/rpc/admin_delete_address')) {
        const body = JSON.parse(request.postData());
        if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
        deleted.push(body.p_address_id);
        rows = rows.filter((row) => row.id !== body.p_address_id);
        return respond(200, true);
      }
      return respond(200, rows);
    });

    const errorsDuring = [];
    page.on('pageerror', (error) => errorsDuring.push(String(error)));

    await page.goto('/sadaka-app/admin.html');
    await expect(page).toHaveTitle(/Админ-панель/);
    await expect(page.locator('#admin-login')).toBeVisible();
    await expect(page.locator('#admin-panel')).toBeHidden();

    // Неверный пароль
    await page.locator('#admin-password').fill('wrong-password');
    await page.locator('#admin-login-submit').click();
    await expect(page.locator('#admin-login-error')).toHaveText('Неверный пароль.');
    await expect(page.locator('#admin-panel')).toBeHidden();

    // Показать пароль
    await page.locator('#admin-password-toggle').click();
    await expect(page.locator('#admin-password')).toHaveAttribute('type', 'text');
    await page.locator('#admin-password-toggle').click();
    await expect(page.locator('#admin-password')).toHaveAttribute('type', 'password');

    // Верный пароль открывает панель
    await page.locator('#admin-password').fill(ADMIN_PASSWORD);
    await page.locator('#admin-login-submit').click();
    await expect(page.locator('#admin-panel')).toBeVisible();
    await expect(page.locator('#admin-login')).toBeHidden();
    await expect(page.locator('#admin-summary')).toContainText('2 адреса');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(2);

    const hiddenItem = page.locator('#admin-list .admin-item', { hasText: 'ул. Скрытая, 1' });
    await expect(hiddenItem).toContainText('Скрытый адрес');
    await expect(hiddenItem).toContainText('Скрыт до проверки');
    await expect(hiddenItem).toContainText('Помощь оказана');
    await expect(hiddenItem).toContainText('Контакт: +7 (900) 000-00-09');

    // Поиск по списку
    await page.locator('#admin-search').fill('скрыт');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(1);
    await expect(page.locator('#admin-results-info')).toHaveText('Найдено: 1');
    await page.locator('#admin-search').fill('несуществующий');
    await expect(page.locator('#admin-empty')).toBeVisible();
    await expect(page.locator('#admin-empty-title')).toHaveText('Ничего не найдено');
    await page.locator('#admin-search').fill('');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(2);

    // Удаление с подтверждением
    const item = page.locator('#admin-list .admin-item', { hasText: 'ул. Общая, 5' });
    await item.getByRole('button', { name: 'Удалить' }).click();
    const dialog = page.locator('#delete-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#delete-address')).toContainText('Сунжа, ул. Общая, 5');
    await dialog.locator('#delete-confirm').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес удалён');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(1);
    await expect(page.locator('#admin-summary')).toContainText('1 адрес');
    expect(deleted).toEqual(['11111111-1111-4111-8111-111111111111']);

    // Выход возвращает форму входа
    await page.locator('#admin-logout').click();
    await expect(page.locator('#admin-login')).toBeVisible();
    await expect(page.locator('#admin-panel')).toBeHidden();

    expect(errors).toEqual([]);
    expect(errorsDuring).toEqual([]);
  });
});
