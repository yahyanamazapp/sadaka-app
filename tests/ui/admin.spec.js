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

const DEFAULT_ROWS = [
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
    confirmed_at: null,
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
    confirmed_at: null,
    created_at: '2026-12-02T10:00:00+00:00',
  },
];

const DEFAULT_REPORTS = [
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
];

async function setupAdminMock(page, options = {}) {
  let rows = (options.rows || DEFAULT_ROWS).map((row) => ({ ...row }));
  let archiveRows = (options.archive || []).map((row) => ({ ...row }));
  let feedbackRows = (options.feedback || []).map((row) => ({ ...row }));
  const reportsByAddress = new Map(options.reports || DEFAULT_REPORTS);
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
        needed_until: body.p_needed_until || null,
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
    if (pathname.endsWith('/rpc/admin_set_address_verified')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_set_address_verified', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      if (!body.p_address_id || body.p_verified === undefined) return respond(200, false);
      const row = rows.find((entry) => entry.id === body.p_address_id);
      if (!row) return respond(200, false);
      row.verified_at = body.p_verified ? new Date().toISOString() : null;
      return respond(200, true);
    }
    if (pathname.endsWith('/rpc/admin_list_archive')) {
      const body = JSON.parse(request.postData());
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, null);
      const items = archiveRows
        .slice()
        .sort((a, b) => new Date(b.deleted_at) - new Date(a.deleted_at));
      return respond(200, items);
    }
    if (pathname.endsWith('/rpc/admin_restore_address')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_restore_address', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      const index = archiveRows.findIndex((entry) => entry.id === body.p_address_id);
      if (index === -1) return respond(200, false);
      const [archived] = archiveRows.splice(index, 1);
      rows.push({
        id: archived.id,
        city: archived.city,
        address: archived.address,
        who: archived.who,
        category: archived.category,
        description: archived.description,
        contact: archived.contact,
        is_demo: Boolean(archived.is_demo),
        help_done: Boolean(archived.help_done),
        hidden: Boolean(archived.hidden),
        confirmed_at: archived.confirmed_at || null,
        needed_until: archived.needed_until || null,
        verified_at: archived.verified_at || null,
        created_at: archived.created_at,
      });
      return respond(200, true);
    }
    if (pathname.endsWith('/rpc/admin_purge_address')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_purge_address', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      const before = archiveRows.length;
      archiveRows = archiveRows.filter((entry) => entry.id !== body.p_address_id);
      return respond(200, archiveRows.length < before);
    }
    if (pathname.endsWith('/rpc/admin_delete_address')) {
      const body = JSON.parse(request.postData());
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      deleted.push(body.p_address_id);
      const row = rows.find((entry) => entry.id === body.p_address_id);
      if (!row) return respond(200, false);
      const reports = (reportsByAddress.get(row.id) || []).map((report) => ({
        device_id: report.device_id || 'device-test',
        reason: report.reason,
        comment: report.comment,
        created_at: report.created_at,
      }));
      archiveRows.push({
        ...row,
        deleted_at: new Date().toISOString(),
        reports,
        auto_archived: false,
      });
      rows = rows.filter((entry) => entry.id !== body.p_address_id);
      reportsByAddress.delete(body.p_address_id);
      return respond(200, true);
    }
    if (pathname.endsWith('/rpc/archive_stale_addresses')) {
      return respond(200, Number(options.autoArchived) || 0);
    }
    if (pathname.endsWith('/rpc/admin_list_feedback')) {
      const body = JSON.parse(request.postData());
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, null);
      const items = feedbackRows
        .slice()
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'new' ? -1 : 1;
          return String(b.created_at).localeCompare(String(a.created_at));
        });
      return respond(200, items);
    }
    if (pathname.endsWith('/rpc/admin_set_feedback_status')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_set_feedback_status', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      const row = feedbackRows.find((entry) => entry.id === body.p_feedback_id);
      if (!row) return respond(200, false);
      row.status = body.p_status;
      return respond(200, true);
    }
    if (pathname.endsWith('/rpc/admin_delete_feedback')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_delete_feedback', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, false);
      const before = feedbackRows.length;
      feedbackRows = feedbackRows.filter((entry) => entry.id !== body.p_feedback_id);
      return respond(200, feedbackRows.length < before);
    }
    if (pathname.endsWith('/rpc/admin_export_backup')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_export_backup', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, null);
      return respond(
        200,
        options.backup || {
          version: 1,
          exported_at: new Date().toISOString(),
          addresses: rows.slice(),
          archive: archiveRows.slice(),
        },
      );
    }
    if (pathname.endsWith('/rpc/admin_import_backup')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_import_backup', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, { ok: false, error: 'auth' });
      return respond(
        200,
        options.importResult || { ok: true, addresses_added: 0, archive_added: 0 },
      );
    }
    if (pathname.endsWith('/rpc/admin_stats')) {
      const body = JSON.parse(request.postData());
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, null);
      return respond(
        200,
        options.stats || {
          total: 0,
          waiting: 0,
          weeks: [],
          categories: {},
          cities: [],
        },
      );
    }
    if (pathname.endsWith('/rpc/admin_visits')) {
      const body = JSON.parse(request.postData());
      rpcCalls.push({ name: 'admin_visits', body });
      if (body.p_password !== ADMIN_PASSWORD) return respond(200, null);
      return respond(
        200,
        options.visits || { total: 0, today: 0, week: 0, month: 0, days: [] },
      );
    }
    if (request.method() === 'GET') return respond(200, rows);
    return respond(404, { message: 'not found' });
  });

  return { rpcCalls, deleted };
}

