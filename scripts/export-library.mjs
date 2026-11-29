import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { librarySnapshot, openDatabase } from '../server/db.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dbPath = resolve(root, process.env.MUSEION_DB_PATH || 'data/library.sqlite');
const db = openDatabase(dbPath);

try {
  const snapshot = librarySnapshot(db);
  const json = `${JSON.stringify(snapshot, null, 2)}\n`;
  await mkdir(resolve(root, 'public/api/auth'), { recursive: true });
  await writeFile(resolve(root, 'public/api/auth/status'), `${JSON.stringify({ mode: 'repository', setupRequired: false, authenticated: false })}\n`, 'utf8');
  await writeFile(resolve(root, 'public/api/library'), json, 'utf8');
  await writeFile(resolve(root, 'public/data/library.json'), json, 'utf8');
  await writeFile(resolve(root, 'data/library.json'), json, 'utf8');
  console.log(`Exported ${snapshot.stats.books} books and ${snapshot.stats.shelves} shelves.`);
} finally {
  db.close();
}
