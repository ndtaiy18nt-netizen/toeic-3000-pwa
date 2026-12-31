import { db } from './database';
import type { SeedDataset, SeedWord, ToeicTopic, VocabCard } from '../types/vocab';
import { TOEIC_TOPICS } from '../types/vocab';

const CHUNK_SIZE = 250;

export const FALLBACK_MINI_SEED: SeedWord[] = [
  {
    id: 'appointment',
    word: 'appointment',
    rank: 1,
    ipa: '/əˈpɔɪntmənt/',
    ipaUk: '/əˈpɔɪntmənt/',
    pos: 'n.',
    topic: 'Office',
    viMeaning: 'cuộc hẹn; sự bổ nhiệm',
    enDefinition: 'an arrangement to meet someone at a particular time',
    exampleEn: 'Please confirm your appointment with the regional director before noon.',
    exampleVi: 'Vui lòng xác nhận cuộc hẹn của bạn với giám đốc khu vực trước buổi trưa.',
    mnemonic: 'appoint (hẹn/bổ nhiệm) + -ment → cuộc hẹn chính thức.',
    imageQuery: 'business office calendar appointment',
    source: 'seed',
  },
  {
    id: 'invoice',
    word: 'invoice',
    rank: 2,
    ipa: '/ˈɪnvɔɪs/',
    ipaUk: '/ˈɪnvɔɪs/',
    pos: 'n.',
    topic: 'Finance & Banking',
    viMeaning: 'hóa đơn thanh toán',
    enDefinition: 'a bill listing goods provided or services rendered with prices',
    exampleEn: 'Our vendor emailed an invoice for the August software license.',
    exampleVi: 'Nhà cung cấp đã gửi email hóa đơn bản quyền phần mềm tháng Tám.',
    mnemonic: 'in-voice = thư báo số tiền cần thanh toán.',
    imageQuery: 'business invoice paper calculator',
    source: 'seed',
  },
  {
    id: 'candidate',
    word: 'candidate',
    rank: 3,
    ipa: '/ˈkændɪdət/',
    ipaUk: '/ˈkændɪdət/',
    pos: 'n.',
    topic: 'HR & Recruitment',
    viMeaning: 'ứng viên tiềm năng',
    enDefinition: 'a person considered suitable for a job position',
    exampleEn: 'We narrowed the list down to three final candidate profiles.',
    exampleVi: 'Chúng tôi đã thu hẹp danh sách xuống còn ba hồ sơ ứng viên cuối cùng.',
    mnemonic: 'can-di-date = ứng viên đi phỏng vấn.',
    imageQuery: 'job interview candidate handshake',
    source: 'seed',
  },
  {
    id: 'shipment',
    word: 'shipment',
    rank: 4,
    ipa: '/ˈʃɪpmənt/',
    ipaUk: '/ˈʃɪpmənt/',
    pos: 'n.',
    topic: 'Travel & Logistics',
    viMeaning: 'lô hàng gửi đi; sự giao hàng',
    enDefinition: 'a quantity of goods dispatched together to a buyer',
    exampleEn: 'The morning shipment arrived without a single missing carton.',
    exampleVi: 'Lô hàng buổi sáng đã đến nơi mà không thiếu một thùng carton nào.',
    mnemonic: 'ship (vận chuyển) + -ment → lô hàng được gửi.',
    imageQuery: 'cardboard boxes shipment warehouse',
    source: 'seed',
  },
  {
    id: 'contract',
    word: 'contract',
    rank: 5,
    ipa: '/ˈkɑːntrækt/',
    ipaUk: '/ˈkɒntrækt/',
    pos: 'n.',
    topic: 'Daily Business',
    viMeaning: 'hợp đồng',
    enDefinition: 'a written legal agreement enforceable by law',
    exampleEn: 'Review every clause in the contract carefully before signing.',
    exampleVi: 'Hãy xem xét kỹ từng điều khoản trong hợp đồng trước khi ký.',
    mnemonic: 'sign / renew / terminate a contract.',
    imageQuery: 'pen signing legal business contract',
    source: 'seed',
  },
];

export function normalizeSeedToCard(raw: SeedWord, fallbackRank: number): VocabCard {
  const topic: ToeicTopic = TOEIC_TOPICS.includes(raw.topic) ? raw.topic : 'General';
  const viMeaning = (raw.viMeaning || '').trim();
  const exampleEn = (raw.exampleEn || '').trim();
  const isEnriched: 0 | 1 = viMeaning && exampleEn ? 1 : 0;

  return {
    id: raw.id || raw.word.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    word: raw.word.trim().toLowerCase(),
    rank: raw.rank || fallbackRank,
    ipa: (raw.ipa || '').trim(),
    ipaUk: (raw.ipaUk || raw.ipa || '').trim(),
    pos: (raw.pos || '').trim(),
    topic,
    viMeaning,
    enDefinition: (raw.enDefinition || '').trim(),
    exampleEn,
    exampleVi: (raw.exampleVi || '').trim(),
    mnemonic: (raw.mnemonic || '').trim(),
    imageQuery: (raw.imageQuery || '').trim(),
    source: raw.source || 'oxford3000',
    isEnriched,
    enrichedAt: isEnriched ? Date.now() : undefined,
    status: 'new',
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    lapses: 0,
    nextReviewDate: 0,
  };
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 10);
    }
  });
}

export async function ensureDatabaseSeeded(
  onProgress: (loaded: number, total: number, message: string) => void
): Promise<{ total: number; fromFallback: boolean }> {
  const existingCount = await db.words.count();
  if (existingCount > 0) {
    return { total: existingCount, fromFallback: false };
  }

  onProgress(0, 3000, 'Đang tải danh sách từ vựng TOEIC 3000...');

  let seedWords: SeedWord[] = [];
  let datasetVersion = 1;
  let fromFallback = false;

  try {
    const response = await fetch('./data/toeic-3000.json', { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const dataset = (await response.json()) as SeedDataset;
    if (!Array.isArray(dataset.words) || dataset.words.length === 0) {
      throw new Error('Dataset rỗng hoặc sai định dạng');
    }
    seedWords = dataset.words;
    datasetVersion = dataset.version || 1;
  } catch (err) {
    console.warn('Không tải được toeic-3000.json, sử dụng fallback mini seed:', err);
    seedWords = FALLBACK_MINI_SEED;
    fromFallback = true;
  }

  const total = seedWords.length;
  const cards = seedWords.map((w, idx) => normalizeSeedToCard(w, idx + 1));

  for (let i = 0; i < cards.length; i += CHUNK_SIZE) {
    const chunk = cards.slice(i, i + CHUNK_SIZE);
    await db.words.bulkPut(chunk);
    const loaded = Math.min(i + chunk.length, total);
    onProgress(
      loaded,
      total,
      `Đang lưu vào bộ nhớ thiết bị (IndexedDB): ${loaded.toLocaleString('vi-VN')} / ${total.toLocaleString('vi-VN')} từ...`
    );
    await nextFrame();
  }

  await db.meta.bulkPut([
    { key: 'seedVersion', value: datasetVersion },
    { key: 'seededAt', value: Date.now() },
    { key: 'totalSeeded', value: total },
  ]);

  return { total, fromFallback };
}
