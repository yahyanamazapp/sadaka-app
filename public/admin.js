const CATEGORY_LABELS = Object.freeze({
  food: 'Продукты',
  clothing: 'Одежда',
  medicine: 'Лекарства',
  housing: 'Оплата жилья',
  other: 'Другое',
});

const REASON_LABELS = Object.freeze({
  not_exists: 'Адрес не существует',
  already_done: 'Помощь уже оказана',
  spam: 'Спам или ошибка',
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
const VISITS_PERIOD_KEY = 'sadaka.admin.visitsPeriod';
const VISIT_PERIODS = Object.freeze([7, 14, 30]);
const DEFAULT_VISITS_PERIOD = 14;

const state = {
  password: '',
  addresses: [],
  reports: null,
  reportsLoaded: false,
  reportsLoading: false,
  reportsError: false,
  archive: null,
  archiveLoaded: false,
  archiveLoading: false,
  archiveError: false,
  feedback: null,
  feedbackLoaded: false,
  feedbackLoading: false,
  feedbackError: false,
  stats: null,
  statsLoading: false,
  statsError: false,
  visits: null,
  visitsLoading: false,
  visitsError: false,
  visitsPeriod: DEFAULT_VISITS_PERIOD,
  backupData: null,
  onlyStale: false,
  tab: 'addresses',
  query: '',
  reportsQuery: '',
  pendingDelete: null,
  editingItem: null,
  materials: { format: 'poster', city: '' },
  settlements: null,
  settlementsLoading: false,
};

const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const SOON_ARCHIVE_AFTER_MS = 45 * 24 * 60 * 60 * 1000;

const els = {};

const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const shortDateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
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

function normalizeVisitsPeriod(value) {
  const period = Number(value);
  return VISIT_PERIODS.includes(period) ? period : DEFAULT_VISITS_PERIOD;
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

function formatShortDate(value) {
  if (typeof value !== 'string' || !value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return shortDateFormatter.format(date);
}

function isStaleAddress(item) {
  const reference = item.confirmedAt || item.createdAt;
  if (!reference) return false;
  const time = new Date(reference).getTime();
  if (Number.isNaN(time)) return false;
  return Date.now() - time > STALE_AFTER_MS;
}

function formatDateOnly(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return '';
  return `${match[3]}.${match[2]}.${match[1]}`;
}

function todayDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function isNeededExpired(item) {
  const value = typeof item.neededUntil === 'string' ? item.neededUntil : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return value < todayDateString();
}

function isSoonArchive(item) {
  if (item.helpDone) return false;
  const reference = item.confirmedAt || item.createdAt;
  if (!reference) return false;
  const time = new Date(reference).getTime();
  if (Number.isNaN(time)) return false;
  return Date.now() - time >= SOON_ARCHIVE_AFTER_MS;
}

function countMessages(n) {
  return `${n} ${plural(n, 'сообщение', 'сообщения', 'сообщений')}`;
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
    neededUntil: typeof row.needed_until === 'string' ? row.needed_until : '',
    confirmedAt: typeof row.confirmed_at === 'string' ? row.confirmed_at : '',
    verifiedAt: typeof row.verified_at === 'string' ? row.verified_at : '',
    createdAt: typeof row.created_at === 'string' ? row.created_at : '',
  };
}

function mapArchiveRow(row) {
  const base = mapReportRow(row);
  if (!base) return null;
  return {
    ...base,
    autoArchived: Boolean(row.auto_archived),
    deletedAt: typeof row.deleted_at === 'string' ? row.deleted_at : '',
  };
}

function mapReportRow(row) {
  const base = mapRow(row);
  if (!base) return null;
  const reports = Array.isArray(row.reports)
    ? row.reports
        .filter((report) => report && typeof report === 'object')
        .map((report) => ({
          reason: REASON_LABELS[report.reason] ? report.reason : 'other',
          comment: String(report.comment || '').trim(),
          createdAt: typeof report.created_at === 'string' ? report.created_at : '',
        }))
    : [];
  return { ...base, reports };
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
  state.visitsPeriod = normalizeVisitsPeriod(readSession(VISITS_PERIOD_KEY));
  showView('panel');
  els.password.value = '';
  showLoginError('');
  updateFeedbackCount();
  updateReportsCount();
  await runAutoArchive();
  await loadAddresses();
  loadFeedback({ background: true });
  if (!state.reportsLoaded && !state.reportsLoading) loadReports({ background: true });
}

async function runAutoArchive() {
  try {
    const archived = await callRpc('archive_stale_addresses', {});
    if (typeof archived === 'number' && archived > 0) {
      showToast(`В архив автоматически перенесено: ${archived}`);
    }
  } catch (error) {
    console.warn('Не удалось выполнить автоархивацию:', error);
  }
}

function resetTab() {
  state.tab = 'addresses';
  state.reports = null;
  state.reportsLoaded = false;
  state.reportsLoading = false;
  state.reportsError = false;
  state.archive = null;
  state.archiveLoaded = false;
  state.archiveLoading = false;
  state.archiveError = false;
  state.feedback = null;
  state.feedbackLoaded = false;
  state.feedbackLoading = false;
  state.feedbackError = false;
  state.stats = null;
  state.statsLoading = false;
  state.statsError = false;
  state.visits = null;
  state.visitsLoading = false;
  state.visitsError = false;
  state.visitsPeriod = DEFAULT_VISITS_PERIOD;
  state.backupData = null;
  state.onlyStale = false;
  state.reportsQuery = '';
  state.materials = { format: 'poster', city: '' };
  const radio = els.tabs.querySelector('input[name="adminTab"][value="addresses"]');
  if (radio) radio.checked = true;
  els.toolbar.hidden = false;
  els.search.placeholder = 'Поиск по городу, адресу или описанию';
  els.search.setAttribute('aria-label', 'Поиск по адресам');
  els.search.value = state.query;
  els.exportButton.hidden = false;
  els.backupButton.hidden = false;
  els.staleFilter.hidden = false;
  els.metrikaLink.hidden = true;
  els.staleFilter.setAttribute('aria-pressed', 'false');
  els.list.className = 'admin-list';
  els.title.textContent = 'Адреса';
  els.resultsInfo.hidden = true;
  updateFeedbackCount();
  updateReportsCount();
}

function leavePanel(message) {
  state.password = '';
  state.addresses = [];
  state.query = '';
  state.reportsQuery = '';
  state.pendingDelete = null;
  state.editingItem = null;
  els.search.value = '';
  writeSession(PASSWORD_KEY, null);
  writeSession(VISITS_PERIOD_KEY, null);
  resetTab();
  showView('login');
  els.loginForm.hidden = false;
  showLoginError('');
  if (message) showLoginError(message);
  els.password.focus();
}

function loadCurrent() {
  if (state.tab === 'reports') loadReports();
  else if (state.tab === 'deleted') loadArchive();
  else if (state.tab === 'feedback') loadFeedback();
  else if (state.tab === 'stats') loadStats();
  else if (state.tab === 'visits') loadVisits();
  else if (state.tab === 'materials') renderPanel();
  else loadAddresses();
}

async function loadAddresses() {
  state.reportsLoaded = false;
  els.summary.textContent = 'Загрузка…';
  els.list.replaceChildren();
  els.list.hidden = false;
  els.empty.hidden = true;
  els.emptyAction.hidden = true;
  try {
    state.addresses = await fetchAddresses();
    renderPanel();
  } catch (error) {
    console.error('Не удалось загрузить адреса:', error);
    state.addresses = [];
    if (state.tab === 'reports') {
      loadReports();
      return;
    }
    els.summary.textContent = '';
    els.list.hidden = true;
    els.resultsInfo.hidden = true;
    els.emptyTitle.textContent = 'Не удалось загрузить адреса';
    els.emptyText.textContent = 'Проверьте подключение к интернету и попробуйте ещё раз.';
    els.emptyAction.textContent = 'Повторить';
    els.emptyAction.hidden = false;
    els.empty.hidden = false;
  }
}

async function loadReports({ background = false } = {}) {
  state.reportsLoading = true;
  state.reportsError = false;
  if (!background && state.tab === 'reports') {
    els.summary.textContent = 'Загрузка…';
    els.list.replaceChildren();
    els.list.hidden = false;
    els.empty.hidden = true;
    els.emptyAction.hidden = true;
    els.resultsInfo.hidden = true;
  }
  try {
    const result = await callRpc('admin_list_reports', { p_password: state.password });
    if (result === null) {
      state.reportsLoading = false;
      leavePanel('Сессия устарела — войдите заново.');
      return;
    }
    if (!Array.isArray(result)) throw new Error('Неожиданный ответ общей базы');
    state.reports = result.map(mapReportRow).filter(Boolean);
    state.reportsLoaded = true;
    state.reportsError = false;
    state.reportsLoading = false;
    updateReportsCount();
    if (state.tab === 'reports') renderPanel();
  } catch (error) {
    state.reportsLoading = false;
    state.reportsError = true;
    if (background) console.warn('Не удалось загрузить жалобы:', error);
    else console.error('Не удалось загрузить жалобы:', error);
    if (state.tab === 'reports') renderPanel();
  }
}

async function loadArchive() {
  state.archiveLoading = true;
  state.archiveError = false;
  els.summary.textContent = 'Загрузка…';
  els.list.replaceChildren();
  els.list.hidden = false;
  els.empty.hidden = true;
  els.emptyAction.hidden = true;
  els.resultsInfo.hidden = true;
  try {
    const result = await callRpc('admin_list_archive', { p_password: state.password });
    if (result === null) {
      state.archiveLoading = false;
      leavePanel('Сессия устарела — войдите заново.');
      return;
    }
    if (!Array.isArray(result)) throw new Error('Неожиданный ответ общей базы');
    state.archive = result.map(mapArchiveRow).filter(Boolean);
    state.archiveLoaded = true;
    state.archiveError = false;
    state.archiveLoading = false;
    if (state.tab === 'deleted') renderPanel();
  } catch (error) {
    console.error('Не удалось загрузить удалённые адреса:', error);
    state.archiveLoading = false;
    state.archiveError = true;
    if (state.tab === 'deleted') renderPanel();
  }
}

function setTab(tab) {
  if (!['addresses', 'reports', 'deleted', 'feedback', 'stats', 'visits', 'materials'].includes(tab)) return;
  state.tab = tab;
  const radio = els.tabs.querySelector(`input[name="adminTab"][value="${tab}"]`);
  if (radio) radio.checked = true;
  const addressesTab = tab === 'addresses';
  const reportsTab = tab === 'reports';
  els.toolbar.hidden = !addressesTab && !reportsTab;
  els.search.placeholder = reportsTab
    ? 'Поиск по городу, адресу, кто нуждается, причине или комментарию'
    : 'Поиск по городу, адресу или описанию';
  els.search.setAttribute('aria-label', reportsTab ? 'Поиск по жалобам' : 'Поиск по адресам');
  if (reportsTab) els.search.value = state.reportsQuery;
  else if (addressesTab) els.search.value = state.query;
  els.exportButton.hidden = !addressesTab;
  els.backupButton.hidden = !addressesTab;
  els.staleFilter.hidden = !addressesTab;
  els.metrikaLink.hidden = tab !== 'visits';
  els.list.className =
    tab === 'addresses'
      ? 'admin-list'
      : tab === 'stats' || tab === 'visits'
        ? 'admin-list admin-stats'
        : tab === 'materials'
          ? 'admin-list admin-materials'
          : 'admin-list admin-list--reports';
  els.title.textContent =
    tab === 'reports'
      ? 'Жалобы'
      : tab === 'deleted'
        ? 'Удалённые'
        : tab === 'feedback'
          ? 'Сообщения'
          : tab === 'stats'
            ? 'Сводка'
            : tab === 'visits'
              ? 'Посещения'
              : tab === 'materials'
                ? 'Материалы'
                : 'Адреса';
  els.resultsInfo.hidden = true;
  if (tab === 'materials') {
    renderPanel();
    ensureSettlements();
    return;
  }
  if (tab === 'reports' && !state.reportsLoaded) {
    if (state.reportsLoading) renderPanel();
    else loadReports();
    return;
  }
  if (tab === 'deleted' && !state.archiveLoaded) {
    loadArchive();
    return;
  }
  if (tab === 'feedback' && !state.feedbackLoaded) {
    loadFeedback();
    return;
  }
  if (tab === 'stats' && !state.stats) {
    loadStats();
    return;
  }
  if (tab === 'visits' && !state.visits) {
    loadVisits();
    return;
  }
  renderPanel();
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

function matchesReportQuery(item, query) {
  if (!query) return true;
  const reportText = (Array.isArray(item.reports) ? item.reports : []).map((report) => {
    const reason = REASON_LABELS[report.reason] || REASON_LABELS.other;
    return `${reason} ${report.comment || ''}`;
  });
  const haystack = [item.city, item.address, item.who, ...reportText]
    .join(' ')
    .toLocaleLowerCase('ru-RU');
  return haystack.includes(query);
}

function resetReportsSearch() {
  state.reportsQuery = '';
  els.search.value = '';
  renderPanel();
  els.search.focus({ preventScroll: true });
}

function filteredAddresses() {
  const all = Array.isArray(state.addresses) ? state.addresses : [];
  const query = state.query.trim().toLocaleLowerCase('ru-RU');
  return all.filter((item) => {
    if (state.onlyStale && !isStaleAddress(item)) return false;
    return matchesQuery(item, query);
  });
}

function renderPanel() {
  if (state.tab === 'reports') renderReports();
  else if (state.tab === 'deleted') renderDeleted();
  else if (state.tab === 'feedback') renderFeedback();
  else if (state.tab === 'stats') renderStats();
  else if (state.tab === 'visits') renderVisits();
  else if (state.tab === 'materials') renderMaterials();
  else renderAddresses();
}

function renderAddresses() {
  const all = Array.isArray(state.addresses) ? state.addresses : [];
  const query = state.query.trim().toLocaleLowerCase('ru-RU');
  const matching = filteredAddresses();
  const filterActive = Boolean(query) || state.onlyStale;

  const cityCount = new Set(all.map((item) => item.city.toLocaleLowerCase('ru-RU'))).size;
  els.summary.textContent =
    all.length === 0
      ? 'Адресов пока нет'
      : `${countAddresses(all.length)} · ${cityCount} ${plural(cityCount, 'город или село', 'города или села', 'городов и сёл')}`;

  els.resultsInfo.hidden = !filterActive;
  els.resultsInfo.textContent = filterActive ? `Найдено: ${matching.length}` : '';

  els.list.replaceChildren();

  if (matching.length === 0) {
    els.list.hidden = true;
    if (all.length === 0) {
      els.emptyTitle.textContent = 'Адресов пока нет';
      els.emptyText.textContent = 'Когда на сайте появится первый адрес, он появится здесь.';
    } else if (state.onlyStale && !query) {
      els.emptyTitle.textContent = 'Давно не подтверждённых нет';
      els.emptyText.textContent = 'Все адреса подтверждали за последние 30 дней.';
    } else {
      els.emptyTitle.textContent = 'Ничего не найдено';
      els.emptyText.textContent = 'Попробуйте изменить запрос.';
    }
    els.emptyAction.hidden = true;
    els.empty.hidden = false;
    return;
  }

  els.empty.hidden = true;
  els.list.hidden = false;
  const fragment = document.createDocumentFragment();
  for (const item of matching) fragment.appendChild(buildItem(item));
  els.list.appendChild(fragment);
}

function renderReports() {
  if (state.reportsLoading) {
    els.summary.textContent = 'Загрузка…';
    els.list.replaceChildren();
    els.list.hidden = false;
    els.empty.hidden = true;
    return;
  }

  if (state.reportsError || !Array.isArray(state.reports)) {
    els.summary.textContent = '';
    els.list.replaceChildren();
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Не удалось загрузить жалобы';
    els.emptyText.textContent = 'Проверьте подключение к интернету и попробуйте ещё раз.';
    els.emptyAction.textContent = 'Повторить';
    els.emptyAction.hidden = false;
    els.empty.hidden = false;
    return;
  }

  const reports = state.reports;
  const query = state.reportsQuery.trim().toLocaleLowerCase('ru-RU');
  const matching = query ? reports.filter((item) => matchesReportQuery(item, query)) : reports;
  els.summary.textContent =
    reports.length === 0
      ? 'Нет адресов на проверке'
      : `${countAddresses(matching.length)} на проверке`;
  els.list.replaceChildren();

  if (reports.length === 0) {
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Жалоб нет';
    els.emptyText.textContent = 'Когда посетители пожалуются на адрес, он появится здесь.';
    els.emptyAction.hidden = true;
    els.empty.hidden = false;
    return;
  }

  if (matching.length === 0) {
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Ничего не найдено';
    els.emptyText.textContent = 'Попробуйте изменить запрос.';
    els.emptyAction.textContent = 'Сбросить поиск';
    els.emptyAction.hidden = false;
    els.empty.hidden = false;
    return;
  }

  els.empty.hidden = true;
  els.emptyAction.hidden = true;
  els.list.hidden = false;
  const fragment = document.createDocumentFragment();
  for (const item of matching) fragment.appendChild(buildReportItem(item));
  els.list.appendChild(fragment);
}

function renderDeleted() {
  if (state.archiveLoading) {
    els.summary.textContent = 'Загрузка…';
    els.list.replaceChildren();
    els.list.hidden = false;
    els.empty.hidden = true;
    return;
  }

  if (state.archiveError || !Array.isArray(state.archive)) {
    els.summary.textContent = '';
    els.list.replaceChildren();
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Не удалось загрузить удалённые адреса';
    els.emptyText.textContent = 'Проверьте подключение к интернету и попробуйте ещё раз.';
    els.emptyAction.textContent = 'Повторить';
    els.emptyAction.hidden = false;
    els.empty.hidden = false;
    return;
  }

  const archive = state.archive;
  els.summary.textContent =
    archive.length === 0
      ? 'Удалённых адресов нет'
      : `${countAddresses(archive.length)} в корзине`;
  els.list.replaceChildren();

  if (archive.length === 0) {
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Удалённых адресов нет';
    els.emptyText.textContent =
      'Удалённые адреса хранятся здесь 30 дней — их можно восстановить.';
    els.emptyAction.hidden = true;
    els.empty.hidden = false;
    return;
  }

  els.empty.hidden = true;
  els.list.hidden = false;
  const fragment = document.createDocumentFragment();
  for (const item of archive) fragment.appendChild(buildDeletedItem(item));
  els.list.appendChild(fragment);
}

function updateFeedbackCount() {
  const items = Array.isArray(state.feedback) ? state.feedback : [];
  const newCount = items.filter((item) => item.status === 'new').length;
  els.feedbackCount.hidden = newCount === 0;
  els.feedbackCount.textContent = newCount > 0 ? String(newCount) : '';
}

function updateReportsCount() {
  const count = Array.isArray(state.reports) ? state.reports.length : 0;
  els.reportsCount.hidden = count === 0;
  els.reportsCount.textContent = count > 0 ? String(count) : '';
}

function mapFeedbackRow(row) {
  if (!row || typeof row !== 'object' || typeof row.id !== 'string') return null;
  return {
    id: row.id,
    message: String(row.message || '').trim(),
    contact: String(row.contact || '').trim(),
    status: row.status === 'done' ? 'done' : 'new',
    createdAt: typeof row.created_at === 'string' ? row.created_at : '',
  };
}

async function loadFeedback({ background = false } = {}) {
  state.feedbackLoading = true;
  state.feedbackError = false;
  if (!background && state.tab === 'feedback') {
    els.summary.textContent = 'Загрузка…';
    els.list.replaceChildren();
    els.list.hidden = false;
    els.empty.hidden = true;
    els.emptyAction.hidden = true;
    els.resultsInfo.hidden = true;
  }
  try {
    const result = await callRpc('admin_list_feedback', { p_password: state.password });
    if (result === null) {
      state.feedbackLoading = false;
      leavePanel('Сессия устарела — войдите заново.');
      return;
    }
    if (!Array.isArray(result)) throw new Error('Неожиданный ответ общей базы');
    state.feedback = result
      .map(mapFeedbackRow)
      .filter(Boolean)
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'new' ? -1 : 1;
        return String(b.createdAt).localeCompare(String(a.createdAt));
      });
    state.feedbackLoaded = true;
    state.feedbackError = false;
    state.feedbackLoading = false;
    updateFeedbackCount();
    if (state.tab === 'feedback') renderPanel();
  } catch (error) {
    state.feedbackLoading = false;
    state.feedbackError = true;
    if (background) {
      console.warn('Не удалось загрузить сообщения:', error);
      return;
    }
    console.error('Не удалось загрузить сообщения:', error);
    if (state.tab === 'feedback') renderPanel();
  }
}

function renderFeedback() {
  if (state.feedbackLoading) {
    els.summary.textContent = 'Загрузка…';
    els.list.replaceChildren();
    els.list.hidden = false;
    els.empty.hidden = true;
    return;
  }

  if (state.feedbackError || !Array.isArray(state.feedback)) {
    els.summary.textContent = '';
    els.list.replaceChildren();
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Не удалось загрузить сообщения';
    els.emptyText.textContent = 'Проверьте подключение к интернету и попробуйте ещё раз.';
    els.emptyAction.textContent = 'Повторить';
    els.emptyAction.hidden = false;
    els.empty.hidden = false;
    return;
  }

  const items = state.feedback;
  const newCount = items.filter((item) => item.status === 'new').length;
  els.summary.textContent =
    items.length === 0
      ? 'Сообщений нет'
      : `${countMessages(items.length)} · новых: ${newCount}`;
  els.list.replaceChildren();

  if (items.length === 0) {
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Сообщений нет';
    els.emptyText.textContent = 'Когда посетители напишут администратору, сообщения появятся здесь.';
    els.emptyAction.hidden = true;
    els.empty.hidden = false;
    return;
  }

  els.empty.hidden = true;
  els.list.hidden = false;
  const fragment = document.createDocumentFragment();
  for (const item of items) fragment.appendChild(buildFeedbackItem(item));
  els.list.appendChild(fragment);
}

function buildFeedbackItem(item) {
  const article = document.createElement('article');
  article.className = 'admin-item admin-feedback-item';
  article.dataset.id = item.id;

  const top = document.createElement('div');
  top.className = 'admin-item-flags';
  const status = document.createElement('span');
  status.className = item.status === 'new' ? 'admin-flag admin-flag--new' : 'admin-flag';
  status.textContent = item.status === 'new' ? 'Новое' : 'Обработано';
  top.appendChild(status);
  const date = formatDate(item.createdAt);
  if (date) {
    const dateEl = document.createElement('span');
    dateEl.className = 'admin-date';
    dateEl.textContent = date;
    top.appendChild(dateEl);
  }
  article.appendChild(top);

  const message = document.createElement('p');
  message.className = 'admin-feedback-message';
  message.textContent = item.message;
  article.appendChild(message);

  if (item.contact) {
    const contact = document.createElement('p');
    contact.className = 'admin-item-address';
    contact.textContent = `Контакт: ${item.contact}`;
    article.appendChild(contact);
  }

  const actions = document.createElement('div');
  actions.className = 'admin-item-actions';
  actions.appendChild(
    makeButton(
      item.status === 'new' ? 'Отметить обработанным' : 'Вернуть в новые',
      'button button--outline button--sm',
      () => toggleFeedbackStatus(item),
    ),
  );
  actions.appendChild(
    makeButton('Удалить', 'button button--outline button--sm admin-delete', () => askDeleteFeedback(item)),
  );
  article.appendChild(actions);

  return article;
}

async function toggleFeedbackStatus(item) {
  const next = item.status === 'new' ? 'done' : 'new';
  try {
    const result = await callRpc('admin_set_feedback_status', {
      p_password: state.password,
      p_feedback_id: item.id,
      p_status: next,
    });
    if (result !== true) {
      const stillValid = await callRpc('admin_check_password', { p_password: state.password });
      if (stillValid !== true) {
        leavePanel('Сессия устарела — войдите заново.');
        return;
      }
      showToast('Не удалось изменить статус сообщения. Попробуйте ещё раз.');
      return;
    }
    item.status = next;
    renderPanel();
    updateFeedbackCount();
    showToast(next === 'done' ? 'Отмечено обработанным' : 'Возвращено в новые');
  } catch (error) {
    console.error('Не удалось изменить статус сообщения:', error);
    showToast('Не удалось изменить статус сообщения. Попробуйте ещё раз.');
  }
}

function askDeleteFeedback(item) {
  state.pendingDelete = { item, kind: 'feedback' };
  els.deleteTitle.textContent = 'Удалить сообщение?';
  const preview = item.message.length > 120 ? `${item.message.slice(0, 120)}…` : item.message;
  els.deleteAddress.textContent = preview;
  els.deleteConfirm.textContent = 'Удалить';
  els.deleteHint.textContent = 'Сообщение будет удалено навсегда.';
  openDialog(els.deleteDialog);
  els.deleteConfirm.focus({ preventScroll: true });
}

/* ---------- Сводка ---------- */

async function loadStats() {
  state.statsLoading = true;
  state.statsError = false;
  els.summary.textContent = 'Загрузка…';
  els.list.replaceChildren();
  els.list.hidden = false;
  els.empty.hidden = true;
  els.emptyAction.hidden = true;
  els.resultsInfo.hidden = true;
  try {
    const result = await callRpc('admin_stats', { p_password: state.password });
    if (result === null) {
      state.statsLoading = false;
      leavePanel('Сессия устарела — войдите заново.');
      return;
    }
    if (!result || typeof result !== 'object') throw new Error('Неожиданный ответ общей базы');
    state.stats = result;
    state.statsLoading = false;
    state.statsError = false;
    if (state.tab === 'stats') renderPanel();
  } catch (error) {
    console.error('Не удалось загрузить сводку:', error);
    state.statsLoading = false;
    state.statsError = true;
    if (state.tab === 'stats') renderPanel();
  }
}

function renderStats() {
  if (state.statsLoading) {
    els.summary.textContent = 'Загрузка…';
    els.list.replaceChildren();
    els.list.hidden = false;
    els.empty.hidden = true;
    return;
  }

  if (state.statsError || !state.stats) {
    els.summary.textContent = '';
    els.list.replaceChildren();
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Не удалось загрузить сводку';
    els.emptyText.textContent = 'Проверьте подключение к интернету и попробуйте ещё раз.';
    els.emptyAction.textContent = 'Повторить';
    els.emptyAction.hidden = false;
    els.empty.hidden = false;
    return;
  }

  const stats = state.stats;
  const total = Number(stats.total) || 0;
  const waiting = Number(stats.waiting) || 0;
  els.summary.textContent = `Всего адресов: ${total} · ждут помощи: ${waiting}`;
  els.list.replaceChildren();

  if (total === 0) {
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Пока нет данных для сводки';
    els.emptyText.textContent = 'Когда на сайте появятся адреса, здесь появится график.';
    els.emptyAction.hidden = true;
    els.empty.hidden = false;
    return;
  }

  els.empty.hidden = true;
  els.list.hidden = false;
  els.list.appendChild(buildStatsView(stats));
}

function buildStatsView(stats) {
  const container = document.createElement('div');
  container.className = 'admin-stats-grid';

  const weeks = (Array.isArray(stats.weeks) ? stats.weeks : []).slice(-8);
  const maxNew = Math.max(1, ...weeks.map((week) => Number(week.new) || 0));

  const chartCard = document.createElement('section');
  chartCard.className = 'admin-stats-card';
  const chartTitle = document.createElement('h2');
  chartTitle.className = 'admin-stats-title';
  chartTitle.textContent = 'Новые адреса по неделям';
  chartCard.appendChild(chartTitle);

  const chart = document.createElement('div');
  chart.className = 'admin-chart';
  chart.setAttribute('role', 'img');
  chart.setAttribute('aria-label', 'График новых адресов за последние 8 недель');

  let totalNew = 0;
  let totalConfirmed = 0;
  let totalHelped = 0;
  for (const week of weeks) {
    const newCount = Number(week.new) || 0;
    const confirmed = Number(week.confirmed) || 0;
    const helped = Number(week.helped) || 0;
    totalNew += newCount;
    totalConfirmed += confirmed;
    totalHelped += helped;

    const col = document.createElement('div');
    col.className = 'admin-chart-col';
    const label = `${formatDateOnly(week.start)} · Новые: ${newCount} · Подтверждены: ${confirmed} · Помощь оказана: ${helped}`;
    col.title = label;
    col.setAttribute('aria-label', label);

    const value = document.createElement('span');
    value.className = 'admin-chart-value';
    value.textContent = String(newCount);

    const barWrap = document.createElement('div');
    barWrap.className = 'admin-chart-bar-wrap';
    const bar = document.createElement('div');
    bar.className = 'admin-chart-bar';
    bar.style.height = `${Math.max(4, Math.round((newCount / maxNew) * 100))}%`;
    barWrap.appendChild(bar);

    const date = document.createElement('span');
    date.className = 'admin-chart-date';
    date.textContent = formatDateOnly(week.start).slice(0, 5);

    col.append(value, barWrap, date);
    chart.appendChild(col);
  }
  chartCard.appendChild(chart);

  const legend = document.createElement('p');
  legend.className = 'admin-chart-legend';
  legend.textContent = 'Новые · Подтверждены · Помощь оказана';
  chartCard.appendChild(legend);

  const totals = document.createElement('p');
  totals.className = 'admin-stats-total';
  totals.textContent = `За 8 недель: новые ${totalNew} · подтверждены ${totalConfirmed} · помощь оказана ${totalHelped}`;
  chartCard.appendChild(totals);
  container.appendChild(chartCard);

  const categories = stats.categories && typeof stats.categories === 'object' ? stats.categories : {};
  const categoriesCard = document.createElement('section');
  categoriesCard.className = 'admin-stats-card';
  const categoriesTitle = document.createElement('h2');
  categoriesTitle.className = 'admin-stats-title';
  categoriesTitle.textContent = 'По типам помощи';
  categoriesCard.appendChild(categoriesTitle);
  const categoriesList = document.createElement('ul');
  categoriesList.className = 'admin-stats-list';
  for (const key of Object.keys(CATEGORY_LABELS)) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = CATEGORY_LABELS[key];
    const count = document.createElement('span');
    count.textContent = String(Number(categories[key]) || 0);
    li.append(name, count);
    categoriesList.appendChild(li);
  }
  categoriesCard.appendChild(categoriesList);
  container.appendChild(categoriesCard);

  const cities = Array.isArray(stats.cities) ? stats.cities.slice(0, 5) : [];
  if (cities.length > 0) {
    const citiesCard = document.createElement('section');
    citiesCard.className = 'admin-stats-card';
    const citiesTitle = document.createElement('h2');
    citiesTitle.className = 'admin-stats-title';
    citiesTitle.textContent = 'Города-лидеры';
    citiesCard.appendChild(citiesTitle);
    const citiesList = document.createElement('ul');
    citiesList.className = 'admin-stats-list';
    for (const entry of cities) {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = String(entry.city || '');
      const count = document.createElement('span');
      count.textContent = String(Number(entry.count) || 0);
      li.append(name, count);
      citiesList.appendChild(li);
    }
    citiesCard.appendChild(citiesList);
    container.appendChild(citiesCard);
  }

  return container;
}

/* ---------- Посещения сайта ---------- */

async function loadVisits() {
  state.visitsLoading = true;
  state.visitsError = false;
  els.summary.textContent = 'Загрузка…';
  els.list.replaceChildren();
  els.list.hidden = false;
  els.empty.hidden = true;
  els.emptyAction.hidden = true;
  els.resultsInfo.hidden = true;
  try {
    const result = await callRpc('admin_visits', { p_password: state.password });
    if (result === null) {
      state.visitsLoading = false;
      leavePanel('Сессия устарела — войдите заново.');
      return;
    }
    if (!result || typeof result !== 'object') throw new Error('Неожиданный ответ общей базы');
    state.visits = result;
    state.visitsLoading = false;
    state.visitsError = false;
    if (state.tab === 'visits') renderPanel();
  } catch (error) {
    console.error('Не удалось загрузить посещения:', error);
    state.visitsLoading = false;
    state.visitsError = true;
    if (state.tab === 'visits') renderPanel();
  }
}

function renderVisits() {
  if (state.visitsLoading) {
    els.summary.textContent = 'Загрузка…';
    els.list.replaceChildren();
    els.list.hidden = false;
    els.empty.hidden = true;
    return;
  }

  if (state.visitsError || !state.visits) {
    els.summary.textContent = '';
    els.list.replaceChildren();
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Не удалось загрузить посещения';
    els.emptyText.textContent = 'Проверьте подключение к интернету и попробуйте ещё раз.';
    els.emptyAction.textContent = 'Повторить';
    els.emptyAction.hidden = false;
    els.empty.hidden = false;
    return;
  }

  const visits = state.visits;
  const total = Math.max(0, Number(visits.total) || 0);
  const today = Math.max(0, Number(visits.today) || 0);
  const week = Math.max(0, Number(visits.week) || 0);
  const month = Math.max(0, Number(visits.month) || 0);
  els.summary.textContent = `Всего посещений: ${total} · сегодня: ${today}`;
  els.list.replaceChildren();

  if (total === 0) {
    els.list.hidden = true;
    els.emptyTitle.textContent = 'Посещений пока нет';
    els.emptyText.textContent = 'Когда посетители откроют сайт, здесь появится статистика посещений.';
    els.emptyAction.hidden = true;
    els.empty.hidden = false;
    return;
  }

  const days = (Array.isArray(visits.days) ? visits.days : [])
    .filter(
      (entry) =>
        entry && typeof entry.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.day),
    )
    .map((entry) => ({ day: entry.day, visits: Math.max(0, Number(entry.visits) || 0) }));

  els.empty.hidden = true;
  els.list.hidden = false;
  els.list.appendChild(buildVisitsView({ total, today, week, month, days }));
}

