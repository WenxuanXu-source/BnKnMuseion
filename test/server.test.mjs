import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMuseionServer } from '../server/index.mjs';

const testDirectory = fileURLToPath(new URL('.', import.meta.url));

test('public library, authentication, CRUD, ordering and export work together', async (t) => {
  const directory = mkdtempSync(join(testDirectory, '.server-'));
  const dbPath = join(directory, 'library.sqlite');
  const { server } = createMuseionServer({ dbPath, config: { publicUrl: 'http://127.0.0.1' } });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  });

  async function request(path, { method = 'GET', body, cookie } = {}) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text();
    return { response, payload };
  }

  const health = await request('/api/health');
  assert.equal(health.response.status, 200);
  assert.equal(health.payload.ok, true);

  const publicLibrary = await request('/api/library');
  assert.equal(publicLibrary.response.status, 200);
  assert.equal(publicLibrary.payload.shelves.length, 56);
  assert.equal(publicLibrary.payload.books.length, 761);
  assert.equal(publicLibrary.payload.stats.verifiedBooks, 2);
  assert.equal(publicLibrary.payload.books.some((book) => book.isDemo), false);
  assert.equal(new Set(publicLibrary.payload.shelves.map((shelf) => `${shelf.row}:${shelf.column}`)).size, 56);

  const adminPage = await fetch(`${base}/admin/`);
  assert.equal(adminPage.status, 200);
  assert.match(adminPage.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(adminPage.headers.get('x-frame-options'), 'DENY');

  const unauthorized = await request('/api/admin/library');
  assert.equal(unauthorized.response.status, 401);

  const initialStatus = await request('/api/auth/status');
  assert.equal(initialStatus.payload.setupRequired, true);
  assert.equal(initialStatus.payload.authenticated, false);

  const shortPassword = await request('/api/auth/setup', { method: 'POST', body: { password: 'short' } });
  assert.equal(shortPassword.response.status, 400);

  const setup = await request('/api/auth/setup', { method: 'POST', body: { password: 'correct-horse-battery' } });
  assert.equal(setup.response.status, 201);
  const cookie = setup.response.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^museion_session=/);
  assert.match(setup.response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(setup.response.headers.get('set-cookie'), /SameSite=Strict/);

  const duplicateSetup = await request('/api/auth/setup', { method: 'POST', body: { password: 'correct-horse-battery' } });
  assert.equal(duplicateSetup.response.status, 409);

  const shelfCreated = await request('/api/admin/shelves', {
    method: 'POST',
    cookie,
    body: { name: 'Translation', description: 'Translated literature', row: 8, column: 1, rowSpan: 1, columnSpan: 1, isPlaceholder: false },
  });
  assert.equal(shelfCreated.response.status, 201);
  const shelf = shelfCreated.payload.shelf;
  assert.equal(shelf.isPlaceholder, false);

  const overlap = await request('/api/admin/shelves', {
    method: 'POST',
    cookie,
    body: { name: 'Overlap', row: 8, column: 1 },
  });
  assert.equal(overlap.response.status, 400);
  assert.match(overlap.payload.error, /重疊/);

  const invalidBook = await request('/api/admin/books', {
    method: 'POST',
    cookie,
    body: { title: 'Wrong ISBN', shelfId: shelf.id, isbn13: '9780156012196' },
  });
  assert.equal(invalidBook.response.status, 400);
  assert.match(invalidBook.payload.error, /校驗碼/);

  const bookCreated = await request('/api/admin/books', {
    method: 'POST',
    cookie,
    body: {
      title: 'The Wind-Up Bird Chronicle',
      spineTitle: 'The Wind-Up Bird Chronicle',
      isbn13: '9780679775430',
      isbn10: '0679775439',
      authors: [{ family: 'Murakami', given: 'Haruki' }],
      translators: [{ family: 'Birnbaum', given: 'Alfred' }],
      publisher: 'Vintage Books',
      publicationPlace: 'New York',
      publicationYear: '1997',
      language: 'en',
      shelfId: shelf.id,
      position: 0,
      verificationStatus: 'verified',
      primaryColor: '#6f7f86',
    },
  });
  assert.equal(bookCreated.response.status, 201, JSON.stringify(bookCreated.payload));
  const book = bookCreated.payload.book;
  assert.equal(book.verificationStatus, 'verified');
  assert.equal(book.translators.length, 1);
  assert.match(book.citation, /Translated by Alfred Birnbaum/);

  const secondBook = await request('/api/admin/books', {
    method: 'POST',
    cookie,
    body: { title: 'Second Book', shelfId: shelf.id, position: 1 },
  });
  assert.equal(secondBook.response.status, 201);

  const reordered = await request('/api/admin/books/reorder', {
    method: 'POST',
    cookie,
    body: { books: [
      { id: secondBook.payload.book.id, shelfId: shelf.id, position: 0 },
      { id: book.id, shelfId: shelf.id, position: 1 },
    ] },
  });
  assert.equal(reordered.response.status, 200);
  assert.equal(reordered.payload.books.find((item) => item.id === book.id).position, 1);

  const ornament = await request('/api/admin/ornaments', {
    method: 'POST',
    cookie,
    body: { name: '小熊', kind: 'bear', shelfId: shelf.id, placement: 'shelf', animation: 'spin', message: '慢慢看，不著急。' },
  });
  assert.equal(ornament.response.status, 201);
  assert.equal(ornament.payload.ornament.kind, 'bear');

  const publicAfterChanges = await request('/api/library');
  assert.equal(publicAfterChanges.payload.stats.books, 763);
  assert.equal(publicAfterChanges.payload.stats.animals, 5);

  const protectedDelete = await request(`/api/admin/shelves/${shelf.id}`, { method: 'DELETE', cookie });
  assert.equal(protectedDelete.response.status, 409);
  assert.equal(protectedDelete.payload.bookCount, 2);

  const exported = await request('/api/admin/export', { cookie });
  assert.equal(exported.response.status, 200);
  assert.match(exported.response.headers.get('content-disposition'), /museion-library\.json/);
  assert.equal(exported.payload.site.domain, 'museion.wenxuanxu.uk');

  const logout = await request('/api/auth/logout', { method: 'POST', cookie });
  assert.equal(logout.response.status, 200);
  const afterLogout = await request('/api/admin/library', { cookie });
  assert.equal(afterLogout.response.status, 401);
});
