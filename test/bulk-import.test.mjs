import test from 'node:test';
import assert from 'node:assert/strict';
import { csvTemplate, parseBulkImport, parseCsv } from '../public/js/bulk-import.js';

const shelves = [{ id: 'shelf-1', name: '文學' }];

test('CSV parser handles BOM, quoted commas and embedded newlines', () => {
  const rows = parseCsv('\uFEFF書名,著者,備註\r\n"書, 名","姓, 名","第一行\n第二行"\r\n');
  assert.equal(rows[0]['書名'], '書, 名');
  assert.equal(rows[0]['著者'], '姓, 名');
  assert.equal(rows[0]['備註'], '第一行\n第二行');
});

test('bulk import maps Chinese headers, creators, shelf names and order', () => {
  const records = parseBulkImport('書名,著者,譯者,ISBN-13,格子,順序\n測試藏書,司馬光,,9787101079869,文學,7\n', {
    shelves,
    defaultShelfId: '',
  });
  assert.equal(records.length, 1);
  assert.equal(records[0].error, undefined);
  assert.equal(records[0].book.title, '測試藏書');
  assert.equal(records[0].book.authors[0].name, '司馬光');
  assert.equal(records[0].book.isbn13, '9787101079869');
  assert.equal(records[0].book.shelfId, 'shelf-1');
  assert.equal(records[0].book.position, 7);
  assert.equal(records[0].book.primaryColor, '#8b9a7b');
});

test('bulk import reports row errors and accepts a books object', () => {
  const records = parseBulkImport({ books: [
    { title: '缺少 ISBN 也可以', isbn13: '' },
    { title: '', isbn13: '9787101079869' },
    { title: '錯誤校驗碼', isbn13: '9787101079868' },
  ] }, { shelves });
  assert.equal(records[0].book.title, '缺少 ISBN 也可以');
  assert.match(records[1].error, /書名不可為空/);
  assert.match(records[2].error, /校驗碼不正確/);
});

test('CSV template contains headers only and no invented metadata', () => {
  const template = csvTemplate();
  assert.match(template, /^\uFEFF書名,著者/);
  assert.equal(template.trim().split('\r\n').length, 1);
});
