import test from 'node:test';
import assert from 'node:assert/strict';
import { RepositoryLibraryStore, normalizeLibrary } from '../public/js/repository-store.js';

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function githubMock(initial) {
  let stored = normalizeLibrary(initial);
  let sha = 'sha-initial';
  const writes = [];
  const fetchImpl = async (input, options = {}) => {
    const url = new URL(input);
    const method = options.method || 'GET';
    if (url.pathname === '/user') return response({ login: 'librarian' });
    if (url.pathname === '/repos/wenxuan/museion') return response({ permissions: { push: true } });
    if (url.pathname === '/repos/wenxuan/museion/contents/public/api/library' && method === 'GET') {
      return response({ type: 'file', sha, content: Buffer.from(JSON.stringify(stored), 'utf8').toString('base64') });
    }
    if (url.pathname === '/repos/wenxuan/museion/contents/public/api/library' && method === 'PUT') {
      const body = JSON.parse(options.body);
      writes.push(body);
      stored = normalizeLibrary(JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')));
      sha = `sha-${writes.length}`;
      return response({ content: { sha }, commit: { sha: `commit-${writes.length}` } }, 201);
    }
    return response({ message: 'Not found' }, 404);
  };
  return { fetchImpl, writes, get stored() { return stored; } };
}

const fixture = {
  site: { title: "Wenxuan Xu's Museion", domain: 'museion.wenxuanxu.uk' },
  shelves: [{ id: 'shelf-1', name: '格子 01', row: 1, column: 1, rowSpan: 1, columnSpan: 1, isPlaceholder: true }],
  books: [],
  ornaments: [],
};

test('repository bulk import validates the whole batch before one commit', async () => {
  const mock = githubMock(fixture);
  const store = new RepositoryLibraryStore({
    owner: 'wenxuan',
    repo: 'museion',
    branch: 'main',
    token: 'test-token',
    fetchImpl: mock.fetchImpl,
  });
  await store.load();

  await assert.rejects(
    store.adminRequest('/api/admin/books/import', {
      method: 'POST',
      body: JSON.stringify({ books: [
        { title: 'Valid title', shelfId: 'shelf-1' },
        { title: 'Invalid ISBN', isbn13: '9787101079868', shelfId: 'shelf-1' },
      ] }),
    }),
    (error) => error.issues?.[0]?.row === 2,
  );
  assert.equal(mock.writes.length, 0);

  const result = await store.adminRequest('/api/admin/books/import', {
    method: 'POST',
    body: JSON.stringify({ books: [
      { title: 'First imported book', shelfId: 'shelf-1' },
      { title: 'Second imported book', shelfId: 'shelf-1', verificationStatus: 'needs-review' },
    ] }),
  });
  assert.equal(result.imported, 2);
  assert.equal(mock.writes.length, 1);
  assert.equal(mock.stored.stats.books, 2);
  assert.equal(mock.stored.books[1].verificationStatus, 'needs-review');
});

test('repository-backed admin validates, commits and refreshes citations', async () => {
  const mock = githubMock(fixture);
  const store = new RepositoryLibraryStore({
    owner: 'wenxuan',
    repo: 'museion',
    branch: 'main',
    token: 'test-token',
    fetchImpl: mock.fetchImpl,
  });

  const identity = await store.verify();
  assert.equal(identity.login, 'librarian');
  assert.equal(identity.canPush, true);
  await store.load();

  const created = await store.adminRequest('/api/admin/books', {
    method: 'POST',
    body: JSON.stringify({
      title: 'The Wind-Up Bird Chronicle',
      isbn13: '9780679775430',
      authors: [{ family: 'Murakami', given: 'Haruki' }],
      translators: [{ family: 'Birnbaum', given: 'Alfred' }],
      publicationPlace: 'New York',
      publisher: 'Vintage Books',
      publicationYear: '1997',
      language: 'en',
      shelfId: 'shelf-1',
    }),
  });
  assert.match(created.book.citation, /Translated by Alfred Birnbaum/);
  assert.equal(mock.stored.stats.books, 1);

  const updated = await store.adminRequest(`/api/admin/books/${created.book.id}`, {
    method: 'PUT',
    body: JSON.stringify({ title: 'Wind-Up Bird Chronicle', edition: 'Second edition' }),
  });
  assert.equal(updated.book.title, 'Wind-Up Bird Chronicle');
  assert.match(updated.book.citation, /Second edition/);
  assert.equal(mock.stored.books[0].title, 'Wind-Up Bird Chronicle');
  assert.equal(mock.writes.length, 2);

  await assert.rejects(
    store.adminRequest('/api/admin/shelves', {
      method: 'POST',
      body: JSON.stringify({ name: '重疊格子', row: 1, column: 1 }),
    }),
    /重疊/,
  );
  await assert.rejects(
    store.adminRequest('/api/admin/shelves/shelf-1', { method: 'DELETE' }),
    /仍有 1 本書/,
  );
  assert.equal(mock.writes.length, 2);

  const ornament = await store.adminRequest('/api/admin/ornaments', {
    method: 'POST',
    body: JSON.stringify({ name: '小熊', kind: 'bear', shelfId: 'shelf-1', placement: 'shelf', animation: 'spin' }),
  });
  assert.equal(ornament.ornament.kind, 'bear');
  assert.equal(mock.stored.stats.animals, 1);
});

test('large repository files load and save through the Git Data API', async () => {
  const largeLibrary = normalizeLibrary({
    ...fixture,
    books: [{
      id: 'book-large',
      shelfId: 'shelf-1',
      title: 'Large catalogue',
      notes: 'x'.repeat(1_100_000),
      position: 0,
    }],
  });
  const storedText = `${JSON.stringify(largeLibrary, null, 2)}\n`;
  const calls = [];
  const writes = [];
  let currentCommit = 'commit-initial';

  const fetchImpl = async (input, options = {}) => {
    const url = new URL(input);
    const method = options.method || 'GET';
    calls.push(`${method} ${url.pathname}${url.search}`);
    if (url.pathname === '/repos/wenxuan/museion/contents/public/api/library') {
      return response({ message: 'This API returns blobs up to 1 MB in size. The requested blob is too large.' }, 403);
    }
    if (url.pathname === '/repos/wenxuan/museion/git/ref/heads/main' && method === 'GET') {
      return response({ object: { sha: currentCommit } });
    }
    if (url.pathname === `/repos/wenxuan/museion/git/commits/${currentCommit}`) {
      return response({ tree: { sha: 'tree-initial' } });
    }
    if (url.pathname === '/repos/wenxuan/museion/git/trees/tree-initial' && url.search === '?recursive=1') {
      return response({ tree: [{ path: 'public/api/library', type: 'blob', sha: 'blob-initial' }] });
    }
    if (url.pathname === '/repos/wenxuan/museion/git/blobs/blob-initial') {
      return response({ content: Buffer.from(storedText, 'utf8').toString('base64') });
    }
    if (url.pathname === '/repos/wenxuan/museion/git/blobs' && method === 'POST') {
      writes.push(JSON.parse(options.body));
      return response({ sha: 'blob-new' }, 201);
    }
    if (url.pathname === '/repos/wenxuan/museion/git/trees' && method === 'POST') {
      writes.push(JSON.parse(options.body));
      return response({ sha: 'tree-new' }, 201);
    }
    if (url.pathname === '/repos/wenxuan/museion/git/commits' && method === 'POST') {
      writes.push(JSON.parse(options.body));
      currentCommit = 'commit-new';
      return response({ sha: currentCommit }, 201);
    }
    if (url.pathname === '/repos/wenxuan/museion/git/refs/heads/main' && method === 'PATCH') {
      writes.push(JSON.parse(options.body));
      return response({ object: { sha: currentCommit } });
    }
    return response({ message: 'Not found' }, 404);
  };

  const store = new RepositoryLibraryStore({
    owner: 'wenxuan',
    repo: 'museion',
    branch: 'main',
    token: 'test-token',
    fetchImpl,
  });

  const loaded = await store.load();
  assert.equal(loaded.books[0].id, 'book-large');
  assert.equal(store.lastCommit, 'commit-initial');
  assert(calls.includes('GET /repos/wenxuan/museion/git/blobs/blob-initial'));

  await store.save(loaded, 'Save large library');
  assert.equal(store.lastCommit, 'commit-new');
  assert.equal(writes.length, 4);
  assert.equal(writes[2].parents[0], 'commit-initial');
  assert.equal(writes[3].sha, 'commit-new');
  assert.equal(writes[3].force, false);
  assert.equal(JSON.parse(Buffer.from(writes[0].content, 'base64').toString('utf8')).stats.books, 1);
  assert(!calls.some((call) => call.startsWith('PUT /repos/wenxuan/museion/contents/')));
});