function buildVisitsPeriodControl(activePeriod) {
  const group = document.createElement('div');
  group.className = 'segmented visits-period';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Период графика посещений');

  for (const option of VISIT_PERIODS) {
    const label = document.createElement('label');
    label.className = 'segmented-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'visitsPeriod';
    input.value = String(option);
    input.checked = option === activePeriod;
    const text = document.createElement('span');
    text.textContent = `${option} ${plural(option, 'день', 'дня', 'дней')}`;
    label.append(input, text);
    group.appendChild(label);
  }

  group.addEventListener('change', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.name !== 'visitsPeriod') return;
    const period = normalizeVisitsPeriod(target.value);
    state.visitsPeriod = period;
    writeSession(VISITS_PERIOD_KEY, String(period));
    renderVisits();
    const selected = els.list.querySelector(`input[name="visitsPeriod"][value="${period}"]`);
    if (selected) selected.focus({ preventScroll: true });
  });

  return group;
}

function buildVisitsView(visits) {
  const container = document.createElement('div');
  container.className = 'admin-stats-grid';

  const period = normalizeVisitsPeriod(state.visitsPeriod);
  const days = visits.days.slice(-period);
  const maxVisits = Math.max(1, ...days.map((entry) => entry.visits));
  const periodLabel = `За ${days.length} ${plural(days.length, 'день', 'дня', 'дней')}`;
  const dense = days.length > 14;

  const chartCard = document.createElement('section');
  chartCard.className = 'admin-stats-card';
  const chartHead = document.createElement('div');
  chartHead.className = 'admin-visits-head';
  const chartTitle = document.createElement('h2');
  chartTitle.className = 'admin-stats-title';
  chartTitle.textContent = 'Посещения сайта';
  const controls = document.createElement('div');
  controls.className = 'admin-visits-controls';
  controls.appendChild(buildVisitsPeriodControl(period));
  if (days.length > 0) {
    const exportButton = document.createElement('button');
    exportButton.className = 'text-button admin-visits-export';
    exportButton.type = 'button';
    exportButton.textContent = 'Выгрузить CSV';
    exportButton.addEventListener('click', () => exportVisitsCsv(days));
    controls.appendChild(exportButton);
  }
  chartHead.append(chartTitle, controls);
  chartCard.appendChild(chartHead);

  const chart = document.createElement('div');
  chart.className = `admin-chart admin-chart--visits${dense ? ' admin-chart--visits--dense' : ''}`;
  chart.style.gridTemplateColumns = `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`;
  chart.setAttribute('role', 'img');
  chart.setAttribute('aria-label', `График посещений сайта: ${periodLabel.toLowerCase()}`);
  const labelStep = dense ? Math.ceil(days.length / 7) : 1;

  let periodTotal = 0;
  for (let index = 0; index < days.length; index += 1) {
    const entry = days[index];
    periodTotal += entry.visits;
    const col = document.createElement('div');
    col.className = 'admin-chart-col';
    const label = `${formatDateOnly(entry.day)} · Посещений: ${entry.visits}`;
    col.title = label;
    col.setAttribute('aria-label', label);

    const value = document.createElement('span');
    value.className = 'admin-chart-value';
    value.textContent = String(entry.visits);

    const barWrap = document.createElement('div');
    barWrap.className = 'admin-chart-bar-wrap';
    const bar = document.createElement('div');
    bar.className = 'admin-chart-bar';
    bar.style.height = `${Math.max(4, Math.round((entry.visits / maxVisits) * 100))}%`;
    barWrap.appendChild(bar);

    const date = document.createElement('span');
    date.className = 'admin-chart-date';
    if (index % labelStep === 0 || index === days.length - 1) {
      date.textContent = entry.day.slice(8, 10);
    }

    col.append(value, barWrap, date);
    chart.appendChild(col);
  }
  chartCard.appendChild(chart);

  const totals = document.createElement('p');
  totals.className = 'admin-stats-total';
  const average = days.length > 0 ? Math.round((periodTotal / days.length) * 10) / 10 : 0;
  const averageText = Number.isInteger(average)
    ? String(average)
    : average.toFixed(1).replace('.', ',');
  totals.textContent = `${periodLabel}: ${periodTotal} · в среднем в день: ${averageText}`;
  chartCard.appendChild(totals);
  container.appendChild(chartCard);

  const totalsCard = document.createElement('section');
  totalsCard.className = 'admin-stats-card';
  const totalsTitle = document.createElement('h2');
  totalsTitle.className = 'admin-stats-title';
  totalsTitle.textContent = 'Итоги';
  totalsCard.appendChild(totalsTitle);
  const list = document.createElement('ul');
  list.className = 'admin-stats-list';
  for (const [label, value] of [
    ['Сегодня', visits.today],
    ['За 7 дней', visits.week],
    ['За 30 дней', visits.month],
    ['За всё время', visits.total],
  ]) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = label;
    const amount = document.createElement('span');
    amount.textContent = String(value);
    li.append(name, amount);
    list.appendChild(li);
  }
  totalsCard.appendChild(list);
  container.appendChild(totalsCard);

  return container;
}

