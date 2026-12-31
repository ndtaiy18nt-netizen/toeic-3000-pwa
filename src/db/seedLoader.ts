import { db } from './database';
import type { SeedDataset, SeedWord, ToeicTopic, VocabCard } from '../types/vocab';
import { TOEIC_TOPICS } from '../types/vocab';

const CHUNK_SIZE = 250;
export const REQUIRED_SEED_VERSION = 2;

export const FALLBACK_MINI_SEED: SeedWord[] = [
  {
    id: 'abandon',
    word: 'abandon',
    rank: 1,
    ipa: '/əˈbændən/',
    ipaUk: '/əˈbændən/',
    pos: 'v.',
    topic: 'General',
    viMeaning: 'bỏ, từ bỏ',
    enDefinition: '',
    exampleEn: '',
    exampleVi: '',
    mnemonic: '',
    imageQuery: '',
    source: 'pdf-v2',
  },
  {
    id: 'appointment',
    word: 'appointment',
    rank: 2,
    ipa: '/əˈpɔɪntmənt/',
    ipaUk: '/əˈpɔɪntmənt/',
    pos: 'n.',
    topic: 'Office',
    viMeaning: 'cuộc hẹn; sự bổ nhiệm',
    enDefinition: '',
    exampleEn: 'Please confirm your appointment with the regional director before noon.',
    exampleVi: 'Vui lòng xác nhận cuộc hẹn của bạn với giám đốc khu vực trước buổi trưa.',
    mnemonic: 'appoint (hẹn/bổ nhiệm) + -ment → cuộc hẹn chính thức.',
    imageQuery: 'business office calendar appointment',
    source: 'pdf-v2',
  },
  {
    id: 'invoice',
    word: 'invoice',
    rank: 3,
    ipa: '/ˈɪnvɔɪs/',
    ipaUk: '/ˈɪnvɔɪs/',
    pos: 'n.',
    topic: 'Finance & Banking',
    viMeaning: 'hóa đơn thanh toán',
    enDefinition: '',
    exampleEn: 'Our vendor emailed an invoice for the August software license.',
    exampleVi: 'Nhà cung cấp đã gửi email hóa đơn bản quyền phần mềm tháng Tám.',
    mnemonic: 'in-voice = thư báo số tiền cần thanh toán.',
    imageQuery: 'business invoice paper calculator',
    source: 'pdf-v2',
  },
];

