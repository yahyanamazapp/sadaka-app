'use strict';

/**
 * Собирает статическую версию сайта для GitHub Pages в папку _site.
 * Серверная версия (Docker/FreeMilk) использует те же файлы из public/,
 * но обращается к API /api/addresses; статическая версия читает JSON-файлы
 * из data/, а новые адреса сохраняет в общей базе Supabase, если при сборке
 * заданы SUPABASE_URL и SUPABASE_ANON_KEY, иначе — на устройстве посетителя.
 * Демо-адресов на GitHub Pages нет: показываются только реальные адреса.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { SETTLEMENTS } = require('../server/settlements');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'public');
const outDir = path.join(root, '_site');

const PUBLIC_FILES = [
  'index.html',
  'admin.html',
  'card.html',
  'card.js',
  'privacy.html',
  'terms.html',
  'help.html',
  'styles.css',
  'app.js',
  'admin.js',
  'theme-init.js',
  'metrika.js',
  'favicon.svg',
  'mark.svg',
  'app-icon.svg',
  'sw.js',
  'robots.txt',
  'sitemap.xml',
  'sadaka-anonce.svg',
];

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
const useSupabase = Boolean(supabaseUrl && supabaseAnonKey);
const withAppIcons = process.env.SADAKA_APP_ICONS === '1';

function normalizeMetrikaId(value) {
  const id = String(value || '').trim();
  return /^\d{1,12}$/.test(id) ? id : '';
}

const metrikaId = normalizeMetrikaId(process.env.YANDEX_METRIKA_ID);

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });

for (const file of PUBLIC_FILES) {
  fs.copyFileSync(path.join(publicDir, file), path.join(outDir, file));
}

fs.writeFileSync(
  path.join(outDir, 'metrika-config.js'),
  `window.SADAKA_METRIKA_ID = ${JSON.stringify(metrikaId)};\n`,
  'utf8',
);

const publicVendor = path.join(publicDir, 'vendor');
if (fs.existsSync(publicVendor)) {
  fs.mkdirSync(path.join(outDir, 'vendor'), { recursive: true });
  for (const file of fs.readdirSync(publicVendor)) {
    const src = path.join(publicVendor, file);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, path.join(outDir, 'vendor', file));
    }
  }
}

const buildId = crypto
  .createHash('sha256')
  .update(fs.readFileSync(path.join(outDir, 'app.js')))
  .update(fs.readFileSync(path.join(outDir, 'styles.css')))
  .update(fs.readFileSync(path.join(outDir, 'index.html')))
  .update(fs.readFileSync(path.join(outDir, 'metrika-config.js')))
  .digest('hex')
  .slice(0, 10);
const swPath = path.join(outDir, 'sw.js');
fs.writeFileSync(
  swPath,
  fs.readFileSync(swPath, 'utf8').replace('__BUILD__', buildId),
  'utf8',
);

fs.writeFileSync(path.join(outDir, 'data', 'addresses.json'), '[]\n', 'utf8');
fs.writeFileSync(
  path.join(outDir, 'data', 'settlements.json'),
  `${JSON.stringify(SETTLEMENTS, null, 2)}\n`,
  'utf8',
);
fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');

fs.writeFileSync(
  path.join(outDir, 'manifest.webmanifest'),
  `${JSON.stringify(
    {
      name: 'Садака — помощь рядом',
      short_name: 'Садака',
      description: 'Адреса людей, которым нужна помощь, по городам и сёлам Ингушетии.',
      lang: 'ru',
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#f7f6f3',
      theme_color: '#f7f6f3',
      icons: [
        { src: 'app-icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'app-icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    null,
    2,
  )}\n`,
  'utf8',
);

if (useSupabase) {
  const config = { type: 'supabase', url: supabaseUrl, anonKey: supabaseAnonKey };
  fs.writeFileSync(
    path.join(outDir, 'backend-config.js'),
    `window.SADAKA_BACKEND = ${JSON.stringify(config)};\n`,
    'utf8',
  );
}

// Версия файла в адресе сбрасывает кэш браузера после новой публикации.
function versioned(file) {
  const hash = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(outDir, file)))
    .digest('hex')
    .slice(0, 8);
  return `${file}?v=${hash}`;
}

function versionAssets(html) {
  let result = html;
  for (const [from, file] of [
    ['href="favicon.svg"', 'favicon.svg'],
    ['href="styles.css"', 'styles.css'],
    ['src="theme-init.js"', 'theme-init.js'],
    ['src="metrika-config.js"', 'metrika-config.js'],
    ['src="metrika.js"', 'metrika.js'],
    ['src="vendor/qrcode.js"', 'vendor/qrcode.js'],
    ['src="app.js"', 'app.js'],
    ['src="admin.js"', 'admin.js'],
    ['src="vendor/qrcode.js"', 'vendor/qrcode.js'],
    ['src="card.js"', 'card.js'],
  ]) {
    if (!result.includes(from)) continue;
    result = result.replace(from, from.replace(file, versioned(file)));
  }
  return result;
}

function injectBackendConfig(html, moduleFile) {
  if (!useSupabase) return html;
  const anchor = `<script type="module" src="${versioned(moduleFile)}"></script>`;
  if (!html.includes(anchor)) throw new Error(`Не найден тег подключения ${moduleFile}`);
  return html.replace(
    anchor,
    `<script src="${versioned('backend-config.js')}"></script>\n  ${anchor}`,
  );
}

let indexHtml = versionAssets(fs.readFileSync(path.join(outDir, 'index.html'), 'utf8'));
let adminHtml = versionAssets(fs.readFileSync(path.join(outDir, 'admin.html'), 'utf8'));

if (!indexHtml.includes(`src="${versioned('app.js')}"`)) {
  throw new Error('В index.html не найден тег подключения app.js');
}
if (!adminHtml.includes(`src="${versioned('admin.js')}"`)) {
  throw new Error('В admin.html не найден тег подключения admin.js');
}

if (withAppIcons) {
  indexHtml = indexHtml.replace(
    '</head>',
    '  <link rel="apple-touch-icon" href="app-icon-180.png">\n  <link rel="manifest" href="manifest.webmanifest">\n</head>',
  );
}

indexHtml = injectBackendConfig(indexHtml, 'app.js');
adminHtml = injectBackendConfig(adminHtml, 'admin.js');

fs.writeFileSync(path.join(outDir, 'index.html'), indexHtml, 'utf8');
fs.writeFileSync(path.join(outDir, 'admin.html'), adminHtml, 'utf8');
for (const page of ['privacy.html', 'terms.html', 'help.html', 'card.html']) {
  const html = versionAssets(fs.readFileSync(path.join(outDir, page), 'utf8'));
  fs.writeFileSync(path.join(outDir, page), html, 'utf8');
}

console.log(`[sadaka-pages] Готово: ${outDir}`);
console.log(`[sadaka-pages] Населённых пунктов: ${SETTLEMENTS.length}, демо-адреса отключены`);
console.log(
  `[sadaka-pages] Общая база: ${useSupabase ? 'Supabase (общие адреса для всех посетителей)' : 'не подключена (адреса сохраняются на устройстве)'}`,
);
console.log(`[sadaka-pages] Иконки приложения: ${withAppIcons ? 'подключены' : 'не подключены'}`);
console.log(
  `[sadaka-pages] Яндекс Метрика: ${metrikaId ? `счётчик ${metrikaId}` : 'не подключена'}`,
);
