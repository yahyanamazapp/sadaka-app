const CATEGORY_LABELS = Object.freeze({
  food: 'Продукты',
  clothing: 'Одежда',
  medicine: 'Лекарства',
  housing: 'Оплата жилья',
  other: 'Другое',
});

const CATEGORY_ICONS = Object.freeze({
  food: 'i-food',
  clothing: 'i-clothing',
  medicine: 'i-medicine',
  housing: 'i-housing',
  other: 'i-other',
});

const CATEGORY_KEYS = Object.keys(CATEGORY_LABELS);

const STORAGE_KEYS = Object.freeze({
  theme: 'sadaka.theme',
  largeFont: 'sadaka.largeFont',
  city: 'sadaka.city',
  myCity: 'sadaka.myCity.v1',
  hiddenDemos: 'sadaka.hiddenDemos',
  favorites: 'sadaka.favorites.v1',
  notes: 'sadaka.notes.v1',
  sort: 'sadaka.sort.v1',
  deviceId: 'sadaka.deviceId.v1',
  sharedCache: 'sadaka.sharedCache.v1',
  settlementsCache: 'sadaka.settlementsCache.v1',
});

const NOTE_MAX_LENGTH = 300;
const SORT_MODES = Object.freeze(['default', 'new', 'urgent', 'stale']);

const THEME_COLORS = Object.freeze({
  light: '#f7f6f3',
  dark: '#0c0c0b',
});

const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_AFTER_MS = 30 * DAY_MS;
const SOON_ARCHIVE_AFTER_MS = 45 * DAY_MS;
const CONFIRM_DATE_FORMATTER = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const NEEDED_SHORT_FORMATTER = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
});
const NEEDED_FULL_FORMATTER = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

// На GitHub Pages сайт работает без Node-сервера: данные читаются из
// статических JSON-файлов, а новые адреса сохраняются в общей базе Supabase,
// если при сборке передан адрес и публичный ключ проекта. Без них — на устройстве.
const STATIC_MODE =
  window.location.hostname.endsWith('.github.io') ||
  new URLSearchParams(window.location.search).has('static');

const LOCAL_ADDRESSES_KEY = 'sadaka.localAddresses.v1';

const BACKEND = (() => {
  const config = window.SADAKA_BACKEND;
  if (
    config &&
    config.type === 'supabase' &&
    typeof config.url === 'string' &&
    typeof config.anonKey === 'string' &&
    config.url.trim() &&
    config.anonKey.trim()
  ) {
    return {
      type: 'supabase',
      url: config.url.trim().replace(/\/+$/, ''),
      anonKey: config.anonKey.trim(),
    };
  }
  return { type: 'local' };
})();

const FIELD_INPUTS = Object.freeze({
  city: ['add-city-select', 'add-city-new'],
  address: ['add-address'],
  who: ['add-who'],
  category: [],
  neededUntil: ['add-needed-until'],
  description: ['add-description'],
  contact: ['add-contact'],
  consent: [],
});

const FIELD_ORDER = Object.freeze([
  'city',
  'address',
  'who',
  'category',
  'neededUntil',
  'description',
  'contact',
  'consent',
]);

const state = {
  addresses: null,
  settlements: [],
  storage: null,
  staticBackend: STATIC_MODE && BACKEND.type === 'supabase' ? 'supabase' : 'local',
  city: null,
  query: '',
  category: 'all',
  notesOnly: false,
  searchScope: 'city',
  sort: 'default',
  hiddenDemos: new Set(),
  favorites: [],
  favoritesQuery: '',
  notes: {},
  noteTarget: null,
  doneOpen: false,
  reportTarget: null,
  duplicateTarget: null,
  duplicateBypass: false,
  pendingHighlight: null,
  initialCity: null,
  cityQuerySide: '',
  cityQuerySheet: '',
  myCity: null,
  pinnedVisitCity: null,
  pinnedNewCount: 0,
  newId: null,
  imageTarget: null,
  imageFormat: 'post',
  loading: true,
  loadError: false,
  submitting: false,
  offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
  summaryTouched: false,
};

const els = {};

const themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const desktopSummaryMedia = window.matchMedia('(min-width: 900px)');
const finePointerMedia = window.matchMedia('(hover: hover) and (pointer: fine)');
const isIOSDevice =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function byId(id) {
  return document.getElementById(id);
}

function createIcon(href, className = 'icon') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', href);
  svg.appendChild(use);
  return svg;
}

function plural(n, one, few, many) {
  const abs = Math.abs(Number(n)) || 0;
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function countLabel(n) {
  return `${n} ${plural(n, 'адрес', 'адреса', 'адресов')}`;
}

function normalizeAddress(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const category = CATEGORY_LABELS[raw.category] ? raw.category : 'other';
  return {
    id: raw.id,
    city: String(raw.city || '').trim(),
    address: String(raw.address || '').trim(),
    who: String(raw.who || '').trim(),
    category,
    description: String(raw.description || '').trim(),
    contact: String(raw.contact || '').trim(),
    isDemo: Boolean(raw.isDemo),
    helpDone: Boolean(raw.helpDone),
    hidden: Boolean(raw.hidden),
    neededUntil: typeof raw.neededUntil === 'string' ? raw.neededUntil : '',
    confirmedAt: typeof raw.confirmedAt === 'string' ? raw.confirmedAt : '',
    verifiedAt: typeof raw.verifiedAt === 'string' ? raw.verifiedAt : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
  };
}

const SETTLEMENT_TYPES = new Set(['city', 'village', 'stanitsa']);

function normalizeSettlements(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const result = [];
  for (const item of raw) {
    const name = item && typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) continue;
    const key = name.toLocaleLowerCase('ru-RU');
    if (seen.has(key)) continue;
    seen.add(key);
    const type = SETTLEMENT_TYPES.has(item.type) ? item.type : 'village';
    result.push({ name, type });
  }
  return result;
}

function fullAddress(item) {
  return `${item.city}, ${item.address}`;
}

function extractPhone(contact) {
  if (typeof contact !== 'string') return null;
  const matches = contact.match(/\+?\d[\d\s().-]{8,}\d/g) || [];
  for (const candidate of matches) {
    let digits = candidate.replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('8')) {
      digits = `7${digits.slice(1)}`;
    } else if (digits.length === 10) {
      digits = `7${digits}`;
    }
    if (digits.length >= 11 && digits.length <= 15) return `+${digits}`;
  }
  return null;
}

function formatContactForDisplay(contact) {
  const raw = String(contact || '').trim();
  if (!raw || /[()\s-]/.test(raw)) return raw;
  const phone = extractPhone(raw);
  if (!phone) return raw;
  const digits = phone.replace(/\D/g, '');
  if (digits.length !== 11) return raw;
  return `+${digits[0]} ${digits.slice(1, 4)} ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`;
}

function normalizeSearchText(value) {
  return String(value || '')
    .toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е')
    .replace(/[.,;:]/g, ' ')
    .replace(/[-–—]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (word === 'улица' || word === 'ул' ? 'ул' : word))
    .join(' ');
}

/* ---------- Тема ---------- */

function getStoredTheme() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEYS.theme);
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
  } catch {
    return 'system';
  }
}

function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref;
  return themeMedia.matches ? 'dark' : 'light';
}

function applyTheme(pref, { persist = false } = {}) {
  const mode = pref === 'light' || pref === 'dark' || pref === 'system' ? pref : 'system';
  const resolved = resolveTheme(mode);
  document.documentElement.dataset.themePref = mode;
  document.documentElement.dataset.theme = resolved;
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEYS.theme, mode);
    } catch {
      // localStorage может быть недоступен — тема просто не сохранится
    }
  }

  const iconName = mode === 'light' ? 'i-sun' : mode === 'dark' ? 'i-moon' : 'i-monitor';
  els.themeOpenIcon.setAttribute('href', `#${iconName}`);
  const text = mode === 'light' ? 'Тема: светлая' : mode === 'dark' ? 'Тема: тёмная' : 'Тема: как в системе';
  els.themeOpen.setAttribute('aria-label', `${text}. Изменить`);
  els.themeOpen.title = text;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[resolved]);

  document.querySelectorAll('input[name="theme-choice"]').forEach((radio) => {
    radio.checked = radio.value === mode;
  });
}

function getStoredLargeFont() {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.largeFont) === '1';
  } catch {
    return false;
  }
}

function applyLargeFont(enabled, { persist = false } = {}) {
  if (enabled) {
    document.documentElement.dataset.font = 'large';
  } else {
    delete document.documentElement.dataset.font;
  }
  if (persist) {
    try {
      if (enabled) window.localStorage.setItem(STORAGE_KEYS.largeFont, '1');
      else window.localStorage.removeItem(STORAGE_KEYS.largeFont);
    } catch {
      // localStorage может быть недоступен — настройка просто не сохранится
    }
  }
  if (els.largeFontToggle) els.largeFontToggle.checked = Boolean(enabled);
}

function initTheme() {
  applyTheme(getStoredTheme());
  applyLargeFont(getStoredLargeFont());
  themeMedia.addEventListener('change', () => {
    if (getStoredTheme() === 'system') applyTheme('system');
  });
  document.querySelectorAll('input[name="theme-choice"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      applyTheme(radio.value, { persist: true });
      if (els.themeDialog.open) els.themeDialog.close();
    });
  });
  els.largeFontToggle?.addEventListener('change', () => {
    applyLargeFont(els.largeFontToggle.checked, { persist: true });
  });
}

/* ---------- Локальные настройки ---------- */

function readHiddenDemos() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.hiddenDemos) || '[]');
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((value) => typeof value === 'string'));
  } catch {
    return new Set();
  }
}

function saveHiddenDemos() {
  try {
    window.localStorage.setItem(STORAGE_KEYS.hiddenDemos, JSON.stringify([...state.hiddenDemos]));
  } catch {
    // ignore
  }
}

function readSavedCity() {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.city) || '';
  } catch {
    return '';
  }
}

function saveCity(name) {
  try {
    if (name) window.localStorage.setItem(STORAGE_KEYS.city, name);
    else window.localStorage.removeItem(STORAGE_KEYS.city);
  } catch {
    // ignore
  }
}

function readSortMode() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEYS.sort);
    return SORT_MODES.includes(stored) ? stored : 'default';
  } catch {
    return 'default';
  }
}

function saveSortMode() {
  try {
    if (state.sort === 'default') window.localStorage.removeItem(STORAGE_KEYS.sort);
    else window.localStorage.setItem(STORAGE_KEYS.sort, state.sort);
  } catch {
    // localStorage может быть недоступен — выбор сортировки просто не сохранится
  }
}

function readMyCity() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.myCity);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
    if (!name) return null;
    const lastSeen = Number(parsed.lastSeen);
    return { name, lastSeen: Number.isFinite(lastSeen) && lastSeen > 0 ? lastSeen : 0 };
  } catch {
    return null;
  }
}

function saveMyCity() {
  try {
    if (state.myCity && state.myCity.name) {
      window.localStorage.setItem(STORAGE_KEYS.myCity, JSON.stringify(state.myCity));
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.myCity);
    }
  } catch {
    // ignore
  }
}

function isMyCity(name) {
  if (!name || !state.myCity || !state.myCity.name) return false;
  return (
    state.myCity.name.toLocaleLowerCase('ru-RU') ===
    String(name).trim().toLocaleLowerCase('ru-RU')
  );
}

function countNewAddressesInGroup(group, since) {
  if (!group || !since) return 0;
  let count = 0;
  for (const item of group.items) {
    const created = new Date(item.createdAt).getTime();
    if (Number.isFinite(created) && created > since) count += 1;
  }
  return count;
}

function updatePinnedVisit(group) {
  if (!group || !isMyCity(group.name)) {
    state.pinnedVisitCity = null;
    state.pinnedNewCount = 0;
    return;
  }
  if (state.pinnedVisitCity === group.name) return;
  const since = state.myCity && state.myCity.lastSeen ? state.myCity.lastSeen : 0;
  state.pinnedNewCount = countNewAddressesInGroup(group, since);
  state.pinnedVisitCity = group.name;
  if (state.myCity) {
    state.myCity.lastSeen = Date.now();
    saveMyCity();
  }
}

function toggleMyCity(name) {
  const target = name ? canonicalCityName(name) : '';
  if (!target) return;
  if (isMyCity(target)) {
    state.myCity = null;
    state.pinnedVisitCity = null;
    state.pinnedNewCount = 0;
    saveMyCity();
    render();
    showToast('Город убран из моего');
    return;
  }
  state.myCity = { name: target, lastSeen: Date.now() };
  state.pinnedVisitCity = null;
  state.pinnedNewCount = 0;
  saveMyCity();
  render();
  showToast('Город закреплён как мой');
}

function renderMyCityHeader(group) {
  const city = group ? group.name : '';
  const pinned = Boolean(city && isMyCity(city));
  document.querySelectorAll('[data-my-city-toggle]').forEach((button) => {
    button.hidden = !city;
    button.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    if (!city) {
      button.removeAttribute('aria-label');
      button.removeAttribute('title');
      return;
    }
    button.setAttribute(
      'aria-label',
      pinned ? `Убрать «${city}» из моего города` : `Сделать «${city}» моим городом`,
    );
    button.title = pinned ? 'Убрать из моего города' : 'Сделать моим городом';
  });
  document.querySelectorAll('[data-city-share]').forEach((button) => {
    button.hidden = !city || state.searchScope === 'all';
  });
  if (!els.myCityNews) return;
  if (city && pinned && state.pinnedNewCount > 0) {
    els.myCityNews.hidden = false;
    els.myCityNews.textContent = `Новых адресов с прошлого визита: ${state.pinnedNewCount}`;
  } else {
    els.myCityNews.hidden = true;
    els.myCityNews.textContent = '';
  }
}

function readLocalAddresses() {
  try {
    const raw = window.localStorage.getItem(LOCAL_ADDRESSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeAddress)
      .filter((item) => item && !item.isDemo);
  } catch {
    return [];
  }
}

function saveLocalAddresses(list) {
  window.localStorage.setItem(LOCAL_ADDRESSES_KEY, JSON.stringify(list));
}

function readSharedCache() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.sharedCache);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeAddress).filter(Boolean);
  } catch {
    return [];
  }
}

function hasSharedCache() {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.sharedCache) !== null;
  } catch {
    return false;
  }
}

function saveSharedCache(list) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.sharedCache, JSON.stringify(list));
  } catch {
    // localStorage может быть недоступен — кэш для офлайна просто не сохранится
  }
}

function readSettlementsCache() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.settlementsCache);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return normalizeSettlements(parsed);
  } catch {
    return [];
  }
}

function saveSettlementsCache(list) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.settlementsCache, JSON.stringify(list));
  } catch {
    // localStorage может быть недоступен
  }
}

function createLocalId() {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `local-${window.crypto.randomUUID()}`;
    }
  } catch {
    // переходим к запасному варианту
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function canonicalCityName(name) {
  const key = name.trim().toLocaleLowerCase('ru-RU');
  const settlement = (state.settlements || []).find(
    (item) => item.name.toLocaleLowerCase('ru-RU') === key,
  );
  if (settlement) return settlement.name;
  const existing = (state.addresses || []).find(
    (item) => item.city.toLocaleLowerCase('ru-RU') === key,
  );
  if (existing) return existing.city;
  return name.charAt(0).toLocaleUpperCase('ru-RU') + name.slice(1);
}

/* ---------- Избранное, устройство, общая база ---------- */

function readFavorites() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.favorites);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeAddress).filter(Boolean);
  } catch {
    return [];
  }
}

function saveFavorites() {
  try {
    window.localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(state.favorites));
    return true;
  } catch {
    // localStorage может быть недоступен — избранное просто не сохранится
    return false;
  }
}

function isFavorite(id) {
  return state.favorites.some((item) => item.id === id);
}

/* ---------- Заметки к адресам ---------- */

function readNotes() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.notes);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const notes = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value !== 'string') continue;
      const text = value.trim().slice(0, NOTE_MAX_LENGTH);
      if (text) notes[id] = text;
    }
    return notes;
  } catch {
    return {};
  }
}

function saveNotes() {
  try {
    if (Object.keys(state.notes).length === 0) {
      window.localStorage.removeItem(STORAGE_KEYS.notes);
    } else {
      window.localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(state.notes));
    }
    return true;
  } catch {
    return false;
  }
}

function getAddressNote(id) {
  return typeof state.notes[id] === 'string' ? state.notes[id] : '';
}

function setAddressNote(id, text) {
  const previous = state.notes[id];
  const value = String(text || '').trim().slice(0, NOTE_MAX_LENGTH);
  if (value) state.notes[id] = value;
  else delete state.notes[id];
  if (saveNotes()) return true;
  if (previous) state.notes[id] = previous;
  else delete state.notes[id];
  return false;
}

function removeAddressNote(id) {
  const previous = state.notes[id];
  delete state.notes[id];
  if (saveNotes()) return true;
  if (previous) state.notes[id] = previous;
  return false;
}

let memoryDeviceId = '';

