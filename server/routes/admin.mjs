import { randomUUID } from 'node:crypto';
import {
  getBook,
  getOrnament,
  getShelf,
  librarySnapshot,
  listBooks,
  listOrnaments,
  listShelves,
} from '../db.mjs';
import { requireUser } from '../auth.mjs';
import { methodNotAllowed, readJson, readMultipart, sendJson } from '../http.mjs';
import { bookPayload, ornamentPayload, shelfPayload } from '../validation.mjs';
import { lookupIsbn } from '../metadata.mjs';
import { normalizeIsbn } from '../../shared/isbn.mjs';
import { extractCopyrightFields, runCopyrightOcr } from '../copyright-page.mjs';

const now = () => new Date().toISOString();

function assertShelfPosition(db, payload, existingId = null) {
  const conflict = listShelves(db).find((shelf) => {
    if (shelf.id === existingId) return false;
    const overlapsRow = shelf.row < payload.row + payload.rowSpan && payload.row < shelf.row + shelf.rowSpan;
    const overlapsColumn = shelf.column < payload.column + payload.columnSpan && payload.column < shelf.column + shelf.columnSpan;
    return overlapsRow && overlapsColumn;
  });
  if (conflict) throw new Error(`格子位置與「${conflict.name}」重疊。`);
}

