import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { formatCitation, formatCitationHtml } from '../public/js/citation.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const timestamp = '2026-11-29T00:00:00.000Z';
const shelves = [];
const books = [];
const ornaments = [];

const colors = {
  red: '#8e4b43', brown: '#765844', black: '#343b3c', navy: '#3f5266', blue: '#587f96',
  green: '#6f8b67', sage: '#91a184', yellow: '#d2ad55', ochre: '#bf8a45', cream: '#d9cfad',
  purple: '#79677e', grey: '#8a8981', teal: '#5f8582', orange: '#c87942',
};

function creator(name) {
  return { name };
}

function languageOf(title) {
  if (/[\u3400-\u9fff]/.test(title)) return 'zh';
  if (/[\u3040-\u30ff]/.test(title)) return 'ja';
  return 'en';
}

function placeFor(publisher) {
  if (/商務|中华|人民|华夏|北京大学|中国社会科学|上海古籍/.test(publisher)) {
    return /上海/.test(publisher) ? '上海' : '北京';
  }
  if (/译林|江苏人民|南京大学/.test(publisher)) return '南京';
  return '';
}

function normalizeSpec(spec) {
  const title = spec.title;
  const publisher = spec.publisher || '';
  const language = spec.language || languageOf(title);
  return {
    title,
    spineTitle: spec.spineTitle || title,
    originalTitle: spec.originalTitle || '',
    subtitle: spec.subtitle || '',
    isbn13: spec.isbn13 || '',
    isbn10: spec.isbn10 || '',
    authors: spec.authors || [],
    translators: spec.translators || [],
    publisher,
    publicationPlace: spec.publicationPlace || placeFor(publisher),
    publicationYear: spec.publicationYear || '',
    publicationDate: spec.publicationDate || '',
    edition: spec.edition || '',
    language,
    pages: spec.pages || null,
    physicalDescription: spec.physicalDescription || '',
    series: spec.series || '',
    primaryColor: spec.primaryColor || colors.cream,
    textColor: spec.textColor || '#fffaf0',
    height: spec.height || 220,
    thickness: spec.thickness || 38,
    coverUrl: spec.coverUrl || '',
    archiveUrl: spec.archiveUrl || '',
    archiveStatus: spec.archiveStatus || 'planned',
    verificationStatus: spec.verificationStatus || 'needs-review',
    metadataSource: spec.metadataSource || '書架照片書脊轉錄',
    metadataSourceUrl: spec.metadataSourceUrl || '',
    metadataCheckedAt: spec.metadataCheckedAt || '',
    isDemo: false,
    notes: spec.notes || '書名與位置據照片轉錄；ISBN、版次及版權頁資訊待核驗。',
  };
}

function series(title, count, options = {}) {
  return Array.from({ length: count }, (_, index) => ({
    title: `${title} 第${index + 1}${options.unit || '卷'}`,
    spineTitle: `${title} ${index + 1}`,
    series: title,
    edition: `第${index + 1}${options.unit || '卷'}`,
    ...options,
  }));
}

function unidentified(count, color = colors.black) {
  return Array.from({ length: count }, (_, index) => ({
    title: `未辨識深色精裝書 ${index + 1}`,
    spineTitle: '藏書',
    primaryColor: color,
    height: 228 + (index % 4) * 7,
    thickness: 30 + (index % 5) * 4,
    verificationStatus: 'needs-review',
    notes: '照片中可確認此格有書，但書脊文字不足以可靠辨識；未推測書名或版本。',
  }));
}

