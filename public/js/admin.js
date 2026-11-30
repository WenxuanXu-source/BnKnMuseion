import { lookupIsbn } from './metadata.js';
import { RepositoryLibraryStore } from './repository-store.js';
import { csvTemplate, parseBulkImport } from './bulk-import.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const repositoryConfigKey = 'museion_github_config_v1';
const repositoryTokenKey = 'museion_github_token_v1';
const rememberedTokenKey = 'museion_github_token_remembered_v1';

const state = {
  library: null,
  setupRequired: false,
  mode: 'local',
  authMode: 'local',
  localAvailable: true,
  repository: null,
  githubIdentity: null,
  view: 'overview',
  bookLookupToken: 0,
  standaloneLookupToken: 0,
  ocrCandidate: null,
  bulkRecords: [],
};

const statusLabels = {
  verified: '已核驗',
  unverified: '待核驗',
  'needs-review': '需要覆核',
  demo: '示範資料',
};
const archiveLabels = { available: '可閱讀', planned: '籌備中', unavailable: '尚未數位化' };
const kindLabels = { bear: '小熊', rabbit: '兔子', cat: '貓', deer: '鹿', animal: '其他動物', plant: '植物', lamp: '燈', globe: '地球儀', other: '其他' };
const placementLabels = { shelf: '格子內', top: '書架頂層' };

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function showToast(message, error = false) {
  const toast = $('#admin-toast');
  toast.textContent = message;
  toast.classList.toggle('error', error);
  toast.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => { toast.hidden = true; }, 4500);
}

async function api(path, options = {}) {
  if (state.mode === 'repository') {
    try {
      if (path.startsWith('/api/admin/books/lookup')) {
        const url = new URL(path, window.location.origin);
        return await lookupIsbn(url.searchParams.get('isbn'));
      }
      return await state.repository.adminRequest(path, options);
    } catch (error) {
      if (error.status === 401 && !$('#app-view').hidden) {
        clearRepositoryToken();
        state.library = null;
        showRepositoryAuth('GitHub token 已失效或沒有權限，請重新連接。');
      }
      throw error;
    }
  }

  const formData = options.body instanceof FormData;
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(options.body && !formData ? { 'Content-Type': 'application/json' } : {}) },
    ...options,
  });
  let payload = null;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok) {
    if (response.status === 401 && !$('#app-view').hidden) {
      state.library = null;
      showAuth(false, '登入已過期，請重新輸入管理密碼。');
    }
    throw new Error(payload?.error || `請求失敗（${response.status}）`);
  }
  return payload;
}

function formValues(form) {
  const values = {};
  for (const field of form.elements) {
    if (!field.name) continue;
    values[field.name] = field.type === 'checkbox' ? field.checked : field.value.trim();
  }
  return values;
}

function fillForm(form, data) {
  for (const field of form.elements) {
    if (!field.name || !(field.name in data)) continue;
    if (field.type === 'checkbox') field.checked = Boolean(data[field.name]);
    else field.value = data[field.name] ?? '';
  }
}

function clearFormError(dialog) {
  const error = $('[data-form-error]', dialog);
  error.hidden = true;
  error.textContent = '';
}

function showFormError(dialog, message) {
  const error = $('[data-form-error]', dialog);
  error.textContent = message;
  error.hidden = false;
  error.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function parseCreators(value) {
  return String(value || '').split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 20).map((line) => {
    if (line.includes(',')) {
      const [family, ...givenParts] = line.split(',').map((part) => part.trim());
      const given = givenParts.join(', ');
      return { family, given, name: [given, family].filter(Boolean).join(' ') };
    }
    const parts = line.split(/\s+/);
    if (parts.length === 1) return { family: '', given: '', name: line };
    return { family: parts.at(-1), given: parts.slice(0, -1).join(' '), name: line };
  });
}

function serializeCreators(creators) {
  if (!Array.isArray(creators)) return '';
  return creators.map((creator) => {
    if (creator.family || creator.given) return [creator.family, creator.given].filter(Boolean).join(', ');
    return creator.name || '';
  }).filter(Boolean).join('\n');
}

function creatorDisplay(creators) {
  return (creators || []).map((creator) => creator.name || [creator.given, creator.family].filter(Boolean).join(' ')).filter(Boolean).join('、');
}

function safeUrl(value) {
  const url = String(value || '').trim();
  return /^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url) ? url : '';
}

function statusPill(status) {
  return element('span', `status-pill status-${status}`, statusLabels[status] || status || '待核驗');
}