/* ---------- Материалы для печати ---------- */

const MATERIAL_SERIF = "Georgia, 'Times New Roman', serif";
const MATERIAL_SANS = "-apple-system, 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif";
const MATERIAL_MARK_OUTER =
  'M32 55.6C28.8 51.6 14.6 39.4 14.6 26.4A17.4 17.4 0 0 1 49.4 26.4C49.4 39.4 35.2 51.6 32 55.6Z';
const MATERIAL_MARK_HEART =
  'M32 35.2C30.4 33.7 22.34 28.4 22.34 23.1C22.34 20.5 24.4 18.4 27.2 18.4C29.7 18.4 31.3 19.9 32 21.75C32.7 19.9 34.3 18.4 36.8 18.4C39.6 18.4 41.66 20.5 41.66 23.1C41.66 28.4 33.6 33.7 32 35.2Z';
const MATERIAL_STEPS = [
  ['Выберите город или село', 'Все города и сёла Ингушетии в одном списке'],
  ['Найдите адрес рядом', 'Кто нуждается, что нужно и как связаться'],
  ['Помогите напрямую', 'Маршрут, звонок или «Поделиться»'],
];

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function materialBaseUrl() {
  return new URL('./', window.location.href).href;
}

function materialSiteUrl(city) {
  const base = materialBaseUrl();
  return city ? `${base}?city=${encodeURIComponent(city)}` : base;
}