function addShelf(row, column, name, description, entries) {
  const id = `shelf-${String(shelves.length + 1).padStart(2, '0')}`;
  shelves.push({
    id, name, description, row, column, rowSpan: 1, columnSpan: 1,
    referencePhoto: '/photos/shelf-overview.jpg', isPlaceholder: false,
    createdAt: timestamp, updatedAt: timestamp,
  });
  const flat = entries.flat(Infinity);
  flat.forEach((entry, position) => {
    const spec = normalizeSpec(typeof entry === 'string' ? { title: entry } : entry);
    const book = {
      id: `${id}-book-${String(position + 1).padStart(3, '0')}`,
      shelfId: id,
      position,
      ...spec,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    book.citation = formatCitation(book);
    book.citationHtml = formatCitationHtml(book);
    books.push(book);
  });
}

addShelf(1, 1, 'R1C1 · 馬列選集', '頂層橫放的列寧選集與馬克思恩格斯選集。', [
  ...series('列寧選集', 4, { primaryColor: colors.brown, publisher: '人民出版社' }),
  ...series('馬克思恩格斯選集', 4, { primaryColor: colors.red, publisher: '人民出版社' }),
]);

addShelf(2, 1, 'R2C1 · 資本論', '人民出版社《資本論》三冊。', [
  ...series('資本論', 3, { primaryColor: colors.navy, publisher: '人民出版社', authors: [creator('馬克思')] }),
]);

addShelf(3, 1, 'R3C1 · 知識論與中國思想', '知識論、中國民治論及近百年中國社會史。', [
  { title: '知識論 上冊', spineTitle: '知識論 上冊', authors: [creator('金岳霖')], publisher: '商務印書館', publicationPlace: '北京', publicationYear: '2011', isbn13: '9787100084758', isbn10: '710008475X', physicalDescription: '上下冊', verificationStatus: 'verified', metadataSource: '商務印書館版本資料與書脊比對', metadataSourceUrl: 'https://www.frelax.com/cgilocal/getitem.cgi?db=book&ty=id&id=ZSL0422280', metadataCheckedAt: timestamp, primaryColor: colors.cream },
  { title: '知識論 下冊', spineTitle: '知識論 下冊', authors: [creator('金岳霖')], publisher: '商務印書館', publicationPlace: '北京', publicationYear: '2011', isbn13: '9787100084758', isbn10: '710008475X', physicalDescription: '上下冊', verificationStatus: 'verified', metadataSource: '商務印書館版本資料與書脊比對', metadataSourceUrl: 'https://www.frelax.com/cgilocal/getitem.cgi?db=book&ty=id&id=ZSL0422280', metadataCheckedAt: timestamp, primaryColor: colors.cream },
  { title: '康德的知识学', authors: [creator('齊良驥')], primaryColor: colors.cream },
  { title: '中國民治論', authors: [creator('鮑明鈴')], primaryColor: colors.cream },
  { title: '中國近百年政治史', authors: [creator('李劍農')], primaryColor: colors.cream },
  { title: '革命與歷史知識', authors: [creator('阿里夫·德里克')], publisher: '江蘇人民出版社', primaryColor: colors.cream },
  { title: '中國和歐洲經濟變遷的政治', authors: [creator('王國斌')], publisher: '江蘇人民出版社', primaryColor: colors.cream },
  { title: '大分流之外', authors: [creator('王國斌'), creator('羅森塔爾')], publisher: '江蘇人民出版社', primaryColor: colors.ochre },
  { title: '銀翅', authors: [creator('林耀華')], publisher: '三聯書店', primaryColor: colors.brown },
  { title: '新陳代謝：近代中國社會的嬗變', authors: [creator('陳旭麓')], primaryColor: colors.cream },
  { title: '黨員、黨權與黨爭：1924—1949年中國國民黨的組織形態', authors: [creator('王奇生')], primaryColor: colors.cream },
  { title: '中國的地方社會與文化變遷', primaryColor: colors.cream },
]);

addShelf(4, 1, 'R4C1 · 馬克思主義流派', '馬克思主義主要流派、來源與歷史審判。', [
  ...series('馬克思主義的主要流派', 3, { primaryColor: colors.brown, publisher: '人民出版社' }),
  { title: '馬克思主義的主要來源', primaryColor: colors.red },
  { title: '政治經濟學批判', authors: [creator('馬克思')], primaryColor: colors.cream },
  { title: '寧靜主義', primaryColor: colors.purple },
  { title: '孤獨相伴', authors: [creator('戈爾巴喬夫')], primaryColor: colors.brown },
  ...series('讓歷史來審判', 2, { primaryColor: colors.navy, edition: '上冊／下冊' }),
  ...series('非常年代', 2, { primaryColor: colors.blue, edition: '1964—1978 上卷／下卷' }),
]);

addShelf(5, 1, 'R5C1 · 毛澤東與南斯拉夫哲學', '毛澤東選集、恩格斯著作及東歐馬克思主義。', [
  ...series('毛澤東選集', 5, { primaryColor: colors.red, publisher: '人民出版社' }),
  { title: '政治經濟學教科書', primaryColor: colors.cream },
  { title: '自然辯證法', authors: [creator('恩格斯')], primaryColor: colors.red },
  { title: '反杜林論', authors: [creator('恩格斯')], primaryColor: colors.red },
  { title: '列寧回憶錄', primaryColor: colors.brown },
  { title: '東歐新馬克思主義', primaryColor: colors.brown },
  { title: '實踐：南斯拉夫哲學和社會科學方法論文集', primaryColor: colors.cream },
  { title: '宏大敘事批判與多元美學建構', authors: [creator('傅其林')], primaryColor: colors.grey },
]);

addShelf(6, 1, 'R6C1 · 社會學方法', '社會學理論、研究方法與政治學。', [
  { title: '現代社會學', primaryColor: colors.cream },
  { title: '本原與延異', primaryColor: colors.brown },
  { title: '公民的加冕禮', primaryColor: colors.cream },
  { title: '多元文化公民權', primaryColor: colors.grey },
  { title: '政治學研究方法：實踐指南', primaryColor: colors.ochre },
  { title: '理解資本主義（第三版）', primaryColor: colors.cream },
  { title: '韋伯的比較歷史社會學今探', primaryColor: colors.cream },
  { title: '社會研究方法教程（重排本）', primaryColor: colors.green },
  { title: '被魔與返魅：麥克道爾的最低限度經驗主義', primaryColor: colors.cream },
  { title: '論政治平等', authors: [creator('羅伯特·A. 達爾')], primaryColor: colors.cream },
  { title: '反對自由主義', primaryColor: colors.brown },
  { title: '新社會主義', primaryColor: colors.blue },
  { title: '西方左派圖繪', primaryColor: colors.cream },
  { title: '俄羅斯未竟的革命', primaryColor: colors.cream },
  { title: '進步及其問題', primaryColor: colors.cream },
  { title: '自然的觀念', primaryColor: colors.cream },
  { title: '人道主義與反人道主義', primaryColor: colors.cream },
]);

addShelf(7, 1, 'R7C1 · 科學與數學', '數學、化學、物理與計算機教材。', [
  { title: '形式邏輯', primaryColor: colors.brown },
  { title: '全科醫學概論', primaryColor: colors.blue },
  { title: '物理化學', primaryColor: colors.blue },
  { title: '物理化學學習指導', primaryColor: colors.blue },
  { title: '實用化工產品配方與製造', primaryColor: colors.cream },
  { title: '計算機組成原理', primaryColor: colors.grey },
  { title: '有機化學', primaryColor: colors.cream },
  { title: '無機化學 上冊', edition: '第二版', primaryColor: colors.green },
  { title: '無機化學 下冊', edition: '第二版', primaryColor: colors.green },
  { title: '分析化學 上冊', primaryColor: colors.blue },
  { title: '幾何原本', authors: [creator('歐幾里得')], publisher: '商務印書館', primaryColor: colors.cream },
  { title: 'Algebra I: Chapters 1–3', authors: [creator('N. Bourbaki')], primaryColor: colors.cream },
  { title: '計算機網絡（第7版）', authors: [creator('謝希仁')], primaryColor: colors.blue },
  { title: '經濟博弈論（第四版）', primaryColor: colors.cream },
  { title: '經濟博弈論習題指南', primaryColor: colors.cream },
  { title: '西方經濟學', primaryColor: colors.brown },
]);

addShelf(1, 2, 'R1C2 · 世界通史與十三經', '世界通史、十三經注疏與附校勘記。', [
  { title: '世界通史 第一卷', publisher: '人民出版社', primaryColor: colors.green },
  { title: '世界通史 第二卷', publisher: '人民出版社', primaryColor: colors.green },
  { title: '世界通史 第三卷', publisher: '人民出版社', primaryColor: colors.green },
  { title: '世界通史 第七卷上冊', publisher: '人民出版社', primaryColor: colors.green },
  { title: '世界通史 第七卷下冊', publisher: '人民出版社', primaryColor: colors.green },
  { title: '世界通史 第八卷上冊', publisher: '人民出版社', primaryColor: colors.green },
  { title: '世界通史 第八卷下冊', publisher: '人民出版社', primaryColor: colors.green },
  { title: '世界通史 第九卷上冊', publisher: '人民出版社', primaryColor: colors.green },
  { title: '世界通史 第九卷下冊', publisher: '人民出版社', primaryColor: colors.green },
  { title: '十三經注疏 上冊', publisher: '中華書局', primaryColor: colors.cream },
  { title: '十三經注疏 下冊', publisher: '中華書局', primaryColor: colors.cream },
  { title: '十三經注疏附校勘記 上冊', publisher: '中華書局', primaryColor: colors.ochre },
  { title: '十三經注疏附校勘記 下冊', publisher: '中華書局', primaryColor: colors.ochre },
]);

addShelf(2, 2, 'R2C2 · 古希臘與古典學', '阿里斯托芬、吉本、古典學譯叢與柏拉圖注疏。', [
  { title: 'The Complete Plays of Aristophanes', authors: [creator('Aristophanes')], translators: [creator('Dudley Fitts')], primaryColor: colors.black },
  { title: '工具論', authors: [creator('亞里士多德')], translators: [creator('劉葉濤')], primaryColor: colors.green },
  { title: 'The History of the Decline and Fall of the Roman Empire', authors: [creator('Edward Gibbon')], primaryColor: colors.black },
  { title: '地方檔案與文獻研究', primaryColor: colors.cream },
  { title: '中國研究叢書', primaryColor: colors.cream },
  { title: '大學素質教育讀本', primaryColor: colors.grey },
  { title: '西方古典學研究入門', authors: [creator('張巍')], primaryColor: colors.cream },
  { title: '古典詩文繹讀 西學卷·古代編 上', publisher: '華夏出版社', primaryColor: colors.cream },
  { title: '古典詩文繹讀 西學卷·古代編 下', publisher: '華夏出版社', primaryColor: colors.cream },
  { title: '希臘四論', primaryColor: colors.cream },
  { title: '抄工與學者', primaryColor: colors.cream },
  { title: '柏拉圖注疏集：泰阿泰德', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '柏拉圖注疏集：論占卜', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '柏拉圖注疏集：情敵', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '柏拉圖注疏集：厄庇諾米斯', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '柏拉圖注疏集：呂西斯', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '柏拉圖注疏集：菲麗布', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '柏拉圖的真偽', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '猶太戰爭', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '久阿卡奈人譯釋', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '走向古典詩學之路', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '蘇格拉底與政治共同體', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '撒路斯特與政治史學', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '修昔底德筆下的演說', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '《埃涅阿斯紀》章義', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '雅典諧劇與邏各斯', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '塔西佗的政治史學', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '文學與道德雜篇', publisher: '華夏出版社', primaryColor: colors.purple },
  { title: '雅典民主的諧劇', publisher: '華夏出版社', primaryColor: colors.purple },
  ...series('經典與解釋', 16, { primaryColor: colors.purple, publisher: '華夏出版社' }),
]);

addShelf(3, 2, 'R3C2 · 拜占庭與社會史', '拜占庭史、史學觀念與西歐社會形成。', [
  { title: '拜占庭帝國史', authors: [creator('A. A. 瓦西列夫')], translators: [creator('徐家玲')], primaryColor: colors.brown },
  { title: '歷史學的觀念', primaryColor: colors.grey },
  { title: '社會學方法的規則', primaryColor: colors.cream },
  { title: '20世紀社會理論', primaryColor: colors.brown },
  { title: '古典時代晚期史', primaryColor: colors.cream },
  { title: '英國工人階級的形成 上冊', authors: [creator('E. P. 湯普森')], primaryColor: colors.cream },
  { title: '英國工人階級的形成 下冊', authors: [creator('E. P. 湯普森')], primaryColor: colors.cream },
  { title: '知識分子的鴉片', authors: [creator('雷蒙·阿隆')], primaryColor: colors.grey },
  { title: '知識人的社會角色', authors: [creator('弗洛里安·茲納涅茨基')], primaryColor: colors.cream },
]);

addShelf(4, 2, 'R4C2 · 深色精裝藏書', '照片光線較暗，書脊暫無法可靠辨識。', unidentified(12));

addShelf(1, 4, 'R1C4 · 深色精裝藏書', '頂層光線較暗，書脊文字暫無法可靠辨識。', unidentified(12));

addShelf(5, 2, 'R5C2 · 現代社會理論', '布爾迪厄、福柯、薩義德與現代性批評。', [
  { title: '學術人', authors: [creator('皮埃爾·布爾迪厄')], primaryColor: colors.cream },
  { title: '現代民治政體', primaryColor: colors.blue },
  { title: '市民社會的帝國', primaryColor: colors.cream },
  { title: '政治分肥：自民黨長期政權的政治經濟', primaryColor: colors.cream },
  { title: '自然觀念', primaryColor: colors.cream },
  { title: '現實主義國際關係理論批判', primaryColor: colors.cream },
  { title: '東方學', authors: [creator('愛德華·W. 薩義德')], translators: [creator('王宇根')], primaryColor: colors.brown },
  { title: '知識考古學', authors: [creator('米歇爾·福柯')], primaryColor: colors.grey },
  { title: '規訓與懲罰', authors: [creator('米歇爾·福柯')], translators: [creator('劉北成'), creator('楊遠嬰')], primaryColor: colors.grey },
  { title: '浪漫主義的根源（第二版）', authors: [creator('以賽亞·伯林')], primaryColor: colors.cream },
  { title: '知識分子論', authors: [creator('愛德華·W. 薩義德')], translators: [creator('單德興')], primaryColor: colors.brown },
  { title: '古典時代瘋狂史', authors: [creator('米歇爾·福柯')], primaryColor: colors.cream },
  { title: '世界的苦難', authors: [creator('皮埃爾·布爾迪厄')], primaryColor: colors.grey },
  { title: '布爾迪厄的社會調查', authors: [creator('皮埃爾·布爾迪厄')], primaryColor: colors.grey },
  { title: '元史學', authors: [creator('海登·懷特')], primaryColor: colors.cream },
  { title: '實踐感', authors: [creator('皮埃爾·布爾迪厄')], primaryColor: colors.cream },
  { title: '開放社會及其敵人 上', authors: [creator('卡爾·波普爾')], primaryColor: colors.blue },
  { title: '開放社會及其敵人 下', authors: [creator('卡爾·波普爾')], primaryColor: colors.blue },
  { title: '追尋美德', authors: [creator('阿拉斯戴爾·麥金太爾')], primaryColor: colors.cream },
]);

addShelf(6, 2, 'R6C2 · 史學、語言與人文', '史學流派、語言學、經濟社會史與愛因斯坦文集。', [
  { title: '發現社會（第八版）', primaryColor: colors.cream },
  { title: '歷史學與社會理論', authors: [creator('彼得·伯克')], primaryColor: colors.brown },
  { title: '經濟—社會史', primaryColor: colors.cream },
  { title: '西方美學史', primaryColor: colors.brown },
  { title: '漢譯社會學名著', primaryColor: colors.green },
  { title: '最早的農人', authors: [creator('Peter Bellwood')], primaryColor: colors.cream },
  { title: '國家與文明的起源', primaryColor: colors.grey },
  { title: '史學導論', primaryColor: colors.cream },
  { title: '當代西方史學流派（第一版）', authors: [creator('徐曉建')], primaryColor: colors.cream },
  { title: '愛因斯坦文集 第一卷', authors: [creator('阿爾伯特·愛因斯坦')], primaryColor: colors.cream },
  { title: '愛因斯坦文集 第二卷', authors: [creator('阿爾伯特·愛因斯坦')], primaryColor: colors.cream },
  { title: '愛因斯坦文集 第三卷', authors: [creator('阿爾伯特·愛因斯坦')], primaryColor: colors.cream },
  { title: '自由主義的民族主義', primaryColor: colors.cream },
  { title: '理解早期文明：比較研究', primaryColor: colors.cream },
]);

addShelf(7, 2, 'R7C2 · 語言與人文', '語言學、古文獻與國富論。', [
  { title: '計算語言學視窗', primaryColor: colors.cream },
  { title: '善的研究', primaryColor: colors.grey },
  { title: '古代維吾爾文獻教程', primaryColor: colors.blue },
  { title: '鐵路華北鄉村社會史', primaryColor: colors.brown },
  { title: '尼安德特人骨骼能力研究', primaryColor: colors.cream },
  { title: '意識形態的崇高客體', authors: [creator('斯拉沃熱·齊澤克')], primaryColor: colors.red },
  { title: '國富論 上冊', authors: [creator('亞當·斯密')], primaryColor: colors.cream },
  { title: '國富論 下冊', authors: [creator('亞當·斯密')], primaryColor: colors.cream },
  { title: '古蘭經', primaryColor: colors.green },
  { title: '語言類型學', primaryColor: colors.cream },
  { title: '減細語族與語支研究', primaryColor: colors.cream },
  { title: '漢藏語比較研究', primaryColor: colors.cream },
  { title: '多視角語言比較研究', primaryColor: colors.cream },
  { title: '波斯筆記', primaryColor: colors.brown },
  { title: '視準之見', primaryColor: colors.cream },
]);

addShelf(1, 3, 'R1C3 · 劍橋古代史', '中國社會科學出版社《劍橋古代史》各分冊。', [
  { title: '劍橋古代史 第一卷第二分冊：中東地區早期歷史', publisher: '中國社會科學出版社', primaryColor: colors.cream },
  { title: '劍橋古代史 第一卷第一分冊：導論與史前史', publisher: '中國社會科學出版社', primaryColor: colors.cream },
  { title: '劍橋古代史 第四卷：波斯、希臘與西地中海地區', publisher: '中國社會科學出版社', primaryColor: colors.ochre },
  { title: '劍橋古代史 第二卷', publisher: '中國社會科學出版社', primaryColor: colors.ochre },
]);

addShelf(2, 3, 'R2C3 · 古典學與柏拉圖', '古典學譯叢、柏拉圖注疏與希臘政治思想。', [
  { title: '西方古典學研究入門', authors: [creator('張巍')], primaryColor: colors.cream },
  { title: '政治生活的限度與滿足', primaryColor: colors.cream },
  { title: '大學素質教育讀本', primaryColor: colors.grey },
  { title: '經典與解釋：宗教', primaryColor: colors.purple },
  { title: '經典與解釋：文化', primaryColor: colors.purple },
  { title: '抄工與學者', primaryColor: colors.cream },
  { title: '希臘、拉丁文獻傳播史', primaryColor: colors.cream },
  { title: '古典詩文繹讀 西學卷·古代編 上', publisher: '華夏出版社', primaryColor: colors.cream },
  { title: '古典詩文繹讀 西學卷·古代編 下', publisher: '華夏出版社', primaryColor: colors.cream },
  { title: '柏拉圖注疏集：泰阿泰德', primaryColor: colors.cream },
  { title: '柏拉圖注疏集：厄庇諾米斯', primaryColor: colors.cream },
  { title: '柏拉圖注疏集：呂西斯', primaryColor: colors.cream },
  { title: '柏拉圖注疏集：菲麗布', primaryColor: colors.cream },
  { title: '亞里士多德注疏集：雅典諧劇與邏各斯', primaryColor: colors.cream },
  { title: '亞里士多德注疏集：蘇格拉底與政治共同體', primaryColor: colors.cream },
  { title: '修昔底德筆下的演說', primaryColor: colors.cream },
  { title: '撒路斯特與政治史學', primaryColor: colors.cream },
  { title: '塔西佗的政治史學', primaryColor: colors.cream },
  { title: '雅典民主的諧劇', primaryColor: colors.cream },
  { title: '柏拉圖的真偽', primaryColor: colors.cream },
  { title: '猶太戰爭', primaryColor: colors.cream },
]);

addShelf(3, 3, 'R3C3 · 馬基雅維利與聯邦主義', '馬基雅維利、聯邦黨人文集與拜占庭研究。', [
  { title: 'The Federalist Papers', authors: [creator('Alexander Hamilton'), creator('James Madison'), creator('John Jay')], publisher: 'Signet', publicationPlace: 'New York', publicationYear: '2003', isbn13: '9780451528810', isbn10: '0451528816', verificationStatus: 'needs-review', metadataSource: '書脊 Charles R. Kesler 字樣與 Signet 2003 版本資料', metadataSourceUrl: 'https://books.google.com/books/about/The_Federalist_Papers.html?id=kyLHm69dWjUC', notes: '書脊可見 Charles R. Kesler，與 Signet 2003 版本特徵相符；尚需版權頁或封底照片確認 ISBN 與印次。', primaryColor: colors.red },
  { title: 'The Anti-Federalist Papers and the Constitutional Convention Debates', authors: [creator('Murray Dry')], primaryColor: colors.orange },
  { title: 'The Quotable Machiavelli', authors: [creator('Niccolò Machiavelli')], primaryColor: colors.black },
  { title: '黑格爾著作集 第十卷', authors: [creator('黑格爾')], primaryColor: colors.navy },
  { title: '黑格爾著作集 第十一卷', authors: [creator('黑格爾')], primaryColor: colors.navy },
  { title: '黑格爾著作集 第十二卷', authors: [creator('黑格爾')], primaryColor: colors.navy },
  { title: '地中海與菲利普二世時代的地中海世界 上冊', authors: [creator('費爾南·布羅代爾')], primaryColor: colors.navy },
  { title: '地中海與菲利普二世時代的地中海世界 下冊', authors: [creator('費爾南·布羅代爾')], primaryColor: colors.navy },
  { title: '神正論', authors: [creator('萊布尼茨')], primaryColor: colors.brown },
  { title: 'History of the Byzantine Empire', primaryColor: colors.blue },
  { title: '拜占庭帝國史', authors: [creator('A. A. 瓦西列夫')], translators: [creator('徐家玲')], primaryColor: colors.brown },
  { title: '哲學科學百科全書 邏輯學', authors: [creator('黑格爾')], primaryColor: colors.grey },
  { title: '哲學科學百科全書 自然哲學', authors: [creator('黑格爾')], primaryColor: colors.grey },
  { title: '哲學科學百科全書 精神哲學', authors: [creator('黑格爾')], primaryColor: colors.grey },
]);

addShelf(4, 3, 'R4C3 · 亞里士多德與古希臘哲學', '漢譯亞里士多德著作與古希臘哲學譯叢。', [
  { title: '智者', primaryColor: colors.orange },
  { title: '巴門尼德篇', authors: [creator('柏拉圖')], primaryColor: colors.orange },
  { title: '尼各馬可倫理學', authors: [creator('亞里士多德')], primaryColor: colors.orange },
  { title: '形而上學', authors: [creator('亞里士多德')], primaryColor: colors.orange },
  { title: '詩學', authors: [creator('亞里士多德')], primaryColor: colors.orange },
  { title: '論言語', authors: [creator('亞里士多德')], primaryColor: colors.orange },
  { title: '論友誼', authors: [creator('亞里士多德')], primaryColor: colors.orange },
]);

addShelf(5, 3, 'R5C3 · 法國大革命與史學理論', '元史學、法國革命史、世界苦難與史學方法。', [
  { title: '元史學', authors: [creator('海登·懷特')], primaryColor: colors.cream },
  { title: '法國大革命史', authors: [creator('喬治·魯德')], primaryColor: colors.brown },
  { title: '世界的苦難', authors: [creator('皮埃爾·布爾迪厄')], primaryColor: colors.grey },
  { title: '知識分子與社會', primaryColor: colors.cream },
  { title: '逃避統治的藝術', authors: [creator('詹姆斯·C. 斯科特')], primaryColor: colors.cream },
  { title: '石器時代經濟學', authors: [creator('馬歇爾·薩林斯')], primaryColor: colors.cream },
  { title: '詮釋與實踐', primaryColor: colors.cream },
  { title: '胡塞爾與海德格爾', primaryColor: colors.cream },
  { title: '學做工：工人階級子弟為何繼承父業', authors: [creator('保羅·威利斯')], primaryColor: colors.cream },
]);

addShelf(6, 3, 'R6C3 · 史學流派與農業起源', '當代史學流派、農業起源與地理學。', [
  { title: '最早的農人', authors: [creator('Peter Bellwood')], primaryColor: colors.cream },
  { title: '當代西方史學流派（第一版）', authors: [creator('徐曉建')], primaryColor: colors.cream },
  { title: '二十世紀歷史學', primaryColor: colors.cream },
  { title: '地理學', primaryColor: colors.grey },
  { title: '愛因斯坦文集', authors: [creator('阿爾伯特·愛因斯坦')], primaryColor: colors.cream },
  { title: '自由主義的民族主義', primaryColor: colors.cream },
]);

addShelf(7, 3, 'R7C3 · 古代哲學與歐亞文獻', '古希臘哲學、敦煌與蒙古研究。', [
  { title: '蒙古入侵時期的俄羅斯歷史', primaryColor: colors.cream },
  { title: '敦煌本佛教贊配校注研究', primaryColor: colors.cream },
  { title: '涼山彝族奴隸制社會形態', primaryColor: colors.cream },
  { title: '漢藏語比較研究', primaryColor: colors.cream },
  { title: '多視角語言比較研究', primaryColor: colors.cream },
  { title: '穆罕默德和查理曼', primaryColor: colors.cream },
  { title: '阿拉伯通史 上卷', authors: [creator('納忠')], primaryColor: colors.cream },
  { title: '塞種史研究', primaryColor: colors.ochre },
  { title: '敦煌學通論', primaryColor: colors.cream },
]);

addShelf(2, 4, 'R2C4 · 經濟分析史', '經濟分析史、經濟學原理、價格理論與語言學。', [
  ...series('經濟分析史', 3, { primaryColor: colors.blue, publisher: '商務印書館' }),
  { title: '資本論', authors: [creator('馬克思')], primaryColor: colors.brown },
  { title: '經濟學原理', authors: [creator('馬歇爾')], primaryColor: colors.green },
  { title: '經濟思想史', primaryColor: colors.blue },
  { title: '價格理論', primaryColor: colors.brown },
  { title: '社會選擇', primaryColor: colors.grey },
  { title: '純粹理論', primaryColor: colors.cream },
  { title: '就業利息和貨幣通論', authors: [creator('凱恩斯')], primaryColor: colors.orange },
  { title: '赫克歇爾—俄林貿易理論', primaryColor: colors.ochre },
  { title: '經濟發展理論', authors: [creator('熊彼特')], primaryColor: colors.ochre },
  { title: '施皮格勒論文精選', primaryColor: colors.cream },
  { title: '經濟分析史 第一卷', primaryColor: colors.orange },
  { title: '經濟分析史 第二卷', primaryColor: colors.orange },
  { title: '經濟分析史 第三卷', primaryColor: colors.orange },
  { title: '倫巴第街', authors: [creator('沃爾特·白芝浩')], primaryColor: colors.cream },
  { title: '資本實證論', authors: [creator('龐巴維克')], primaryColor: colors.orange },
  { title: '亞洲的戲劇', authors: [creator('貢納爾·默達爾')], primaryColor: colors.cream },
  { title: '經濟學的邊際革命', primaryColor: colors.cream },
  { title: '經濟學（第十九版）上冊', authors: [creator('保羅·薩繆爾森')], primaryColor: colors.blue },
  { title: '經濟學（第十九版）下冊', authors: [creator('保羅·薩繆爾森')], primaryColor: colors.blue },
  { title: '風險、不確定性與利潤', authors: [creator('弗蘭克·奈特')], primaryColor: colors.cream },
  { title: '資本主義、社會主義與民主', authors: [creator('熊彼特')], primaryColor: colors.orange },
  { title: '藝術批評史', primaryColor: colors.cream },
  { title: '藝術社會史 上冊', primaryColor: colors.cream },
  { title: '藝術社會史 下冊', primaryColor: colors.cream },
  { title: '普通語言學教程', authors: [creator('索緒爾')], primaryColor: colors.blue },
  { title: '論人類語言結構的差異及其對人類精神發展的影響', authors: [creator('洪堡特')], primaryColor: colors.blue },
  { title: '語法哲學', primaryColor: colors.blue },
]);

addShelf(3, 4, 'R3C4 · 漢譯名著·哲學', '存在與時間、現象學、真理與方法及羅馬史。', [
  { title: '哲學研究', authors: [creator('維特根斯坦')], primaryColor: colors.orange },
  { title: '邏輯哲學論', authors: [creator('維特根斯坦')], primaryColor: colors.orange },
  { title: '超窮數理論基礎', primaryColor: colors.orange },
  { title: '邏輯與演繹科學方法論導論', primaryColor: colors.cream },
  { title: '存在與時間', authors: [creator('海德格爾')], primaryColor: colors.orange },
  { title: '形而上學導論', authors: [creator('海德格爾')], primaryColor: colors.orange },
  { title: '內時間意識現象學', authors: [creator('胡塞爾')], primaryColor: colors.orange },
  { title: '亞里士多德的三段論', primaryColor: colors.cream },
  { title: '在通向語言的道路上', authors: [creator('海德格爾')], primaryColor: colors.cream },
  { title: '科學哲學的興起', primaryColor: colors.cream },
  { title: '詮釋學 Ⅰ：真理與方法', authors: [creator('伽達默爾')], primaryColor: colors.orange },
  { title: '真理與方法', authors: [creator('伽達默爾')], primaryColor: colors.cream },
  { title: '金融資本', authors: [creator('魯道夫·希法亭')], primaryColor: colors.orange },
  { title: '人口原理', authors: [creator('馬爾薩斯')], primaryColor: colors.orange },
  { title: '法國農村史', authors: [creator('馬克·布洛赫')], primaryColor: colors.cream },
  { title: '心靈的成長', primaryColor: colors.cream },
  { title: '精神分析引論', authors: [creator('弗洛伊德')], primaryColor: colors.orange },
  { title: '聲音與現象', authors: [creator('德里達')], primaryColor: colors.cream },
  { title: '天球運行論', authors: [creator('哥白尼')], primaryColor: colors.orange },
  { title: '羅馬帝國社會經濟史', primaryColor: colors.cream },
  { title: '美國經濟史', primaryColor: colors.cream },
]);

addShelf(4, 4, 'R4C4 · 法學與社會科學', '漢譯法學、社會學、政治學與社會史。', [
  { title: '法學', primaryColor: colors.yellow },
  { title: '社會學', primaryColor: colors.yellow },
  { title: '政治學', primaryColor: colors.yellow },
  { title: '人生哲學', primaryColor: colors.ochre },
  { title: '人類理性與社會秩序', primaryColor: colors.yellow },
  { title: '鄉村社會變遷', primaryColor: colors.cream },
  { title: '農村社會學', primaryColor: colors.cream },
  { title: '國家與社會', primaryColor: colors.yellow },
  ...unidentified(10, colors.orange),
]);

addShelf(5, 4, 'R5C4 · 政治與社會理論', '自然法、民主、歷史著作史與新科學。', [
  { title: '革命法制和審判', primaryColor: colors.yellow },
  { title: '通過法律的社會制定', primaryColor: colors.yellow },
  { title: '自然法權基礎', primaryColor: colors.yellow },
  { title: '形而上學的國家論', primaryColor: colors.yellow },
  { title: '論自由', authors: [creator('密爾')], primaryColor: colors.yellow },
  { title: '社會契約論', authors: [creator('盧梭')], primaryColor: colors.yellow },
  { title: '法的形而上學原理', authors: [creator('康德')], primaryColor: colors.yellow },
  { title: '烏托邦', authors: [creator('托馬斯·莫爾')], primaryColor: colors.yellow },
  { title: '國家篇 法律篇', authors: [creator('柏拉圖')], primaryColor: colors.yellow },
  { title: '馬基雅維里主義', primaryColor: colors.yellow },
  { title: '共和國的簡易辦法', primaryColor: colors.yellow },
  { title: '政治學', authors: [creator('亞里士多德')], primaryColor: colors.yellow },
  { title: '地理學', primaryColor: colors.grey },
  { title: '新科學 上冊', authors: [creator('維柯')], primaryColor: colors.cream },
  { title: '新科學 下冊', authors: [creator('維柯')], primaryColor: colors.cream },
  { title: '作為思想和行動的歷史', primaryColor: colors.cream },
  { title: '古代民主與現代民主', primaryColor: colors.cream },
  { title: '德國的浩劫', authors: [creator('邁內克')], primaryColor: colors.cream },
  { title: '爭奪歐洲霸權的鬥爭：1848—1918', primaryColor: colors.ochre },
  { title: '歷史著作史 上卷第一分冊', primaryColor: colors.cream },
  { title: '歷史著作史 上卷第二分冊', primaryColor: colors.cream },
  { title: '歷史著作史 下卷第三分冊', primaryColor: colors.cream },
  { title: '歷史著作史 下卷第四分冊', primaryColor: colors.cream },
  { title: '羅得島海岸的痕跡 上冊', primaryColor: colors.cream },
  { title: '羅得島海岸的痕跡 下冊', primaryColor: colors.cream },
]);

addShelf(6, 4, 'R6C4 · 人類學與政治社會學', '人類學譯叢、戰爭論與社會制度。', [
  { title: '新愛洛漪絲', authors: [creator('盧梭')], primaryColor: colors.yellow },
  { title: '自殺論', authors: [creator('涂爾幹')], primaryColor: colors.cream },
  { title: '互動儀式鏈', authors: [creator('蘭德爾·柯林斯')], primaryColor: colors.cream },
  { title: '尼加拉', primaryColor: colors.cream },
  { title: '國家精英', primaryColor: colors.cream },
  { title: '街角社會', primaryColor: colors.cream },
  { title: '獻給祖先的豬', primaryColor: colors.cream },
  { title: '阿贊德人的巫術、神諭和魔法', primaryColor: colors.cream },
  { title: '象徵之林', primaryColor: colors.cream },
  { title: '原始分類', primaryColor: colors.cream },
  { title: '族群與邊界', primaryColor: colors.cream },
  { title: '薩摩亞人的成年', primaryColor: colors.cream },
  { title: '西太平洋上的航海者', primaryColor: colors.cream },
  { title: '金枝 上冊', authors: [creator('J. G. 弗雷澤')], primaryColor: colors.yellow },
  { title: '金枝 下冊', authors: [creator('J. G. 弗雷澤')], primaryColor: colors.yellow },
  { title: '戰爭論 上冊', authors: [creator('克勞塞維茨')], primaryColor: colors.cream },
  { title: '戰爭論 下冊', authors: [creator('克勞塞維茨')], primaryColor: colors.cream },
  { title: '決策的本質（第二版）', primaryColor: colors.cream },
  { title: '多頭政體', authors: [creator('羅伯特·達爾')], primaryColor: colors.cream },
  { title: '國家制度和無政府狀態', primaryColor: colors.cream },
  { title: '權力論', primaryColor: colors.cream },
]);

addShelf(7, 4, 'R7C4 · 近代中國史研究', '近代中國社會、政治與思想史專著。', [
  ...series('近代中國史研究', 12, { primaryColor: colors.green }),
  { title: '中國近代思想史論', primaryColor: colors.yellow },
  { title: '中國現代化史', primaryColor: colors.cream },
  { title: '近代中國的社會與政治', primaryColor: colors.cream },
]);

addShelf(1, 5, 'R1C5 · 深色精裝藏書', '頂層光線較暗，書脊文字暫無法可靠辨識。', unidentified(12));

addShelf(2, 5, 'R2C5 · 通典與諸子集成', '《通典》《諸子集成》與杜佑研究。', [
  ...series('通典', 7, { primaryColor: colors.navy, publisher: '中華書局' }),
  ...series('杜佑學案', 2, { primaryColor: colors.brown }),
  { title: '諸子集成 第五冊', publisher: '中華書局', primaryColor: colors.brown },
  { title: '諸子集成 第六冊', publisher: '中華書局', primaryColor: colors.brown },
  { title: '諸子集成 第八冊', publisher: '中華書局', primaryColor: colors.brown },
]);

addShelf(3, 5, 'R3C5 · 爾雅與訓詁', '《爾雅》《廣雅》《釋名》及文字音義著作。', [
  ...series('爾雅', 5, { primaryColor: colors.sage, publisher: '中華書局' }),
  { title: '小爾雅', primaryColor: colors.blue },
  { title: '廣雅', primaryColor: colors.orange },
  { title: '釋名', primaryColor: colors.cream },
  { title: '一切經音義', primaryColor: colors.cream },
  { title: '說文解字', primaryColor: colors.grey },
  { title: '方言', primaryColor: colors.blue },
]);

addShelf(4, 5, 'R4C5 · 四庫與古典校勘', '四庫全書、國學與古典校勘。', [
  { title: '四庫全書', publisher: '上海古籍出版社', primaryColor: colors.cream },
  { title: '國學', primaryColor: colors.cream },
  { title: '管子校注', publisher: '中華書局', primaryColor: colors.green },
  { title: '晏子春秋校注', publisher: '中華書局', primaryColor: colors.cream },
  { title: '墨子閒詁', publisher: '中華書局', primaryColor: colors.cream },
  { title: '荀子集解', publisher: '中華書局', primaryColor: colors.cream },
  { title: '老子校釋', publisher: '中華書局', primaryColor: colors.cream },
  { title: '莊子集釋', publisher: '中華書局', primaryColor: colors.cream },
  { title: '韓非子集解', publisher: '中華書局', primaryColor: colors.cream },
  { title: '呂氏春秋', publisher: '上海古籍出版社', primaryColor: colors.cream },
  { title: '淮南子', publisher: '上海古籍出版社', primaryColor: colors.cream },
]);

addShelf(5, 5, 'R5C5 · 日本史與東西交流', '日本古代史料學、東西方交流與西漢經學。', [
  { title: '日本古代史料學', authors: [creator('東野治之')], primaryColor: colors.cream },
  { title: '韻鏡', primaryColor: colors.ochre },
  { title: '東西交流史話', primaryColor: colors.cream },
  { title: '古代與現代的對話', primaryColor: colors.cream },
  { title: '青銅民族國家', primaryColor: colors.cream },
  { title: '西漢經學源流', primaryColor: colors.green },
  { title: '中國通史', primaryColor: colors.cream },
  { title: '隆唐五代文', primaryColor: colors.cream },
  { title: 'The Civil War', primaryColor: colors.navy },
  { title: 'Va Những Lời Bình', primaryColor: colors.orange },
  { title: 'Nhật Ký Trong Tù', authors: [creator('Hồ Chí Minh')], primaryColor: colors.blue },
  { title: 'Tập Thể Tác Giả', primaryColor: colors.cream },
  { title: 'Xin Lỗi, Việt Nam', authors: [creator('Al Sever')], primaryColor: colors.brown },
]);

addShelf(6, 5, 'R6C5 · 考古與文明起源', '宗子維城、張光直作品系列與早期中國考古。', [
  { title: '宗子維城：公元前1000至前250年的中國社會', authors: [creator('孫慶偉')], primaryColor: colors.blue },
  { title: '東方的文明 上冊', primaryColor: colors.cream },
  { title: '東方的文明 下冊', primaryColor: colors.cream },
  { title: '宗教與資本主義的興起', primaryColor: colors.cream },
  { title: '西周史', authors: [creator('許倬雲')], primaryColor: colors.cream },
  { title: '商族起源與先商社會變遷', primaryColor: colors.ochre },
  { title: '張光直作品系列：美術、神話與祭祀', primaryColor: colors.green },
  { title: '張光直作品系列：古代中國的宇宙觀', primaryColor: colors.green },
  { title: '張光直作品系列：祖先的風景', primaryColor: colors.green },
  { title: '商代晚期的時間、空間和社會', primaryColor: colors.cream },
  { title: '戰國史料編年輯證 上', primaryColor: colors.cream },
  { title: '戰國史料編年輯證 下', primaryColor: colors.cream },
  { title: '早期中國社會與文化史概論', primaryColor: colors.cream },
  { title: '古代中國考古學', primaryColor: colors.cream },
  { title: '考古人類學隨筆', primaryColor: colors.cream },
  { title: '考古學', primaryColor: colors.cream },
  { title: '夏代信史的考古學重建', primaryColor: colors.green },
  { title: '青銅器與金文', primaryColor: colors.blue },
]);

addShelf(7, 5, 'R7C5 · 金文與古文字', '西周青銅器、商周金文與古文字研究。', [
  { title: '西周青銅器分期斷代研究', primaryColor: colors.green },
  { title: '商周古文字讀本（增補本）', primaryColor: colors.grey },
  { title: '青銅器與金文', primaryColor: colors.blue },
  { title: '金文與西周文獻合證 上冊', primaryColor: colors.cream },
  { title: '金文與西周文獻合證 中冊', primaryColor: colors.cream },
  { title: '金文與西周文獻合證 下冊', primaryColor: colors.cream },
  { title: '說文部首通解', authors: [creator('趙學清')], primaryColor: colors.cream },
  { title: '社會科學方法論', primaryColor: colors.cream },
  { title: '簡帛古書與學術源流', primaryColor: colors.cream },
  { title: '出土文獻與部族史新探', primaryColor: colors.cream },
  { title: '新出楚簡《容成氏》研究', primaryColor: colors.grey },
  { title: '商代金文研究', primaryColor: colors.cream },
]);

addShelf(1, 6, 'R1C6 · 深色精裝藏書', '頂層光線較暗，書脊文字暫無法可靠辨識。', unidentified(12));

addShelf(2, 6, 'R2C6 · 諸子與資治通鑑', '《諸子集成》《資治通鑑》與史籍校證。', [
  { title: '諸子集成 第一冊', publisher: '中華書局', primaryColor: colors.brown },
  { title: '諸子集成 第二冊', publisher: '中華書局', primaryColor: colors.brown },
  { title: '諸子集成 第三冊', publisher: '中華書局', primaryColor: colors.brown },
  ...Array.from({ length: 8 }, (_, index) => ({ title: `資治通鑑 第${26 - index}冊`, publisher: '中華書局', primaryColor: colors.yellow })),
  { title: '小腆紀傳', publisher: '中華書局', primaryColor: colors.cream },
  { title: '中國史學基本典籍叢刊', primaryColor: colors.cream },
  { title: '十二史札記校證', primaryColor: colors.cream },
  { title: '法苑珠林校證', primaryColor: colors.cream },
  { title: '出三藏記集', primaryColor: colors.cream },
]);

addShelf(3, 6, 'R3C6 · 春秋注疏', '《春秋左傳注》《國語》《逸周書》與經部文獻。', [
  { title: '春秋左傳注 第一冊', primaryColor: colors.cream },
  { title: '春秋左傳注 第二冊', primaryColor: colors.cream },
  { title: '春秋左傳注 第三冊', primaryColor: colors.cream },
  { title: '國語', primaryColor: colors.cream },
  { title: '逸周書', primaryColor: colors.cream },
  { title: '詩經', primaryColor: colors.cream },
  { title: '尚書', primaryColor: colors.cream },
  { title: '禮記', primaryColor: colors.cream },
  { title: '春秋公羊傳', primaryColor: colors.cream },
  { title: '春秋穀梁傳', primaryColor: colors.cream },
]);

addShelf(4, 6, 'R4C6 · 漢書補注', '中華書局《漢書補注》。', [
  ...Array.from({ length: 8 }, (_, index) => ({ title: `漢書補注 第${index + 1}冊`, publisher: '中華書局', primaryColor: colors.cream })),
  { title: '漢書', publisher: '中華書局', primaryColor: colors.cream },
]);

addShelf(5, 6, 'R5C6 · 早期中國與越南史', '早期中國研究與越南歷史文獻。', [
  { title: '早期中國社會與文化史概論', primaryColor: colors.cream },
  { title: '中國文明起源', primaryColor: colors.green },
  { title: '文化史', primaryColor: colors.cream },
  { title: 'The Civil War', primaryColor: colors.navy },
  { title: 'A History of the Civil War', primaryColor: colors.navy },
  { title: 'Georgian Script', primaryColor: colors.cream },
  { title: 'Va Những Lời Bình', primaryColor: colors.orange },
  { title: 'Nhật Ký Trong Tù', authors: [creator('Hồ Chí Minh')], primaryColor: colors.blue },
  { title: 'Tập Thể Tác Giả', primaryColor: colors.cream },
  { title: 'Xin Lỗi, Việt Nam', authors: [creator('Al Sever')], primaryColor: colors.brown },
]);

addShelf(6, 6, 'R6C6 · 小動物與讀物', '兔子、早期中國研究與隨手閱讀。', [
  { title: '早期中國社會與文化史概論', primaryColor: colors.cream },
  { title: '中國文明起源', primaryColor: colors.green },
  { title: '文化史', primaryColor: colors.cream },
  { title: '伯羅奔尼撒戰爭史 上冊', authors: [creator('修昔底德')], primaryColor: colors.cream },
  { title: '中國通史', primaryColor: colors.cream },
  ...series('江上波夫著作集', 8, { primaryColor: colors.cream }),
]);

addShelf(7, 6, 'R7C6 · 文具與書房物件', '鋼筆、手記、相機與小型文具收納。', []);

addShelf(1, 7, 'R1C7 · 資治通鑑後冊', '《資治通鑑》卷五至十四與詩文集。', [
  ...Array.from({ length: 10 }, (_, index) => ({ title: `資治通鑑 第${14 - index}冊`, publisher: '中華書局', primaryColor: colors.yellow })),
  { title: '虞世南文集', publisher: '浙江古籍出版社', primaryColor: colors.cream },
]);

addShelf(2, 7, 'R2C7 · 資治通鑑中冊', '《資治通鑑》第十五至二十六冊。', [
  ...Array.from({ length: 12 }, (_, index) => ({ title: `資治通鑑 第${26 - index}冊`, publisher: '中華書局', primaryColor: colors.yellow })),
]);

addShelf(3, 7, 'R3C7 · 漢書補注與唐宋史料', '《漢書補注》與唐宋史籍。', [
  ...Array.from({ length: 8 }, (_, index) => ({ title: `漢書補注 第${index + 1}冊`, publisher: '中華書局', primaryColor: colors.cream })),
  { title: '唐宋史料叢刊', primaryColor: colors.green },
  { title: '王夫之著作', primaryColor: colors.grey },
  { title: '國志', publisher: '中華書局', primaryColor: colors.cream },
  { title: '東原文集', publisher: '中華書局', primaryColor: colors.cream },
  { title: '七緯', publisher: '中華書局', primaryColor: colors.cream },
]);

addShelf(4, 7, 'R4C7 · 中國史與陳寅恪', '漢唐制度、陳寅恪集與晚明史。', [
  { title: '西漢經學源流', primaryColor: colors.green },
  { title: '中國通史', primaryColor: colors.cream },
  { title: '漢唐典官制度研究', primaryColor: colors.cream },
  { title: '陳寅恪集', primaryColor: colors.grey },
  { title: '柳如是別傳', primaryColor: colors.cream },
  { title: '製造漢武帝', primaryColor: colors.cream },
  { title: '晚明史：晚明大變局', primaryColor: colors.cream },
  { title: '隋唐五代史略稿', primaryColor: colors.cream },
]);

addShelf(5, 7, 'R5C7 · 小熊與朋友們', '裝滿小熊與小動物的格子。', [
  { title: '中國通史', primaryColor: colors.cream },
  { title: '隋唐五代史略稿', primaryColor: colors.cream },
]);

addShelf(6, 7, 'R6C7 · 文具與手記', '鋼筆、手記與小型文具收納。', [
  { title: '理學綱要', primaryColor: colors.cream },
  { title: '唐代政治史述論稿', primaryColor: colors.cream },
  { title: '隋唐制度淵源略論稿', primaryColor: colors.cream },
  { title: '讀書筆記', primaryColor: colors.cream },
]);

addShelf(7, 7, 'R7C7 · 深色精裝藏書', '照片光線較暗，書脊暫無法可靠辨識。', unidentified(18));

addShelf(1, 8, 'R1C8 · 漢書補注', '中華書局《漢書補注》。', Array.from({ length: 8 }, (_, index) => ({ title: `漢書補注 第${index + 1}冊`, publisher: '中華書局', primaryColor: colors.cream })));
for (let row = 2; row <= 7; row += 1) {
  addShelf(row, 8, `R${row}C8 · 深色精裝藏書`, '照片光線較暗，書脊暫無法可靠辨識。', unidentified(18));
}

ornaments.push(
  { id: 'ornament-horses', name: '陶瓷馬', kind: 'other', imageUrl: '/assets/ornaments/horses.png', placement: 'top', animation: 'nod', message: '兩隻小馬並肩站著，像在等你回來。', position: 0 },
  { id: 'ornament-angels', name: '白色小天使', kind: 'other', imageUrl: '/assets/ornaments/angels.png', placement: 'top', animation: 'sway', message: '白色小像輕輕轉了個身。', position: 1 },
  { id: 'ornament-vase', name: '白花瓷瓶', kind: 'plant', imageUrl: '/assets/ornaments/vase.png', placement: 'top', animation: 'sway', message: '花枝隨窗邊的風慢慢搖晃。', position: 2 },
  { id: 'ornament-rabbit', shelfId: shelves.find((shelf) => shelf.row === 6 && shelf.column === 6).id, name: '小白兔', kind: 'rabbit', imageUrl: '/assets/ornaments/rabbit.png', placement: 'shelf', animation: 'nod', message: '小兔子豎起耳朵，聽見你來了。', position: 0 },
  { id: 'ornament-teddy', shelfId: shelves.find((shelf) => shelf.row === 5 && shelf.column === 7).id, name: '小熊維尼', kind: 'bear', imageUrl: '/assets/ornaments/teddy.png', placement: 'shelf', animation: 'bounce', message: '小熊說：慢慢看，不著急。', position: 0 },
  { id: 'ornament-white-bear', shelfId: shelves.find((shelf) => shelf.row === 5 && shelf.column === 7).id, name: '白熊', kind: 'bear', imageUrl: '/assets/ornaments/white-bear.png', placement: 'shelf', animation: 'wave', message: '白熊揮揮手，歡迎回到書房。', position: 1 },
  { id: 'ornament-brown-bear', shelfId: shelves.find((shelf) => shelf.row === 5 && shelf.column === 7).id, name: '小棕熊', kind: 'bear', imageUrl: '/assets/ornaments/brown-bear.png', placement: 'shelf', animation: 'bounce', message: '小棕熊開心地點了點頭。', position: 2 },
);

const site = {
  title: "Wenxuan Xu's Museion",
  domain: 'museion.wenxuanxu.uk',
  description: 'A quiet digital study for distant reading.',
};
const library = {
  site,
  shelves,
  books,
  ornaments,
  stats: {
    shelves: shelves.length,
    books: books.length,
    verifiedBooks: books.filter((book) => book.verificationStatus === 'verified').length,
    animals: ornaments.filter((ornament) => ['bear', 'rabbit', 'cat', 'deer', 'animal'].includes(ornament.kind)).length,
  },
};

const serialized = `${JSON.stringify(library, null, 2)}\n`;
await Promise.all([
  mkdir(path.join(root, 'public', 'api'), { recursive: true }),
  mkdir(path.join(root, 'public', 'data'), { recursive: true }),
  mkdir(path.join(root, 'data'), { recursive: true }),
]);
await Promise.all([
  writeFile(path.join(root, 'public', 'api', 'library'), serialized),
  writeFile(path.join(root, 'public', 'data', 'library.json'), serialized),
  writeFile(path.join(root, 'data', 'library.json'), serialized),
]);
console.log(JSON.stringify(library.stats));