function getDeviceId() {
  try {
    let id = window.localStorage.getItem(STORAGE_KEYS.deviceId);
    if (!id) {
      id =
        window.crypto && typeof window.crypto.randomUUID === 'function'
          ? window.crypto.randomUUID()
          : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      window.localStorage.setItem(STORAGE_KEYS.deviceId, id);
    }
    return id;
  } catch {
    if (!memoryDeviceId) {
      memoryDeviceId = `dev-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    }
    return memoryDeviceId;
  }
}

function isSharedBackend() {
  return STATIC_MODE && BACKEND.type === 'supabase' && state.staticBackend === 'supabase';
}

async function callSupabaseRpc(name, body) {
  const response = await fetch(`${BACKEND.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: BACKEND.anonKey,
      Authorization: `Bearer ${BACKEND.anonKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`RPC ${name}: HTTP ${response.status}`);
  return response.json();
}

function recordSiteVisit() {
  if (!isSharedBackend() || !navigator.onLine) return;
  callSupabaseRpc('record_visit', {}).catch((error) => {
    console.warn('Не удалось учесть посещение сайта:', error);
  });
}

function isStaleAddress(item) {
  const reference = item.confirmedAt || item.createdAt;
  if (!reference) return false;
  const time = new Date(reference).getTime();
  if (Number.isNaN(time)) return false;
  return Date.now() - time > STALE_AFTER_MS;
}

function todayDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function parseDateOnly(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

function formatNeededUntil(value) {
  const date = parseDateOnly(value);
  if (!date) return '';
  return date.getFullYear() === new Date().getFullYear()
    ? NEEDED_SHORT_FORMATTER.format(date)
    : NEEDED_FULL_FORMATTER.format(date);
}

function isNeededUntilExpired(item) {
  const date = parseDateOnly(item.neededUntil);
  if (!date) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date.getTime() < today.getTime();
}

const URGENT_WINDOW_DAYS = 7;

function isNeededUntilUrgent(item) {
  if (item.helpDone) return false;
  const date = parseDateOnly(item.neededUntil);
  if (!date) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const limit = new Date(today.getTime());
  limit.setDate(limit.getDate() + URGENT_WINDOW_DAYS);
  return date.getTime() <= limit.getTime();
}

function compareNewestAddresses(a, b) {
  return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
}

function compareUrgentAddresses(a, b) {
  const dateA = parseDateOnly(a.neededUntil);
  const dateB = parseDateOnly(b.neededUntil);
  if (!dateA && !dateB) return compareNewestAddresses(a, b);
  if (!dateA) return 1;
  if (!dateB) return -1;
  const expiredA = isNeededUntilExpired(a);
  const expiredB = isNeededUntilExpired(b);
  if (expiredA !== expiredB) return expiredA ? -1 : 1;
  return dateA.getTime() - dateB.getTime() || compareNewestAddresses(a, b);
}

function compareStaleAddresses(a, b) {
  const referenceA = a.confirmedAt || a.createdAt || '';
  const referenceB = b.confirmedAt || b.createdAt || '';
  const timeA = referenceA ? new Date(referenceA).getTime() : NaN;
  const timeB = referenceB ? new Date(referenceB).getTime() : NaN;
  const validA = Number.isFinite(timeA);
  const validB = Number.isFinite(timeB);
  if (validA && validB) return timeA - timeB;
  if (validA !== validB) return validA ? -1 : 1;
  return 0;
}

function compareGlobalDefault(a, b) {
  return (
    a.city.localeCompare(b.city, 'ru') ||
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
}

function sortForActiveFilter(items) {
  if (state.category !== 'urgent') return items;
  return items.slice().sort(compareUrgentAddresses);
}

function activeSortMode() {
  if (state.sort === 'stale' && !isSharedBackend()) return 'default';
  return SORT_MODES.includes(state.sort) ? state.sort : 'default';
}

function sortAddressesForDisplay(items, { global = false } = {}) {
  const mode = activeSortMode();
  if (mode === 'default') {
    if (state.category === 'urgent') return sortForActiveFilter(items);
    return global ? items.slice().sort(compareGlobalDefault) : items;
  }
  if (mode === 'new') return items.slice().sort(compareNewestAddresses);
  if (mode === 'urgent') return items.slice().sort(compareUrgentAddresses);
  if (mode === 'stale') return items.slice().sort(compareStaleAddresses);
  return items;
}

function formatVerifiedText(item) {
  if (!item.verifiedAt) return '';
  const date = new Date(item.verifiedAt);
  if (Number.isNaN(date.getTime())) return '';
  return `Проверен администратором · ${CONFIRM_DATE_FORMATTER.format(date)}`;
}

function isSoonArchive(item) {
  if (item.helpDone) return false;
  const reference = item.confirmedAt || item.createdAt;
  if (!reference) return false;
  const time = new Date(reference).getTime();
  if (Number.isNaN(time)) return false;
  return Date.now() - time >= SOON_ARCHIVE_AFTER_MS;
}

function formatConfirmedText(item) {
  if (!item.confirmedAt) return '';
  const date = new Date(item.confirmedAt);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  return sameDay ? 'Подтверждён сегодня' : `Подтверждён ${CONFIRM_DATE_FORMATTER.format(date)}`;
}

/* ---------- Адрес в адресной строке ---------- */

function currentUrl() {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function updateUrl({ city = '', address = '', push = false }) {
  const params = new URLSearchParams(window.location.search);
  if (city) params.set('city', city);
  else params.delete('city');
  if (address) params.set('address', address);
  else params.delete('address');
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  if (url === currentUrl()) return;
  try {
    if (push) window.history.pushState({ sadaka: true }, '', url);
    else window.history.replaceState({ sadaka: true }, '', url);
  } catch {
    // history может быть недоступен — адрес просто не обновится
  }
}

function applyUrlOnLoad() {
  if (!state.addresses) return;
  const params = new URLSearchParams(window.location.search);
  const cityParam = (params.get('city') || '').trim();
  const addressParam = (params.get('address') || '').trim();
  if (!cityParam && !addressParam) return;

  let targetCity = '';
  let targetAddress = null;
  if (addressParam) {
    targetAddress =
      state.addresses.find((item) => item.id === addressParam && !item.hidden) || null;
    if (targetAddress) targetCity = targetAddress.city;
    else showToast('Адрес не найден — возможно, он уже удалён');
  }
  if (!targetCity && cityParam) targetCity = canonicalCityName(cityParam);
  if (!targetCity) return;

  state.city = targetCity;
  if (targetAddress) {
    state.query = '';
    state.category = 'all';
    state.notesOnly = false;
    state.searchScope = 'city';
    state.newId = targetAddress.id;
    els.addressSearch.value = '';
    syncCategoryChips();
    syncSearchScope();
    state.pendingHighlight = targetAddress.id;
  }
}

function rememberInitialCity() {
  if (state.initialCity || !state.city) return;
  if (new URLSearchParams(window.location.search).has('city')) return;
  state.initialCity = state.city;
}

function schedulePendingHighlight() {
  if (!state.pendingHighlight) return;
  const id = state.pendingHighlight;
  state.pendingHighlight = null;
  window.setTimeout(() => highlightAndScroll(id), 160);
}

function handlePopState() {
  const params = new URLSearchParams(window.location.search);
  const cityParam = (params.get('city') || '').trim();
  const addressParam = (params.get('address') || '').trim();

  let targetCity = '';
  let targetAddress = null;
  if (addressParam) {
    targetAddress =
      (state.addresses || []).find((item) => item.id === addressParam && !item.hidden) || null;
    if (targetAddress) targetCity = targetAddress.city;
  }
  if (!targetCity && cityParam) targetCity = canonicalCityName(cityParam);
  if (!targetCity) {
    const pinnedFallback = state.myCity && state.myCity.name ? state.myCity.name : '';
    targetCity = state.initialCity || pinnedFallback || readSavedCity() || state.city || '';
  }

  if (targetCity) state.city = targetCity;
  state.query = '';
  state.category = 'all';
  state.notesOnly = false;
  state.searchScope = 'city';
  state.newId = targetAddress ? targetAddress.id : null;
  state.doneOpen = false;
  els.addressSearch.value = '';
  if (state.city) saveCity(state.city);
  syncCategoryChips();
  syncSearchScope();
  render();
  if (targetAddress) highlightAndScroll(targetAddress.id);
  if (addressParam && !targetAddress) {
    showToast('Адрес не найден — возможно, он уже удалён');
  }
}

/* ---------- Поиск по всей Ингушетии ---------- */

function syncSearchScope() {
  els.searchScope.querySelectorAll('input[name="searchScope"]').forEach((input) => {
    input.checked = input.value === state.searchScope;
  });
}

function syncSortControl() {
  const shared = isSharedBackend();
  let staleOption = els.sortSelect.querySelector('option[value="stale"]');
  if (shared && !staleOption) {
    staleOption = document.createElement('option');
    staleOption.value = 'stale';
    staleOption.textContent = 'Сначала давно не подтверждённые';
    els.sortSelect.appendChild(staleOption);
  } else if (!shared && staleOption) {
    staleOption.remove();
  }
  const normalized = SORT_MODES.includes(state.sort) ? state.sort : 'default';
  const value = normalized === 'stale' && !shared ? 'default' : normalized;
  if (els.sortSelect.value !== value) els.sortSelect.value = value;
}

function matchesActiveFilter(item, q) {
  if (state.notesOnly && !getAddressNote(item.id)) return false;
  if (state.category === 'needed') return !item.helpDone && matchesAddressSearch(item, q);
  if (state.category === 'urgent') return isNeededUntilUrgent(item) && matchesAddressSearch(item, q);
  if (state.category !== 'all' && item.category !== state.category) return false;
  return matchesAddressSearch(item, q);
}

function addressMatches(item, q) {
  return matchesActiveFilter(item, q);
}

function visibleAllAddresses() {
  return (state.addresses || []).filter(
    (item) => !item.hidden && !(item.isDemo && state.hiddenDemos.has(item.id)),
  );
}

function renderGlobalResults() {
  const q = state.query.trim().toLocaleLowerCase('ru-RU');
  const neededOnly = state.category === 'needed';
  const urgentOnly = state.category === 'urgent';
  const available = visibleAllAddresses();
  const matched = sortAddressesForDisplay(
    available.filter((item) => addressMatches(item, q)),
    { global: true },
  );
  const active = matched.filter((item) => !item.helpDone);
  const done = neededOnly || urgentOnly ? [] : matched.filter((item) => item.helpDone);

  els.demosHideAll.hidden = true;
  els.demosShowHidden.hidden = true;
  els.resultsInfo.hidden = false;
  els.resultsInfo.textContent = `Найдено: ${matched.length}`;
  els.shareList.hidden = matched.length === 0;
  els.cards.setAttribute('aria-busy', 'false');
  els.cards.replaceChildren();

  if (matched.length === 0) {
    els.cards.hidden = true;
    els.emptyState.hidden = false;
    if (available.length === 0 && !q && state.category === 'all' && !state.notesOnly) {
      els.emptyIconUse.setAttribute('href', '#i-pin');
      els.emptyTitle.textContent = 'Пока нет адресов';
      els.emptyText.textContent = 'Пока никто не добавил адрес. Вы можете сделать это первым.';
      els.emptyAction.hidden = false;
      els.emptyAction.textContent = 'Добавить адрес';
      els.emptyAction.onclick = () => openAddDialog();
    } else if (state.notesOnly) {
      els.emptyIconUse.setAttribute('href', '#i-note');
      els.emptyTitle.textContent = 'Адресов с заметками нет';
      els.emptyText.textContent =
        'Нажмите «Заметка» на карточке — адрес с вашей заметкой появится здесь.';
      els.emptyAction.hidden = false;
      els.emptyAction.textContent = 'Показать все адреса';
      els.emptyAction.onclick = () => resetFilters();
    } else if (urgentOnly) {
      els.emptyIconUse.setAttribute('href', '#i-calendar');
      els.emptyTitle.textContent = 'Срочных адресов нет';
      els.emptyText.textContent =
        'Сейчас нет адресов, которым помощь нужна в ближайшие 7 дней или срок уже истёк.';
      els.emptyAction.hidden = false;
      els.emptyAction.textContent = 'Показать все адреса';
      els.emptyAction.onclick = () => resetFilters();
    } else {
      els.emptyIconUse.setAttribute('href', '#i-search');
      els.emptyTitle.textContent = 'Ничего не найдено';
      els.emptyText.textContent = 'Попробуйте изменить запрос или выбрать другой тип помощи.';
      els.emptyAction.hidden = false;
      els.emptyAction.textContent = 'Сбросить поиск и фильтр';
      els.emptyAction.onclick = () => resetFilters();
    }
    return { total: matched.length };
  }

  els.emptyState.hidden = true;
  els.cards.hidden = false;
  const fragment = document.createDocumentFragment();
  for (const item of active) fragment.appendChild(buildCard(item));
  if (done.length > 0) fragment.appendChild(buildDoneBlock(done));
  els.cards.appendChild(fragment);
  return { total: matched.length };
}

function openAddressCard(item, { push = true } = {}) {
  state.query = '';
  state.category = 'all';
  state.notesOnly = false;
  state.searchScope = 'city';
  state.doneOpen = false;
  state.newId = item.id;
  els.addressSearch.value = '';
  syncCategoryChips();
  syncSearchScope();
  const city = canonicalCityName(item.city);
  state.city = city;
  saveCity(city);
  updateUrl({ city, address: item.id, push });
  render();
  const card = [...els.cards.querySelectorAll('.card')].find(
    (node) => node.dataset.id === item.id,
  );
  if (card) highlightAndScroll(item.id);
  else scrollToAddresses();
}

/* ---------- Дубли адресов ---------- */

function normalizeAddressForCompare(value) {
  return String(value || '')
    .toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е')
    .replace(/[.,;:]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (word === 'улица' || word === 'ул' ? 'ул' : word))
    .join(' ');
}

function findDuplicateAddress(data) {
  const cityKey = canonicalCityName(data.city).toLocaleLowerCase('ru-RU');
  const addressKey = normalizeAddressForCompare(data.address);
  if (!cityKey || !addressKey) return null;
  return (
    (state.addresses || []).find((item) => {
      if (item.hidden) return false;
      if (item.city.toLocaleLowerCase('ru-RU') !== cityKey) return false;
      return normalizeAddressForCompare(item.address) === addressKey;
    }) || null
  );
}

function hideDuplicateNotice() {
  els.duplicateNotice.hidden = true;
  els.duplicateText.textContent = '';
  state.duplicateTarget = null;
  state.duplicateBypass = false;
}

function showDuplicateNotice(found) {
  const label = CATEGORY_LABELS[found.category] || CATEGORY_LABELS.other;
  els.duplicateText.textContent = `${found.city}, ${found.address} — ${found.who} (${label}). Откройте его или всё равно опубликуйте новый адрес.`;
  els.duplicateNotice.hidden = false;
  state.duplicateTarget = found;
  els.duplicateNotice.scrollIntoView({
    behavior: prefersReducedMotion.matches ? 'auto' : 'smooth',
    block: 'nearest',
  });
  els.duplicateOpen.focus({ preventScroll: true });
}

/* ---------- Данные и города ---------- */

function groupCities(addresses, settlements = state.settlements) {
  const map = new Map();

  for (const settlement of settlements || []) {
    const key = settlement.name.toLocaleLowerCase('ru-RU');
    if (map.has(key)) continue;
    map.set(key, {
      key,
      name: settlement.name,
      type: settlement.type,
      items: [],
    });
  }

  for (const item of addresses || []) {
    if (item.hidden) continue;
    const key = item.city.toLocaleLowerCase('ru-RU');
    if (!map.has(key)) {
      map.set(key, { key, name: item.city, type: 'other', items: [] });
    }
    map.get(key).items.push(item);
  }

  return [...map.values()].sort((a, b) => {
    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    return a.name.localeCompare(b.name, 'ru');
  });
}

function pickCity(groups) {
  if (!groups.length) {
    state.city = null;
    return;
  }
  if (state.city && groups.some((group) => group.name === state.city)) return;
  const pinnedKey = state.myCity && state.myCity.name
    ? state.myCity.name.toLocaleLowerCase('ru-RU')
    : '';
  if (pinnedKey) {
    const pinnedGroup = groups.find(
      (group) => group.name.toLocaleLowerCase('ru-RU') === pinnedKey,
    );
    if (pinnedGroup) {
      state.city = pinnedGroup.name;
      return;
    }
  }
  const saved = readSavedCity().trim().toLocaleLowerCase('ru-RU');
  const savedGroup = saved
    ? groups.find((group) => group.name.toLocaleLowerCase('ru-RU') === saved)
    : null;
  if (savedGroup) {
    state.city = savedGroup.name;
    return;
  }
  const populated = groups.find((group) => group.items.length > 0);
  if (populated) {
    state.city = populated.name;
    return;
  }
  const firstCity = groups.find((group) => group.type === 'city') || groups[0];
  state.city = firstCity.name;
}

async function fetchSupabaseAddresses() {
  const response = await fetch(
    `${BACKEND.url}/rest/v1/addresses?select=*&order=created_at.desc`,
    {
      headers: {
        apikey: BACKEND.anonKey,
        Authorization: `Bearer ${BACKEND.anonKey}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    },
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Неожиданный ответ общей базы');
  return rows.map(mapSupabaseAddress).filter(Boolean);
}

function mapSupabaseAddress(row) {
  if (!row || typeof row !== 'object') return null;
  return normalizeAddress({
    id: row.id,
    city: row.city,
    address: row.address,
    who: row.who,
    category: row.category,
    description: row.description,
    contact: row.contact,
    isDemo: Boolean(row.is_demo),
    helpDone: Boolean(row.help_done),
    hidden: Boolean(row.hidden),
    neededUntil: typeof row.needed_until === 'string' ? row.needed_until : '',
    confirmedAt: typeof row.confirmed_at === 'string' ? row.confirmed_at : '',
    verifiedAt: typeof row.verified_at === 'string' ? row.verified_at : '',
    createdAt: row.created_at,
  });
}

async function loadStaticData() {
  const wantSupabase = state.staticBackend === 'supabase';
  try {
    let demoRaw = null;
    let settlementsRaw = null;
    try {
      const [addressesResponse, settlementsResponse] = await Promise.all([
        fetch('data/addresses.json', { cache: 'no-store' }),
        fetch('data/settlements.json', { cache: 'no-store' }),
      ]);
      if (!addressesResponse.ok || !settlementsResponse.ok) {
        throw new Error(`HTTP ${addressesResponse.status}/${settlementsResponse.status}`);
      }
      [demoRaw, settlementsRaw] = await Promise.all([
        addressesResponse.json(),
        settlementsResponse.json(),
      ]);
      if (!Array.isArray(demoRaw) || !Array.isArray(settlementsRaw)) {
        throw new Error('Неожиданный формат данных');
      }
      saveSettlementsCache(settlementsRaw);
    } catch (error) {
      const cachedSettlements = readSettlementsCache();
      if (navigator.onLine || cachedSettlements.length === 0) throw error;
      demoRaw = [];
      settlementsRaw = cachedSettlements;
    }
    const demos = demoRaw.map(normalizeAddress).filter(Boolean);

    let shared = [];
    let backend = 'local';
    if (wantSupabase) {
      try {
        shared = await fetchSupabaseAddresses();
        backend = 'supabase';
        saveSharedCache(shared);
      } catch (error) {
        const cached = readSharedCache();
        if (!navigator.onLine && hasSharedCache()) {
          state.staticBackend = 'supabase';
          state.addresses = [...cached, ...demos];
          state.storage = { mode: 'offline', persistent: false };
          state.settlements = normalizeSettlements(settlementsRaw);
          state.loadError = false;
          return;
        }
        console.error(
          'Не удалось подключиться к общей базе, сохраняем новые адреса на устройстве:',
          error,
        );
      }
    }
    state.staticBackend = backend;

    if (backend === 'supabase') {
      const sharedIds = new Set(shared.map((item) => item.id));
      const sharedAndDemos = [...shared, ...demos.filter((item) => !sharedIds.has(item.id))];
      state.addresses = sharedAndDemos;
      state.storage = { mode: 'supabase', persistent: true };
    } else {
      const sharedIds = new Set(demos.map((item) => item.id));
      const local = readLocalAddresses().filter((item) => !sharedIds.has(item.id));
      state.addresses = [...local, ...demos];
      state.storage = { mode: 'static', persistent: false };
    }
    state.settlements = normalizeSettlements(settlementsRaw);
    state.loadError = false;
  } catch (error) {
    console.error('Не удалось загрузить данные GitHub Pages:', error);
    state.addresses = null;
    state.settlements = [];
    state.storage = null;
    state.loadError = true;
  }
}

async function loadAddresses({ preserveView = false, keepOnError = false } = {}) {
  const previous = keepOnError
    ? {
        addresses: state.addresses,
        settlements: state.settlements,
        storage: state.storage,
        staticBackend: state.staticBackend,
      }
    : null;
  const showLoading = !preserveView || !state.addresses;
  state.loading = showLoading;
  state.loadError = false;
  if (showLoading) state.addresses = null;
  if (showLoading) render();

  if (STATIC_MODE) {
    await loadStaticData();
  } else {
    try {
      const response = await fetch('/api/addresses', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data || !Array.isArray(data.addresses)) throw new Error('Неожиданный ответ сервера');
      state.addresses = data.addresses.map(normalizeAddress).filter(Boolean);
      state.settlements = normalizeSettlements(data.settlements);
      state.storage =
        data.storage && typeof data.storage === 'object'
          ? { mode: data.storage.mode, persistent: Boolean(data.storage.persistent) }
          : { mode: 'unknown', persistent: false };
      state.loadError = false;
    } catch (error) {
      console.error('Не удалось загрузить адреса:', error);
      state.addresses = null;
      state.settlements = [];
      state.storage = null;
      state.loadError = true;
    }
  }

  state.loading = false;
  if (state.loadError && previous && previous.addresses) {
    state.addresses = previous.addresses;
    state.settlements = previous.settlements;
    state.storage = previous.storage;
    state.staticBackend = previous.staticBackend;
    state.loadError = false;
    render();
    return false;
  }
  if (!preserveView) applyUrlOnLoad();
  applyPendingStartupView();
  render();
  rememberInitialCity();
  schedulePendingHighlight();
  return !state.loadError;
}

/* ---------- Обновление данных ---------- */

const PENDING_VIEW_KEY = 'sadaka.pendingView.v1';
const AUTO_REFRESH_COOLDOWN_MS = 15000;

let refreshInProgress = false;
let lastAutoRefreshAt = 0;
let pendingStartupView = null;

function saveViewForReload() {
  try {
    window.sessionStorage.setItem(
      PENDING_VIEW_KEY,
      JSON.stringify({
        city: state.city || '',
        query: state.query || '',
        category: state.category || 'all',
        notesOnly: Boolean(state.notesOnly),
        searchScope: state.searchScope === 'all' ? 'all' : 'city',
      }),
    );
  } catch {
    // sessionStorage может быть недоступен — просто перезагрузим страницу
  }
}

function readPendingView() {
  try {
    const raw = window.sessionStorage.getItem(PENDING_VIEW_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(PENDING_VIEW_KEY);
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function applyPendingStartupView() {
  if (!pendingStartupView) return;
  const view = pendingStartupView;
  pendingStartupView = null;
  if (!state.addresses) return;
  if (typeof view.city === 'string' && view.city) state.city = view.city;
  if (typeof view.query === 'string') {
    state.query = view.query;
    els.addressSearch.value = state.query;
  }
  if (
    view.category === 'all' ||
    view.category === 'needed' ||
    view.category === 'urgent' ||
    CATEGORY_LABELS[view.category]
  ) {
    state.category = view.category;
  }
  state.notesOnly = Boolean(view.notesOnly);
  state.searchScope = view.searchScope === 'all' ? 'all' : 'city';
  syncCategoryChips();
  syncSearchScope();
  renderAddressSearchControls();
}

async function checkServiceWorkerUpdate() {
  if (!STATIC_MODE || !('serviceWorker' in navigator)) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration || !registration.active) return false;
    await registration.update();
    return Boolean(registration.installing || registration.waiting);
  } catch {
    return false;
  }
}

async function refreshSite({ manual = false, force = false } = {}) {
  if (refreshInProgress || state.loading) return false;
  if (!navigator.onLine || state.offline) {
    if (manual) showToast('Нет соединения — показаны сохранённые данные');
    return false;
  }
  if (!manual) {
    if (document.visibilityState === 'hidden') return false;
    if (document.querySelector('dialog[open]')) return false;
    const now = Date.now();
    if (!force && now - lastAutoRefreshAt < AUTO_REFRESH_COOLDOWN_MS) return false;
    lastAutoRefreshAt = now;
  }
  refreshInProgress = true;
  if (manual) {
    els.refreshOpen.disabled = true;
    els.refreshOpen.classList.add('is-spinning');
  }
  try {
    const ok = await loadAddresses({ preserveView: true, keepOnError: true });
    if (!ok) {
      showToast('Не удалось обновить данные. Попробуйте ещё раз.');
      return false;
    }
    if (await checkServiceWorkerUpdate()) {
      saveViewForReload();
      window.location.reload();
      return true;
    }
    if (manual) showToast('Данные обновлены');
    return true;
  } finally {
    refreshInProgress = false;
    if (manual) {
      els.refreshOpen.disabled = false;
      els.refreshOpen.classList.remove('is-spinning');
    }
  }
}

function handleRefresh() {
  return refreshSite({ manual: true });
}

function handleAutoRefresh({ force = false } = {}) {
  return refreshSite({ force });
}

/* ---------- Отрисовка ---------- */

function setCityHeader({ title, meta, mobileTitle, mobileMeta, ariaLabel }) {
  els.cityHeading.textContent = title;
  els.cityMeta.textContent = meta || '';
  els.mobileCityName.textContent = mobileTitle;
  els.mobileCityMeta.textContent = mobileMeta || '';
  els.citySelectMobile.setAttribute('aria-label', ariaLabel);
}

function render() {
  const groups = state.addresses ? groupCities(state.addresses) : [];
  if (state.addresses) pickCity(groups);

  els.statTotal.textContent = state.addresses
    ? String(state.addresses.filter((item) => !item.hidden).length)
    : '—';
  els.statCities.textContent = state.addresses ? String(groups.length) : '—';
  els.citiesTotal.textContent = state.addresses ? String(groups.length) : '';
  els.citiesTotal.setAttribute('aria-label', 'Населённых пунктов');
  renderFavoritesCount();
  syncSortControl();
  renderSummary();
  els.feedbackOpen.hidden = !isSharedBackend();

  renderStorageNote();
  renderCityLists(groups);

  if (state.loading) {
    renderMyCityHeader(null);
    renderLoading();
    setCityHeader({
      title: 'Загрузка…',
      meta: '',
      mobileTitle: 'Загрузка…',
      mobileMeta: 'Загружаем адреса',
      ariaLabel: 'Загрузка адресов',
    });
    return;
  }

  if (state.loadError) {
    renderMyCityHeader(null);
    renderLoadError();
    setCityHeader({
      title: 'Адреса недоступны',
      meta: '',
      mobileTitle: 'Садака',
      mobileMeta: 'Не удалось загрузить данные',
      ariaLabel: 'Не удалось загрузить данные. Попробуйте ещё раз',
    });
    return;
  }

  if (state.searchScope === 'all') {
    state.pinnedVisitCity = null;
    state.pinnedNewCount = 0;
    renderMyCityHeader(null);
    const result = renderGlobalResults();
    setCityHeader({
      title: 'Поиск по всей Ингушетии',
      meta: countLabel(result.total),
      mobileTitle: 'Поиск везде',
      mobileMeta: `${countLabel(result.total)} · сменить город или село`,
      ariaLabel: `Поиск по всей Ингушетии, ${countLabel(result.total)}. Изменить`,
    });
    els.addressSearchClear.hidden = els.addressSearch.value.length === 0;
    return;
  }

  if (!groups.length) {
    state.pinnedVisitCity = null;
    state.pinnedNewCount = 0;
    renderMyCityHeader(null);
    renderNoCities();
    setCityHeader({
      title: 'Пока нет городов и сёл',
      meta: '',
      mobileTitle: 'Добавить адрес',
      mobileMeta: 'Пока нет ни одного адреса',
      ariaLabel: 'Пока нет городов и сёл. Добавить адрес',
    });
    return;
  }

  const group = groups.find((item) => item.name === state.city) || groups[0];
  state.city = group.name;
  updatePinnedVisit(group);
  renderMyCityHeader(group);
  setCityHeader({
    title: group.name,
    meta: countLabel(group.items.length),
    mobileTitle: group.name,
    mobileMeta: `${countLabel(group.items.length)} · сменить город или село`,
    ariaLabel: `Город или село: ${group.name}, ${countLabel(group.items.length)}. Изменить`,
  });
  els.addressSearchClear.hidden = els.addressSearch.value.length === 0;
  renderResults(group);
}

function renderStorageNote() {
  const use = els.storageNote.querySelector('use');
  if (state.loading) {
    use?.setAttribute('href', '#i-refresh');
    els.storageNoteText.textContent = 'Загружаем сведения о хранилище…';
    return;
  }
  if (state.loadError || !state.storage) {
    use?.setAttribute('href', '#i-alert');
    els.storageNoteText.textContent = 'Не удалось получить сведения о хранилище.';
    return;
  }
  if (state.storage.mode === 'offline') {
    use?.setAttribute('href', '#i-alert');
    els.storageNoteText.textContent = 'Нет соединения — показаны сохранённые данные.';
    return;
  }
  if (state.storage.mode === 'static') {
    use?.setAttribute('href', '#i-info');
    els.storageNoteText.textContent =
      'Версия на GitHub Pages: новые адреса сохраняются на этом устройстве.';
    return;
  }
  if (state.storage.persistent) {
    use?.setAttribute('href', '#i-check');
    els.storageNoteText.textContent = 'Адреса хранятся в общей базе и видны всем посетителям.';
  } else {
    use?.setAttribute('href', '#i-refresh');
    els.storageNoteText.textContent =
      'Временное хранилище: адреса общие для посетителей, но могут сброситься при перезапуске сервера.';
  }
}

function renderSummary() {
  const visible = state.addresses ? state.addresses.filter((item) => !item.hidden) : [];
  if (!state.addresses || state.loadError || visible.length === 0) {
    els.heroSummary.hidden = true;
    return;
  }
  els.heroSummary.hidden = false;

  const needed = visible.filter((item) => !item.helpDone);
  const doneCount = visible.length - needed.length;
  const cities = new Set(visible.map((item) => item.city.toLocaleLowerCase('ru-RU'))).size;

  els.summaryNeeded.textContent = String(needed.length);
  els.summaryDone.textContent = String(doneCount);
  els.summaryCities.textContent = String(cities);
  els.heroSummaryBrief.textContent = `Ждут помощи: ${needed.length} · Помощь оказана: ${doneCount}`;

  const fragment = document.createDocumentFragment();
  for (const key of CATEGORY_KEYS) {
    const count = needed.filter((item) => item.category === key).length;
    if (count === 0) continue;
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = CATEGORY_LABELS[key];
    const value = document.createElement('span');
    value.className = 'hero-summary-count';
    value.textContent = String(count);
    li.append(name, value);
    fragment.appendChild(li);
  }
  els.summaryCategories.replaceChildren(fragment);
  els.summaryCategories.hidden = needed.length === 0;

  if (!state.summaryTouched) {
    els.heroSummary.open = desktopSummaryMedia.matches;
  }
}

function renderCityLists(groups) {
  renderCityList(els.citiesSideList, groups, state.cityQuerySide, false);
  els.citiesSideEmpty.hidden = groups.length === 0 || countMatchingCities(groups, state.cityQuerySide) > 0;

  renderCityList(els.citiesSheetList, groups, state.cityQuerySheet, true);
  els.citiesSheetEmpty.hidden =
    groups.length === 0 || countMatchingCities(groups, state.cityQuerySheet) > 0;
}

function countMatchingCities(groups, query) {
  const q = normalizeSearchText(query);
  if (!q) return groups.length;
  return groups.filter((group) => normalizeSearchText(group.name).includes(q)).length;
}

function renderCityList(container, groups, query, sheet) {
  const q = normalizeSearchText(query);
  const matching = q
    ? groups.filter((group) => normalizeSearchText(group.name).includes(q))
    : groups.slice();
  const pinnedKey = state.myCity && state.myCity.name
    ? state.myCity.name.toLocaleLowerCase('ru-RU')
    : '';
  const isPinnedGroup = (group) =>
    Boolean(pinnedKey) && group.name.toLocaleLowerCase('ru-RU') === pinnedKey;
  const pinnedGroup = matching.find(isPinnedGroup) || null;
  const rest = pinnedGroup ? matching.filter((group) => group !== pinnedGroup) : matching;
  const populated = rest.filter((group) => group.items.length > 0);
  const empty = rest.filter((group) => group.items.length === 0);
  const showLabels = populated.length > 0 && empty.length > 0;
  const fragment = document.createDocumentFragment();

  const appendLabel = (text) => {
    const label = document.createElement('p');
    label.className = 'city-group-label';
    label.setAttribute('aria-hidden', 'true');
    label.textContent = text;
    fragment.appendChild(label);
  };

  const appendRows = (items) => {
    for (const group of items) {
      const pinned = isPinnedGroup(group);
      const wrap = document.createElement('div');
      wrap.className = sheet ? 'city-row-wrap city-row-wrap--sheet' : 'city-row-wrap';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = sheet ? 'city-row city-row--sheet' : 'city-row';
      button.setAttribute('aria-current', group.name === state.city ? 'true' : 'false');
      button.dataset.empty = group.items.length === 0 ? 'true' : 'false';

      const main = document.createElement('span');
      main.className = 'city-row-main';
      const name = document.createElement('span');
      name.className = 'city-row-name';
      name.textContent = group.name;
      main.appendChild(name);
      if (pinned) {
        const badge = document.createElement('span');
        badge.className = 'city-row-my';
        badge.textContent = 'Мой город';
        main.appendChild(badge);
      }

      const count = document.createElement('span');
      count.className = 'city-row-count';
      count.textContent = countLabel(group.items.length);

      button.append(main, count);
      button.addEventListener('click', () => {
        const fromSheet = sheet;
        if (fromSheet && els.cityDialog.open) els.cityDialog.close();
        selectCity(group.name);
        if (fromSheet) window.setTimeout(scrollToAddresses, 90);
      });

      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = sheet ? 'city-row-pin city-row-pin--sheet' : 'city-row-pin';
      pin.setAttribute('aria-pressed', pinned ? 'true' : 'false');
      pin.setAttribute('aria-label', pinned ? 'Убрать из моего города' : 'Сделать моим городом');
      pin.title = pinned ? 'Убрать из моего города' : 'Сделать моим городом';
      pin.appendChild(createIcon('#i-housing', 'icon icon--sm'));
      pin.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleMyCity(group.name);
      });

      wrap.append(button, pin);
      fragment.appendChild(wrap);
    }
  };

  if (pinnedGroup) appendRows([pinnedGroup]);
  if (showLabels) appendLabel('С адресами');
  appendRows(populated);
  if (showLabels) appendLabel('Без адресов');
  appendRows(empty);

  container.replaceChildren(fragment);
}

function selectCity(name, { push = true } = {}) {
  const changed = state.city !== name;
  const resetting =
    changed ||
    state.searchScope === 'all' ||
    Boolean(state.query) ||
    state.category !== 'all' ||
    state.notesOnly;
  state.city = name;
  if (changed) saveCity(name);
  if (resetting) {
    state.query = '';
    state.category = 'all';
    state.notesOnly = false;
    state.searchScope = 'city';
    state.newId = null;
    state.doneOpen = false;
    els.addressSearch.value = '';
    syncCategoryChips();
    syncSearchScope();
    updateUrl({ city: name, push });
    render();
  }
}

function syncCategoryChips() {
  els.categoryFilters.querySelectorAll('.chip[data-category]').forEach((chip) => {
    chip.setAttribute('aria-pressed', chip.dataset.category === state.category ? 'true' : 'false');
  });
  els.noteFilter.setAttribute('aria-pressed', state.notesOnly ? 'true' : 'false');
}

function renderAddressSearchControls() {
  els.addressSearchClear.hidden = els.addressSearch.value.length === 0;
}

function matchesAddressSearch(item, q) {
  const needle = normalizeSearchText(q);
  if (!needle) return true;
  const haystack = normalizeSearchText(
    [
      item.who,
      item.address,
      item.description,
      item.contact,
      item.city,
      CATEGORY_LABELS[item.category],
    ].join(' '),
  );
  return haystack.includes(needle);
}

function renderResults(group) {
  const all = group.items;
  const q = state.query.trim().toLocaleLowerCase('ru-RU');
  const neededOnly = state.category === 'needed';
  const urgentOnly = state.category === 'urgent';
  const filtered = all.filter((item) => matchesActiveFilter(item, q));
  const visible = sortAddressesForDisplay(
    filtered.filter((item) => !(item.isDemo && state.hiddenDemos.has(item.id))),
  );
  const active = visible.filter((item) => !item.helpDone);
  const done = neededOnly || urgentOnly ? [] : visible.filter((item) => item.helpDone);
  const demosInCity = all.filter((item) => item.isDemo);
  const hiddenDemosInCity = demosInCity.filter((item) => state.hiddenDemos.has(item.id));
  const visibleDemosInCity = demosInCity.filter((item) => !state.hiddenDemos.has(item.id));
  const filtersActive = Boolean(q) || state.category !== 'all' || state.notesOnly;

  els.shareList.hidden = visible.length === 0;
  els.resultsInfo.hidden = !filtersActive;
  els.resultsInfo.textContent = filtersActive ? `Найдено: ${visible.length}` : '';
  els.demosHideAll.hidden = visibleDemosInCity.length === 0;
  els.demosShowHidden.hidden = hiddenDemosInCity.length === 0;
  els.demosShowHidden.textContent = `Показать примеры (${hiddenDemosInCity.length})`;

  els.cards.setAttribute('aria-busy', 'false');
  els.cards.replaceChildren();

  if (active.length === 0 && done.length === 0) {
    els.cards.hidden = true;
    showEmptyFor(group, {
      filteredCount: filtered.length,
      hiddenMatches: filtered.length - visible.length,
      filtersActive,
      hiddenDemosInCity,
    });
    return;
  }

  els.emptyState.hidden = true;
  els.cards.hidden = false;
  const fragment = document.createDocumentFragment();
  for (const item of active) fragment.appendChild(buildCard(item));
  if (done.length > 0) fragment.appendChild(buildDoneBlock(done));
  els.cards.appendChild(fragment);
}

function buildDoneBlock(items) {
  const details = document.createElement('details');
  details.className = 'done-block';
  details.id = 'done-block';
  details.open = state.doneOpen;
  details.addEventListener('toggle', () => {
    state.doneOpen = details.open;
  });

  const summary = document.createElement('summary');
  summary.className = 'done-summary';
  summary.textContent = `Помощь оказана · ${countLabel(items.length)}`;
  details.appendChild(summary);

  const list = document.createElement('div');
  list.className = 'done-list';
  for (const item of items) list.appendChild(buildCard(item));
  details.appendChild(list);
  return details;
}

function showEmptyFor(group, { filteredCount, hiddenMatches, filtersActive, hiddenDemosInCity }) {
  let icon = 'i-pin';
  let title = '';
  let text = '';
  let actionText = '';
  let action = null;

  if (group.items.length === 0) {
    icon = 'i-pin';
    title = 'Пока нет адресов';
    text = 'В этом населённом пункте ещё никто не добавил адрес. Вы можете сделать это первым.';
    actionText = 'Добавить адрес';
    action = () => openAddDialog();
  } else if (state.notesOnly && filteredCount === 0) {
    icon = 'i-note';
    title = 'Адресов с заметками нет';
    text = 'Нажмите «Заметка» на карточке — адрес с вашей заметкой появится здесь.';
    actionText = 'Показать все адреса';
    action = () => resetFilters();
  } else if (state.category === 'urgent' && filteredCount === 0) {
    icon = 'i-calendar';
    title = 'Срочных адресов нет';
    text = 'Сейчас нет адресов, которым помощь нужна в ближайшие 7 дней или срок уже истёк.';
    actionText = 'Показать все адреса';
    action = () => resetFilters();
  } else if (filteredCount === 0) {
    icon = 'i-search';
    title = 'Ничего не найдено';
    text = 'Попробуйте изменить запрос или выбрать другой тип помощи.';
    actionText = 'Сбросить поиск и фильтр';
    action = () => resetFilters();
  } else if (hiddenMatches > 0) {
    icon = 'i-eye-off';
    title = 'Примеры скрыты';
    text =
      'Все подходящие адреса — примеры, и они скрыты на этом устройстве. Их можно вернуть в список.';
    actionText = `Показать примеры (${hiddenDemosInCity.length})`;
    action = () => showDemosInGroup(group);
  } else if (filtersActive) {
    icon = 'i-search';
    title = 'Ничего не найдено';
    text = 'Попробуйте изменить запрос или выбрать другой тип помощи.';
    actionText = 'Сбросить поиск и фильтр';
    action = () => resetFilters();
  } else {
    icon = 'i-pin';
    title = 'Пока нет адресов';
    text = 'В этом населённом пункте ещё никто не добавил адрес. Вы можете сделать это первым.';
    actionText = 'Добавить адрес';
    action = () => openAddDialog();
  }

  els.emptyIconUse.setAttribute('href', `#${icon}`);
  els.emptyTitle.textContent = title;
  els.emptyText.textContent = text;
  els.emptyAction.hidden = !action;
  els.emptyAction.textContent = actionText;
  els.emptyAction.onclick = action;
  els.emptyState.hidden = false;
}

function renderLoading() {
  els.resultsInfo.hidden = true;
  els.shareList.hidden = true;
  els.demosHideAll.hidden = true;
  els.demosShowHidden.hidden = true;
  els.emptyState.hidden = true;
  els.cards.hidden = false;
  els.cards.setAttribute('aria-busy', 'true');

  const fragment = document.createDocumentFragment();
  const status = document.createElement('p');
  status.className = 'visually-hidden';
  status.textContent = 'Загружаем адреса…';
  fragment.appendChild(status);

  for (let index = 0; index < 2; index += 1) {
    const card = document.createElement('div');
    card.className = 'card card--skeleton';
    card.setAttribute('aria-hidden', 'true');
    const line = (modifier) => {
      const element = document.createElement('span');
      element.className = `skeleton-line ${modifier}`;
      return element;
    };
    card.append(
      line('skeleton-line--badge'),
      line('skeleton-line--title'),
      line('skeleton-line--text'),
      line('skeleton-line--text skeleton-line--short'),
      line('skeleton-line--actions'),
    );
    fragment.appendChild(card);
  }

  els.cards.replaceChildren(fragment);
}

function renderLoadError() {
  els.resultsInfo.hidden = true;
  els.shareList.hidden = true;
  els.demosHideAll.hidden = true;
  els.demosShowHidden.hidden = true;
  els.emptyState.hidden = true;
  els.cards.hidden = false;
  els.cards.setAttribute('aria-busy', 'false');

  const box = document.createElement('div');
  box.className = 'empty';
  box.appendChild(createIcon('#i-alert', 'icon empty-icon'));

  const title = document.createElement('h3');
  title.textContent = 'Не удалось загрузить адреса';
  box.appendChild(title);

  const text = document.createElement('p');
  text.textContent = 'Проверьте подключение к интернету и попробуйте ещё раз.';
  box.appendChild(text);

  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'button button--outline';
  retry.append(createIcon('#i-refresh', 'icon icon--sm'));
  const retryText = document.createElement('span');
  retryText.textContent = 'Повторить';
  retry.appendChild(retryText);
  retry.addEventListener('click', () => loadAddresses());
  box.appendChild(retry);

  els.cards.replaceChildren(box);
}

function renderNoCities() {
  els.resultsInfo.hidden = true;
  els.shareList.hidden = true;
  els.demosHideAll.hidden = true;
  els.demosShowHidden.hidden = true;
  els.cards.hidden = true;
  els.emptyIconUse.setAttribute('href', '#i-pin');
  els.emptyTitle.textContent = 'Пока нет ни одного адреса';
  els.emptyText.textContent =
    'Добавьте первый адрес — он появится в списке и станет виден всем посетителям.';
  els.emptyAction.hidden = false;
  els.emptyAction.textContent = 'Добавить адрес';
  els.emptyAction.onclick = () => openAddDialog();
  els.emptyState.hidden = false;
}

function resetFilters() {
  state.query = '';
  state.category = 'all';
  state.notesOnly = false;
  els.addressSearch.value = '';
  syncCategoryChips();
  renderAddressSearchControls();
  render();
  els.addressSearch.focus({ preventScroll: true });
}

function hideDemo(id) {
  state.hiddenDemos.add(id);
  saveHiddenDemos();
  render();
  showToast('Пример скрыт на этом устройстве');
  if (!els.demosShowHidden.hidden) {
    els.demosShowHidden.focus({ preventScroll: true });
  }
}

function hideAllDemosInGroup(group) {
  for (const item of group.items) {
    if (item.isDemo) state.hiddenDemos.add(item.id);
  }
  saveHiddenDemos();
  render();
  showToast('Примеры скрыты на этом устройстве');
  if (!els.demosShowHidden.hidden) els.demosShowHidden.focus({ preventScroll: true });
}

function showDemosInGroup(group) {
  for (const item of group.items) {
    if (item.isDemo) state.hiddenDemos.delete(item.id);
  }
  saveHiddenDemos();
  render();
  showToast('Примеры снова показаны');
  if (!els.demosHideAll.hidden) els.demosHideAll.focus({ preventScroll: true });
}

function currentGroup() {
  return groupCities(state.addresses || []).find((group) => group.name === state.city) || null;
}

/* ---------- Карточка ---------- */

function buildCard(item) {
  const node = els.tplCard.content.firstElementChild.cloneNode(true);
  const slot = (name) => node.querySelector(`[data-slot="${name}"]`);

  slot('category').textContent = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
  slot('category-icon').setAttribute('href', `#${CATEGORY_ICONS[item.category] || 'i-other'}`);
  slot('who').textContent = item.who;
  slot('address').textContent = item.address;
  slot('description').textContent = item.description;

  const note = getAddressNote(item.id);
  const noteRow = slot('note-row');
  if (note) {
    noteRow.hidden = false;
    slot('note-text').textContent = note;
  } else {
    noteRow.hidden = true;
    slot('note-text').textContent = '';
  }

  const contactRow = slot('contact-row');
  const contact = item.contact.trim();
  const displayContact = formatContactForDisplay(contact);
  const phone = contact ? extractPhone(contact) : null;
  if (contact) {
    contactRow.hidden = false;
    slot('contact').textContent = displayContact;
    slot('contact-icon').setAttribute('href', phone ? '#i-phone' : '#i-chat');
  } else {
    contactRow.hidden = true;
  }

  const call = slot('call');
  const whatsapp = slot('whatsapp');
  if (phone) {
    call.hidden = false;
    call.setAttribute('href', `tel:${phone}`);
    call.setAttribute('aria-label', `Позвонить: ${contact}`);
    whatsapp.hidden = false;
    whatsapp.setAttribute('href', buildWhatsAppUrl(item, phone));
    whatsapp.setAttribute('aria-label', `Написать в WhatsApp: ${contact}`);
  } else {
    call.hidden = true;
    call.removeAttribute('href');
    whatsapp.hidden = true;
    whatsapp.removeAttribute('href');
    whatsapp.removeAttribute('aria-label');
  }

  if (item.isDemo) {
    node.classList.add('card--demo');
  } else {
    slot('demo-badge').hidden = true;
    slot('hide').hidden = true;
  }

  if (item.helpDone) {
    node.classList.add('card--done');
    slot('done-badge').hidden = false;
    slot('done-label').textContent = 'Отменить';
    slot('done').setAttribute('aria-pressed', 'true');
    slot('done').setAttribute('aria-label', 'Отменить отметку «Помощь оказана»');
  }

  const shared = isSharedBackend();
  slot('done').hidden = !shared;
  slot('report').hidden = !shared;
  slot('confirm').hidden = !shared;
  if (state.offline) {
    slot('done').disabled = true;
    slot('report').disabled = true;
    slot('confirm').disabled = true;
  }

    if (shared) {
      slot('stale-badge').hidden = !isStaleAddress(item);
      slot('soon-badge').hidden = !isSoonArchive(item);
      const confirmedText = formatConfirmedText(item);
      if (confirmedText) {
        slot('confirmed-row').hidden = false;
        slot('confirmed').textContent = confirmedText;
      } else {
        slot('confirmed-row').hidden = true;
      }
    } else {
      slot('stale-badge').hidden = true;
      slot('soon-badge').hidden = true;
      slot('confirmed-row').hidden = true;
    }

    const verifiedText = shared && !state.offline ? formatVerifiedText(item) : '';
    if (verifiedText) {
      slot('verified-row').hidden = false;
      slot('verified').textContent = verifiedText;
    } else {
      slot('verified-row').hidden = true;
    }

    const neededText = formatNeededUntil(item.neededUntil);
    if (neededText) {
      slot('needed-row').hidden = false;
      slot('needed').textContent = `Нужно до ${neededText}`;
      slot('expired-badge').hidden = !isNeededUntilExpired(item);
    } else {
      slot('needed-row').hidden = true;
      slot('expired-badge').hidden = true;
    }

  if (state.searchScope === 'all') {
    slot('city-row').hidden = false;
    slot('city-name').textContent = item.city;
  } else {
    slot('city-row').hidden = true;
  }

  const favoriteButton = slot('favorite');
  const favorite = isFavorite(item.id);
  favoriteButton.setAttribute('aria-pressed', favorite ? 'true' : 'false');
  slot('favorite-label').textContent = favorite ? 'В избранном' : 'В избранное';

  if (state.newId === item.id) node.classList.add('card--new');
  node.dataset.id = item.id;

  node.querySelector('[data-action="route"]').addEventListener('click', () => openRouteDialog(item));
  node.querySelector('[data-action="copy"]').addEventListener('click', () => handleCopy(item));
  node.querySelector('[data-action="share"]').addEventListener('click', () => handleShare(item));
  node.querySelector('[data-action="image"]').addEventListener('click', () => openImageDialog(item));
  node.querySelector('[data-action="note"]').addEventListener('click', () => openNoteDialog(item));
  node.querySelector('[data-action="note-edit"]').addEventListener('click', () => openNoteDialog(item));
  node.querySelector('[data-action="note-send"]').addEventListener('click', () => shareNote(item, getAddressNote(item.id)));
  node.querySelector('[data-action="go-city"]').addEventListener('click', () => openAddressCard(item));
  favoriteButton.addEventListener('click', () => toggleFavorite(item));
  slot('done').addEventListener('click', (event) => toggleHelpDone(item, event.currentTarget));
  slot('report').addEventListener('click', () => openReportDialog(item));
  slot('confirm').addEventListener('click', (event) => confirmAddress(item, event.currentTarget));
  if (item.isDemo) {
    slot('hide').addEventListener('click', () => hideDemo(item.id));
  }

  return node;
}

function updateScrollTopButton() {
  if (!els.scrollTop) return;
  const visible = window.scrollY > 480;
  els.scrollTop.classList.toggle('is-visible', visible);
  els.scrollTop.tabIndex = visible ? 0 : -1;
}

function scrollToTop() {
  els.scrollTop.blur();
  window.scrollTo({
    top: 0,
    behavior: prefersReducedMotion.matches ? 'auto' : 'smooth',
  });
}

function bindMagneticButtons() {
  if (!finePointerMedia.matches) return;
  const clear = (button) => {
    button.style.removeProperty('--magnet-x');
    button.style.removeProperty('--magnet-y');
  };
  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || prefersReducedMotion.matches) return;
      const button = event.target instanceof Element ? event.target.closest('.button') : null;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      button.style.setProperty('--magnet-x', `${(x * 6).toFixed(2)}px`);
      button.style.setProperty('--magnet-y', `${(y * 4).toFixed(2)}px`);
    },
    { passive: true },
  );
  document.addEventListener(
    'pointerout',
    (event) => {
      const button = event.target instanceof Element ? event.target.closest('.button') : null;
      if (!button) return;
      if (event.relatedTarget instanceof Node && button.contains(event.relatedTarget)) return;
      clear(button);
    },
    { passive: true },
  );
}

