'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

async function saveScreenshot(page, testInfo, name, options = {}) {
  const file = testInfo.outputPath(name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, ...options });
}

test.describe('Садака — десктоп', () => {
  test('главный экран: города и сёла Ингушетии, поиск, фильтр по типу помощи', async ({ page }, testInfo) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/');
    await expect(page).toHaveTitle(/Садака/);
    await expect(page.getByRole('heading', { level: 1, name: 'Помощь рядом' })).toBeVisible();
    await expect(page.locator('.mobile-city')).toBeHidden();
    await expect(page.locator('#stat-cities')).toHaveText('122');
    await expect(page.locator('#stat-total')).toHaveText('9');
    await expect(page.locator('#hero-summary')).toBeVisible();
    await expect(page.locator('#hero-summary')).toHaveAttribute('open', '');
    await expect(page.locator('#summary-needed')).toHaveText('9');
    await expect(page.locator('#summary-done')).toHaveText('0');
    await expect(page.locator('#summary-cities')).toHaveText('7');

    const sidebar = page.locator('.cities-panel');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole('heading', { name: 'Города и сёла' })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: /Назрань/ })).toContainText('3 адреса');
    await expect(sidebar.getByRole('button', { name: /Сунжа/ })).toContainText('1 адрес');
    await expect(sidebar.getByRole('button', { name: /Джейрах/ })).toContainText('1 адрес');
    await expect(sidebar.getByRole('button', { name: /Экажево/ })).toContainText('1 адрес');
    await expect(sidebar.locator('.city-row')).toHaveCount(122);

    // Пустое село из справочника тоже есть в списке — с нулём адресов
    await page.locator('#city-search-side').fill('вознес');
    await expect(sidebar.locator('.city-row')).toHaveCount(1);
    await expect(sidebar.locator('.city-row')).toContainText('Вознесенская');
    await expect(sidebar.locator('.city-row')).toContainText('0 адресов');
    await page.locator('#city-search-side').fill('');
    await expect(sidebar.locator('.city-row')).toHaveCount(122);

    await expect(page.locator('#city-heading')).toHaveText('Назрань');
    const demoCards = page.locator('#cards .card.card--demo');
    await expect(demoCards).toHaveCount(3);

    const baseCard = page.locator('#cards .card', { hasText: 'пр-т Базоркина, 14' });
    await expect(baseCard).toContainText('Семья с детьми');
    await expect(baseCard).toContainText('Продукты');
    await expect(baseCard).toContainText('Пример');
    await expect(baseCard.getByRole('button', { name: 'Поделиться' })).toBeVisible();
    await expect(baseCard.getByRole('button', { name: 'В избранное' })).toBeVisible();
    await expect(baseCard.locator('[data-slot="done"]')).toBeHidden();
    await expect(baseCard.locator('[data-slot="report"]')).toBeHidden();
    await expect(baseCard.getByRole('link', { name: 'Позвонить' })).toHaveAttribute(
      'href',
      'tel:+79000000001',
    );

    const noPhoneCard = page.locator('#cards .card', { hasText: 'ул. Московская, 31' });
    await expect(noPhoneCard.locator('[data-slot="call"]')).toBeHidden();
    await expect(noPhoneCard.locator('[data-slot="contact-row"]')).toBeHidden();

    await saveScreenshot(page, testInfo, 'desktop-home.png', { fullPage: true });

    // Поиск без результатов и сброс
    await page.locator('#address-search').fill('коляск');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 0');
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#empty-title')).toHaveText('Ничего не найдено');
    await page.locator('#empty-action').click();
    await expect(page.locator('#address-search')).toHaveValue('');
    await expect(demoCards).toHaveCount(3);

    // Фильтр по категориям
    const filters = page.locator('#category-filters');
    await filters.getByRole('button', { name: 'Лекарства' }).click();
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('Пожилая женщина');
    await filters.getByRole('button', { name: 'Одежда' }).click();
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('Многодетная семья');
    await filters.getByRole('button', { name: 'Все' }).click();
    await expect(demoCards).toHaveCount(3);

    // Поиск города в боковой панели и переход в Сунжу
    await page.locator('#city-search-side').fill('сунж');
    await expect(sidebar.locator('.city-row')).toHaveCount(1);
    await sidebar.getByRole('button', { name: /Сунжа/ }).click();
    await expect(page.locator('#city-heading')).toHaveText('Сунжа');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('Семья с ребёнком с инвалидностью');
    await expect(page.locator('#cards .card')).toContainText('Оплата жилья');
    await expect(page.locator('#cards .card').locator('[data-slot="call"]')).toBeHidden();
    await expect(page.locator('#results-info')).toBeHidden();

    // Поиск по описанию внутри выбранного города
    await page.locator('#address-search').fill('льгот');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 1');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#address-search-clear')).toBeVisible();
    await page.locator('#address-search-clear').click();
    await expect(page.locator('#address-search')).toHaveValue('');
    await expect(page.locator('#cards .card')).toHaveCount(1);

    // Село без адресов: пустое состояние и кнопка добавления
    await page.locator('#city-search-side').fill('али-юрт');
    await expect(sidebar.locator('.city-row')).toHaveCount(1);
    await expect(sidebar.locator('.city-row')).toContainText('0 адресов');
    await sidebar.locator('.city-row').click();
    await expect(page.locator('#city-heading')).toHaveText('Али-Юрт');
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#empty-title')).toHaveText('Пока нет адресов');
    await expect(page.locator('#empty-text')).toContainText('населённом пункте');
    await expect(page.locator('#empty-action')).toHaveText('Добавить адрес');
    await expect(page.locator('#demos-hide-all')).toBeHidden();
    await expect(page.locator('#demos-show-hidden')).toBeHidden();

    // Возврат в Назрань
    await page.locator('#city-search-side').fill('наз');
    await expect(sidebar.locator('.city-row')).toHaveCount(1);
    await sidebar.locator('.city-row').click();
    await expect(page.locator('#city-heading')).toHaveText('Назрань');
    await expect(demoCards).toHaveCount(3);
    await expect(page.locator('#empty-state')).toBeHidden();
    await page.locator('#city-search-side').fill('');
    await expect(sidebar.locator('.city-row')).toHaveCount(122);

    expect(errors).toEqual([]);
  });

  test('маршрут, копирование, звонок, примеры и тема оформления', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    await page.goto('/');
    await page.locator('.cities-panel').getByRole('button', { name: /Джейрах/ }).click();
    await expect(page.locator('#city-heading')).toHaveText('Джейрах');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    const card = page.locator('#cards .card').first();

    // Выбор навигатора
    await card.getByRole('button', { name: 'Маршрут' }).click();
    const routeDialog = page.locator('#route-dialog');
    await expect(routeDialog).toBeVisible();
    await expect(routeDialog.locator('.route-option')).toHaveCount(4);

    const providers = await routeDialog.locator('.route-option').evaluateAll((nodes) =>
      nodes.map((node) => ({ id: node.dataset.provider, href: node.getAttribute('href') })),
    );
    expect(providers.map((item) => item.id)).toEqual(['google', 'yandex', '2gis', 'apple']);

    const encoded = encodeURIComponent('Джейрах, ул. Центральная, 2');
    for (const provider of providers) expect(provider.href).toContain(encoded);
    await expect(routeDialog.locator('[data-provider="apple"]')).toHaveAttribute(
      'href',
      `https://maps.apple.com/?daddr=${encoded}&dirflg=d`,
    );
    await expect(routeDialog.locator('[data-provider="yandex"]')).toHaveAttribute(
      'href',
      `https://yandex.ru/maps/?rtext=~${encoded}&rtt=auto`,
    );
    await expect(routeDialog.locator('[data-provider="google"]')).toHaveAttribute(
      'href',
      `https://www.google.com/maps/dir/?api=1&destination=${encoded}`,
    );
    await expect(routeDialog.locator('[data-provider="2gis"]')).toHaveAttribute(
      'href',
      `https://2gis.ru/search/${encoded}`,
    );
    await routeDialog.locator('[data-close-dialog]').click();
    await expect(routeDialog).toBeHidden();

    // Копирование адреса
    await card.getByRole('button', { name: 'Скопировать адрес' }).click();
    await expect(page.locator('#toast')).toHaveText('Адрес скопирован');
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe('Джейрах, ул. Центральная, 2');

    // Телефон
    await expect(card.getByRole('link', { name: 'Позвонить' })).toHaveAttribute(
      'href',
      'tel:+79000000005',
    );

    // Скрытие и возврат примеров (сохраняется на устройстве)
    await card.getByRole('button', { name: 'Скрыть' }).click();
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#empty-title')).toHaveText('Примеры скрыты');
    await expect(page.locator('#demos-show-hidden')).toContainText('Показать примеры (1)');
    await page.locator('#demos-show-hidden').click();
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#empty-state')).toBeHidden();

    await page.reload();
    await expect(page.locator('#city-heading')).toHaveText('Джейрах');
    await expect(page.locator('#cards .card')).toHaveCount(1);

    await page.locator('#demos-hide-all').click();
    await expect(page.locator('#empty-state')).toBeVisible();
    await page.reload();
    await expect(page.locator('#empty-state')).toBeVisible();
    await page.locator('#demos-show-hidden').click();
    await expect(page.locator('#cards .card')).toHaveCount(1);

    // Тема: тёмная, светлая, как в системе
    await page.locator('#theme-open').click();
    const themeDialog = page.locator('#theme-dialog');
    await expect(themeDialog).toBeVisible();
    await themeDialog.locator('label.theme-option', { hasText: 'Тёмная' }).click();
    await expect(themeDialog).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme-pref', 'dark');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme-pref', 'dark');
    await expect(page.locator('#brand-link')).toBeVisible();

    await page.locator('#theme-open').click();
    await themeDialog.locator('label.theme-option', { hasText: 'Светлая' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.locator('#theme-open').click();
    await themeDialog.locator('label.theme-option', { hasText: 'Как в системе' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme-pref', 'system');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    expect(errors).toEqual([]);
  });

  test('форма: проверка полей, публикация в новый город и в село из справочника', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#cards .card').first()).toBeVisible();

    await page.locator('#add-open').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Добавить адрес' })).toBeVisible();
    await expect(dialog.locator('.notice')).toContainText('Адрес будет опубликован');
    await expect(dialog.locator('input[name="cityMode"][value="existing"]')).toBeChecked();
    await expect(dialog.locator('#add-city-select')).toHaveValue('Назрань');

    // Пустая отправка показывает ошибки обязательных полей
    await dialog.locator('#add-submit').click();
    await expect(dialog.locator('#err-city')).toBeHidden();
    await expect(dialog.locator('#err-address')).toBeVisible();
    await expect(dialog.locator('#err-who')).toBeVisible();
    await expect(dialog.locator('#err-category')).toBeVisible();
    await expect(dialog.locator('#err-description')).toBeVisible();
    await expect(dialog.locator('#err-consent')).toBeVisible();
    await expect(dialog.locator('#err-contact')).toBeHidden();

    // Закрытие и повторное открытие очищают ошибки
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.locator('#add-open').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#err-address')).toBeHidden();
    await expect(dialog.locator('#err-consent')).toBeHidden();

    // В режиме «Другой» без названия появляется ошибка города или села
    await dialog.locator('label.segmented-option', { hasText: 'Другой' }).click();
    await expect(dialog.locator('input[name="cityMode"][value="new"]')).toBeChecked();
    await expect(dialog.locator('#add-city-new')).toBeVisible();
    await dialog.locator('#add-submit').click();
    await expect(dialog.locator('#err-city')).toBeVisible();
    await expect(dialog.locator('#err-address')).toBeVisible();

    // Заполняем и публикуем адрес в новом городе
    await dialog.locator('#add-city-new').fill('Нальчик');
    await dialog.locator('#add-address').fill('ул. Толстого, 5');
    await dialog.locator('#add-who').fill('Семья с детьми');
    await dialog.locator('label.choice', { hasText: 'Одежда' }).click();
    await dialog.locator('#add-description').fill('Нужна тёплая одежда для двоих детей на зиму.');
    await expect(dialog.locator('#desc-counter')).toHaveText('44 / 600');
    await dialog.locator('#add-contact').fill('+7 (999) 111-22-33');
    await dialog.locator('label.checkbox').click();
    await expect(dialog.locator('#add-consent')).toBeChecked();
    await dialog.locator('#add-submit').click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('#city-heading')).toHaveText('Нальчик');
    await expect(page.locator('#cards .card')).toHaveCount(1);

    const newCard = page.locator('#cards .card').first();
    await expect(newCard).toContainText('Семья с детьми');
    await expect(newCard).toContainText('ул. Толстого, 5');
    await expect(newCard).toContainText('Одежда');
    await expect(newCard.locator('[data-slot="demo-badge"]')).toBeHidden();
    await expect(newCard.locator('[data-slot="hide"]')).toBeHidden();
    await expect(newCard.getByRole('link', { name: 'Позвонить' })).toHaveAttribute(
      'href',
      'tel:+79991112233',
    );
    await expect(page.locator('#toast')).toHaveText('Адрес опубликован');
    await expect(
      page.locator('.cities-panel').getByRole('button', { name: /Нальчик/ }),
    ).toContainText('1 адрес');

    // Адрес сохранился на сервере и виден после перезагрузки
    await page.reload();
    await expect(page.locator('#city-heading')).toHaveText('Нальчик');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('ул. Толстого, 5');

    const apiData = await page.evaluate(async () => {
      const response = await fetch('/api/addresses');
      return response.json();
    });
    const saved = apiData.addresses.find((item) => item.address === 'ул. Толстого, 5');
    expect(saved).toBeTruthy();
    expect(saved.isDemo).toBe(false);
    expect(saved.city).toBe('Нальчик');
    expect(saved.contact).toBe('+7 (999) 111-22-33');
    expect(apiData.settlements).toHaveLength(122);

    // Повторное добавление в тот же город в другом регистре не создаёт дубль
    await page.locator('#add-open').click();
    await expect(dialog).toBeVisible();
    await dialog.locator('label.segmented-option', { hasText: 'Другой' }).click();
    await dialog.locator('#add-city-new').fill('нальчик');
    await dialog.locator('#add-address').fill('ул. Ленина, 1');
    await dialog.locator('#add-who').fill('Пожилой человек');
    await dialog.locator('label.choice', { hasText: 'Лекарства' }).click();
    await dialog.locator('#add-description').fill('Нужны лекарства от давления на месяц.');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('#city-heading')).toHaveText('Нальчик');
    await expect(page.locator('#cards .card')).toHaveCount(2);
    const nalchikRows = page.locator('.cities-panel .city-row', { hasText: 'Нальчик' });
    await expect(nalchikRows).toHaveCount(1);
    await expect(nalchikRows).toContainText('2 адреса');

    // Название села из справочника в нижнем регистре приводится к официальному
    await page.locator('#add-open').click();
    await expect(dialog).toBeVisible();
    await dialog.locator('label.segmented-option', { hasText: 'Другой' }).click();
    await dialog.locator('#add-city-new').fill('али-юрт');
    await dialog.locator('#add-address').fill('ул. Школьная, 3');
    await dialog.locator('#add-who').fill('Семья с детьми');
    await dialog.locator('label.choice', { hasText: 'Продукты' }).click();
    await dialog.locator('#add-description').fill('Нужны продукты для семьи на неделю.');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('#city-heading')).toHaveText('Али-Юрт');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('ул. Школьная, 3');
    const aliRows = page.locator('.cities-panel .city-row', { hasText: 'Али-Юрт' });
    await expect(aliRows).toHaveCount(1);
    await expect(aliRows).toContainText('1 адрес');
  });

  test('кнопка «Поделиться» в шапке выбранного города', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('/');
    await expect(page.locator('#city-heading')).toHaveText('Назрань');
    const share = page.locator('.city-header [data-city-share]');
    await expect(share).toBeVisible();
    await expect(share).toHaveText('Поделиться');
    await expect(page.locator('.city-share-button--mobile')).toBeHidden();

    await page.locator('#search-scope label.segmented-option', { hasText: 'Везде' }).click();
    await expect(page.locator('#city-heading')).toHaveText('Поиск по всей Ингушетии');
    await expect(share).toBeHidden();
    await page.locator('#search-scope label.segmented-option', { hasText: 'В этом городе' }).click();
    await expect(page.locator('#city-heading')).toHaveText('Назрань');
    await expect(share).toBeVisible();

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'share', {
        value: async (data) => {
          window.__sharedCity = data;
        },
        configurable: true,
      });
    });
    await share.click();
    await page.waitForFunction(() => Boolean(window.__sharedCity));
    const shared = await page.evaluate(() => window.__sharedCity);
    expect(shared.text).toBe('Садака — помощь рядом. Назрань');
    expect(shared.url).toBe(
      `http://127.0.0.1:4173/?city=${encodeURIComponent('Назрань')}`,
    );
    expect(errors).toEqual([]);
  });
});
