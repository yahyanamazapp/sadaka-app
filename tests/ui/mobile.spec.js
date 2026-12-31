'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

async function expectNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe('Садака — телефон', () => {
  test('мобильный главный экран, выбор города или села и новый населённый пункт из листа', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/');
    await expect(page).toHaveTitle(/Садака/);
    await expect(page.locator('.cities-panel')).toBeHidden();
    await expect(page.locator('#city-select-mobile')).toBeVisible();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#cards .card.card--demo')).toHaveCount(3);
    await expectNoHorizontalOverflow(page);

    // Лист выбора города или села
    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await expect(cityDialog).toBeVisible();
    await expect(cityDialog.getByRole('heading', { name: 'Город или село' })).toBeVisible();
    expect(await cityDialog.locator('.city-row').count()).toBeGreaterThanOrEqual(122);
    await cityDialog.locator('#city-search-sheet').fill('сунж');
    await expect(cityDialog.locator('.city-row')).toHaveCount(1);
    await expect(cityDialog.locator('.city-row')).toContainText('Сунжа');
    await expect(cityDialog.locator('.city-row')).toContainText('1 адрес');
    await cityDialog.locator('.city-row').click();
    await expect(cityDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#mobile-city-meta')).toHaveText('1 адрес · сменить город или село');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('Оплата жилья');
    await expectNoHorizontalOverflow(page);

    // Поиск несуществующего населённого пункта предлагает добавить адрес с этим названием
    await page.locator('#city-select-mobile').click();
    await cityDialog.locator('#city-search-sheet').fill('Уфа');
    await expect(cityDialog.locator('.city-row')).toHaveCount(0);
    await expect(cityDialog.locator('#cities-sheet-empty')).toBeVisible();
    await cityDialog.locator('#city-sheet-add').click();

    const addDialog = page.locator('#add-dialog');
    await expect(addDialog).toBeVisible();
    await expect(addDialog.locator('input[name="cityMode"][value="new"]')).toBeChecked();
    await expect(addDialog.locator('#add-city-new')).toHaveValue('Уфа');
    await addDialog.locator('.sheet-head [data-close-dialog]').click();
    await expect(addDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');

    // Фильтр по типу помощи и пустое состояние
    const filters = page.locator('#category-filters');
    await filters.getByRole('button', { name: 'Оплата жилья' }).click();
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('Семья с ребёнком с инвалидностью');
    await filters.getByRole('button', { name: 'Другое' }).click();
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#empty-title')).toHaveText('Ничего не найдено');
    await page.locator('#empty-action').click();
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#results-info')).toBeHidden();
    await expectNoHorizontalOverflow(page);

    expect(errors).toEqual([]);
  });

  test('кнопка «Наверх» появляется при прокрутке и возвращает к началу', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/');
    await expect(page.locator('#cards .card.card--demo')).toHaveCount(3);
    const scrollTop = page.getByRole('button', { name: 'Наверх' });
    await expect(scrollTop).toBeHidden();

    await page.evaluate(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(480);
    await expect(scrollTop).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await scrollTop.click();
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);
    await expect(scrollTop).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('мобильная форма и маршруты на iPhone', async ({ page }, testInfo) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/');
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');

    await page.locator('#add-open').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('input[name="cityMode"][value="existing"]')).toBeChecked();
    await expect(dialog.locator('#add-city-select')).toHaveValue('Назрань');

    await dialog.locator('#add-address').fill('ул. Тутаевой, 12');
    await dialog.locator('#add-who').fill('Соседская семья');
    await dialog.locator('label.choice', { hasText: 'Продукты' }).click();
    await dialog.locator('#add-description').fill('Нужны продукты на неделю для семьи из четырёх человек.');
    await dialog.locator('label.checkbox').click();
    await expect(dialog.locator('#add-consent')).toBeChecked();
    await dialog.locator('#add-submit').click();
    await expect(dialog).toBeHidden();

    await expect(page.locator('#city-heading')).toHaveText('Назрань');
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    const card = page.locator('#cards .card').first();
    await expect(card).toContainText('Соседская семья');
    await expect(card).toContainText('ул. Тутаевой, 12');
    await expect(card.locator('[data-slot="demo-badge"]')).toBeHidden();
    await expect(card.locator('[data-slot="hide"]')).toBeHidden();
    await expect(card.locator('[data-slot="call"]')).toBeHidden();
    await expect(card.locator('[data-slot="contact-row"]')).toBeHidden();
    await expect(page.locator('#cards .card', { hasText: 'ул. Тутаевой, 12' })).toHaveCount(1);

    // На iPhone первым предлагается Apple Maps
    await card.getByRole('button', { name: 'Маршрут' }).click();
    const routeDialog = page.locator('#route-dialog');
    await expect(routeDialog).toBeVisible();
    await expect(routeDialog.locator('.route-option')).toHaveCount(4);
    await expect(routeDialog.locator('.route-option').first()).toHaveAttribute(
      'data-provider',
      'apple',
    );
    await expect(routeDialog.locator('.route-option').first()).toContainText('Рекомендуем');
    await expect(routeDialog.locator('.route-option').first()).toHaveAttribute(
      'href',
      /^https:\/\/maps\.apple\.com\/\?daddr=/,
    );

    const encoded = encodeURIComponent('Назрань, ул. Тутаевой, 12');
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
    await expectNoHorizontalOverflow(page);

    // Снимки экрана для проверки вёрстки
    await page.locator('#city-select-mobile').click();
    await expect(page.locator('#city-dialog')).toBeVisible();
    const file = testInfo.outputPath('mobile-city-sheet.png');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file });

    await page.keyboard.press('Escape');
    await expect(page.locator('#city-dialog')).toBeHidden();
    await page.locator('#add-open').click();
    await expect(dialog).toBeVisible();
    const formFile = testInfo.outputPath('mobile-add-form.png');
    fs.mkdirSync(path.dirname(formFile), { recursive: true });
    await page.screenshot({ path: formFile });

    expect(errors).toEqual([]);
  });
});