function setView(view) {
  state.view = view;
  $$('[data-view-panel]').forEach((panel) => { panel.hidden = panel.dataset.viewPanel !== view; });
  $$('.admin-nav [data-view]').forEach((button) => button.classList.toggle('is-active', button.dataset.view === view));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function populateShelfSelects() {
  const shelves = [...(state.library?.shelves || [])].sort((a, b) => a.row - b.row || a.column - b.column);
  $$('select[name="shelfId"]').forEach((select) => {
    const current = select.value;
    const first = select.firstElementChild?.cloneNode(true) || element('option', '', '不指定');
    first.value = '';
    select.replaceChildren(first);
    shelves.forEach((shelf) => select.append(new Option(shelf.name, shelf.id)));
    select.value = current;
  });
  const filter = $('#book-shelf-filter');
  const currentFilter = filter.value;
  filter.replaceChildren(new Option('全部格子', ''));
  shelves.forEach((shelf) => filter.append(new Option(shelf.name, shelf.id)));
  filter.value = currentFilter;
}

function renderOverview() {
  const library = state.library;
  const books = library.books || [];
  const verified = books.filter((book) => book.verificationStatus === 'verified').length;
  const placeholders = library.shelves.filter((shelf) => shelf.isPlaceholder).length;
  const demos = books.filter((book) => book.isDemo).length;
  $('#metric-books').textContent = books.length;
  $('#metric-verified').textContent = verified;
  $('#metric-shelves').textContent = library.shelves.length;
  $('#metric-animals').textContent = library.ornaments.length;

  const notice = $('#data-notice');
  const messages = [];
  if (placeholders) messages.push(`${placeholders} 個格子仍是示範布局`);
  if (demos) messages.push(`${demos} 本是示範藏書`);
  if (books.length - verified) messages.push(`${books.length - verified} 本尚待完成版本核驗`);
  notice.hidden = !messages.length;
  notice.textContent = messages.length ? `${messages.join('；')}。請依實際照片與實體書逐項替換、核對。` : '';

  const percent = books.length ? Math.round(verified / books.length * 100) : 0;
  $('#verification-progress').style.width = `${percent}%`;
  $('#verification-summary').textContent = books.length ? `${verified} / ${books.length} 本已核驗（${percent}%）` : '尚未新增藏書。';

  const summary = $('#shelf-summary');
  summary.replaceChildren();
  [...library.shelves].sort((a, b) => a.row - b.row || a.column - b.column).forEach((shelf) => {
    const count = books.filter((book) => book.shelfId === shelf.id).length;
    const row = element('div', 'shelf-summary-row');
    row.append(element('span', '', shelf.name), element('span', '', `${count} 本`));
    summary.append(row);
  });

  const recent = $('#recent-books');
  recent.replaceChildren();
  const sorted = [...books].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 6);
  if (!sorted.length) recent.append(element('div', 'empty-state', '還沒有藏書紀錄。'));
  sorted.forEach((book) => {
    const row = element('div', 'simple-list-row');
    row.append(element('span', '', book.title), element('span', '', statusLabels[book.verificationStatus] || '待核驗'));
    recent.append(row);
  });
}

function renderShelves() {
  const grid = $('#shelf-card-grid');
  grid.replaceChildren();
  const shelves = [...state.library.shelves].sort((a, b) => a.row - b.row || a.column - b.column);
  if (!shelves.length) {
    grid.append(element('div', 'empty-state', '尚未建立格子。'));
    return;
  }
  shelves.forEach((shelf) => {
    const books = state.library.books.filter((book) => book.shelfId === shelf.id);
    const ornaments = state.library.ornaments.filter((ornament) => ornament.shelfId === shelf.id);
    const card = element('article', 'shelf-card');
    if (shelf.isPlaceholder) card.append(element('span', 'placeholder-badge', '示範格子'));
    card.append(element('h2', '', shelf.name));
    card.append(element('p', '', shelf.description || '尚無格子說明。'));
    card.append(element('div', 'shelf-position', `ROW ${shelf.row} · COLUMN ${shelf.column} · ${shelf.rowSpan}×${shelf.columnSpan}`));
    const stats = element('div', 'shelf-card-stats');
    stats.append(element('span', '', `${books.length} 本書`), element('span', '', `${ornaments.length} 個小物件`));
    card.append(stats);
    const actions = element('div', 'shelf-card-actions');
    const addBook = element('button', 'button secondary small', '放一本書');
    addBook.type = 'button';
    addBook.addEventListener('click', () => openBookDialog(null, null, { shelfId: shelf.id }));
    const edit = element('button', 'button ghost small', '編輯');
    edit.type = 'button';
    edit.addEventListener('click', () => openShelfDialog(shelf));
    const remove = element('button', 'button danger small', '刪除');
    remove.type = 'button';
    remove.addEventListener('click', () => deleteShelf(shelf));
    actions.append(addBook, edit, remove);
    card.append(actions);
    grid.append(card);
  });
}

function sortedShelfBooks(shelfId) {
  return state.library.books.filter((book) => book.shelfId === shelfId).sort((a, b) => a.position - b.position || String(a.id).localeCompare(String(b.id)));
}

function renderBooks() {
  const query = $('#book-search').value.trim().toLowerCase();
  const shelfFilter = $('#book-shelf-filter').value;
  const statusFilter = $('#book-status-filter').value;
  const shelfOrder = new Map([...state.library.shelves].sort((a, b) => a.row - b.row || a.column - b.column).map((shelf, index) => [shelf.id, index]));
  const books = state.library.books.filter((book) => {
    const haystack = `${book.title} ${book.originalTitle} ${creatorDisplay(book.authors)} ${book.isbn13} ${book.isbn10}`.toLowerCase();
    return (!query || haystack.includes(query)) && (!shelfFilter || book.shelfId === shelfFilter) && (!statusFilter || book.verificationStatus === statusFilter);
  }).sort((a, b) => {
    const shelfCompare = (shelfOrder.get(a.shelfId) ?? 999) - (shelfOrder.get(b.shelfId) ?? 999);
    return shelfCompare || a.position - b.position || String(a.id).localeCompare(String(b.id));
  });

  $('#book-result-count').textContent = `${books.length} / ${state.library.books.length} 本`;
  const body = $('#books-table-body');
  body.replaceChildren();
  if (!books.length) {
    const row = element('tr');
    const cell = element('td', 'empty-state', '沒有符合條件的藏書。');
    cell.colSpan = 7;
    row.append(cell);
    body.append(row);
    return;
  }

  books.forEach((book) => {
    const shelf = state.library.shelves.find((item) => item.id === book.shelfId);
    const row = element('tr');
    const titleCell = element('td', 'book-title-cell');
    titleCell.append(element('strong', '', book.title));
    const sub = [book.edition, book.publicationYear, book.isDemo ? '示範資料' : ''].filter(Boolean).join(' · ');
    if (sub) titleCell.append(element('small', '', sub));
    row.append(titleCell, element('td', '', creatorDisplay(book.authors) || '—'), element('td', '', shelf?.name || '未歸格'), element('td', '', book.isbn13 || book.isbn10 || '—'));
    const statusCell = element('td');
    statusCell.append(statusPill(book.verificationStatus));
    row.append(statusCell);

    const orderCell = element('td');
    const orderActions = element('div', 'row-actions');
    const shelfBooks = sortedShelfBooks(book.shelfId);
    const index = shelfBooks.findIndex((item) => item.id === book.id);
    const up = element('button', '', '↑');
    up.type = 'button';
    up.title = '在本格中向前移';
    up.setAttribute('aria-label', `將《${book.title}》向前移`);
    up.disabled = !book.shelfId || index <= 0;
    up.addEventListener('click', () => moveBook(book, -1));
    const down = element('button', '', '↓');
    down.type = 'button';
    down.title = '在本格中向後移';
    down.setAttribute('aria-label', `將《${book.title}》向後移`);
    down.disabled = !book.shelfId || index < 0 || index >= shelfBooks.length - 1;
    down.addEventListener('click', () => moveBook(book, 1));
    orderActions.append(up, down);
    orderCell.append(orderActions);
    row.append(orderCell);

    const actionCell = element('td');
    const actions = element('div', 'row-actions');
    const edit = element('button', '', '編輯');
    edit.type = 'button';
    edit.addEventListener('click', () => openBookDialog(book));
    const remove = element('button', 'delete-action', '刪除');
    remove.type = 'button';
    remove.addEventListener('click', () => deleteBook(book));
    actions.append(edit, remove);
    actionCell.append(actions);
    row.append(actionCell);
    body.append(row);
  });
}

