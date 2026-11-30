import { bookPayload } from './validation.js';

const fieldAliases = {
  title: ['title', 'booktitle', '書名', '书名', '題名', '题名'],
  spineTitle: ['spinetitle', '書脊書名', '书脊书名'],
  originalTitle: ['originaltitle', '原書名', '原名'],
  subtitle: ['subtitle', '副書名', '副题名'],
  isbn13: ['isbn13', 'isbn-13', 'isbn十三', 'isbn13碼'],
  isbn10: ['isbn10', 'isbn-10', 'isbn十'],
  authors: ['authors', 'author', '著者', '作者', '著作人'],
  translators: ['translators', 'translator', '譯者', '译者'],
  publisher: ['publisher', '出版社', '出版者', '出版單位'],
  publicationPlace: ['publicationplace', 'place', '出版地', '出版地點'],
  publicationYear: ['publicationyear', 'year', '出版年', '出版年份'],
  publicationDate: ['publicationdate', '出版日期'],
  edition: ['edition', '版次', '版本'],
  language: ['language', 'lang', '語言', '语言'],
  pages: ['pages', '頁數', '页数'],
  physicalDescription: ['physicaldescription', '物理描述', '實體描述'],
  series: ['series', '叢書', '丛书'],
  shelf: ['shelfid', 'shelf', '格子', '書架格子', '所在格子'],
  position: ['position', 'order', '順序', '顺序', '排序'],
  primaryColor: ['primarycolor', 'color', '主色', '顏色'],
  textColor: ['textcolor', '文字色'],
  height: ['height', '高度'],
  thickness: ['thickness', '厚度'],
  coverUrl: ['coverurl', '封面網址', '封面网址'],
  archiveUrl: ['archiveurl', '閱讀連結', '阅读链接'],
  archiveStatus: ['archivestatus', '閱讀狀態', '阅读状态'],
  verificationStatus: ['verificationstatus', '核驗狀態', '核验状态'],
  metadataSource: ['metadatasource', '資料來源', '资料来源'],
  metadataSourceUrl: ['metadatasourceurl', '來源網址', '来源网址'],
  notes: ['notes', '筆記', '笔记', '備註', '备注'],
  isDemo: ['isdemo', '示範資料', '示范资料'],
};

const templateHeaders = ['書名', '著者', '譯者', 'ISBN-13', 'ISBN-10', '出版社', '出版地', '出版年', '版次', '語言', '頁數', '格子', '順序', '主色', '核驗狀態', '備註'];

function normalizeKey(value) {
  return String(value || '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s_-]/g, '');
}

export function parseCsv(source) {
  const text = String(source || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
      continue;
    }
    if (char === '"' && value === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(value);
      value = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(value);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      value = '';
    } else {
      value += char;
    }
  }
  if (quoted) throw new Error('CSV 的引號沒有結束。');
  row.push(value);
  if (row.some((cell) => cell.trim())) rows.push(row);
  if (rows.length < 2) throw new Error('CSV 至少需要標題列與一本書。');
  const headers = rows.shift().map((header) => header.trim());
  return rows.map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ''])));
}

function pick(row, names) {
  const entries = new Map(Object.entries(row || {}).map(([key, value]) => [normalizeKey(key), value]));
  for (const name of names) {
    const value = entries.get(normalizeKey(name));
    if (value !== undefined && String(value).trim() !== '') return value;
  }
  return undefined;
}

function parseCreators(value) {
  if (value === undefined || value === null || value === '') return [];
  if (Array.isArray(value)) return value;
  const source = String(value).trim();
  if (source.startsWith('[') || source.startsWith('{')) {
    try {
      const parsed = JSON.parse(source);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      throw new Error('著者或譯者的 JSON 格式不正確。');
    }
  }
  return source.split(/\r?\n|；|;|、/).map((name) => name.trim()).filter(Boolean).map((name) => {
    if (name.includes(',')) {
      const [family, ...given] = name.split(',').map((part) => part.trim());
      return { family, given: given.join(', '), name: [given.join(', '), family].filter(Boolean).join(' ') };
    }
    const parts = name.split(/\s+/);
    if (parts.length > 1) return { family: parts.at(-1), given: parts.slice(0, -1).join(' '), name };
    return { family: '', given: '', name };
  });
}

function resolveShelf(value, shelves, defaultShelfId) {
  const query = String(value ?? '').trim();
  if (!query) return defaultShelfId || null;
  const shelf = shelves.find((entry) => entry.id === query) || shelves.find((entry) => entry.name === query);
  if (!shelf) throw new Error(`找不到格子「${query}」。`);
  return shelf.id;
}

export function parseBulkImport(source, { shelves = [], defaultShelfId = '' } = {}) {
  let input = source;
  if (typeof source === 'string') {
    const text = source.replace(/^\uFEFF/, '').trim();
    if (!text) throw new Error('請先選擇 CSV 或 JSON 檔案。');
    if (text.startsWith('[') || text.startsWith('{')) {
      try {
        input = JSON.parse(text);
      } catch {
        throw new Error('JSON 格式不正確。');
      }
    } else input = parseCsv(text);
  }
  if (!Array.isArray(input) && Array.isArray(input?.books)) input = input.books;
  if (!Array.isArray(input)) throw new Error('JSON 應是書籍陣列，或包含 books 陣列的物件。');
  if (!input.length) throw new Error('沒有可匯入的書籍。');
  if (input.length > 5000) throw new Error('每次最多匯入 5000 本書。');

  const records = input.map((row, index) => {
    try {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('每一列必須是書籍物件。');
      const raw = {};
      for (const [field, aliases] of Object.entries(fieldAliases)) raw[field] = pick(row, aliases);
      const book = bookPayload({
        ...raw,
        authors: parseCreators(raw.authors),
        translators: parseCreators(raw.translators),
        shelfId: resolveShelf(raw.shelf, shelves, defaultShelfId),
        position: raw.position === undefined || raw.position === '' ? index : raw.position,
        verificationStatus: raw.verificationStatus || 'unverified',
        metadataSource: raw.metadataSource || '批量匯入（CSV/JSON）',
      });
      return { row: index + 1, book };
    } catch (error) {
      return { row: index + 1, error: error.message };
    }
  });
  return records;
}

export function csvTemplate() {
  return `\uFEFF${templateHeaders.join(',')}\r\n`;
}
