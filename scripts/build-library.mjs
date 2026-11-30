import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { formatCitation, formatCitationHtml } from '../public/js/citation.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(await readFile(new URL('./library-catalog.json', import.meta.url), 'utf8'));

for (const book of catalog.books) {
  book.citation = formatCitation(book);
  book.citationHtml = formatCitationHtml(book);
}

catalog.stats = {
  shelves: catalog.shelves.length,
  books: catalog.books.length,
  verifiedBooks: catalog.books.filter((book) => book.verificationStatus === 'verified').length,
  animals: catalog.ornaments.filter((ornament) => ['bear', 'rabbit', 'cat', 'deer', 'animal'].includes(ornament.kind)).length,
};

const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
await Promise.all([
  mkdir(path.join(root, 'public', 'api'), { recursive: true }),
  mkdir(path.join(root, 'public', 'data'), { recursive: true }),
  mkdir(path.join(root, 'data'), { recursive: true }),
]);
await Promise.all([
  writeFile(path.join(root, 'public', 'api', 'library'), serialized),
  writeFile(path.join(root, 'public', 'data', 'library.json'), serialized),
  writeFile(path.join(root, 'data', 'library.json'), serialized),
]);
console.log(JSON.stringify(catalog.stats));