function scrollToAddresses() {
  els.addresses.scrollIntoView({
    behavior: prefersReducedMotion.matches ? 'auto' : 'smooth',
    block: 'start',
  });
}

function highlightAndScroll(id) {
  const card = [...els.cards.children].find((element) => element.dataset.id === id);
  if (!card) return;
  card.scrollIntoView({
    behavior: prefersReducedMotion.matches ? 'auto' : 'smooth',
    block: 'center',
  });
  window.setTimeout(() => {
    if (state.newId === id) state.newId = null;
  }, 2800);
}

/* ---------- Копирование, звонок, маршрут ---------- */

async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // пробуем запасной способ ниже
  }
  try {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.className = 'clipboard-helper';
    document.body.appendChild(helper);
    helper.select();
    helper.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    helper.remove();
    return ok;
  } catch {
    return false;
  }
}

async function handleCopy(item) {
  const ok = await copyToClipboard(fullAddress(item));
  showToast(ok ? 'Адрес скопирован' : 'Не удалось скопировать адрес. Попробуйте выделить его вручную.');
}

/* ---------- Поделиться ---------- */

function shareUrl(item) {
  const params = new URLSearchParams();
  if (item) {
    params.set('city', item.city);
    params.set('address', item.id);
  }
  const query = params.toString();
  return `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ''}`;
}

