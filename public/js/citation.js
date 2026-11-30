function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function creatorName(creator) {
  if (creator.family || creator.given) {
    return [creator.family, creator.given].filter(Boolean).join(', ');
  }
  return creator.name || creator.fullName || '';
}

function plainCreatorName(creator) {
  return creator.name || creator.fullName || [creator.given, creator.family].filter(Boolean).join(' ');
}

function yearOf(book, fallback = 'n.d.') {
  const value = book.publicationYear || book.publicationDate || '';
  const match = String(value).match(/\d{4}/);
  return match ? match[0] : fallback;
}

function isChinese(book) {
  const language = String(book.language || '').toLowerCase();
  if (language.startsWith('zh')) return true;
  if (language) return false;
  return /[\u3400-\u9fff]/.test(book.title || '');
}

function bibliographyAuthors(authors) {
  if (authors.length < 2) return authors[0] || '';
  if (authors.length === 2) return `${authors[0]}, and ${authors[1]}`;
  return `${authors.slice(0, -1).join(', ')}, and ${authors.at(-1)}`;
}

export function citationData(book) {
  const authors = (book.authors || []).map(creatorName).filter(Boolean);
  const plainAuthors = (book.authors || []).map(plainCreatorName).filter(Boolean).join('、');
  const plainTranslators = (book.translators || []).map(plainCreatorName).filter(Boolean).join('、');
  const title = book.title || 'Untitled';
  const chinese = isChinese(book);
  const place = book.publicationPlace || (chinese ? '出版地不詳' : 'n.p.');
  const publisher = book.publisher || (chinese ? '出版社不詳' : 'n.p.');
  const year = yearOf(book, chinese ? '出版年不詳' : 'n.d.');

  if (chinese) {
    const translatorPart = plainTranslators ? `，${plainTranslators}譯` : '';
    return `${plainAuthors || '佚名'}：《${title}》${translatorPart}，${place}：${publisher}，${year}。`;
  }

  const author = bibliographyAuthors(authors);
  const segments = [];
  if (author) segments.push(`${escapeHtml(author)}.`);
  segments.push(`<cite>${escapeHtml(title)}</cite>.`);
  if (book.edition && !/^first$/i.test(book.edition)) segments.push(`${escapeHtml(book.edition)}.`);
  if (plainTranslators) segments.push(`Translated by ${escapeHtml(plainTranslators)}.`);
  segments.push(`${escapeHtml(place)}: ${escapeHtml(publisher)}, ${year}.`);

  return {
    text: segments.map((segment) => segment.replace(/<[^>]+>/g, '')).join(' '),
    html: segments.join(' '),
  };
}

export function formatCitation(book) {
  const citation = citationData(book);
  return typeof citation === 'string' ? citation : citation.text;
}

export function formatCitationHtml(book) {
  const citation = citationData(book);
  return typeof citation === 'string' ? escapeHtml(citation) : citation.html;
}