function renderOrnaments() {
  const grid = $('#ornament-grid');
  grid.replaceChildren();
  if (!state.library.ornaments.length) {
    grid.append(element('div', 'empty-state', '尚未新增小動物或頂層擺設。'));
    return;
  }
  [...state.library.ornaments].sort((a, b) => a.placement.localeCompare(b.placement) || a.position - b.position).forEach((ornament) => {
    const shelf = state.library.shelves.find((item) => item.id === ornament.shelfId);
    const card = element('article', 'ornament-card');
    const imageWrap = element('div', 'ornament-image');
    if (ornament.imageUrl) {
      const image = element('img');
      image.src = ornament.imageUrl;
      image.alt = ornament.name;
      image.addEventListener('error', () => { image.replaceWith(element('span', '', ornament.name.slice(0, 1))); }, { once: true });
      imageWrap.append(image);
    } else {
      const fallback = `/assets/animals/${ornament.kind}.svg`;
      const image = element('img');
      image.src = fallback;
      image.alt = ornament.name;
      image.addEventListener('error', () => { image.replaceWith(element('span', '', ornament.name.slice(0, 1))); }, { once: true });
      imageWrap.append(image);
    }
    const info = element('div');
    info.append(element('h2', '', ornament.name));
    info.append(element('p', '', `${kindLabels[ornament.kind] || ornament.kind} · ${placementLabels[ornament.placement] || ornament.placement}`));
    info.append(element('p', '', ornament.placement === 'top' ? '書架頂層' : shelf?.name || '未指定格子'));
    info.append(element('p', '', ornament.message || '沒有問候語'));
    const actions = element('div', 'row-actions');
    const edit = element('button', '', '編輯');
    edit.type = 'button';
    edit.addEventListener('click', () => openOrnamentDialog(ornament));
    const remove = element('button', 'delete-action', '刪除');
    remove.type = 'button';
    remove.addEventListener('click', () => deleteOrnament(ornament));
    actions.append(edit, remove);
    info.append(actions);
    card.append(imageWrap, info);
    grid.append(card);
  });
}

function renderAll() {
  populateShelfSelects();
  renderOverview();
  renderShelves();
  renderBooks();
  renderOrnaments();
  updateImportMode();
}

async function refreshLibrary() {
  state.library = state.mode === 'repository' ? await state.repository.load() : await api('/api/admin/library');
  renderAll();
  updateRepositoryStatus();
}

function setAuthMode(mode) {
  state.authMode = mode;
  $$('[data-auth-mode]').forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.authMode === mode));
    button.hidden = button.dataset.authMode === 'local' && !state.localAvailable;
  });
  $('#github-auth-form').hidden = mode !== 'repository';
  $('#auth-form').hidden = mode !== 'local';
  if (mode === 'repository') {
    $('#auth-title').textContent = '以 GitHub 管理藏書';
    $('#auth-note').textContent = '透過細權限 token 直接更新倉庫中的藏書 JSON；前台可繼續使用 GitHub Pages。';
  } else {
    $('#auth-title').textContent = state.setupRequired ? '建立管理員' : '打開管理後台';
    $('#auth-note').textContent = state.setupRequired ? '首次使用請設定至少 12 個字元的管理密碼。密碼會以 scrypt 雜湊儲存，不會以明文保存。' : '輸入管理密碼，整理書架、藏書與版本資料。';
  }
}

function showAuth(setupRequired, message = '') {
  state.mode = 'local';
  state.setupRequired = setupRequired;
  state.authMode = 'local';
  state.localAvailable = true;
  $('#app-view').hidden = true;
  $('#auth-view').hidden = false;
  setAuthMode('local');
  $('#confirm-field').hidden = !setupRequired;
  $('#auth-confirm').required = setupRequired;
  $('#auth-password').autocomplete = setupRequired ? 'new-password' : 'current-password';
  $('#auth-submit').textContent = setupRequired ? '建立管理員並登入' : '登入';
  $('#auth-error').hidden = !message;
  $('#auth-error').textContent = message;
  $('#auth-password').value = '';
  $('#auth-confirm').value = '';
  window.setTimeout(() => $('#auth-password').focus(), 0);
}

function readStorage(key, storage = localStorage) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadRepositoryConfig() {
  const saved = readStorage(repositoryConfigKey);
  return {
    repository: saved?.repository || '',
    branch: saved?.branch || 'main',
    path: saved?.path || 'public/api/library',
  };
}

function loadRepositoryToken() {
  const session = sessionStorage.getItem(repositoryTokenKey);
  if (session) return session;
  const remembered = readStorage(rememberedTokenKey);
  if (remembered?.expiresAt > Date.now()) return remembered.token;
  localStorage.removeItem(rememberedTokenKey);
  return '';
}