function materialSiteParts() {
  const url = new URL(materialBaseUrl());
  return {
    host: url.host,
    path: url.pathname.replace(/^\/+|\/+$/g, ''),
  };
}

function wrapMaterialText(text, maxChars) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (test.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function materialMarkMarkup(x, y, size) {
  const scale = size / 64;
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="${MATERIAL_MARK_OUTER}" fill="none" stroke="#0f0f0e" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="${MATERIAL_MARK_HEART}" fill="#0f0f0e"/></g>`;
}

function materialQrMarkup(url, x, y, size) {
  if (typeof qrcode !== 'function') return '';
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  const view = count + 10;
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="-5 -5 ${view} ${view}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="QR-код сайта"><rect x="-5" y="-5" width="${view}" height="${view}" fill="#f7f6f3"/><path d="${path}" fill="#0f0f0e" shape-rendering="crispEdges"/></svg>`;
}

function buildPosterSvg(city) {
  const W = 794;
  const H = 1123;
  const M = 64;
  const cityName = String(city || '').trim();
  const site = materialSiteParts();
  const leadText = cityName
    ? `Адреса людей, которым нужна помощь — ${cityName}.`
    : 'Адреса людей, которым нужна помощь, по городам и сёлам Ингушетии.';
  const leadLines = wrapMaterialText(leadText, 44).slice(0, 3);
  const leadMarkup = leadLines
    .map(
      (line, index) =>
        `<text x="${M}" y="${404 + index * 40}" font-family="${MATERIAL_SANS}" font-size="27" fill="#3a3935">${escapeXml(line)}</text>`,
    )
    .join('');
  let stepsMarkup = '';
  for (let index = 0; index < MATERIAL_STEPS.length; index += 1) {
    const y = 541 + index * 86;
    stepsMarkup +=
      `<text x="${M}" y="${y + 34}" font-family="${MATERIAL_SERIF}" font-size="26" fill="#73716a">0${index + 1}</text>` +
      `<text x="${M + 74}" y="${y + 34}" font-family="${MATERIAL_SANS}" font-size="24" font-weight="600" fill="#0f0f0e">${escapeXml(MATERIAL_STEPS[index][0])}</text>` +
      `<text x="${M + 74}" y="${y + 68}" font-family="${MATERIAL_SANS}" font-size="18" fill="#73716a">${escapeXml(MATERIAL_STEPS[index][1])}</text>`;
  }
  const xText = M + 180 + 36;
  const pathMarkup = site.path
    ? `<text x="${xText}" y="968" font-family="${MATERIAL_SERIF}" font-size="42" fill="#0f0f0e">${escapeXml(site.path)}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Плакат «Садака — помощь рядом»">
    <rect width="${W}" height="${H}" fill="#f7f6f3"/>
    ${materialMarkMarkup(M, 58, 54)}
    <text x="${M + 74}" y="106" font-family="${MATERIAL_SERIF}" font-size="38" font-weight="700" fill="#0f0f0e">Садака</text>
    <text x="${W - M}" y="102" text-anchor="end" font-family="${MATERIAL_SANS}" font-size="15" font-weight="600" letter-spacing="2.4" fill="#73716a">РЕСПУБЛИКА ИНГУШЕТИЯ</text>
    <line x1="${M}" y1="140" x2="${W - M}" y2="140" stroke="#dedad2" stroke-width="1.5"/>
    <text x="${M}" y="212" font-family="${MATERIAL_SANS}" font-size="17" font-weight="700" letter-spacing="2.8" fill="#73716a">АДРЕСА ТЕХ, КОМУ НУЖНА ПОМОЩЬ</text>
    <text x="${M - 4}" y="338" font-family="${MATERIAL_SERIF}" font-size="92" fill="#0f0f0e">Помощь рядом</text>
    ${leadMarkup}
    <line x1="${M}" y1="521" x2="${W - M}" y2="521" stroke="#dedad2" stroke-width="1.5"/>
    ${stepsMarkup}
    <line x1="${M}" y1="799" x2="${W - M}" y2="799" stroke="#dedad2" stroke-width="1.5"/>
    ${materialQrMarkup(materialSiteUrl(cityName), M, 825, 180)}
    <text x="${xText}" y="878" font-family="${MATERIAL_SANS}" font-size="15" font-weight="700" letter-spacing="2.4" fill="#73716a">ОТКРОЙТЕ САЙТ</text>
    <text x="${xText}" y="924" font-family="${MATERIAL_SANS}" font-size="20" fill="#73716a">${escapeXml(site.host)}</text>
    ${pathMarkup}
    <text x="${xText}" y="1006" font-family="${MATERIAL_SANS}" font-size="17" fill="#3a3935">Бесплатно · без рекламы</text>
    <text x="${xText}" y="1034" font-family="${MATERIAL_SANS}" font-size="17" font-weight="600" fill="#0f0f0e">Сайт не собирает деньги</text>
    <text x="${W / 2}" y="1069" text-anchor="middle" font-family="${MATERIAL_SANS}" font-size="14.5" fill="#73716a">Помощь оказывается напрямую · Адреса публикуются с согласия</text>
  </svg>`;
}

function buildFlyerSvg(city) {
  const W = 559;
  const H = 794;
  const M = 44;
  const cityName = String(city || '').trim();
  const site = materialSiteParts();
  const leadText = cityName
    ? `Адреса людей, которым нужна помощь — ${cityName}.`
    : 'Адреса людей, которым нужна помощь, по городам и сёлам Ингушетии.';
  const leadLines = wrapMaterialText(leadText, 42).slice(0, 3);
  const leadMarkup = leadLines
    .map(
      (line, index) =>
        `<text x="${M}" y="${288 + index * 29}" font-family="${MATERIAL_SANS}" font-size="20" fill="#3a3935">${escapeXml(line)}</text>`,
    )
    .join('');
  const xText = M + 170 + 26;
  const pathMarkup = site.path
    ? `<text x="${xText}" y="550" font-family="${MATERIAL_SERIF}" font-size="30" fill="#0f0f0e">${escapeXml(site.path)}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Листовка «Садака — помощь рядом»">
    <rect width="${W}" height="${H}" fill="#f7f6f3"/>
    ${materialMarkMarkup(M, 40, 42)}
    <text x="${M + 58}" y="76" font-family="${MATERIAL_SERIF}" font-size="28" font-weight="700" fill="#0f0f0e">Садака</text>
    <text x="${W - M}" y="72" text-anchor="end" font-family="${MATERIAL_SANS}" font-size="11.5" font-weight="600" letter-spacing="2" fill="#73716a">ИНГУШЕТИЯ</text>
    <line x1="${M}" y1="102" x2="${W - M}" y2="102" stroke="#dedad2" stroke-width="1.5"/>
    <text x="${M}" y="156" font-family="${MATERIAL_SANS}" font-size="12.5" font-weight="700" letter-spacing="2.2" fill="#73716a">АДРЕСА ТЕХ, КОМУ НУЖНА ПОМОЩЬ</text>
    <text x="${M - 3}" y="234" font-family="${MATERIAL_SERIF}" font-size="58" fill="#0f0f0e">Помощь рядом</text>
    ${leadMarkup}
    <line x1="${M}" y1="384" x2="${W - M}" y2="384" stroke="#dedad2" stroke-width="1.5"/>
    ${materialQrMarkup(materialSiteUrl(cityName), M, 430, 170)}
    <text x="${xText}" y="478" font-family="${MATERIAL_SANS}" font-size="13" font-weight="700" letter-spacing="2" fill="#73716a">ОТКРОЙТЕ САЙТ</text>
    <text x="${xText}" y="514" font-family="${MATERIAL_SANS}" font-size="15" fill="#73716a">${escapeXml(site.host)}</text>
    ${pathMarkup}
    <text x="${xText}" y="584" font-family="${MATERIAL_SANS}" font-size="15" font-weight="600" fill="#0f0f0e">Сайт не собирает деньги</text>
    <text x="${W / 2}" y="650" text-anchor="middle" font-family="${MATERIAL_SANS}" font-size="15" fill="#3a3935">Бесплатно · без регистрации · без рекламы</text>
    <text x="${W / 2}" y="746" text-anchor="middle" font-family="${MATERIAL_SANS}" font-size="12" fill="#73716a">Помощь оказывается напрямую · Адреса публикуются с согласия</text>
  </svg>`;
}

function buildMaterialSvg(format, city) {
  return format === 'flyer' ? buildFlyerSvg(city) : buildPosterSvg(city);
}

function materialCityGroups() {
  const official = Array.isArray(state.settlements) && state.settlements.length > 0;
  const source = official
    ? state.settlements
    : (state.addresses || []).map((item) => ({ name: item.city, type: 'other' }));
  const map = new Map();
  for (const item of source) {
    if (!item || typeof item.name !== 'string') continue;
    const name = item.name.trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase('ru-RU');
    if (map.has(key)) continue;
    const type = ['city', 'village', 'stanitsa'].includes(item.type) ? item.type : 'other';
    map.set(key, { name, type });
  }
  const list = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  if (!official) return [{ label: 'Города и сёла', items: list }];
  return [
    { label: 'Города', items: list.filter((item) => item.type === 'city' || item.type === 'other') },
    { label: 'Сёла и станицы', items: list.filter((item) => item.type === 'village' || item.type === 'stanitsa') },
  ].filter((group) => group.items.length > 0);
}

async function ensureSettlements() {
  if (state.settlements || state.settlementsLoading) return;
  state.settlementsLoading = true;
  try {
    const response = await fetch('data/settlements.json', { cache: 'no-store' });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data)) {
        state.settlements = data.filter(
          (item) => item && typeof item.name === 'string' && item.name.trim(),
        );
      }
    }
  } catch (error) {
    console.warn('Не удалось загрузить справочник для материалов:', error);
  }
  state.settlementsLoading = false;
  if (state.tab === 'materials') renderPanel();
}

