import { readFileSync, writeFileSync } from 'node:fs';
import { formatCitation, formatCitationHtml } from '../public/js/citation.js';
import { isbn13To10 } from '../shared/isbn.mjs';

const titleDump = readFileSync(new URL('../reference/current-titles.txt', import.meta.url), 'utf8');
const legacyBooks = new Map();
for (const line of titleDump.split(/\r?\n/)) {
  const match = line.match(/^(shelf-\d+)\s+.*?\[(\d+)\]\s?(.*)$/);
  if (!match) continue;
  const [, shelfId, , joined] = match;
  const titles = joined ? joined.split(' | ').map((title) => title.trim()).filter(Boolean) : [];
  legacyBooks.set(shelfId, titles.map((title) => {
    const book = { title, spineTitle: title, language: /[\u3400-\u9fff]/.test(title) ? 'zh' : 'en' };
    if (title === '知識論 上冊' || title === '知識論 下冊') {
      Object.assign(book, {
        authors: [{ name: '金岳霖' }],
        publisher: '商務印書館',
        publicationPlace: '北京',
        publicationYear: '2011',
        isbn13: '9787100084758',
        isbn10: '710008475X',
        series: '',
        edition: '',
        verificationStatus: 'verified',
        metadataSource: '商務印書館版本資料與書脊比對',
        metadataSourceUrl: 'https://www.frelax.com/cgilocal/getitem.cgi?db=book&ty=id&id=ZSL0422280',
        metadataCheckedAt: '2026-11-29T00:00:00.000Z',
        notes: '',
      });
    }
    return book;
  }));
}

const timestamp = '2026-11-29T00:00:00.000Z';
const colors = {
  red: '#a84436', rust: '#b65f37', brown: '#76503a', navy: '#2c465f',
  blue: '#4d7da7', steel: '#63879a', green: '#62885c', sage: '#91a27d',
  yellow: '#e0b63f', ochre: '#c08b36', cream: '#e0d1ad', stone: '#beb49a',
  wine: '#7c4244', charcoal: '#3f4746', white: '#eee5d2', teal: '#567f78',
  orange: '#d97832', pink: '#d7a58d', olive: '#a49b62', history: '#2f5052',
};
const colorSets = {
  mixed1: [colors.cream, colors.blue, colors.rust, colors.white, colors.charcoal, colors.ochre],
  mixed2: [colors.sage, colors.cream, colors.white, colors.charcoal, colors.yellow, colors.ochre],
  mixed3: [colors.blue, colors.cream, colors.red, colors.white, colors.brown, colors.green],
  mixed4: [colors.cream, colors.stone, colors.teal, colors.ochre, colors.white, colors.charcoal],
  reds: [colors.red, colors.wine, colors.brown, colors.charcoal],
  greens: [colors.green, colors.sage, colors.teal],
  yellows: [colors.yellow, colors.ochre],
  creams: [colors.cream, colors.white, colors.stone],
  blues: [colors.blue, colors.navy, colors.steel],
  oranges: [colors.orange, colors.rust, colors.ochre],
  darks: [colors.navy, colors.charcoal, colors.brown, colors.steel],
};
const tones = {
  c1r2: [colors.cream, colors.white, colors.yellow, colors.stone, colors.sage, colors.charcoal],
  c1r3: [colors.red, colors.cream, colors.white, colors.blue, colors.navy, colors.ochre],
  c1r4: [colors.blue, colors.cream, colors.rust, colors.white, colors.brown, colors.navy],
  c1r5: [colors.red, colors.cream, colors.blue, colors.green, colors.white, colors.ochre],
  c1r6: [colors.cream, colors.white, colors.pink, colors.teal, colors.yellow],
  c2r1: [colors.teal, colors.green, colors.cream, colors.red, colors.ochre, colors.brown],
  c2r2: [colors.white, colors.cream, colors.stone, colors.wine, colors.charcoal],
  c2r3: [colors.green, colors.teal, colors.charcoal, colors.red, colors.stone],
  c2r4: [colors.cream, colors.white, colors.navy, colors.yellow, colors.charcoal],
  c2r5: [colors.blue, colors.green, colors.cream, colors.white, colors.teal],
  c2r6: [colors.cream, colors.stone, colors.teal, colors.orange, colors.white],
  c3r1: [colors.blue, colors.cream, colors.white, colors.red, colors.ochre, colors.navy],
  c3r2: [colors.orange, colors.rust, colors.yellow],
  c3r3: [colors.orange, colors.rust, colors.ochre],
  c3r4: [colors.yellow, colors.ochre, colors.cream],
  c3r5: [colors.green, colors.yellow, colors.sage, colors.cream],
  c3r6: [colors.green, colors.teal, colors.sage],
  c4r1: [colors.navy, colors.blue, colors.brown, colors.charcoal, colors.cream],
  c4r2: [colors.green, colors.yellow, colors.stone, colors.cream, colors.ochre],
  c4r3: [colors.cream, colors.white, colors.stone],
  c4r4: [colors.blue, colors.red, colors.cream, colors.yellow, colors.white, colors.green, colors.orange],
  c4r5: [colors.cream, colors.stone, colors.red, colors.brown, colors.white],
  c4r6: [colors.cream, colors.teal, colors.stone, colors.yellow],
  c5r2: [colors.cream, colors.white, colors.stone, colors.pink, colors.teal],
  c5r3: [colors.cream, colors.white, colors.stone, colors.ochre],
  c5r4: [colors.cream, colors.white, colors.stone, colors.olive],
  c5r6: [colors.cream, colors.white, colors.stone, colors.yellow],
};

