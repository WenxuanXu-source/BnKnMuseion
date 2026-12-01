import { readFileSync } from 'node:fs';

const snapshot = JSON.parse(readFileSync(new URL('../public/api/library', import.meta.url), 'utf8'));

export function seedLibrary(db) {
  if (snapshot.grid) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('grid', JSON.stringify(snapshot.grid));
  }

  const shelfCount = db.prepare('SELECT COUNT(*) AS count FROM shelves').get().count;
  if (shelfCount > 0) return;

  const insertShelf = db.prepare(`
    INSERT INTO shelves (id, name, theme, description, row_index, column_index, row_span, column_span,
      reference_photo, is_placeholder, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertBook = db.prepare(`
    INSERT INTO books (id, shelf_id, title, spine_title, original_title, subtitle, isbn13, isbn10,
      authors_json, translators_json, publisher, publication_place, publication_year, publication_date,
      edition, language, pages, physical_description, series, primary_color, text_color, height,
      thickness, position, cover_url, archive_url, archive_status, verification_status, metadata_source,
      metadata_source_url, metadata_checked_at, is_demo, notes, created_at, updated_at)
    VALUES (${Array(35).fill('?').join(', ')})
  `);
  const insertOrnament = db.prepare(`
    INSERT INTO ornaments (id, shelf_id, name, kind, image_url, placement, animation, message, position,
      created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const shelf of snapshot.shelves) {
      insertShelf.run(
        shelf.id,
        shelf.name,
        shelf.theme || '',
        shelf.description,
        shelf.row,
        shelf.column,
        shelf.rowSpan || 1,
        shelf.columnSpan || 1,
        shelf.referencePhoto || '',
        shelf.isPlaceholder ? 1 : 0,
        shelf.createdAt,
        shelf.updatedAt,
      );
    }
    for (const book of snapshot.books) {
      insertBook.run(
        book.id,
        book.shelfId,
        book.title,
        book.spineTitle || book.title,
        book.originalTitle || '',
        book.subtitle || '',
        book.isbn13 || '',
        book.isbn10 || '',
        JSON.stringify(book.authors || []),
        JSON.stringify(book.translators || []),
        book.publisher || '',
        book.publicationPlace || '',
        book.publicationYear || '',
        book.publicationDate || '',
        book.edition || '',
        book.language || '',
        book.pages ?? null,
        book.physicalDescription || '',
        book.series || '',
        book.primaryColor,
        book.textColor || '#fffaf0',
        book.height || 220,
        book.thickness || 38,
        book.position,
        book.coverUrl || '',
        book.archiveUrl || '',
        book.archiveStatus || 'planned',
        book.verificationStatus || 'needs-review',
        book.metadataSource || '',
        book.metadataSourceUrl || '',
        book.metadataCheckedAt || '',
        book.isDemo ? 1 : 0,
        book.notes || '',
        book.createdAt,
        book.updatedAt,
      );
    }
    for (const ornament of snapshot.ornaments) {
      insertOrnament.run(
        ornament.id,
        ornament.shelfId || null,
        ornament.name,
        ornament.kind,
        ornament.imageUrl || '',
        ornament.placement || 'shelf',
        ornament.animation || 'bounce',
        ornament.message || '',
        ornament.position || 0,
        ornament.createdAt || snapshot.shelves[0].createdAt,
        ornament.updatedAt || snapshot.shelves[0].updatedAt,
      );
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
