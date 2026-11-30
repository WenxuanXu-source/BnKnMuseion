import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const catalogPath = 'scripts/library-catalog.json';
const rebuildPath = 'reference/c3-shelf-rebuild.json';
const archivePath = 'reference/c3-displaced-books.json';
const backupPath = 'reference/library-catalog-before-c3-rebuild.json';
const checkedAt = '2026-11-30';
const updatedAt = `${checkedAt}T00:00:00.000Z`;

copyFileSync(catalogPath, backupPath);

const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
const rebuild = JSON.parse(readFileSync(rebuildPath, 'utf8'));
const palette = ['#8b9a7b', '#a88b6a', '#7d8fa3', '#b08a5a', '#8a6f58', '#9aa46f', '#b49b7e', '#7f8b82'];
const targetShelves = new Set(rebuild.shelves.map((shelf) => shelf.shelfId));
const archive = [];
const summary = [];

for (const shelfData of rebuild.shelves) {
  const existing = catalog.books
    .filter((book) => book.shelfId === shelfData.shelfId)
    .sort((a, b) => a.position - b.position);
  const shelf = catalog.shelves.find((entry) => entry.id === shelfData.shelfId);
  if (!shelf) throw new Error(`Unknown shelf: ${shelfData.shelfId}`);

  existing.forEach((book) => archive.push({
    ...book,
    archivedFromShelfId: shelfData.shelfId,
    archivedAt: updatedAt,
    archiveReason: 'Replaced by photo-verified C3 shelf rebuild',
  }));

  const rebuilt = shelfData.books.map((entry, index) => {
    const slot = existing[index];
    const visual = slot || existing.at(-1) || {};
    const id = slot?.id || `${shelfData.shelfId}-book-${String(index + 1).padStart(3, '0')}`;
    return {
      id,
      shelfId: shelfData.shelfId,
      position: index,
      title: entry.title,
      spineTitle: entry.title,
      originalTitle: '',
      subtitle: '',
      isbn13: '',
      isbn10: '',
      authors: entry.authors.map((name) => ({ name })),
      translators: [],
      publisher: '商务印书馆',
      publicationPlace: '',
      publicationYear: '',
      publicationDate: '',
      edition: '',
      language: 'zh',
      pages: null,
      physicalDescription: '',
      series: entry.series || rebuild.series,
      primaryColor: slot?.primaryColor || palette[index % palette.length],
      textColor: slot?.textColor || '#fffaf0',
      height: visual.height || 220,
      thickness: visual.thickness || 38,
      coverUrl: '',
      archiveUrl: '',
      archiveStatus: 'planned',
      verificationStatus: 'needs-review',
      metadataSource: `商务印书馆「汉译世界学术名著丛书」1000种书目；照片核对：${shelfData.photo} ${shelfData.sourceImage}；未见版权页，ISBN、印次与页数留空。`,
      metadataSourceUrl: rebuild.sourceUrl,
      metadataCheckedAt: checkedAt,
      isDemo: false,
      notes: `依 ${shelfData.photo} 实拍整格重排；书名与作者取自照片及商务印书馆官方书目，ISBN 待版权页核验。`,
      createdAt: slot?.createdAt || updatedAt,
      updatedAt,
    };
  });

  catalog.books = catalog.books.filter((book) => book.shelfId !== shelfData.shelfId).concat(rebuilt);
  shelf.name = shelfData.name;
  shelf.description = shelfData.description;
  shelf.updatedAt = updatedAt;

  summary.push({
    shelfId: shelfData.shelfId,
    before: existing.length,
    after: rebuilt.length,
    addedIds: rebuilt.slice(existing.length).map((book) => book.id),
    removedIds: existing.slice(rebuilt.length).map((book) => book.id),
  });
}

const shelfNumber = (id) => Number(String(id).match(/\d+/)?.[0] || 0);
catalog.books.sort((a, b) => shelfNumber(a.shelfId) - shelfNumber(b.shelfId) || a.position - b.position);
catalog.stats = {
  shelves: catalog.shelves.length,
  books: catalog.books.length,
  verifiedBooks: catalog.books.filter((book) => book.verificationStatus === 'verified').length,
  animals: catalog.ornaments.filter((ornament) => ['bear', 'rabbit', 'cat', 'deer', 'animal'].includes(ornament.kind)).length,
};

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
writeFileSync(archivePath, `${JSON.stringify({ generatedAt: checkedAt, books: archive }, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ summary, totalBooks: catalog.books.length, archived: archive.length, backupPath: path.normalize(backupPath) }, null, 2));
