export const HEALTHCARE_TOPICS = [
  'Medical: Doctor',
  'Medical: Lab Tech',
  'Medical: Reception',
] as const;

export const GENERAL_TOEIC_TOPICS = [
  'Office',
  'Finance & Banking',
  'HR & Recruitment',
  'Marketing & Sales',
  'Travel & Logistics',
  'Manufacturing',
  'Daily Business',
  'Technology & Media',
  'Dining, Health & Housing',
  'General',
] as const;

export const TOEIC_TOPICS = [...HEALTHCARE_TOPICS, ...GENERAL_TOEIC_TOPICS] as const;

export type HealthcareTopic = (typeof HEALTHCARE_TOPICS)[number];
export type ToeicTopic = (typeof TOEIC_TOPICS)[number];
export type TopicTag = string;
export type TagColorKey =
  | 'sky'
  | 'teal'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'indigo'
  | 'orange'
  | 'slate';

export interface CustomTopicTag {
  id: string;
  name: string;
  color: TagColorKey;
  description?: string;
  createdAt: number;
  updatedAt?: number;
}

export type StudyTopicFilter = TopicTag | 'ALL' | 'HEALTHCARE';

export function isHealthcareTopic(topic: string): topic is HealthcareTopic {
  return (HEALTHCARE_TOPICS as readonly string[]).includes(topic);
}

export interface TopicMeta {
  id: ToeicTopic;
  category: 'healthcare' | 'toeic';
  roleVi?: string;
  labelVi: string;
  description: string;
  accentBg: string;
  accentText: string;
  barColor: string;
  emojiColor: string;
}

export const TOPIC_META: Record<ToeicTopic, TopicMeta> = {
  'Medical: Doctor': {
    id: 'Medical: Doctor',
    category: 'healthcare',
    roleVi: 'Bác sĩ',
    labelVi: 'Bác sĩ (Khám & Điều trị)',
    description: 'Triệu chứng, bệnh học, thăm khám, chẩn đoán, kê đơn và tư vấn điều trị.',
    accentBg: 'bg-teal-50 dark:bg-teal-950/60',
    accentText: 'text-teal-700 dark:text-teal-300',
    barColor: 'bg-teal-600',
    emojiColor: '#0D9488',
  },
  'Medical: Lab Tech': {
    id: 'Medical: Lab Tech',
    category: 'healthcare',
    roleVi: 'KTV Xét nghiệm',
    labelVi: 'KTV Xét nghiệm (Lab)',
    description: 'Lấy máu, bệnh phẩm, thiết bị phòng lab, huyết học, sinh hóa, vi sinh và QC.',
    accentBg: 'bg-cyan-50 dark:bg-cyan-950/60',
    accentText: 'text-cyan-700 dark:text-cyan-300',
    barColor: 'bg-cyan-600',
    emojiColor: '#0891B2',
  },
  'Medical: Reception': {
    id: 'Medical: Reception',
    category: 'healthcare',
    roleVi: 'Lễ tân Y tế',
    labelVi: 'Lễ tân Y tế (Tiếp đón)',
    description: 'Đặt lịch, đăng ký, phân loại, chuyên khoa, bảo mật hồ sơ và bảo hiểm/viện phí.',
    accentBg: 'bg-rose-50 dark:bg-rose-950/60',
    accentText: 'text-rose-700 dark:text-rose-300',
    barColor: 'bg-rose-600',
    emojiColor: '#E11D48',
  },
  Office: {
    id: 'Office',
    category: 'toeic',
    labelVi: 'Văn phòng & Hành chính',
    description: 'Cuộc họp, thiết bị, tài liệu, thông báo nội bộ.',
    accentBg: 'bg-sky-50 dark:bg-sky-950/60',
    accentText: 'text-sky-700 dark:text-sky-300',
    barColor: 'bg-sky-600',
    emojiColor: '#0284C7',
  },
  'Finance & Banking': {
    id: 'Finance & Banking',
    category: 'toeic',
    labelVi: 'Tài chính & Ngân hàng',
    description: 'Hóa đơn, ngân sách, thanh toán, doanh thu, thuế.',
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/60',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    barColor: 'bg-emerald-600',
    emojiColor: '#059669',
  },
  'HR & Recruitment': {
    id: 'HR & Recruitment',
    category: 'toeic',
    labelVi: 'Nhân sự & Tuyển dụng',
    description: 'Ứng viên, phỏng vấn, lương thưởng, phúc lợi.',
    accentBg: 'bg-amber-50 dark:bg-amber-950/60',
    accentText: 'text-amber-700 dark:text-amber-300',
    barColor: 'bg-amber-600',
    emojiColor: '#D97706',
  },
  'Marketing & Sales': {
    id: 'Marketing & Sales',
    category: 'toeic',
    labelVi: 'Tiếp thị & Bán hàng',
    description: 'Quảng cáo, chiến dịch, khách hàng, khuyến mãi.',
    accentBg: 'bg-rose-50 dark:bg-rose-950/60',
    accentText: 'text-rose-700 dark:text-rose-300',
    barColor: 'bg-rose-600',
    emojiColor: '#E11D48',
  },
  'Travel & Logistics': {
    id: 'Travel & Logistics',
    category: 'toeic',
    labelVi: 'Du lịch & Vận chuyển',
    description: 'Chuyến bay, khách sạn, hải quan, giao nhận kho.',
    accentBg: 'bg-cyan-50 dark:bg-cyan-950/60',
    accentText: 'text-cyan-700 dark:text-cyan-300',
    barColor: 'bg-cyan-600',
    emojiColor: '#0891B2',
  },
  Manufacturing: {
    id: 'Manufacturing',
    category: 'toeic',
    labelVi: 'Sản xuất & Kỹ thuật',
    description: 'Lắp ráp, bảo trì, chất lượng, nhà xưởng, an toàn.',
    accentBg: 'bg-orange-50 dark:bg-orange-950/60',
    accentText: 'text-orange-700 dark:text-orange-300',
    barColor: 'bg-orange-600',
    emojiColor: '#EA580C',
  },
  'Daily Business': {
    id: 'Daily Business',
    category: 'toeic',
    labelVi: 'Giao tiếp công sở',
    description: 'Hợp đồng, đàm phán, xác nhận, phối hợp dự án.',
    accentBg: 'bg-blue-50 dark:bg-blue-950/60',
    accentText: 'text-blue-700 dark:text-blue-300',
    barColor: 'bg-blue-700',
    emojiColor: '#1D4ED8',
  },
  'Technology & Media': {
    id: 'Technology & Media',
    category: 'toeic',
    labelVi: 'Công nghệ & Truyền thông',
    description: 'Máy tính, phần mềm, mạng, báo chí, tin tức.',
    accentBg: 'bg-teal-50 dark:bg-teal-950/60',
    accentText: 'text-teal-700 dark:text-teal-300',
    barColor: 'bg-teal-600',
    emojiColor: '#0D9488',
  },
  'Dining, Health & Housing': {
    id: 'Dining, Health & Housing',
    category: 'toeic',
    labelVi: 'Ẩm thực, Y tế & Đời sống',
    description: 'Nhà hàng, sức khỏe, căn hộ, sinh hoạt thường nhật.',
    accentBg: 'bg-lime-50 dark:bg-lime-950/60',
    accentText: 'text-lime-700 dark:text-lime-300',
    barColor: 'bg-lime-600',
    emojiColor: '#65A30D',
  },
  General: {
    id: 'General',
    category: 'toeic',
    labelVi: 'Từ vựng nền tảng',
    description: 'Từ vựng tổng hợp cốt lõi dùng trong mọi ngữ cảnh.',
    accentBg: 'bg-slate-100 dark:bg-slate-800/80',
    accentText: 'text-slate-700 dark:text-slate-300',
    barColor: 'bg-slate-600',
    emojiColor: '#475569',
  },
};

