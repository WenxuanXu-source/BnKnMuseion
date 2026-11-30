import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { extractCopyrightFields } from '../server/copyright-page.mjs';
import { readMultipart } from '../server/http.mjs';

test('copyright OCR extraction keeps observed fields and converts a valid ISBN', () => {
  const result = extractCopyrightFields({ lines: [
    { text: '書名：測試藏書', score: 0.98 },
    { text: '著者：司馬光', score: 0.97 },
    { text: '譯者：測試譯者', score: 0.96 },
    { text: '出版社：中華書局', score: 0.98 },
    { text: '出版地：北京', score: 0.95 },
    { text: '出版年：2016年', score: 0.94 },
    { text: '版次：第一版', score: 0.93 },
    { text: 'ISBN 978-7-101-07986-9', score: 0.99 },
  ] });
  assert.equal(result.fields.title, '測試藏書');
  assert.equal(result.fields.authors[0].name, '司馬光');
  assert.equal(result.fields.translators[0].name, '測試譯者');
  assert.equal(result.fields.publisher, '中華書局');
  assert.equal(result.fields.publicationPlace, '北京');
  assert.equal(result.fields.publicationYear, '2016');
  assert.equal(result.fields.edition, '第一版');
  assert.equal(result.fields.isbn13, '9787101079869');
  assert.equal(result.fields.verificationStatus, 'needs-review');
  assert.match(result.fields.notes, /OCR 原始文字/);
});

test('copyright OCR extraction does not choose between multiple ISBNs', () => {
  const result = extractCopyrightFields({ lines: [
    { text: 'Title: One Book', score: 0.99 },
    { text: 'Authors: First Author; Second Author', score: 0.99 },
    { text: 'ISBN 978-0-15-601219-5', score: 0.99 },
    { text: 'ISBN 978-7-101-07986-9', score: 0.99 },
  ] });
  assert.equal(result.fields.isbn13, undefined);
  assert.equal(result.fields.authors.length, 2);
  assert.equal(result.isbnCandidates.length, 2);
  assert.match(result.warnings.join(' '), /多個有效 ISBN/);
});

test('multipart reader extracts a binary file and text field', async () => {
  const boundary = 'museion-test-boundary';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="note"\r\n\r\nhello\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="page.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    Buffer.from([0xff, 0xd8, 0x00, 0xff]),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const req = Readable.from(body);
  req.headers = { 'content-type': `multipart/form-data; boundary=${boundary}` };
  const form = await readMultipart(req);
  assert.equal(form.fields.note, 'hello');
  assert.equal(form.files[0].name, 'page.jpg');
  assert.deepEqual([...form.files[0].data], [0xff, 0xd8, 0x00, 0xff]);
});
