import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { seedLibrary } from './seed.mjs';
import { formatCitation, formatCitationHtml } from '../shared/citation.mjs';

const schema = `
CREATE TABLE IF NOT EXISTS shelves (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  theme TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  row_index INTEGER NOT NULL,
  column_index INTEGER NOT NULL,
  row_span INTEGER NOT NULL DEFAULT 1,
  column_span INTEGER NOT NULL DEFAULT 1,
  reference_photo TEXT NOT NULL DEFAULT '',
  is_placeholder INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  shelf_id TEXT REFERENCES shelves(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  spine_title TEXT NOT NULL DEFAULT '',
  original_title TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  isbn13 TEXT NOT NULL DEFAULT '',
  isbn10 TEXT NOT NULL DEFAULT '',
  authors_json TEXT NOT NULL DEFAULT '[]',
  translators_json TEXT NOT NULL DEFAULT '[]',
  publisher TEXT NOT NULL DEFAULT '',
  publication_place TEXT NOT NULL DEFAULT '',
  publication_year TEXT NOT NULL DEFAULT '',
  publication_date TEXT NOT NULL DEFAULT '',
  edition TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  pages INTEGER,
  physical_description TEXT NOT NULL DEFAULT '',
  series TEXT NOT NULL DEFAULT '',
  primary_color TEXT NOT NULL DEFAULT '#8b9a7b',
  text_color TEXT NOT NULL DEFAULT '#fffaf0',
  height INTEGER NOT NULL DEFAULT 220,
  thickness INTEGER NOT NULL DEFAULT 38,
  position INTEGER NOT NULL DEFAULT 0,
  cover_url TEXT NOT NULL DEFAULT '',
  archive_url TEXT NOT NULL DEFAULT '',
  archive_status TEXT NOT NULL DEFAULT 'planned',
  verification_status TEXT NOT NULL DEFAULT 'unverified',
  metadata_source TEXT NOT NULL DEFAULT '',
  metadata_source_url TEXT NOT NULL DEFAULT '',
  metadata_checked_at TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ornaments (
  id TEXT PRIMARY KEY,
  shelf_id TEXT REFERENCES shelves(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  placement TEXT NOT NULL DEFAULT 'shelf',
  animation TEXT NOT NULL DEFAULT 'bounce',
  message TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_books_shelf ON books(shelf_id, position);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
`;

function parseJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function mapShelf(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    theme: row.theme || '',
    description: row.description,
    row: row.row_index,
    column: row.column_index,
    rowSpan: row.row_span,
    columnSpan: row.column_span,
    referencePhoto: row.reference_photo,
    isPlaceholder: Boolean(row.is_placeholder),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBook(row) {
  if (!row) return null;
  const book = {
    id: row.id,
    shelfId: row.shelf_id,
    title: row.title,
    spineTitle: row.spine_title,
    originalTitle: row.original_title,
    subtitle: row.subtitle,
    isbn13: row.isbn13,
    isbn10: row.isbn10,
    authors: parseJson(row.authors_json, []),
    translators: parseJson(row.translators_json, []),
    publisher: row.publisher,
    publicationPlace: row.publication_place,
    publicationYear: row.publication_year,
    publicationDate: row.publication_date,
    edition: row.edition,
    language: row.language,
    pages: row.pages,
    physicalDescription: row.physical_description,
    series: row.series,
    primaryColor: row.primary_color,
    textColor: row.text_color,
    height: row.height,
    thickness: row.thickness,
    position: row.position,
    coverUrl: row.cover_url,
    archiveUrl: row.archive_url,
    archiveStatus: row.archive_status,
    verificationStatus: row.verification_status,
    metadataSource: row.metadata_source,
    metadataSourceUrl: row.metadata_source_url,
    metadataCheckedAt: row.metadata_checked_at,
    isDemo: Boolean(row.is_demo),
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  book.citation = formatCitation(book);
  book.citationHtml = formatCitationHtml(book);
  return book;
}

export function mapOrnament(row) {
  if (!row) return null;
  return {
    id: row.id,
    shelfId: row.shelf_id,
    name: row.name,
    kind: row.kind,
    imageUrl: row.image_url,
    placement: row.placement,
    animation: row.animation,
    message: row.message,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function migrate(db) {
  const columns = db.prepare('PRAGMA table_info(shelves)').all().map((row) => row.name);
  if (!columns.includes('theme')) {
    db.exec("ALTER TABLE shelves ADD COLUMN theme TEXT NOT NULL DEFAULT ''");
  }
}

function backfillThemes(db) {
  const rows = db.prepare("SELECT id, name, theme FROM shelves WHERE theme = ''").all();
  const update = db.prepare('UPDATE shelves SET theme = ? WHERE id = ?');
  for (const row of rows) {
    const separator = row.name.indexOf(' · ');
    update.run(separator === -1 ? row.name : row.name.slice(separator + 3), row.id);
  }
}

export function openDatabase(path = 'data/library.sqlite') {
  const absolutePath = resolve(path);
  mkdirSync(dirname(absolutePath), { recursive: true });
  const db = new DatabaseSync(absolutePath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(schema);
  migrate(db);
  seedLibrary(db);
  backfillThemes(db);
  return db;
}

export function listShelves(db) {
  return db.prepare('SELECT * FROM shelves ORDER BY row_index, column_index, created_at').all().map(mapShelf);
}

export function listBooks(db) {
  return db.prepare('SELECT * FROM books ORDER BY position, created_at').all().map(mapBook);
}

export function listOrnaments(db) {
  return db.prepare('SELECT * FROM ornaments ORDER BY placement, position, created_at').all().map(mapOrnament);
}

export function getShelf(db, id) {
  return mapShelf(db.prepare('SELECT * FROM shelves WHERE id = ?').get(id));
}

export function getBook(db, id) {
  return mapBook(db.prepare('SELECT * FROM books WHERE id = ?').get(id));
}

export function getOrnament(db, id) {
  return mapOrnament(db.prepare('SELECT * FROM ornaments WHERE id = ?').get(id));
}

export function librarySnapshot(db) {
  const gridRow = db.prepare("SELECT value FROM settings WHERE key = 'grid'").get();
  return {
    site: {
      title: "Wenxuan Xu's Museion",
      domain: 'museion.wenxuanxu.uk',
      description: 'A quiet digital study for distant reading.',
    },
    grid: parseJson(gridRow?.value, null),
    shelves: listShelves(db),
    books: listBooks(db),
    ornaments: listOrnaments(db),
    stats: {
      shelves: db.prepare('SELECT COUNT(*) AS count FROM shelves').get().count,
      books: db.prepare('SELECT COUNT(*) AS count FROM books').get().count,
      verifiedBooks: db.prepare("SELECT COUNT(*) AS count FROM books WHERE verification_status = 'verified'").get().count,
      animals: db.prepare("SELECT COUNT(*) AS count FROM ornaments WHERE kind IN ('bear','rabbit','cat','deer','animal')").get().count,
    },
  };
}