export type CardStatus = 'new' | 'learning' | 'review' | 'mastered';
export type SrsRating = 'again' | 'hard' | 'good' | 'easy';
export type VocabSource = 'seed' | 'toeic' | 'tsl' | 'oxford3000' | 'pdf-v2' | 'medical-v1' | 'custom';
export type ImageSource =
  | 'pexels'
  | 'unsplash'
  | 'wikipedia'
  | 'wikimedia'
  | 'openverse'
  | 'illustration'
  | 'none';
export type AiProvider = 'gemini' | 'openai-compatible';

export type BgPreset =
  | 'default'
  | 'warm-paper'
  | 'mint-desk'
  | 'ocean-mist'
  | 'sunset-sand'
  | 'midnight-slate'
  | 'deep-forest'
  | 'custom-color'
  | 'custom-image';

export interface SeedWord {
  id: string;
  word: string;
  rank: number;
  ipa?: string;
  ipaUk?: string;
  pos?: string;
  topic: TopicTag;
  topics?: TopicTag[];
  viMeaning?: string;
  enDefinition?: string;
  exampleEn?: string;
  exampleVi?: string;
  mnemonic?: string;
  imageQuery?: string;
  source?: VocabSource;
}

export interface SeedDataset {
  version: number;
  generatedAt: string;
  sourceName?: string;
  count: number;
  withMeaningCount?: number;
  enrichedCount: number;
  sources: string[];
  words: SeedWord[];
}

