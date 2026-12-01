const $ = (selector, root = document) => root.querySelector(selector);

const state = {
  library: null,
  shelfOverlay: null,
  bookOverlay: null,
  shelfTrigger: null,
  bookTrigger: null,
  openingBook: false,
};

const animalKinds = new Set(['bear', 'rabbit', 'cat', 'deer', 'animal']);
const animalMessages = {
  bear: '小熊說：慢慢看，不著急。',
  rabbit: '小兔子豎起耳朵，聽見你來了。',
  cat: '小貓伸了一個長長的懶腰。',
  deer: '小鹿輕輕點頭，問你要不要歇一會兒。',
  animal: '小小住客向你問好。',
};
const verificationLabels = {
  verified: '已核驗',
  unverified: '待核驗',
  'needs-review': '需要覆核',
  demo: '示範資料',
};
const archiveLabels = {
  available: '可閱讀',
  planned: '籌備中',
  unavailable: '尚未數位化',
};
const languageLabels = {
  en: '英文',
  zh: '中文',
  ja: '日文',
  fr: '法文',
  de: '德文',
  es: '西班牙文',
  it: '義大利文',
  ko: '韓文',
  la: '拉丁文',
};

const baseElements = () => [...document.querySelectorAll('.site-header, main, .site-footer')];
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function isChineseBook(book) {
  const language = String(book.language || '').toLowerCase();
  if (/^(zh|chi|zho)/.test(language)) return true;
  if (language) return false;
  return /[\u3400-\u9fff]/.test(book.title || '');
}

function creatorList(creators) {
  if (!Array.isArray(creators)) return [];
  return creators.map((creator) => {
    if (typeof creator === 'string') return creator;
    return creator.name || [creator.given, creator.family].filter(Boolean).join(' ');
  }).filter(Boolean);
}

function citationParts(book, html = false) {
  const authors = creatorList(book.authors);
  const translators = creatorList(book.translators);
  const place = book.publicationPlace || '出版地不詳';
  const publisher = book.publisher || '出版社不詳';
  const year = book.publicationYear || '出版年不詳';

  if (isChineseBook(book)) {
    const author = authors.join('、') || '佚名';
    const translator = translators.length ? `，${translators.join('、')}譯` : '';
    const title = book.title || '書名不詳';
    return html
      ? `${escapeHtml(author)}：《<cite>${escapeHtml(title)}</cite>》${escapeHtml(translator)}，${escapeHtml(place)}：${escapeHtml(publisher)}，${escapeHtml(year)}。`
      : `${author}：《${title}》${translator}，${place}：${publisher}，${year}。`;
  }

  const names = authors.map((author) => {
    const creator = Array.isArray(book.authors) ? book.authors.find((item) => item && (item.name === author || [item.given, item.family].filter(Boolean).join(' ') === author)) : null;
    if (creator && creator.family) {
      return `${creator.family}, ${creator.given || ''}`.trim();
    }
    return author;
  });
  const author = names.length ? names.join(', and ') : 'Author unknown';
  const title = html ? `<cite>${escapeHtml(book.title || 'Title unknown')}</cite>.` : `${book.title || 'Title unknown'}.`;
  const translator = translators.length ? `Translated by ${translators.join(', ')}.` : '';
  return [author, title, translator, `${place}: ${publisher}, ${year}.`].filter(Boolean).join(' ');
}

function safeUrl(value) {
  const url = String(value || '').trim();
  if (/^https?:\/\//i.test(url)) return url;
  if (/^\/(?!\/)/.test(url)) return url;
  return '';
}

function externalLink(url, text) {
  const link = element('a', '', text);
  link.href = safeUrl(url);
  link.target = '_blank';
  link.rel = 'noreferrer noopener';
  return link;
}

function displayValue(value, fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback;
  if (Array.isArray(value)) return value.length ? value.join('；') : fallback;
  return String(value);
}

function statusPill(status) {
  return element('span', `status-pill status-${status}`, verificationLabels[status] || '待核驗');
}

function showToast(message) {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => { toast.hidden = true; }, 4200);
}

function renderStats(library) {
  $('#stat-books').textContent = library.stats.books;
  $('#stat-shelves').textContent = library.stats.shelves;
  $('#stat-verified').textContent = library.stats.verifiedBooks;
  $('#stat-animals').textContent = library.stats.animals;
}

