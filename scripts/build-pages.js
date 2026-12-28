'use strict';

/**
 * Собирает статическую версию сайта для GitHub Pages в папку _site.
 * Серверная версия (Docker/FreeMilk) использует те же файлы из public/,
 * но обращается к API /api/addresses; статическая версия читает JSON-файлы
 * из data/, а новые адреса сохраняет в общей базе Supabase, если при сборке
 * заданы SUPABASE_URL и SUPABASE_ANON_KEY, иначе — на устройстве посетителя.
 */
const fs = require('node:fs');
const path = require('node:path');

const { SETTLEMENTS } = require('../server/settlements');
const { DEMO_ADDRESSES } = require('../server/demo-data');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'public');
const outDir = path.join(root, '_site');

const PUBLIC_FILES = ['index.html', 'styles.css', 'app.js', 'theme-init.js', 'favicon.svg'];

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
const useSupabase = Boolean(supabaseUrl && supabaseAnonKey);

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });

for (const file of PUBLIC_FILES) {
  fs.copyFileSync(path.join(publicDir, file), path.join(outDir, file));
}

if (useSupabase) {
  const config = { type: 'supabase', url: supabaseUrl, anonKey: supabaseAnonKey };
  fs.writeFileSync(
    path.join(outDir, 'backend-config.js'),
    `window.SADAKA_BACKEND = ${JSON.stringify(config)};\n`,
    'utf8',
  );
  const indexPath = path.join(outDir, 'index.html');
  const html = fs.readFileSync(indexPath, 'utf8');
  const anchor = '<script type="module" src="app.js"></script>';
  if (!html.includes(anchor)) {
    throw new Error('В index.html не найден тег подключения app.js');
  }
  fs.writeFileSync(
    indexPath,
    html.replace(anchor, `<script src="backend-config.js"></script>\n  ${anchor}`),
    'utf8',
  );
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
console.log(
  `[sadaka-pages] Общая база: ${useSupabase ? 'Supabase (общие адреса для всех посетителей)' : 'не подключена (адреса сохраняются на устройстве)'}`,
);