function buildShareText(item) {
  return [
    item.who,
    fullAddress(item),
    `${CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other}: ${item.description}`,
  ].join('\n');
}

function buildWhatsAppUrl(item, phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  const text = `${buildShareText(item)}\n${shareUrl(item)}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

async function handleShare(item) {
  const text = buildShareText(item);
  const url = shareUrl(item);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Садака — помощь рядом', text, url });
      return;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
  }
  const ok = await copyToClipboard(`${text}\n${url}`);
  showToast(
    ok
      ? 'Текст скопирован — можно отправить в мессенджере'
      : 'Не удалось скопировать текст. Попробуйте ещё раз.',
  );
}

/* ---------- Карточка адреса картинкой ---------- */

const IMAGE_PALETTE = Object.freeze({
  bg: '#f7f6f3',
  ink: '#0f0f0e',
  soft: '#3a3935',
  muted: '#73716a',
  line: '#dedad2',
  surface: '#efede8',
});
const IMAGE_SERIF = '"New York", "Iowan Old Style", Georgia, "Times New Roman", serif';
const IMAGE_SANS =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif';
const IMAGE_MARK_OUTER =
  'M32 55.6C28.8 51.6 14.6 39.4 14.6 26.4A17.4 17.4 0 0 1 49.4 26.4C49.4 39.4 35.2 51.6 32 55.6Z';
const IMAGE_MARK_HEART =
  'M32 35.2C30.4 33.7 22.34 28.4 22.34 23.1C22.34 20.5 24.4 18.4 27.2 18.4C29.7 18.4 31.3 19.9 32 21.75C32.7 19.9 34.3 18.4 36.8 18.4C39.6 18.4 41.66 20.5 41.66 23.1C41.66 28.4 33.6 33.7 32 35.2Z';
let imageMarkOuterPath = null;
let imageMarkHeartPath = null;
const imageQrCache = new Map();

function imageFont(size, weight, family) {
  return `${weight ? `${weight} ` : ''}${size}px ${family}`;
}

function imageRoundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function imageLine(ctx, x1, y, x2, color, width = 1.5) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function drawImageMark(ctx, x, y, size, color) {
  if (typeof Path2D === 'undefined') return;
  if (!imageMarkOuterPath) {
    imageMarkOuterPath = new Path2D(IMAGE_MARK_OUTER);
    imageMarkHeartPath = new Path2D(IMAGE_MARK_HEART);
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(imageMarkOuterPath);
  ctx.fill(imageMarkHeartPath);
  ctx.restore();
}

function drawImageTracked(ctx, text, x, baseline, spacing, fontStr, color, align = 'left') {
  ctx.save();
  ctx.font = fontStr;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const chars = Array.from(String(text));
  const widths = [];
  let total = 0;
  for (const char of chars) {
    const width = ctx.measureText(char).width;
    widths.push(width);
    total += width;
  }
  total += spacing * Math.max(0, chars.length - 1);
  let cursor = x;
  if (align === 'right') cursor = x - total;
  else if (align === 'center') cursor = x - total / 2;
  for (let index = 0; index < chars.length; index += 1) {
    ctx.fillText(chars[index], cursor, baseline);
    cursor += widths[index] + spacing;
  }
  ctx.restore();
  return total;
}

function wrapCanvasText(ctx, text, maxWidth) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (!value) return [];
  const lines = [];
  let line = '';
  for (let word of value.split(' ')) {
    if (!word) continue;
    while (ctx.measureText(word).width > maxWidth && word.length > 1) {
      let cut = word.length - 1;
      while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > maxWidth) cut -= 1;
      if (line) {
        lines.push(line);
        line = '';
      }
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    if (!word) continue;
    const test = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitCanvasTextBlock(ctx, text, options) {
  const {
    maxWidth,
    maxHeight,
    startSize,
    minSize = 12,
    lineHeightRatio,
    weight = 400,
    family = IMAGE_SANS,
    maxLines = 99,
  } = options;
  const value = String(text || '').trim();
  if (!value) {
    return { lines: [], size: startSize, lineHeight: 0, height: 0, weight, family };
  }
  let last = null;
  for (let size = startSize; size >= 12; size -= 2) {
    ctx.font = imageFont(size, weight, family);
    const lines = wrapCanvasText(ctx, value, maxWidth);
    const lineHeight = Math.max(1, Math.round(size * lineHeightRatio));
    const height = lines.length * lineHeight;
    const block = { lines, size, lineHeight, height, weight, family };
    last = block;
    if (size >= minSize) {
      if (lines.length <= maxLines && height <= maxHeight) return block;
    } else if (height <= maxHeight) {
      return block;
    }
  }
  return last;
}

function drawCanvasTextBlock(ctx, block, x, top, color) {
  if (!block || block.lines.length === 0) return;
  ctx.save();
  ctx.font = imageFont(block.size, block.weight, block.family);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let baseline = top + Math.round(block.size * 0.82);
  for (const line of block.lines) {
    ctx.fillText(line, x, baseline);
    baseline += block.lineHeight;
  }
  ctx.restore();
}

function drawImageQr(ctx, url, x, y, size) {
  if (typeof window.qrcode !== 'function') return false;
  let qr = imageQrCache.get(url);
  if (!qr) {
    qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    imageQrCache.set(url, qr);
  }
  const count = qr.getModuleCount();
  const cell = Math.floor(size / (count + 8));
  if (cell < 1) return false;
  const actual = cell * count;
  const offsetX = x + Math.floor((size - actual) / 2);
  const offsetY = y + Math.floor((size - actual) / 2);
  ctx.save();
  ctx.fillStyle = IMAGE_PALETTE.ink;
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) {
        ctx.fillRect(offsetX + col * cell, offsetY + row * cell, cell, cell);
      }
    }
  }
  ctx.restore();
  return true;
}

function imageSiteParts(item) {
  const url = new URL(shareUrl(item));
  return {
    host: url.host,
    path: url.pathname.replace(/^\/+|\/+$/g, ''),
  };
}

function drawAddressImageCard(ctx, item, format) {
  const isStory = format === 'story';
  const palette = IMAGE_PALETTE;
  const W = 1080;
  const H = isStory ? 1920 : 1350;
  const M = isStory ? 88 : 72;
  const contentWidth = W - M * 2;

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, H);

  const headerTop = isStory ? 82 : 62;
  const markSize = isStory ? 84 : 64;
  const brandSize = isStory ? 58 : 46;
  const brandX = M + markSize + (isStory ? 28 : 22);
  const brandBaseline = headerTop + (isStory ? 60 : 46);
  drawImageMark(ctx, M, headerTop, markSize, palette.ink);
  ctx.save();
  ctx.font = imageFont(brandSize, 400, IMAGE_SERIF);
  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Садака', brandX, brandBaseline);
  ctx.restore();
  drawImageTracked(
    ctx,
    'ПОМОЩЬ РЯДОМ',
    brandX + 2,
    brandBaseline + (isStory ? 34 : 27),
    isStory ? 3.4 : 2.8,
    imageFont(isStory ? 15 : 13, 600, IMAGE_SANS),
    palette.muted,
  );
  drawImageTracked(
    ctx,
    'РЕСПУБЛИКА ИНГУШЕТИЯ',
    W - M,
    brandBaseline,
    isStory ? 2.8 : 2.3,
    imageFont(isStory ? 14 : 12, 600, IMAGE_SANS),
    palette.muted,
    'right',
  );
  imageLine(ctx, M, isStory ? 214 : 170, W - M, palette.line, 1.5);

  const footerY = isStory ? 1824 : 1284;
  const qrSize = isStory ? 236 : 220;
  const qrX = M;
  const qrY = isStory ? 1466 : 1016;
  const ruleY = qrY - (isStory ? 26 : 20);
  const contentBottom = ruleY - (isStory ? 22 : 16);
  const contentTop = isStory ? 268 : 212;

  const categoryLabel = (CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other).toUpperCase();
  const pillFontSize = isStory ? 15 : 13;
  const pillPadding = isStory ? 22 : 18;
  const pillHeight = isStory ? 44 : 36;
  ctx.save();
  ctx.font = imageFont(pillFontSize, 600, IMAGE_SANS);
  const pillWidth = Math.ceil(ctx.measureText(categoryLabel).width) + pillPadding * 2;
  imageRoundRect(ctx, M, contentTop, pillWidth, pillHeight, pillHeight / 2);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = palette.soft;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(categoryLabel, M + pillPadding, contentTop + pillHeight / 2 + 0.5);
  ctx.restore();

  let cursorY = contentTop + pillHeight + (isStory ? 34 : 26);
  const whoBlock = fitCanvasTextBlock(ctx, item.who, {
    maxWidth: contentWidth,
    maxHeight: isStory ? 380 : 270,
    startSize: isStory ? 84 : 64,
    minSize: isStory ? 40 : 32,
    lineHeightRatio: 1.06,
    weight: 400,
    family: IMAGE_SERIF,
    maxLines: 3,
  });
  drawCanvasTextBlock(ctx, whoBlock, M, cursorY, palette.ink);
  cursorY += whoBlock.height + (isStory ? 26 : 20);

  const addressBlock = fitCanvasTextBlock(ctx, fullAddress(item), {
    maxWidth: contentWidth,
    maxHeight: isStory ? 180 : 130,
    startSize: isStory ? 36 : 30,
    minSize: isStory ? 24 : 20,
    lineHeightRatio: 1.35,
    weight: 600,
    family: IMAGE_SANS,
    maxLines: 3,
  });
  drawCanvasTextBlock(ctx, addressBlock, M, cursorY, palette.ink);
  cursorY += addressBlock.height + (isStory ? 24 : 18);

  const description = item.description.trim();
  if (description) {
    const availableHeight = Math.max(60, contentBottom - cursorY);
    const descriptionBlock = fitCanvasTextBlock(ctx, description, {
      maxWidth: contentWidth,
      maxHeight: availableHeight,
      startSize: isStory ? 34 : 28,
      minSize: isStory ? 20 : 18,
      lineHeightRatio: 1.5,
      weight: 400,
      family: IMAGE_SANS,
      maxLines: 99,
    });
    drawCanvasTextBlock(ctx, descriptionBlock, M, cursorY, palette.soft);
  }

  imageLine(ctx, M, ruleY, W - M, palette.line, 1.5);
  drawImageQr(ctx, shareUrl(item), qrX, qrY, qrSize);

  const site = imageSiteParts(item);
  const xText = qrX + qrSize + (isStory ? 36 : 32);
  const centerY = qrY + qrSize / 2;
  drawImageTracked(
    ctx,
    'ОТКРОЙТЕ НА ТЕЛЕФОНЕ',
    xText,
    centerY - (isStory ? 62 : 52),
    isStory ? 2.8 : 2.2,
    imageFont(isStory ? 14 : 12, 700, IMAGE_SANS),
    palette.muted,
  );
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (site.path) {
    ctx.font = imageFont(isStory ? 21 : 18, 500, IMAGE_SANS);
    ctx.fillStyle = palette.muted;
    ctx.fillText(site.host, xText, centerY - (isStory ? 8 : 6));
    ctx.font = imageFont(isStory ? 46 : 40, 400, IMAGE_SERIF);
    ctx.fillStyle = palette.ink;
    ctx.fillText(site.path, xText, centerY + (isStory ? 46 : 38));
  } else {
    ctx.font = imageFont(isStory ? 30 : 24, 500, IMAGE_SANS);
    ctx.fillStyle = palette.ink;
    ctx.fillText(site.host, xText, centerY + 10);
  }
  ctx.restore();
  ctx.save();
  ctx.font = imageFont(isStory ? 17 : 15, 400, IMAGE_SANS);
  ctx.fillStyle = palette.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Помощь оказывается напрямую', W / 2, footerY);
  ctx.restore();
}

function showImageError(message) {
  els.imageError.textContent = message;
  els.imageError.hidden = !message;
}

function clearImageError() {
  showImageError('');
}

function drawAddressImage() {
  const item = state.imageTarget;
  const canvas = els.addressImageCanvas;
  if (!item || !canvas) return;
  const format = state.imageFormat === 'story' ? 'story' : 'post';
  canvas.width = 1080;
  canvas.height = format === 'story' ? 1920 : 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    showImageError('Не удалось подготовить картинку в этом браузере.');
    return;
  }
  drawAddressImageCard(ctx, item, format);
  canvas.setAttribute(
    'aria-label',
    `Предпросмотр карточки адреса, ${format === 'story' ? 'сторис 1080 на 1920' : 'пост 1080 на 1350'}`,
  );
  if (typeof window.qrcode !== 'function') {
    showImageError('Не удалось загрузить генератор QR-кода. Обновите страницу и попробуйте ещё раз.');
  } else {
    clearImageError();
  }
}

function openImageDialog(item) {
  state.imageTarget = item;
  state.imageFormat = 'post';
  els.imageDialog.querySelectorAll('input[name="imageFormat"]').forEach((input) => {
    input.checked = input.value === 'post';
  });
  clearImageError();
  drawAddressImage();
  openDialog(els.imageDialog);
}

function imageFileName() {
  return `sadaka-address-${state.imageFormat === 'story' ? 'story' : 'post'}.png`;
}

function imageCanvasToBlob(callback) {
  const canvas = els.addressImageCanvas;
  if (!canvas) {
    callback(null);
    return;
  }
  if (canvas.toBlob) {
    canvas.toBlob(callback, 'image/png');
    return;
  }
  try {
    const data = canvas.toDataURL('image/png');
    const binary = atob(data.split(',')[1]);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    callback(new Blob([bytes], { type: 'image/png' }));
  } catch {
    callback(null);
  }
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function downloadAddressImage() {
  if (!state.imageTarget) return;
  clearImageError();
  imageCanvasToBlob((blob) => {
    if (!blob) {
      showImageError('Не удалось создать PNG. Попробуйте ещё раз.');
      return;
    }
    downloadBlob(blob, imageFileName());
  });
}

function shareAddressImage() {
  if (!state.imageTarget) return;
  clearImageError();
  imageCanvasToBlob(async (blob) => {
    if (!blob) {
      showImageError('Не удалось создать PNG. Попробуйте ещё раз.');
      return;
    }
    const name = imageFileName();
    let file = null;
    try {
      file = new File([blob], name, { type: 'image/png' });
    } catch {
      file = null;
    }
    let canShare = false;
    if (file && typeof navigator.share === 'function') {
      try {
        canShare =
          typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
      } catch {
        canShare = false;
      }
    }
    if (canShare) {
      try {
        await navigator.share({ files: [file], title: 'Садака — помощь рядом' });
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    downloadBlob(blob, name);
  });
}

function shareCityUrl(city) {
  const params = new URLSearchParams();
  if (city) params.set('city', city);
  const query = params.toString();
  return `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ''}`;
}

function buildCityShareText(city) {
  return `Садака — помощь рядом. ${city}`;
}

async function handleShareCity() {
  if (!state.city || state.searchScope === 'all') return;
  const city = state.city;
  const text = buildCityShareText(city);
  const url = shareCityUrl(city);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Садака — помощь рядом', text, url });
      return;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
  }
  const ok = await copyToClipboard(url);
  showToast(
    ok
      ? 'Ссылка на город скопирована — можно отправить в мессенджере'
      : 'Не удалось скопировать ссылку. Попробуйте ещё раз.',
  );
}

function collectShareListItems() {
  if (!state.addresses || state.loading || state.loadError) return [];
  const q = state.query.trim().toLocaleLowerCase('ru-RU');
  const splitShown = (items) => {
    const active = items.filter((item) => !item.helpDone);
    const done =
      state.category === 'needed' || state.category === 'urgent'
        ? []
        : items.filter((item) => item.helpDone);
    return [...active, ...done];
  };
  if (state.searchScope === 'all') {
    const matched = sortAddressesForDisplay(
      visibleAllAddresses().filter((item) => addressMatches(item, q)),
      { global: true },
    );
    return splitShown(matched);
  }
  const group = currentGroup();
  if (!group) return [];
  const visible = group.items.filter(
    (item) =>
      !item.hidden &&
      !(item.isDemo && state.hiddenDemos.has(item.id)) &&
      addressMatches(item, q),
  );
  return splitShown(sortAddressesForDisplay(visible));
}

function buildShareListText(items) {
  const heading =
    state.searchScope === 'all'
      ? 'Садака — помощь рядом. Адреса по Ингушетии'
      : `Садака — помощь рядом. ${state.city}`;
  const lines = items.map((item, index) => {
    const category = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
    return `${index + 1}. ${item.who} — ${item.city}, ${item.address}. ${category}: ${item.description}`;
  });
  const link = state.searchScope === 'all' ? shareUrl() : shareCityUrl(state.city);
  return [heading, '', ...lines, '', link].join('\n');
}

async function handleShareList() {
  const items = collectShareListItems();
  if (items.length === 0) return;
  const text = buildShareListText(items);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Садака — помощь рядом', text });
      return;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
  }
  const ok = await copyToClipboard(text);
  showToast(
    ok
      ? 'Список скопирован — можно отправить в мессенджере'
      : 'Не удалось скопировать список. Попробуйте ещё раз.',
  );
}

/* ---------- Избранное ---------- */

function buildFavoritesShareText(favorites) {
  const lines = favorites.map((item, index) => {
    const category = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
    return `${index + 1}. ${item.who} — ${item.city}, ${item.address}. ${category}: ${item.description}`;
  });
  return ['Садака — помощь рядом. Избранное', '', ...lines, '', shareUrl()].join('\n');
}

async function handleShareFavorites() {
  const favorites = state.favorites;
  if (favorites.length === 0) return;
  const text = buildFavoritesShareText(favorites);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Садака — помощь рядом', text });
      return;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
  }
  const ok = await copyToClipboard(text);
  showToast(
    ok
      ? 'Избранное скопировано — можно отправить в мессенджере'
      : 'Не удалось скопировать избранное. Попробуйте ещё раз.',
  );
}

function renderFavoritesCount() {
  const count = state.favorites.length;
  els.favoritesCount.hidden = count === 0;
  els.favoritesCount.textContent = count > 0 ? String(count) : '';
  els.favoritesOpen.setAttribute(
    'aria-label',
    count > 0 ? `Избранное: ${count} ${plural(count, 'адрес', 'адреса', 'адресов')}` : 'Избранное',
  );
}

function toggleFavorite(item) {
  const exists = isFavorite(item.id);
  if (exists) {
    state.favorites = state.favorites.filter((fav) => fav.id !== item.id);
  } else {
    state.favorites = [normalizeAddress({ ...item, hidden: false }), ...state.favorites];
  }
  saveFavorites();
  render();
  if (els.favoritesDialog.open) renderFavorites();
  showToast(exists ? 'Удалено из избранного' : 'Добавлено в избранное');
}

function removeFavorite(id) {
  state.favorites = state.favorites.filter((item) => item.id !== id);
  saveFavorites();
  render();
  if (els.favoritesDialog.open) renderFavorites();
  showToast('Удалено из избранного');
}

function hideFavoritesClearConfirm() {
  els.favoritesClearConfirm.hidden = true;
  els.favoritesClearText.textContent = '';
}

function showFavoritesClearConfirm() {
  const count = state.favorites.length;
  if (count === 0) return;
  els.favoritesClearText.textContent = `Удалить все ${count} ${plural(count, 'адрес', 'адреса', 'адресов')} из избранного?`;
  els.favoritesClearConfirm.hidden = false;
}

function clearFavorites() {
  if (state.favorites.length === 0) return;
  state.favorites = [];
  saveFavorites();
  state.favoritesQuery = '';
  els.favoritesSearch.value = '';
  hideFavoritesClearConfirm();
  render();
  if (els.favoritesDialog.open) renderFavorites();
  showToast('Избранное очищено');
}

function matchesFavoritesSearch(item, q) {
  const needle = normalizeSearchText(q);
  if (!needle) return true;
  const note = getAddressNote(item.id);
  const category = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
  const haystack = normalizeSearchText([item.who, item.address, item.city, category, note].join(' '));
  return haystack.includes(needle);
}

function openFavorites() {
  state.favoritesQuery = '';
  els.favoritesSearch.value = '';
  hideFavoritesClearConfirm();
  renderFavorites();
  openDialog(els.favoritesDialog);
}

function resetFavoritesSearch() {
  state.favoritesQuery = '';
  els.favoritesSearch.value = '';
  renderFavorites();
  els.favoritesSearch.focus({ preventScroll: true });
}

function renderFavorites() {
  const favorites = state.favorites;
  const hasFavorites = favorites.length > 0;
  const rawQuery = state.favoritesQuery.trim();
  const q = rawQuery.toLocaleLowerCase('ru-RU');
  const matches = q ? favorites.filter((item) => matchesFavoritesSearch(item, q)) : favorites;
  const hasMatches = matches.length > 0;
  els.favoritesSearchField.hidden = !hasFavorites;
  els.favoritesShare.hidden = !hasFavorites;
  els.favoritesClear.hidden = !hasFavorites;
  if (!hasFavorites) {
    hideFavoritesClearConfirm();
  } else if (!els.favoritesClearConfirm.hidden) {
    showFavoritesClearConfirm();
  }
  els.favoritesSearchClear.hidden = els.favoritesSearch.value.length === 0;
  els.favoritesList.replaceChildren();
  els.favoritesList.hidden = !hasFavorites || !hasMatches;
  els.favoritesEmpty.hidden = hasFavorites;
  els.favoritesNoResults.hidden = !hasFavorites || rawQuery.length === 0 || hasMatches;
  if (!hasFavorites || !hasMatches) return;

  const fragment = document.createDocumentFragment();
  for (const item of matches) {
    const node = document.createElement('article');
    node.className = 'favorite-item';

    const head = document.createElement('div');
    head.className = 'favorite-item-head';

    const title = document.createElement('h3');
    title.textContent = item.who;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-button card-tool';
    remove.textContent = 'Убрать';
    remove.setAttribute('aria-label', `Убрать из избранного: ${item.who}`);
    remove.addEventListener('click', () => removeFavorite(item.id));
    head.append(title, remove);

    const address = document.createElement('p');
    address.textContent = fullAddress(item);

    const meta = document.createElement('p');
    meta.className = 'favorite-item-meta';
    meta.textContent = `${CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other}${
      item.helpDone ? ' · Помощь оказана' : ''
    }`;

    const actions = document.createElement('div');
    actions.className = 'favorite-item-actions';

    const route = document.createElement('button');
    route.type = 'button';
    route.className = 'button button--primary button--sm';
    route.append(createIcon('#i-navigation', 'icon icon--sm'), document.createTextNode('Маршрут'));
    route.addEventListener('click', () => openRouteDialog(item, { keepOthers: true }));
    actions.appendChild(route);

    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'button button--outline button--sm';
    go.textContent = 'Перейти к городу';
    go.addEventListener('click', () => {
      closeDialog(els.favoritesDialog);
      goToFavorite(item);
    });
    actions.appendChild(go);

    node.append(head, address);
    const flags = [];
    if (isStaleAddress(item)) {
      const stale = document.createElement('span');
      stale.className = 'badge-stale';
      stale.textContent = 'Давно не подтверждался';
      flags.push(stale);
    }
    if (isSoonArchive(item)) {
      const soon = document.createElement('span');
      soon.className = 'badge-stale';
      soon.textContent = 'Скоро в архив — подтвердите адрес';
      flags.push(soon);
    }
    if (flags.length > 0) {
      const badges = document.createElement('div');
      badges.className = 'favorite-item-flags';
      badges.append(...flags);
      node.appendChild(badges);
    }
    if (getAddressNote(item.id)) {
      const noteMark = document.createElement('button');
      noteMark.type = 'button';
      noteMark.className = 'favorite-item-note';
      noteMark.title = 'Открыть заметку';
      noteMark.append(createIcon('#i-note', 'icon icon--xs'), document.createTextNode('Моя заметка'));
      noteMark.addEventListener('click', () => openNoteDialog(item, { keepOthers: true }));
      node.appendChild(noteMark);
    }
    const neededText = formatNeededUntil(item.neededUntil);
    if (neededText) {
      const neededWrap = document.createElement('div');
      neededWrap.className = 'favorite-item-needed';
      const needed = document.createElement('p');
      needed.className = 'card-needed';
      needed.append(
        createIcon('#i-calendar', 'icon icon--sm'),
        document.createTextNode(`Нужно до ${neededText}`),
      );
      neededWrap.appendChild(needed);
      if (isNeededUntilExpired(item)) {
        const expired = document.createElement('span');
        expired.className = 'badge-stale favorite-item-expired';
        expired.textContent = 'Срок истёк';
        neededWrap.appendChild(expired);
      }
      node.appendChild(neededWrap);
    }
    const confirmedText = formatConfirmedText(item);
    if (confirmedText) {
      const confirmed = document.createElement('p');
      confirmed.className = 'card-confirmed favorite-item-confirmed';
      confirmed.append(
        createIcon('#i-calendar', 'icon icon--sm'),
        document.createTextNode(confirmedText),
      );
      node.appendChild(confirmed);
    }
    const verifiedText = formatVerifiedText(item);
    if (verifiedText) {
      const verified = document.createElement('p');
      verified.className = 'card-verified favorite-item-verified';
      verified.append(
        createIcon('#i-shield', 'icon icon--sm'),
        document.createTextNode(verifiedText),
      );
      node.appendChild(verified);
    }
    node.append(meta, actions);
    fragment.appendChild(node);
  }
  els.favoritesList.appendChild(fragment);
}

function goToFavorite(item) {
  openAddressCard(item);
}

/* ---------- Заметка к адресу ---------- */

function updateNoteCounter() {
  const length = els.noteText.value.length;
  els.noteCounter.textContent = `${length} / ${NOTE_MAX_LENGTH}`;
  els.noteCounter.classList.toggle('counter--over', length > NOTE_MAX_LENGTH);
}

function clearNoteError() {
  els.errNoteText.textContent = '';
  els.errNoteText.hidden = true;
  els.noteText.removeAttribute('aria-invalid');
  els.noteText.closest('.form-field')?.classList.remove('has-error');
}

function clearNoteSendMessage() {
  els.noteSendMessage.textContent = '';
  els.noteSendMessage.hidden = true;
}

function updateNoteSendVisibility() {
  const value = els.noteText.value;
  els.noteSend.hidden = !value.trim() || value.length > NOTE_MAX_LENGTH;
}

async function shareNote(item, noteText) {
  if (!item) return;
  const text = String(noteText || '').trim();
  if (!text) return;
  const message = `Заметка к адресу: ${fullAddress(item)} — ${item.who}\n${text}`;
  clearNoteSendMessage();
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Заметка к адресу', text: message });
      return;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
  }
  const ok = await copyToClipboard(message);
  const result = ok
    ? 'Заметка скопирована — можно отправить в мессенджере'
    : 'Не удалось скопировать заметку. Попробуйте ещё раз.';
  showToast(result);
  if (els.noteDialog.open) {
    els.noteSendMessage.textContent = result;
    els.noteSendMessage.hidden = false;
  }
}

function sendCurrentNote() {
  if (!state.noteTarget) return;
  shareNote(state.noteTarget, els.noteText.value);
}

function openNoteDialog(item, { keepOthers = false } = {}) {
  state.noteTarget = item;
  els.noteTarget.replaceChildren();
  const address = document.createElement('span');
  address.className = 'note-target-address';
  address.textContent = fullAddress(item);
  const who = document.createElement('span');
  who.className = 'note-target-who';
  who.textContent = item.who;
  els.noteTarget.append(address, who);
  const existing = getAddressNote(item.id);
  els.noteText.value = existing;
  els.noteDelete.disabled = !existing;
  clearNoteError();
  clearNoteSendMessage();
  updateNoteCounter();
  updateNoteSendVisibility();
  openDialog(els.noteDialog, { keepOthers });
}

function handleNoteInput() {
  updateNoteCounter();
  clearNoteSendMessage();
  if (els.noteText.value.length <= NOTE_MAX_LENGTH) clearNoteError();
  updateNoteSendVisibility();
}

function saveCurrentNote() {
  if (!state.noteTarget) return;
  const raw = els.noteText.value;
  if (raw.length > NOTE_MAX_LENGTH) {
    els.errNoteText.textContent = `Заметка слишком длинная (до ${NOTE_MAX_LENGTH} символов).`;
    els.errNoteText.hidden = false;
    els.noteText.setAttribute('aria-invalid', 'true');
    els.noteText.closest('.form-field')?.classList.add('has-error');
    els.noteText.focus({ preventScroll: true });
    return;
  }
  const id = state.noteTarget.id;
  const text = raw.trim();
  const had = Boolean(getAddressNote(id));
  if (!text && !had) {
    closeDialog(els.noteDialog);
    return;
  }
  const saved = text ? setAddressNote(id, text) : removeAddressNote(id);
  if (!saved) {
    showToast('Не удалось сохранить заметку на этом устройстве.');
    return;
  }
  closeDialog(els.noteDialog);
  render();
  if (els.favoritesDialog.open) renderFavorites();
  showToast(text ? 'Заметка сохранена' : 'Заметка удалена');
}

function submitNote(event) {
  event.preventDefault();
  saveCurrentNote();
}

function deleteCurrentNote() {
  if (!state.noteTarget) return;
  const id = state.noteTarget.id;
  if (!getAddressNote(id)) return;
  const saved = removeAddressNote(id);
  if (!saved) {
    showToast('Не удалось удалить заметку на этом устройстве.');
    return;
  }
  closeDialog(els.noteDialog);
  render();
  if (els.favoritesDialog.open) renderFavorites();
  showToast('Заметка удалена');
}

/* ---------- Мои данные ---------- */

let pendingMyDataImport = null;

function myDataSnapshot() {
  const favorites = state.favorites
    .map((item) => normalizeAddress({ ...item, hidden: false }))
    .filter(Boolean);
  return {
    notes: { ...state.notes },
    favorites,
    theme: getStoredTheme(),
    largeFont: getStoredLargeFont(),
    city: state.city || readSavedCity() || '',
    sort: activeSortMode(),
    myCity: state.myCity ? { name: state.myCity.name, lastSeen: state.myCity.lastSeen } : null,
  };
}

function myDataFileName() {
  return `sadaka-my-data-${todayDateString()}.json`;
}

function updateMyDataCounts() {
  els.myDataCounts.textContent = `Заметок: ${Object.keys(state.notes).length} · В избранном: ${state.favorites.length}`;
}

function clearMyDataMessage() {
  els.myDataError.textContent = '';
  els.myDataError.hidden = true;
}

function showMyDataError(message) {
  els.myDataError.textContent = message;
  els.myDataError.hidden = false;
}

function hideMyDataConfirm() {
  pendingMyDataImport = null;
  els.myDataConfirm.hidden = true;
  els.myDataConfirmText.textContent = '';
}

function openMyDataDialog() {
  hideMyDataConfirm();
  clearMyDataMessage();
  els.myDataFile.value = '';
  updateMyDataCounts();
  openDialog(els.myDataDialog);
}

function downloadMyData() {
  clearMyDataMessage();
  const content = `${JSON.stringify(myDataSnapshot(), null, 2)}\n`;
  downloadBlob(new Blob([content], { type: 'application/json' }), myDataFileName());
  showToast('Файл с личными данными скачан');
}

function readMyDataFile(file) {
  if (file && typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Не удалось прочитать файл'));
    reader.readAsText(file);
  });
}

function parseMyDataSettings(data) {
  const settings = {};
  if (data.theme === 'light' || data.theme === 'dark' || data.theme === 'system') {
    settings.theme = data.theme;
  }
  if (typeof data.largeFont === 'boolean') settings.largeFont = data.largeFont;
  if (typeof data.city === 'string' && data.city.trim()) {
    settings.city = canonicalCityName(data.city.trim().slice(0, 80));
  }
  if (SORT_MODES.includes(data.sort)) settings.sort = data.sort;
  if (data.myCity === null) {
    settings.myCity = null;
  } else if (data.myCity && typeof data.myCity === 'object' && !Array.isArray(data.myCity)) {
    const name =
      typeof data.myCity.name === 'string' ? data.myCity.name.trim().slice(0, 80) : '';
    if (name) {
      const lastSeen = Number(data.myCity.lastSeen);
      settings.myCity = {
        name: canonicalCityName(name),
        lastSeen: Number.isFinite(lastSeen) && lastSeen > 0 ? lastSeen : 0,
      };
    }
  }
  return settings;
}

function parseMyDataFile(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (!data.notes || typeof data.notes !== 'object' || Array.isArray(data.notes)) return null;
  if (!Array.isArray(data.favorites)) return null;
  const notes = {};
  for (const [id, value] of Object.entries(data.notes)) {
    if (!id || typeof value !== 'string') return null;
    const text = value.trim().slice(0, NOTE_MAX_LENGTH);
    if (text) notes[id] = text;
  }
  const favorites = [];
  const seen = new Set();
  for (const entry of data.favorites) {
    const item = normalizeAddress(entry);
    if (!item) return null;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    favorites.push({ ...item, hidden: false });
  }
  return { notes, favorites, settings: parseMyDataSettings(data) };
}

async function handleMyDataFile(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  hideMyDataConfirm();
  clearMyDataMessage();
  try {
    const text = await readMyDataFile(file);
    const parsed = parseMyDataFile(text);
    if (!parsed) {
      showMyDataError('Не удалось прочитать файл. Нужен файл, скачанный в разделе «Мои данные».');
      return;
    }
    pendingMyDataImport = parsed;
    els.myDataConfirmText.textContent = `Заменить: ${Object.keys(parsed.notes).length} заметок, ${parsed.favorites.length} адресов в избранном`;
    els.myDataConfirm.hidden = false;
  } catch {
    showMyDataError('Не удалось прочитать файл. Попробуйте ещё раз.');
  } finally {
    els.myDataFile.value = '';
  }
}

function applyMyDataImport() {
  if (!pendingMyDataImport) return;
  const imported = pendingMyDataImport;
  const previousNotes = state.notes;
  const previousFavorites = state.favorites;
  state.notes = { ...imported.notes };
  state.favorites = imported.favorites
    .map((item) => normalizeAddress({ ...item, hidden: false }))
    .filter(Boolean);
  if (!saveNotes() || !saveFavorites()) {
    state.notes = previousNotes;
    state.favorites = previousFavorites;
    saveNotes();
    saveFavorites();
    showMyDataError('Не удалось сохранить данные на этом устройстве.');
    return;
  }
  const settings = imported.settings || {};
  if (settings.theme) applyTheme(settings.theme, { persist: true });
  if (typeof settings.largeFont === 'boolean') {
    applyLargeFont(settings.largeFont, { persist: true });
  }
  if (settings.sort) {
    state.sort = settings.sort;
    saveSortMode();
  }
  if (Object.prototype.hasOwnProperty.call(settings, 'myCity')) {
    state.myCity = settings.myCity ? { ...settings.myCity } : null;
    state.pinnedVisitCity = null;
    state.pinnedNewCount = 0;
    saveMyCity();
  }
  if (settings.city) {
    const groups = state.addresses ? groupCities(state.addresses) : [];
    const importedKey = settings.city.toLocaleLowerCase('ru-RU');
    const group = groups.find((item) => item.name.toLocaleLowerCase('ru-RU') === importedKey);
    if (group) {
      state.city = group.name;
      state.query = '';
      state.category = 'all';
      state.notesOnly = false;
      state.searchScope = 'city';
      state.newId = null;
      state.doneOpen = false;
      els.addressSearch.value = '';
      syncCategoryChips();
      syncSearchScope();
      saveCity(group.name);
      updateUrl({ city: group.name, address: '', push: false });
    }
  }
  pendingMyDataImport = null;
  els.myDataConfirm.hidden = true;
  closeDialog(els.myDataDialog);
  render();
  if (els.favoritesDialog.open) renderFavorites();
  showToast('Личные данные загружены');
}

function cancelMyDataImport() {
  hideMyDataConfirm();
  clearMyDataMessage();
}

/* ---------- Актуальность адреса ---------- */

async function confirmAddress(item, button) {
  if (state.offline) {
    showToast('Нет соединения — подтверждение недоступно.');
    return;
  }
  if (!isSharedBackend() || button.disabled) return;
  button.disabled = true;
  try {
    const result = await callSupabaseRpc('confirm_address', {
      p_address_id: item.id,
      p_device_id: getDeviceId(),
    });
    if (result && result.ok === true) {
      item.confirmedAt =
        typeof result.confirmed_at === 'string' ? result.confirmed_at : new Date().toISOString();
      item.helpDone = false;
      render();
      showToast('Спасибо! Адрес подтверждён');
      return;
    }
    if (result && result.error === 'too_soon') {
      button.disabled = false;
      showToast('Вы уже подтверждали этот адрес сегодня');
      return;
    }
    if (result && result.error === 'not_found') {
      item.hidden = true;
      render();
      showToast('Адрес уже удалён или скрыт');
      return;
    }
    throw new Error('Неожиданный ответ общей базы');
  } catch (error) {
    console.error('Не удалось подтвердить адрес:', error);
    button.disabled = false;
    showToast('Не удалось подтвердить адрес. Попробуйте ещё раз.');
  }
}

/* ---------- Помощь оказана ---------- */

async function toggleHelpDone(item, button) {
  if (state.offline) {
    showToast('Нет соединения — отметка недоступна.');
    return;
  }
  if (!isSharedBackend() || button.disabled) return;
  const next = !item.helpDone;
  button.disabled = true;
  try {
    const done = await callSupabaseRpc('set_address_help_done', {
      p_address_id: item.id,
      p_done: next,
    });
    if (done !== true) throw new Error('Общая база не подтвердила изменение');
    item.helpDone = next;
    if (next) state.doneOpen = true;
    render();
    const card = [...els.cards.querySelectorAll('.card')].find(
      (node) => node.dataset.id === item.id,
    );
    if (card) {
      card.scrollIntoView({
        behavior: prefersReducedMotion.matches ? 'auto' : 'smooth',
        block: 'center',
      });
    }
    showToast(next ? 'Отмечено: помощь оказана' : 'Адрес снова в списке нуждающихся');
  } catch (error) {
    console.error('Не удалось сохранить отметку помощи:', error);
    button.disabled = false;
    showToast('Не удалось сохранить отметку. Попробуйте ещё раз.');
  }
}

/* ---------- Жалоба на адрес ---------- */

function openReportDialog(item) {
  state.reportTarget = item;
  els.reportForm.reset();
  els.reportAddress.textContent = `${item.city}, ${item.address} — ${item.who}`;
  els.reportError.textContent = '';
  els.reportError.hidden = true;
  els.errReportReason.textContent = '';
  els.errReportReason.hidden = true;
  openDialog(els.reportDialog);
}

async function submitReport(event) {
  event.preventDefault();
  if (state.offline) {
    els.reportError.textContent = 'Нет соединения — жалоба недоступна без интернета.';
    els.reportError.hidden = false;
    return;
  }
  if (!state.reportTarget || els.reportSubmit.disabled) return;

  const reason =
    els.reportForm.querySelector('input[name="reportReason"]:checked')?.value || '';
  const comment = els.reportComment.value.trim();
  els.reportError.hidden = true;
  els.errReportReason.hidden = true;

  if (!reason) {
    els.errReportReason.textContent = 'Выберите причину.';
    els.errReportReason.hidden = false;
    return;
  }

  const item = state.reportTarget;
  els.reportSubmit.disabled = true;
  els.reportSubmit.textContent = 'Отправляем…';
  try {
    const result = await callSupabaseRpc('report_address', {
      p_address_id: item.id,
      p_device_id: getDeviceId(),
      p_reason: reason,
      p_comment: comment,
    });

    if (!result || result.ok !== true) {
      els.reportError.textContent =
        result && result.error === 'not_found'
          ? 'Адрес уже удалён или скрыт.'
          : 'Не удалось отправить жалобу. Попробуйте ещё раз.';
      els.reportError.hidden = false;
      return;
    }

    closeDialog(els.reportDialog);
    state.reportTarget = null;

    if (result.already) {
      showToast('Вы уже отправляли жалобу на этот адрес');
      return;
    }
    if (result.hidden) {
      item.hidden = true;
      render();
      showToast('Жалоба отправлена. Адрес скрыт до проверки.');
      return;
    }
    showToast('Жалоба отправлена');
  } catch (error) {
    console.error('Не удалось отправить жалобу:', error);
    els.reportError.textContent = 'Не удалось связаться с общей базой. Попробуйте ещё раз.';
    els.reportError.hidden = false;
  } finally {
    els.reportSubmit.disabled = false;
    els.reportSubmit.textContent = 'Отправить жалобу';
  }
}

/* ---------- Обратная связь ---------- */

function updateFeedbackCounter() {
  els.feedbackCounter.textContent = `${els.feedbackMessage.value.length} / 1000`;
}

function clearFeedbackErrors() {
  els.feedbackError.textContent = '';
  els.feedbackError.hidden = true;
  for (const [input, errorEl] of [
    [els.feedbackMessage, els.errFeedbackMessage],
    [els.feedbackContact, els.errFeedbackContact],
  ]) {
    errorEl.textContent = '';
    errorEl.hidden = true;
    input.removeAttribute('aria-invalid');
    errorEl.closest('.form-field')?.classList.remove('has-error');
  }
}

function showFeedbackFieldError(input, errorEl, message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
  input.setAttribute('aria-invalid', 'true');
  errorEl.closest('.form-field')?.classList.add('has-error');
}

function setFeedbackError(message) {
  els.feedbackError.textContent = message;
  els.feedbackError.hidden = !message;
}

function setFeedbackBusy(busy) {
  els.feedbackSubmit.disabled = busy;
  els.feedbackSubmit.textContent = busy ? 'Отправляем…' : 'Отправить сообщение';
  els.feedbackForm.setAttribute('aria-busy', busy ? 'true' : 'false');
}

function handleFeedbackInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === 'feedback-message') {
    updateFeedbackCounter();
    els.errFeedbackMessage.textContent = '';
    els.errFeedbackMessage.hidden = true;
    target.removeAttribute('aria-invalid');
    els.errFeedbackMessage.closest('.form-field')?.classList.remove('has-error');
  } else if (target.id === 'feedback-contact') {
    els.errFeedbackContact.textContent = '';
    els.errFeedbackContact.hidden = true;
    target.removeAttribute('aria-invalid');
    els.errFeedbackContact.closest('.form-field')?.classList.remove('has-error');
  }
}

function openFeedbackDialog() {
  if (state.offline) {
    showToast('Нет соединения — сообщение недоступно.');
    return;
  }
  if (!isSharedBackend()) return;
  els.feedbackForm.reset();
  clearFeedbackErrors();
  updateFeedbackCounter();
  setFeedbackBusy(false);
  openDialog(els.feedbackDialog);
  els.feedbackMessage.focus({ preventScroll: true });
}

async function submitFeedback(event) {
  event.preventDefault();
  if (els.feedbackSubmit.disabled) return;
  clearFeedbackErrors();
  if (state.offline) {
    setFeedbackError('Нет соединения — сообщение недоступно без интернета.');
    return;
  }

  const message = els.feedbackMessage.value.trim();
  const contact = els.feedbackContact.value.trim();
  let hasErrors = false;
  if (!message) {
    showFeedbackFieldError(els.feedbackMessage, els.errFeedbackMessage, 'Напишите сообщение.');
    hasErrors = true;
  } else if (message.length > 1000) {
    showFeedbackFieldError(
      els.feedbackMessage,
      els.errFeedbackMessage,
      'Сообщение слишком длинное (до 1000 символов).',
    );
    hasErrors = true;
  }
  if (contact.length > 120) {
    showFeedbackFieldError(
      els.feedbackContact,
      els.errFeedbackContact,
      'Контакт слишком длинный (до 120 символов).',
    );
    hasErrors = true;
  }
  if (hasErrors) {
    if (!message) els.feedbackMessage.focus({ preventScroll: true });
    return;
  }

  setFeedbackBusy(true);
  try {
    const result = await callSupabaseRpc('submit_feedback', {
      p_message: message,
      p_contact: contact,
      p_device_id: getDeviceId(),
      p_website: els.feedbackWebsite.value,
    });
    if (result && result.ok === true) {
      closeDialog(els.feedbackDialog);
      els.feedbackForm.reset();
      updateFeedbackCounter();
      showToast('Сообщение отправлено');
      return;
    }
    if (result && result.error === 'too_soon') {
      setFeedbackError('Вы уже отправляли сообщение недавно. Попробуйте ещё раз через минуту.');
      return;
    }
    setFeedbackError('Не удалось отправить сообщение. Попробуйте ещё раз.');
  } catch (error) {
    console.error('Не удалось отправить сообщение:', error);
    setFeedbackError('Не удалось связаться с общей базой. Попробуйте ещё раз.');
  } finally {
    setFeedbackBusy(false);
  }
}

/* ---------- Печать ---------- */

function buildPrintView() {
  const container = els.printView;
  container.replaceChildren();
  const group = currentGroup();
  if (!group) return;

  const q = state.query.trim().toLocaleLowerCase('ru-RU');
  const items = sortAddressesForDisplay(
    group.items.filter((item) => {
      if (item.isDemo && state.hiddenDemos.has(item.id)) return false;
      return matchesActiveFilter(item, q);
    }),
  );

  const head = document.createElement('header');
  head.className = 'print-head';

  const brand = document.createElement('p');
  brand.className = 'print-brand';
  brand.textContent = 'Садака — помощь рядом';

  const city = document.createElement('h1');
  city.textContent = group.name;

  const meta = document.createElement('p');
  meta.className = 'print-meta';
  const date = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  meta.textContent = `${date} · ${countLabel(items.length)}`;

  head.append(brand, city, meta);
  container.appendChild(head);

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'print-card';

    const title = document.createElement('h2');
    title.textContent = item.who;

    const category = document.createElement('p');
    category.className = 'print-category';
    category.textContent = `${
      CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other
    }${item.helpDone ? ' · Помощь оказана' : ''}`;

    const address = document.createElement('p');
    address.className = 'print-address';
    address.textContent = fullAddress(item);

    const description = document.createElement('p');
    description.textContent = item.description;

    card.append(title, category, address, description);

    const neededText = formatNeededUntil(item.neededUntil);
    if (neededText) {
      const needed = document.createElement('p');
      needed.className = 'print-needed';
      needed.textContent = `Нужно до ${neededText}${
        isNeededUntilExpired(item) ? ' — срок истёк' : ''
      }`;
      card.appendChild(needed);
    }

    if (item.contact) {
      const contact = document.createElement('p');
      contact.className = 'print-contact';
      contact.textContent = `Контакт: ${item.contact}`;
      card.appendChild(contact);
    }

    container.appendChild(card);
  }
}

function handlePrint() {
  buildPrintView();
  window.print();
}

function routeProviders(item) {
  const query = fullAddress(item);
  const encoded = encodeURIComponent(query);
  const providers = {
    apple: {
      name: 'Apple Maps',
      hint: isIOSDevice ? 'Карты Apple — откроется в приложении' : 'Карты Apple',
      icon: 'i-navigation',
      url: `https://maps.apple.com/?daddr=${encoded}&dirflg=d`,
    },
    yandex: {
      name: 'Яндекс Карты',
      hint: 'Маршрут от вашего местоположения',
      icon: 'i-navigation',
      url: `https://yandex.ru/maps/?rtext=~${encoded}&rtt=auto`,
    },
    google: {
      name: 'Google Maps',
      hint: 'Маршрут от вашего местоположения',
      icon: 'i-navigation',
      url: `https://www.google.com/maps/dir/?api=1&destination=${encoded}`,
    },
    '2gis': {
      name: '2ГИС',
      hint: 'Адрес на карте 2ГИС',
      icon: 'i-map',
      url: `https://2gis.ru/search/${encoded}`,
    },
  };
  const order = isIOSDevice
    ? ['apple', 'yandex', 'google', '2gis']
    : ['google', 'yandex', '2gis', 'apple'];
  return order.map((id) => ({
    id,
    ...providers[id],
    recommended: isIOSDevice && id === 'apple',
  }));
}

