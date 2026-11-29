import { normalizeIsbn, isbn10To13, isbn13To10 } from '../shared/isbn.mjs';

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'WenxuanXuMuseion/0.1 (personal library metadata lookup)',
      ...options.headers,
    },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error(`Metadata request failed: ${response.status}`);
  return response.json();
}

function openLibraryAuthors(keys) {
  return Promise.all(keys.slice(0, 6).map(async (key) => {
    try {
      const author = await fetchJson(`https://openlibrary.org${key}.json`);
      return author.name || '';
    } catch {
      return '';
    }
  }));
}

function parseName(name) {
  const value = String(name || '').trim();
  if (!value) return {};
  if (value.includes(',')) {
    const [family, given] = value.split(',').map((part) => part.trim());
    return { family, given, name: value };
  }
  const parts = value.split(/\s+/);
  if (parts.length === 1) return { name: value };
  return { family: parts.at(-1), given: parts.slice(0, -1).join(' '), name: value };
}

async function openLibraryCandidate(isbn) {
  const edition = await fetchJson(`https://openlibrary.org/isbn/${isbn}.json`);
  const authorNames = await openLibraryAuthors(edition.authors?.map((author) => author.key).filter(Boolean) || []);
  const publishers = edition.publishers || [];
  const places = edition.publish_places || [];
  return {
    source: 'Open Library',
    sourceUrl: `https://openlibrary.org/isbn/${isbn}`,
    title: edition.title || '',
    subtitle: edition.subtitle || '',
    originalTitle: edition.full_title || '',
    authors: authorNames.filter(Boolean).map(parseName),
    translators: [],
    publisher: publishers.join('; '),
    publicationPlace: places.join('; '),
    publicationDate: edition.publish_date || '',
    publicationYear: String(edition.publish_date || '').match(/\d{4}/)?.[0] || '',
    edition: edition.edition_name || '',
    language: edition.languages?.[0]?.key?.replace('/languages/', '') || '',
    pages: Number(edition.number_of_pages) || null,
    physicalDescription: edition.physical_format || '',
    isbn13: edition.isbn_13?.[0] || isbn,
    isbn10: edition.isbn_10?.[0] || '',
    notes: 'Open Library 的版本資訊可能不完整；譯者、出版地與版次須人工核對。',
  };
}

function googleCandidate(isbn, data) {
  const item = data.items?.[0];
  if (!item) throw new Error('No Google Books edition found');
  const info = item.volumeInfo || {};
  const identifiers = info.industryIdentifiers || [];
  return {
    source: 'Google Books',
    sourceUrl: item.selfLink || `https://books.google.com/books?vid=ISBN${isbn}`,
    title: info.title || '',
    subtitle: info.subtitle || '',
    originalTitle: '',
    authors: (info.authors || []).map(parseName),
    translators: [],
    publisher: info.publisher || '',
    publicationPlace: '',
    publicationDate: info.publishedDate || '',
    publicationYear: String(info.publishedDate || '').match(/\d{4}/)?.[0] || '',
    edition: info.edition || '',
    language: info.language || '',
    pages: Number(info.pageCount) || null,
    physicalDescription: info.printType || '',
    isbn13: identifiers.find((entry) => entry.type === 'ISBN_13')?.identifier || isbn,
    isbn10: identifiers.find((entry) => entry.type === 'ISBN_10')?.identifier || '',
    notes: 'Google Books 不保證提供完整版本資訊；譯者與出版地須人工核對。',
  };
}

export async function lookupIsbn(rawIsbn) {
  const input = normalizeIsbn(rawIsbn);
  if (input.length !== 10 && input.length !== 13) throw new Error('請輸入 10 位或 13 位 ISBN。');
  const isbn13 = input.length === 13 ? input : isbn10To13(input);
  const derivedIsbn10 = input.length === 10 ? input : isbn13To10(input);
  const tasks = [
    openLibraryCandidate(isbn13).then((candidate) => ({ ...candidate, isbn10: candidate.isbn10 || derivedIsbn10 })),
    fetchJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn13}`)
      .then((data) => googleCandidate(isbn13, data))
      .catch(() => null),
  ];
  const results = await Promise.allSettled(tasks);
  const candidates = results.filter((result) => result.status === 'fulfilled' && result.value).map((result) => result.value);
  if (!candidates.length) {
    const reason = results.find((result) => result.status === 'rejected')?.reason;
    throw new Error(reason?.message || '找不到此 ISBN 的版本資訊。');
  }
  return {
    isbn: input,
    isbn13,
    isbn10: derivedIsbn10,
    candidates,
    warning: 'ISBN 只識別版本，不保證書目資料完整。套用後請核對書名、譯者、出版社、出版地、出版年與版次，再標記為「已核驗」。',
  };
}