function luminance(hex) {
  const value = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function textColor(hex) {
  return luminance(hex) > 0.48 ? '#2b2319' : '#fff7e7';
}

function languageOf(title) {
  if (/[\u3400-\u9fff]/.test(title)) return 'zh';
  if (/[\u3040-\u30ff]/.test(title)) return 'ja';
  return 'en';
}

function cloneSource(oldId, limit) {
  const books = legacyBooks.get(oldId) || [];
  return (limit ? books.slice(0, limit) : books).map((book) => ({ ...book }));
}

function pickColors(spec, count) {
  const list = Array.isArray(spec) ? spec : colorSets[spec] || [spec || colors.cream];
  return Array.from({ length: count }, (_, index) => list[index % list.length]);
}

function unidentified(count, colorSpec, notes) {
  return Array.from({ length: count }, (_, index) => ({
    title: `未辨識藏書 ${index + 1}`,
    spineTitle: '未辨識',
    language: 'zh',
    primaryColor: pickColors(colorSpec, count)[index],
    verificationStatus: 'needs-review',
    metadataSource: '書架照片分格核對',
    notes: notes || '照片可確認此冊在架，但書脊文字不足以可靠辨識。',
  }));
}

function fromLegacy(oldId, count, colorSpec, overrides = {}) {
  const source = cloneSource(oldId, count);
  return source.map((book, index) => ({
    ...book,
    primaryColor: pickColors(colorSpec, source.length)[index],
    ...overrides,
  }));
}

function exact(list, colorSpec, overrides = {}) {
  return list.map((title, index) => ({
    title,
    spineTitle: title,
    language: languageOf(title),
    primaryColor: pickColors(colorSpec, list.length)[index],
    verificationStatus: 'needs-review',
    metadataSource: '書架照片書脊轉錄',
    ...overrides,
  }));
}

function bibliographic(list, colorSpec) {
  return list.map((entry, index) => ({
    language: 'zh',
    publisher: '商務印書館',
    publicationPlace: '北京',
    verificationStatus: 'needs-review',
    metadataSource: '簡體中文書目檢索與書脊比對',
    notes: '版本依書脊與商務印書館書目比對，尚待版權頁確認。',
    primaryColor: pickColors(colorSpec, list.length)[index],
    ...entry,
    spineTitle: entry.spineTitle || entry.title,
  }));
}

const historyClassics = bibliographic([
  { title: '法國革命史 第一卷', authors: [{ name: '米涅' }], translators: [{ name: '北京編譯社' }], publicationYear: '1977', isbn13: '9787100011617', series: '漢譯世界學術名著叢書·歷史' },
  { title: '法國革命史 第二卷', authors: [{ name: '米涅' }], translators: [{ name: '北京編譯社' }], publicationYear: '1977', isbn13: '9787100011617', series: '漢譯世界學術名著叢書·歷史' },
  { title: '法國革命史 第三卷', authors: [{ name: '米涅' }], translators: [{ name: '北京編譯社' }], publicationYear: '1977', isbn13: '9787100011617', series: '漢譯世界學術名著叢書·歷史' },
  { title: '舊制度與大革命', authors: [{ name: '托克維爾' }], translators: [{ name: '馮棠' }], publicationYear: '1992', isbn13: '9787100014441', series: '漢譯世界學術名著叢書·歷史' },
  { title: '路易十四時代', authors: [{ name: '伏爾泰' }], translators: [{ name: '吳模信、沈懷潔、梁守鏘' }], publicationYear: '1982', isbn13: '9787100011860', series: '漢譯世界學術名著叢書·歷史' },
  { title: '封建社會 上卷', authors: [{ name: '馬克·布洛赫' }], translators: [{ name: '張緒山、李增洪、侯樹棟' }], publicationYear: '2004', series: '漢譯世界學術名著叢書·歷史' },
  { title: '封建社會 下卷', authors: [{ name: '馬克·布洛赫' }], translators: [{ name: '張緒山、李增洪、侯樹棟' }], publicationYear: '2004', series: '漢譯世界學術名著叢書·歷史' },
  { title: '意大利文藝復興時期的文化', authors: [{ name: '雅各布·布克哈特' }], translators: [{ name: '何新' }], publicationYear: '1979', series: '漢譯世界學術名著叢書·歷史' },
  { title: '塔西佗《編年史》 上冊', authors: [{ name: '塔西佗' }], translators: [{ name: '王以鑄、崔妙因' }], publicationYear: '1981', isbn13: '9787100011594', series: '漢譯世界學術名著叢書·歷史' },
  { title: '塔西佗《編年史》 下冊', authors: [{ name: '塔西佗' }], translators: [{ name: '王以鑄、崔妙因' }], publicationYear: '1981', isbn13: '9787100011594', series: '漢譯世界學術名著叢書·歷史' },
  { title: '法蘭克人史', authors: [{ name: '格雷戈里' }], translators: [{ name: '壽紀瑜、戚國淦' }], publicationYear: '1981', series: '漢譯世界學術名著叢書·歷史' },
  { title: '古代社會 上冊', authors: [{ name: '路易斯·亨利·摩爾根' }], translators: [{ name: '楊東蒓、馬雍、馬巨' }], publicationYear: '1977', series: '漢譯世界學術名著叢書·歷史' },
  { title: '古代社會 下冊', authors: [{ name: '路易斯·亨利·摩爾根' }], translators: [{ name: '楊東蒓、馬雍、馬巨' }], publicationYear: '1977', series: '漢譯世界學術名著叢書·歷史' },
  { title: '偉大的德國農民戰爭', authors: [{ name: '恩格斯' }], translators: [{ name: '熊偉' }], series: '漢譯世界學術名著叢書·歷史' },
  { title: '拿破崙時代 上卷', authors: [{ name: '喬治·勒費弗爾' }], series: '漢譯世界學術名著叢書·歷史' },
  { title: '拿破崙時代 下卷', authors: [{ name: '喬治·勒費弗爾' }], series: '漢譯世界學術名著叢書·歷史' },
], 'yellows');

const histories = [
  ['史記', 10], ['漢書', 12], ['後漢書', 12], ['三國志', 5], ['晉書', 10], ['宋書', 8],
  ['南齊書', 3], ['梁書', 3], ['陳書', 2], ['魏書', 8], ['北齊書', 2], ['周書', 3],
  ['隋書', 6], ['南史', 6], ['北史', 10], ['舊唐書', 16], ['新唐書', 20],
  ['舊五代史', 6], ['新五代史', 3], ['宋史', 40], ['遼史', 5], ['金史', 8],
  ['元史', 15], ['明史', 28],
];
const historyBooks = [];
for (const [title, volumeCount] of histories) {
  for (let volume = 1; volume <= volumeCount; volume += 1) {
    historyBooks.push({
      title: `${title} 第${volume}冊`,
      spineTitle: `${title} ${volume}`,
      series: '點校本二十四史（第三次印刷）',
      edition: '第三次印刷',
      publisher: '中華書局',
      publicationPlace: '北京',
      language: 'zh',
      primaryColor: colors.history,
      verificationStatus: 'verified',
      metadataSource: '用戶確認：中華書局點校本二十四史，第三次印刷',
      notes: '同一套點校本二十四史，依書架所見冊數重建。',
    });
  }
}
function historySlice(start, count) {
  return historyBooks.slice(start, start + count);
}

const columns = [
  [
    { name: '馬列選集', description: '上層紅棕色列寧與馬克思恩格斯選集。', entries: fromLegacy('shelf-01', 8, 'reds') },
    { name: '知識論與中國研究', description: '知識論、中國民治論與近代中國研究。', entries: [...fromLegacy('shelf-03', 12, tones.c1r2), ...unidentified(5, tones.c1r2)] },
    { name: '馬克思主義流派', description: '馬克思主義主要流派、歷史審判與非常年代。', entries: [...fromLegacy('shelf-04', 11, tones.c1r3), ...unidentified(4, tones.c1r3)] },
    { name: '社會學與政治學', description: '社會學方法、政治理論與公民研究。', entries: [...fromLegacy('shelf-06', 17, tones.c1r4), ...unidentified(3, tones.c1r4)] },
    { name: '科學與數學', description: '數理化、計算機與經濟學教材。', entries: fromLegacy('shelf-07', 16, tones.c1r5) },
    { name: '近代中文書', description: '下層中文平裝書，書脊局部可見。', entries: unidentified(15, tones.c1r6) },
  ],
  [
    { name: '世界史與經部', description: '世界通史、十三經注疏與綠色史學套書。', entries: [...fromLegacy('shelf-08', 13, tones.c2r1), ...unidentified(9, tones.c2r1)] },
    { name: '古希臘與古典學', description: '阿里斯托芬、吉本、柏拉圖注疏與古典學譯叢。', entries: fromLegacy('shelf-09', 21, tones.c2r2) },
    { name: '拜占庭與社會史', description: '拜占庭、古典晚期與社會理論。', entries: [...fromLegacy('shelf-10', 9, tones.c2r3), ...unidentified(4, tones.c2r3)] },
    { name: '語言與人文', description: '語言學、古文獻與人文研究。', entries: [...fromLegacy('shelf-15', 15, tones.c2r4), ...unidentified(5, tones.c2r4)] },
    { name: '現代社會理論', description: '傅柯、布爾迪厄、薩義德與現代性批評。', entries: [...fromLegacy('shelf-13', 19, tones.c2r5), ...unidentified(11, tones.c2r5)] },
    { name: '史學與文明', description: '史學理論、文明起源與愛因斯坦文集。', entries: [...fromLegacy('shelf-14', 14, tones.c2r6), ...unidentified(11, tones.c2r6)] },
  ],
  [
    { name: '劍橋古代史與古典學', description: '劍橋古代史、藍色古典學套書與彩色論集。', entries: [...fromLegacy('shelf-16', 4, tones.c3r1), ...unidentified(14, tones.c3r1), ...unidentified(18, tones.c3r1)] },
    { name: '古典哲學與政治思想', description: '柏拉圖注疏、古典政治思想與修昔底德研究。', entries: [...fromLegacy('shelf-17', 21, tones.c3r2), ...unidentified(9, tones.c3r2)] },
    { name: '史學理論', description: '聯邦黨人、黑格爾與拜占庭史。', entries: [...fromLegacy('shelf-18', 14, tones.c3r3), ...unidentified(16, tones.c3r3)] },
    { name: '漢譯歷史名著', description: '商務印書館黃色書脊的漢譯歷史名著。', entries: [...historyClassics, ...unidentified(18, 'yellows')] },
    { name: '考古與早期中國', description: '法國大革命、史學理論與早期中國研究。', entries: [...fromLegacy('shelf-20', 9, tones.c3r5), ...unidentified(13, tones.c3r5)] },
    { name: '綠色歷史叢書', description: '綠色書脊的歷史與考古叢書。', entries: [...fromLegacy('shelf-21', 6, tones.c3r6), ...unidentified(19, tones.c3r6)] },
  ],
  [
    { name: '通典與諸子集成', description: '通典、杜佑學案與諸子集成。', entries: [...fromLegacy('shelf-30', 12, tones.c4r1), ...unidentified(10, tones.c4r1)] },
    { name: '訓詁與小學', description: '爾雅、廣雅、釋名與說文解字。', entries: [...fromLegacy('shelf-31', 11, tones.c4r2), ...unidentified(9, tones.c4r2)] },
    { name: '四庫與諸子校注', description: '四庫全書、管子、荀子、莊子等校注。', entries: [...fromLegacy('shelf-32', 11, tones.c4r3), ...unidentified(19, tones.c4r3)] },
    { name: '日本史與東西交流', description: '日本古代史料、東西交流與越南文獻。', entries: [...fromLegacy('shelf-33', 13, tones.c4r4), ...unidentified(11, tones.c4r4)] },
    { name: '考古與金文', description: '張光直作品、商周考古與早期中國。', entries: fromLegacy('shelf-34', 16, tones.c4r5) },
    { name: '古文字與文獻', description: '金文、簡帛與西周青銅器研究。', entries: fromLegacy('shelf-35', 10, tones.c4r6) },
  ],
  [
    { name: '資治通鑑', description: '整排黃色資治通鑑及尚未逐冊辨識的黃脊史籍。', entries: [
      ...exact(Array.from({ length: 20 }, (_, index) => `資治通鑑 第${index + 1}冊`), colors.yellow),
      ...unidentified(15, 'yellows'),
    ] },
    { name: '漢書補注與唐宋史料', description: '漢書補注、唐宋史料與清代著作。', entries: [...fromLegacy('shelf-45', 13, tones.c5r2), ...unidentified(9, tones.c5r2)] },
    { name: '中國史與陳寅恪', description: '陳寅恪集、秦漢制度與晚明史。', entries: [...fromLegacy('shelf-46', 8, tones.c5r3), ...unidentified(12, tones.c5r3)] },
    { name: '理工與讀書筆記', description: '理學綱要、唐代政治史與讀書筆記。', entries: [...fromLegacy('shelf-48', 4, tones.c5r4), ...unidentified(12, tones.c5r4)] },
    { name: '小熊與朋友們', description: '書架上的小熊、兔子與絨毛玩偶。', entries: [
      ...exact(['中國通史', '隋唐五代史略稿'], colors.cream),
      ...exact(['塔西佗 上冊', '塔西佗 下冊', 'History in Ovid', '伯羅奔尼撒戰爭史 上冊'], tones.c5r2),
    ], animals: true },
    { name: '文具與手記', description: '下層手記與書房物件旁的少量書籍。', entries: unidentified(4, tones.c5r6) },
  ],
  Array.from({ length: 6 }, (_, rowIndex) => {
    const start = rowIndex * 40 + (rowIndex > 0 ? 1 : 0);
    const count = rowIndex === 0 ? 41 : 40;
    return {
      name: '點校本二十四史',
      description: `中華書局點校本二十四史，第三次印刷；本格第 ${start + 1}–${start + count} 冊。`,
      entries: historySlice(start, count),
    };
  }),
];

const shelves = [];
const books = [];
const ornaments = [];
const site = { title: "Wenxuan Xu's Museion", domain: 'museion.wenxuanxu.uk', description: 'A quiet digital study for distant reading.' };

for (let columnIndex = 0; columnIndex < columns.length; columnIndex += 1) {
  for (let rowIndex = 0; rowIndex < columns[columnIndex].length; rowIndex += 1) {
    const cell = columns[columnIndex][rowIndex];
    const id = `shelf-${String(shelves.length + 1).padStart(2, '0')}`;
    shelves.push({
      id,
      name: `R${rowIndex + 1}C${columnIndex + 1} · ${cell.name}`,
      description: cell.description,
      row: rowIndex + 1,
      column: columnIndex + 1,
      rowSpan: 1,
      columnSpan: 1,
      referencePhoto: '/photos/shelf-overview.jpg',
      isPlaceholder: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const entries = cell.entries;
    entries.forEach((entry, position) => {
      const primaryColor = entry.primaryColor || colors.cream;
      const thicknessBase = entry.thickness || Math.max(18, Math.min(48, Math.round(620 / Math.max(entries.length, 1))));
      const book = {
        id: `${id}-book-${String(position + 1).padStart(3, '0')}`,
        shelfId: id,
        position,
        title: entry.title,
        spineTitle: entry.spineTitle || entry.title,
        originalTitle: entry.originalTitle || '',
        subtitle: entry.subtitle || '',
        isbn13: entry.isbn13 || '',
        isbn10: entry.isbn10 || (entry.isbn13 ? isbn13To10(entry.isbn13) : ''),
        authors: entry.authors || [],
        translators: entry.translators || [],
        publisher: entry.publisher || '',
        publicationPlace: entry.publicationPlace || '',
        publicationYear: entry.publicationYear || '',
        publicationDate: entry.publicationDate || '',
        edition: entry.edition || '',
        language: entry.language || languageOf(entry.title),
        pages: entry.pages || null,
        physicalDescription: entry.physicalDescription || '',
        series: entry.series || '',
        primaryColor,
        textColor: textColor(primaryColor),
        height: 220,
        thickness: thicknessBase + (position % 4) * 2,
        coverUrl: entry.coverUrl || '',
        archiveUrl: entry.archiveUrl || '',
        archiveStatus: entry.archiveStatus || 'planned',
        verificationStatus: entry.verificationStatus || 'needs-review',
        metadataSource: entry.metadataSource || '書架照片書脊轉錄',
        metadataSourceUrl: entry.metadataSourceUrl || '',
        metadataCheckedAt: entry.metadataCheckedAt || '',
        isDemo: false,
        notes: entry.notes || '依書架照片重新分格；版權頁與 ISBN 仍待逐冊核驗。',
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      book.citation = formatCitation(book);
      book.citationHtml = formatCitationHtml(book);
      books.push(book);
    });
    if (cell.animals) {
      const animalDefs = [
        ['animal-winnie', '小熊維尼', 'bear', '/assets/ornaments/teddy.png', 'wave', '小熊維尼揮揮手：慢慢看，不著急。'],
        ['animal-cream', '奶油小熊', 'bear', '/assets/ornaments/cream-bear.png', 'nod', '奶油小熊穿著海軍藍上衣，向你點點頭。'],
        ['animal-white', '白熊', 'bear', '/assets/ornaments/white-bear.png', 'wave', '白熊穿著紅色 TU 上衣，歡迎你回來。'],
        ['animal-brown', '紫結棕熊', 'bear', '/assets/ornaments/brown-bear.png', 'bounce', '棕熊繫著紫領結，開心地晃了晃。'],
        ['animal-rabbit', '小白兔', 'rabbit', '/assets/ornaments/rabbit.png', 'nod', '小兔子豎起耳朵，聽見你來了。'],
      ];
      animalDefs.forEach(([aid, name, kind, imageUrl, animation, message], position) => {
        ornaments.push({
          id: aid, shelfId: id, name, kind, imageUrl, placement: 'shelf',
          animation, message, position, createdAt: timestamp, updatedAt: timestamp,
        });
      });
    }
  }
}

[
  ['ornament-angels', '白色小天使', 'other', '/assets/ornaments/angels.png', 'sway', '白色小像輕輕轉了個身。'],
  ['ornament-vase', '白花瓷瓶', 'plant', '/assets/ornaments/vase.png', 'sway', '花枝隨窗邊的風慢慢搖晃。'],
].forEach(([id, name, kind, imageUrl, animation, message], position) => {
  ornaments.push({
    id, shelfId: null, name, kind, imageUrl, placement: 'top',
    animation, message, position, createdAt: timestamp, updatedAt: timestamp,
  });
});

const stats = {
  shelves: shelves.length,
  books: books.length,
  verifiedBooks: books.filter((book) => book.verificationStatus === 'verified').length,
  animals: ornaments.filter((ornament) => ['bear', 'rabbit', 'cat', 'deer', 'animal'].includes(ornament.kind)).length,
};
const catalog = { shelves, books, ornaments, site, stats };
writeFileSync(new URL('./library-catalog.json', import.meta.url), `${JSON.stringify(catalog, null, 2)}\n`);
console.log(JSON.stringify({ shelves: shelves.length, books: books.length, verifiedBooks: stats.verifiedBooks, animals: stats.animals, histories: historyBooks.length }));