function updateMaterialsPreview() {
  const preview = byId('materials-preview');
  if (!preview) return;
  const format = state.materials.format;
  const city = state.materials.city;
  preview.replaceChildren();
  const markup = buildMaterialSvg(format, city);
  const holder = document.createElement('div');
  holder.innerHTML = markup;
  const svg = holder.firstElementChild;
  if (svg) preview.appendChild(svg);
  els.summary.textContent = `${format === 'flyer' ? 'Листовка A5' : 'Плакат A4'} · ${
    city || 'Все города'
  }`;
}

function renderMaterials() {
  els.list.hidden = false;
  els.empty.hidden = true;
  els.resultsInfo.hidden = true;
  els.list.replaceChildren();

  const wrap = document.createElement('div');
  wrap.className = 'admin-materials';

  const controls = document.createElement('div');
  controls.className = 'materials-controls';

  const formatField = document.createElement('div');
  formatField.className = 'materials-field';
  const formatLabel = document.createElement('span');
  formatLabel.className = 'materials-label';
  formatLabel.textContent = 'Формат';
  const segmented = document.createElement('div');
  segmented.className = 'segmented';
  segmented.setAttribute('role', 'group');
  segmented.setAttribute('aria-label', 'Формат объявления');
  for (const [value, text] of [
    ['poster', 'Плакат A4'],
    ['flyer', 'Листовка'],
  ]) {
    const option = document.createElement('label');
    option.className = 'segmented-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'materialFormat';
    input.value = value;
    input.checked = state.materials.format === value;
    input.addEventListener('change', () => {
      if (!input.checked) return;
      state.materials.format = value;
      updateMaterialsPreview();
    });
    const span = document.createElement('span');
    span.textContent = text;
    option.append(input, span);
    segmented.appendChild(option);
  }
  formatField.append(formatLabel, segmented);

  const cityField = document.createElement('div');
  cityField.className = 'materials-field';
  const cityLabel = document.createElement('label');
  cityLabel.className = 'materials-label';
  cityLabel.htmlFor = 'material-city';
  cityLabel.textContent = 'Город или село';
  const selectWrap = document.createElement('div');
  selectWrap.className = 'select-wrap';
  const select = document.createElement('select');
  select.className = 'input select';
  select.id = 'material-city';
  const allOption = document.createElement('option');
  allOption.value = '';
  allOption.textContent = 'Все города';
  select.appendChild(allOption);
  for (const group of materialCityGroups()) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = group.label;
    for (const item of group.items) {
      const option = document.createElement('option');
      option.value = item.name;
      option.textContent = item.name;
      optgroup.appendChild(option);
    }
    select.appendChild(optgroup);
  }
  if (state.materials.city && ![...select.options].some((option) => option.value === state.materials.city)) {
    const option = document.createElement('option');
    option.value = state.materials.city;
    option.textContent = state.materials.city;
    select.appendChild(option);
  }
  select.value = state.materials.city;
  select.addEventListener('change', () => {
    state.materials.city = select.value;
    updateMaterialsPreview();
  });
  const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  chevron.setAttribute('class', 'icon icon--sm');
  chevron.setAttribute('aria-hidden', 'true');
  chevron.setAttribute('focusable', 'false');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-chevron-down');
  chevron.appendChild(use);
  selectWrap.append(select, chevron);
  const hint = document.createElement('p');
  hint.className = 'materials-hint';
  hint.textContent =
    'QR-код ведёт на сайт; для выбранного города — сразу на его список адресов.';
  cityField.append(cityLabel, selectWrap, hint);

  const printButton = document.createElement('button');
  printButton.type = 'button';
  printButton.className = 'button button--outline button--full';
  printButton.id = 'material-print';
  printButton.textContent = 'Печать';
  printButton.addEventListener('click', () => handleMaterialsPrint());

  if (typeof qrcode !== 'function') {
    const missing = document.createElement('p');
    missing.className = 'materials-hint';
    missing.textContent = 'Не удалось загрузить генератор QR-кода.';
    controls.append(formatField, cityField, missing, printButton);
  } else {
    controls.append(formatField, cityField, printButton);
  }

  const previewCard = document.createElement('section');
  previewCard.className = 'materials-preview-card';
  const previewTitle = document.createElement('h2');
  previewTitle.className = 'materials-preview-title';
  previewTitle.textContent = 'Предпросмотр';
  const preview = document.createElement('div');
  preview.className = 'materials-preview';
  preview.id = 'materials-preview';
  previewCard.append(previewTitle, preview);

  wrap.append(controls, previewCard);
  els.list.appendChild(wrap);
  updateMaterialsPreview();
  if (!state.settlements && !state.settlementsLoading) ensureSettlements();
}

