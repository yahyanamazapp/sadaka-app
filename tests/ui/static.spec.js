'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

async function addAddressViaForm(
  page,
  {
    city,
    address,
    who = 'Семья с детьми',
    category = 'Продукты',
    description = 'Нужны продукты для семьи на неделю.',
    contact = '',
    neededUntil = '',
  },
) {
  await page.locator('#add-open').click();
  const dialog = page.locator('#add-dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('label.segmented-option', { hasText: 'Другой' }).click();
  await dialog.locator('#add-city-new').fill(city);
  await dialog.locator('#add-address').fill(address);
  await dialog.locator('#add-who').fill(who);
  await dialog.locator('label.choice', { hasText: category }).click();
  if (neededUntil) await dialog.locator('#add-needed-until').fill(neededUntil);
  await dialog.locator('#add-description').fill(description);
  if (contact) await dialog.locator('#add-contact').fill(contact);
  await dialog.locator('label.checkbox').click();
  await dialog.locator('#add-submit').click();
}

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
    await expect(footer.locator('a[href="help.html"]')).toBeVisible();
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

  test('страница «Как помочь»: памятка, правила и документы без скриптов приложения', async ({ page }) => {
    await page.goto('/sadaka-app/help.html');
    await expect(page).toHaveTitle(/Как помочь/);
    await expect(page.getByRole('heading', { level: 1, name: 'Как помочь' })).toBeVisible();
    await expect(page.locator('.help-lead')).toContainText('Деньги сайт не собирает');

    const steps = page.locator('.help-step');
    await expect(steps).toHaveCount(8);
    await expect(steps.first().locator('.help-step-title')).toHaveText(
      'Выберите город или село',
    );
    await expect(steps.last().locator('.help-step-title')).toHaveText(
      'Распечатайте объявление с QR-кодом',
    );
    const stepTitles = await steps.locator('.help-step-title').allTextContents();
    expect(stepTitles.join(' ')).toContain('Позвоните или постройте маршрут');
    expect(stepTitles.join(' ')).toContain('Отметьте помощь оказанной');
    expect(stepTitles.join(' ')).toContain('Добавьте адрес');
    expect(stepTitles.join(' ')).toContain('Поделитесь списком');

    const rules = page.locator('.help-rules');
    await expect(rules.getByRole('heading', { name: 'Правила' })).toBeVisible();
    await expect(rules).toContainText('не собирает деньги');
    await expect(rules).toContainText('по телефону');
    await expect(rules).toContainText('персональные данные');

    const bottom = page.locator('.help-bottom');
    await expect(bottom.getByRole('link', { name: 'Открыть сайт' })).toHaveAttribute(
      'href',
      './',
    );
    await expect(bottom.locator('a[href="terms.html"]')).toBeVisible();
    await expect(bottom.locator('a[href="privacy.html"]')).toBeVisible();

    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('script')]
          .map((script) => script.getAttribute('src') || '')
          .filter((src) => !src.startsWith('metrika-config.js') && !src.startsWith('metrika.js')),
      ),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () =>
          document.querySelectorAll(
            'script[src^="http"], link[href^="http"]:not([rel="canonical"]), img[src^="http"]',
          ).length,
      ),
    ).toBe(0);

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
    expect(info.urls.some((url) => url.includes('/sadaka-app/vendor/qrcode.js'))).toBe(true);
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

  test('поиск по всей Ингушетии, ссылки на город и адрес, кнопки назад и вперёд', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/sadaka-app/?static=1');
    const initialCity = (await page.locator('#mobile-city-name').textContent()).trim();

    // Выбор города обновляет ссылку, а кнопки браузера переключают города
    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await cityDialog.locator('#city-search-sheet').fill('назрань');
    await cityDialog.locator('.city-row').click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    expect(page.url()).toContain(`city=${encodeURIComponent('Назрань')}`);
    await page.goBack();
    await expect(page.locator('#mobile-city-name')).toHaveText(initialCity);
    await page.goForward();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');

    // Ссылка на город сразу открывает нужный город
    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Экажево')}`);
    await expect(page.locator('#mobile-city-name')).toHaveText('Экажево');

    await addAddressViaForm(page, {
      city: 'Экажево',
      address: 'ул. Школьная, 3',
      who: 'Семья в Экажево',
    });
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён на этом устройстве');
    await addAddressViaForm(page, {
      city: 'Назрань',
      address: 'ул. Школьная, 9',
      who: 'Семья в Назрани',
      category: 'Лекарства',
    });
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён на этом устройстве');

    // Режим «Везде» ищет по всем городам и сёлам
    await page.locator('#search-scope label.segmented-option', { hasText: 'Везде' }).click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Поиск везде');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');
    await page.locator('#address-search').fill('Школьная');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');
    const cards = page.locator('#cards .card');
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: 'Семья в Экажево' })).toContainText('Экажево');
    await expect(cards.filter({ hasText: 'Семья в Назрани' })).toContainText('Назрань');

    await page.locator('#category-filters').getByRole('button', { name: 'Лекарства' }).click();
    await expect(page.locator('#results-info')).toHaveText('Найдено: 1');
    await expect(page.locator('#cards .card')).toContainText('Семья в Назрани');
    await page.locator('#category-filters').getByRole('button', { name: 'Все' }).click();

    await page.locator('#address-search').fill('нет такого адреса');
    await expect(page.locator('#empty-title')).toHaveText('Ничего не найдено');
    await expect(page.locator('#empty-action')).toHaveText('Сбросить поиск и фильтр');
    await page.locator('#empty-action').click();
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');

    // «Перейти в город» открывает город, подсвечивает карточку и обновляет ссылку
    const target = page.locator('#cards .card', { hasText: 'Семья в Назрани' });
    await target.getByRole('button', { name: 'Перейти в город' }).click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toHaveClass(/card--new/);
    const url = new URL(page.url());
    expect(url.searchParams.get('city')).toBe('Назрань');
    const addressId = url.searchParams.get('address');
    expect(addressId).toBeTruthy();

    // Ссылка на адрес открывает нужный город и подсвеченную карточку
    await page.goto(
      `/sadaka-app/?static=1&city=${encodeURIComponent('Назрань')}&address=${encodeURIComponent(addressId)}`,
    );
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toHaveClass(/card--new/);

    // Ссылка на удалённый или несуществующий адрес показывает сообщение
    await page.goto(
      `/sadaka-app/?static=1&city=${encodeURIComponent('Назрань')}&address=missing-address-id`,
    );
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#toast')).toContainText('Адрес не найден');

    expect(errors).toEqual([]);
  });

  test('предупреждение о дубле адреса при добавлении', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/sadaka-app/?static=1');
    await addAddressViaForm(page, {
      city: 'Назрань',
      address: 'ул. Школьная, 3',
      who: 'Первый адрес',
    });
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён на этом устройстве');
    await expect(page.locator('#stat-total')).toHaveText('1');

    await page.locator('#add-open').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('label.segmented-option', { hasText: 'Другой' }).click();
    await dialog.locator('#add-city-new').fill('назрань');
    await dialog.locator('#add-address').fill('улица школьная, 3');
    await dialog.locator('#add-who').fill('Второй человек');
    await dialog.locator('label.choice', { hasText: 'Продукты' }).click();
    await dialog.locator('#add-description').fill('Нужны продукты для другой семьи на неделю.');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();

    const notice = dialog.locator('#duplicate-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Похоже, такой адрес уже есть');
    await expect(notice).toContainText('Назрань, ул. Школьная, 3 — Первый адрес');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#stat-total')).toHaveText('1');

    // «Открыть этот адрес» закрывает форму и переходит к найденной карточке
    await notice.getByRole('button', { name: 'Открыть этот адрес' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#cards .card')).toContainText('ул. Школьная, 3');

    // «Всё равно опубликовать» добавляет адрес
    await page.locator('#add-open').click();
    await expect(dialog).toBeVisible();
    await dialog.locator('label.segmented-option', { hasText: 'Другой' }).click();
    await dialog.locator('#add-city-new').fill('Назрань');
    await dialog.locator('#add-address').fill('ул. Школьная, 3');
    await dialog.locator('#add-who').fill('Второй человек');
    await dialog.locator('label.choice', { hasText: 'Продукты' }).click();
    await dialog.locator('#add-description').fill('Нужны продукты для другой семьи на неделю.');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();
    await expect(notice).toBeVisible();
    await notice.getByRole('button', { name: 'Всё равно опубликовать' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён на этом устройстве');
    await expect(page.locator('#stat-total')).toHaveText('2');
    await expect(page.locator('#cards .card')).toHaveCount(2);

    expect(errors).toEqual([]);
  });

  test('срок «Нужно до»: проверка даты в форме и показ на карточке', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const future = new Date();
    future.setDate(future.getDate() + 10);
    const futureIso = fmt(future);
    const futureLabel = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      ...(future.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
    }).format(future);

    await page.goto('/sadaka-app/?static=1');
    await page.locator('#add-open').click();
    const dialog = page.locator('#add-dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('#add-address').fill('ул. Срочная, 4');
    await dialog.locator('#add-who').fill('Семья с ребёнком');
    await dialog.locator('label.choice', { hasText: 'Продукты' }).click();
    await dialog.locator('#add-needed-until').fill(fmt(yesterday));
    await dialog.locator('#add-description').fill('Нужны продукты до конца недели для семьи.');
    await dialog.locator('label.checkbox').click();
    await dialog.locator('#add-submit').click();
    await expect(dialog.locator('#err-neededUntil')).toHaveText(
      'Дата должна быть не раньше сегодняшней.',
    );
    await expect(dialog).toBeVisible();

    await dialog.locator('#add-needed-until').fill(futureIso);
    await dialog.locator('#add-submit').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Адрес сохранён на этом устройстве');
    const card = page.locator('#cards .card');
    await expect(card.locator('[data-slot="needed-row"]')).toBeVisible();
    await expect(card.locator('[data-slot="needed"]')).toHaveText(`Нужно до ${futureLabel}`);
    await expect(card.locator('[data-slot="expired-badge"]')).toBeHidden();

    await page.reload();
    const savedCard = page.locator('#cards .card', { hasText: 'ул. Срочная, 4' });
    await expect(savedCard).toHaveCount(1);
    await expect(savedCard.locator('[data-slot="needed"]')).toHaveText(`Нужно до ${futureLabel}`);

    expect(errors).toEqual([]);
  });

  test('фильтр «Срочно» и «Поделиться списком»', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const shift = (days) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return fmt(d);
    };
    const base = {
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      createdAt: new Date().toISOString(),
    };
    const seeded = [
      { ...base, id: 'local-expired', city: 'Сунжа', address: 'ул. Просроченная, 1', who: 'Просроченный адрес', neededUntil: shift(-1) },
      { ...base, id: 'local-soon', city: 'Сунжа', address: 'ул. Срочная, 2', who: 'Срочный адрес', neededUntil: shift(5) },
      { ...base, id: 'local-later', city: 'Сунжа', address: 'ул. Спокойная, 3', who: 'Несрочный адрес', neededUntil: shift(20) },
      { ...base, id: 'local-hidden', city: 'Сунжа', address: 'ул. Скрытая, 4', who: 'Скрытый адрес', hidden: true },
      { ...base, id: 'local-other', city: 'Назрань', address: 'ул. Обычная, 5', who: 'Обычный адрес' },
    ];
    await page.addInitScript((rows) => {
      try {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      } catch {
        // ignore
      }
      window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
    }, seeded);

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#cards .card')).toHaveCount(3);

    await page.locator('#category-filters').getByRole('button', { name: 'Срочно' }).click();
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');
    const cards = page.locator('#cards .card');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText('Просроченный адрес');
    await expect(cards.nth(0).locator('[data-slot="expired-badge"]')).toBeVisible();
    await expect(cards.nth(1)).toContainText('Срочный адрес');
    await expect(cards.nth(1).locator('[data-slot="needed-row"]')).toBeVisible();
    await expect(cards.nth(1).locator('[data-slot="expired-badge"]')).toBeHidden();

    // «Поделиться списком» собирает только видимые адреса текущего фильтра
    await expect(page.locator('#share-list')).toBeVisible();
    await page.locator('#share-list').click();
    await expect(page.locator('#toast')).toHaveText(
      'Список скопирован — можно отправить в мессенджере',
    );
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain('Садака — помощь рядом. Сунжа');
    expect(clipboard).toContain('1. Просроченный адрес — Сунжа, ул. Просроченная, 1');
    expect(clipboard).toContain('2. Срочный адрес — Сунжа, ул. Срочная, 2');
    expect(clipboard).not.toContain('Несрочный адрес');
    expect(clipboard).not.toContain('Скрытый адрес');
    expect(clipboard).toContain(`city=${encodeURIComponent('Сунжа')}`);

    // Пустой результат фильтра «Срочно» и возврат к списку
    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await cityDialog.locator('#city-search-sheet').fill('назрань');
    await cityDialog.locator('.city-row').click();
    await expect(cityDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await page.locator('#category-filters').getByRole('button', { name: 'Срочно' }).click();
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#empty-title')).toHaveText('Срочных адресов нет');
    await expect(page.locator('#share-list')).toBeHidden();
    await expect(page.locator('#empty-action')).toHaveText('Показать все адреса');
    await page.locator('#empty-action').click();
    await expect(page.locator('#cards .card')).toHaveCount(1);
    await expect(page.locator('#share-list')).toBeVisible();

    // В городе без адресов кнопка «Поделиться списком» скрыта
    await page.locator('#city-select-mobile').click();
    await cityDialog.locator('#city-search-sheet').fill('магас');
    await cityDialog.locator('.city-row').click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Магас');
    await expect(page.locator('#share-list')).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('кнопка «Поделиться» в шапке города: ссылка, текст, офлайн и режим «Везде»', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const base = {
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      createdAt: new Date().toISOString(),
    };
    const rows = [
      { ...base, id: 'city-share-sunzha', city: 'Сунжа', address: 'ул. Городская, 1', who: 'Семья в Сунже' },
      { ...base, id: 'city-share-nazran', city: 'Назрань', address: 'ул. Городская, 2', who: 'Семья в Назрани' },
    ];
    await page.addInitScript((addresses) => {
      try {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      } catch {
        // ignore
      }
      window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(addresses));
    }, rows);

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    const mobileShare = page.locator('.city-share-button--mobile');
    const desktopShare = page.locator('.city-header [data-city-share]');
    await expect(mobileShare).toBeVisible();
    await expect(mobileShare).toHaveText('Поделиться');
    await expect(desktopShare).toBeHidden();
    await expect(page.locator('#share-list')).toBeVisible();
    await expect(page.locator('#share-list')).toHaveText('Поделиться списком');

    // В режиме «Везде» кнопка скрыта, при возврате к городу — снова видна
    await page.locator('#search-scope label.segmented-option', { hasText: 'Везде' }).click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Поиск везде');
    await expect(mobileShare).toBeHidden();
    await page.locator('#search-scope label.segmented-option', { hasText: 'В этом городе' }).click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(mobileShare).toBeVisible();

    const baseUrl = await page.evaluate(() => `${location.origin}${location.pathname}`);
    const sunzhaUrl = `${baseUrl}?city=${encodeURIComponent('Сунжа')}`;

    // Без Web Share API ссылка копируется в буфер, в том числе офлайн
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await mobileShare.click();
    await expect(page.locator('#toast')).toHaveText(
      'Ссылка на город скопирована — можно отправить в мессенджере',
    );
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(sunzhaUrl);
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();

    // Системное меню «Поделиться» получает ссылку и короткий текст
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'share', {
        value: async (data) => {
          window.__sharedCity = data;
        },
        configurable: true,
      });
    });
    await mobileShare.click();
    await page.waitForFunction(() => Boolean(window.__sharedCity));
    expect(await page.evaluate(() => window.__sharedCity)).toEqual({
      title: 'Садака — помощь рядом',
      text: 'Садака — помощь рядом. Сунжа',
      url: sunzhaUrl,
    });

    // После смены города кнопка делится уже новым городом
    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await cityDialog.locator('#city-search-sheet').fill('назрань');
    await cityDialog.locator('.city-row').click();
    await expect(cityDialog).toBeHidden();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await page.evaluate(() => {
      window.__sharedCity = null;
    });
    await mobileShare.click();
    await page.waitForFunction(() => Boolean(window.__sharedCity));
    expect(await page.evaluate(() => window.__sharedCity)).toEqual({
      title: 'Садака — помощь рядом',
      text: 'Садака — помощь рядом. Назрань',
      url: `${baseUrl}?city=${encodeURIComponent('Назрань')}`,
    });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('карточка адреса картинкой: форматы, QR, PNG и работа офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const longDescription =
      'Нужны лекарства на месяц по назначению врача: препараты от давления и витамины. ' +
      'Помощь нужна срочно, семья живёт далеко от аптеки, поэтому лучше договориться о встрече заранее. ' +
      'Контакт для связи указан в карточке, звонить можно в любое время после обеда. '.repeat(2);
    await page.addInitScript(
      (rows) => {
        try {
          Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        } catch {
          // ignore
        }
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
      },
      [
        {
          id: 'local-image-card',
          city: 'Сунжа',
          address: 'ул. Очень длинная улица с длинным названием, 123, корпус 4, квартира 56',
          who: 'Семья с детьми и пожилыми родителями, которой нужна помощь',
          category: 'medicine',
          description: longDescription,
          contact: '',
          isDemo: false,
          helpDone: false,
          hidden: false,
          createdAt: new Date().toISOString(),
        },
      ],
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const card = page.locator('#cards .card').first();
    await expect(card).toBeVisible();
    await expect(card.getByRole('button', { name: 'Картинка' })).toBeVisible();

    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await card.getByRole('button', { name: 'Картинка' }).click();

    const dialog = page.locator('#image-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Карточка адреса' })).toBeVisible();
    const canvas = page.locator('#address-image-canvas');
    await expect(canvas).toBeVisible();
    expect(await canvas.evaluate((node) => [node.width, node.height])).toEqual([1080, 1350]);
    expect(await page.evaluate(() => typeof window.qrcode)).toBe('function');

    const sample = await canvas.evaluate((node) => {
      const data = node.getContext('2d').getImageData(0, 0, node.width, node.height).data;
      let dark = 0;
      for (let index = 0; index < data.length; index += 4) {
        if (data[index] < 90 && data[index + 1] < 90 && data[index + 2] < 90) dark += 1;
      }
      return { dark, pngLength: node.toDataURL('image/png').length };
    });
    expect(sample.dark).toBeGreaterThan(1000);
    expect(sample.pngLength).toBeGreaterThan(10000);

    await dialog.locator('label.segmented-option', { hasText: 'Сторис' }).click();
    await expect(dialog.locator('input[name="imageFormat"][value="story"]')).toBeChecked();
    expect(await canvas.evaluate((node) => [node.width, node.height])).toEqual([1080, 1920]);

    const [storyDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#image-download').click(),
    ]);
    expect(storyDownload.suggestedFilename()).toBe('sadaka-address-story.png');
    expect(fs.statSync(await storyDownload.path()).size).toBeGreaterThan(2000);

    await dialog.locator('label.segmented-option', { hasText: 'Пост' }).click();
    expect(await canvas.evaluate((node) => [node.width, node.height])).toEqual([1080, 1350]);
    const [postShare] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#image-share').click(),
    ]);
    expect(postShare.suggestedFilename()).toBe('sadaka-address-post.png');
    expect(fs.statSync(await postShare.path()).size).toBeGreaterThan(2000);

    await expect(dialog.locator('.image-hint')).toContainText('QR-код');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await dialog.locator('[data-close-dialog]').click();
    await expect(dialog).toBeHidden();
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('кнопка WhatsApp с готовым текстом и без неё для адреса без телефона', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const now = new Date().toISOString();
    const seeded = [
      {
        id: 'local-whatsapp',
        city: 'Сунжа',
        address: 'ул. Связная, 1',
        who: 'Семья с телефоном',
        category: 'food',
        description: 'Нужны продукты для семьи на неделю.',
        contact: '+7 (900) 123-45-67',
        isDemo: false,
        helpDone: false,
        hidden: false,
        createdAt: now,
      },
      {
        id: 'local-no-phone',
        city: 'Сунжа',
        address: 'ул. Тихая, 2',
        who: 'Семья без телефона',
        category: 'clothing',
        description: 'Нужна тёплая одежда для детей на зиму.',
        contact: 'Telegram: @sosed',
        isDemo: false,
        helpDone: false,
        hidden: false,
        createdAt: now,
      },
    ];
    await page.addInitScript((rows) => {
      window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
    }, seeded);

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const phoneCard = page.locator('#cards .card', { hasText: 'ул. Связная, 1' });
    await expect(phoneCard).toHaveCount(1);
    const whatsapp = phoneCard.locator('[data-slot="whatsapp"]');
    await expect(whatsapp).toBeVisible();
    await expect(whatsapp).toHaveAttribute('target', '_blank');
    await expect(whatsapp).toHaveAttribute('rel', 'noopener noreferrer');
    const href = await whatsapp.getAttribute('href');
    expect(href).toMatch(/^https:\/\/wa\.me\/79001234567\?text=/);
    const text = new URL(href).searchParams.get('text');
    expect(text).toContain('Семья с телефоном');
    expect(text).toContain('Сунжа, ул. Связная, 1');
    expect(text).toContain('Продукты: Нужны продукты для семьи на неделю.');
    expect(text).toContain('http://127.0.0.1:4174/sadaka-app/?city=');
    expect(text).toContain('&address=local-whatsapp');
    await expect(phoneCard.getByRole('link', { name: 'Позвонить' })).toHaveAttribute(
      'href',
      'tel:+79001234567',
    );
    await expect(phoneCard.getByRole('button', { name: 'Скопировать адрес' })).toBeVisible();

    const noPhoneCard = page.locator('#cards .card', { hasText: 'ул. Тихая, 2' });
    await expect(noPhoneCard).toHaveCount(1);
    await expect(noPhoneCard.locator('[data-slot="whatsapp"]')).toBeHidden();
    await expect(noPhoneCard.locator('[data-slot="call"]')).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // В офлайне кнопка остаётся на месте и не ломает сохранённые данные
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await expect(phoneCard.locator('[data-slot="whatsapp"]')).toBeVisible();
    await expect(phoneCard.locator('[data-slot="whatsapp"]')).toHaveAttribute('href', href);
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('«Мой город»: закрепление, первый в списке, новые адреса и ссылки', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const oldDate = new Date(Date.now() - 2 * 86400000).toISOString();
    const seeded = [
      {
        id: 'local-sunzha',
        city: 'Сунжа',
        address: 'ул. Тихая, 1',
        who: 'Семья в Сунже',
        category: 'food',
        description: 'Нужны продукты для семьи на неделю.',
        contact: '',
        isDemo: false,
        helpDone: false,
        hidden: false,
        createdAt: oldDate,
      },
      {
        id: 'local-nazran',
        city: 'Назрань',
        address: 'ул. Новая, 2',
        who: 'Семья в Назрани',
        category: 'food',
        description: 'Нужны продукты для семьи на неделю.',
        contact: '',
        isDemo: false,
        helpDone: false,
        hidden: false,
        createdAt: oldDate,
      },
    ];
    await page.addInitScript((rows) => {
      if (!window.localStorage.getItem('sadaka.localAddresses.v1')) {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
      }
    }, seeded);

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    const mobileToggle = page.locator('.my-city-toggle--mobile');
    await expect(mobileToggle).toBeVisible();
    await expect(mobileToggle).toHaveAttribute('aria-pressed', 'false');

    // Закрепление из шапки выбранного города
    await mobileToggle.click();
    await expect(mobileToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#toast')).toHaveText('Город закреплён как мой');
    const storedPinned = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('sadaka.myCity.v1')),
    );
    expect(storedPinned.name).toBe('Сунжа');
    expect(typeof storedPinned.lastSeen).toBe('number');

    // Закреплённый город первый в списке с пометкой «Мой город»
    await page.locator('#city-select-mobile').click();
    const cityDialog = page.locator('#city-dialog');
    await expect(cityDialog).toBeVisible();
    await expect(cityDialog.locator('.city-row')).toHaveCount(122);
    const firstRow = cityDialog.locator('.city-row').first();
    await expect(firstRow).toContainText('Сунжа');
    await expect(firstRow.locator('.city-row-my')).toHaveText('Мой город');

    // Переключатель в бланке выбора закрепляет другой город
    const nazranWrap = cityDialog.locator('.city-row-wrap', { hasText: 'Назрань' });
    await expect(nazranWrap).toHaveCount(1);
    await nazranWrap.locator('.city-row-pin').click();
    await expect(page.locator('#toast')).toHaveText('Город закреплён как мой');
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.myCity.v1')).name),
    ).toBe('Назрань');
    await expect(cityDialog.locator('.city-row').first()).toContainText('Назрань');
    await expect(cityDialog.locator('.city-row').first().locator('.city-row-my')).toHaveText(
      'Мой город',
    );
    await page.keyboard.press('Escape');
    await expect(cityDialog).toBeHidden();
    await expect(mobileToggle).toHaveAttribute('aria-pressed', 'false');

    // Закреплённый город выбирается по умолчанию, если в ссылке нет города
    await page.goto('/sadaka-app/?static=1');
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#my-city-news')).toBeHidden();
    await expect(page.locator('.my-city-toggle--mobile')).toHaveAttribute('aria-pressed', 'true');

    // Новый адрес в закреплённом городе показывается в строке под заголовком
    await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('sadaka.localAddresses.v1') || '[]');
      list.push({
        id: 'local-nazran-new',
        city: 'Назрань',
        address: 'ул. Свежая, 3',
        who: 'Новая семья',
        category: 'medicine',
        description: 'Нужны лекарства на месяц по назначению врача.',
        contact: '',
        isDemo: false,
        helpDone: false,
        hidden: false,
        createdAt: new Date().toISOString(),
      });
      localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(list));
      const myCity = JSON.parse(localStorage.getItem('sadaka.myCity.v1'));
      myCity.lastSeen = Date.now() - 86400000;
      localStorage.setItem('sadaka.myCity.v1', JSON.stringify(myCity));
    });
    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#my-city-news')).toBeVisible();
    await expect(page.locator('#my-city-news')).toHaveText(
      'Новых адресов с прошлого визита: 1',
    );
    await expect(page.locator('#cards .card', { hasText: 'Новая семья' })).toHaveCount(1);
    const lastSeenInfo = await page.evaluate(() => {
      const myCity = JSON.parse(localStorage.getItem('sadaka.myCity.v1'));
      return { lastSeen: myCity.lastSeen, now: Date.now() };
    });
    expect(lastSeenInfo.now - lastSeenInfo.lastSeen).toBeLessThan(60000);

    // После просмотра списка строка исчезает
    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#my-city-news')).toBeHidden();

    // Ссылка ?city= не ломается и выбирает указанный город, закреплённый остаётся первым
    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#my-city-news')).toBeHidden();
    await expect(page.locator('.my-city-toggle--mobile')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#city-select-mobile').click();
    await expect(cityDialog.locator('.city-row').first()).toContainText('Назрань');
    await page.keyboard.press('Escape');
    await expect(cityDialog).toBeHidden();

    // В офлайне закреплённый выбор и сохранённые данные продолжают работать
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('крупный шрифт: переключатель, сохранение и отсутствие переполнения', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'sadaka.localAddresses.v1',
        JSON.stringify([
          {
            id: 'local-big',
            city: 'Сунжа',
            address: 'ул. Крупная, 1',
            who: 'Семья с детьми',
            category: 'food',
            description: 'Нужны продукты для семьи на неделю.',
            contact: '',
            isDemo: false,
            helpDone: false,
            hidden: false,
            createdAt: new Date().toISOString(),
          },
        ]),
      );
    });

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('data-font');
    const before = await page
      .locator('.card-title')
      .first()
      .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));

    await page.locator('#theme-open').click();
    const themeDialog = page.locator('#theme-dialog');
    await expect(themeDialog).toBeVisible();
    await themeDialog.locator('label.theme-option', { hasText: 'Крупный шрифт' }).click();
    await expect(page.locator('#large-font-toggle')).toBeChecked();
    await expect(html).toHaveAttribute('data-font', 'large');
    expect(await page.evaluate(() => localStorage.getItem('sadaka.largeFont'))).toBe('1');
    const after = await page
      .locator('.card-title')
      .first()
      .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    expect(after).toBeGreaterThan(before * 1.15);
    expect(
      await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)),
    ).toBeGreaterThan(18);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await page.reload();
    await expect(html).toHaveAttribute('data-font', 'large');
    await expect(page.locator('#cards .card-title')).toContainText('Семья с детьми');

    await page.locator('#theme-open').click();
    await themeDialog.locator('label.theme-option', { hasText: 'Крупный шрифт' }).click();
    await expect(page.locator('#large-font-toggle')).not.toBeChecked();
    await expect(html).not.toHaveAttribute('data-font');
    expect(await page.evaluate(() => localStorage.getItem('sadaka.largeFont'))).toBeNull();
    expect(
      await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)),
    ).toBeCloseTo(16, 1);

    // Настройка не применяется к админ-панели
    await page.evaluate(() => localStorage.setItem('sadaka.largeFont', '1'));
    await page.goto('/sadaka-app/admin.html');
    await expect(page.locator('html')).not.toHaveAttribute('data-font');

    expect(errors).toEqual([]);
  });

  test('заметка к адресу: только на устройстве, изменение, избранное, офлайн и удаление', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript((rows) => {
      if (!window.localStorage.getItem('sadaka.localAddresses.v1')) {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
      }
    }, [
      {
        id: 'local-note',
        city: 'Сунжа',
        address: 'ул. Заметная, 7',
        who: 'Семья для заметки',
        category: 'food',
        description: 'Нужны продукты для семьи на неделю.',
        contact: '',
        isDemo: false,
        helpDone: false,
        hidden: false,
        createdAt: new Date().toISOString(),
      },
    ]);

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    let card = page.locator('#cards .card', { hasText: 'ул. Заметная, 7' });
    await expect(card).toHaveCount(1);
    await expect(card.locator('[data-slot="note-row"]')).toBeHidden();
    await expect(card.locator('[data-action="note"]')).toHaveText('Заметка');

    await card.locator('[data-action="note"]').click();
    const dialog = page.locator('#note-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Заметка к адресу' })).toBeVisible();
    await expect(dialog.locator('#note-target')).toContainText('Сунжа, ул. Заметная, 7');
    await expect(dialog.locator('#note-target')).toContainText('Семья для заметки');
    await expect(dialog.getByRole('button', { name: 'Удалить' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Отмена' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Сохранить' })).toBeVisible();
    await expect(dialog.locator('#note-delete')).toBeDisabled();
    await expect(dialog.locator('#note-counter')).toHaveText('0 / 300');

    const tooLong = 'а'.repeat(301);
    await dialog.locator('#note-text').fill(tooLong);
    await expect(dialog.locator('#note-counter')).toHaveText('301 / 300');
    await dialog.locator('#note-save').click();
    await expect(dialog.locator('#err-note-text')).toBeVisible();
    await expect(dialog.locator('#err-note-text')).toHaveText(
      'Заметка слишком длинная (до 300 символов).',
    );
    await expect(dialog).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('sadaka.notes.v1'))).toBeNull();

    const note = 'Позвонить в пятницу\nНужна помощь с доставкой';
    await dialog.locator('#note-text').fill(note);
    await expect(dialog.locator('#note-counter')).toHaveText(`${note.length} / 300`);
    await expect(dialog.locator('#err-note-text')).toBeHidden();
    await dialog.locator('#note-save').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Заметка сохранена');

    card = page.locator('#cards .card', { hasText: 'ул. Заметная, 7' });
    await expect(card.locator('[data-slot="note-row"]')).toBeVisible();
    await expect(card.locator('.card-description + .card-note')).toHaveCount(1);
    await expect(card.locator('.card-note-label')).toHaveText('Моя заметка');
    expect(await card.locator('[data-slot="note-text"]').textContent()).toBe(note);
    await expect(card.locator('[data-action="note-edit"]')).toHaveText('Изменить');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.notes.v1')))).toEqual({
      'local-note': note,
    });

    // Пометка в избранном
    await card.getByRole('button', { name: 'В избранное' }).click();
    await page.locator('#favorites-open').click();
    const favorites = page.locator('#favorites-dialog');
    await expect(favorites).toBeVisible();
    await expect(favorites.locator('.favorite-item')).toHaveCount(1);
    await expect(favorites.locator('.favorite-item-note')).toBeVisible();
    await expect(favorites.locator('.favorite-item-note')).toContainText('Моя заметка');
    await page.keyboard.press('Escape');
    await expect(favorites).toBeHidden();

    // Изменение заметки
    await card.locator('[data-action="note-edit"]').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#note-text')).toHaveValue(note);
    await expect(dialog.locator('#note-delete')).toBeEnabled();
    const updated = 'Созвонились — помочь в субботу';
    await dialog.locator('#note-text').fill(updated);
    await dialog.locator('#note-save').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Заметка сохранена');
    await expect(card.locator('[data-slot="note-text"]')).toHaveText(updated);

    // Заметка остаётся после перезагрузки и работает офлайн
    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    card = page.locator('#cards .card', { hasText: 'ул. Заметная, 7' });
    await expect(card.locator('[data-slot="note-row"]')).toBeVisible();
    await expect(card.locator('[data-slot="note-text"]')).toHaveText(updated);

    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await expect(card.locator('[data-slot="note-row"]')).toBeVisible();
    await card.locator('[data-action="note"]').click();
    await expect(dialog).toBeVisible();
    const offlineNote = 'Заметка в офлайне: помочь в воскресенье';
    await dialog.locator('#note-text').fill(offlineNote);
    await dialog.locator('#note-save').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Заметка сохранена');
    await expect(card.locator('[data-slot="note-text"]')).toHaveText(offlineNote);
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();

    await page.reload();
    card = page.locator('#cards .card', { hasText: 'ул. Заметная, 7' });
    await expect(card.locator('[data-slot="note-text"]')).toHaveText(offlineNote);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // У удалённого адреса заметка не показывается, а при восстановлении возвращается
    await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('sadaka.localAddresses.v1'));
      list[0].hidden = true;
      localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(list));
    });
    await page.reload();
    await expect(page.locator('#cards .card')).toHaveCount(0);
    await expect(page.locator('.card-note')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.notes.v1')))).toEqual({
      'local-note': offlineNote,
    });
    await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('sadaka.localAddresses.v1'));
      list[0].hidden = false;
      localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(list));
    });
    await page.reload();
    card = page.locator('#cards .card', { hasText: 'ул. Заметная, 7' });
    await expect(card.locator('[data-slot="note-text"]')).toHaveText(offlineNote);

    // Удаление заметки
    await card.locator('[data-action="note-edit"]').click();
    await expect(dialog).toBeVisible();
    await dialog.locator('#note-delete').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Заметка удалена');
    await expect(card.locator('[data-slot="note-row"]')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('sadaka.notes.v1'))).toBeNull();
    await page.locator('#favorites-open').click();
    await expect(favorites).toBeVisible();
    await expect(favorites.locator('.favorite-item')).toHaveCount(1);
    await expect(favorites.locator('.favorite-item-note')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(favorites).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('сортировка списка: порядок, фильтры, «Везде», сохранение и офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const shift = (days) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return fmt(d);
    };
    const isoAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
    const base = {
      category: 'food',
      description: 'Продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      createdAt: isoAgo(1),
      neededUntil: '',
    };
    const seeded = [
      {
        ...base,
        id: 'local-sort-old',
        city: 'Сунжа',
        address: 'ул. Старая, 1',
        who: 'Старый адрес',
        createdAt: isoAgo(10),
      },
      {
        ...base,
        id: 'local-sort-mid',
        city: 'Сунжа',
        address: 'ул. Средняя, 2',
        who: 'Средний адрес',
        createdAt: isoAgo(5),
        neededUntil: shift(-1),
      },
      {
        ...base,
        id: 'local-sort-new',
        city: 'Сунжа',
        address: 'ул. Новая, 3',
        who: 'Новый адрес',
        category: 'medicine',
        description: 'Лекарства на месяц по рецепту.',
        createdAt: isoAgo(1),
        neededUntil: shift(3),
      },
      {
        ...base,
        id: 'local-sort-hidden',
        city: 'Сунжа',
        address: 'ул. Скрытая, 4',
        who: 'Скрытый адрес',
        description: 'Лекарства для скрытого адреса.',
        createdAt: isoAgo(0),
        neededUntil: shift(-2),
        hidden: true,
      },
      {
        ...base,
        id: 'local-sort-done',
        city: 'Сунжа',
        address: 'ул. Завершённая, 5',
        who: 'Завершённый адрес',
        category: 'clothing',
        description: 'Одежда для детей.',
        createdAt: isoAgo(0),
        neededUntil: shift(1),
        helpDone: true,
      },
      {
        ...base,
        id: 'local-sort-nazran',
        city: 'Назрань',
        address: 'ул. Назрановская, 6',
        who: 'Назранский адрес',
        description: 'Продукты для соседей.',
        createdAt: isoAgo(2),
        neededUntil: shift(2),
      },
    ];
    await page.addInitScript((rows) => {
      window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
    }, seeded);

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const titles = page.locator('#cards > .card .card-title');
    const sortSelect = page.locator('#sort-select');
    await expect(sortSelect).toBeVisible();
    await expect(page.locator('label[for="sort-select"]')).toHaveText('Сортировка');
    await expect(sortSelect).toHaveValue('default');
    expect(await sortSelect.locator('option').allTextContents()).toEqual([
      'По умолчанию',
      'Сначала новые',
      'Сначала срочные',
    ]);
    await expect(titles).toHaveText(['Старый адрес', 'Средний адрес', 'Новый адрес']);
    await expect(page.locator('#cards')).not.toContainText('Скрытый адрес');
    await expect(page.locator('#done-block')).toContainText('Завершённый адрес');

    // «Сначала новые» и сохранение выбора на устройстве
    await sortSelect.selectOption('new');
    await expect(sortSelect).toHaveValue('new');
    expect(await page.evaluate(() => localStorage.getItem('sadaka.sort.v1'))).toBe('new');
    await expect(titles).toHaveText(['Новый адрес', 'Средний адрес', 'Старый адрес']);
    await expect(page.locator('#cards')).not.toContainText('Скрытый адрес');
    await expect(page.locator('#done-block')).toContainText('Завершённый адрес');

    // Порядок сохраняется вместе с фильтром и поиском
    await page.locator('#category-filters').getByRole('button', { name: 'Продукты' }).click();
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');
    await expect(titles).toHaveText(['Средний адрес', 'Старый адрес']);
    await page.locator('#category-filters').getByRole('button', { name: 'Все' }).click();
    await page.locator('#address-search').fill('Продукты');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 2');
    await expect(titles).toHaveText(['Средний адрес', 'Старый адрес']);
    await page.locator('#address-search-clear').click();
    await expect(titles).toHaveText(['Новый адрес', 'Средний адрес', 'Старый адрес']);

    // «Сначала срочные»: просроченный, ближайший срок, без срока
    await sortSelect.selectOption('urgent');
    expect(await page.evaluate(() => localStorage.getItem('sadaka.sort.v1'))).toBe('urgent');
    await expect(titles).toHaveText(['Средний адрес', 'Новый адрес', 'Старый адрес']);

    // Режим «Везде» использует выбранную сортировку
    await page.locator('#search-scope label.segmented-option', { hasText: 'Везде' }).click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Поиск везде');
    await expect(titles).toHaveText([
      'Средний адрес',
      'Назранский адрес',
      'Новый адрес',
      'Старый адрес',
    ]);
    await expect(page.locator('#cards')).not.toContainText('Скрытый адрес');
    await sortSelect.selectOption('new');
    await expect(titles).toHaveText([
      'Новый адрес',
      'Назранский адрес',
      'Средний адрес',
      'Старый адрес',
    ]);
    await sortSelect.selectOption('default');
    expect(await page.evaluate(() => localStorage.getItem('sadaka.sort.v1'))).toBeNull();
    await expect(titles).toHaveText([
      'Назранский адрес',
      'Новый адрес',
      'Средний адрес',
      'Старый адрес',
    ]);

    // Выбор переживает перезагрузку
    await page.locator('#search-scope label.segmented-option', { hasText: 'В этом городе' }).click();
    await sortSelect.selectOption('new');
    await expect(titles).toHaveText(['Новый адрес', 'Средний адрес', 'Старый адрес']);
    await page.reload();
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
    await expect(page.locator('#sort-select')).toHaveValue('new');
    await expect(titles).toHaveText(['Новый адрес', 'Средний адрес', 'Старый адрес']);
    expect(await page.evaluate(() => localStorage.getItem('sadaka.sort.v1'))).toBe('new');

    // Сортировка работает офлайн по сохранённым данным
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await page.locator('#sort-select').selectOption('urgent');
    await expect(titles).toHaveText(['Средний адрес', 'Новый адрес', 'Старый адрес']);
    expect(await page.evaluate(() => localStorage.getItem('sadaka.sort.v1'))).toBe('urgent');
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    await page.reload();
    await expect(page.locator('#sort-select')).toHaveValue('urgent');
    await expect(titles).toHaveText(['Средний адрес', 'Новый адрес', 'Старый адрес']);
    await page.locator('#sort-select').selectOption('default');
    await expect(titles).toHaveText(['Старый адрес', 'Средний адрес', 'Новый адрес']);
    expect(await page.evaluate(() => localStorage.getItem('sadaka.sort.v1'))).toBeNull();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });

  test('«Мои данные»: скачивание, проверка формата и замена заметок и избранного', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const now = new Date().toISOString();
    const addressA = {
      id: 'local-data-a',
      city: 'Сунжа',
      address: 'ул. Данных, 1',
      who: 'Семья с заметкой',
      category: 'food',
      description: 'Нужны продукты для семьи.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      confirmedAt: '',
      verifiedAt: '',
      createdAt: now,
    };
    const addressB = {
      ...addressA,
      id: 'local-data-b',
      address: 'ул. Вторая, 2',
      who: 'Второй адрес',
      category: 'clothing',
      description: 'Нужна одежда для детей.',
    };
    const addressC = {
      ...addressA,
      id: 'local-data-c',
      city: 'Назрань',
      address: 'ул. Импортная, 3',
      who: 'Импортированный адрес',
      category: 'medicine',
      description: 'Нужны лекарства.',
    };
    const initialNotes = { 'local-data-a': 'Старая заметка' };
    await page.addInitScript(
      ({ addresses, favorites, notes }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(addresses));
        window.localStorage.setItem('sadaka.favorites.v1', JSON.stringify(favorites));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(notes));
        window.localStorage.setItem('sadaka.theme', 'dark');
        window.localStorage.setItem('sadaka.city', 'Сунжа');
        window.localStorage.setItem('sadaka.sort.v1', 'new');
      },
      { addresses: [addressA, addressB], favorites: [addressA, addressB], notes: initialNotes },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const cardA = page.locator('#cards .card', { hasText: 'ул. Данных, 1' });
    const cardB = page.locator('#cards .card', { hasText: 'ул. Вторая, 2' });
    await expect(cardA.locator('[data-slot="note-text"]')).toHaveText('Старая заметка');
    await expect(page.locator('#favorites-count')).toHaveText('2');
    await expect(page.locator('.site-footer').getByRole('link', { name: 'Как помочь' })).toBeVisible();
    await expect(page.locator('.site-footer').getByRole('link', { name: 'Помощь Безликим' })).toBeVisible();
    const bezlikieSection = page.locator('#bezlikie');
    await expect(bezlikieSection.getByRole('heading', { name: 'Помощь Безликим' })).toBeVisible();
    await expect(bezlikieSection.getByRole('link', { name: 'Открыть «Безликие»' })).toHaveAttribute(
      'href',
      'https://bezlikie.com/',
    );
    const openButton = page.locator('#my-data-open');
    await expect(openButton).toHaveText('Мои данные');

    const beforeSettings = await page.evaluate(() => ({
      theme: localStorage.getItem('sadaka.theme'),
      city: localStorage.getItem('sadaka.city'),
      sort: localStorage.getItem('sadaka.sort.v1'),
      largeFont: localStorage.getItem('sadaka.largeFont'),
      myCity: localStorage.getItem('sadaka.myCity.v1'),
      addresses: JSON.parse(localStorage.getItem('sadaka.localAddresses.v1')).map((item) => item.id),
    }));

    await openButton.click();
    const dialog = page.locator('#my-data-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Мои данные' })).toBeVisible();
    await expect(dialog).toContainText('хранятся только на этом устройстве');
    await expect(dialog.locator('.my-data-hint')).toContainText('сортировку');
    await expect(dialog.locator('#my-data-counts')).toHaveText('Заметок: 1 · В избранном: 2');
    await expect(dialog.locator('#my-data-download')).toHaveText('Скачать файл');
    await expect(dialog.locator('#my-data-upload')).toHaveText('Загрузить файл');
    await expect(dialog.locator('#my-data-file')).toHaveAttribute('type', 'file');
    await expect(dialog.locator('#my-data-file')).toHaveAttribute('accept', 'application/json,.json');
    const closeButton = dialog.locator('.my-data-foot').getByRole('button', { name: 'Закрыть' });
    await expect(closeButton).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await closeButton.click();
    await expect(dialog).toBeHidden();
    await openButton.click();
    await expect(dialog).toBeVisible();

    // Скачивание работает офлайн и содержит только заметки и избранное
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.locator('#my-data-download').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^sadaka-my-data-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    expect(Object.keys(exported).sort()).toEqual([
      'city',
      'favorites',
      'largeFont',
      'myCity',
      'notes',
      'sort',
      'theme',
    ]);
    expect(exported.notes).toEqual(initialNotes);
    expect(exported.theme).toBe('dark');
    expect(exported.largeFont).toBe(false);
    expect(exported.city).toBe('Сунжа');
    expect(exported.sort).toBe('new');
    expect(exported.myCity).toBeNull();
    expect(exported.favorites).toHaveLength(2);
    expect(exported.favorites.map((item) => item.id)).toEqual(['local-data-a', 'local-data-b']);
    expect(exported.favorites[0]).toMatchObject({
      id: 'local-data-a',
      city: 'Сунжа',
      address: 'ул. Данных, 1',
      who: 'Семья с заметкой',
      category: 'food',
      hidden: false,
    });

    // Файл неверного формата не заменяет данные
    await dialog.locator('#my-data-file').setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ notes: { 'local-data-a': 'Без избранного' } })),
    });
    await expect(dialog.locator('#my-data-error')).toBeVisible();
    await expect(dialog.locator('#my-data-confirm')).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.notes.v1')))).toEqual(
      initialNotes,
    );

    // Подтверждение и замена только заметок и избранного
    const imported = {
      notes: {
        'local-data-a': 'Новая заметка из файла',
        'local-data-b': 'Вторая заметка',
      },
      favorites: [addressC],
    };
    await dialog.locator('#my-data-file').setInputFiles({
      name: 'sadaka-my-data.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(imported)),
    });
    await expect(dialog.locator('#my-data-error')).toBeHidden();
    await expect(dialog.locator('#my-data-confirm')).toBeVisible();
    await expect(dialog.locator('#my-data-confirm-text')).toHaveText(
      'Заменить: 2 заметок, 1 адресов в избранном',
    );
    await expect(cardA.locator('[data-slot="note-text"]')).toHaveText('Старая заметка');
    await expect(page.locator('#favorites-count')).toHaveText('2');

    await dialog.locator('#my-data-apply').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Личные данные загружены');
    await expect(cardA.locator('[data-slot="note-text"]')).toHaveText('Новая заметка из файла');
    await expect(cardB.locator('[data-slot="note-text"]')).toHaveText('Вторая заметка');
    await expect(page.locator('#favorites-count')).toHaveText('1');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.notes.v1')))).toEqual(
      imported.notes,
    );
    const storedFavorites = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('sadaka.favorites.v1')),
    );
    expect(storedFavorites).toHaveLength(1);
    expect(storedFavorites[0]).toMatchObject({
      id: 'local-data-c',
      city: 'Назрань',
      address: 'ул. Импортная, 3',
      who: 'Импортированный адрес',
      category: 'medicine',
      hidden: false,
    });

    await page.locator('#favorites-open').click();
    const favoritesDialog = page.locator('#favorites-dialog');
    await expect(favoritesDialog).toBeVisible();
    await expect(favoritesDialog.locator('.favorite-item')).toHaveCount(1);
    await expect(favoritesDialog.locator('.favorite-item')).toContainText('Импортированный адрес');
    await expect(favoritesDialog.locator('.favorite-item')).toContainText('ул. Импортная, 3');
    await expect(favoritesDialog.locator('.favorite-item')).not.toContainText('Семья с заметкой');
    await page.keyboard.press('Escape');
    await expect(favoritesDialog).toBeHidden();

    const afterSettings = await page.evaluate(() => ({
      theme: localStorage.getItem('sadaka.theme'),
      city: localStorage.getItem('sadaka.city'),
      sort: localStorage.getItem('sadaka.sort.v1'),
      largeFont: localStorage.getItem('sadaka.largeFont'),
      myCity: localStorage.getItem('sadaka.myCity.v1'),
      addresses: JSON.parse(localStorage.getItem('sadaka.localAddresses.v1')).map((item) => item.id),
    }));
    expect(afterSettings).toEqual(beforeSettings);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('#sort-select')).toHaveValue('new');
    await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');

    // Загрузка файла с настройками восстанавливает тему, шрифт, город, сортировку и «Мой город»
    const importedWithSettings = {
      notes: { 'local-data-c': 'Заметка с настройками' },
      favorites: [addressC],
      theme: 'light',
      largeFont: true,
      city: 'Назрань',
      sort: 'urgent',
      myCity: { name: 'Магас', lastSeen: 1700000000456 },
    };
    await openButton.click();
    await expect(dialog).toBeVisible();
    await dialog.locator('#my-data-file').setInputFiles({
      name: 'sadaka-my-data.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(importedWithSettings)),
    });
    await expect(dialog.locator('#my-data-confirm')).toBeVisible();
    await dialog.locator('#my-data-apply').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Личные данные загружены');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-theme-pref', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-font', 'large');
    await expect(page.locator('#mobile-city-name')).toHaveText('Назрань');
    await expect(page.locator('#sort-select')).toHaveValue('urgent');
    expect(new URL(page.url()).searchParams.get('city')).toBe('Назрань');
    expect(
      await page.evaluate(() => ({
        theme: localStorage.getItem('sadaka.theme'),
        largeFont: localStorage.getItem('sadaka.largeFont'),
        city: localStorage.getItem('sadaka.city'),
        sort: localStorage.getItem('sadaka.sort.v1'),
        myCity: JSON.parse(localStorage.getItem('sadaka.myCity.v1')),
      })),
    ).toEqual({
      theme: 'light',
      largeFont: '1',
      city: 'Назрань',
      sort: 'urgent',
      myCity: { name: 'Магас', lastSeen: 1700000000456 },
    });
    await expect(
      page.locator('#cards .card', { hasText: 'ул. Данных, 1' }),
    ).toHaveCount(0);

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('кнопка «Обновить»: загружает новые адреса и работает офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      createdAt: new Date().toISOString(),
    };
    await page.addInitScript((address) => {
      if (!window.localStorage.getItem('sadaka.localAddresses.v1')) {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify([address]));
      }
    }, { ...base, id: 'local-refresh-1', address: 'ул. Первая, 1', who: 'Первый адрес' });

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const refresh = page.locator('#refresh-open');
    await expect(refresh).toBeVisible();
    await expect(refresh).toHaveAttribute('aria-label', 'Обновить данные');
    await expect(page.locator('#cards .card')).toHaveCount(1);

    await page.evaluate((address) => {
      const list = JSON.parse(localStorage.getItem('sadaka.localAddresses.v1'));
      list.push(address);
      localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(list));
    }, { ...base, id: 'local-refresh-2', address: 'ул. Новая, 2', who: 'Новый адрес' });

    await refresh.click();
    await expect(page.locator('#toast')).toHaveText('Данные обновлены');
    await expect(page.locator('#cards .card')).toHaveCount(2);
    await expect(page.locator('#cards .card', { hasText: 'ул. Новая, 2' })).toBeVisible();
    await expect(refresh).toBeEnabled();

    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await refresh.click();
    await expect(page.locator('#toast')).toHaveText('Нет соединения — показаны сохранённые данные');
    await expect(page.locator('#cards .card')).toHaveCount(2);
    expect(await refresh.evaluate((node) => node.classList.contains('is-spinning'))).toBe(false);
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });

  test('фильтр «С заметкой»: заметки, поиск, категории, «Срочно», «Везде» и офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const shift = (days) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return fmt(d);
    };
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: new Date().toISOString(),
    };
    const addresses = [
      {
        ...base,
        id: 'local-note-a',
        address: 'ул. Заметная, 1',
        who: 'Семья с заметкой',
        neededUntil: shift(2),
      },
      {
        ...base,
        id: 'local-note-b',
        address: 'ул. Одежда, 2',
        who: 'Одежда с заметкой',
        category: 'clothing',
        description: 'Нужна тёплая одежда для детей.',
      },
      {
        ...base,
        id: 'local-note-c',
        address: 'ул. Без заметки, 3',
        who: 'Срочный без заметки',
        neededUntil: shift(1),
      },
      {
        ...base,
        id: 'local-note-d',
        address: 'ул. Скрытая, 4',
        who: 'Скрытый с заметкой',
        hidden: true,
        neededUntil: shift(1),
      },
      {
        ...base,
        id: 'local-note-e',
        address: 'ул. Завершённая, 5',
        who: 'Завершённый с заметкой',
        category: 'clothing',
        description: 'Нужна одежда, помощь уже оказана.',
        helpDone: true,
      },
      {
        ...base,
        id: 'local-note-f',
        city: 'Назрань',
        address: 'ул. Назрановская, 6',
        who: 'Назрань с заметкой',
        description: 'Нужна помощь в Назрани.',
      },
      {
        ...base,
        id: 'local-note-g',
        address: 'ул. Лекарственная, 7',
        who: 'Лекарства без заметки',
        category: 'medicine',
        description: 'Нужны лекарства на месяц.',
      },
    ];
    const notes = {
      'local-note-a': 'Позвонить в пятницу',
      'local-note-b': 'Купить тёплую одежду',
      'local-note-d': 'Скрытая заметка',
      'local-note-e': 'Завершённая заметка',
      'local-note-f': 'Назранская заметка',
    };
    await page.addInitScript(
      ({ rows, noteMap }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
      },
      { rows: addresses, noteMap: notes },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const noteFilter = page.locator('#note-filter');
    const activeTitles = page.locator('#cards > .card .card-title');
    await expect(noteFilter).toBeVisible();
    await expect(noteFilter).toHaveText('С заметкой');
    await expect(noteFilter).toHaveAttribute('aria-pressed', 'false');
    await expect(activeTitles).toHaveText([
      'Семья с заметкой',
      'Одежда с заметкой',
      'Срочный без заметки',
      'Лекарства без заметки',
    ]);

    // Показывает только адреса с заметкой; скрытые и завершённые не попадают в активные
    await noteFilter.click();
    await expect(noteFilter).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 3');
    await expect(activeTitles).toHaveText(['Семья с заметкой', 'Одежда с заметкой']);
    await expect(page.locator('#cards')).not.toContainText('Скрытый с заметкой');
    await expect(page.locator('#done-block')).toContainText('Завершённый с заметкой');
    await expect(page.locator('#cards > .card', { hasText: 'Завершённый с заметкой' })).toHaveCount(0);
    const cardA = page.locator('#cards > .card', { hasText: 'ул. Заметная, 1' });
    await expect(cardA.locator('[data-slot="note-text"]')).toHaveText('Позвонить в пятницу');
    await expect(cardA.locator('[data-slot="note-row"]')).toBeVisible();

    // Работает вместе с поиском
    await page.locator('#address-search').fill('Семья');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 1');
    await expect(activeTitles).toHaveText(['Семья с заметкой']);
    await page.locator('#address-search-clear').click();
    await expect(activeTitles).toHaveText(['Семья с заметкой', 'Одежда с заметкой']);

    // Работает вместе с фильтром категории
    await page.locator('#category-filters').getByRole('button', { name: 'Продукты' }).click();
    await expect(activeTitles).toHaveText(['Семья с заметкой']);
    await page.locator('#category-filters').getByRole('button', { name: 'Все' }).click();
    await expect(activeTitles).toHaveText(['Семья с заметкой', 'Одежда с заметкой']);

    // Работает вместе с фильтром «Срочно»
    await page.locator('#category-filters').getByRole('button', { name: 'Срочно' }).click();
    await expect(noteFilter).toHaveAttribute('aria-pressed', 'true');
    await expect(activeTitles).toHaveText(['Семья с заметкой']);
    await page.locator('#category-filters').getByRole('button', { name: 'Все' }).click();

    // Пустое состояние и сброс фильтров
    await page.locator('#category-filters').getByRole('button', { name: 'Лекарства' }).click();
    await expect(page.locator('#empty-state')).toBeVisible();
    await expect(page.locator('#empty-title')).toHaveText('Адресов с заметками нет');
    await expect(page.locator('#empty-action')).toHaveText('Показать все адреса');
    await page.locator('#empty-action').click();
    await expect(noteFilter).toHaveAttribute('aria-pressed', 'false');
    await expect(activeTitles).toHaveCount(4);
    await expect(page.locator('#address-search')).toHaveValue('');

    // Режим «Везде» показывает заметки из всех городов
    await noteFilter.click();
    await page.locator('#search-scope label.segmented-option', { hasText: 'Везде' }).click();
    await expect(page.locator('#mobile-city-name')).toHaveText('Поиск везде');
    await expect(page.locator('#results-info')).toHaveText('Найдено: 4');
    await expect(activeTitles).toHaveText([
      'Назрань с заметкой',
      'Семья с заметкой',
      'Одежда с заметкой',
    ]);
    await expect(page.locator('#cards')).not.toContainText('Скрытый с заметкой');
    await expect(page.locator('#done-block')).toContainText('Завершённый с заметкой');

    // Офлайн-режим: фильтр доступен и продолжает работать
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await expect(noteFilter).toBeVisible();
    await noteFilter.click();
    await expect(noteFilter).toHaveAttribute('aria-pressed', 'false');
    await expect(activeTitles).toHaveCount(5);
    await noteFilter.click();
    await expect(noteFilter).toHaveAttribute('aria-pressed', 'true');
    await expect(activeTitles).toHaveCount(3);
    await expect(cardA.locator('[data-slot="note-row"]')).toBeVisible();
    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });

  test('отправка заметки из карточки и листа заметки', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: new Date().toISOString(),
    };
    const addressA = {
      ...base,
      id: 'local-share-note',
      address: 'ул. Заметная, 1',
      who: 'Семья с заметкой',
    };
    const addressB = {
      ...base,
      id: 'local-share-empty',
      address: 'ул. Без заметки, 2',
      who: 'Без заметки',
    };
    const notes = { 'local-share-note': 'Позвонить в пятницу' };
    await page.addInitScript(
      ({ rows, noteMap }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
        try {
          Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        } catch {
          // ignore
        }
      },
      { rows: [addressA, addressB], noteMap: notes },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const cardA = page.locator('#cards .card', { hasText: 'ул. Заметная, 1' });
    const cardB = page.locator('#cards .card', { hasText: 'ул. Без заметки, 2' });
    await expect(cardA.locator('[data-slot="note-row"]')).toBeVisible();
    await expect(cardA.locator('[data-action="note-send"]')).toBeVisible();
    await expect(cardA.locator('[data-action="note-send"]')).toHaveText('Отправить');
    await expect(cardB.locator('[data-slot="note-row"]')).toBeHidden();
    await expect(cardB.locator('[data-action="note-send"]')).toBeHidden();

    const expected =
      'Заметка к адресу: Сунжа, ул. Заметная, 1 — Семья с заметкой\nПозвонить в пятницу';

    // Без Web Share API текст копируется в буфер, в том числе офлайн
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await cardA.locator('[data-action="note-send"]').click();
    await expect(page.locator('#toast')).toHaveText(
      'Заметка скопирована — можно отправить в мессенджере',
    );
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.notes.v1')))).toEqual(
      notes,
    );

    // Отправка из листа заметки и уведомление внутри листа
    await cardA.locator('[data-action="note-edit"]').click();
    const dialog = page.locator('#note-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#note-send')).toBeVisible();
    await dialog.locator('#note-send').click();
    await expect(dialog.locator('#note-send-message')).toBeVisible();
    await expect(dialog.locator('#note-send-message')).toHaveText(
      'Заметка скопирована — можно отправить в мессенджере',
    );
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    await expect(dialog).toBeVisible();

    await dialog.locator('#note-text').fill('Черновик для отправки');
    await expect(dialog.locator('#note-send-message')).toBeHidden();
    await dialog.locator('#note-send').click();
    await expect(dialog.locator('#note-send-message')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'Заметка к адресу: Сунжа, ул. Заметная, 1 — Семья с заметкой\nЧерновик для отправки',
    );
    await dialog.locator('.note-foot [data-close-dialog]').click();
    await expect(dialog).toBeHidden();

    // Без заметки кнопки отправки нет
    await cardB.locator('[data-action="note"]').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#note-send')).toBeHidden();
    await dialog.locator('.note-foot [data-close-dialog]').click();
    await expect(dialog).toBeHidden();

    // Системное меню «Поделиться» получает тот же текст
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'share', {
        value: async (data) => {
          window.__sharedNote = data;
        },
        configurable: true,
      });
    });
    await cardA.locator('[data-action="note-send"]').click();
    await page.waitForFunction(() => Boolean(window.__sharedNote));
    expect(await page.evaluate(() => window.__sharedNote)).toEqual({
      title: 'Заметка к адресу',
      text: expected,
    });
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.notes.v1')))).toEqual(
      notes,
    );

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });

  test('автообновление при возврате и после связи сохраняет фильтры и не мешает форме', async ({ page }) => {
    const errors = [];
    let expectDataLoadError = false;
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      if (expectDataLoadError && text.includes('Не удалось загрузить данные GitHub Pages')) {
        return;
      }
      errors.push(text);
    });
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: new Date().toISOString(),
    };
    const addressA = {
      ...base,
      id: 'auto-refresh-a',
      address: 'ул. Первая, 1',
      who: 'Семья Ивановых',
    };
    const notes = {
      'auto-refresh-a': 'Заметка A',
      'auto-refresh-b': 'Заметка B',
      'auto-refresh-c': 'Заметка C',
    };
    await page.addInitScript(
      ({ rows, noteMap }) => {
        if (!window.localStorage.getItem('sadaka.localAddresses.v1')) {
          window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        }
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
      },
      { rows: [addressA], noteMap: notes },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    const noteFilter = page.locator('#note-filter');
    const search = page.locator('#address-search');
    const productsChip = page.locator('#category-filters').getByRole('button', { name: 'Продукты' });
    await search.fill('Ивановых');
    await productsChip.click();
    await noteFilter.click();
    await expect(page.locator('#cards .card')).toHaveCount(1);

    const assertView = async (count) => {
      await expect(page.locator('#mobile-city-name')).toHaveText('Сунжа');
      await expect(search).toHaveValue('Ивановых');
      await expect(productsChip).toHaveAttribute('aria-pressed', 'true');
      await expect(noteFilter).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#cards .card')).toHaveCount(count);
    };
    await assertView(1);

    await page.evaluate(() => {
      window.__swUpdateCalls = 0;
      Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
        configurable: true,
        value: async () => ({
          active: true,
          installing: null,
          waiting: null,
          update: async () => {
            window.__swUpdateCalls += 1;
          },
        }),
      });
    });

    // Возврат на вкладку обновляет данные, но не сбрасывает город, поиск и фильтры
    await page.evaluate((address) => {
      const list = JSON.parse(localStorage.getItem('sadaka.localAddresses.v1'));
      list.push(address);
      localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(list));
    }, { ...base, id: 'auto-refresh-b', address: 'ул. Вторая, 2', who: 'Семья Ивановых 2' });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('#cards .card')).toHaveCount(2);
    await assertView(2);
    await page.waitForFunction(() => window.__swUpdateCalls >= 1);
    await expect(page.locator('#refresh-open')).toBeVisible();

    // Во время открытой формы автообновление не запускается
    await page.locator('#add-open').click();
    const addDialog = page.locator('#add-dialog');
    await expect(addDialog).toBeVisible();
    await page.evaluate((address) => {
      const list = JSON.parse(localStorage.getItem('sadaka.localAddresses.v1'));
      list.push(address);
      localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(list));
    }, { ...base, id: 'auto-refresh-c', address: 'ул. Третья, 3', who: 'Семья Ивановых 3' });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(200);
    await expect(page.locator('#cards .card')).toHaveCount(2);
    await addDialog.locator('.sheet-head [data-close-dialog]').click();
    await expect(addDialog).toBeHidden();
    await expect(page.locator('#cards .card')).toHaveCount(2);

    // После восстановления связи данные обновляются и фильтры сохраняются
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.locator('#cards .card')).toHaveCount(3);
    await assertView(3);

    // Новая версия сайта перезагружает страницу, сохраняя выбранные фильтры
    await page.evaluate(() => {
      Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
        configurable: true,
        value: async () => ({
          active: true,
          installing: {},
          waiting: null,
          update: async () => {},
        }),
      });
    });
    await Promise.all([
      page.waitForEvent('framenavigated'),
      page.evaluate(() => window.dispatchEvent(new Event('online'))),
    ]);
    await expect(page.locator('#cards .card')).toHaveCount(3);
    await assertView(3);

    // Ошибка загрузки показывает уведомление и оставляет старые данные
    expectDataLoadError = true;
    await page.evaluate(() => {
      window.__originalFetch = window.fetch;
      window.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : input && input.url ? input.url : '';
        if (url.includes('data/addresses.json')) {
          return Promise.resolve(
            new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } }),
          );
        }
        return window.__originalFetch(input, init);
      };
    });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.locator('#toast')).toHaveText(
      'Не удалось обновить данные. Попробуйте ещё раз.',
    );
    await assertView(3);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });

  test('пометка «Моя заметка» в избранном открывает лист заметки и обновляет список', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: new Date().toISOString(),
    };
    const addressA = {
      ...base,
      id: 'fav-note-a',
      address: 'ул. Заметная, 1',
      who: 'Семья с заметкой',
    };
    const addressB = {
      ...base,
      id: 'fav-note-b',
      address: 'ул. Без заметки, 2',
      who: 'Семья без заметки',
    };
    const notes = { 'fav-note-a': 'Старая заметка' };
    await page.addInitScript(
      ({ rows, favorites, noteMap }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        window.localStorage.setItem('sadaka.favorites.v1', JSON.stringify(favorites));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
      },
      { rows: [addressA, addressB], favorites: [addressA, addressB], noteMap: notes },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await page.locator('#favorites-open').click();
    const favorites = page.locator('#favorites-dialog');
    await expect(favorites).toBeVisible();
    const favoriteA = favorites.locator('.favorite-item', { hasText: 'ул. Заметная, 1' });
    const favoriteB = favorites.locator('.favorite-item', { hasText: 'ул. Без заметки, 2' });
    const noteButtonA = favoriteA.getByRole('button', { name: 'Моя заметка' });
    await expect(noteButtonA).toBeVisible();
    await expect(favoriteB.locator('.favorite-item-note')).toHaveCount(0);

    // Кнопка открывает лист заметки поверх избранного
    await noteButtonA.click();
    const noteDialog = page.locator('#note-dialog');
    await expect(noteDialog).toBeVisible();
    expect(await favorites.evaluate((node) => node.open)).toBe(true);
    await expect(noteDialog.locator('#note-text')).toHaveValue('Старая заметка');
    await expect(noteDialog.locator('#note-delete')).toBeEnabled();

    await noteDialog.locator('#note-text').fill('Новая заметка из избранного');
    await noteDialog.locator('#note-save').click();
    await expect(noteDialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Заметка сохранена');
    expect(await favorites.evaluate((node) => node.open)).toBe(true);
    await expect(favoriteA.getByRole('button', { name: 'Моя заметка' })).toBeVisible();
    await expect(
      page.locator('#cards .card', { hasText: 'ул. Заметная, 1' }).locator('[data-slot="note-text"]'),
    ).toHaveText('Новая заметка из избранного');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.notes.v1')))).toEqual({
      'fav-note-a': 'Новая заметка из избранного',
    });

    // Удаление заметки из того же листа убирает пометку и блок на карточке
    await favoriteA.getByRole('button', { name: 'Моя заметка' }).click();
    await expect(noteDialog).toBeVisible();
    await expect(noteDialog.locator('#note-text')).toHaveValue('Новая заметка из избранного');
    await noteDialog.locator('#note-delete').click();
    await expect(noteDialog).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Заметка удалена');
    expect(await favorites.evaluate((node) => node.open)).toBe(true);
    await expect(favoriteA.locator('.favorite-item-note')).toHaveCount(0);
    await expect(favoriteB.locator('.favorite-item-note')).toHaveCount(0);
    await expect(
      page.locator('#cards .card', { hasText: 'ул. Заметная, 1' }).locator('[data-slot="note-row"]'),
    ).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('sadaka.notes.v1'))).toBeNull();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('«Поделиться избранным» копирует и передаёт в системное меню только избранные адреса', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      try {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      } catch {}
    });
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: new Date().toISOString(),
    };
    const addressA = {
      ...base,
      id: 'fav-share-a',
      address: 'ул. Заметная, 1',
      who: 'Семья с заметкой',
    };
    const addressB = {
      ...base,
      id: 'fav-share-b',
      category: 'clothing',
      description: 'Нужна тёплая одежда.',
      address: 'ул. Без заметки, 2',
      who: 'Семья без заметки',
    };
    const notes = { 'fav-share-a': 'Личная заметка не для отправки' };
    await page.addInitScript(
      ({ rows, favorites, noteMap }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        window.localStorage.setItem('sadaka.favorites.v1', JSON.stringify(favorites));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
      },
      { rows: [addressA, addressB], favorites: [addressA, addressB], noteMap: notes },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#cards .card')).toHaveCount(2);
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await page.locator('#favorites-open').click();
    const favorites = page.locator('#favorites-dialog');
    await expect(favorites).toBeVisible();
    const shareButton = page.locator('#favorites-share');
    await expect(shareButton).toBeVisible();
    await expect(shareButton).toHaveText('Поделиться избранным');

    await shareButton.click();
    await expect(page.locator('#toast')).toHaveText(
      'Избранное скопировано — можно отправить в мессенджере',
    );
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain('Садака — помощь рядом. Избранное');
    expect(clipboard).toContain(
      '1. Семья с заметкой — Сунжа, ул. Заметная, 1. Продукты: Нужны продукты для семьи на неделю.',
    );
    expect(clipboard).toContain(
      '2. Семья без заметки — Сунжа, ул. Без заметки, 2. Одежда: Нужна тёплая одежда.',
    );
    expect(clipboard).not.toContain('Личная заметка не для отправки');
    expect(clipboard).toContain('/sadaka-app/');

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'share', {
        value: async (data) => {
          window.__sharedFavorites = data;
        },
        configurable: true,
      });
    });
    await shareButton.click();
    await page.waitForFunction(() => Boolean(window.__sharedFavorites));
    expect(await page.evaluate(() => window.__sharedFavorites)).toEqual({
      title: 'Садака — помощь рядом',
      text: clipboard,
    });

    await favorites.getByRole('button', { name: /Убрать из избранного/ }).first().click();
    await expect(shareButton).toBeVisible();
    await favorites.getByRole('button', { name: /Убрать из избранного/ }).first().click();
    await expect(favorites.locator('#favorites-empty')).toBeVisible();
    await expect(shareButton).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('поиск по избранному фильтрует по полям адреса и заметке офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const base = {
      description: 'Нужна помощь.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: new Date().toISOString(),
    };
    const addressA = {
      ...base,
      id: 'fav-search-a',
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      address: 'ул. Заметная, 1',
      who: 'Семья с заметкой',
    };
    const addressB = {
      ...base,
      id: 'fav-search-b',
      city: 'Назрань',
      category: 'clothing',
      description: 'Нужна тёплая одежда.',
      address: 'ул. Без заметки, 2',
      who: 'Семья без заметки',
    };
    const addressC = {
      ...base,
      id: 'fav-search-c',
      city: 'Карабулак',
      category: 'medicine',
      description: 'Нужны лекарства.',
      address: 'ул. Лекарственная, 3',
      who: 'Одинокий сосед',
    };
    const notes = { 'fav-search-a': 'Помощь в пятницу' };
    await page.addInitScript(
      ({ rows, favorites, noteMap }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        window.localStorage.setItem('sadaka.favorites.v1', JSON.stringify(favorites));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
      },
      {
        rows: [addressA, addressB, addressC],
        favorites: [addressA, addressB, addressC],
        noteMap: notes,
      },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#favorites-count')).toHaveText('3');
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await page.locator('#favorites-open').click();
    const favorites = page.locator('#favorites-dialog');
    await expect(favorites).toBeVisible();
    const search = page.locator('#favorites-search');
    await expect(search).toBeVisible();
    const items = favorites.locator('.favorite-item');
    await expect(items).toHaveCount(3);
    const savedBefore = await page.evaluate(() => localStorage.getItem('sadaka.favorites.v1'));

    await search.fill('одинокий');
    await expect(items).toHaveCount(1);
    await expect(items).toContainText('ул. Лекарственная, 3');

    await search.fill('сунжа');
    await expect(items).toHaveCount(1);
    await expect(items).toContainText('Семья с заметкой');
    await expect(page.locator('#favorites-search-clear')).toBeVisible();
    await page.locator('#favorites-search-clear').click();
    await expect(search).toHaveValue('');
    await expect(items).toHaveCount(3);

    await search.fill('назрань');
    await expect(items).toHaveCount(1);
    await expect(items).toContainText('Семья без заметки');

    await search.fill('одежда');
    await expect(items).toHaveCount(1);
    await expect(items).toContainText('Семья без заметки');

    await search.fill('лекарственная');
    await expect(items).toHaveCount(1);
    await expect(items).toContainText('Одинокий сосед');

    await search.fill('пятницу');
    await expect(items).toHaveCount(1);
    await expect(items).toContainText('Семья с заметкой');
    const noteButton = items.getByRole('button', { name: 'Моя заметка' });
    await expect(noteButton).toBeVisible();
    await noteButton.click();
    const noteDialog = page.locator('#note-dialog');
    await expect(noteDialog).toBeVisible();
    await expect(noteDialog.locator('#note-text')).toHaveValue('Помощь в пятницу');
    await noteDialog.locator('[data-close-dialog]').first().click();
    await expect(noteDialog).toBeHidden();
    await expect(favorites).toBeVisible();

    await search.fill('нет такого');
    await expect(items).toHaveCount(0);
    const noResults = favorites.locator('#favorites-no-results');
    await expect(noResults).toBeVisible();
    await expect(noResults.locator('h3')).toHaveText('Ничего не найдено');
    await expect(page.locator('#favorites-empty')).toBeHidden();
    await noResults.getByRole('button', { name: 'Сбросить поиск' }).click();
    await expect(search).toHaveValue('');
    await expect(items).toHaveCount(3);
    await expect(noResults).toBeHidden();

    expect(await page.evaluate(() => localStorage.getItem('sadaka.favorites.v1'))).toBe(savedBefore);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('срок помощи в избранном: «Нужно до» и «Срок истёк» офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const shift = (days) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return fmt(d);
    };
    const label = (value) => {
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(year, month - 1, day);
      return new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
      }).format(date);
    };
    const expiredIso = shift(-1);
    const futureIso = shift(10);
    const expiredLabel = label(expiredIso);
    const futureLabel = label(futureIso);
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      createdAt: new Date().toISOString(),
    };
    const addressExpired = {
      ...base,
      id: 'fav-deadline-expired',
      address: 'ул. Просроченная, 1',
      who: 'Просроченный избранный',
      neededUntil: expiredIso,
    };
    const addressFuture = {
      ...base,
      id: 'fav-deadline-future',
      address: 'ул. Будущая, 2',
      who: 'Будущий избранный',
      neededUntil: futureIso,
    };
    const addressNoDeadline = {
      ...base,
      id: 'fav-deadline-none',
      address: 'ул. Без срока, 3',
      who: 'Без срока',
    };
    const notes = { 'fav-deadline-expired': 'Позвонить заранее' };
    await page.addInitScript(
      ({ rows, favorites, noteMap }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        window.localStorage.setItem('sadaka.favorites.v1', JSON.stringify(favorites));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
      },
      {
        rows: [addressExpired, addressFuture, addressNoDeadline],
        favorites: [addressExpired, addressFuture, addressNoDeadline],
        noteMap: notes,
      },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#favorites-count')).toHaveText('3');
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await page.locator('#favorites-open').click();
    const favorites = page.locator('#favorites-dialog');
    await expect(favorites).toBeVisible();
    const expiredItem = favorites.locator('.favorite-item', { hasText: 'Просроченный избранный' });
    const futureItem = favorites.locator('.favorite-item', { hasText: 'Будущий избранный' });
    const noDeadlineItem = favorites.locator('.favorite-item', { hasText: 'Без срока' });

    await expect(expiredItem).toContainText(`Нужно до ${expiredLabel}`);
    await expect(expiredItem.locator('.badge-stale')).toHaveText('Срок истёк');
    await expect(expiredItem.getByRole('button', { name: 'Моя заметка' })).toBeVisible();
    await expect(futureItem).toContainText(`Нужно до ${futureLabel}`);
    await expect(futureItem.locator('.badge-stale')).toHaveCount(0);
    await expect(noDeadlineItem.locator('.favorite-item-needed')).toHaveCount(0);

    await page.locator('#favorites-search').fill('просроченный');
    await expect(favorites.locator('.favorite-item')).toHaveCount(1);
    await expect(expiredItem).toContainText(`Нужно до ${expiredLabel}`);
    await expect(expiredItem.locator('.badge-stale')).toHaveText('Срок истёк');
    const noteButton = expiredItem.getByRole('button', { name: 'Моя заметка' });
    await expect(noteButton).toBeVisible();
    await noteButton.click();
    const noteDialog = page.locator('#note-dialog');
    await expect(noteDialog).toBeVisible();
    await expect(noteDialog.locator('#note-text')).toHaveValue('Позвонить заранее');
    await noteDialog.locator('[data-close-dialog]').first().click();
    await expect(noteDialog).toBeHidden();
    await page.locator('#favorites-search').fill('');
    await expect(favorites.locator('.favorite-item')).toHaveCount(3);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('«Маршрут» в избранном открывает выбор навигатора офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const addressA = {
      id: 'fav-route-a',
      city: 'Сунжа',
      address: 'ул. Маршрутная, 1',
      who: 'Семья для маршрута',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: new Date().toISOString(),
    };
    await page.addInitScript(
      ({ row }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify([row]));
        window.localStorage.setItem('sadaka.favorites.v1', JSON.stringify([row]));
      },
      { row: addressA },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#favorites-count')).toHaveText('1');
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await page.locator('#favorites-open').click();
    const favorites = page.locator('#favorites-dialog');
    await expect(favorites).toBeVisible();
    const favoriteItem = favorites.locator('.favorite-item');
    await expect(favoriteItem).toHaveCount(1);
    await expect(favoriteItem.getByRole('button', { name: 'Перейти к городу' })).toBeVisible();
    const savedBefore = await page.evaluate(() => localStorage.getItem('sadaka.favorites.v1'));

    await favoriteItem.getByRole('button', { name: 'Маршрут', exact: true }).click();
    const routeDialog = page.locator('#route-dialog');
    await expect(routeDialog).toBeVisible();
    await expect(routeDialog.locator('#route-address')).toHaveText('Сунжа, ул. Маршрутная, 1');
    await expect(routeDialog.locator('.route-option')).toHaveCount(4);
    const encoded = encodeURIComponent('Сунжа, ул. Маршрутная, 1');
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
    expect(await favorites.evaluate((node) => node.open)).toBe(true);

    await routeDialog.locator('[data-close-dialog]').first().click();
    await expect(routeDialog).toBeHidden();
    await expect(favorites).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('sadaka.favorites.v1'))).toBe(savedBefore);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('очистка избранного с подтверждением офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: new Date().toISOString(),
    };
    const addressA = {
      ...base,
      id: 'fav-clear-a',
      address: 'ул. Первая, 1',
      who: 'Первый избранный',
    };
    const addressB = {
      ...base,
      id: 'fav-clear-b',
      address: 'ул. Вторая, 2',
      who: 'Второй избранный',
    };
    const notes = {
      'fav-clear-a': 'Заметка остаётся',
      'fav-clear-b': 'Вторая заметка',
    };
    await page.addInitScript(
      ({ rows, favorites, noteMap }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        window.localStorage.setItem('sadaka.favorites.v1', JSON.stringify(favorites));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
      },
      { rows: [addressA, addressB], favorites: [addressA, addressB], noteMap: notes },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#favorites-count')).toHaveText('2');
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    const savedNotes = await page.evaluate(() => localStorage.getItem('sadaka.notes.v1'));
    const savedAddresses = await page.evaluate(() =>
      localStorage.getItem('sadaka.localAddresses.v1'),
    );
    await page.locator('#favorites-open').click();
    const favorites = page.locator('#favorites-dialog');
    await expect(favorites).toBeVisible();
    const clearButton = page.locator('#favorites-clear');
    const confirm = page.locator('#favorites-clear-confirm');
    await expect(clearButton).toBeVisible();
    await expect(clearButton).toHaveText('Очистить');
    await expect(favorites.locator('.favorite-item')).toHaveCount(2);

    await clearButton.click();
    await expect(confirm).toBeVisible();
    await expect(page.locator('#favorites-clear-text')).toHaveText(
      'Удалить все 2 адреса из избранного?',
    );
    await expect(confirm.getByRole('button', { name: 'Отмена' })).toBeVisible();
    await expect(confirm.getByRole('button', { name: 'Удалить все' })).toBeVisible();
    await expect(favorites.locator('.favorite-item')).toHaveCount(2);

    await confirm.getByRole('button', { name: 'Отмена' }).click();
    await expect(confirm).toBeHidden();
    await expect(favorites.locator('.favorite-item')).toHaveCount(2);

    await clearButton.click();
    await confirm.getByRole('button', { name: 'Удалить все' }).click();
    await expect(page.locator('#toast')).toHaveText('Избранное очищено');
    await expect(favorites.locator('.favorite-item')).toHaveCount(0);
    await expect(favorites.locator('#favorites-empty')).toBeVisible();
    await expect(confirm).toBeHidden();
    await expect(page.locator('#favorites-share')).toBeHidden();
    await expect(clearButton).toBeHidden();
    await expect(page.locator('#favorites-count')).toBeHidden();
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('sadaka.favorites.v1'))),
    ).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('sadaka.notes.v1'))).toBe(savedNotes);
    expect(await page.evaluate(() => localStorage.getItem('sadaka.localAddresses.v1'))).toBe(
      savedAddresses,
    );

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await page.keyboard.press('Escape');
    await expect(favorites).toBeHidden();
    await expect(
      page.locator('#cards .card').first().getByRole('button', { name: 'В избранное' }),
    ).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#favorites-open').click();
    await expect(favorites).toBeVisible();
    await expect(favorites.locator('#favorites-empty')).toBeVisible();
    await expect(clearButton).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(favorites).toBeHidden();

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('отметки проверки и подтверждения в избранном офлайн', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const now = new Date();
    const todayAtNoon = new Date(now);
    todayAtNoon.setHours(12, 0, 0, 0);
    const day = 86400000;
    const verifiedIso = new Date(now.getTime() - 2 * day).toISOString();
    const staleIso = new Date(now.getTime() - 35 * day).toISOString();
    const soonIso = new Date(now.getTime() - 50 * day).toISOString();
    const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const verifiedText = `Проверен администратором · ${dateFormatter.format(
      new Date(verifiedIso),
    )}`;
    const staleConfirmedText = `Подтверждён ${dateFormatter.format(new Date(staleIso))}`;
    const soonConfirmedText = `Подтверждён ${dateFormatter.format(new Date(soonIso))}`;
    const base = {
      city: 'Сунжа',
      category: 'food',
      description: 'Нужны продукты для семьи на неделю.',
      contact: '',
      isDemo: false,
      helpDone: false,
      hidden: false,
      neededUntil: '',
      createdAt: todayAtNoon.toISOString(),
    };
    const addressVerified = {
      ...base,
      id: 'fav-check-verified',
      address: 'ул. Проверенная, 1',
      who: 'Проверенный избранный',
      confirmedAt: todayAtNoon.toISOString(),
      verifiedAt: verifiedIso,
    };
    const addressStale = {
      ...base,
      id: 'fav-check-stale',
      address: 'ул. Старая, 2',
      who: 'Давно не подтверждённый',
      confirmedAt: staleIso,
      verifiedAt: '',
      createdAt: staleIso,
    };
    const addressSoon = {
      ...base,
      id: 'fav-check-soon',
      address: 'ул. Архивная, 3',
      who: 'Скоро в архив',
      confirmedAt: soonIso,
      verifiedAt: '',
      createdAt: soonIso,
    };
    const notes = { 'fav-check-verified': 'Заметка проверенного' };
    await page.addInitScript(
      ({ rows, favorites, noteMap }) => {
        window.localStorage.setItem('sadaka.localAddresses.v1', JSON.stringify(rows));
        window.localStorage.setItem('sadaka.favorites.v1', JSON.stringify(favorites));
        window.localStorage.setItem('sadaka.notes.v1', JSON.stringify(noteMap));
      },
      {
        rows: [addressVerified, addressStale, addressSoon],
        favorites: [addressVerified, addressStale, addressSoon],
        noteMap: notes,
      },
    );

    await page.goto(`/sadaka-app/?static=1&city=${encodeURIComponent('Сунжа')}`);
    await expect(page.locator('#favorites-count')).toHaveText('3');
    await context.setOffline(true);
    await expect(page.locator('#offline-bar')).toBeVisible();
    await page.locator('#favorites-open').click();
    const favorites = page.locator('#favorites-dialog');
    await expect(favorites).toBeVisible();
    const verifiedItem = favorites.locator('.favorite-item', { hasText: 'ул. Проверенная, 1' });
    const staleItem = favorites.locator('.favorite-item', { hasText: 'ул. Старая, 2' });
    const soonItem = favorites.locator('.favorite-item', { hasText: 'ул. Архивная, 3' });

    await expect(verifiedItem).toContainText(verifiedText);
    await expect(verifiedItem).toContainText('Подтверждён сегодня');
    await expect(verifiedItem.locator('.badge-stale')).toHaveCount(0);
    await expect(verifiedItem.getByRole('button', { name: 'Моя заметка' })).toBeVisible();
    await expect(staleItem).toContainText(staleConfirmedText);
    await expect(staleItem.locator('.badge-stale')).toHaveCount(1);
    await expect(staleItem.locator('.badge-stale')).toHaveText('Давно не подтверждался');
    await expect(soonItem).toContainText(soonConfirmedText);
    await expect(soonItem.locator('.badge-stale')).toHaveCount(2);
    await expect(soonItem).toContainText('Давно не подтверждался');
    await expect(soonItem).toContainText('Скоро в архив — подтвердите адрес');
    await expect(soonItem).not.toContainText('Проверен администратором');

    await page.locator('#favorites-search').fill('проверенный');
    await expect(favorites.locator('.favorite-item')).toHaveCount(1);
    await expect(verifiedItem).toContainText(verifiedText);
    await expect(verifiedItem).toContainText('Подтверждён сегодня');
    const noteButton = verifiedItem.getByRole('button', { name: 'Моя заметка' });
    await expect(noteButton).toBeVisible();
    await noteButton.click();
    const noteDialog = page.locator('#note-dialog');
    await expect(noteDialog).toBeVisible();
    await expect(noteDialog.locator('#note-text')).toHaveValue('Заметка проверенного');
    await noteDialog.locator('[data-close-dialog]').first().click();
    await expect(noteDialog).toBeHidden();
    await expect(favorites).toBeVisible();
    await page.locator('#favorites-search').fill('');
    await expect(favorites.locator('.favorite-item')).toHaveCount(3);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await context.setOffline(false);
    await expect(page.locator('#offline-bar')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('Яндекс Метрика подключается только при заданном номере счётчика', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const requests = [];
    let metrikaConfig = 'window.SADAKA_METRIKA_ID = "";\n';

    await page.route(/\/metrika-config\.js(\?.*)?$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: metrikaConfig,
      }),
    );
    await page.route(/^https:\/\/mc\.yandex\.ru\//, async (route) => {
      requests.push(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    });

    await page.goto('/sadaka-app/help.html');
    expect(await page.evaluate(() => typeof window.ym)).toBe('undefined');
    expect(requests).toEqual([]);

    metrikaConfig = 'window.SADAKA_METRIKA_ID = "12345678";\n';
    await page.goto('/sadaka-app/help.html');
    await expect.poll(() => requests.includes('/metrika/tag.js')).toBe(true);
    const init = await page.evaluate(() => {
      if (!window.ym || !window.ym.a || !window.ym.a.length) return null;
      return { id: window.ym.a[0][0], method: window.ym.a[0][1] };
    });
    expect(init).toEqual({ id: 12345678, method: 'init' });
    expect(errors).toEqual([]);
  });
});