function shelfLabel(shelf) {
  return shelf.theme || shelf.name || shelf.id;
}

function normalizeGrid(raw) {
  if (!raw || !Array.isArray(raw.columns) || !Array.isArray(raw.rows)) return null;
  const width = Number(raw.imageWidth);
  const height = Number(raw.imageHeight);
  if (!(width > 0) || !(height > 0)) return null;
  const clean = (pair) => {
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    const start = Number(pair[0]);
    const end = Number(pair[1]);
    return Number.isFinite(start) && Number.isFinite(end) && end > start ? [start, end] : null;
  };
  const columns = raw.columns.map(clean);
  const rows = raw.rows.map(clean);
  if (!columns.length || !rows.length || columns.includes(null) || rows.includes(null)) return null;
  return { width, height, columns, rows };
}

function shelfRect(config, shelf) {
  const columnStart = config.columns[shelf.column - 1];
  const columnEnd = config.columns[shelf.column + (shelf.columnSpan || 1) - 2] || columnStart;
  const rowStart = config.rows[shelf.row - 1];
  const rowEnd = config.rows[shelf.row + (shelf.rowSpan || 1) - 2] || rowStart;
  if (!columnStart || !columnEnd || !rowStart || !rowEnd) return null;
  return {
    left: (columnStart[0] / config.width) * 100,
    top: (rowStart[0] / config.height) * 100,
    width: ((columnEnd[1] - columnStart[0]) / config.width) * 100,
    height: ((rowEnd[1] - rowStart[0]) / config.height) * 100,
  };
}