function storeRepositoryToken(token, remember) {
  sessionStorage.setItem(repositoryTokenKey, token);
  if (remember) {
    localStorage.setItem(rememberedTokenKey, JSON.stringify({ token, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 }));
  } else {
    localStorage.removeItem(rememberedTokenKey);
  }
}

function clearRepositoryToken() {
  sessionStorage.removeItem(repositoryTokenKey);
  localStorage.removeItem(rememberedTokenKey);
}

function showRepositoryAuth(message = '', config = loadRepositoryConfig()) {
  state.mode = 'repository';
  state.authMode = 'repository';
  state.library = null;
  $('#app-view').hidden = true;
  $('#auth-view').hidden = false;
  setAuthMode('repository');
  $('#github-repo').value = config.repository || '';
  $('#github-branch').value = config.branch || 'main';
  $('#github-path').value = config.path || 'public/api/library';
  $('#github-token').value = '';
  $('#github-remember').checked = false;
  $('#github-auth-error').hidden = !message;
  $('#github-auth-error').textContent = message;
  window.setTimeout(() => (config.repository ? $('#github-token') : $('#github-repo')).focus(), 0);
}

function updateRepositoryStatus() {
  const status = $('#repository-status');
  if (state.mode !== 'repository' || !state.repository) {
    status.hidden = true;
    return;
  }
  status.hidden = false;
  status.textContent = `${state.repository.owner}/${state.repository.repo} · ${state.repository.branch}`;
  status.title = state.repository.lastCommit ? `Last commit: ${state.repository.lastCommit}` : 'Not committed yet';
}

async function connectRepository({ token, config, remember }) {
  const [owner, repo, extra] = String(config.repository || '').trim().split('/');
  if (!owner || !repo || extra) throw new Error('請以 owner/repository 格式填寫 GitHub 倉庫。');
  const store = new RepositoryLibraryStore({ owner, repo, branch: config.branch, path: config.path, token });
  const identity = await store.verify();
  if (!identity.canPush) throw new Error('這個 token 對所選倉庫沒有 push 權限，請檢查 Contents: Read and write。');
  await store.load();
  state.repository = store;
  state.githubIdentity = identity;
  state.mode = 'repository';
  storeRepositoryToken(token, remember);
  localStorage.setItem(repositoryConfigKey, JSON.stringify(config));
  await showApp();
  showToast(`已連接 ${identity.login} 的 GitHub 倉庫。`);
}

async function showApp() {
  $('#auth-view').hidden = true;
  $('#app-view').hidden = false;
  setView(state.view);
  await refreshLibrary();
}

function openDialog(dialog) {
  clearFormError(dialog);
  dialog.showModal();
}

function openShelfDialog(shelf = null) {
  const dialog = $('#shelf-dialog');
  const form = $('#shelf-form');
  form.reset();
  $('#shelf-dialog-title').textContent = shelf ? '編輯格子' : '新增格子';
  const nextRow = shelf?.row || Math.max(0, ...state.library.shelves.map((item) => item.row)) + 1;
  const nextColumn = shelf?.column || 1;
  fillForm(form, shelf || { name: '', description: '', referencePhoto: '', row: nextRow, column: nextColumn, rowSpan: 1, columnSpan: 1, isPlaceholder: true });
  openDialog(dialog);
}

async function submitShelf(event) {
  event.preventDefault();
  const dialog = $('#shelf-dialog');
  const form = $('#shelf-form');
  const values = formValues(form);
  const id = values.id;
  delete values.id;
  for (const key of ['row', 'column', 'rowSpan', 'columnSpan']) values[key] = Number(values[key]);
  const submit = $('button[type="submit"]', form);
  submit.disabled = true;
  try {
    await api(id ? `/api/admin/shelves/${encodeURIComponent(id)}` : '/api/admin/shelves', { method: id ? 'PUT' : 'POST', body: JSON.stringify(values) });
    dialog.close();
    await refreshLibrary();
    showToast('格子已儲存。');
  } catch (error) {
    showFormError(dialog, error.message);
  } finally {
    submit.disabled = false;
  }
}

async function deleteShelf(shelf) {
  const count = state.library.books.filter((book) => book.shelfId === shelf.id).length;
  const message = count ? `「${shelf.name}」仍有 ${count} 本書。確定要連同這些書籍一起刪除嗎？` : `確定要刪除「${shelf.name}」嗎？`;
  if (!window.confirm(message)) return;
  try {
    await api(`/api/admin/shelves/${encodeURIComponent(shelf.id)}?cascade=${count ? 'true' : 'false'}`, { method: 'DELETE' });
    await refreshLibrary();
    showToast('格子已刪除。');
  } catch (error) {
    showToast(error.message, true);
  }
}

