import { isValidIsbn, normalizeIsbn } from './isbn.js';

export function text(value, max = 2000) {
  return String(value ?? '').trim().slice(0, max);
}

export function optionalText(value, max = 2000) {
  return text(value, max);
}

export function integer(value, fallback = 0, min = 0, max = 1_000_000) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function color(value, fallback = '#8b9a7b') {
  const candidate = text(value, 20);
  return /^#[0-9a-f]{6}$/i.test(candidate) ? candidate.toLowerCase() : fallback;
}

function booleanValue(value, fallback = false) {
  if (value === undefined) return fallback;
  return value === true || value === 1 || value === '1' || value === 'true';
}

export function creators(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).map((creator) => ({
    family: text(creator?.family, 200),
    given: text(creator?.given, 200),
    name: text(creator?.name || creator?.fullName, 300),
  })).filter((creator) => creator.family || creator.given || creator.name);
}

export function shelfPayload(input, existing = null) {
  const name = text(input.name, 120);
  if (!name) throw new Error('格子名稱不可為空。');
  return {
    name,
    theme: optionalText(input.theme, 120),
    description: optionalText(input.description, 1000),
    row: integer(input.row, existing?.row || 1, 1, 50),
    column: integer(input.column, existing?.column || 1, 1, 50),
    rowSpan: integer(input.rowSpan, existing?.rowSpan || 1, 1, 10),
    columnSpan: integer(input.columnSpan, existing?.columnSpan || 1, 1, 10),
    referencePhoto: optionalText(input.referencePhoto, 500),
    isPlaceholder: booleanValue(input.isPlaceholder, Boolean(existing?.isPlaceholder)),
  };
}

export function bookPayload(input, existing = null, db = null) {
  const title = text(input.title, 500);
  if (!title) throw new Error('書名不可為空。');
  const isbn13 = normalizeIsbn(input.isbn13);
  const isbn10 = normalizeIsbn(input.isbn10);
  if (isbn13 && !isValidIsbn(isbn13)) throw new Error('ISBN-13 校驗碼不正確。');
  if (isbn10 && !isValidIsbn(isbn10)) throw new Error('ISBN-10 校驗碼不正確。');
  const shelfId = input.shelfId === undefined ? existing?.shelfId || null : text(input.shelfId, 100) || null;
  if (shelfId && db && !db.prepare('SELECT id FROM shelves WHERE id = ?').get(shelfId)) {
    throw new Error('所選格子不存在。');
  }
  const verificationStatuses = new Set(['unverified', 'needs-review', 'verified', 'demo']);
  const archiveStatuses = new Set(['planned', 'available', 'unavailable']);
  return {
    shelfId,
    title,
    spineTitle: optionalText(input.spineTitle, 500) || title,
    originalTitle: optionalText(input.originalTitle, 500),
    subtitle: optionalText(input.subtitle, 500),
    isbn13,
    isbn10,
    authors: creators(input.authors),
    translators: creators(input.translators),
    publisher: optionalText(input.publisher, 300),
    publicationPlace: optionalText(input.publicationPlace, 300),
    publicationYear: optionalText(input.publicationYear, 20),
    publicationDate: optionalText(input.publicationDate, 100),
    edition: optionalText(input.edition, 300),
    language: optionalText(input.language, 50),
    pages: input.pages ? integer(input.pages, 0, 0, 100000) : null,
    physicalDescription: optionalText(input.physicalDescription, 500),
    series: optionalText(input.series, 300),
    primaryColor: color(input.primaryColor, existing?.primaryColor || '#8b9a7b'),
    textColor: color(input.textColor, existing?.textColor || '#fffaf0'),
    height: integer(input.height, existing?.height || 220, 80, 500),
    thickness: integer(input.thickness, existing?.thickness || 38, 12, 160),
    position: integer(input.position, existing?.position || 0, 0, 100000),
    coverUrl: optionalText(input.coverUrl, 1000),
    archiveUrl: optionalText(input.archiveUrl, 1000),
    archiveStatus: archiveStatuses.has(input.archiveStatus) ? input.archiveStatus : existing?.archiveStatus || 'planned',
    verificationStatus: verificationStatuses.has(input.verificationStatus) ? input.verificationStatus : existing?.verificationStatus || 'unverified',
    metadataSource: optionalText(input.metadataSource, 200),
    metadataSourceUrl: optionalText(input.metadataSourceUrl, 1000),
    metadataCheckedAt: optionalText(input.metadataCheckedAt, 100),
    isDemo: booleanValue(input.isDemo, Boolean(existing?.isDemo)),
    notes: optionalText(input.notes, 5000),
  };
}

export function ornamentPayload(input, existing = null, db = null) {
  const name = text(input.name, 120);
  if (!name) throw new Error('小物件名稱不可為空。');
  const kinds = new Set(['bear', 'rabbit', 'cat', 'deer', 'animal', 'plant', 'lamp', 'globe', 'other']);
  const placements = new Set(['shelf', 'top']);
  const animations = new Set(['bounce', 'wave', 'nod', 'spin', 'sway']);
  const shelfId = input.shelfId === undefined ? existing?.shelfId || null : text(input.shelfId, 100) || null;
  if (shelfId && db && !db.prepare('SELECT id FROM shelves WHERE id = ?').get(shelfId)) {
    throw new Error('所選格子不存在。');
  }
  return {
    shelfId,
    name,
    kind: kinds.has(input.kind) ? input.kind : existing?.kind || 'animal',
    imageUrl: optionalText(input.imageUrl, 1000),
    placement: placements.has(input.placement) ? input.placement : existing?.placement || 'shelf',
    animation: animations.has(input.animation) ? input.animation : existing?.animation || 'bounce',
    message: optionalText(input.message, 300),
    position: integer(input.position, existing?.position || 0, 0, 100000),
  };
}