function renderPanorama(library) {
  const grid = $('#shelf-grid');
  const shelfFrame = $('#bookshelf');
  const top = $('#bookshelf-top');
  const shelves = [...library.shelves].sort((a, b) => a.row - b.row || a.column - b.column);
  const columns = Math.max(1, ...shelves.map((shelf) => shelf.column + shelf.columnSpan - 1));
  const booksByShelf = new Map(shelves.map((shelf) => [shelf.id, library.books.filter((book) => book.shelfId === shelf.id).sort((a, b) => a.position - b.position)]));
  const ornamentsByShelf = new Map(shelves.map((shelf) => [shelf.id, library.ornaments.filter((ornament) => ornament.shelfId === shelf.id)]));
  const columnWeights = [250, 267, 286, 297, 263, 255];
  const rowWeights = [132, 129, 136, 130, 137, 148];
  const gridConfig = normalizeGrid(library.grid);
  const bounded = Boolean(gridConfig);

  const hasSpans = !bounded && shelves.some((shelf) => (shelf.rowSpan || 1) !== 1 || (shelf.columnSpan || 1) !== 1);
  grid.replaceChildren();
  grid.classList.toggle('is-spanned', hasSpans);
  grid.classList.toggle('is-bounded', bounded);
  shelfFrame?.classList.toggle('is-bounded', bounded);
  if (bounded) {
    top.style.height = `${(gridConfig.rows[0][0] / gridConfig.height) * 100}%`;
  } else {
    top.style.removeProperty('height');
  }
  if (hasSpans) {
    grid.style.setProperty('--columns', String(columns));
  } else {
    grid.style.removeProperty('--columns');
  }
  const columnStacks = (!bounded && !hasSpans) ? new Map() : null;
  if (columnStacks) {
    for (let column = 1; column <= columns; column += 1) {
      const stack = element('div', 'shelf-column');
      stack.dataset.column = String(column);
      stack.style.flexGrow = String(columnWeights[column - 1] || 1);
      stack.style.flexBasis = '0';
      columnStacks.set(column, stack);
    }
  }

  for (const shelf of shelves) {
    const stack = columnStacks?.get(shelf.column);
    if (columnStacks && !stack) continue;
    const books = booksByShelf.get(shelf.id) || [];
    const animals = (ornamentsByShelf.get(shelf.id) || []).filter((ornament) => animalKinds.has(ornament.kind));
    const cell = element('button', 'shelf-cell');
    cell.type = 'button';
    cell.dataset.shelfId = shelf.id;
    cell.dataset.row = String(shelf.row);
    cell.dataset.column = String(shelf.column);
    const rect = bounded ? shelfRect(gridConfig, shelf) : null;
    if (rect) {
      cell.style.left = `${rect.left}%`;
      cell.style.top = `${rect.top}%`;
      cell.style.width = `${rect.width}%`;
      cell.style.height = `${rect.height}%`;
    } else {
      cell.style.flexGrow = String(rowWeights[shelf.row - 1] || 1);
      if (hasSpans) {
        cell.style.gridRow = `${shelf.row} / span ${shelf.rowSpan || 1}`;
        cell.style.gridColumn = `${shelf.column} / span ${shelf.columnSpan || 1}`;
      }
    }
    cell.setAttribute('aria-label', `展開${shelfLabel(shelf)}，共 ${books.length} 本書${animals.length ? `，${animals.length} 位小住客` : ''}`);
    cell.title = shelf.description || shelfLabel(shelf);

    const caption = element('span', 'cell-caption');
    caption.append(element('span', '', shelfLabel(shelf)));
    caption.append(element('small', '', `${books.length} 本`));
    cell.append(caption);
    cell.addEventListener('click', () => openShelf(shelf.id, cell));
    if (bounded || hasSpans) grid.append(cell);
    else stack.append(cell);
  }
  columnStacks?.forEach((stack) => grid.append(stack));

  top.replaceChildren();
  const topOrnaments = library.ornaments.filter((ornament) => ornament.placement === 'top' || (!ornament.shelfId && ornament.placement !== 'shelf'));
  const visibleTop = topOrnaments.length ? topOrnaments : [
    { id: 'display-plant', kind: 'plant', name: '書房植物（示範）', imageUrl: '/assets/ornaments/plant.svg', animation: 'sway', message: '葉子輕輕搖晃，像在歡迎你。' },
    { id: 'display-books', kind: 'books', name: '架上藏書（示範）', imageUrl: '', animation: 'bounce', message: '這裡以後會放上書架最上方的真實物件。' },
    { id: 'display-globe', kind: 'globe', name: '小地球儀（示範）', imageUrl: '/assets/ornaments/globe.svg', animation: 'sway', message: '世界很大，書房可以隨身帶著走。' },
  ];

  visibleTop.forEach((ornament) => {
    if (ornament.kind === 'books') {
      const stack = element('div', 'top-ornament');
      stack.setAttribute('aria-hidden', 'true');
      for (let index = 0; index < 4; index += 1) {
        const book = element('span');
        book.style.cssText = `display:block;width:${42 + index * 5}px;height:${13 + (index % 2) * 5}px;margin-top:-2px;border-radius:2px;background:${['#7e8067', '#9b7452', '#777f86', '#a48a63'][index]};box-shadow:inset 0 2px 0 rgba(255,255,255,.13);`;
        stack.append(book);
      }
      top.append(stack);
      return;
    }
    const button = element('button', 'top-ornament is-baked');
    button.type = 'button';
    button.setAttribute('aria-label', `查看${ornament.name}`);
    button.title = ornament.message || ornament.name;
    button.addEventListener('click', () => animateOrnament(button, ornament));
    top.append(button);
  });

  $('#placeholder-note').hidden = !library.shelves.some((shelf) => shelf.isPlaceholder) && !library.books.some((book) => book.isDemo);
}

function closeButton(handler) {
  const button = element('button', 'close-button');
  button.type = 'button';
  button.setAttribute('aria-label', '關閉');
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"></path></svg>';
  button.addEventListener('click', handler);
  return button;
}

