import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMuseionServer } from '../server/index.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

test('admin bulk import is atomic and copyright upload validates file types', async (t) => {
  const directory = mkdtempSync(join(root, 'data', 'import-test-'));
  const { server, db } = createMuseionServer({ dbPath: join(directory, 'test.sqlite') });
  await new Promise((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise));
  t.after(async () => {
    await new Promise((resolvePromise) => server.close(resolvePromise));
    rmSync(directory, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const setup = await fetch(`${base}/api/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-password-123' }),
  });
  assert.equal(setup.status, 201);
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const headers = { Cookie: cookie, 'Content-Type': 'application/json' };

  const library = await (await fetch(`${base}/api/admin/library`, { headers: { Cookie: cookie } })).json();
  const shelfId = library.shelves[0].id;
  const before = db.prepare('SELECT COUNT(*) AS count FROM books').get().count;

  const imported = await fetch(`${base}/api/admin/books/import`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ books: [
      { title: '整合測試藏書一', isbn13: '9787101079869', shelfId },
      { title: '整合測試藏書二', shelfId },
    ] }),
  });
  assert.equal(imported.status, 201);
  const importedBody = await imported.json();
  assert.equal(importedBody.imported, 2);
  assert.equal(importedBody.results[0].status, 'imported');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM books').get().count, before + 2);

  const rejected = await fetch(`${base}/api/admin/books/import`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ books: [
      { title: '不應寫入', shelfId },
      { title: '錯誤 ISBN', isbn13: '9787101079868', shelfId },
    ] }),
  });
  assert.equal(rejected.status, 400);
  const rejectedBody = await rejected.json();
  assert.equal(rejectedBody.issues[0].row, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM books').get().count, before + 2);

  const form = new FormData();
  form.append('photo', new Blob(['not an image'], { type: 'text/plain' }), 'page.txt');
  const invalidPhoto = await fetch(`${base}/api/admin/import/copyright-page`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: form,
  });
  assert.equal(invalidPhoto.status, 422);
  assert.match((await invalidPhoto.json()).error, /僅支援 JPEG/);
});