function openRouteDialog(item, { keepOthers = false } = {}) {
  els.routeAddress.textContent = fullAddress(item);
  els.routeHint.textContent = isIOSDevice
    ? 'На iPhone Apple Maps откроется сразу в приложении «Карты». Остальные сервисы — на выбор.'
    : 'Выберите сервис — маршрут откроется в новой вкладке или в приложении.';

  const fragment = document.createDocumentFragment();
  for (const provider of routeProviders(item)) {
    const link = document.createElement('a');
    link.className = 'route-option';
    link.href = provider.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.dataset.provider = provider.id;

    const iconWrap = document.createElement('span');
    iconWrap.className = 'route-option-icon';
    iconWrap.appendChild(createIcon(`#${provider.icon}`, 'icon icon--sm'));

    const text = document.createElement('span');
    text.className = 'route-option-text';
    const name = document.createElement('span');
    name.className = 'route-option-name';
    name.textContent = provider.name;
    if (provider.recommended) {
      const badge = document.createElement('span');
      badge.className = 'route-recommended';
      badge.textContent = 'Рекомендуем';
      name.appendChild(badge);
    }
    const hint = document.createElement('span');
    hint.className = 'route-option-hint';
    hint.textContent = provider.hint;
    text.append(name, hint);

    link.append(iconWrap, text, createIcon('#i-arrow-up-right', 'icon icon--sm route-option-arrow'));
    link.addEventListener('click', () => {
      window.setTimeout(() => {
        if (els.routeDialog.open) els.routeDialog.close();
      }, 80);
    });
    fragment.appendChild(link);
  }
  els.routeList.replaceChildren(fragment);
  openDialog(els.routeDialog, { keepOthers });
}

