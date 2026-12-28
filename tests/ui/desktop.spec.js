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
  test('главный экран: города, поиск, фильтр по типу помощи', async ({ page }, testInfo) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/');
    await expect(page).toHaveTitle(/Садака/);
    await expect(page.getByRole('heading', { level: 1, name: 'Помощь рядом' })).toBeVisible();
    await expect(page.locator('.mobile-city')).toBeHidden();

    const sidebar = page.locator('.cities-panel');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole('button', { name: /Грозный/ })).toContainText(/3 адреса|4 адреса/);
    await expect(sidebar.getByRole('button', { name: /Махачкала/ })).toContainText('2 адреса');
    await expect(sidebar.getByRole('button', { name: /Казань/ })).toContainText('1 адрес');

    await expect(page.locator('#city-heading')).toHaveText('Грозный');
    const demoCards = page.locator('#cards .card.card--demo');
    await expect(demoCards).toHaveCount(3);

    const miraCard = page.locator('#cards .card', { hasText: 'ул. Мира, 14' });
    await expect(miraCard).toContainText('Семья с детьми');
    await expect(miraCard).toContainText('Продукты');
    await expect(miraCard).toContainText('Пример');
    await expect(miraCard.getByRole('link', { name: 'Позвонить' })).toHaveAttribute(
      'href',
      'tel:+79000000001',
    );

    const noPhoneCard = page.locator('#cards .card', { hasText: 'ул. Гагарина, 7' });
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
    await expect(page.locator('#category-filters')).toHaveAttribute('aria-label', 'Тип помощи');
    await filters.getByRole('button', { name: 'Одежда' }).click();
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('Многодетная семья');
    await filters.getByRole('button', { name: 'Все' }).click();
    await expect(demoCards).toHaveCount(3);

    // Поиск города в боковой панели
    await page.locator('#city-search-side').fill('маха');
    await expect(sidebar.locator('.city-row')).toHaveCount(1);
    await sidebar.getByRole('button', { name: /Махачкала/ }).click();
    await expect(page.locator('#city-heading')).toHaveText('Махачкала');
    await expect(page.locator('#cards .card')).toHaveCount(2);
    await expect(page.locator('#results-info')).toBeHidden();

    await page.locator('#city-search-side').fill('нетакого');
    await expect(page.locator('#cities-side-empty')).toBeVisible();
    await page.locator('#city-search-side').fill('');
    await expect(sidebar.locator('.city-row')).toHaveCount(3);

    // Поиск по описанию внутри выбранного города
    await page.locator('#address-search').fill('коляск');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 1');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('Одинокий мужчина');
    await expect(page.locator('#address-search-clear')).toBeVisible();
    await page.locator('#address-search-clear').click();
    await expect(page.locator('#address-search')).toHaveValue('');
    await expect(page.locator('#cards .card')).toHaveCount(2);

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
    await page.locator('.cities-panel').getByRole('button', { name: /Казань/ }).click();
    await expect(page.locator('#city-heading')).toHaveText('Казань');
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

    const encoded = encodeURIComponent('Казань, ул. Баумана, 9');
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
    expect(clipboard).toBe('Казань, ул. Баумана, 9');

    // Телефон
    await expect(card.getByRole('link', { name: 'Позвонить' })).toHaveAttribute(
      'href',
      'tel:+79000000004',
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
    await expect(page.locator('#city-heading')).toHaveText('Казань');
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
    await expect(page.locator('.brand')).toBeVisible();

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

  test('форма: проверка полей, публикация нового адреса и повторное открытие', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#cards .card').first()).toBeVisible();

    await page.locator('#add-open').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Добавить адрес' })).toBeVisible();
    await expect(dialog.locator('.notice')).toContainText('Адрес будет опубликован');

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

    // В режиме нового города без названия появляется ошибка города
    await dialog.locator('label.segmented-option', { hasText: 'Новый город' }).click();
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

    // Повторное добавление в тот же город в другом регистре не создаёт дубль
    await page.locator('#add-open').click();
    await expect(dialog).toBeVisible();
    await dialog.locator('label.segmented-option', { hasText: 'Новый город' }).click();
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
  });
});
