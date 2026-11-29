import test from 'node:test';
import assert from 'node:assert/strict';
import { bookPayload, ornamentPayload, shelfPayload } from '../server/validation.mjs';

test('shelf payload normalizes layout numbers and boolean strings', () => {
  const shelf = shelfPayload({ name: '文學', row: '2', column: 3, rowSpan: 1, columnSpan: 2, isPlaceholder: 'false' });
  assert.equal(shelf.row, 2);
  assert.equal(shelf.column, 3);
  assert.equal(shelf.columnSpan, 2);
  assert.equal(shelf.isPlaceholder, false);
  assert.throws(() => shelfPayload({ name: '' }), /名稱不可為空/);
});

test('book payload rejects invalid ISBN checksums', () => {
  assert.throws(() => bookPayload({ title: 'Test', isbn13: '9780156012196' }), /校驗碼不正確/);
});

test('book payload accepts valid ISBN and preserves explicit false flags', () => {
  const book = bookPayload({
    title: 'Test Book',
    isbn13: '978-0-15-601219-5',
    isbn10: '0-15-601219-7',
    authors: [{ family: 'Author', given: 'Test' }],
    isDemo: 'false',
    verificationStatus: 'verified',
  });
  assert.equal(book.isbn13, '9780156012195');
  assert.equal(book.isbn10, '0156012197');
  assert.equal(book.isDemo, false);
  assert.equal(book.verificationStatus, 'verified');
  assert.equal(book.authors.length, 1);
});

test('ornament payload validates allowed values and booleans', () => {
  const ornament = ornamentPayload({ name: '小熊', kind: 'bear', placement: 'shelf', animation: 'spin' });
  assert.equal(ornament.kind, 'bear');
  assert.equal(ornament.animation, 'spin');
  assert.throws(() => ornamentPayload({ name: '' }), /名稱不可為空/);
});