async function login(page) {
  await page.goto('/sadaka-app/admin.html');
  await page.locator('#admin-password').fill(ADMIN_PASSWORD);
  await page.locator('#admin-login-submit').click();
  await expect(page.locator('#admin-panel')).toBeVisible();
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

    const { deleted, rpcCalls } = await setupAdminMock(page);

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

    // Отметка «Проверен» ставится и снимается через администратора
    const commonItem = page.locator('#admin-list .admin-item', { hasText: 'ул. Общая, 5' });
    await commonItem.getByRole('button', { name: 'Отметить проверенным' }).click();
    await expect(page.locator('#toast')).toHaveText('Адрес отмечен как проверенный');
    await expect(commonItem).toContainText('Проверен');
    await expect(commonItem).toContainText('Проверен администратором:');
    await expect(commonItem.getByRole('button', { name: 'Снять отметку' })).toBeVisible();
    await commonItem.getByRole('button', { name: 'Снять отметку' }).click();
    await expect(page.locator('#toast')).toHaveText('Отметка проверки снята');
    await expect(commonItem.getByRole('button', { name: 'Отметить проверенным' })).toBeVisible();
    const verifiedCalls = rpcCalls.filter((call) => call.name === 'admin_set_address_verified');
    expect(verifiedCalls.map((call) => call.body.p_verified)).toEqual([true, false]);
    expect(verifiedCalls[0].body.p_address_id).toBe('11111111-1111-4111-8111-111111111111');

    // Поиск по списку
    await page.locator('#admin-search').fill('скрыт');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(1);
    await expect(page.locator('#admin-results-info')).toHaveText('Найдено: 1');
    await page.locator('#admin-search').fill('несуществующий');
    await expect(page.locator('#admin-empty')).toBeVisible();
    await expect(page.locator('#admin-empty-title')).toHaveText('Ничего не найдено');
    await page.locator('#admin-search').fill('');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(2);

    // Удаление с подтверждением переносит адрес в корзину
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

    const pad = (n) => String(n).padStart(2, '0');
    const fmtIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const future = new Date();
    future.setDate(future.getDate() + 7);
    const futureIso = fmtIso(future);
    const futureDisplay = `${pad(future.getDate())}.${pad(future.getMonth() + 1)}.${future.getFullYear()}`;
    const past = new Date();
    past.setDate(past.getDate() - 3);
    const pastIso = fmtIso(past);

    await login(page);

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
    await editDialog.locator('#edit-needed-until').fill(pastIso);
    await editDialog.locator('#edit-save').click();
    await expect(editDialog.locator('#err-edit-address')).toHaveText('Укажите улицу и дом.');
    await expect(editDialog.locator('#err-edit-description')).toContainText('хотя бы 10 символов');
    await expect(editDialog.locator('#err-edit-neededUntil')).toHaveText(
      'Дата должна быть не раньше сегодняшней.',
    );
    await expect(editDialog).toBeVisible();

    await editDialog.locator('#edit-address').fill('ул. Новая, 10');
    await editDialog.locator('#edit-who').fill('Семья из шести человек');
    await editDialog.locator('label.choice', { hasText: 'Лекарства' }).click();
    await editDialog.locator('#edit-needed-until').fill(futureIso);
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
    await expect(updatedItem).toContainText(`Нужно до: ${futureDisplay}`);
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
      p_needed_until: futureIso,
    });

    // Раздел «Жалобы»: список адресов на проверке, причины, комментарии и скрытие
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Жалобы' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Жалобы');
    await expect(page.locator('#admin-summary')).toHaveText('2 адреса на проверке');
    await expect(page.locator('#admin-toolbar')).toBeVisible();
    await expect(page.locator('#admin-search')).toHaveAttribute(
      'placeholder',
      'Поиск по городу, адресу, кто нуждается, причине или комментарию',
    );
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
      'Город;Адрес;Кто нуждается;Тип помощи;Описание;Контакт;Помощь оказана;Скрыт;Дата добавления;Нужно до;Проверен',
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
      `Сунжа;ул. Новая, 10;Семья из шести человек;Лекарства;Нужны лекарства на месяц по назначению врача.;+7 (900) 111-22-33;Нет;Нет;01.12.2026;${futureDisplay};Нет`,
    );

    expect(errors).toEqual([]);
  });

  test('поиск по жалобам в админ-панели', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const reportRequests = [];
    page.on('request', (request) => {
      if (request.url().includes('/rpc/admin_list_reports')) reportRequests.push(request.url());
    });
    await setupAdminMock(page);
    await login(page);
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Жалобы' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Жалобы');
    const search = page.locator('#admin-search');
    await expect(search).toBeVisible();
    await expect(search).toHaveAttribute(
      'placeholder',
      'Поиск по городу, адресу, кто нуждается, причине или комментарию',
    );
    const items = page.locator('#admin-list .admin-report-item');
    await expect(items).toHaveCount(2);
    await expect(page.locator('#admin-summary')).toHaveText('2 адреса на проверке');
    await expect.poll(() => reportRequests.length).toBe(1);

    const searches = [
      ['сунжа', 'ул. Общая, 5'],
      ['общая', 'ул. Общая, 5'],
      ['пяти', 'Семья из пяти человек'],
      ['спам', 'Спам или ошибка'],
      ['не существует', 'Адрес не существует'],
      ['номер', 'Ошибка в номере дома.'],
      ['назрань', 'ул. Скрытая, 1'],
      ['скрытая', 'ул. Скрытая, 1'],
      ['скрытый', 'Скрытый адрес'],
      ['проверьте', 'Проверьте адрес.'],
    ];
    for (const [query, expected] of searches) {
      await search.fill(query);
      await expect(items).toHaveCount(1);
      await expect(items.first()).toContainText(expected);
      await expect(page.locator('#admin-summary')).toHaveText('1 адрес на проверке');
    }
    expect(reportRequests).toHaveLength(1);

    await search.fill('нет такого');
    await expect(items).toHaveCount(0);
    await expect(page.locator('#admin-summary')).toHaveText('0 адресов на проверке');
    const empty = page.locator('#admin-empty');
    await expect(empty).toBeVisible();
    await expect(page.locator('#admin-empty-title')).toHaveText('Ничего не найдено');
    await expect(page.locator('#admin-empty-action')).toBeVisible();
    await expect(page.locator('#admin-empty-action')).toHaveText('Сбросить поиск');
    await page.locator('#admin-empty-action').click();
    await expect(search).toHaveValue('');
    await expect(page.locator('#admin-summary')).toHaveText('2 адреса на проверке');
    await expect(items).toHaveCount(2);
    await expect(empty).toBeHidden();

    await search.fill('общая');
    await expect(items).toHaveCount(1);
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Адреса' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Адреса');
    await expect(search).toHaveValue('');
    await search.fill('скрыт');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(1);
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Жалобы' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Жалобы');
    await expect(search).toHaveValue('общая');
    await expect(items).toHaveCount(1);
    expect(reportRequests).toHaveLength(1);

    expect(errors).toEqual([]);
  });

  test('счётчик жалоб на вкладке админ-панели', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const reportRequests = [];
    page.on('request', (request) => {
      if (request.url().includes('/rpc/admin_list_reports')) reportRequests.push(request.url());
    });
    await setupAdminMock(page);
    await login(page);

    // Жалобы загружаются в фоне при входе в панель, счётчик виден сразу
    const reportsCount = page.locator('#admin-reports-count');
    await expect(reportsCount).toBeVisible();
    await expect(reportsCount).toHaveText('2');
    await expect.poll(() => reportRequests.length).toBe(1);

    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Жалобы' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Жалобы');
    await expect(page.locator('#admin-list .admin-report-item')).toHaveCount(2);
    expect(reportRequests).toHaveLength(1);

    // Скрытие и возврат адреса не ломают счётчик
    const reportItems = page.locator('#admin-list .admin-report-item');
    await reportItems.first().getByRole('button', { name: 'Скрыть адрес' }).click();
    await expect(page.locator('#toast')).toHaveText('Адрес скрыт до проверки');
    await expect(reportsCount).toBeVisible();
    await expect(reportsCount).toHaveText('2');
    await reportItems.first().getByRole('button', { name: 'Вернуть в список' }).click();
    await expect(page.locator('#toast')).toHaveText('Адрес возвращён в список');
    await expect(reportsCount).toBeVisible();
    await expect(reportsCount).toHaveText('2');

    // Удаление адресов из жалоб уменьшает счётчик и скрывает его на нуле
    const dialog = page.locator('#delete-dialog');
    await reportItems.first().getByRole('button', { name: 'Удалить' }).click();
    await expect(dialog).toBeVisible();
    await dialog.locator('#delete-confirm').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес удалён');
    await expect(page.locator('#admin-summary')).toHaveText('1 адрес на проверке');
    await expect(reportsCount).toBeVisible();
    await expect(reportsCount).toHaveText('1');

    await reportItems.first().getByRole('button', { name: 'Удалить' }).click();
    await expect(dialog).toBeVisible();
    await dialog.locator('#delete-confirm').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#admin-summary')).toHaveText('Нет адресов на проверке');
    await expect(reportsCount).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('давно не подтверждённые адреса и корзина удалённых', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const now = Date.now();
    const freshIso = new Date(now - 2 * 86400000).toISOString();
    const oldConfirmedIso = new Date(now - 45 * 86400000).toISOString();
    const oldCreatedIso = new Date(now - 60 * 86400000).toISOString();
    const archivedIso = new Date(now - 86400000).toISOString();

    const { rpcCalls } = await setupAdminMock(page, {
      rows: [
        {
          id: 'aaaa1111-1111-4111-8111-111111111111',
          city: 'Сунжа',
          address: 'ул. Свежая, 1',
          who: 'Свежий адрес',
          category: 'food',
          description: 'Нужны продукты на неделю для семьи.',
          contact: '',
          is_demo: false,
          help_done: false,
          hidden: false,
          confirmed_at: freshIso,
          created_at: oldCreatedIso,
        },
        {
          id: 'bbbb2222-2222-4222-8222-222222222222',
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
          created_at: oldConfirmedIso,
        },
      ],
      reports: [],
      archive: [
        {
          id: 'cccc3333-3333-4333-8333-333333333333',
          city: 'Назрань',
          address: 'ул. Удалённая, 3',
          who: 'Удалённый адрес',
          category: 'other',
          description: 'Удалённая запись для проверки корзины.',
          contact: '',
          is_demo: false,
          help_done: false,
          hidden: false,
          confirmed_at: null,
          created_at: oldCreatedIso,
          deleted_at: archivedIso,
          reports: [
            { device_id: 'dev-1', reason: 'spam', comment: 'Спам', created_at: archivedIso },
            { device_id: 'dev-2', reason: 'other', comment: '', created_at: archivedIso },
          ],
          auto_archived: true,
        },
      ],
    });

    await login(page);
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(2);
    const freshItem = page.locator('#admin-list .admin-item', { hasText: 'ул. Свежая, 1' });
    const staleItem = page.locator('#admin-list .admin-item', { hasText: 'ул. Старая, 2' });
    await expect(freshItem).not.toContainText('Давно не подтверждался');
    await expect(staleItem).toContainText('Давно не подтверждался');

    // Фильтр «Давно не подтверждённые»
    await page.locator('#admin-stale-filter').click();
    await expect(page.locator('#admin-stale-filter')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(1);
    await expect(page.locator('#admin-list .admin-item')).toContainText('ул. Старая, 2');
    await expect(page.locator('#admin-results-info')).toHaveText('Найдено: 1');
    await page.locator('#admin-stale-filter').click();
    await expect(page.locator('#admin-stale-filter')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(2);

    // Удаление переносит адрес в корзину
    await staleItem.getByRole('button', { name: 'Удалить' }).click();
    const deleteDialog = page.locator('#delete-dialog');
    await expect(deleteDialog).toBeVisible();
    await expect(deleteDialog.locator('#delete-dialog-title')).toHaveText('Удалить адрес?');
    await expect(deleteDialog.locator('#delete-hint')).toContainText('«Удалённые»');
    await expect(deleteDialog.locator('#delete-confirm')).toHaveText('Удалить адрес');
    await deleteDialog.locator('#delete-confirm').click();
    await expect(deleteDialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес удалён');
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(1);

    // Раздел «Удалённые»
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Удалённые' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Удалённые');
    await expect(page.locator('#admin-summary')).toHaveText('2 адреса в корзине');
    await expect(page.locator('#admin-toolbar')).toBeHidden();
    await expect(page.locator('#admin-export')).toBeHidden();
    await expect(page.locator('#admin-stale-filter')).toBeHidden();
    const deletedItems = page.locator('#admin-list .admin-deleted-item');
    await expect(deletedItems).toHaveCount(2);
    const restoredCandidate = deletedItems.filter({ hasText: 'ул. Старая, 2 · Старый адрес' });
    await expect(restoredCandidate).toHaveCount(1);
    await expect(restoredCandidate.locator('.admin-deleted-meta')).toContainText('Удалён:');
    await expect(restoredCandidate.locator('.admin-deleted-meta')).toContainText('Жалоб: 0');
    const seededItem = deletedItems.filter({ hasText: 'ул. Удалённая, 3 · Удалённый адрес' });
    await expect(seededItem.locator('.admin-deleted-meta')).toContainText('Жалоб: 2');
    await expect(seededItem.locator('.admin-deleted-meta')).toContainText(
      'Архивирован автоматически',
    );

    // Восстановление возвращает адрес в общий список
    await restoredCandidate.getByRole('button', { name: 'Восстановить' }).click();
    await expect(page.locator('#toast')).toHaveText('Адрес восстановлен');
    await expect(deletedItems).toHaveCount(1);
    await expect(page.locator('#admin-summary')).toHaveText('1 адрес в корзине');
    const restoreCall = rpcCalls.find((call) => call.name === 'admin_restore_address');
    expect(restoreCall.body.p_address_id).toBe('bbbb2222-2222-4222-8222-222222222222');

    // Удаление навсегда с подтверждением
    await seededItem.getByRole('button', { name: 'Удалить навсегда' }).click();
    await expect(deleteDialog).toBeVisible();
    await expect(deleteDialog.locator('#delete-dialog-title')).toHaveText('Удалить навсегда?');
    await expect(deleteDialog.locator('#delete-hint')).toContainText('навсегда');
    await expect(deleteDialog.locator('#delete-confirm')).toHaveText('Удалить навсегда');
    await deleteDialog.locator('#delete-confirm').click();
    await expect(deleteDialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес удалён навсегда');
    await expect(page.locator('#admin-empty')).toBeVisible();
    await expect(page.locator('#admin-empty-title')).toHaveText('Удалённых адресов нет');
    await expect(page.locator('#admin-summary')).toHaveText('Удалённых адресов нет');
    const purgeCall = rpcCalls.find((call) => call.name === 'admin_purge_address');
    expect(purgeCall.body.p_address_id).toBe('cccc3333-3333-4333-8333-333333333333');

    // В разделе «Адреса» восстановленный адрес снова на месте
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Адреса' }).click();
    await expect(page.locator('#admin-list .admin-item')).toHaveCount(2);
    await expect(page.locator('#admin-list .admin-item', { hasText: 'ул. Старая, 2' })).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('сообщения, сводка и резервная копия', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const startDate = new Date(Date.UTC(2026, 10, 9));
    const weeks = Array.from({ length: 8 }, (_, index) => {
      const d = new Date(startDate.getTime() + index * 7 * 86400000);
      return {
        start: d.toISOString().slice(0, 10),
        new: index === 7 ? 2 : 0,
        confirmed: index === 6 ? 1 : 0,
        helped: index === 5 ? 1 : 0,
      };
    });
    const { rpcCalls } = await setupAdminMock(page, {
      feedback: [
        {
          id: 'feed-1',
          message: 'Первое сообщение от посетителя',
          contact: '+7 900 000-00-01',
          status: 'new',
          created_at: '2026-12-20T10:00:00+00:00',
        },
        {
          id: 'feed-2',
          message: 'Второе сообщение',
          contact: '',
          status: 'done',
          created_at: '2026-12-19T10:00:00+00:00',
        },
      ],
      importResult: { ok: true, addresses_added: 1, archive_added: 1 },
      stats: {
        total: 3,
        waiting: 2,
        weeks,
        categories: { food: 2, medicine: 1 },
        cities: [
          { city: 'Назрань', count: 2 },
          { city: 'Сунжа', count: 1 },
        ],
      },
    });

    await login(page);
    await expect(page.locator('#admin-feedback-count')).toBeVisible();
    await expect(page.locator('#admin-feedback-count')).toHaveText('1');

    // Раздел «Сообщения»
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Сообщения' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Сообщения');
    await expect(page.locator('#admin-summary')).toHaveText('2 сообщения · новых: 1');
    const feedbackItems = page.locator('#admin-list .admin-feedback-item');
    await expect(feedbackItems).toHaveCount(2);
    const newItem = feedbackItems.filter({ hasText: 'Первое сообщение от посетителя' });
    await expect(newItem).toContainText('Новое');
    await expect(newItem).toContainText('Контакт: +7 900 000-00-01');
    const doneItem = feedbackItems.filter({ hasText: 'Второе сообщение' });
    await expect(doneItem).toContainText('Обработано');

    await newItem.getByRole('button', { name: 'Отметить обработанным' }).click();
    await expect(page.locator('#toast')).toHaveText('Отмечено обработанным');
    await expect(newItem).toContainText('Обработано');
    await expect(page.locator('#admin-feedback-count')).toBeHidden();
    await expect(page.locator('#admin-summary')).toHaveText('2 сообщения · новых: 0');

    await newItem.getByRole('button', { name: 'Вернуть в новые' }).click();
    await expect(page.locator('#toast')).toHaveText('Возвращено в новые');
    await expect(page.locator('#admin-feedback-count')).toBeVisible();
    await expect(page.locator('#admin-feedback-count')).toHaveText('1');

    await doneItem.getByRole('button', { name: 'Удалить' }).click();
    const dialog = page.locator('#delete-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#delete-dialog-title')).toHaveText('Удалить сообщение?');
    await expect(dialog.locator('#delete-confirm')).toHaveText('Удалить');
    await dialog.locator('#delete-confirm').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Сообщение удалено');
    await expect(feedbackItems).toHaveCount(1);
    const statusCalls = rpcCalls.filter((call) => call.name === 'admin_set_feedback_status');
    expect(statusCalls.map((call) => call.body.p_status)).toEqual(['done', 'new']);

    // Раздел «Сводка»
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Сводка' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Сводка');
    await expect(page.locator('#admin-summary')).toHaveText('Всего адресов: 3 · ждут помощи: 2');
    await expect(page.locator('#admin-toolbar')).toBeHidden();
    await expect(page.locator('#admin-export')).toBeHidden();
    await expect(page.locator('#admin-backup')).toBeHidden();
    await expect(page.locator('.admin-chart-col')).toHaveCount(8);
    await expect(page.locator('.admin-chart')).toContainText('2');
    await expect(page.locator('.admin-chart-legend')).toHaveText(
      'Новые · Подтверждены · Помощь оказана',
    );
    await expect(page.locator('.admin-stats-total')).toContainText('За 8 недель: новые 2');
    const foodRow = page.locator('.admin-stats-list li', { hasText: 'Продукты' });
    await expect(foodRow).toContainText('2');
    const cityRow = page.locator('.admin-stats-list li', { hasText: 'Назрань' });
    await expect(cityRow).toContainText('2');

    // Резервная копия: скачивание и восстановление из файла
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Адреса' }).click();
    await expect(page.locator('#admin-backup')).toBeVisible();
    await page.locator('#admin-backup').click();
    const backupDialog = page.locator('#backup-dialog');
    await expect(backupDialog).toBeVisible();

    const [backupDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#backup-download').click(),
    ]);
    expect(backupDownload.suggestedFilename()).toMatch(/^sadaka-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const backupJson = JSON.parse(fs.readFileSync(await backupDownload.path(), 'utf8'));
    expect(backupJson.version).toBe(1);
    expect(Array.isArray(backupJson.addresses)).toBe(true);
    expect(Array.isArray(backupJson.archive)).toBe(true);

    const upload = {
      version: 1,
      addresses: [
        {
          id: '99999999-9999-4999-8999-999999999999',
          city: 'Магас',
          address: 'ул. Новая, 1',
          who: 'Новый',
          category: 'food',
          description: 'Импортированный адрес для проверки.',
          contact: '',
          created_at: new Date().toISOString(),
          reports: [],
        },
      ],
      archive: [
        {
          id: '88888888-8888-4888-8888-888888888888',
          city: 'Магас',
          address: 'ул. Архивная, 2',
          who: 'Архивный',
          category: 'other',
          description: 'Импортированная запись корзины.',
          contact: '',
          created_at: new Date().toISOString(),
          deleted_at: new Date().toISOString(),
          reports: [],
        },
      ],
    };
    await page.locator('#backup-file').setInputFiles({
      name: 'sadaka-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(upload)),
    });
    await expect(page.locator('#backup-summary')).toBeVisible();
    await expect(page.locator('#backup-summary')).toHaveText(
      'Будет добавлено: 1 адресов, 1 записей корзины.',
    );
    await expect(page.locator('#backup-import')).toBeEnabled();
    await page.locator('#backup-import').click();
    await expect(backupDialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Добавлено: 1 адресов, 1 записей корзины');
    const importCall = rpcCalls.find((call) => call.name === 'admin_import_backup');
    expect(importCall.body.p_data.addresses).toHaveLength(1);
    expect(importCall.body.p_data.archive).toHaveLength(1);

    expect(errors).toEqual([]);
  });

  test('статистика посещений сайта', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const pad = (n) => String(n).padStart(2, '0');
    const days = Array.from({ length: 30 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 11, 1 + index));
      return {
        day: `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`,
        visits: index === 29 ? 7 : index === 28 ? 3 : index === 27 ? 2 : 0,
      };
    });
    const { rpcCalls } = await setupAdminMock(page, {
      visits: { total: 52, today: 7, week: 20, month: 30, days },
    });

    await login(page);
    await expect(page.locator('#admin-metrika-link')).toBeHidden();
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Посещения' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Посещения');
    await expect(page.locator('#admin-summary')).toHaveText('Всего посещений: 52 · сегодня: 7');
    await expect(page.locator('#admin-toolbar')).toBeHidden();
    await expect(page.locator('#admin-export')).toBeHidden();
    await expect(page.locator('#admin-backup')).toBeHidden();
    await expect(page.locator('#admin-stale-filter')).toBeHidden();
    const metrikaLink = page.locator('#admin-metrika-link');
    await expect(metrikaLink).toBeVisible();
    await expect(metrikaLink).toHaveAttribute('href', 'https://metrika.yandex.ru/');
    await expect(metrikaLink).toHaveAttribute('target', '_blank');

    const chart = page.locator('.admin-chart--visits');
    await expect(chart.locator('.admin-chart-col')).toHaveCount(14);
    await expect(chart.locator('.admin-chart-value').last()).toHaveText('7');
    await expect(page.locator('.admin-stats-total')).toHaveText(
      'За 14 дней: 12 · в среднем в день: 0,9',
    );
    const totals = page.locator('.admin-stats-list li');
    await expect(totals.filter({ hasText: 'Сегодня' })).toContainText('7');
    await expect(totals.filter({ hasText: 'За 7 дней' })).toContainText('20');
    await expect(totals.filter({ hasText: 'За 30 дней' })).toContainText('30');
    await expect(totals.filter({ hasText: 'За всё время' })).toContainText('52');

    // Переключатель периода пересчитывает график из уже загруженных данных
    const periodGroup = page.locator('.visits-period');
    await expect(periodGroup.locator('input[name="visitsPeriod"]')).toHaveCount(3);
    await expect(periodGroup.locator('input[value="14"]')).toBeChecked();
    await periodGroup.locator('label.segmented-option', { hasText: '7 дней' }).click();
    await expect(chart.locator('.admin-chart-col')).toHaveCount(7);
    await expect(page.locator('.admin-stats-total')).toHaveText(
      'За 7 дней: 12 · в среднем в день: 1,7',
    );
    await expect(totals.filter({ hasText: 'За 7 дней' })).toContainText('20');

    await periodGroup.locator('label.segmented-option', { hasText: '30 дней' }).click();
    await expect(chart.locator('.admin-chart-col')).toHaveCount(30);
    await expect(chart).toHaveClass(/admin-chart--visits--dense/);
    await expect(page.locator('.admin-stats-total')).toHaveText(
      'За 30 дней: 12 · в среднем в день: 0,4',
    );
    const overflow30 = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow30).toBeLessThanOrEqual(1);

    await periodGroup.locator('label.segmented-option', { hasText: '7 дней' }).click();
    await expect(periodGroup.locator('input[value="7"]')).toBeChecked();
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Адреса' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Адреса');
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Посещения' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Посещения');
    await expect(page.locator('.visits-period input[value="7"]')).toBeChecked();
    await expect(chart.locator('.admin-chart-col')).toHaveCount(7);

    const exportButton = page.locator('.admin-visits-export');
    await expect(exportButton).toBeVisible();
    await expect(exportButton).toHaveText('Выгрузить CSV');
    const [visitsDownload] = await Promise.all([
      page.waitForEvent('download'),
      exportButton.click(),
    ]);
    expect(visitsDownload.suggestedFilename()).toMatch(
      /^sadaka-посещения-\d{4}-\d{2}-\d{2}\.csv$/,
    );
    const visitsCsv = fs.readFileSync(await visitsDownload.path(), 'utf8');
    expect(visitsCsv.charCodeAt(0)).toBe(0xfeff);
    const visitsLines = visitsCsv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(visitsLines).toEqual([
      'Дата;Посещения',
      '24.12.2026;0',
      '25.12.2026;0',
      '26.12.2026;0',
      '27.12.2026;0',
      '28.12.2026;2',
      '29.12.2026;3',
      '30.12.2026;7',
    ]);
    await expect(page.locator('.visits-period input[value="7"]')).toBeChecked();
    await expect(chart.locator('.admin-chart-col')).toHaveCount(7);
    await expect(page.locator('.admin-stats-total')).toHaveText(
      'За 7 дней: 12 · в среднем в день: 1,7',
    );
    expect(rpcCalls.filter((call) => call.name === 'admin_visits')).toHaveLength(1);

    const visitCall = rpcCalls.find((call) => call.name === 'admin_visits');
    expect(visitCall.body.p_password).toBe(ADMIN_PASSWORD);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('без посещений кнопка выгрузки CSV скрыта', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await setupAdminMock(page);
    await login(page);
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Посещения' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Посещения');
    await expect(page.locator('#admin-empty')).toBeVisible();
    await expect(page.locator('#admin-empty-title')).toHaveText('Посещений пока нет');
    await expect(page.locator('.admin-visits-export')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('материалы для печати: плакат и листовка с QR-кодом', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await setupAdminMock(page);
    await page.addInitScript(() => {
      window.__printCalls = 0;
      window.print = () => {
        window.__printCalls += 1;
      };
    });

    await login(page);
    await page.locator('#admin-tabs label.segmented-option', { hasText: 'Материалы' }).click();
    await expect(page.locator('#admin-panel-title')).toHaveText('Материалы');
    await expect(page.locator('#admin-toolbar')).toBeHidden();
    await expect(page.locator('#admin-export')).toBeHidden();
    await expect(page.locator('#admin-backup')).toBeHidden();
    await expect(page.locator('#admin-stale-filter')).toBeHidden();

    const preview = page.locator('#materials-preview');
    await expect(preview).toBeVisible();
    await expect(preview.locator('svg')).toHaveCount(2);
    await expect(preview).toContainText('Помощь рядом');
    await expect(preview).toContainText('Сайт не собирает деньги');
    await expect(page.locator('#admin-summary')).toHaveText('Плакат A4 · Все города');

    const select = page.locator('#material-city');
    await expect(select).toHaveValue('');
    await expect(select.locator('option', { hasText: 'Назрань' })).toHaveCount(1);
    await select.selectOption('Назрань');
    await expect(page.locator('#admin-summary')).toHaveText('Плакат A4 · Назрань');
    await expect(preview).toContainText('Назрань');

    await page.locator('label.segmented-option', { hasText: 'Листовка' }).click();
    await expect(page.locator('#admin-summary')).toHaveText('Листовка A5 · Назрань');
    await expect(preview.locator('svg').first()).toHaveAttribute('viewBox', '0 0 559 794');

    await page.locator('#material-print').click();
    expect(await page.evaluate(() => window.__printCalls)).toBe(1);
    await expect(page.locator('#materials-print > svg')).toHaveCount(1);
    await expect(page.locator('#materials-print > svg')).toHaveAttribute(
      'viewBox',
      '0 0 559 794',
    );
    await expect(page.locator('body')).toHaveClass(/materials-printing/);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.locator('body')).not.toHaveClass(/materials-printing/);
    await expect(page.locator('#materials-print svg')).toHaveCount(0);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });
});
