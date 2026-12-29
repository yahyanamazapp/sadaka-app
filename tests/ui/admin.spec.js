'use strict';

const fs = require('node:fs');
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

async function setupAdminMock(page) {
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
  const reportsByAddress = new Map([
    [
      '11111111-1111-4111-8111-111111111111',
      [
        {
          reason: 'spam',
          comment: 'Ошибка в номере дома.',
          created_at: '2026-12-20T10:00:00+00:00',
        },
        {
          reason: 'not_exists',
          comment: '',
          created_at: '2026-12-21T10:00:00+00:00',
        },
      ],
    ],
    [
      '22222222-2222-4222-8222-222222222222',
      [
        {
          reason: 'other',
          comment: 'Проверьте адрес.',
          created_at: '2026-12-19T10:00:00+00:00',
        },
      ],
    ],
  ]);
  const rpcCalls = [];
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
    if (pathname.endsWith('/rpc/admin_list_reports')) {
      const body = JSON.parse(request.postData());
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, null);
      const items = rows
        .filter((row) => reportsByAddress.has(row.id))
        .map((row) => {
          const reports = reportsByAddress
            .get(row.id)
            .slice()
            .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
          return {
            ...row,
            reports,
            reports_count: reports.length,
            last_report_at: reports[0] ? reports[0].created_at : '',
          };
        })
        .sort((a, b) => new Date(b.last_report_at) - new Date(a.last_report_at));
      return respond(200, items);
    }
    if (pathname.endsWith('/rpc/admin_update_address')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_update_address', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      const row = rows.find((entry) => entry.id === body.p_address_id);
      if (!row) return respond(200, false);
      Object.assign(row, {
        city: String(body.p_city || '').trim(),
        address: String(body.p_address || '').trim(),
        who: String(body.p_who || '').trim(),
        category: body.p_category,
        description: String(body.p_description || '').trim(),
        contact: String(body.p_contact || '').trim(),
      });
      return respond(200, true);
    }
    if (pathname.endsWith('/rpc/admin_set_address_hidden')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_set_address_hidden', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      const row = rows.find((entry) => entry.id === body.p_address_id);
      if (!row) return respond(200, false);
      row.hidden = Boolean(body.p_hidden);
      return respond(200, true);
    }
    if (pathname.endsWith('/rpc/admin_delete_address')) {
      const body = JSON.parse(request.postData());
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      deleted.push(body.p_address_id);
      rows = rows.filter((row) => row.id !== body.p_address_id);
      reportsByAddress.delete(body.p_address_id);
      return respond(200, true);
    }
    if (request.method() === 'GET') return respond(200, rows);
    return respond(404, { message: 'not found' });
  });

  return { rpcCalls, deleted };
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

    const { deleted } = await setupAdminMock(page);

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
    await expect(hiddenItem.getByRole('button', { name: 'Вернуть в список' })).toBeVisible();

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
  });

  test('редактирование адреса, жалобы и выгрузка CSV', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const { rpcCalls } = await setupAdminMock(page);

    await page.goto('/sadaka-app/admin.html');
    await page.locator('#admin-password').fill(ADMIN_PASSWORD);
    await page.locator('#admin-login-submit').click();
    await expect(page.locator('#admin-panel')).toBeVisible();

    // Редактирование адреса с теми же проверками, что и в форме добавления
    const item = page.locator('#admin-list .admin-item', { hasText: 'ул. Общая, 5' });
    await item.getByRole('button', { name: 'Изменить' }).click();
    const editDialog = page.locator('#edit-dialog');
    await expect(editDialog).toBeVisible();
    await expect(editDialog.getByRole('heading', { name: 'Изменить адрес' })).toBeVisible();
    await expect(editDialog.locator('#edit-city')).toHaveValue('Сунжа');
    await expect(editDialog.locator('#edit-address')).toHaveValue('ул. Общая, 5');
    await expect(editDialog.locator('#edit-who')).toHaveValue('Семья из пяти человек');
    await expect(editDialog.locator('input[name="editCategory"][value="food"]')).toBeChecked();

    await editDialog.locator('#edit-address').fill('');
    await editDialog.locator('#edit-description').fill('мало');
    await editDialog.locator('#edit-save').click();
    await expect(editDialog.locator('#err-edit-address')).toHaveText('Укажите улицу и дом.');
    await expect(editDialog.locator('#err-edit-description')).toContainText('хотя бы 10 символов');
    await expect(editDialog).toBeVisible();

    await editDialog.locator('#edit-address').fill('ул. Новая, 10');
    await editDialog.locator('#edit-who').fill('Семья из шести человек');
    await editDialog.locator('label.choice', { hasText: 'Лекарства' }).click();
    await editDialog.locator('#edit-description').fill('Нужны лекарства на месяц по назначению врача.');
    await expect(editDialog.locator('#edit-desc-counter')).toHaveText('45 / 600');
    await editDialog.locator('#edit-contact').fill('+7 (900) 111-22-33');
    await editDialog.locator('#edit-save').click();

    await expect(editDialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён');
    const updatedItem = page.locator('#admin-list .admin-item', { hasText: 'ул. Новая, 10' });
    await expect(updatedItem).toHaveCount(1);
    await expect(updatedItem).toContainText('Семья из шести человек');
    await expect(updatedItem).toContainText('Лекарства');
    await expect(updatedItem).toContainText('Контакт: +7 (900) 111-22-33');
    const editCall = rpcCalls.find((call) => call.name === 'admin_update_address');
    expect(editCall.body).toMatchObject({
      p_password: ADMIN_PASSWORD,
      p_address_id: '11111111-1111-4111-8111-111111111111',
      p_city: 'Сунжа',
      p_address: 'ул. Новая, 10',
      p_who: 'Семья из шести человек',
      p_category: 'medicine',
      p_description: 'Нужны лекарства на месяц по назначению врача.',
      p_contact: '+7 (900) 111-22-33',
    });

    // Раздел «Жалобы»: список адресов на проверке, причины, комментарии и скрытие
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Жалобы' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Жалобы');
    await expect(page.locator('#admin-summary')).toHaveText('2 адреса на проверке');
    await expect(page.locator('#admin-toolbar')).toBeHidden();
    await expect(page.locator('#admin-export')).toBeHidden();
    const reportItems = page.locator('#admin-list .admin-report-item');
    await expect(reportItems).toHaveCount(2);

    const firstReport = reportItems.first();
    await expect(firstReport).toContainText('ул. Новая, 10 · Семья из шести человек');
    await expect(firstReport.locator('.admin-report-pill')).toContainText('Жалоб: 2');
    await expect(firstReport.locator('.admin-report-pill')).toContainText('Спам или ошибка — 1');
    await expect(firstReport.locator('.admin-report-pill')).toContainText('Адрес не существует — 1');
    await expect(firstReport.locator('.admin-report-comments')).toContainText('Ошибка в номере дома.');
    await expect(firstReport).not.toContainText('Скрыт до проверки');

    await firstReport.getByRole('button', { name: 'Скрыть адрес' }).click();
    await expect(page.locator('#toast')).toHaveText('Адрес скрыт до проверки');
    await expect(firstReport).toContainText('Скрыт до проверки');
    await expect(firstReport.getByRole('button', { name: 'Вернуть в список' })).toBeVisible();

    await firstReport.getByRole('button', { name: 'Вернуть в список' }).click();
    await expect(page.locator('#toast')).toHaveText('Адрес возвращён в список');
    await expect(firstReport).not.toContainText('Скрыт до проверки');

    const hiddenCalls = rpcCalls.filter((call) => call.name === 'admin_set_address_hidden');
    expect(hiddenCalls.map((call) => call.body.p_hidden)).toEqual([true, false]);

    // Выгрузка CSV: текущий отфильтрованный список, UTF-8 с BOM, разделитель «;»
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Адреса' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Адреса');
    await expect(page.locator('#admin-export')).toBeVisible();

    await page.locator('#admin-search').fill('скрыт');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(1);
    const [filteredDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#admin-export').click(),
    ]);
    expect(filteredDownload.suggestedFilename()).toMatch(/^sadaka-адреса-\d{4}-\d{2}-\d{2}\.csv$/);
    const filteredCsv = fs.readFileSync(await filteredDownload.path(), 'utf8');
    expect(filteredCsv.charCodeAt(0)).toBe(0xfeff);
    const filteredLines = filteredCsv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(filteredLines[0]).toBe(
      'Город;Адрес;Кто нуждается;Тип помощи;Описание;Контакт;Помощь оказана;Скрыт;Дата добавления',
    );
    expect(filteredLines).toHaveLength(2);
    expect(filteredLines[1]).toContain('ул. Скрытая, 1');
    expect(filteredCsv).not.toContain('ул. Новая, 10');

    await page.locator('#admin-search').fill('');
    const [fullDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#admin-export').click(),
    ]);
    const fullCsv = fs.readFileSync(await fullDownload.path(), 'utf8').replace(/^\uFEFF/, '');
    const fullLines = fullCsv.trim().split('\r\n');
    expect(fullLines).toHaveLength(3);
    const updatedRow = fullLines.find((line) => line.includes('ул. Новая, 10'));
    expect(updatedRow).toBe(
      'Сунжа;ул. Новая, 10;Семья из шести человек;Лекарства;Нужны лекарства на месяц по назначению врача.;+7 (900) 111-22-33;Нет;Нет;01.12.2026',
    );

    expect(errors).toEqual([]);
  });
});
