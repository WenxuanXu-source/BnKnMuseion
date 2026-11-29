import test from 'node:test';
import assert from 'node:assert/strict';
import { isbn10To13, isbn13To10, isValidIsbn, normalizeIsbn } from '../shared/isbn.mjs';

test('normalizes ISBN separators and lowercase check digits', () => {
  assert.equal(normalizeIsbn('978-0-15-601219-5'), '9780156012195');
  assert.equal(normalizeIsbn('0-8044-2958-x'), '080442958X');
});

test('validates ISBN-10 and ISBN-13 checksums', () => {
  assert.equal(isValidIsbn('9780156012195'), true);
  assert.equal(isValidIsbn('0156012197'), true);
  assert.equal(isValidIsbn('000000006X'), true);
  assert.equal(isValidIsbn('9780156012196'), false);
  assert.equal(isValidIsbn('0156012198'), false);
  assert.equal(isValidIsbn('123'), false);
});

test('converts between ISBN-10 and ISBN-13', () => {
  assert.equal(isbn10To13('0156012197'), '9780156012195');
  assert.equal(isbn13To10('9780156012195'), '0156012197');
  assert.equal(isbn13To10('9780306406157'), '0306406152');
  assert.equal(isbn13To10('9781234567890'), '');
});

