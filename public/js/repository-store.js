import { formatCitation, formatCitationHtml } from './citation.js';
import { bookPayload, ornamentPayload, shelfPayload } from './validation.js';

const defaultSite = {
  title: "Wenxuan Xu's Museion",
  domain: 'museion.wenxuanxu.uk',
  description: 'A quiet digital study for distant reading.',
};

const now = () => new Date().toISOString();

function clone(value) {
  return structuredClone(value);
}

function withCitations(book) {
  return {
    ...book,
    citation: formatCitation(book),
    citationHtml: formatCitationHtml(book),
  };
}

export function normalizeLibrary(input) {
  if (!input || !Array.isArray(input.shelves) || !Array.isArray(input.books) || !Array.isArray(input.ornaments)) {
    throw new Error('藏書 JSON 缺少 shelves、books 或 ornaments 陣列。');
  }
  const library = {
    site: { ...defaultSite, ...(input.site || {}) },
    shelves: clone(input.shelves),
    books: clone(input.books).map(withCitations),
    ornaments: clone(input.ornaments),
  };
  library.stats = {
    shelves: library.shelves.length,
    books: library.books.length,
    verifiedBooks: library.books.filter((book) => book.verificationStatus === 'verified').length,
    animals: library.ornaments.filter((ornament) => ['bear', 'rabbit', 'cat', 'deer', 'animal'].includes(ornament.kind)).length,
  };
  return library;
}

function encodeBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function decodeBase64(value) {
  const binary = atob(String(value || '').replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function shelfDb(library) {
  return {
    prepare() {
      return { get: (id) => library.shelves.some((shelf) => shelf.id === id) ? { id } : null };
    },
  };
}

function assertShelfPosition(library, payload, existingId = null) {
  const conflict = library.shelves.find((shelf) => {
    if (shelf.id === existingId) return false;
    const overlapsRow = shelf.row < payload.row + payload.rowSpan && payload.row < shelf.row + shelf.rowSpan;
    const overlapsColumn = shelf.column < payload.column + payload.columnSpan && payload.column < shelf.column + shelf.columnSpan;
    return overlapsRow && overlapsColumn;
  });
  if (conflict) throw new Error(`格子位置與「${conflict.name}」重疊。`);
}

function notFound(label) {
  const error = new Error(`${label}不存在。`);
  error.status = 404;
  return error;
}

export class RepositoryLibraryStore {
  constructor({ owner, repo, branch = 'main', path = 'public/api/library', token, fetchImpl = fetch }) {
    if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) throw new Error('GitHub 倉庫需使用 owner/repo 格式。');
    if (!branch || /\s/.test(branch)) throw new Error('GitHub 分支名稱不正確。');
    if (!path || path.startsWith('/') || path.split('/').includes('..')) throw new Error('GitHub 檔案路徑不正確。');
    if (!token) throw new Error('請輸入 GitHub personal access token。');
    this.owner = owner;
    this.repo = repo;
    this.branch = branch;
    this.path = path;
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.library = null;
    this.sha = null;
    this.lastCommit = null;
  }

  get repositoryPath() {
    return `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`;
  }

  get contentsPath() {
    return this.path.split('/').map(encodeURIComponent).join('/');
  }

  async githubRequest(endpoint, options = {}) {
    const response = await this.fetchImpl(`https://api.github.com${endpoint}`, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
    const payload = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(payload?.message || `GitHub 請求失敗（${response.status}）`);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload;
  }

  async verify() {
    const [user, repository] = await Promise.all([
      this.githubRequest('/user'),
      this.githubRequest(this.repositoryPath),
    ]);
    return { login: user.login, canPush: Boolean(repository.permissions?.push) };
  }

  async load({ allowFallback = true } = {}) {
    let record;
    try {
      record = await this.githubRequest(`${this.repositoryPath}/contents/${this.contentsPath}?ref=${encodeURIComponent(this.branch)}`);
    } catch (error) {
      if (error.status !== 404 || !allowFallback) throw error;
      const response = await this.fetchImpl('/data/library.json', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('GitHub 尚無藏書檔案，也無法讀取內建藏書快照。');
      this.library = normalizeLibrary(await response.json());
      this.sha = null;
      this.lastCommit = null;
      return clone(this.library);
    }
    if (Array.isArray(record) || record.type !== 'file') throw new Error('GitHub 藏書路徑不是單一檔案。');
    this.library = normalizeLibrary(JSON.parse(decodeBase64(record.content)));
    this.sha = record.sha;
    this.lastCommit = record.sha;
    return clone(this.library);
  }

  async save(library, message) {
    const normalized = normalizeLibrary(library);
    const body = {
      message: message.slice(0, 200),
      content: encodeBase64(`${JSON.stringify(normalized, null, 2)}\n`),
      branch: this.branch,
      ...(this.sha ? { sha: this.sha } : {}),
    };
    let record;
    try {
      record = await this.githubRequest(`${this.repositoryPath}/contents/${this.contentsPath}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
    } catch (error) {
      if (error.status === 409 || error.status === 422) {
        throw new Error('GitHub 檔案已被其他工作階段更新。請重新載入藏書後再儲存，避免覆蓋最新內容。');
      }
      throw error;
    }
    this.library = normalized;
    this.sha = record.content.sha;
    this.lastCommit = record.commit.sha;
    return clone(normalized);
  }

  async mutate(mutator, message) {
    if (!this.library) await this.load();
    const next = clone(this.library);
    const result = mutator(next);
    await this.save(next, message);
    return result;
  }

  async adminRequest(path, options = {}) {
    const url = new URL(path, 'https://museion.local');
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : {};

    if (url.pathname === '/api/admin/library' && method === 'GET') {
      return this.library ? clone(this.library) : this.load();
    }

    if (url.pathname === '/api/admin/shelves/reorder' && method === 'POST') {
      if (!Array.isArray(body.shelves)) throw new Error('缺少格子順序資料。');
      await this.mutate((library) => {
        body.shelves.forEach((item, index) => {
          const shelf = library.shelves.find((entry) => entry.id === item.id);
          if (!shelf) return;
          shelf.row = Math.max(1, Number(item.row) || 1);
          shelf.column = Math.max(1, Number(item.column) || 1);
          shelf.updatedAt = now();
        });
      }, 'Reorder Museion shelves');
      return { shelves: this.library.shelves };
    }

    if (url.pathname === '/api/admin/books/reorder' && method === 'POST') {
      if (!Array.isArray(body.books)) throw new Error('缺少書籍順序資料。');
      await this.mutate((library) => {
        body.books.forEach((item, index) => {
          const book = library.books.find((entry) => entry.id === item.id);
          if (!book) return;
          book.shelfId = item.shelfId || null;
          book.position = index;
          book.updatedAt = now();
        });
      }, 'Reorder Museion books');
      return { books: this.library.books };
    }

    const shelfMatch = url.pathname.match(/^\/api\/admin\/shelves(?:\/([^/]+))?$/);
    if (shelfMatch) {
      const id = shelfMatch[1] ? decodeURIComponent(shelfMatch[1]) : null;
      if (!id && method === 'GET') return { shelves: this.library?.shelves || [] };
      if (!id && method === 'POST') {
        const payload = shelfPayload(body);
        const shelf = await this.mutate((library) => {
          assertShelfPosition(library, payload);
          const created = { id: crypto.randomUUID(), ...payload, createdAt: now(), updatedAt: now() };
          library.shelves.push(created);
          return created;
        }, `Add Museion shelf ${payload.name}`);
        return { shelf };
      }
      const existing = this.library?.shelves.find((shelf) => shelf.id === id);
      if (!existing) throw notFound('格子');
      if (method === 'PUT' || method === 'PATCH') {
        const payload = shelfPayload(body, existing);
        const shelf = await this.mutate((library) => {
          const current = library.shelves.find((shelf) => shelf.id === id);
          assertShelfPosition(library, payload, id);
          Object.assign(current, payload, { updatedAt: now() });
          return current;
        }, `Update Museion shelf ${existing.name}`);
        return { shelf };
      }
      if (method === 'DELETE') {
        const cascade = url.searchParams.get('cascade') === 'true';
        await this.mutate((library) => {
          const count = library.books.filter((book) => book.shelfId === id).length;
          if (count && !cascade) {
            const error = new Error(`格子仍有 ${count} 本書，請先移走書籍再刪除。`);
            error.bookCount = count;
            throw error;
          }
          library.shelves = library.shelves.filter((shelf) => shelf.id !== id);
          if (cascade) {
            library.books = library.books.filter((book) => book.shelfId !== id);
            library.ornaments = library.ornaments.filter((ornament) => ornament.shelfId !== id);
          }
        }, `Delete Museion shelf ${existing.name}`);
        return { deleted: id };
      }
    }

    const bookMatch = url.pathname.match(/^\/api\/admin\/books(?:\/([^/]+))?$/);
    if (bookMatch) {
      const id = bookMatch[1] ? decodeURIComponent(bookMatch[1]) : null;
      if (!id && method === 'GET') return { books: this.library?.books || [] };
      if (!id && method === 'POST') {
        const payload = bookPayload(body, null, shelfDb(this.library));
        const book = await this.mutate((library) => {
          const created = withCitations({ id: crypto.randomUUID(), ...payload, createdAt: now(), updatedAt: now() });
          library.books.push(created);
          return created;
        }, `Add Museion book ${payload.title}`);
        return { book };
      }
      const existing = this.library?.books.find((book) => book.id === id);
      if (!existing) throw notFound('藏書');
      if (method === 'PUT' || method === 'PATCH') {
        const payload = bookPayload(body, existing, shelfDb(this.library));
        const book = await this.mutate((library) => {
          const current = library.books.find((book) => book.id === id);
          Object.assign(current, payload, { updatedAt: now() });
          return withCitations(current);
        }, `Update Museion book ${existing.title}`);
        return { book };
      }
      if (method === 'DELETE') {
        await this.mutate((library) => {
          library.books = library.books.filter((book) => book.id !== id);
        }, `Delete Museion book ${existing.title}`);
        return { deleted: id };
      }
    }

    const ornamentMatch = url.pathname.match(/^\/api\/admin\/ornaments(?:\/([^/]+))?$/);
    if (ornamentMatch) {
      const id = ornamentMatch[1] ? decodeURIComponent(ornamentMatch[1]) : null;
      if (!id && method === 'GET') return { ornaments: this.library?.ornaments || [] };
      if (!id && method === 'POST') {
        const payload = ornamentPayload(body, null, shelfDb(this.library));
        const ornament = await this.mutate((library) => {
          const created = { id: crypto.randomUUID(), ...payload, createdAt: now(), updatedAt: now() };
          library.ornaments.push(created);
          return created;
        }, `Add Museion ornament ${payload.name}`);
        return { ornament };
      }
      const existing = this.library?.ornaments.find((ornament) => ornament.id === id);
      if (!existing) throw notFound('小物件');
      if (method === 'PUT' || method === 'PATCH') {
        const payload = ornamentPayload(body, existing, shelfDb(this.library));
        const ornament = await this.mutate((library) => {
          const current = library.ornaments.find((ornament) => ornament.id === id);
          Object.assign(current, payload, { updatedAt: now() });
          return current;
        }, `Update Museion ornament ${existing.name}`);
        return { ornament };
      }
      if (method === 'DELETE') {
        await this.mutate((library) => {
          library.ornaments = library.ornaments.filter((ornament) => ornament.id !== id);
        }, `Delete Museion ornament ${existing.name}`);
        return { deleted: id };
      }
    }

    const error = new Error('找不到管理端點。');
    error.status = 404;
    throw error;
  }
}
