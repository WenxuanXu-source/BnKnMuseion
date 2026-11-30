import { readFile, writeFile } from 'node:fs/promises';
import { isValidIsbn, isbn10To13, isbn13To10, normalizeIsbn } from '../public/js/isbn.js';

const catalogPath = new URL('./library-catalog.json', import.meta.url);
// C3 shelves 14–17 were rebuilt from c3-shelf-rebuild.json; their old ID mappings must not be replayed.
const researchFiles = [
  'research-c1.json',
  'research-c2-top.json',
  'research-c2-bottom-c3-top.json',
  'research-c3-bottom.json',
  'research-c4.json',
  'research-c5.json',
  'research-r6c5.json',
];
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
const books = new Map(catalog.books.map((book) => [book.id, book]));
const checkedAt = '2026-11-30';
const summary = { confirmed: 0, candidates: 0, unresolved: 0, updatedBooks: 0, setLevelRecords: 0, skipped: [] };

function recordsFrom(value) {
  if (Array.isArray(value)) return value;
  for (const key of ['records', 'results', 'titles']) {
    if (Array.isArray(value[key])) return value[key];
  }
  return [];
}

function creators(value) {
  if (!value) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((creator) => {
    if (typeof creator === 'string') return { name: creator.trim() };
    const name = creator.name || [creator.given, creator.family].filter(Boolean).join(' ');
    return name ? { name } : null;
  }).filter(Boolean);
}

function firstUrl(value) {
  const urls = Array.isArray(value) ? value : [value];
  return urls.find((item) => /^https?:\/\//i.test(item || '') && !/\.(png|jpe?g|webp|gif)(\?|$)/i.test(item) && !/\bimg\d*\./i.test(item)) || '';
}

function appendUnique(existing, addition) {
  if (!addition) return existing || '';
  if (!existing) return addition;
  return existing.includes(addition) ? existing : `${existing}；${addition}`;
}

function pageCount(value) {
  if (Number.isInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

function isSetLevel(record) {
  if (record.metadataScope === 'set' || record.isbnScope === 'set') return true;
  if (record.metadataScope === 'volume' && record.isbnScope === 'volume') return false;
  const setPattern = /全\s*[一二三四五六七八九十百兩两\d]+\s*[冊册]|上下\s*[冊册]|上\s*[冊册]?\s*[、,，/／]\s*下\s*[冊册]?|套[裝装]|非單冊|非单册|全書\s*\d+\s*頁/;
  const label = [record.proposedTitle, record.edition, record.pages, record.notes].filter(Boolean).join(' ');
  if (setPattern.test(label)) return true;
  const source = String(record.metadataSource || '');
  const sourceSetPattern = /全\s*[一二三四五六七八九十百兩两\d]+\s*[冊册]|套[裝装]|非單冊|非单册|全書\s*\d+\s*頁/;
  return sourceSetPattern.test(source) && !/单册本|單冊本|不与|不與|不能|不可|而非|非/.test(source);
}

for (const file of researchFiles) {
  let research;
  try {
    research = JSON.parse(await readFile(new URL(`../reference/${file}`, import.meta.url), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') continue;
    throw error;
  }

  for (const record of recordsFrom(research)) {
    if (record.resolution === 'confirmed') summary.confirmed += 1;
    else if (record.resolution === 'candidate') summary.candidates += 1;
    else summary.unresolved += 1;

    const sourceUrl = firstUrl(record.metadataSourceUrls || record.metadataSourceUrl);
    if (record.resolution !== 'confirmed' || !sourceUrl || !record.matchEvidence) {
      summary.skipped.push({ file, title: record.baseTitle, reason: 'not confirmed or missing evidence/source' });
      continue;
    }

    const ids = Array.isArray(record.bookIds) ? record.bookIds : [];
    if (!ids.length) {
      summary.skipped.push({ file, title: record.baseTitle, reason: 'missing bookIds' });
      continue;
    }

    const setLevel = isSetLevel(record);
    if (setLevel) summary.setLevelRecords += 1;
    const setIsbn13 = normalizeIsbn(record.isbn13);
    const setIsbn10 = normalizeIsbn(record.isbn10);
    const sharedAcrossBooks = ids.length > 1 && Boolean(setIsbn13 || setIsbn10 || record.pages);
    const withholdVolumeFields = setLevel || sharedAcrossBooks;
    const setNote = setLevel
      ? [
          setIsbn13 && `整套 ISBN-13 ${setIsbn13}（非單冊編號）`,
          setIsbn10 && `整套 ISBN-10 ${setIsbn10}（非單冊編號）`,
          record.pages && `全書 ${record.pages} 頁（非單冊頁數）`,
        ].filter(Boolean).join('；')
      : sharedAcrossBooks
        ? '多冊共用書目紀錄；ISBN 與頁數範圍待逐冊核對。'
        : '';

    for (const id of ids) {
      const book = books.get(id);
      if (!book) {
        summary.skipped.push({ file, id, reason: 'unknown book id' });
        continue;
      }

      const before = JSON.stringify(book);
      const proposedTitles = record.proposedTitles || {};
      const proposedTitle = proposedTitles[id] || record.proposedTitle;
      if ((book.title.startsWith('未辨識藏書') || record.replaceTitle === true) && proposedTitle) {
        if (ids.length > 1 && !proposedTitles[id]) {
          summary.skipped.push({ file, id, reason: 'ambiguous unidentified multi-book title' });
          continue;
        }
        book.title = proposedTitle;
        book.spineTitle = proposedTitle;
      }

      if (!book.authors?.length) {
        const authors = creators(record.authors);
        if (authors.length) book.authors = authors;
      }
      if (!book.translators?.length) {
        const translators = creators(record.translators);
        if (translators.length) book.translators = translators;
      }

      for (const [field, value] of [
        ['publisher', record.publisher],
        ['publicationPlace', record.publicationPlace],
        ['publicationYear', record.publicationYear],
        ['edition', record.edition],
        ['series', record.series],
        ['pages', withholdVolumeFields ? null : pageCount(record.pages)],
        ['language', record.language],
      ]) {
        if ((book[field] === '' || book[field] === null || book[field] === undefined) && value !== '' && value !== null && value !== undefined) {
          book[field] = value;
        }
      }

      if (!withholdVolumeFields) {
        for (const [field, value] of [['isbn13', record.isbn13], ['isbn10', record.isbn10]]) {
          if (book[field]) continue;
          const isbn = normalizeIsbn(value);
          if (isValidIsbn(isbn) && isbn.length === (field === 'isbn13' ? 13 : 10)) book[field] = isbn;
        }
        if (!book.isbn13 && book.isbn10) book.isbn13 = isbn10To13(book.isbn10);
        if (!book.isbn10 && book.isbn13) book.isbn10 = isbn13To10(book.isbn13);
      }

      const source = [record.metadataSource, `照片核對：${record.matchEvidence}`].filter(Boolean).join('；');
      book.metadataSource = appendUnique(book.metadataSource, source);
      book.metadataSourceUrl = book.metadataSourceUrl || sourceUrl;
      book.metadataCheckedAt = checkedAt;
      book.verificationStatus = record.verificationStatus || 'verified';
      book.notes = appendUnique(book.notes, `照片核對：${record.matchEvidence}`);
      book.notes = appendUnique(book.notes, setNote);
      book.updatedAt = `${checkedAt}T00:00:00.000Z`;

      if (JSON.stringify(book) !== before) summary.updatedBooks += 1;
    }
  }
}

await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