function insertShelf(db, payload) {
  const id = randomUUID();
  const timestamp = now();
  db.prepare(`
    INSERT INTO shelves (id, name, theme, description, row_index, column_index, row_span, column_span,
      reference_photo, is_placeholder, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, payload.name, payload.theme, payload.description, payload.row, payload.column, payload.rowSpan,
    payload.columnSpan, payload.referencePhoto, Number(payload.isPlaceholder), timestamp, timestamp);
  return getShelf(db, id);
}

function updateShelf(db, id, payload) {
  db.prepare(`
    UPDATE shelves SET name = ?, theme = ?, description = ?, row_index = ?, column_index = ?, row_span = ?,
      column_span = ?, reference_photo = ?, is_placeholder = ?, updated_at = ? WHERE id = ?
  `).run(payload.name, payload.theme, payload.description, payload.row, payload.column, payload.rowSpan,
    payload.columnSpan, payload.referencePhoto, Number(payload.isPlaceholder), now(), id);
  return getShelf(db, id);
}

function insertBook(db, payload) {
  const id = randomUUID();
  const timestamp = now();
  db.prepare(`
    INSERT INTO books (id, shelf_id, title, spine_title, original_title, subtitle, isbn13, isbn10,
      authors_json, translators_json, publisher, publication_place, publication_year, publication_date,
      edition, language, pages, physical_description, series, primary_color, text_color, height,
      thickness, position, cover_url, archive_url, archive_status, verification_status, metadata_source,
      metadata_source_url, metadata_checked_at, is_demo, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, payload.shelfId, payload.title, payload.spineTitle, payload.originalTitle, payload.subtitle,
    payload.isbn13, payload.isbn10, JSON.stringify(payload.authors), JSON.stringify(payload.translators),
    payload.publisher, payload.publicationPlace, payload.publicationYear, payload.publicationDate,
    payload.edition, payload.language, payload.pages, payload.physicalDescription, payload.series,
    payload.primaryColor, payload.textColor, payload.height, payload.thickness, payload.position,
    payload.coverUrl, payload.archiveUrl, payload.archiveStatus, payload.verificationStatus,
    payload.metadataSource, payload.metadataSourceUrl, payload.metadataCheckedAt, Number(payload.isDemo),
    payload.notes, timestamp, timestamp,
  );
  return getBook(db, id);
}

function updateBook(db, id, payload) {
  db.prepare(`
    UPDATE books SET shelf_id = ?, title = ?, spine_title = ?, original_title = ?, subtitle = ?, isbn13 = ?,
      isbn10 = ?, authors_json = ?, translators_json = ?, publisher = ?, publication_place = ?,
      publication_year = ?, publication_date = ?, edition = ?, language = ?, pages = ?,
      physical_description = ?, series = ?, primary_color = ?, text_color = ?, height = ?, thickness = ?,
      position = ?, cover_url = ?, archive_url = ?, archive_status = ?, verification_status = ?,
      metadata_source = ?, metadata_source_url = ?, metadata_checked_at = ?, is_demo = ?, notes = ?,
      updated_at = ? WHERE id = ?
  `).run(
    payload.shelfId, payload.title, payload.spineTitle, payload.originalTitle, payload.subtitle,
    payload.isbn13, payload.isbn10, JSON.stringify(payload.authors), JSON.stringify(payload.translators),
    payload.publisher, payload.publicationPlace, payload.publicationYear, payload.publicationDate,
    payload.edition, payload.language, payload.pages, payload.physicalDescription, payload.series,
    payload.primaryColor, payload.textColor, payload.height, payload.thickness, payload.position,
    payload.coverUrl, payload.archiveUrl, payload.archiveStatus, payload.verificationStatus,
    payload.metadataSource, payload.metadataSourceUrl, payload.metadataCheckedAt, Number(payload.isDemo),
    payload.notes, now(), id,
  );
  return getBook(db, id);
}

function insertOrnament(db, payload) {
  const id = randomUUID();
  const timestamp = now();
  db.prepare(`
    INSERT INTO ornaments (id, shelf_id, name, kind, image_url, placement, animation, message, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, payload.shelfId, payload.name, payload.kind, payload.imageUrl, payload.placement,
    payload.animation, payload.message, payload.position, timestamp, timestamp);
  return getOrnament(db, id);
}

function updateOrnament(db, id, payload) {
  db.prepare(`
    UPDATE ornaments SET shelf_id = ?, name = ?, kind = ?, image_url = ?, placement = ?, animation = ?,
      message = ?, position = ?, updated_at = ? WHERE id = ?
  `).run(payload.shelfId, payload.name, payload.kind, payload.imageUrl, payload.placement,
    payload.animation, payload.message, payload.position, now(), id);
  return getOrnament(db, id);
}

export async function handleAdmin(req, res, db, url) {
  if (!requireUser(req, res, db)) return;

  if (url.pathname === '/api/admin/library') {
    if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
    return sendJson(res, 200, librarySnapshot(db));
  }

  if (url.pathname === '/api/admin/export') {
    if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
    const snapshot = librarySnapshot(db);
    res.setHeader('Content-Disposition', 'attachment; filename="museion-library.json"');
    return sendJson(res, 200, snapshot, { 'Content-Type': 'application/json; charset=utf-8' });
  }

  if (url.pathname === '/api/admin/import/copyright-page') {
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
    try {
      const form = await readMultipart(req);
      const file = form.files.find((entry) => entry.field === 'photo');
      if (!file) return sendJson(res, 400, { error: '請選擇版權頁照片。' });
      const recognition = await runCopyrightOcr(file);
      return sendJson(res, 200, extractCopyrightFields(recognition));
    } catch (error) {
      return sendJson(res, 422, { error: error.message });
    }
  }

  if (url.pathname === '/api/admin/books/import') {
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
    let body;
    try {
      body = await readJson(req, 5_000_000);
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
    if (!Array.isArray(body.books) || body.books.length === 0) return sendJson(res, 400, { error: '請提供非空的 books 陣列。' });
    if (body.books.length > 5000) return sendJson(res, 400, { error: '每次最多匯入 5000 本書。' });
    const payloads = [];
    const issues = [];
    body.books.forEach((item, index) => {
      try {
        payloads.push(bookPayload(item, null, db));
      } catch (error) {
        issues.push({ row: index + 1, error: error.message });
      }
    });
    if (issues.length) return sendJson(res, 400, { error: '部分資料未通過校驗，未匯入任何書籍。', issues });

    db.exec('BEGIN IMMEDIATE');
    let books;
    try {
      books = payloads.map((payload) => insertBook(db, payload));
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return sendJson(res, 201, {
      imported: books.length,
      books,
      results: books.map((book, index) => ({ row: index + 1, id: book.id, title: book.title, status: 'imported' })),
    });
  }

  if (url.pathname === '/api/admin/books/lookup') {
    if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
    const isbn = normalizeIsbn(url.searchParams.get('isbn'));
    if (!isbn) return sendJson(res, 400, { error: '請提供 ISBN。' });
    try {
      return sendJson(res, 200, await lookupIsbn(isbn));
    } catch (error) {
      return sendJson(res, 404, { error: error.message });
    }
  }

  if (url.pathname === '/api/admin/shelves/reorder' && req.method === 'POST') {
    const body = await readJson(req);
    if (!Array.isArray(body.shelves)) return sendJson(res, 400, { error: '缺少格子順序資料。' });
    const update = db.prepare('UPDATE shelves SET row_index = ?, column_index = ?, updated_at = ? WHERE id = ?');
    body.shelves.slice(0, 200).forEach((item, index) => {
      update.run(Math.max(1, Number(item.row) || 1), Math.max(1, Number(item.column) || 1), now(), String(item.id));
    });
    return sendJson(res, 200, { shelves: listShelves(db) });
  }

  if (url.pathname === '/api/admin/books/reorder' && req.method === 'POST') {
    const body = await readJson(req);
    if (!Array.isArray(body.books)) return sendJson(res, 400, { error: '缺少書籍順序資料。' });
    const update = db.prepare('UPDATE books SET shelf_id = ?, position = ?, updated_at = ? WHERE id = ?');
    body.books.slice(0, 5000).forEach((item, index) => {
      update.run(String(item.shelfId || '') || null, index, now(), String(item.id));
    });
    return sendJson(res, 200, { books: listBooks(db) });
  }

  const shelfMatch = url.pathname.match(/^\/api\/admin\/shelves(?:\/([^/]+))?$/);
  if (shelfMatch) {
    const id = shelfMatch[1];
    if (!id && req.method === 'GET') return sendJson(res, 200, { shelves: listShelves(db) });
    if (!id && req.method === 'POST') {
      const payload = shelfPayload(await readJson(req));
      try {
        assertShelfPosition(db, payload);
        return sendJson(res, 201, { shelf: insertShelf(db, payload) });
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }
    if (!id) return methodNotAllowed(res, ['GET', 'POST']);
    const existing = getShelf(db, id);
    if (!existing) return sendJson(res, 404, { error: '格子不存在。' });
    if (req.method === 'GET') return sendJson(res, 200, { shelf: existing });
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const payload = shelfPayload(await readJson(req), existing);
      try {
        assertShelfPosition(db, payload, id);
        return sendJson(res, 200, { shelf: updateShelf(db, id, payload) });
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }
    if (req.method === 'DELETE') {
      const count = db.prepare('SELECT COUNT(*) AS count FROM books WHERE shelf_id = ?').get(id).count;
      if (count > 0 && url.searchParams.get('cascade') !== 'true') {
        return sendJson(res, 409, { error: `此格子仍有 ${count} 本書。請先移走書籍，或確認連同書籍一起刪除。`, bookCount: count });
      }
      db.prepare('DELETE FROM shelves WHERE id = ?').run(id);
      return sendJson(res, 200, { deleted: id });
    }
    return methodNotAllowed(res, ['GET', 'PUT', 'PATCH', 'DELETE']);
  }

  const bookMatch = url.pathname.match(/^\/api\/admin\/books(?:\/([^/]+))?$/);
  if (bookMatch) {
    const id = bookMatch[1];
    if (!id && req.method === 'GET') return sendJson(res, 200, { books: listBooks(db) });
    if (!id && req.method === 'POST') {
      try {
        const payload = bookPayload(await readJson(req), null, db);
        return sendJson(res, 201, { book: insertBook(db, payload) });
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }
    if (!id) return methodNotAllowed(res, ['GET', 'POST']);
    const existing = getBook(db, id);
    if (!existing) return sendJson(res, 404, { error: '書籍不存在。' });
    if (req.method === 'GET') return sendJson(res, 200, { book: existing });
    if (req.method === 'PUT' || req.method === 'PATCH') {
      try {
        const payload = bookPayload(await readJson(req), existing, db);
        return sendJson(res, 200, { book: updateBook(db, id, payload) });
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }
    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM books WHERE id = ?').run(id);
      return sendJson(res, 200, { deleted: id });
    }
    return methodNotAllowed(res, ['GET', 'PUT', 'PATCH', 'DELETE']);
  }

  const ornamentMatch = url.pathname.match(/^\/api\/admin\/ornaments(?:\/([^/]+))?$/);
  if (ornamentMatch) {
    const id = ornamentMatch[1];
    if (!id && req.method === 'GET') return sendJson(res, 200, { ornaments: listOrnaments(db) });
    if (!id && req.method === 'POST') {
      try {
        const payload = ornamentPayload(await readJson(req), null, db);
        return sendJson(res, 201, { ornament: insertOrnament(db, payload) });
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }
    if (!id) return methodNotAllowed(res, ['GET', 'POST']);
    const existing = getOrnament(db, id);
    if (!existing) return sendJson(res, 404, { error: '小物件不存在。' });
    if (req.method === 'GET') return sendJson(res, 200, { ornament: existing });
    if (req.method === 'PUT' || req.method === 'PATCH') {
      try {
        const payload = ornamentPayload(await readJson(req), existing, db);
        return sendJson(res, 200, { ornament: updateOrnament(db, id, payload) });
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }
    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM ornaments WHERE id = ?').run(id);
      return sendJson(res, 200, { deleted: id });
    }
    return methodNotAllowed(res, ['GET', 'PUT', 'PATCH', 'DELETE']);
  }

  return sendJson(res, 404, { error: '找不到管理端點。' });
}