function openBookDialog(book = null, candidate = null, preset = {}) {
  const dialog = $('#book-dialog');
  const form = $('#book-form');
  form.reset();
  $('#book-dialog-title').textContent = book ? '編輯藏書' : '新增藏書';
  const defaultShelfId = preset.shelfId || book?.shelfId || state.library.shelves[0]?.id || '';
  const nextPosition = defaultShelfId ? Math.max(-1, ...sortedShelfBooks(defaultShelfId).map((item) => item.position)) + 1 : 0;
  const base = {
    id: book?.id || '',
    title: book?.title || candidate?.title || '',
    spineTitle: book?.spineTitle || candidate?.title || '',
    originalTitle: book?.originalTitle || candidate?.originalTitle || '',
    subtitle: book?.subtitle || candidate?.subtitle || '',
    isbn13: book?.isbn13 || candidate?.isbn13 || '',
    isbn10: book?.isbn10 || candidate?.isbn10 || '',
    publisher: book?.publisher || candidate?.publisher || '',
    publicationPlace: book?.publicationPlace || candidate?.publicationPlace || '',
    publicationYear: book?.publicationYear || candidate?.publicationYear || '',
    publicationDate: book?.publicationDate || candidate?.publicationDate || '',
    edition: book?.edition || candidate?.edition || '',
    language: book?.language || candidate?.language || '',
    pages: book?.pages || candidate?.pages || '',
    physicalDescription: book?.physicalDescription || candidate?.physicalDescription || '',
    series: book?.series || '',
    shelfId: defaultShelfId,
    position: book?.position ?? nextPosition,
    coverUrl: book?.coverUrl || '',
    archiveUrl: book?.archiveUrl || '',
    archiveStatus: book?.archiveStatus || 'planned',
    primaryColor: book?.primaryColor || '#8b9a7b',
    textColor: book?.textColor || '#fffaf0',
    height: book?.height || 220,
    thickness: book?.thickness || 38,
    verificationStatus: book?.verificationStatus || (candidate ? 'needs-review' : 'unverified'),
    metadataSource: book?.metadataSource || candidate?.source || '',
    metadataSourceUrl: book?.metadataSourceUrl || candidate?.sourceUrl || '',
    metadataCheckedAt: book?.metadataCheckedAt || (candidate ? new Date().toISOString() : ''),
    isDemo: book?.isDemo || false,
    notes: book?.notes || candidate?.notes || '',
    authors: serializeCreators(book?.authors || candidate?.authors || []),
    translators: serializeCreators(book?.translators || candidate?.translators || []),
    lookupIsbn: candidate?.isbn13 || book?.isbn13 || book?.isbn10 || '',
  };
  populateShelfSelects();
  fillForm(form, base);
  $('#book-candidates').replaceChildren();
  $('#book-lookup-message').textContent = candidate ? '候選資料已帶入表單，請逐項核對後再儲存。' : '';
  $('#book-lookup-message').className = 'lookup-message';
  updateSpinePreview();
  openDialog(dialog);
}

function updateSpinePreview() {
  const form = $('#book-form');
  const preview = $('#spine-preview');
  const title = form.elements.spineTitle.value.trim() || form.elements.title.value.trim() || '書名';
  preview.style.background = form.elements.primaryColor.value || '#8b9a7b';
  preview.style.color = form.elements.textColor.value || '#fffaf0';
  preview.style.height = `${Math.max(120, Math.min(220, Number(form.elements.height.value) || 220))}px`;
  preview.style.width = `${Math.max(30, Math.min(68, Number(form.elements.thickness.value) || 38))}px`;
  $('#spine-preview-title').textContent = title;
  $('#spine-preview-title').lang = form.elements.language.value.trim();
}

async function submitBook(event) {
  event.preventDefault();
  const dialog = $('#book-dialog');
  const form = $('#book-form');
  const values = formValues(form);
  const id = values.id;
  delete values.id;
  delete values.lookupIsbn;
  values.authors = parseCreators(values.authors);
  values.translators = parseCreators(values.translators);
  if (!values.spineTitle) values.spineTitle = values.title;
  for (const key of ['height', 'thickness', 'position']) values[key] = Number(values[key]);
  values.pages = values.pages === '' ? null : Number(values.pages);
  values.shelfId = values.shelfId || null;
  const submit = $('button[type="submit"]', form);
  submit.disabled = true;
  try {
    await api(id ? `/api/admin/books/${encodeURIComponent(id)}` : '/api/admin/books', { method: id ? 'PUT' : 'POST', body: JSON.stringify(values) });
    dialog.close();
    await refreshLibrary();
    showToast('藏書資料已儲存。');
  } catch (error) {
    showFormError(dialog, error.message);
  } finally {
    submit.disabled = false;
  }
}

async function deleteBook(book) {
  if (!window.confirm(`確定要刪除《${book.title}》嗎？此操作無法復原。`)) return;
  try {
    await api(`/api/admin/books/${encodeURIComponent(book.id)}`, { method: 'DELETE' });
    await refreshLibrary();
    showToast('藏書已刪除。');
  } catch (error) {
    showToast(error.message, true);
  }
}

async function moveBook(book, direction) {
  const books = sortedShelfBooks(book.shelfId);
  const index = books.findIndex((item) => item.id === book.id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= books.length) return;
  [books[index], books[target]] = [books[target], books[index]];
  try {
    await api('/api/admin/books/reorder', { method: 'POST', body: JSON.stringify({ books: books.map((item, position) => ({ id: item.id, shelfId: item.shelfId, position })) }) });
    await refreshLibrary();
    showToast('書籍順序已更新。');
  } catch (error) {
    showToast(error.message, true);
  }
}

function lookupMessage(container, message, kind = '') {
  container.textContent = message;
  container.className = `lookup-message ${kind}`.trim();
}

function renderCandidates(container, lookup, context) {
  container.replaceChildren();
  if (lookup.warning) lookupMessage(context === 'book' ? $('#book-lookup-message') : $('#lookup-message'), lookup.warning, 'warning');
  lookup.candidates.forEach((candidate, index) => {
    const card = element('article', 'candidate-card');
    card.append(element('span', 'candidate-source', candidate.source));
    card.append(element('h3', '', candidate.title || '書名不詳'));
    const details = [
      creatorDisplay(candidate.authors),
      [candidate.publicationPlace, candidate.publisher, candidate.publicationYear].filter(Boolean).join(' · '),
      [candidate.edition, candidate.language, candidate.pages ? `${candidate.pages} 頁` : ''].filter(Boolean).join(' · '),
      candidate.isbn13 || candidate.isbn10,
    ].filter(Boolean);
    details.forEach((detail) => card.append(element('p', '', detail)));
    if (candidate.sourceUrl && safeUrl(candidate.sourceUrl)) {
      const source = element('a', '', '查看來源');
      source.href = candidate.sourceUrl;
      source.target = '_blank';
      source.rel = 'noreferrer noopener';
      source.style.fontSize = '0.7rem';
      card.append(source);
    }
    const apply = element('button', 'button secondary small', context === 'book' ? '套用此候選（仍需人工核對）' : '以此候選新增藏書');
    apply.type = 'button';
    apply.addEventListener('click', () => {
      if (context === 'book') {
        applyBookCandidate(candidate);
      } else {
        openBookDialog(null, candidate);
      }
    });
    card.append(apply);
    container.append(card);
  });
}