/* ---------- Диалоги ---------- */

function allDialogs() {
  return [
    els.cityDialog,
    els.routeDialog,
    els.themeDialog,
    els.favoritesDialog,
    els.reportDialog,
    els.noteDialog,
    els.myDataDialog,
    els.feedbackDialog,
    els.imageDialog,
    els.addDialog,
  ];
}

function openDialog(dialog, { keepOthers = false } = {}) {
  if (!keepOthers) {
    for (const other of allDialogs()) {
      if (other !== dialog && other.open) other.close();
    }
  }
  if (!dialog.open) dialog.showModal();
  document.documentElement.classList.add('modal-open');
}

function closeDialog(dialog) {
  if (dialog.open) dialog.close();
}

function bindDialogs() {
  for (const dialog of allDialogs()) {
    dialog.addEventListener('close', () => {
      if (!document.querySelector('dialog[open]')) {
        document.documentElement.classList.remove('modal-open');
      }
    });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      if (dialog === els.addDialog) return; // форму не закрываем случайным тапом по фону
      dialog.close();
    });
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-close-dialog]') : null;
    if (!target) return;
    const dialog = target.closest('dialog');
    if (dialog) dialog.close();
  });
}

/* ---------- Добавление адреса ---------- */

function setCityMode(mode) {
  const isExisting = mode === 'existing' && !els.cityExistingRadio.disabled;
  els.cityExistingRadio.checked = isExisting;
  els.cityNewRadio.checked = !isExisting;
  els.cityExistingWrap.hidden = !isExisting;
  els.cityNewWrap.hidden = isExisting;
  clearFieldError('city');
}

