'use strict';

/**
 * Собирает статическую версию сайта для GitHub Pages в папку _site.
 * Серверная версия (Docker/FreeMilk) использует те же файлы из public/,
 * но обращается к API /api/addresses; статическая версия читает JSON-файлы
 * из data/ и сохраняет новые адреса на устройстве посетителя.
 */
const fs = require('node:fs');
const path = require('node:path');

const { SETTLEMENTS } = require('../server/settlements');
const { DEMO_ADDRESSES } = require('../server/demo-data');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'public');
const outDir = path.join(root, '_site');

const PUBLIC_FILES = ['index.html', 'styles.css', 'app.js', 'theme-init.js', 'favicon.svg'];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });

for (const file of PUBLIC_FILES) {
  fs.copyFileSync(path.join(publicDir, file), path.join(outDir, file));
}

fs.writeFileSync(
  path.join(outDir, 'data', 'settlements.json'),
  `${JSON.stringify(SETTLEMENTS, null, 2)}\n`,
  'utf8',
);
fs.writeFileSync(
  path.join(outDir, 'data', 'addresses.json'),
  `${JSON.stringify(DEMO_ADDRESSES, null, 2)}\n`,
  'utf8',
);
fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');

console.log(`[sadaka-pages] Готово: ${outDir}`);
console.log(
  `[sadaka-pages] Населённых пунктов: ${SETTLEMENTS.length}, демо-адресов: ${DEMO_ADDRESSES.length}`,
);