function handleMaterialsPrint() {
  const format = state.materials.format;
  els.materialsPrint.className = `materials-print materials-print--${format}`;
  els.materialsPrint.innerHTML = buildMaterialSvg(format, state.materials.city);
  let style = byId('materials-page-style');
  if (!style) {
    style = document.createElement('style');
    style.id = 'materials-page-style';
    document.head.appendChild(style);
  }
  style.textContent = `@page { size: ${format === 'flyer' ? 'A5' : 'A4'} portrait; margin: 0; }`;
  document.body.classList.add('materials-printing');
  window.print();
}

function cleanupMaterialsPrint() {
  document.body.classList.remove('materials-printing');
  if (els.materialsPrint) {
    els.materialsPrint.replaceChildren();
    els.materialsPrint.className = 'materials-print';
  }
  byId('materials-page-style')?.remove();
}

function makeButton(text, className, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

function appendFlags(container, item) {
  const category = document.createElement('span');
  category.className = 'badge-category';
  const categoryText = document.createElement('span');
  categoryText.textContent = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
  category.appendChild(categoryText);
  container.appendChild(category);

  const city = document.createElement('span');
  city.className = 'admin-flag';
  city.textContent = item.city;
  container.appendChild(city);

  if (item.helpDone) {
    const done = document.createElement('span');
    done.className = 'admin-flag';
    done.textContent = 'Помощь оказана';
    container.appendChild(done);
  }
  if (item.hidden) {
    const hidden = document.createElement('span');
    hidden.className = 'admin-flag';
    hidden.textContent = 'Скрыт до проверки';
    container.appendChild(hidden);
  }
  if (isStaleAddress(item)) {
    const stale = document.createElement('span');
    stale.className = 'admin-flag';
    stale.textContent = 'Давно не подтверждался';
    container.appendChild(stale);
  }
  if (isSoonArchive(item)) {
    const soon = document.createElement('span');
    soon.className = 'admin-flag';
    soon.textContent = 'Скоро в архив — подтвердите адрес';
    container.appendChild(soon);
  }
  if (isNeededExpired(item)) {
    const expired = document.createElement('span');
    expired.className = 'admin-flag';
    expired.textContent = 'Срок истёк';
    container.appendChild(expired);
  }
  if (item.verifiedAt) {
    const verified = document.createElement('span');
    verified.className = 'admin-flag';
    verified.textContent = 'Проверен';
    container.appendChild(verified);
  }
}

function buildItem(item) {
  const article = document.createElement('article');
  article.className = 'admin-item';
  article.dataset.id = item.id;

  const info = document.createElement('div');
  const flags = document.createElement('div');
  flags.className = 'admin-item-flags';
  appendFlags(flags, item);
  info.appendChild(flags);

  const title = document.createElement('h2');
  title.textContent = item.who;
  info.appendChild(title);

  const address = document.createElement('p');
  address.className = 'admin-item-address';
  address.textContent = `${item.city}, ${item.address}`;

  const description = document.createElement('p');
  description.textContent = item.description;

  article.append(info, address, description);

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

  if (item.confirmedAt) {
    const confirmedDate = formatDate(item.confirmedAt);
    if (confirmedDate) {
      const confirmed = document.createElement('p');
      confirmed.className = 'admin-date';
      confirmed.textContent = `Подтверждён: ${confirmedDate}`;
      article.appendChild(confirmed);
    }
  }

  if (item.neededUntil) {
    const needed = document.createElement('p');
    needed.className = 'admin-date';
    needed.textContent = `Нужно до: ${formatDateOnly(item.neededUntil)}`;
    article.appendChild(needed);
  }

  if (item.verifiedAt) {
    const verifiedDate = formatDate(item.verifiedAt);
    if (verifiedDate) {
      const verified = document.createElement('p');
      verified.className = 'admin-date';
      verified.textContent = `Проверен администратором: ${verifiedDate}`;
      article.appendChild(verified);
    }
  }

  const actions = document.createElement('div');
  actions.className = 'admin-item-actions';
  actions.appendChild(
    makeButton('Изменить', 'button button--outline button--sm', () => openEditDialog(item)),
  );
  actions.appendChild(
    makeButton(
      item.verifiedAt ? 'Снять отметку' : 'Отметить проверенным',
      'button button--outline button--sm',
      () => toggleVerified(item),
    ),
  );
  if (item.hidden) {
    actions.appendChild(
      makeButton('Вернуть в список', 'button button--outline button--sm', () => toggleHidden(item)),
    );
  }
  actions.appendChild(
    makeButton('Удалить', 'button button--outline button--sm admin-delete', () => askDelete(item)),
  );
  article.appendChild(actions);

  return article;
}

function buildReportItem(item) {
  const article = document.createElement('article');
  article.className = 'admin-item admin-report-item';
  article.dataset.id = item.id;

  const flags = document.createElement('div');
  flags.className = 'admin-item-flags';
  appendFlags(flags, item);
  article.appendChild(flags);

  const title = document.createElement('h2');
  title.className = 'admin-report-title';
  title.textContent = `${item.address} · ${item.who}`;
  article.appendChild(title);

  const counts = new Map();
  for (const report of item.reports) {
    counts.set(report.reason, (counts.get(report.reason) || 0) + 1);
  }
  const breakdown = [...counts.entries()]
    .map(([reason, count]) => `${REASON_LABELS[reason] || REASON_LABELS.other} — ${count}`)
    .join(' · ');
  const pill = document.createElement('p');
  pill.className = 'admin-report-pill';
  pill.textContent = `Жалоб: ${item.reports.length}${breakdown ? ` · ${breakdown}` : ''}`;
  article.appendChild(pill);

  if (item.reports.length > 0) {
    const list = document.createElement('ul');
    list.className = 'admin-report-comments';
    for (const report of item.reports) {
      const li = document.createElement('li');
      const text = report.comment
        ? `«${report.comment}»`
        : REASON_LABELS[report.reason] || 'Без комментария';
      const date = formatDate(report.createdAt);
      li.textContent = date ? `${text} — ${date}` : text;
      list.appendChild(li);
    }
    article.appendChild(list);
  }

  const actions = document.createElement('div');
  actions.className = 'admin-item-actions';
  actions.appendChild(
    makeButton(
      item.hidden ? 'Вернуть в список' : 'Скрыть адрес',
      'button button--outline button--sm',
      () => toggleHidden(item),
    ),
  );
  actions.appendChild(
    makeButton('Удалить', 'button button--outline button--sm admin-delete', () => askDelete(item)),
  );
  article.appendChild(actions);

  return article;
}

function buildDeletedItem(item) {
  const article = document.createElement('article');
  article.className = 'admin-item admin-deleted-item';
  article.dataset.id = item.id;

  const title = document.createElement('h2');
  title.className = 'admin-report-title';
  title.textContent = `${item.address} · ${item.who}`;
  article.appendChild(title);

  const meta = document.createElement('p');
  meta.className = 'admin-deleted-meta';
  const deletedDate = formatDate(item.deletedAt);
  const parts = [];
  if (item.autoArchived) parts.push('Архивирован автоматически');
  if (deletedDate) parts.push(`Удалён: ${deletedDate}`);
  parts.push(item.city);
  parts.push(`Жалоб: ${item.reports.length}`);
  meta.textContent = parts.join(' · ');
  article.appendChild(meta);

  const actions = document.createElement('div');
  actions.className = 'admin-item-actions';
  actions.appendChild(
    makeButton('Восстановить', 'button button--outline button--sm', () => restoreArchive(item)),
  );
  actions.appendChild(
    makeButton(
      'Удалить навсегда',
      'button button--outline button--sm admin-delete',
      () => askPurge(item),
    ),
  );
  article.appendChild(actions);

  return article;
}

async function restoreArchive(item) {
  try {
    const result = await callRpc('admin_restore_address', {
      p_password: state.password,
      p_address_id: item.id,
    });
    if (result !== true) {
      const stillValid = await callRpc('admin_check_password', { p_password: state.password });
      if (stillValid !== true) {
        leavePanel('Сессия устарела — войдите заново.');
        return;
      }
      showToast('Не удалось восстановить адрес. Попробуйте ещё раз.');
      return;
    }
    state.archive = (state.archive || []).filter((row) => row.id !== item.id);
    const restored = mapRow({
      id: item.id,
      city: item.city,
      address: item.address,
      who: item.who,
      category: item.category,
      description: item.description,
      contact: item.contact,
      is_demo: item.isDemo,
      help_done: item.helpDone,
      hidden: item.hidden,
      confirmed_at: item.confirmedAt || null,
      needed_until: item.neededUntil || null,
      verified_at: item.verifiedAt || null,
      created_at: item.createdAt || new Date().toISOString(),
    });
    if (restored) {
      state.addresses = [restored, ...state.addresses.filter((row) => row.id !== restored.id)].sort(
        (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)),
      );
    }
    state.reportsLoaded = false;
    renderPanel();
    showToast('Адрес восстановлен');
  } catch (error) {
    console.error('Не удалось восстановить адрес:', error);
    showToast('Не удалось восстановить адрес. Попробуйте ещё раз.');
  }
}

function syncHidden(id, hidden) {
  for (const list of [state.addresses, state.reports]) {
    if (!Array.isArray(list)) continue;
    const row = list.find((entry) => entry.id === id);
    if (row) row.hidden = hidden;
  }
}