function canUseExistingCity() {
  return Boolean(state.addresses && groupCities(state.addresses).length > 0);
}

function populateCitySelect(groups) {
  const fragment = document.createDocumentFragment();
  if (!groups.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'Населённый пункт ещё не добавлен';
    fragment.appendChild(option);
    els.addCitySelect.replaceChildren(fragment);
    return;
  }

  const referenceTypes = new Set(['city', 'village', 'stanitsa']);
  const cities = groups
    .filter((group) => group.type === 'city' || !referenceTypes.has(group.type))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const rural = groups
    .filter((group) => group.type === 'village' || group.type === 'stanitsa')
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));

  const appendGroup = (label, items) => {
    if (!items.length) return;
    const optgroup = document.createElement('optgroup');
    optgroup.label = label;
    for (const group of items) {
      const option = document.createElement('option');
      option.value = group.name;
      option.textContent = group.name;
      optgroup.appendChild(option);
    }
    fragment.appendChild(optgroup);
  };

  appendGroup('Города', cities);
  appendGroup('Сёла и станицы', rural);
  els.addCitySelect.replaceChildren(fragment);
}

function openAddDialog({ newCity = '' } = {}) {
  if (state.offline) {
    showToast('Нет соединения — добавление адресов недоступно.');
    return;
  }
  const groups = groupCities(state.addresses || []);
  els.addForm.reset();
  clearAllErrors();
  hideFormError();
  hideDuplicateNotice();
  els.addNeededUntil.min = todayDateString();
  updateDescCounter();
  setSubmitting(false);
  populateCitySelect(groups);

  const existingAvailable = groups.length > 0;
  els.cityExistingRadio.disabled = !existingAvailable;

  if (existingAvailable) {
    if (state.city && groups.some((group) => group.name === state.city)) {
      els.addCitySelect.value = state.city;
    } else {
      els.addCitySelect.selectedIndex = 0;
    }
  }

  const query = newCity.trim();
  const hasQueryMatch =
    query &&
    groups.some((group) => group.name.toLocaleLowerCase('ru-RU').includes(query.toLocaleLowerCase('ru-RU')));
  if (query && !hasQueryMatch) {
    setCityMode('new');
    els.addCityNew.value = query.charAt(0).toLocaleUpperCase('ru-RU') + query.slice(1);
  } else {
    setCityMode(existingAvailable ? 'existing' : 'new');
    if (!existingAvailable) els.addCityNew.value = query;
  }

  openDialog(els.addDialog);
}

function updateDescCounter() {
  els.descCounter.textContent = `${els.addDescription.value.length} / 600`;
}

function setSubmitting(busy) {
  state.submitting = busy;
  els.addSubmit.disabled = busy;
  els.addSubmit.textContent = busy ? 'Публикуем…' : 'Опубликовать адрес';
  els.addForm.setAttribute('aria-busy', busy ? 'true' : 'false');
}

function showFormError(message) {
  els.formError.textContent = message;
  els.formError.hidden = false;
}

function hideFormError() {
  els.formError.textContent = '';
  els.formError.hidden = true;
}

function setFieldError(field, message) {
  const errorEl = byId(`err-${field}`);
  if (!errorEl) return;
  errorEl.textContent = message;
  errorEl.hidden = false;
  const wrapper = errorEl.closest('.form-field');
  if (wrapper) wrapper.classList.add('has-error');
  for (const id of FIELD_INPUTS[field] || []) {
    byId(id)?.setAttribute('aria-invalid', 'true');
  }
}

function clearFieldError(field) {
  const errorEl = byId(`err-${field}`);
  if (!errorEl) return;
  errorEl.textContent = '';
  errorEl.hidden = true;
  const wrapper = errorEl.closest('.form-field');
  if (wrapper) wrapper.classList.remove('has-error');
  for (const id of FIELD_INPUTS[field] || []) {
    byId(id)?.removeAttribute('aria-invalid');
  }
}

function clearAllErrors() {
  for (const field of FIELD_ORDER) clearFieldError(field);
}

function readForm() {
  const mode =
    els.addForm.querySelector('input[name="cityMode"]:checked')?.value === 'existing'
      ? 'existing'
      : 'new';
  const checkedCategory = els.addForm.querySelector('input[name="category"]:checked');
  return {
    cityMode: mode,
    city: (mode === 'existing' ? els.addCitySelect.value : els.addCityNew.value).trim(),
    address: els.addAddress.value.trim(),
    who: els.addWho.value.trim(),
    category: checkedCategory ? checkedCategory.value : '',
    neededUntil: els.addNeededUntil.value.trim(),
    description: els.addDescription.value.trim(),
    contact: els.addContact.value.trim(),
    consent: els.addConsent.checked,
    website: els.addWebsite.value,
  };
}

function validateForm(data) {
  const errors = {};
  if (data.cityMode === 'existing') {
    if (!data.city) errors.city = 'Выберите город или село.';
  } else if (!data.city) {
    errors.city = 'Укажите город или село.';
  } else if (data.city.length < 2) {
    errors.city = 'Название города или села слишком короткое.';
  } else if (data.city.length > 80) {
    errors.city = 'Название слишком длинное (до 80 символов).';
  }

  if (!data.address) {
    errors.address = 'Укажите улицу и дом.';
  } else if (data.address.length < 3) {
    errors.address = 'Адрес слишком короткий.';
  } else if (data.address.length > 160) {
    errors.address = 'Адрес слишком длинный (до 160 символов).';
  }

  if (!data.who) {
    errors.who = 'Напишите, кто нуждается в помощи.';
  } else if (data.who.length < 2) {
    errors.who = 'Слишком короткое описание — напишите чуть подробнее.';
  } else if (data.who.length > 80) {
    errors.who = 'Слишком длинно (до 80 символов).';
  }

  if (!CATEGORY_LABELS[data.category]) {
    errors.category = 'Выберите, что нужно.';
  }

  if (data.neededUntil) {
    const date = parseDateOnly(data.neededUntil);
    if (!date) {
      errors.neededUntil = 'Укажите корректную дату.';
    } else {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (date.getTime() < today.getTime()) {
        errors.neededUntil = 'Дата должна быть не раньше сегодняшней.';
      }
    }
  }

  if (!data.description) {
    errors.description = 'Добавьте описание.';
  } else if (data.description.length < 10) {
    errors.description = 'Опишите, что нужно, — хотя бы 10 символов.';
  } else if (data.description.length > 600) {
    errors.description = 'Описание слишком длинное (до 600 символов).';
  }

  if (data.contact.length > 120) {
    errors.contact = 'Контакт слишком длинный (до 120 символов).';
  }

  if (!data.consent) {
    errors.consent = 'Нужно согласие на публикацию и обработку данных.';
  }
  return errors;
}

function focusField(field) {
  let element = null;
  if (field === 'city') {
    element =
      els.addForm.querySelector('input[name="cityMode"]:checked')?.value === 'existing'
        ? els.addCitySelect
        : els.addCityNew;
  } else if (field === 'category') {
    element = els.addForm.querySelector('input[name="category"]');
  } else if (field === 'consent') {
    element = els.addConsent;
  } else {
    element = {
      address: els.addAddress,
      who: els.addWho,
      neededUntil: els.addNeededUntil,
      description: els.addDescription,
      contact: els.addContact,
    }[field];
  }
  if (!element) return;
  element.focus({ preventScroll: true });
  const target = element.closest('.form-field') || element;
  target.scrollIntoView({
    behavior: prefersReducedMotion.matches ? 'auto' : 'smooth',
    block: 'center',
  });
}

function applyErrors(errors) {
  for (const [field, message] of Object.entries(errors)) {
    if (FIELD_INPUTS[field] !== undefined) {
      setFieldError(field, String(message));
    }
  }
  const first = FIELD_ORDER.find((field) => errors[field]);
  if (first) focusField(first);
}