function animateIn(panel, backdrop) {
  if (reduceMotion()) return;
  backdrop?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  panel.animate([
    { opacity: 0, transform: 'translateY(24px) scale(0.985)' },
    { opacity: 1, transform: 'translateY(0) scale(1)' },
  ], { duration: 360, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' });
}

function lockPage() {
  document.body.style.overflow = 'hidden';
  baseElements().forEach((node) => { node.inert = true; });
}

function maybeUnlockPage() {
  if (state.shelfOverlay || state.bookOverlay || state.openingBook) return;
  document.body.style.overflow = '';
  baseElements().forEach((node) => { node.inert = false; });
}

function openShelf(shelfId, trigger) {
  if (state.shelfOverlay || state.bookOverlay || state.openingBook || !state.library) return;
  const shelf = state.library.shelves.find((item) => item.id === shelfId);
  if (!shelf) return;
  const books = state.library.books.filter((book) => book.shelfId === shelf.id).sort((a, b) => a.position - b.position);
  const animals = state.library.ornaments.filter((ornament) => ornament.shelfId === shelf.id && animalKinds.has(ornament.kind));
  const verified = books.filter((book) => book.verificationStatus === 'verified').length;

  hideCitation();
  state.shelfTrigger = trigger;
  lockPage();

  const backdrop = element('div', 'overlay-backdrop');
  backdrop.addEventListener('click', closeShelf);
  const overlay = element('div', 'shelf-overlay');
  const panel = element('section', 'shelf-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'shelf-dialog-title');

  const header = element('div', 'shelf-panel-header');
  const heading = element('div');
  heading.append(element('h2', '', shelfLabel(shelf)));
  heading.id = 'shelf-dialog-title';
  heading.append(element('p', '', shelf.description || '從全景走近一格書架。'));
  const headerClose = closeButton(closeShelf);
  header.append(heading, headerClose);

  const body = element('div', 'shelf-panel-body');
  const meta = element('div', 'shelf-meta');
  meta.append(element('span', '', `${books.length} 本書`));
  meta.append(element('span', '', `${verified} 本已核驗`));
  if (shelf.isPlaceholder) meta.append(element('span', '', '示範格子 · 等待照片核對'));
  if (animals.length) meta.append(element('span', '', `${animals.length} 位小住客`));

  const rowWrap = element('div', 'book-row-wrap');
  rowWrap.classList.toggle('has-animals', animals.length > 0);
  const row = element('div', 'book-row');
  row.setAttribute('aria-label', `${shelfLabel(shelf)}的書脊`);
  if (!books.length) {
    row.append(element('div', 'empty-books', books.length ? '' : '這個格子還沒有藏書。'));
  }
  books.forEach((book, index) => {
    const button = element('button', 'book-spine');
    button.type = 'button';
    button.dataset.bookId = book.id;
    button.style.setProperty('--book-color', book.primaryColor || '#8b9a7b');
    button.style.setProperty('--text-color', book.textColor || '#fffaf0');
    button.style.setProperty('--height', String(book.height || 220));
    button.style.setProperty('--thickness', String(book.thickness || 38));
    button.setAttribute('aria-label', `翻開《${book.spineTitle || book.title}》`);
    const titleText = book.spineTitle || book.title;
    const title = element('span', 'spine-title', titleText);
    title.classList.toggle('is-long', titleText.length > 9);
    title.classList.toggle('is-very-long', titleText.length > 14);
    title.lang = book.language || '';
    button.append(title, element('span', 'spine-number', String(index + 1).padStart(2, '0')));
    bindCitation(button, book);
    button.addEventListener('click', () => pullBookOpen(book, button));
    row.append(button);
  });
  rowWrap.append(row);

  if (animals.length) {
    const strip = element('div', 'shelf-animals');
    strip.setAttribute('aria-label', '站在書架上的小動物');
    animals.forEach((ornament) => {
      const button = element('button', 'animal-chip shelf-resident');
      button.type = 'button';
      button.setAttribute('aria-label', `和${ornament.name}打招呼`);
      const image = element('img');
      image.src = ornament.imageUrl || `/assets/animals/${ornament.kind}.svg`;
      image.alt = '';
      image.draggable = false;
      image.addEventListener('error', () => {
        image.hidden = true;
        button.prepend(element('span', 'animal-fallback', ornament.name.slice(0, 1)));
      }, { once: true });
      button.append(image, element('span', 'animal-name', ornament.name));
      button.addEventListener('click', () => animateOrnament(button, ornament));
      strip.append(button);
    });
    rowWrap.append(strip);
  }

  const hint = element('p', 'shelf-interaction-hint', animals.length
    ? '懸停書脊查看引用；點擊書籍翻開詳情，也可以和書架上的小住客打招呼。'
    : '懸停書脊查看引用；點擊書籍翻開完整資料。');
  body.append(meta, rowWrap, hint);

  panel.append(header, body);
  overlay.append(panel);
  $('#overlay-root').append(backdrop, overlay);
  state.shelfOverlay = { backdrop, overlay, panel };
  animateIn(panel, backdrop);
  headerClose.focus({ preventScroll: true });
}

function closeShelf() {
  if (!state.shelfOverlay || state.openingBook) return;
  const current = state.shelfOverlay;
  state.shelfOverlay = null;
  hideCitation();
  const finish = () => {
    current.backdrop.remove();
    current.overlay.remove();
    maybeUnlockPage();
    if (state.shelfTrigger?.isConnected) state.shelfTrigger.focus({ preventScroll: true });
    state.shelfTrigger = null;
  };
  if (reduceMotion()) {
    finish();
    return;
  }
  current.panel.animate([{ opacity: 1, transform: 'translateY(0) scale(1)' }, { opacity: 0, transform: 'translateY(14px) scale(0.99)' }], { duration: 180, easing: 'ease-in' }).finished.then(finish).catch(finish);
  current.backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in' });
}

function bindCitation(button, book) {
  const tooltip = $('#citation-tooltip');
  const show = (event) => {
    if (state.openingBook) return;
    tooltip.innerHTML = book.citationHtml || citationParts(book, true);
    tooltip.hidden = false;
    button.setAttribute('aria-describedby', 'citation-tooltip');
    const rect = button.getBoundingClientRect();
    const x = event?.clientX ?? rect.left + rect.width / 2;
    const y = event?.clientY ?? rect.top + 18;
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    tooltip.style.left = `${Math.max(10, Math.min(window.innerWidth - width - 10, x + 16 > window.innerWidth - width - 10 ? x - width - 16 : x + 16))}px`;
    tooltip.style.top = `${Math.max(10, Math.min(window.innerHeight - height - 10, y + 18))}px`;
  };
  button.addEventListener('mouseenter', show);
  button.addEventListener('mousemove', show);
  button.addEventListener('focus', show);
  button.addEventListener('mouseleave', hideCitation);
  button.addEventListener('blur', hideCitation);
  button.addEventListener('click', hideCitation);
}

function hideCitation() {
  const tooltip = $('#citation-tooltip');
  if (!tooltip) return;
  tooltip.hidden = true;
  document.querySelectorAll('[aria-describedby="citation-tooltip"]').forEach((node) => node.removeAttribute('aria-describedby'));
}

function pullBookOpen(book, trigger) {
  if (state.openingBook || state.bookOverlay) return;
  hideCitation();
  const rect = trigger.getBoundingClientRect();
  const flight = element('div', 'book-flight');
  flight.style.left = `${rect.left}px`;
  flight.style.top = `${rect.top}px`;
  flight.style.width = `${rect.width}px`;
  flight.style.height = `${rect.height}px`;
  flight.style.setProperty('--flight-color', book.primaryColor || '#8b9a7b');
  flight.style.setProperty('--flight-text', book.textColor || '#fffaf0');
  flight.append(element('span', 'spine-title', book.spineTitle || book.title));
  document.body.append(flight);
  state.openingBook = true;
  state.bookTrigger = trigger;
  trigger.setAttribute('aria-busy', 'true');

  const targetX = (window.innerWidth - rect.width) / 2 - rect.left;
  const targetY = (window.innerHeight - rect.height) / 2 - rect.top;
  const finish = () => {
    flight.remove();
    trigger.removeAttribute('aria-busy');
    state.openingBook = false;
    openBook(book, trigger);
  };
  if (reduceMotion() || !flight.animate) {
    finish();
    return;
  }
  flight.animate([
    { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
    { transform: `translate(${targetX * 0.42}px, ${targetY * 0.42 - 48}px) rotate(-5deg) scale(1.06)`, opacity: 1, offset: 0.58 },
    { transform: `translate(${targetX}px, ${targetY}px) rotate(9deg) scale(0.76)`, opacity: 0 },
  ], { duration: 520, easing: 'cubic-bezier(0.3, 0.7, 0.25, 1)' }).finished.then(finish).catch(finish);
}

function bookRows(book) {
  const shelf = state.library?.shelves.find((item) => item.id === book.shelfId);
  const rows = [
    ['書名', book.title],
    ['書脊書名', book.spineTitle],
    ['原書名', book.originalTitle],
    ['副書名', book.subtitle],
    ['著者', creatorList(book.authors).join('、')],
    ['譯者', creatorList(book.translators).join('、')],
    ['ISBN-13', book.isbn13],
    ['ISBN-10', book.isbn10],
    ['出版地', book.publicationPlace],
    ['出版社', book.publisher],
    ['出版年', book.publicationYear],
    ['出版日期', book.publicationDate],
    ['版次', book.edition],
    ['語言', book.language ? `${languageLabels[book.language.toLowerCase()] || book.language} (${book.language})` : ''],
    ['頁數', book.pages],
    ['物理描述', book.physicalDescription],
    ['叢書', book.series],
    ['所在格子', shelf ? shelfLabel(shelf) : book.shelfId],
    ['主色', book.primaryColor],
    ['書脊文字色', book.textColor],
    ['高度／厚度', `${book.height || 220} mm / ${book.thickness || 38} mm`],
    ['封面來源', book.coverUrl],
    ['數位閱讀', archiveLabels[book.archiveStatus] || book.archiveStatus],
    ['閱讀連結', book.archiveUrl],
    ['版本核驗', verificationLabels[book.verificationStatus] || book.verificationStatus],
    ['資料來源', book.metadataSource],
    ['來源網址', book.metadataSourceUrl],
    ['最近核對', book.metadataCheckedAt],
    ['藏書編號', book.id],
    ['建立時間', book.createdAt],
    ['更新時間', book.updatedAt],
  ];

  const table = element('table', 'book-table');
  const tbody = element('tbody');
  rows.forEach(([label, rawValue]) => {
    const row = element('tr');
    row.append(element('th', '', label));
    const cell = element('td');
    let value = displayValue(rawValue);
    if (label === '閱讀連結' && rawValue && safeUrl(rawValue) && book.archiveStatus === 'available') {
      cell.append(externalLink(rawValue, '前往 archive.wenxuanxu.uk 閱讀'));
    } else if (label === '來源網址' && rawValue && safeUrl(rawValue)) {
      cell.append(externalLink(rawValue, value));
    } else if (label === '封面來源' && rawValue && safeUrl(rawValue)) {
      cell.append(externalLink(rawValue, value));
    } else if (label === '版本核驗') {
      cell.append(statusPill(book.verificationStatus));
    } else if (label === '主色' && rawValue) {
      value = `${value} · `;
      const swatch = element('span', '', '■');
      swatch.style.color = book.primaryColor;
      cell.append(document.createTextNode(value), swatch);
    } else {
      cell.textContent = value;
    }
    row.append(cell);
    tbody.append(row);
  });
  table.append(tbody);
  return table;
}

function openBook(book, trigger) {
  hideCitation();
  state.bookTrigger = trigger;
  lockPage();
  const overlay = element('div', 'book-overlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'book-dialog-title');
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeBook();
  });
  const open = element('article', 'open-book');
  const cover = element('div', 'book-cover-page');
  cover.style.setProperty('--cover-color', book.primaryColor || '#8b9a7b');
  cover.style.setProperty('--cover-text', book.textColor || '#fffaf0');
  const coverTop = element('div');
  coverTop.append(element('span', 'cover-kicker', 'Wenxuan Xu’s Museion'));
  const coverCenter = element('div');
  coverCenter.append(element('h2', 'cover-title', book.title));
  coverCenter.append(element('p', 'cover-author', creatorList(book.authors).join('、') || creatorList(book.translators).join('、') || '藏書'));
  const seal = element('div', 'cover-seal', isChineseBook(book) ? '藏書' : 'WX');
  const coverBottom = element('div');
  coverBottom.append(element('span', 'cover-kicker', `${book.publicationYear || '年份不詳'} · ${book.publisher || '出版社不詳'}`), seal);
  cover.append(coverTop, coverCenter, coverBottom);

  const data = element('div', 'book-data-page');
  const header = element('div', 'book-data-header');
  const title = element('h2', '', book.title);
  title.id = 'book-dialog-title';
  title.lang = book.language || '';
  const titleWrap = element('div');
  titleWrap.append(title);
  if (book.isDemo) titleWrap.append(element('span', 'demo-pill', '示範資料，不是實際藏書'));
  const close = closeButton(closeBook);
  header.append(titleWrap);
  const citation = element('div', 'citation-block');
  citation.innerHTML = book.citationHtml || citationParts(book, true);
  data.append(header, citation, bookRows(book));
  if (book.notes) data.append(element('p', 'book-notes', book.notes));
  data.prepend(close);

  open.append(cover, data);
  overlay.append(open);
  $('#overlay-root').append(overlay);
  state.bookOverlay = { overlay, open, data };
  close.focus({ preventScroll: true });
  if (!reduceMotion()) {
    data.animate([
      { opacity: 0.2, transform: 'rotateY(-72deg)' },
      { opacity: 1, transform: 'rotateY(0deg)' },
    ], { duration: 620, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' });
  }
}

function closeBook() {
  if (!state.bookOverlay || state.openingBook) return;
  const current = state.bookOverlay;
  state.bookOverlay = null;
  const finish = () => {
    current.overlay.remove();
    maybeUnlockPage();
    if (state.bookTrigger?.isConnected) state.bookTrigger.focus({ preventScroll: true });
    state.bookTrigger = null;
  };
  if (reduceMotion()) {
    finish();
    return;
  }
  current.data.animate([{ opacity: 1, transform: 'rotateY(0deg)' }, { opacity: 0, transform: 'rotateY(-55deg)' }], { duration: 200, easing: 'ease-in' }).finished.then(finish).catch(finish);
}

function animateOrnament(button, ornament) {
  const image = button.querySelector('img') || button;
  const classes = ['animate-bounce', 'animate-wave', 'animate-nod', 'animate-sway', 'animate-spin'];
  classes.forEach((name) => image.classList.remove(name));
  const animation = classes.includes(`animate-${ornament.animation}`) ? `animate-${ornament.animation}` : 'animate-bounce';
  void image.offsetWidth;
  image.classList.add(animation);
  window.setTimeout(() => image.classList.remove(animation), 1100);

  const message = ornament.message || animalMessages[ornament.kind] || `${ornament.name}向你問好。`;
  const pop = element('div', 'animal-pop', message);
  pop.setAttribute('role', 'status');
  document.body.append(pop);
  const rect = button.getBoundingClientRect();
  const left = Math.max(10, Math.min(window.innerWidth - pop.offsetWidth - 10, rect.left + rect.width / 2 - pop.offsetWidth / 2));
  pop.style.left = `${left}px`;
  pop.style.top = `${Math.max(10, rect.top - pop.offsetHeight - 10)}px`;
  if (!reduceMotion()) {
    pop.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 180, easing: 'ease-out' });
  }
  window.setTimeout(() => pop.remove(), 2400);
}

function trapFocus(event) {
  const active = state.bookOverlay || state.shelfOverlay;
  if (!active) return;
  const container = active.open || active.panel;
  const focusable = [...container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((node) => !node.hidden && node.getClientRects().length);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (state.openingBook) return;
    if (state.bookOverlay) closeBook();
    else if (state.shelfOverlay) closeShelf();
    return;
  }
  if (event.key === 'Tab') trapFocus(event);
});
window.addEventListener('scroll', hideCitation, true);
window.addEventListener('resize', hideCitation);

async function loadLibrary() {
  const loading = $('#loading-card');
  try {
    let response = await fetch('/api/library', { headers: { Accept: 'application/json' } });
    if (!response.ok && [404, 405, 501].includes(response.status)) {
      response = await fetch('/data/library.json', { headers: { Accept: 'application/json' } });
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.library = await response.json();
    renderStats(state.library);
    renderPanorama(state.library);
    loading.style.opacity = '0';
    window.setTimeout(() => { loading.hidden = true; }, reduceMotion() ? 0 : 350);
  } catch (error) {
    loading.replaceChildren();
    const message = element('p', '', '書房的門暫時沒有推開。請確認網路連線或伺服器正在運行，再試一次。');
    const retry = element('button', 'admin-button secondary', '重新載入');
    retry.type = 'button';
    retry.addEventListener('click', () => window.location.reload());
    loading.append(message, retry);
    console.error('Unable to load Museion library:', error);
  }
}

$('#footer-year').textContent = String(new Date().getFullYear());
loadLibrary();
