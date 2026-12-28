const CATEGORY_LABELS = Object.freeze({
  food: 'Продукты',
  clothing: 'Одежда',
  medicine: 'Лекарства',
  housing: 'Оплата жилья',
  other: 'Другое',
});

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

const PASSWORD_KEY = 'sadaka.admin.password';

const state = {
  password: '',
  addresses: [],
  query: '',
  pendingDelete: null,
  loading: false,
};

const els = {};

const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function byId(id) {
  return document.getElementById(id);
}

function plural(n, one, few, many) {
  const abs = Math.abs(Number(n)) || 0;
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function countAddresses(n) {
  return `${n} ${plural(n, 'адрес', 'адреса', 'адресов')}`;
}

function createIcon(href, className = 'icon icon--sm') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', href);
  svg.appendChild(use);
  return svg;
}

function readSession(key) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSession(key, value) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // sessionStorage может быть недоступен — просто не сохраняем
  }
}

function formatDate(value) {
  if (typeof value !== 'string' || !value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return dateFormatter.format(date);
}

function mapRow(row) {
  if (!row || typeof row !== 'object' || typeof row.id !== 'string') return null;
  return {
    id: row.id,
    city: String(row.city || '').trim(),
    address: String(row.address || '').trim(),
    who: String(row.who || '').trim(),
    category: CATEGORY_LABELS[row.category] ? row.category : 'other',
    description: String(row.description || '').trim(),
    contact: String(row.contact || '').trim(),
    isDemo: Boolean(row.is_demo),
    helpDone: Boolean(row.help_done),
    hidden: Boolean(row.hidden),
    createdAt: typeof row.created_at === 'string' ? row.created_at : '',
  };
}

function headers(extra = {}) {
  return {
    apikey: BACKEND.anonKey,
    Authorization: `Bearer ${BACKEND.anonKey}`,
    Accept: 'application/json',
    ...extra,
  };
}

async function callRpc(name, body) {
  const response = await fetch(`${BACKEND.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function fetchAddresses() {
  const response = await fetch(
    `${BACKEND.url}/rest/v1/addresses?select=*&order=created_at.desc`,
    { headers: headers(), cache: 'no-store' },
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Неожиданный ответ общей базы');
  return rows.map(mapRow).filter(Boolean);
}

/* ---------- Интерфейс ---------- */

function showView(view) {
  els.login.hidden = view !== 'login';
  els.panel.hidden = view !== 'panel';
}

function showLoginError(message) {
  els.loginError.textContent = message;
  els.loginError.hidden = !message;
}

function setBusy(button, busy, busyText, idleText) {
  button.disabled = busy;
  button.textContent = busy ? busyText : idleText;
}

let toastTimer = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove('is-visible');
  }, 3200);
}

function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
  document.documentElement.classList.add('modal-open');
}

function closeDialog(dialog) {
  if (dialog.open) dialog.close();
}

async function enterPanel() {
  showView('panel');
  els.password.value = '';
  showLoginError('');
  await loadAddresses();
}

function leavePanel(message) {
  state.password = '';
  state.addresses = [];
  state.pendingDelete = null;
  state.query = '';
  els.search.value = '';
  writeSession(PASSWORD_KEY, null);
  showView('login');
  els.loginForm.hidden = false;
  showLoginError('');
  if (message) showLoginError(message);
  els.password.focus();
}

async function loadAddresses() {
  state.loading = true;
  els.summary.textContent = 'Загрузка…';
  els.list.replaceChildren();
  els.list.hidden = false;
  els.empty.hidden = true;
  els.emptyAction.hidden = true;
  try {
    state.addresses = await fetchAddresses();
    state.loading = false;
    renderPanel();
  } catch (error) {
    console.error('Не удалось загрузить адреса:', error);
    state.loading = false;
    state.addresses = [];
    els.summary.textContent = '';
    els.list.hidden = true;
    els.resultsInfo.hidden = true;
    els.emptyTitle.textContent = 'Не удалось загрузить адреса';
    els.emptyText.textContent = 'Проверьте подключение к интернету и попробуйте ещё раз.';
    els.emptyAction.hidden = false;
    els.empty.hidden = false;
  }
}

function matchesQuery(item, query) {
  if (!query) return true;
  const haystack = [
    item.city,
    item.address,
    item.who,
    item.description,
    item.contact,
    CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other,
  ]
    .join(' ')
    .toLocaleLowerCase('ru-RU');
  return haystack.includes(query);
}

function renderPanel() {
  const all = Array.isArray(state.addresses) ? state.addresses : [];
  const query = state.query.trim().toLocaleLowerCase('ru-RU');
  const matching = all.filter((item) => matchesQuery(item, query));

  const cityCount = new Set(all.map((item) => item.city.toLocaleLowerCase('ru-RU'))).size;
  els.summary.textContent =
    all.length === 0
      ? 'Адресов пока нет'
      : `${countAddresses(all.length)} · ${cityCount} ${plural(cityCount, 'город или село', 'города или села', 'городов и сёл')}`;

  els.resultsInfo.hidden = !query;
  els.resultsInfo.textContent = query ? `Найдено: ${matching.length}` : '';

  els.list.replaceChildren();

  if (matching.length === 0) {
    els.list.hidden = true;
    if (all.length === 0) {
      els.emptyTitle.textContent = 'Адресов пока нет';
      els.emptyText.textContent = 'Когда на сайте появится первый адрес, он появится здесь.';
      els.emptyAction.hidden = true;
    } else {
      els.emptyTitle.textContent = 'Ничего не найдено';
      els.emptyText.textContent = 'Попробуйте изменить запрос.';
      els.emptyAction.hidden = true;
    }
    els.empty.hidden = false;
    return;
  }

  els.empty.hidden = true;
  els.list.hidden = false;
  const fragment = document.createDocumentFragment();
  for (const item of matching) fragment.appendChild(buildItem(item));
  els.list.appendChild(fragment);
}

function buildItem(item) {
  const article = document.createElement('article');
  article.className = 'admin-item';
  article.dataset.id = item.id;

  const top = document.createElement('div');
  top.className = 'admin-item-top';

  const info = document.createElement('div');
  const flags = document.createElement('div');
  flags.className = 'admin-item-flags';

  const category = document.createElement('span');
  category.className = 'badge-category';
  const categoryText = document.createElement('span');
  categoryText.textContent = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
  category.appendChild(categoryText);
  flags.appendChild(category);

  const city = document.createElement('span');
  city.className = 'admin-flag';
  city.textContent = item.city;
  flags.appendChild(city);

  if (item.helpDone) {
    const done = document.createElement('span');
    done.className = 'admin-flag';
    done.textContent = 'Помощь оказана';
    flags.appendChild(done);
  }
  if (item.hidden) {
    const hidden = document.createElement('span');
    hidden.className = 'admin-flag';
    hidden.textContent = 'Скрыт до проверки';
    flags.appendChild(hidden);
  }

  const title = document.createElement('h2');
  title.textContent = item.who;
  info.append(flags, title);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'button button--outline button--sm admin-delete';
  remove.textContent = 'Удалить';
  remove.addEventListener('click', () => askDelete(item));

  top.append(info, remove);

  const address = document.createElement('p');
  address.className = 'admin-item-address';
  address.textContent = `${item.city}, ${item.address}`;

  const description = document.createElement('p');
  description.textContent = item.description;

  article.append(top, address, description);

  if (item.contact) {
    const contact = document.createElement('p');
    contact.textContent = `Контакт: ${item.contact}`;
    article.appendChild(contact);
  }

  const date = formatDate(item.createdAt);
  if (date) {
    const created = document.createElement('p');
    created.className = 'admin-date';
    created.textContent = `Добавлен: ${date}`;
    article.appendChild(created);
  }

  return article;
}

function askDelete(item) {
  state.pendingDelete = item;
  els.deleteAddress.textContent = `${item.city}, ${item.address} — ${item.who}`;
  openDialog(els.deleteDialog);
  els.deleteConfirm.focus({ preventScroll: true });
}

async function confirmDelete() {
  const item = state.pendingDelete;
  if (!item) return;
  setBusy(els.deleteConfirm, true, 'Удаляем…', 'Удалить адрес');
  try {
    const result = await callRpc('admin_delete_address', {
      p_password: state.password,
      p_address_id: item.id,
    });
    if (result !== true) {
      const stillValid = await callRpc('admin_check_password', { p_password: state.password });
      if (stillValid !== true) {
        closeDialog(els.deleteDialog);
        leavePanel('Сессия устарела — войдите заново.');
        return;
      }
    }
    state.addresses = state.addresses.filter((address) => address.id !== item.id);
    state.pendingDelete = null;
    closeDialog(els.deleteDialog);
    renderPanel();
    showToast('Адрес удалён');
  } catch (error) {
    console.error('Не удалось удалить адрес:', error);
    showToast('Не удалось удалить адрес. Попробуйте ещё раз.');
  } finally {
    setBusy(els.deleteConfirm, false, 'Удаляем…', 'Удалить адрес');
  }
}

async function handleLogin(event) {
  event.preventDefault();
  const password = els.password.value.trim();
  if (!password) {
    showLoginError('Введите пароль.');
    els.password.focus();
    return;
  }
  showLoginError('');
  setBusy(els.loginSubmit, true, 'Проверяем…', 'Войти');
  try {
    const ok = await callRpc('admin_check_password', { p_password: password });
    if (ok !== true) {
      showLoginError('Неверный пароль.');
      els.password.focus();
      els.password.select();
      return;
    }
    state.password = password;
    writeSession(PASSWORD_KEY, password);
    await enterPanel();
  } catch (error) {
    console.error('Не удалось проверить пароль:', error);
    showLoginError('Не удалось проверить пароль. Проверьте подключение и попробуйте ещё раз.');
  } finally {
    setBusy(els.loginSubmit, false, 'Проверяем…', 'Войти');
  }
}

function togglePassword() {
  const visible = els.password.type === 'text';
  els.password.type = visible ? 'password' : 'text';
  els.toggle.setAttribute('aria-pressed', visible ? 'false' : 'true');
  els.toggle.textContent = visible ? 'Показать' : 'Скрыть';
  els.password.focus({ preventScroll: true });
}

function bindEvents() {
  els.loginForm.addEventListener('submit', handleLogin);
  els.toggle.addEventListener('click', togglePassword);
  els.logout.addEventListener('click', () => leavePanel());
  els.refresh.addEventListener('click', () => loadAddresses());
  els.emptyAction.addEventListener('click', () => loadAddresses());
  els.deleteConfirm.addEventListener('click', confirmDelete);

  els.search.addEventListener('input', () => {
    state.query = els.search.value;
    renderPanel();
  });

  for (const dialog of [els.deleteDialog]) {
    dialog.addEventListener('close', () => {
      if (!document.querySelector('dialog[open]')) {
        document.documentElement.classList.remove('modal-open');
      }
      if (dialog === els.deleteDialog) state.pendingDelete = null;
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-close-dialog]') : null;
    if (!target) return;
    const dialog = target.closest('dialog');
    if (dialog) dialog.close();
  });
}

function cacheElements() {
  els.login = byId('admin-login');
  els.panel = byId('admin-panel');
  els.loginForm = byId('admin-login-form');
  els.password = byId('admin-password');
  els.toggle = byId('admin-password-toggle');
  els.loginError = byId('admin-login-error');
  els.loginSubmit = byId('admin-login-submit');
  els.unavailable = byId('admin-unavailable');
  els.summary = byId('admin-summary');
  els.search = byId('admin-search');
  els.resultsInfo = byId('admin-results-info');
  els.refresh = byId('admin-refresh');
  els.list = byId('admin-list');
  els.empty = byId('admin-empty');
  els.emptyTitle = byId('admin-empty-title');
  els.emptyText = byId('admin-empty-text');
  els.emptyAction = byId('admin-empty-action');
  els.logout = byId('admin-logout');
  els.deleteDialog = byId('delete-dialog');
  els.deleteAddress = byId('delete-address');
  els.deleteConfirm = byId('delete-confirm');
  els.toast = byId('toast');
}

async function init() {
  cacheElements();
  bindEvents();

  if (BACKEND.type !== 'supabase') {
    showView('login');
    els.unavailable.hidden = false;
    els.loginForm.hidden = true;
    return;
  }

  const saved = readSession(PASSWORD_KEY);
  if (saved) {
    try {
      const ok = await callRpc('admin_check_password', { p_password: saved });
      if (ok === true) {
        state.password = saved;
        await enterPanel();
        return;
      }
    } catch (error) {
      console.error('Не удалось проверить сохранённую сессию:', error);
    }
    writeSession(PASSWORD_KEY, null);
  }

  showView('login');
  els.password.focus({ preventScroll: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