async function lookupBookIsbn() {
  const form = $('#book-form');
  const isbn = form.elements.lookupIsbn.value.trim();
  const message = $('#book-lookup-message');
  const button = $('#book-lookup-button');
  if (!isbn) {
    lookupMessage(message, '請先輸入 ISBN。', 'error');
    return;
  }
  const token = ++state.bookLookupToken;
  button.disabled = true;
  lookupMessage(message, '正在向 Open Library 與 Google Books 查詢候選版本…');
  $('#book-candidates').replaceChildren();
  try {
    const lookup = await api(`/api/admin/books/lookup?isbn=${encodeURIComponent(isbn)}`);
    if (token !== state.bookLookupToken) return;
    renderCandidates($('#book-candidates'), lookup, 'book');
  } catch (error) {
    if (token !== state.bookLookupToken) return;
    lookupMessage(message, error.message, 'error');
  } finally {
    if (token === state.bookLookupToken) button.disabled = false;
  }
}

function applyBookCandidate(candidate) {
  const form = $('#book-form');
  const values = {
    title: candidate.title || form.elements.title.value,
    spineTitle: candidate.title || form.elements.title.value,
    originalTitle: candidate.originalTitle || '',
    subtitle: candidate.subtitle || '',
    isbn13: candidate.isbn13 || '',
    isbn10: candidate.isbn10 || '',
    authors: serializeCreators(candidate.authors),
    translators: serializeCreators(candidate.translators),
    publisher: candidate.publisher || '',
    publicationPlace: candidate.publicationPlace || '',
    publicationYear: candidate.publicationYear || '',
    publicationDate: candidate.publicationDate || '',
    edition: candidate.edition || '',
    language: candidate.language || '',
    pages: candidate.pages || '',
    physicalDescription: candidate.physicalDescription || '',
    metadataSource: candidate.source || '',
    metadataSourceUrl: candidate.sourceUrl || '',
    metadataCheckedAt: new Date().toISOString(),
    verificationStatus: 'needs-review',
  };
  fillForm(form, values);
  form.elements.lookupIsbn.value = candidate.isbn13 || candidate.isbn10 || form.elements.lookupIsbn.value;
  const existingNotes = form.elements.notes.value.trim();
  form.elements.notes.value = [existingNotes, candidate.notes].filter(Boolean).join('\n');
  lookupMessage($('#book-lookup-message'), '已套用候選資料，狀態改為「需要覆核」。請核對譯者、出版地與版次後再決定是否標記已核驗。', 'warning');
  updateSpinePreview();
}

async function standaloneLookup(event) {
  event.preventDefault();
  const form = $('#standalone-lookup-form');
  const isbn = form.elements.isbn.value.trim();
  const message = $('#lookup-message');
  if (!isbn) return;
  const token = ++state.standaloneLookupToken;
  lookupMessage(message, '正在查詢候選版本…');
  $('#standalone-candidates').replaceChildren();
  try {
    const lookup = await api(`/api/admin/books/lookup?isbn=${encodeURIComponent(isbn)}`);
    if (token !== state.standaloneLookupToken) return;
    renderCandidates($('#standalone-candidates'), lookup, 'standalone');
  } catch (error) {
    if (token !== state.standaloneLookupToken) return;
    lookupMessage(message, error.message, 'error');
  }
}

function updateImportMode() {
  const repositoryMode = state.mode === 'repository';
  $('#ocr-mode-notice').hidden = !repositoryMode;
  $('#ocr-analyze').disabled = repositoryMode;
  $('#ocr-photo').disabled = repositoryMode;
  $('#ocr-camera').disabled = repositoryMode;
  $('#ocr-shelf').disabled = repositoryMode;
}

function clearOcrResult() {
  state.ocrCandidate = null;
  $('#ocr-result').hidden = true;
  $('#ocr-preview').removeAttribute('src');
  $('#ocr-fields').replaceChildren();
  $('#ocr-warnings').replaceChildren();
  $('#ocr-text').textContent = '';
}

function readFileAsDataUrl(file) {
  return new Promise((resolvePromise, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolvePromise(String(reader.result));
    reader.onerror = () => reject(new Error('無法讀取照片。'));
    reader.readAsDataURL(file);
  });
}

function renderOcrResult(result, previewUrl) {
  state.ocrCandidate = result;
  const fields = result.fields || {};
  const labels = {
    title: '書名',
    authors: '著者',
    translators: '譯者',
    isbn13: 'ISBN-13',
    isbn10: 'ISBN-10',
    publisher: '出版社',
    publicationPlace: '出版地',
    publicationYear: '出版年',
    publicationDate: '出版日期',
    edition: '版次',
    pages: '頁數',
  };
  const fieldList = $('#ocr-fields');
  fieldList.replaceChildren();
  for (const [key, label] of Object.entries(labels)) {
    const value = fields[key];
    const display = Array.isArray(value) ? creatorDisplay(value) : value;
    if (display === undefined || display === null || display === '') continue;
    fieldList.append(element('dt', '', label), element('dd', '', display));
  }
  if (!fieldList.childElementCount) fieldList.append(element('dt', '', '狀態'), element('dd', '', '未找到明確欄位，請查看原始文字後手動輸入。'));
  const warnings = $('#ocr-warnings');
  warnings.replaceChildren();
  (result.warnings || []).forEach((warning) => warnings.append(element('li', '', warning)));
  $('#ocr-preview').src = previewUrl;
  $('#ocr-text').textContent = result.text || '（沒有辨識到文字）';
  $('#ocr-result').hidden = false;
  lookupMessage($('#ocr-status'), `辨識完成，共 ${result.text ? result.text.split('\n').length : 0} 行。請核對後帶入表單。`);
}