export interface VocabCard {
  id: string;
  word: string;
  rank: number;
  ipa: string;
  ipaUk: string;
  pos: string;
  topic: TopicTag;
  topics: TopicTag[];
  viMeaning: string;
  enDefinition: string;
  exampleEn: string;
  exampleVi: string;
  mnemonic: string;
  imageQuery: string;
  imageUrl?: string;
  imageSource?: ImageSource;
  imageVariantIndex?: number;
  audioUrlUs?: string;
  audioUrlUk?: string;
  source: VocabSource;
  // Numeric flag (0 | 1) because IndexedDB cannot safely index booleans
  isEnriched: 0 | 1;
  enrichedAt?: number;
  // SM-2 SRS fields
  status: CardStatus;
  interval: number; // days (0.5 = 12 hours, 0 = < 1 day)
  easeFactor: number;
  repetitions: number;
  lapses: number;
  nextReviewDate: number; // timestamp ms
  lastReviewedAt?: number;
  updatedAt?: number;
}

export interface DailyLog {
  date: string; // YYYY-MM-DD local
  newStudied: number;
  reviewed: number;
  againCount: number;
  hardCount: number;
  goodCount: number;
  easyCount: number;
}

export interface ReviewEvent {
  id?: number;
  wordId: string;
  word: string;
  topic: TopicTag;
  rating: SrsRating;
  wasNew: 0 | 1;
  date: string; // YYYY-MM-DD local
  timestamp: number;
}

export interface ImageCacheEntry {
  wordId: string;
  url: string;
  source: ImageSource;
  blob?: Blob;
  cachedAt: number;
}

export interface MetaEntry {
  key: string;
  value: string | number;
}

export interface AppSettings {
  dailyNewLimit: number;
  dailyReviewLimit: number;
  accent: 'US' | 'UK';
  speechRate: 0.75 | 1;
  autoPlayAudio: boolean;
  theme: 'light' | 'dark';
  bgPreset: BgPreset;
  customBgColor: string;
  bgOverlayOpacity: number; // 0..85
  hasCustomBgImage: boolean;
  hasCustomAvatar: boolean;
  avatarShape: 'rounded' | 'circle';
  aiProvider: AiProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
  pexelsApiKey: string;
  unsplashAccessKey: string;
  syncApiKeys: boolean;
}

export type SyncStatus =
  | 'unconfigured'
  | 'guest'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error';

export interface LocalDataSummary {
  touchedWords: number;
  customTopics: number;
  dailyLogs: number;
  reviewEvents: number;
  gamesPlayed: number;
}

export interface AiEnrichmentResult {
  ipa: string;
  pos: string;
  viMeaning: string;
  topic: ToeicTopic;
  exampleEn: string;
  exampleVi: string;
  mnemonic: string;
  imageQuery: string;
}

export interface BackupPayload {
  schemaVersion: 1 | 2 | 3;
  app: 'toeic-3000-pwa';
  exportedAt: string;
  words: VocabCard[];
  customTopics?: CustomTopicTag[];
  dailyLogs: DailyLog[];
  reviewEvents?: ReviewEvent[];
  customAppAvatar?: string;
  studyPreferences?: Partial<
    Pick<
      AppSettings,
      | 'dailyNewLimit'
      | 'dailyReviewLimit'
      | 'accent'
      | 'speechRate'
      | 'autoPlayAudio'
      | 'theme'
      | 'bgPreset'
      | 'customBgColor'
      | 'bgOverlayOpacity'
      | 'avatarShape'
    >
  >;
}

export interface SrsPreview {
  interval: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  status: CardStatus;
  nextReviewDate: number;
  labelVi: string;
}

export type AppTab = 'dashboard' | 'study' | 'games' | 'topics' | 'journal' | 'settings';

export type GameType =
  | 'pixel-rpg'
  | 'pixel-shooter'
  | 'pixel-runner'
  | 'speed-quiz'
  | 'word-match'
  | 'listening'
  | 'scramble';
export type GamePoolMode = 'studied' | 'healthcare' | 'topic' | 'all';
export type QuizDirection = 'en-to-vi' | 'vi-to-en' | 'mixed';

export interface GameConfig {
  poolMode: GamePoolMode;
  topic: TopicTag;
  questionCount: 10 | 15 | 20;
  quizDirection: QuizDirection;
  timedQuiz: boolean;
  autoAudio: boolean;
}

export interface GameModeStats {
  bestScore: number;
  bestAccuracy: number;
  bestCombo: number;
  bestTimeSec?: number;
  playsCount: number;
  lastPlayedAt?: number;
}

export interface GameStatsStore {
  totalGamesPlayed: number;
  totalCorrect: number;
  totalAttempted: number;
  modes: Record<GameType, GameModeStats>;
}

export interface GameResultSummary {
  gameType: GameType;
  score: number;
  correctCount: number;
  totalCount: number;
  bestCombo: number;
  durationSec: number;
  mistakes: VocabCard[];
}