export function normalizeSeedToCard(raw: SeedWord, fallbackRank: number): VocabCard {
  const topic: ToeicTopic = TOEIC_TOPICS.includes(raw.topic) ? raw.topic : 'General';
  const viMeaning = (raw.viMeaning || '').trim();
  const exampleEn = (raw.exampleEn || '').trim();
  const isEnriched: 0 | 1 = viMeaning && exampleEn ? 1 : 0;

  return {
    id: raw.id || raw.word.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    word: raw.word.trim(),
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
    source: raw.source || 'pdf-v2',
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
  onProgress: (loaded: number, total: number, message: string) => void,
  forceReload = false
): Promise<{ total: number; fromFallback: boolean; upgraded: boolean }> {
  const [existingCount, versionMeta] = await Promise.all([
    db.words.count(),
    db.meta.get('seedVersion'),
  ]);
  const storedVersion = Number(versionMeta?.value || 0);

  if (!forceReload && existingCount > 0 && storedVersion >= REQUIRED_SEED_VERSION) {
    return { total: existingCount, fromFallback: false, upgraded: false };
  }

  const isUpgrade = existingCount > 0;
  onProgress(
    0,
    3200,
    isUpgrade
      ? 'Đang nâng cấp lên bộ từ vựng v2 (từ file PDF bạn tải lên)...'
      : 'Đang tải danh sách từ vựng TOEIC 3000 (v2)...'
  );

  let seedWords: SeedWord[] = [];
  let datasetVersion = REQUIRED_SEED_VERSION;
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
    datasetVersion = dataset.version || REQUIRED_SEED_VERSION;
  } catch (err) {
    console.warn('Không tải được toeic-3000.json v2:', err);
    if (isUpgrade) {
      // Keep existing user database intact if offline during upgrade check
      return { total: existingCount, fromFallback: true, upgraded: false };
    }
    seedWords = FALLBACK_MINI_SEED;
    fromFallback = true;
  }

  // Non-destructive upgrade: preserve SRS progress, AI examples/mnemonics, audio, images & custom words
  const existingWords = isUpgrade ? await db.words.toArray() : [];
  const existingByWord = new Map<string, VocabCard>();
  const customCards: VocabCard[] = [];

  for (const w of existingWords) {
    existingByWord.set(w.word.toLowerCase(), w);
    if (w.source === 'custom') {
      customCards.push(w);
    }
  }

  const incomingWordsLower = new Set(seedWords.map((w) => w.word.trim().toLowerCase()));
  const mergedCards: VocabCard[] = seedWords.map((raw, idx) => {
    const base = normalizeSeedToCard(raw, idx + 1);
    const prev = existingByWord.get(base.word.toLowerCase());
    if (!prev) return base;

    const viMeaning = base.viMeaning || prev.viMeaning;
    const exampleEn = base.exampleEn || prev.exampleEn;
    const exampleVi = base.exampleVi || prev.exampleVi;
    const mnemonic = base.mnemonic || prev.mnemonic;
    const imageQuery = base.imageQuery || prev.imageQuery;
    const isEnriched: 0 | 1 = viMeaning && exampleEn ? 1 : 0;

    return {
      ...base,
      viMeaning,
      exampleEn,
      exampleVi,
      mnemonic,
      imageQuery,
      enDefinition: base.enDefinition || prev.enDefinition,
      audioUrlUs: prev.audioUrlUs,
      audioUrlUk: prev.audioUrlUk,
      imageUrl: prev.imageUrl,
      imageSource: prev.imageSource,
      imageVariantIndex: prev.imageVariantIndex,
      isEnriched,
      enrichedAt: isEnriched ? prev.enrichedAt || Date.now() : undefined,
      // Preserve SRS progress!
      status: prev.status,
      interval: prev.interval,
      easeFactor: prev.easeFactor,
      repetitions: prev.repetitions,
      lapses: prev.lapses,
      nextReviewDate: prev.nextReviewDate,
      lastReviewedAt: prev.lastReviewedAt,
    };
  });

  // Re-append user custom words not already inside PDF dataset
  let nextRank = mergedCards.length + 1;
  for (const c of customCards) {
    if (!incomingWordsLower.has(c.word.toLowerCase())) {
      mergedCards.push({ ...c, rank: nextRank++ });
    }
  }

  if (isUpgrade) {
    await db.words.clear();
  }

  const total = mergedCards.length;
  for (let i = 0; i < total; i += CHUNK_SIZE) {
    const chunk = mergedCards.slice(i, i + CHUNK_SIZE);
    await db.words.bulkPut(chunk);
    const loaded = Math.min(i + chunk.length, total);
    onProgress(
      loaded,
      total,
      isUpgrade
        ? `Đang cập nhật & giữ nguyên tiến độ: ${loaded.toLocaleString('vi-VN')} / ${total.toLocaleString('vi-VN')} từ...`
        : `Đang lưu vào bộ nhớ thiết bị (IndexedDB): ${loaded.toLocaleString('vi-VN')} / ${total.toLocaleString('vi-VN')} từ...`
    );
    await nextFrame();
  }

  await db.meta.bulkPut([
    { key: 'seedVersion', value: datasetVersion },
    { key: 'seededAt', value: Date.now() },
    { key: 'totalSeeded', value: total },
  ]);

  return { total, fromFallback, upgraded: isUpgrade };
}
