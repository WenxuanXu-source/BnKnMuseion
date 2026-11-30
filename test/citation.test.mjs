import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCitation, formatCitationHtml } from '../shared/citation.mjs';

const western = {
  title: 'The Wind-Up Bird Chronicle',
  authors: [{ family: 'Murakami', given: 'Haruki', name: 'Haruki Murakami' }],
  translators: [{ family: 'Birnbaum', given: 'Alfred', name: 'Alfred Birnbaum' }],
  publisher: 'Vintage Books',
  publicationPlace: 'New York',
  publicationYear: '1997',
  language: 'en',
};

test('formats a Western bibliography citation with translation and italic title', () => {
  const text = formatCitation(western);
  assert.match(text, /^Murakami, Haruki\./);
  assert.match(text, /The Wind-Up Bird Chronicle\./);
  assert.match(text, /Translated by Alfred Birnbaum\./);
  assert.match(text, /New York: Vintage Books, 1997\./);
  assert.match(formatCitationHtml(western), /<cite>The Wind-Up Bird Chronicle<\/cite>/);
});

test('formats Chinese citations in the requested punctuation pattern', () => {
  const citation = formatCitation({
    title: '挪威的森林',
    authors: [{ name: '村上春樹' }],
    translators: [{ name: '林少華' }],
    publicationPlace: '臺北',
    publisher: '時報文化',
    publicationYear: '1992',
    language: 'zh',
  });
  assert.equal(citation, '村上春樹：《挪威的森林》，林少華譯，臺北：時報文化，1992。');
});

test('uses Chinese placeholders for an incomplete Chinese imprint', () => {
  const citation = formatCitation({ title: '待訪書目', language: 'zh' });
  assert.equal(citation, '佚名：《待訪書目》，出版地不詳：出版社不詳，出版年不詳。');
});

test('keeps an English edition in Chicago style even when its original title is CJK', () => {
  const text = formatCitation({ ...western, originalTitle: 'ねじまき鳥クロニクル' });
  assert.match(text, /^Murakami, Haruki\./);
  assert.equal(text.includes('《'), false);
});

test('escapes untrusted citation text in HTML', () => {
  const html = formatCitationHtml({ ...western, title: '<script>alert(1)</script>' });
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /&lt;script&gt;/);
});