async function analyzeCopyrightPage() {
  if (state.mode === 'repository') return;
  const file = $('#ocr-photo').files[0] || $('#ocr-camera').files[0];
  if (!file) {
    lookupMessage($('#ocr-status'), '請先選擇或拍攝一張版權頁照片。', 'error');
    return;
  }
  if (file.size > 12_000_000) {
    lookupMessage($('#ocr-status'), '照片請小於 12 MB。', 'error');
    return;
  }
  const button = $('#ocr-analyze');
  button.disabled = true;
  clearOcrResult();
  lookupMessage($('#ocr-status'), '正在進行本機 OCR；首次辨識可能需要較久…');
  try {
    const previewUrl = await readFileAsDataUrl(file);
    const body = new FormData();
    body.append('photo', file, file.name);
    const result = await api('/api/admin/import/copyright-page', { method: 'POST', body });
    renderOcrResult(result, previewUrl);
  } catch (error) {
    lookupMessage($('#ocr-status'), error.message, 'error');
  } finally {
    button.disabled = state.mode === 'repository';
  }
}

function importOcrToBook() {
  if (!state.ocrCandidate) return;
  const fields = state.ocrCandidate.fields || {};
  openBookDialog(null, {
    ...fields,
    source: fields.metadataSource,
    sourceUrl: fields.metadataSourceUrl,
  }, { shelfId: $('#ocr-shelf').value });
}

function resetBulkPreview() {
  state.bulkRecords = [];
  $('#bulk-result').hidden = true;
  $('#bulk-result-body').replaceChildren();
  $('#bulk-import').disabled = true;
  $('#bulk-import').textContent = '確認匯入';
}

function renderBulkRecords(records) {
  state.bulkRecords = records;
  const body = $('#bulk-result-body');
  body.replaceChildren();
  let valid = 0;
  records.forEach((record) => {
    const book = record.book;
    if (book) valid += 1;
    const row = element('tr');
    const shelf = state.library.shelves.find((entry) => entry.id === book?.shelfId);
    row.append(
      element('td', '', record.row),
      element('td', '', book?.title || '—'),
      element('td', '', book?.isbn13 || book?.isbn10 || '—'),
      element('td', '', shelf?.name || (book ? '未歸格' : '—')),
      element('td', record.error ? 'import-row-error' : 'import-row-ok', record.error || '可匯入'),
    );
    body.append(row);
  });
  const issues = records.length - valid;
  $('#bulk-result').hidden = false;
  $('#bulk-import').disabled = issues > 0 || valid === 0;
  $('#bulk-import').textContent = `確認匯入 ${valid} 本書`;
  lookupMessage($('#bulk-status'), issues
    ? `${valid} 列可匯入，${issues} 列有錯；請修正後重新預覽。目前不會寫入任何書籍。`
    : `${valid} 本書全部通過前端校驗；確認後仍會由伺服器再驗證一次。`, issues ? 'error' : '');
}

async function previewBulkImport() {
  const file = $('#bulk-file').files[0];
  if (file && file.size > 5_000_000) {
    resetBulkPreview();
    lookupMessage($('#bulk-status'), '匯入檔案請小於 5 MB。', 'error');
    return;
  }
  try {
    const source = file ? await file.text() : $('#bulk-source').value;
    const records = parseBulkImport(source, {
      shelves: state.library.shelves,
      defaultShelfId: $('#bulk-default-shelf').value,
    });
    renderBulkRecords(records);
  } catch (error) {
    resetBulkPreview();
    lookupMessage($('#bulk-status'), error.message, 'error');
  }
}

async function submitBulkImport() {
  const records = state.bulkRecords;
  if (!records.length || records.some((record) => record.error)) return;
  const button = $('#bulk-import');
  button.disabled = true;
  lookupMessage($('#bulk-status'), '正在驗證並寫入整批書籍…');
  try {
    const result = await api('/api/admin/books/import', {
      method: 'POST',
      body: JSON.stringify({ books: records.map((record) => record.book) }),
    });
    resetBulkPreview();
    $('#bulk-source').value = '';
    $('#bulk-file').value = '';
    await refreshLibrary();
    lookupMessage($('#bulk-status'), `已匯入 ${result.imported} 本書。`);
    showToast(`已匯入 ${result.imported} 本書。`);
  } catch (error) {
    const details = error.issues?.slice(0, 8).map((issue) => `第 ${issue.row} 列：${issue.error}`).join('；');
    lookupMessage($('#bulk-status'), [error.message, details].filter(Boolean).join(' '), 'error');
  } finally {
    button.disabled = !state.bulkRecords.length || state.bulkRecords.some((record) => record.error);
  }
}

