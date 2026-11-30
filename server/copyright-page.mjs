import { spawn } from 'node:child_process';
import { delimiter, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isbn10To13, isbn13To10, isValidIsbn, normalizeIsbn } from '../shared/isbn.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

function splitNames(value) {
  return String(value || '')
    .replace(/[；;]/g, '、')
    .split(/、|，|,\s*(?=[A-Za-z])|\s+(?:and|&)\s+/i)
    .map((name) => name.replace(/^[\s（(].*?[）)]\s*/, '').replace(/[\s。.]$/, '').replace(/等$/, '').trim())
    .filter(Boolean);
}

function creator(name) {
  if (/[A-Za-z]/.test(name) && name.includes(',')) {
    const [family, ...given] = name.split(',').map((part) => part.trim());
    return { family, given: given.join(', '), name: [given.join(', '), family].filter(Boolean).join(' ') };
  }
  if (/[A-Za-z]/.test(name)) {
    const parts = name.split(/\s+/);
    if (parts.length > 1) {
      return { family: parts.at(-1), given: parts.slice(0, -1).join(' '), name };
    }
  }
  return { family: '', given: '', name };
}

function labeledValue(line, labels) {
  const escaped = [...labels].sort((a, b) => b.length - a.length).map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const match = line.match(new RegExp(`(?:^|[\\s（(])(?:${escaped})(?![A-Za-z])\\s*[:：]?\\s*(.+)$`, 'i'));
  return match?.[1]?.replace(/[；;，,。.]$/, '').trim() || '';
}

export function extractCopyrightFields(input) {
  const lines = Array.isArray(input?.lines) ? input.lines.map((line) => String(line.text || '').trim()).filter(Boolean) : [];
  const text = lines.join('\n');
  const fields = {};
  const isbnCandidates = [];
  const warnings = [];

  for (const line of lines) {
    const compact = line.replace(/[\s-]/g, '');
    const matches = compact.match(/\d{9,13}X?/gi) || [];
    for (const match of matches) {
      const isbn = normalizeIsbn(match);
      if (isValidIsbn(isbn) && !isbnCandidates.includes(isbn)) isbnCandidates.push(isbn);
    }
  }
  if (isbnCandidates.length === 1) {
    const isbn = isbnCandidates[0];
    fields.isbn13 = isbn.length === 13 ? isbn : isbn10To13(isbn);
    fields.isbn10 = isbn.length === 10 ? isbn : isbn13To10(isbn);
  } else if (isbnCandidates.length > 1) {
    warnings.push('照片中出現多個有效 ISBN，未自動選定版本。');
  }

  for (const line of lines) {
    const title = labeledValue(line, ['書名', '题名', '書名題名', 'Title']);
    if (!fields.title && title) fields.title = title;
    const authors = labeledValue(line, ['著者', '作者', '著作人', '著', 'Author', 'Authors']);
    if (!fields.authors && authors) fields.authors = splitNames(authors).map(creator);
    const translators = labeledValue(line, ['譯者', '译者', '翻譯者', 'Translator', 'Translators']);
    if (!fields.translators && translators) fields.translators = splitNames(translators).map(creator);
    const publisher = labeledValue(line, ['出版者', '出版社', '出版', 'Publisher']);
    if (!fields.publisher && publisher) fields.publisher = publisher;
    const place = labeledValue(line, ['出版地', '出版地點', 'Place of publication', 'Place']);
    if (!fields.publicationPlace && place) fields.publicationPlace = place;
    const edition = labeledValue(line, ['版次', '版本', 'Edition']);
    if (!fields.edition && edition) fields.edition = edition;
    const pages = labeledValue(line, ['頁數', '页数', 'Pages']);
    if (!fields.pages && pages) {
      const count = pages.match(/\d+/)?.[0];
      if (count) fields.pages = Number(count);
    }
    const publicationDate = labeledValue(line, ['出版日期', '出版年月', 'Publication date']);
    if (!fields.publicationDate && publicationDate) fields.publicationDate = publicationDate;
  }

  for (const line of lines) {
    const years = [...line.matchAll(/(?:19|20)\d{2}/g)].map((match) => match[0]);
    if (!fields.publicationYear && /出版|印行|Published|Publication/i.test(line) && years.length === 1) {
      fields.publicationYear = years[0];
    }
    const combined = line.match(/^([^：:]{2,20})[：:]\s*([^，,]{2,80})[，,]\s*((?:19|20)\d{2})/);
    if (combined) {
      fields.publicationPlace ||= combined[1].trim();
      fields.publisher ||= combined[2].trim();
      fields.publicationYear ||= combined[3];
    }
  }

  if (!fields.title) warnings.push('未找到明確書名，請對照原始文字手動補上。');
  if (!isbnCandidates.length) warnings.push('未找到可通過校驗碼的 ISBN，可能是拍攝或 OCR 不清楚。');
  if (input?.lines?.some((line) => Number(line.score) < 0.65)) warnings.push('部分文字的信心分數偏低，請特別核對數字與版次。');
  warnings.push('OCR 結果只是候選資料；譯者、出版地與版次必須人工確認。');

  const now = new Date().toISOString();
  return {
    fields: {
      ...fields,
      metadataSource: '版權頁照片 OCR（本機 RapidOCR）',
      metadataCheckedAt: now,
      verificationStatus: 'needs-review',
      notes: text ? `版權頁 OCR 原始文字（待核對）：\n${text.slice(0, 3500)}` : '',
    },
    isbnCandidates,
    text,
    warnings,
  };
}

export function runCopyrightOcr(file, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const mime = String(file.type || '').toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
      reject(new Error('版權頁照片僅支援 JPEG、PNG 或 WebP。'));
      return;
    }
    if (!file.data?.length) {
      reject(new Error('沒有收到版權頁照片。'));
      return;
    }

    const python = options.python || process.env.MUSEION_PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
    const pythonArgs = /(?:^|[\\/])py(?:\.exe)?$/i.test(python) ? ['-3'] : [];
    pythonArgs.push(resolve(root, 'server/copyright_page_ocr.py'));
    const child = spawn(python, pythonArgs, {
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONPATH: [resolve(root, 'reference/.python'), process.env.PYTHONPATH].filter(Boolean).join(delimiter),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolvePromise(value);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error('版權頁辨識逾時，請改用較小、較清晰的照片。'));
    }, 180_000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 2_000_000) {
        child.kill();
        finish(new Error('OCR 辨識結果過大。'));
      }
    });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString('utf8')).slice(-4000); });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish(new Error(error.code === 'ENOENT' ? '找不到本機 Python，請設定 MUSEION_PYTHON。' : `無法啟動本機 OCR：${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      const marker = stdout.split(/\r?\n/).find((line) => line.startsWith('MUSEION_OCR_JSON='));
      if (marker) {
        try {
          finish(null, JSON.parse(marker.slice('MUSEION_OCR_JSON='.length)));
          return;
        } catch {
          finish(new Error('OCR 結果無法解析。'));
          return;
        }
      }
      const detail = stderr.trim() || stdout.trim();
      finish(new Error(detail.includes('No module named') ? '本機 OCR 套件尚未安裝，請確認 reference/.python 與 Python 環境。' : `版權頁辨識失敗${detail ? `：${detail.slice(-500)}` : ''}。`));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify({ image: file.data.toString('base64') }));
  });
}