async function toggleHidden(item) {
  const next = !item.hidden;
  try {
    const result = await callRpc('admin_set_address_hidden', {
      p_password: state.password,
      p_address_id: item.id,
      p_hidden: next,
    });
    if (result !== true) {
      const stillValid = await callRpc('admin_check_password', { p_password: state.password });
      if (stillValid !== true) {
        leavePanel('Сессия устарела — войдите заново.');
        return;
      }
      showToast('Не удалось изменить видимость адреса. Попробуйте ещё раз.');
      return;
    }
    syncHidden(item.id, next);
    updateReportsCount();
    renderPanel();
    showToast(next ? 'Адрес скрыт до проверки' : 'Адрес возвращён в список');
  } catch (error) {
    console.error('Не удалось изменить видимость адреса:', error);
    showToast('Не удалось изменить видимость адреса. Попробуйте ещё раз.');
  }
}

async function toggleVerified(item) {
  const next = !item.verifiedAt;
  try {
    const result = await callRpc('admin_set_address_verified', {
      p_password: state.password,
      p_address_id: item.id,
      p_verified: next,
    });
    if (result !== true) {
      const stillValid = await callRpc('admin_check_password', { p_password: state.password });
      if (stillValid !== true) {
        leavePanel('Сессия устарела — войдите заново.');
        return;
      }
      showToast('Не удалось изменить отметку проверки. Попробуйте ещё раз.');
      return;
    }
    const stamp = next ? new Date().toISOString() : '';
    for (const list of [state.addresses, state.reports]) {
      if (!Array.isArray(list)) continue;
      const row = list.find((entry) => entry.id === item.id);
      if (row) row.verifiedAt = stamp;
    }
    renderPanel();
    showToast(next ? 'Адрес отмечен как проверенный' : 'Отметка проверки снята');
  } catch (error) {
    console.error('Не удалось изменить отметку проверки:', error);
    showToast('Не удалось изменить отметку проверки. Попробуйте ещё раз.');
  }
}

/* ---------- Редактирование адреса ---------- */

const EDIT_FIELDS = {
  city: ['edit-city'],
  address: ['edit-address'],
  who: ['edit-who'],
  category: [],
  neededUntil: ['edit-needed-until'],
  description: ['edit-description'],
  contact: ['edit-contact'],
};

const EDIT_ORDER = ['city', 'address', 'who', 'category', 'neededUntil', 'description', 'contact'];

function editErrorEl(field) {
  return byId(`err-edit-${field}`);
}

function clearEditError(field) {
  const errorEl = editErrorEl(field);
  if (!errorEl) return;
  errorEl.textContent = '';
  errorEl.hidden = true;
  const wrapper = errorEl.closest('.form-field');
  if (wrapper) wrapper.classList.remove('has-error');
  for (const id of EDIT_FIELDS[field] || []) {
    byId(id)?.removeAttribute('aria-invalid');
  }
}

function clearAllEditErrors() {
  for (const field of EDIT_ORDER) clearEditError(field);
}

function setEditError(field, message) {
  const errorEl = editErrorEl(field);
  if (!errorEl) return;
  errorEl.textContent = message;
  errorEl.hidden = false;
  const wrapper = errorEl.closest('.form-field');
  if (wrapper) wrapper.classList.add('has-error');
  for (const id of EDIT_FIELDS[field] || []) {
    byId(id)?.setAttribute('aria-invalid', 'true');
  }
}

function updateEditCounter() {
  els.editDescCounter.textContent = `${els.editDescription.value.length} / 600`;
}

function openEditDialog(item) {
  state.editingItem = item;
  els.editForm.reset();
  clearAllEditErrors();
  els.editError.textContent = '';
  els.editError.hidden = true;
  els.editCity.value = item.city;
  els.editAddress.value = item.address;
  els.editWho.value = item.who;
  els.editNeededUntil.value = item.neededUntil || '';
  els.editDescription.value = item.description;
  els.editContact.value = item.contact;
  const radio = els.editForm.querySelector(
    `input[name="editCategory"][value="${item.category}"]`,
  );
  if (radio) radio.checked = true;
  updateEditCounter();
  openDialog(els.editDialog);
  els.editCity.focus({ preventScroll: true });
}

function readEditForm() {
  const checked = els.editForm.querySelector('input[name="editCategory"]:checked');
  return {
    city: els.editCity.value.trim(),
    address: els.editAddress.value.trim(),
    who: els.editWho.value.trim(),
    category: checked ? checked.value : '',
    neededUntil: els.editNeededUntil.value.trim(),
    description: els.editDescription.value.trim(),
    contact: els.editContact.value.trim(),
  };
}

function validateEdit(data) {
  const errors = {};
  if (!data.city) errors.city = 'Укажите город или село.';
  else if (data.city.length < 2) errors.city = 'Название города или села слишком короткое.';
  else if (data.city.length > 80) errors.city = 'Название слишком длинное (до 80 символов).';

  if (!data.address) errors.address = 'Укажите улицу и дом.';
  else if (data.address.length < 3) errors.address = 'Адрес слишком короткий.';
  else if (data.address.length > 160) errors.address = 'Адрес слишком длинный (до 160 символов).';

  if (!data.who) errors.who = 'Напишите, кто нуждается в помощи.';
  else if (data.who.length < 2) errors.who = 'Слишком короткое описание — напишите чуть подробнее.';
  else if (data.who.length > 80) errors.who = 'Слишком длинно (до 80 символов).';

  if (!CATEGORY_LABELS[data.category]) errors.category = 'Выберите, что нужно.';

  if (data.neededUntil) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.neededUntil)) {
      errors.neededUntil = 'Укажите корректную дату.';
    } else if (
      data.neededUntil < todayDateString() &&
      data.neededUntil !== ((state.editingItem && state.editingItem.neededUntil) || '')
    ) {
      errors.neededUntil = 'Дата должна быть не раньше сегодняшней.';
    }
  }

  if (!data.description) errors.description = 'Добавьте описание.';
  else if (data.description.length < 10) errors.description = 'Опишите, что нужно, — хотя бы 10 символов.';
  else if (data.description.length > 600) errors.description = 'Описание слишком длинное (до 600 символов).';

  if (data.contact.length > 120) errors.contact = 'Контакт слишком длинный (до 120 символов).';

  return errors;
}

async function submitEdit(event) {
  event.preventDefault();
  const item = state.editingItem;
  if (!item || els.editSave.disabled) return;

  els.editError.textContent = '';
  els.editError.hidden = true;
  clearAllEditErrors();

  const data = readEditForm();
  const errors = validateEdit(data);
  const errorFields = Object.entries(errors);
  if (errorFields.length > 0) {
    for (const [field, message] of errorFields) setEditError(field, message);
    const first = EDIT_ORDER.find((field) => errors[field]);
    if (first === 'category') {
      els.editForm.querySelector('input[name="editCategory"]')?.focus({ preventScroll: true });
    } else if (first) {
      byId(EDIT_FIELDS[first][0])?.focus({ preventScroll: true });
    }
    return;
  }

  setBusy(els.editSave, true, 'Сохраняем…', 'Сохранить');
  try {
    const result = await callRpc('admin_update_address', {
      p_password: state.password,
      p_address_id: item.id,
      p_city: data.city,
      p_address: data.address,
      p_who: data.who,
      p_category: data.category,
      p_description: data.description,
      p_contact: data.contact,
      p_needed_until: data.neededUntil || null,
    });
    if (result !== true) {
      const stillValid = await callRpc('admin_check_password', { p_password: state.password });
      if (stillValid !== true) {
        closeDialog(els.editDialog);
        leavePanel('Сессия устарела — войдите заново.');
        return;
      }
      els.editError.textContent = 'Не удалось сохранить адрес. Проверьте поля и попробуйте ещё раз.';
      els.editError.hidden = false;
      return;
    }
    for (const list of [state.addresses, state.reports]) {
      if (!Array.isArray(list)) continue;
      const row = list.find((entry) => entry.id === item.id);
      if (row) {
        row.city = data.city;
        row.address = data.address;
        row.who = data.who;
        row.category = data.category;
        row.description = data.description;
        row.contact = data.contact;
        row.neededUntil = data.neededUntil;
      }
    }
    closeDialog(els.editDialog);
    state.editingItem = null;
    renderPanel();
    showToast('Адрес сохранён');
  } catch (error) {
    console.error('Не удалось сохранить адрес:', error);
    els.editError.textContent = 'Не удалось связаться с общей базой. Попробуйте ещё раз.';
    els.editError.hidden = false;
  } finally {
    setBusy(els.editSave, false, 'Сохраняем…', 'Сохранить');
  }
}

/* ---------- Удаление ---------- */

function openDeleteDialog(item, kind) {
  state.pendingDelete = { item, kind };
  const isArchive = kind === 'archive';
  els.deleteTitle.textContent = isArchive ? 'Удалить навсегда?' : 'Удалить адрес?';
  els.deleteAddress.textContent = `${item.city}, ${item.address} — ${item.who}`;
  els.deleteConfirm.textContent = isArchive ? 'Удалить навсегда' : 'Удалить адрес';
  els.deleteHint.textContent = isArchive
    ? 'Адрес будет удалён из корзины навсегда. Восстановить его будет нельзя.'
    : 'Адрес переместится в «Удалённые» и будет храниться там 30 дней — его можно восстановить.';
  openDialog(els.deleteDialog);
  els.deleteConfirm.focus({ preventScroll: true });
}

function askDelete(item) {
  openDeleteDialog(item, 'address');
}

function askPurge(item) {
  openDeleteDialog(item, 'archive');
}

async function confirmDelete() {
  const pending = state.pendingDelete;
  if (!pending) return;
  const { item, kind } = pending;
  const isArchive = kind === 'archive';
  const isFeedback = kind === 'feedback';
  const idleLabel = isFeedback
    ? 'Удалить'
    : isArchive
      ? 'Удалить навсегда'
      : 'Удалить адрес';
  setBusy(els.deleteConfirm, true, 'Удаляем…', idleLabel);
  try {
    const rpcName = isFeedback
      ? 'admin_delete_feedback'
      : isArchive
        ? 'admin_purge_address'
        : 'admin_delete_address';
    const args = { p_password: state.password };
    if (isFeedback) args.p_feedback_id = item.id;
    else args.p_address_id = item.id;
    const result = await callRpc(rpcName, args);
    if (result !== true) {
      const stillValid = await callRpc('admin_check_password', { p_password: state.password });
      if (stillValid !== true) {
        closeDialog(els.deleteDialog);
        leavePanel('Сессия устарела — войдите заново.');
        return;
      }
      showToast(isFeedback ? 'Не удалось удалить сообщение. Попробуйте ещё раз.' : 'Не удалось удалить адрес. Попробуйте ещё раз.');
      return;
    }
    if (isFeedback) {
      state.feedback = (state.feedback || []).filter((row) => row.id !== item.id);
      updateFeedbackCount();
      showToast('Сообщение удалено');
    } else if (isArchive) {
      state.archive = (state.archive || []).filter((row) => row.id !== item.id);
      showToast('Адрес удалён навсегда');
    } else {
      state.addresses = state.addresses.filter((address) => address.id !== item.id);
      if (Array.isArray(state.reports)) {
        state.reports = state.reports.filter((report) => report.id !== item.id);
      }
      updateReportsCount();
      state.archiveLoaded = false;
      showToast('Адрес удалён');
    }
    state.pendingDelete = null;
    closeDialog(els.deleteDialog);
    renderPanel();
  } catch (error) {
    console.error('Не удалось удалить запись:', error);
    showToast('Не удалось удалить. Попробуйте ещё раз.');
  } finally {
    setBusy(els.deleteConfirm, false, 'Удаляем…', idleLabel);
  }
}

