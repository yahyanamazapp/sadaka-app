'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

test.describe('Садака — версия для GitHub Pages без общей базы', () => {
  test('без демо-адресов: пустой старт, добавление, избранное, «Поделиться» и печать', async ({ page, context }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      try {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      } catch {
        // ignore
      }
      window.__printCalls = 0;
      window.print = () => {
        window.__printCalls += 1;
      };
    });

    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/sadaka-app/?static=1');
    await expect(page).toHaveTitle(/Садака/);
    await expect(page.getByRole('heading', { level: 1, name: 'Помощь рядом' })).toBeVisible();
    await expect(page.locator('#stat-total')).toHaveText('0');
    await expect(page.locator('#stat-cities')).toHaveText('122');
    await expect(page.locator('#storage-note-text')).toContainText('GitHub Pages');
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#empty-title')).toHaveText('Пока нет адресов');
    await expect(page.locator('#cards .card')).toHaveCount(0);
    await expect(page.locator('#demos-hide-all')).toBeHidden();
    await expect(page.locator('#demos-show-hidden')).toBeHidden();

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
    await expect(page.locator('#empty-state')).toBeVisible();

    // Новый адрес в селе из справочника сохраняется в localStorage
    await page.locator('#empty-action').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#add-city-select')).toHaveValue('Экажево');
    await dialog.locator('#add-address').fill('ул. Школьная, 3');
    await dialog.locator('#add-who').fill('Семья с детьми');
    await dialog.locator('label.choice', { hasText: 'Продукты' }).click();
    await dialog.locator('#add-description').fill('Нужны продукты для семьи на неделю.');
    await dialog.locator('#add-contact').fill('+7 (900) 000-00-07');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Экажево');
    await expect(page.locator('#stat-total')).toHaveText('1');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('ул. Школьная, 3');
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён на этом устройстве');
    const card = page.locator('#cards .card').first();
    await expect(card.locator('[data-slot="demo-badge"]')).toBeHidden();
    await expect(card.locator('[data-slot="hide"]')).toBeHidden();
    // Без общей базы отметка «Помощь оказана» и жалоба недоступны
    await expect(card.locator('[data-slot="done"]')).toBeHidden();
    await expect(card.locator('[data-slot="report"]')).toBeHidden();

    // Сводка помощи на главной: на телефоне свёрнута в одну строку и раскрывается
    const summary = page.locator('#hero-summary');
    await expect(summary).toBeVisible();
    await expect(page.locator('#summary-needed')).toHaveText('1');
    await expect(page.locator('#summary-done')).toHaveText('0');
    await expect(page.locator('#summary-cities')).toHaveText('1');
    expect(await summary.evaluate((node) => node.open)).toBe(false);
    await summary.locator('summary').click();
    await expect(summary).toHaveAttribute('open', '');
    await expect(page.locator('#summary-categories li')).toHaveCount(1);
    await expect(page.locator('#summary-categories li')).toContainText('Продукты');
    await summary.locator('summary').click();
    await expect(summary).not.toHaveAttribute('open', '');

    // «Поделиться» без Web Share API копирует текст в буфер
    await card.getByRole('button', { name: 'Поделиться' }).click();
    await expect(page.locator('#toast')).toHaveText('Текст скопирован — можно отправить в мессенджере');
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain('Семья с детьми');
    expect(clipboard).toContain('Экажево, ул. Школьная, 3');
    expect(clipboard).toContain('Продукты: Нужны продукты для семьи на неделю.');
    expect(clipboard).toContain('http://127.0.0.1:4174/sadaka-app/');

    // Избранное: добавление и сохранение после перезагрузки
    await card.getByRole('button', { name: 'В избранное' }).click();
    await expect(page.locator('#toast')).toHaveText('Добавлено в избранное');
    await expect(page.locator('#favorites-count')).toBeVisible();
    await expect(page.locator('#favorites-count')).toHaveText('1');
    await expect(card.getByRole('button', { name: 'В избранном' })).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Экажево');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#favorites-count')).toHaveText('1');
    await expect(
      page.locator('#cards .card').getByRole('button', { name: 'В избранном' }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Переход к городу из избранного
    await page.locator('#city-select-mobile').click();
    await cityDialog.locator('#city-search-sheet').fill('карабулак');
    await cityDialog.locator('.city-row').click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Карабулак');
    await page.locator('#favorites-open').click();
    const favoritesDialog = page.locator('#favorites-dialog');
    await expect(favoritesDialog).toBeVisible();
    await expect(favoritesDialog.locator('.favorite-item')).toHaveCount(1);
    await expect(favoritesDialog.locator('.favorite-item')).toContainText('ул. Школьная, 3');
    await favoritesDialog.getByRole('button', { name: 'Перейти к городу' }).click();
    await expect(favoritesDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Экажево');
    await expect(page.locator('#cards .card')).toHaveCount(1);

    // Удаление из избранного и пустое состояние
    await page.locator('#favorites-open').click();
    await expect(favoritesDialog).toBeVisible();
    await favoritesDialog.getByRole('button', { name: /Убрать из избранного/ }).click();
    await expect(favoritesDialog.locator('#favorites-empty')).toBeVisible();
    await expect(favoritesDialog.locator('#favorites-empty')).toContainText('Пока нет избранных адресов');
    await page.keyboard.press('Escape');
    await expect(favoritesDialog).toBeHidden();
    await expect(page.locator('#favorites-count')).toBeHidden();

    // Печать: системный диалог и аккуратная версия для бумаги
    await page.locator('#print-open').click();
    expect(await page.evaluate(() => window.__printCalls)).toBe(1);
    const printView = page.locator('#print-view');
    await expect(printView).toContainText('Садака — помощь рядом');
    await expect(printView).toContainText('Экажево');
    await expect(printView).toContainText('1 адрес');
    await expect(printView).toContainText('Семья с детьми');
    await expect(printView).toContainText('ул. Школьная, 3');
    await expect(printView).toContainText('Продукты');
    await expect(printView).toContainText('Нужны продукты для семьи на неделю.');
    await expect(printView).toContainText('Контакт: +7 (900) 000-00-07');

    await page.emulateMedia({ media: 'print' });
    await expect(printView).toBeVisible();
    await expect(page.locator('.site-header')).toBeHidden();
    await expect(page.locator('#print-open')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });

    // После перезагрузки адрес остаётся на устройстве
    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Экажево');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('ул. Школьная, 3');

    // В общем списке городов и сёл адрес учтён
    await page.locator('#city-select-mobile').click();
    await expect(cityDialog).toBeVisible();
    const ekazhevoRow = cityDialog.locator('.city-row', { hasText: 'Экажево' });
    await expect(ekazhevoRow).toHaveCount(1);
    await expect(ekazhevoRow).toContainText('1 адрес');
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

  test('юридические страницы открываются и доступны из подвала', async ({ page }) => {
    await page.goto('/sadaka-app/?static=1');
    const footer = page.locator('.site-footer');
    await expect(footer.locator('a[href="privacy.html"]')).toBeVisible();
    await expect(footer.locator('a[href="terms.html"]')).toBeVisible();
    await expect(footer).toContainText('не собирает денежные средства');

    await page.goto('/sadaka-app/privacy.html');
    await expect(page).toHaveTitle(/Политика конфиденциальности/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Политика конфиденциальности' }),
    ).toBeVisible();
    const privacy = page.locator('.legal');
    await expect(privacy).toContainText('152-ФЗ');
    await expect(privacy).toContainText('Supabase');
    await expect(privacy).toContainText('Issues');
    await expect(privacy.locator('a[href="terms.html"]').first()).toBeVisible();

    await page.goto('/sadaka-app/terms.html');
    await expect(page).toHaveTitle(/Пользовательское соглашение/);
    const terms = page.locator('.legal');
    await expect(terms).toContainText('не является благотворительной организацией');
    await expect(terms).toContainText('18 лет');
    await expect(terms.locator('a[href="privacy.html"]')).toHaveCount(2);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('service worker кэширует оболочку и данные, офлайн-режим отключает действия', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));

    await page.goto('/sadaka-app/?static=1');
    await expect(page.getByRole('heading', { level: 1, name: 'Помощь рядом' })).toBeVisible();

    const info = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { sw: false };
      const reg = await Promise.race([
        navigator.serviceWorker.ready.then(() => navigator.serviceWorker.getRegistration()),
        new Promise((resolve) => setTimeout(() => resolve(null), 6000)),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 300));
      const names = await caches.keys();
      const urls = [];
      for (const name of names) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) urls.push(request.url);
      }
      return {
        sw: true,
        controller: Boolean(navigator.serviceWorker.controller),
        registration: reg
          ? { active: Boolean(reg.active), installing: Boolean(reg.installing), waiting: Boolean(reg.waiting) }
          : null,
        urls,
      };
    });

    expect(info.sw).toBe(true);
    expect(info.controller, JSON.stringify(info)).toBe(true);
    expect(info.urls.some((url) => url.endsWith('/sadaka-app/'))).toBe(true);
    expect(info.urls.some((url) => url.endsWith('/sadaka-app/index.html'))).toBe(true);
    expect(info.urls.some((url) => url.endsWith('/sadaka-app/data/settlements.json'))).toBe(true);
    expect(info.urls.some((url) => url.endsWith('/sadaka-app/data/addresses.json'))).toBe(true);
    expect(info.urls.some((url) => url.includes('/sadaka-app/app.js'))).toBe(true);
    expect(info.urls.some((url) => url.includes('/sadaka-app/styles.css'))).toBe(true);

    // Без сети показывается предупреждение, добавление адресов отключается
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      window.dispatchEvent(new Event('offline'));
    });
    await expect(page.locator('#offline-bar')).toBeVisible();
    await expect(page.locator('#offline-bar')).toContainText('Нет соединения — показаны сохранённые данные');
    await expect(page.locator('#add-open')).toBeDisabled();
    await expect(page.locator('.site-footer [data-footer-add]')).toBeDisabled();

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      window.dispatchEvent(new Event('online'));
    });
    await expect(page.locator('#offline-bar')).toBeHidden();
    await expect(page.locator('#add-open')).toBeEnabled();

    // Страница открывается без сети из кэша service worker
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Помощь рядом' })).toBeVisible();
    await expect(page.locator('#offline-bar')).toBeVisible();
    await expect(page.locator('#add-open')).toBeDisabled();
    await expect(page.locator('#empty-title')).toHaveText('Пока нет адресов');
    await context.setOffline(false);

    expect(errors).toEqual([]);
  });
});