function finishAddSuccess(address, toastMessage) {
  state.addresses = [address, ...(state.addresses || []).filter((item) => item.id !== address.id)];
  state.city = address.city;
  state.query = '';
  state.category = 'all';
  state.notesOnly = false;
  state.newId = address.id;
  els.addressSearch.value = '';
  saveCity(address.city);
  syncCategoryChips();
  updateUrl({ city: address.city, push: false });

  closeDialog(els.addDialog);
  render();
  highlightAndScroll(address.id);
  showToast(toastMessage);
}

async function submitStaticAddress(data) {
  if (state.staticBackend === 'supabase') {
    await submitSupabaseAddress(data);
    return;
  }
  setSubmitting(true);
  try {
    const address = {
      id: createLocalId(),
      city: canonicalCityName(data.city),
      address: data.address,
      who: data.who,
      category: data.category,
      description: data.description,
      contact: data.contact,
      neededUntil: data.neededUntil,
      isDemo: false,
      createdAt: new Date().toISOString(),
    };
    const local = readLocalAddresses();
    saveLocalAddresses([address, ...local.filter((item) => item.id !== address.id)]);
    finishAddSuccess(address, 'Адрес сохранён на этом устройстве');
  } catch (error) {
    console.error('Не удалось сохранить адрес на устройстве:', error);
    showFormError(
      'Не удалось сохранить адрес на этом устройстве. Проверьте настройки браузера и попробуйте ещё раз.',
    );
  } finally {
    setSubmitting(false);
  }
}

async function submitSupabaseAddress(data) {
  setSubmitting(true);
  try {
    const response = await fetch(`${BACKEND.url}/rest/v1/addresses`, {
      method: 'POST',
      headers: {
        apikey: BACKEND.anonKey,
        Authorization: `Bearer ${BACKEND.anonKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        city: canonicalCityName(data.city),
        address: data.address,
        who: data.who,
        category: data.category,
        description: data.description,
        contact: data.contact,
        needed_until: data.neededUntil || null,
      }),
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      console.error('Не удалось опубликовать адрес в общей базе:', response.status, payload);
      showFormError(
        'Не удалось опубликовать адрес в общей базе. Попробуйте ещё раз чуть позже.',
      );
      return;
    }

    const row = Array.isArray(payload) ? payload[0] : payload;
    const address = mapSupabaseAddress(row);
    if (!address) {
      showFormError('Общая база вернула неожиданный ответ. Попробуйте ещё раз.');
      return;
    }

    finishAddSuccess(address, 'Адрес опубликован');
  } catch (error) {
    console.error('Не удалось связаться с общей базой:', error);
    showFormError(
      'Не удалось связаться с общей базой. Проверьте подключение и попробуйте ещё раз.',
    );
  } finally {
    setSubmitting(false);
  }
}

async function submitAddForm(event) {
  event.preventDefault();
  if (state.submitting) return;
  if (state.offline) {
    showFormError('Нет соединения. Добавление адресов недоступно без интернета.');
    return;
  }

  hideFormError();
  clearAllErrors();
  const data = readForm();
  const errors = validateForm(data);

  if (Object.keys(errors).length > 0) {
    for (const [field, message] of Object.entries(errors)) setFieldError(field, message);
    const first = FIELD_ORDER.find((field) => errors[field]);
    if (first) focusField(first);
    return;
  }

  if (!state.duplicateBypass) {
    const duplicate = findDuplicateAddress(data);
    if (duplicate) {
      showDuplicateNotice(duplicate);
      return;
    }
  }
  hideDuplicateNotice();

  if (STATIC_MODE) {
    await submitStaticAddress(data);
    return;
  }

  setSubmitting(true);
  try {
    const response = await fetch('/api/addresses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        city: data.city,
        address: data.address,
        who: data.who,
        category: data.category,
        description: data.description,
        contact: data.contact,
        consent: data.consent,
        website: data.website,
      }),
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      if (payload && payload.errors && typeof payload.errors === 'object') {
        let hasUnknown = false;
        const known = {};
        for (const [field, message] of Object.entries(payload.errors)) {
          if (FIELD_INPUTS[field] !== undefined) known[field] = message;
          else hasUnknown = true;
        }
        if (Object.keys(known).length > 0) {
          for (const [field, message] of Object.entries(known)) setFieldError(field, String(message));
          const first = FIELD_ORDER.find((field) => known[field]);
          if (first) focusField(first);
        }
        if (hasUnknown || Object.keys(known).length === 0) {
          showFormError(payload.message || 'Не удалось опубликовать адрес. Проверьте поля и попробуйте ещё раз.');
        }
      } else {
        showFormError(
          (payload && payload.message) || 'Не удалось опубликовать адрес. Попробуйте ещё раз чуть позже.',
        );
      }
      return;
    }

    const address = normalizeAddress(payload && payload.address);
    if (!address) {
      showFormError('Сервер вернул неожиданный ответ. Попробуйте ещё раз.');
      return;
    }

    finishAddSuccess(address, 'Адрес опубликован');
  } catch (error) {
    console.error('Не удалось отправить адрес:', error);
    showFormError('Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.');
  } finally {
    setSubmitting(false);
  }
}

/* ---------- Тост ---------- */

let toastTimer = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove('is-visible');
  }, 3400);
}

/* ---------- Офлайн-режим ---------- */

function renderOfflineState() {
  const offline = state.offline;
  els.offlineBar.hidden = !offline;
  els.addOpen.disabled = offline;
  els.addOpen.title = offline ? 'Добавление адресов недоступно без интернета' : '';
  els.feedbackOpen.disabled = offline;
  document.querySelectorAll('[data-footer-add]').forEach((button) => {
    button.disabled = offline;
  });
  if (state.addresses) render();
}

function registerServiceWorker() {
  if (!STATIC_MODE || !('serviceWorker' in navigator)) return;
  const { protocol, hostname } = window.location;
  const secure =
    protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';
  if (!secure) return;
  navigator.serviceWorker.register('sw.js').catch((error) => {
    console.warn('Service worker не зарегистрирован:', error);
  });
}

/* ---------- События ---------- */

function bindEvents() {
  bindDialogs();

  els.themeOpen.addEventListener('click', () => openDialog(els.themeDialog));
  els.addOpen.addEventListener('click', () => openAddDialog());
  els.favoritesOpen.addEventListener('click', () => openFavorites());
  els.favoritesSearch.addEventListener('input', () => {
    state.favoritesQuery = els.favoritesSearch.value;
    renderFavorites();
  });
  els.favoritesSearchClear.addEventListener('click', () => resetFavoritesSearch());
  els.favoritesSearchReset.addEventListener('click', () => resetFavoritesSearch());
  els.favoritesShare.addEventListener('click', () => handleShareFavorites());
  els.favoritesClear.addEventListener('click', () => showFavoritesClearConfirm());
  els.favoritesClearCancel.addEventListener('click', () => hideFavoritesClearConfirm());
  els.favoritesClearApply.addEventListener('click', () => clearFavorites());
  els.favoritesDialog.addEventListener('close', () => hideFavoritesClearConfirm());
  els.printOpen.addEventListener('click', () => handlePrint());
  els.refreshOpen.addEventListener('click', () => handleRefresh());
  els.searchScope.addEventListener('change', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.name !== 'searchScope') return;
    const scope = target.value === 'all' ? 'all' : 'city';
    if (state.searchScope === scope) return;
    state.searchScope = scope;
    render();
  });
  els.sortSelect.addEventListener('change', () => {
    const value = els.sortSelect.value;
    if (!SORT_MODES.includes(value)) return;
    if (value === 'stale' && !isSharedBackend()) {
      els.sortSelect.value = activeSortMode();
      return;
    }
    if (state.sort === value) return;
    state.sort = value;
    saveSortMode();
    render();
  });
  window.addEventListener('popstate', handlePopState);
  els.duplicateOpen.addEventListener('click', () => {
    const target = state.duplicateTarget;
    closeDialog(els.addDialog);
    if (target) openAddressCard(target);
  });
  els.duplicateForce.addEventListener('click', () => {
    els.duplicateNotice.hidden = true;
    state.duplicateTarget = null;
    state.duplicateBypass = true;
    els.addForm.requestSubmit();
  });
  els.reportForm.addEventListener('submit', submitReport);
  els.reportForm.addEventListener('change', () => {
    els.errReportReason.textContent = '';
    els.errReportReason.hidden = true;
  });
  els.noteForm.addEventListener('submit', submitNote);
  els.noteForm.addEventListener('input', handleNoteInput);
  els.noteDelete.addEventListener('click', deleteCurrentNote);
  els.noteSend.addEventListener('click', sendCurrentNote);
  els.noteDialog.addEventListener('close', () => {
    state.noteTarget = null;
    clearNoteSendMessage();
  });
  els.myDataOpen.addEventListener('click', () => openMyDataDialog());
  els.myDataDownload.addEventListener('click', () => downloadMyData());
  els.myDataUpload.addEventListener('click', () => els.myDataFile.click());
  els.myDataFile.addEventListener('change', handleMyDataFile);
  els.myDataCancel.addEventListener('click', cancelMyDataImport);
  els.myDataApply.addEventListener('click', applyMyDataImport);
  els.myDataDialog.addEventListener('close', () => {
    hideMyDataConfirm();
    clearMyDataMessage();
    els.myDataFile.value = '';
  });
  els.feedbackOpen.addEventListener('click', () => openFeedbackDialog());
  els.imageDialog.addEventListener('change', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.name !== 'imageFormat') return;
    state.imageFormat = target.value === 'story' ? 'story' : 'post';
    drawAddressImage();
  });
  els.imageDialog.addEventListener('close', () => {
    state.imageTarget = null;
  });
  els.imageDownload.addEventListener('click', () => downloadAddressImage());
  els.imageShare.addEventListener('click', () => shareAddressImage());
  els.shareList.addEventListener('click', () => handleShareList());
  els.feedbackForm.addEventListener('submit', submitFeedback);
  els.feedbackForm.addEventListener('input', handleFeedbackInput);
  window.addEventListener('afterprint', () => els.printView.replaceChildren());
  window.addEventListener('offline', () => {
    state.offline = true;
    renderOfflineState();
  });
  window.addEventListener('online', () => {
    state.offline = false;
    renderOfflineState();
    handleAutoRefresh({ force: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') handleAutoRefresh();
  });
  window.addEventListener('focus', () => {
    handleAutoRefresh();
  });
  els.offlineRetry.addEventListener('click', () => {
    state.offline = !navigator.onLine;
    renderOfflineState();
    loadAddresses();
  });
  els.scrollTop.addEventListener('click', scrollToTop);
  let scrollTopFrame = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (scrollTopFrame) return;
      scrollTopFrame = window.requestAnimationFrame(() => {
        scrollTopFrame = 0;
        updateScrollTopButton();
      });
    },
    { passive: true },
  );
  window.addEventListener('resize', updateScrollTopButton, { passive: true });
  updateScrollTopButton();
  bindMagneticButtons();
  els.heroSummary.querySelector('summary')?.addEventListener('click', () => {
    state.summaryTouched = true;
  });

  document.querySelectorAll('[data-footer-add]').forEach((button) => {
    button.addEventListener('click', () => openAddDialog());
  });
  document.querySelectorAll('[data-footer-theme]').forEach((button) => {
    button.addEventListener('click', () => openDialog(els.themeDialog));
  });
  document.querySelectorAll('[data-my-city-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
      if (state.city) toggleMyCity(state.city);
    });
  });
  document.querySelectorAll('[data-city-share]').forEach((button) => {
    button.addEventListener('click', () => handleShareCity());
  });

  els.citySelectMobile.addEventListener('click', () => {
    state.cityQuerySheet = '';
    els.citySearchSheet.value = '';
    renderCityLists(state.addresses ? groupCities(state.addresses) : []);
    openDialog(els.cityDialog);
  });

  els.citySheetAdd.addEventListener('click', () => {
    const query = state.cityQuerySheet.trim();
    closeDialog(els.cityDialog);
    openAddDialog({ newCity: query });
  });

  els.citySearchSide.addEventListener('input', () => {
    state.cityQuerySide = els.citySearchSide.value;
    renderCityLists(state.addresses ? groupCities(state.addresses) : []);
  });

  els.citySearchSheet.addEventListener('input', () => {
    state.cityQuerySheet = els.citySearchSheet.value;
    renderCityLists(state.addresses ? groupCities(state.addresses) : []);
  });

  els.addressSearch.addEventListener('input', () => {
    state.query = els.addressSearch.value;
    renderAddressSearchControls();
    render();
  });

  els.addressSearchClear.addEventListener('click', () => {
    state.query = '';
    els.addressSearch.value = '';
    renderAddressSearchControls();
    render();
    els.addressSearch.focus({ preventScroll: true });
  });

  els.categoryFilters.addEventListener('click', (event) => {
    const chip = event.target instanceof Element ? event.target.closest('.chip') : null;
    if (!chip) return;
    if (chip === els.noteFilter) {
      state.notesOnly = !state.notesOnly;
      syncCategoryChips();
      render();
      return;
    }
    const category = chip.dataset.category || 'all';
    if (
      category !== 'all' &&
      category !== 'needed' &&
      category !== 'urgent' &&
      !CATEGORY_LABELS[category]
    ) {
      return;
    }
    if (state.category === category) return;
    state.category = category;
    syncCategoryChips();
    render();
  });

  els.demosHideAll.addEventListener('click', () => {
    const group = currentGroup();
    if (group) hideAllDemosInGroup(group);
  });

  els.demosShowHidden.addEventListener('click', () => {
    const group = currentGroup();
    if (group) showDemosInGroup(group);
  });

  els.addForm.addEventListener('submit', submitAddForm);

  const onFormChange = (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (!els.duplicateNotice.hidden) hideDuplicateNotice();
    if (target.id === 'add-description') updateDescCounter();
    if (target.id === 'add-city-select' || target.id === 'add-city-new') clearFieldError('city');
    else if (target.name === 'category') clearFieldError('category');
    else if (target.id === 'add-consent') clearFieldError('consent');
    else if (target.id === 'add-address') clearFieldError('address');
    else if (target.id === 'add-who') clearFieldError('who');
    else if (target.id === 'add-description') clearFieldError('description');
    else if (target.id === 'add-contact') clearFieldError('contact');
    else if (target.id === 'add-needed-until') clearFieldError('neededUntil');
  };
  els.addForm.addEventListener('input', onFormChange);
  els.addForm.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.name === 'cityMode') {
      setCityMode(target.value);
      return;
    }
    onFormChange(event);
  });
}

function cacheElements() {
  const ids = [
    'theme-open',
    'theme-open-icon',
    'add-open',
    'favorites-open',
    'favorites-count',
    'addresses',
    'stat-total',
    'stat-cities',
    'cities-total',
    'offline-bar',
    'offline-retry',
    'hero-summary',
    'hero-summary-brief',
    'summary-needed',
    'summary-done',
    'summary-cities',
    'summary-categories',
    'city-search-side',
    'cities-side-list',
    'cities-side-empty',
    'city-select-mobile',
    'mobile-city-name',
    'mobile-city-meta',
    'city-heading',
    'city-meta',
    'my-city-news',
    'address-search',
    'address-search-clear',
    'search-scope',
    'sort-select',
    'category-filters',
    'note-filter',
    'results-info',
    'refresh-open',
    'share-list',
    'demos-hide-all',
    'demos-show-hidden',
    'cards',
    'empty-state',
    'empty-icon-use',
    'empty-title',
    'empty-text',
    'empty-action',
    'storage-note',
    'storage-note-text',
    'city-dialog',
    'city-search-sheet',
    'cities-sheet-list',
    'cities-sheet-empty',
    'city-sheet-add',
    'favorites-dialog',
    'favorites-search-field',
    'favorites-search',
    'favorites-search-clear',
    'favorites-share',
    'favorites-clear',
    'favorites-clear-confirm',
    'favorites-clear-text',
    'favorites-clear-cancel',
    'favorites-clear-apply',
    'favorites-list',
    'favorites-empty',
    'favorites-no-results',
    'favorites-search-reset',
    'my-data-open',
    'my-data-dialog',
    'my-data-counts',
    'my-data-download',
    'my-data-upload',
    'my-data-file',
    'my-data-confirm',
    'my-data-confirm-text',
    'my-data-cancel',
    'my-data-apply',
    'my-data-error',
    'report-dialog',
    'report-form',
    'report-address',
    'report-comment',
    'report-error',
    'report-submit',
    'err-report-reason',
    'note-dialog',
    'note-form',
    'note-target',
    'note-text',
    'note-counter',
    'note-delete',
    'note-save',
    'note-send',
    'note-send-message',
    'err-note-text',
    'image-dialog',
    'address-image-canvas',
    'image-download',
    'image-share',
    'image-error',
    'feedback-open',
    'feedback-dialog',
    'feedback-form',
    'feedback-message',
    'feedback-contact',
    'feedback-website',
    'feedback-counter',
    'feedback-error',
    'feedback-submit',
    'err-feedback-message',
    'err-feedback-contact',
    'print-open',
    'print-view',
    'route-dialog',
    'route-address',
    'route-list',
    'route-hint',
    'theme-dialog',
    'large-font-toggle',
    'add-dialog',
    'add-form',
    'form-error',
    'duplicate-notice',
    'duplicate-text',
    'duplicate-open',
    'duplicate-force',
    'city-existing-wrap',
    'city-new-wrap',
    'add-city-select',
    'add-city-new',
    'add-address',
    'add-who',
    'add-needed-until',
    'add-description',
    'desc-counter',
    'add-contact',
    'add-consent',
    'add-website',
    'add-submit',
    'toast',
    'scroll-top',
    'tpl-card',
  ];
  for (const id of ids) {
    const key = id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    els[key] = byId(id);
  }
  els.addresses = document.querySelector('.addresses');
  els.cityExistingRadio = els.addForm.querySelector('input[name="cityMode"][value="existing"]');
  els.cityNewRadio = els.addForm.querySelector('input[name="cityMode"][value="new"]');
}

function init() {
  cacheElements();
  pendingStartupView = readPendingView();
  state.hiddenDemos = readHiddenDemos();
  state.favorites = readFavorites();
  state.notes = readNotes();
  state.sort = readSortMode();
  state.myCity = readMyCity();
  state.offline = !navigator.onLine;
  initTheme();
  bindEvents();
  renderOfflineState();
  loadAddresses().then(() => recordSiteVisit());
  if (document.readyState === 'complete') registerServiceWorker();
  else window.addEventListener('load', registerServiceWorker, { once: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