/* ---------- Выгрузка CSV ---------- */

function csvEscape(value) {
  const text = String(value ?? '');
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function exportCsv() {
  const list = filteredAddresses();
  const header = [
    'Город',
    'Адрес',
    'Кто нуждается',
    'Тип помощи',
    'Описание',
    'Контакт',
    'Помощь оказана',
    'Скрыт',
    'Дата добавления',
    'Нужно до',
    'Проверен',
  ];
  const rows = list.map((item) => [
    item.city,
    item.address,
    item.who,
    CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other,
    item.description,
    item.contact,
    item.helpDone ? 'Да' : 'Нет',
    item.hidden ? 'Да' : 'Нет',
    formatShortDate(item.createdAt),
    formatDateOnly(item.neededUntil),
    item.verifiedAt ? 'Да' : 'Нет',
  ]);
  const csv = `\uFEFF${[header, ...rows]
    .map((row) => row.map(csvEscape).join(';'))
    .join('\r\n')}\r\n`;

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  link.href = url;
  link.download = `sadaka-адреса-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  showToast(list.length > 0 ? `Выгружено адресов: ${list.length}` : 'Файл CSV выгружен');
}

function exportVisitsCsv(days) {
  const header = ['Дата', 'Посещения'];
  const rows = days.map((entry) => [formatDateOnly(entry.day), entry.visits]);
  const csv = `\uFEFF${[header, ...rows]
    .map((row) => row.map(csvEscape).join(';'))
    .join('\r\n')}\r\n`;

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `sadaka-посещения-${todayDateString()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  showToast('Файл CSV выгружен');
}

/* ---------- Резервная копия ---------- */

function openBackupDialog() {
  state.backupData = null;
  els.backupFile.value = '';
  els.backupSummary.hidden = true;
  els.backupSummary.textContent = '';
  els.backupImport.disabled = true;
  els.backupError.hidden = true;
  els.backupError.textContent = '';
  openDialog(els.backupDialog);
}

async function downloadBackup() {
  if (els.backupDownload.disabled) return;
  els.backupError.hidden = true;
  setBusy(els.backupDownload, true, 'Готовим…', 'Скачать копию');
  try {
    const data = await callRpc('admin_export_backup', { p_password: state.password });
    if (data === null) {
      leavePanel('Сессия устарела — войдите заново.');
      return;
    }
    if (!data || typeof data !== 'object') throw new Error('Неожиданный ответ общей базы');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    link.href = url;
    link.download = `sadaka-backup-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('Копия сохранена');
  } catch (error) {
    console.error('Не удалось скачать резервную копию:', error);
    els.backupError.textContent = 'Не удалось скачать резервную копию. Попробуйте ещё раз.';
    els.backupError.hidden = false;
  } finally {
    setBusy(els.backupDownload, false, 'Готовим…', 'Скачать копию');
  }
}

async function handleBackupFile(event) {
  const file = event.target.files && event.target.files[0];
  state.backupData = null;
  els.backupImport.disabled = true;
  els.backupSummary.hidden = true;
  els.backupError.hidden = true;
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.addresses) ||
      !Array.isArray(parsed.archive)
    ) {
      throw new Error('Неверный формат файла');
    }
    const validAddresses = parsed.addresses.filter((row) => row && typeof row.id === 'string');
    const validArchive = parsed.archive.filter((row) => row && typeof row.id === 'string');
    state.backupData = { ...parsed, addresses: validAddresses, archive: validArchive };

    const existingAddressIds = new Set((state.addresses || []).map((row) => row.id));
    let existingArchiveIds = new Set();
    try {
      const archive = await callRpc('admin_list_archive', { p_password: state.password });
      if (Array.isArray(archive)) {
        existingArchiveIds = new Set(archive.map((row) => row.id));
      }
    } catch {
      // если список корзины недоступен, считаем без него
    }
    const addressesToAdd = validAddresses.filter((row) => !existingAddressIds.has(row.id));
    const archiveToAdd = validArchive.filter(
      (row) => !existingAddressIds.has(row.id) && !existingArchiveIds.has(row.id),
    );

    els.backupSummary.hidden = false;
    els.backupSummary.textContent = `Будет добавлено: ${addressesToAdd.length} адресов, ${archiveToAdd.length} записей корзины.`;
    els.backupImport.disabled = false;
  } catch (error) {
    console.error('Не удалось прочитать файл резервной копии:', error);
    state.backupData = null;
    els.backupError.textContent =
      'Не удалось прочитать файл. Выберите JSON-файл резервной копии.';
    els.backupError.hidden = false;
  }
}

async function importBackup() {
  if (!state.backupData || els.backupImport.disabled) return;
  els.backupError.hidden = true;
  setBusy(els.backupImport, true, 'Восстанавливаем…', 'Восстановить из файла');
  try {
    const result = await callRpc('admin_import_backup', {
      p_password: state.password,
      p_data: state.backupData,
    });
    if (result && result.ok === true) {
      const addedAddresses = Number(result.addresses_added) || 0;
      const addedArchive = Number(result.archive_added) || 0;
      closeDialog(els.backupDialog);
      state.backupData = null;
      state.reportsLoaded = false;
      state.archiveLoaded = false;
      state.stats = null;
      showToast(`Добавлено: ${addedAddresses} адресов, ${addedArchive} записей корзины`);
      await loadAddresses();
      return;
    }
    if (result && result.error === 'auth') {
      closeDialog(els.backupDialog);
      leavePanel('Сессия устарела — войдите заново.');
      return;
    }
    els.backupError.textContent =
      'Не удалось восстановить копию. Проверьте файл и попробуйте ещё раз.';
    els.backupError.hidden = false;
  } catch (error) {
    console.error('Не удалось восстановить резервную копию:', error);
    els.backupError.textContent = 'Не удалось связаться с общей базой. Попробуйте ещё раз.';
    els.backupError.hidden = false;
  } finally {
    setBusy(els.backupImport, false, 'Восстанавливаем…', 'Восстановить из файла');
  }
}

/* ---------- Вход ---------- */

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
  els.refresh.addEventListener('click', () => loadCurrent());
  window.addEventListener('afterprint', cleanupMaterialsPrint);
  els.emptyAction.addEventListener('click', () => {
    if (
      state.tab === 'reports' &&
      state.reportsLoaded &&
      !state.reportsError &&
      state.reportsQuery.trim()
    ) {
      resetReportsSearch();
      return;
    }
    loadCurrent();
  });
  els.exportButton.addEventListener('click', () => exportCsv());
  els.backupButton.addEventListener('click', () => openBackupDialog());
  els.backupDownload.addEventListener('click', () => downloadBackup());
  els.backupFile.addEventListener('change', handleBackupFile);
  els.backupImport.addEventListener('click', () => importBackup());
  els.staleFilter.addEventListener('click', () => {
    state.onlyStale = !state.onlyStale;
    els.staleFilter.setAttribute('aria-pressed', state.onlyStale ? 'true' : 'false');
    renderPanel();
  });
  els.deleteConfirm.addEventListener('click', confirmDelete);

  els.tabs.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.name === 'adminTab') {
      setTab(target.value);
    }
  });

  els.search.addEventListener('input', () => {
    if (state.tab === 'reports') state.reportsQuery = els.search.value;
    else state.query = els.search.value;
    renderPanel();
  });

  els.editForm.addEventListener('submit', submitEdit);
  els.editForm.addEventListener('input', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.id === 'edit-description') updateEditCounter();
    const fieldByInput = {
      'edit-city': 'city',
      'edit-address': 'address',
      'edit-who': 'who',
      'edit-needed-until': 'neededUntil',
      'edit-description': 'description',
      'edit-contact': 'contact',
    };
    if (fieldByInput[target.id]) clearEditError(fieldByInput[target.id]);
  });
  els.editForm.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.name === 'editCategory') {
      clearEditError('category');
    }
  });

  for (const dialog of [els.editDialog, els.deleteDialog, els.backupDialog]) {
    dialog.addEventListener('close', () => {
      if (!document.querySelector('dialog[open]')) {
        document.documentElement.classList.remove('modal-open');
      }
      if (dialog === els.deleteDialog) state.pendingDelete = null;
      if (dialog === els.editDialog) state.editingItem = null;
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
  els.title = byId('admin-panel-title');
  els.summary = byId('admin-summary');
  els.tabs = byId('admin-tabs');
  els.toolbar = byId('admin-toolbar');
  els.search = byId('admin-search');
  els.resultsInfo = byId('admin-results-info');
  els.exportButton = byId('admin-export');
  els.backupButton = byId('admin-backup');
  els.staleFilter = byId('admin-stale-filter');
  els.metrikaLink = byId('admin-metrika-link');
  els.feedbackCount = byId('admin-feedback-count');
  els.reportsCount = byId('admin-reports-count');
  els.refresh = byId('admin-refresh');
  els.list = byId('admin-list');
  els.empty = byId('admin-empty');
  els.emptyTitle = byId('admin-empty-title');
  els.emptyText = byId('admin-empty-text');
  els.emptyAction = byId('admin-empty-action');
  els.logout = byId('admin-logout');
  els.editDialog = byId('edit-dialog');
  els.editForm = byId('edit-form');
  els.editCity = byId('edit-city');
  els.editAddress = byId('edit-address');
  els.editWho = byId('edit-who');
  els.editNeededUntil = byId('edit-needed-until');
  els.editDescription = byId('edit-description');
  els.editDescCounter = byId('edit-desc-counter');
  els.editContact = byId('edit-contact');
  els.editError = byId('edit-error');
  els.editSave = byId('edit-save');
  els.deleteDialog = byId('delete-dialog');
  els.deleteTitle = byId('delete-dialog-title');
  els.deleteAddress = byId('delete-address');
  els.deleteHint = byId('delete-hint');
  els.deleteConfirm = byId('delete-confirm');
  els.backupDialog = byId('backup-dialog');
  els.backupDownload = byId('backup-download');
  els.backupFile = byId('backup-file');
  els.backupSummary = byId('backup-summary');
  els.backupImport = byId('backup-import');
  els.backupError = byId('backup-error');
  els.materialsPrint = byId('materials-print');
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