function downloadCsvTemplate() {
  const blob = new Blob([csvTemplate()], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'museion-books-template.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openOrnamentDialog(ornament = null) {
  const dialog = $('#ornament-dialog');
  const form = $('#ornament-form');
  form.reset();
  $('#ornament-dialog-title').textContent = ornament ? '編輯小物件' : '新增小物件';
  const nextPosition = Math.max(-1, ...state.library.ornaments.map((item) => item.position)) + 1;
  populateShelfSelects();
  fillForm(form, ornament || { name: '', kind: 'bear', placement: 'shelf', shelfId: state.library.shelves[0]?.id || '', imageUrl: '', animation: 'bounce', message: '', position: nextPosition });
  openDialog(dialog);
}

async function submitOrnament(event) {
  event.preventDefault();
  const dialog = $('#ornament-dialog');
  const form = $('#ornament-form');
  const values = formValues(form);
  const id = values.id;
  delete values.id;
  values.position = Number(values.position);
  values.shelfId = values.shelfId || null;
  const submit = $('button[type="submit"]', form);
  submit.disabled = true;
  try {
    await api(id ? `/api/admin/ornaments/${encodeURIComponent(id)}` : '/api/admin/ornaments', { method: id ? 'PUT' : 'POST', body: JSON.stringify(values) });
    dialog.close();
    await refreshLibrary();
    showToast('小物件已儲存。');
  } catch (error) {
    showFormError(dialog, error.message);
  } finally {
    submit.disabled = false;
  }
}

async function deleteOrnament(ornament) {
  if (!window.confirm(`確定要刪除「${ornament.name}」嗎？`)) return;
  try {
    await api(`/api/admin/ornaments/${encodeURIComponent(ornament.id)}`, { method: 'DELETE' });
    await refreshLibrary();
    showToast('小物件已刪除。');
  } catch (error) {
    showToast(error.message, true);
  }
}

$('#github-auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('#github-auth-error');
  const submit = $('#github-auth-submit');
  const config = {
    repository: $('#github-repo').value.trim(),
    branch: $('#github-branch').value.trim(),
    path: $('#github-path').value.trim(),
  };
  submit.disabled = true;
  error.hidden = true;
  try {
    await connectRepository({ token: $('#github-token').value.trim(), config, remember: $('#github-remember').checked });
  } catch (requestError) {
    error.textContent = requestError.message;
    error.hidden = false;
  } finally {
    submit.disabled = false;
    $('#github-token').value = '';
  }
});

$$('[data-auth-mode]').forEach((button) => button.addEventListener('click', () => {
  if (button.dataset.authMode === 'repository') showRepositoryAuth();
  else showAuth(false);
}));

$('#auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const password = $('#auth-password').value;
  const confirm = $('#auth-confirm').value;
  const error = $('#auth-error');
  if (state.setupRequired && password !== confirm) {
    error.textContent = '兩次輸入的密碼不一致。';
    error.hidden = false;
    return;
  }
  const submit = $('#auth-submit');
  submit.disabled = true;
  error.hidden = true;
  try {
    await api(state.setupRequired ? '/api/auth/setup' : '/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) });
    await showApp();
    showToast(state.setupRequired ? '管理員已建立。' : '已登入管理後台。');
  } catch (requestError) {
    error.textContent = requestError.message;
    error.hidden = false;
  } finally {
    submit.disabled = false;
  }
});

$$('.admin-nav [data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
$$('[data-goto]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.goto)));
$$('[data-add-shelf]').forEach((button) => button.addEventListener('click', () => openShelfDialog()));
$$('[data-add-book]').forEach((button) => button.addEventListener('click', () => openBookDialog()));
$$('[data-add-ornament]').forEach((button) => button.addEventListener('click', () => openOrnamentDialog()));
$$('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
$('#shelf-form').addEventListener('submit', submitShelf);
$('#book-form').addEventListener('submit', submitBook);
$('#ornament-form').addEventListener('submit', submitOrnament);
$('#book-lookup-button').addEventListener('click', lookupBookIsbn);
$('#book-form').addEventListener('input', (event) => {
  if (['spineTitle', 'title', 'primaryColor', 'textColor', 'height', 'thickness', 'language'].includes(event.target.name)) updateSpinePreview();
});
$('#book-form').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target.name === 'lookupIsbn') {
    event.preventDefault();
    lookupBookIsbn();
  }
});
$('#standalone-lookup-form').addEventListener('submit', standaloneLookup);
$('#ocr-analyze').addEventListener('click', analyzeCopyrightPage);
$('#ocr-to-form').addEventListener('click', importOcrToBook);
['#ocr-photo', '#ocr-camera'].forEach((selector) => $(selector).addEventListener('change', () => {
  clearOcrResult();
  lookupMessage($('#ocr-status'), '');
}));
$('#bulk-preview').addEventListener('click', previewBulkImport);
$('#bulk-import').addEventListener('click', submitBulkImport);
$('#bulk-template').addEventListener('click', downloadCsvTemplate);
['#bulk-file', '#bulk-source', '#bulk-default-shelf'].forEach((selector) => $(selector).addEventListener('change', () => {
  resetBulkPreview();
  lookupMessage($('#bulk-status'), '內容已變更，請重新檢查預覽。');
}));
$('#bulk-source').addEventListener('input', () => {
  resetBulkPreview();
  lookupMessage($('#bulk-status'), '內容已變更，請重新檢查預覽。');
});
$('#book-search').addEventListener('input', renderBooks);
$('#book-shelf-filter').addEventListener('change', renderBooks);
$('#book-status-filter').addEventListener('change', renderBooks);
$('#export-button').addEventListener('click', () => {
  if (state.mode === 'repository') {
    const blob = new Blob([`${JSON.stringify(state.library, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'museion-library.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    window.location.assign('/api/admin/export');
  }
  showToast('已開始匯出 library JSON。');
});
$('#logout-button').addEventListener('click', async () => {
  if (state.mode === 'repository') {
    clearRepositoryToken();
    state.repository = null;
    state.githubIdentity = null;
    state.library = null;
    showRepositoryAuth('已登出，GitHub token 已從此瀏覽器移除。');
    return;
  }
  try {
    await api('/api/auth/logout', { method: 'POST' });
    state.library = null;
    showAuth(false, '已登出。');
  } catch (error) {
    showToast(error.message, true);
  }
});

async function init() {
  const config = loadRepositoryConfig();
  try {
    const status = await api('/api/auth/status');
    if (status.mode === 'repository') {
      state.localAvailable = false;
      const token = loadRepositoryToken();
      const remember = Boolean(localStorage.getItem(rememberedTokenKey));
      if (token && config.repository) {
        try {
          await connectRepository({ token, config, remember });
          return;
        } catch (error) {
          clearRepositoryToken();
          showRepositoryAuth(error.message, config);
          return;
        }
      }
      showRepositoryAuth('', config);
      return;
    }
    if (status.authenticated) await showApp();
    else showAuth(status.setupRequired);
  } catch (error) {
    state.localAvailable = false;
    showRepositoryAuth(error.message, config);
  }
}

init();
