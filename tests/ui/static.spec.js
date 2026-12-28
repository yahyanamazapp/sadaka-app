'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

test.describe('Садака — версия для GitHub Pages', () => {
  test('загружается без сервера, показывает справочник и сохраняет адрес на устройстве', async ({ page }, testInfo) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/sadaka-app/?static=1');
    await expect(page).toHaveTitle(/Садака/);
    await expect(page.getByRole('heading', { level: 1, name: 'Помощь рядом' })).toBeVisible();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#cards .card.card--demo')).toHaveCount(3);
    await expect(page.locator('#storage-note-text')).toContainText('GitHub Pages');
    await expect(page.locator('#stat-total')).toHaveText('9');
    await expect(page.locator('#stat-cities')).toHaveText('122');

    // Справочник всех городов и сёл Ингушетии доступен в статической версии
    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await expect(cityDialog).toBeVisible();
    await expect(cityDialog.locator('.city-row')).toHaveCount(122);
    await cityDialog.locator('#city-search-sheet').fill('экаж');
    await expect(cityDialog.locator('.city-row')).toHaveCount(1);
    await cityDialog.locator('.city-row').click();
    await expect(cityDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Экажево');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('ул. Центральная, 8');

    // Новый адрес в селе из справочника сохраняется в localStorage
    await page.locator('#add-open').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('label.segmented-option', { hasText: 'Другой' }).click();
    await dialog.locator('#add-city-new').fill('али-юрт');
    await dialog.locator('#add-address').fill('ул. Школьная, 3');
    await dialog.locator('#add-who').fill('Семья с детьми');
    await dialog.locator('label.choice', { hasText: 'Продукты' }).click();
    await dialog.locator('#add-description').fill('Нужны продукты для семьи на неделю.');
    await dialog.locator('#add-contact').fill('+7 (900) 000-00-07');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Али-Юрт');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('ул. Школьная, 3');
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён на этом устройстве');

    // После перезагрузки адрес остаётся на устройстве
    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Али-Юрт');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('ул. Школьная, 3');

    // В общем списке городов и сёл адрес учтён
    await page.locator('#city-select-mobile').click();
    await expect(cityDialog).toBeVisible();
    const aliRow = cityDialog.locator('.city-row', { hasText: 'Али-Юрт' });
    await expect(aliRow).toHaveCount(1);
    await expect(aliRow).toContainText('1 адрес');
    await page.keyboard.press('Escape');
    await expect(cityDialog).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    const file = testInfo.outputPath('static-home.png');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file });

    expect(errors).toEqual([]);
  });
});
