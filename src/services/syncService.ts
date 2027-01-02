import {
  clearCustomAppAvatar,
  db,
  loadCustomAppAvatar,
  saveCustomAppAvatar,
} from '../db/database';
import { ensureDatabaseSeeded } from '../db/seedLoader';
import type {
  AppSettings,
  BgPreset,
  CardStatus,
  CustomTopicTag,
  DailyLog,
  GameStatsStore,
  ImageSource,
  LocalDataSummary,
  ReviewEvent,
  SrsRating,
  TagColorKey,
  TopicTag,
  VocabCard,
  VocabSource,
} from '../types/vocab';
import { getCardTopics, normalizeCardTopics } from '../utils/topicTags';
import { getAutoCrossTagsForWord } from './tagService';
import {
  createEmptyGameStats,
  loadGameStats,
  mergeGameStats,
  replaceGameStats,
  resetGameStats,
} from './gameEngine';
import {
  loadSettings,
  resetSettingsToDefaults,
  saveSettings,
} from './settingsStore';
import { getSupabaseClient } from './supabaseClient';
import {
  clearAllSyncMeta,
  clearPushedDirtyMarkers,
  getPendingSyncSnapshot,
  runWithRemoteSyncGuard,
} from './syncTracker';

const PAGE_SIZE = 1000;
const UPSERT_CHUNK = 200;

export interface RemoteWordStateRow {
  user_id: string;
  word_id: string;
  word: string;
  rank: number;
  ipa: string;
  ipa_uk: string;
  pos: string;
  topic: string;
  topics: string[] | string;
  vi_meaning: string;
  en_definition: string;
  example_en: string;
  example_vi: string;
  mnemonic: string;
  image_query: string;
  image_url: string | null;
  image_source: string | null;
  image_variant_index: number | null;
  audio_url_us: string | null;
  audio_url_uk: string | null;
  source: string;
  is_enriched: number;
  enriched_at: number | null;
  status: string;
  interval: number;
  ease_factor: number;
  repetitions: number;
  lapses: number;
  next_review_date: number;
  last_reviewed_at: number | null;
  updated_at: number;
}

interface RemoteCustomTopicRow {
  user_id: string;
  id: string;
  name: string;
  color: string;
  description: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

interface RemoteDailyLogRow {
  user_id: string;
  date: string;
  new_studied: number;
  reviewed: number;
  again_count: number;
  hard_count: number;
  good_count: number;
  easy_count: number;
  updated_at: number;
}

interface RemoteReviewEventRow {
  user_id: string;
  word_id: string;
  timestamp: number;
  word: string;
  topic: string;
  rating: string;
  was_new: number;
  date: string;
}

interface RemoteProfileRow {
  user_id: string;
  display_name: string;
  settings: Partial<AppSettings>;
  custom_avatar: string | null;
  game_stats: Partial<GameStatsStore> | null;
  deleted_topic_ids: string[] | null;
  sync_api_keys: boolean;
  api_keys: Record<string, string> | null;
  updated_at: number;
}

const VALID_COLORS = new Set<TagColorKey>([
  'sky',
  'teal',
  'emerald',
  'amber',
  'rose',
  'indigo',
  'orange',
  'slate',
]);

export function buildCloudSettingsPayload(
  settings: AppSettings,
  lastSyncedBgPreset?: string
): Partial<AppSettings> {
  const safeBgPreset: BgPreset =
    settings.bgPreset === 'custom-image'
      ? (lastSyncedBgPreset && lastSyncedBgPreset !== 'custom-image'
          ? (lastSyncedBgPreset as BgPreset)
          : 'default')
      : settings.bgPreset;

  return {
    dailyNewLimit: settings.dailyNewLimit,
    dailyReviewLimit: settings.dailyReviewLimit,
    accent: settings.accent,
    speechRate: settings.speechRate,
    autoPlayAudio: settings.autoPlayAudio,
    theme: settings.theme,
    bgPreset: safeBgPreset,
    customBgColor: settings.customBgColor,
    bgOverlayOpacity: settings.bgOverlayOpacity,
    hasCustomAvatar: settings.hasCustomAvatar,
    avatarShape: settings.avatarShape,
    aiProvider: settings.aiProvider,
    geminiModel: settings.geminiModel,
    openaiBaseUrl: settings.openaiBaseUrl,
    openaiModel: settings.openaiModel,
    syncApiKeys: settings.syncApiKeys,
  };
}

export function applyCloudSettingsToLocal(
  local: AppSettings,
  remoteSettings: Partial<AppSettings> | null | undefined,
  syncApiKeys: boolean,
  remoteApiKeys: Record<string, string> | null | undefined
): AppSettings {
  const safeRemote = remoteSettings && typeof remoteSettings === 'object' ? remoteSettings : {};
  const preserveLocalCustomBg = local.bgPreset === 'custom-image' && local.hasCustomBgImage;

  const merged: AppSettings = {
    ...local,
    ...(safeRemote.dailyNewLimit !== undefined ? { dailyNewLimit: Number(safeRemote.dailyNewLimit) || local.dailyNewLimit } : {}),
    ...(safeRemote.dailyReviewLimit !== undefined ? { dailyReviewLimit: Number(safeRemote.dailyReviewLimit) || local.dailyReviewLimit } : {}),
    ...(safeRemote.accent === 'US' || safeRemote.accent === 'UK' ? { accent: safeRemote.accent } : {}),
    ...(safeRemote.speechRate === 0.75 || safeRemote.speechRate === 1 ? { speechRate: safeRemote.speechRate } : {}),
    ...(typeof safeRemote.autoPlayAudio === 'boolean' ? { autoPlayAudio: safeRemote.autoPlayAudio } : {}),
    ...(safeRemote.theme === 'light' || safeRemote.theme === 'dark' ? { theme: safeRemote.theme } : {}),
    ...(safeRemote.customBgColor && /^#[0-9a-fA-F]{6}$/.test(safeRemote.customBgColor)
      ? { customBgColor: safeRemote.customBgColor }
      : {}),
    ...(typeof safeRemote.hasCustomAvatar === 'boolean' ? { hasCustomAvatar: safeRemote.hasCustomAvatar } : {}),
    ...(safeRemote.avatarShape === 'circle' || safeRemote.avatarShape === 'rounded'
      ? { avatarShape: safeRemote.avatarShape }
      : {}),
    ...(safeRemote.aiProvider === 'gemini' || safeRemote.aiProvider === 'openai-compatible'
      ? { aiProvider: safeRemote.aiProvider }
      : {}),
    ...(typeof safeRemote.geminiModel === 'string' && safeRemote.geminiModel.trim()
      ? { geminiModel: safeRemote.geminiModel }
      : {}),
    ...(typeof safeRemote.openaiBaseUrl === 'string' && safeRemote.openaiBaseUrl.trim()
      ? { openaiBaseUrl: safeRemote.openaiBaseUrl }
      : {}),
    ...(typeof safeRemote.openaiModel === 'string' && safeRemote.openaiModel.trim()
      ? { openaiModel: safeRemote.openaiModel }
      : {}),
    syncApiKeys,
    // Always preserve device-local uploaded background image state
    hasCustomBgImage: local.hasCustomBgImage,
    bgPreset: preserveLocalCustomBg
      ? 'custom-image'
      : safeRemote.bgPreset && safeRemote.bgPreset !== 'custom-image'
        ? safeRemote.bgPreset
        : local.bgPreset === 'custom-image'
          ? 'default'
          : local.bgPreset,
    bgOverlayOpacity: preserveLocalCustomBg
      ? local.bgOverlayOpacity
      : safeRemote.bgOverlayOpacity !== undefined
        ? Math.max(0, Math.min(85, Number(safeRemote.bgOverlayOpacity)))
        : local.bgOverlayOpacity,
  };

  if (syncApiKeys && remoteApiKeys && typeof remoteApiKeys === 'object') {
    merged.geminiApiKey =
      typeof remoteApiKeys.geminiApiKey === 'string' && remoteApiKeys.geminiApiKey
        ? remoteApiKeys.geminiApiKey
        : local.geminiApiKey;
    merged.openaiApiKey =
      typeof remoteApiKeys.openaiApiKey === 'string' && remoteApiKeys.openaiApiKey
        ? remoteApiKeys.openaiApiKey
        : local.openaiApiKey;
    merged.pexelsApiKey =
      typeof remoteApiKeys.pexelsApiKey === 'string' && remoteApiKeys.pexelsApiKey
        ? remoteApiKeys.pexelsApiKey
        : local.pexelsApiKey;
    merged.unsplashAccessKey =
      typeof remoteApiKeys.unsplashAccessKey === 'string' && remoteApiKeys.unsplashAccessKey
        ? remoteApiKeys.unsplashAccessKey
        : local.unsplashAccessKey;
  }

  return merged;
}

export function mergeDailyLog(local: DailyLog | undefined, remote: DailyLog): DailyLog {
  if (!local) return { ...remote };
  return {
    date: remote.date,
    newStudied: Math.max(local.newStudied || 0, remote.newStudied || 0),
    reviewed: Math.max(local.reviewed || 0, remote.reviewed || 0),
    againCount: Math.max(local.againCount || 0, remote.againCount || 0),
    hardCount: Math.max(local.hardCount || 0, remote.hardCount || 0),
    goodCount: Math.max(local.goodCount || 0, remote.goodCount || 0),
    easyCount: Math.max(local.easyCount || 0, remote.easyCount || 0),
  };
}

function parseRemoteTopics(raw: string[] | string, fallbackTopic: string): TopicTag[] {
  if (Array.isArray(raw)) {
    return normalizeCardTopics(raw, fallbackTopic);
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return normalizeCardTopics(parsed, fallbackTopic);
    } catch {
      return normalizeCardTopics([raw], fallbackTopic);
    }
  }
  return normalizeCardTopics(undefined, fallbackTopic);
}

export function mergeWordState(
  local: VocabCard | undefined,
  remote: RemoteWordStateRow,
  deletedTopicSet: Set<string>,
  unionTags = false
): VocabCard {
  const remoteTopics = parseRemoteTopics(remote.topics, remote.topic).filter(
    (t) => !deletedTopicSet.has(t)
  );
  const cleanRemoteTopics = normalizeCardTopics(remoteTopics);

  if (!local) {
    return {
      id: remote.word_id,
      word: remote.word.trim().toLowerCase(),
      rank: Number(remote.rank) || 0,
      ipa: remote.ipa || '',
      ipaUk: remote.ipa_uk || remote.ipa || '',
      pos: remote.pos || '',
      topic: cleanRemoteTopics[0],
      topics: cleanRemoteTopics,
      viMeaning: remote.vi_meaning || '',
      enDefinition: remote.en_definition || '',
      exampleEn: remote.example_en || '',
      exampleVi: remote.example_vi || '',
      mnemonic: remote.mnemonic || '',
      imageQuery: remote.image_query || '',
      imageUrl: remote.image_url || undefined,
      imageSource: (remote.image_source as ImageSource) || undefined,
      imageVariantIndex: remote.image_variant_index ?? undefined,
      audioUrlUs: remote.audio_url_us || undefined,
      audioUrlUk: remote.audio_url_uk || undefined,
      source: (remote.source as VocabSource) || 'custom',
      isEnriched: remote.is_enriched ? 1 : 0,
      enrichedAt: remote.enriched_at ?? undefined,
      status: (remote.status as CardStatus) || 'new',
      interval: Number(remote.interval) || 0,
      easeFactor: Math.max(1.3, Number(remote.ease_factor) || 2.5),
      repetitions: Number(remote.repetitions) || 0,
      lapses: Number(remote.lapses) || 0,
      nextReviewDate: Number(remote.next_review_date) || 0,
      lastReviewedAt: remote.last_reviewed_at ?? undefined,
      updatedAt: Number(remote.updated_at) || 0,
    };
  }

  const localUpdatedAt = Number(local.updatedAt || local.lastReviewedAt || 0);
  const remoteUpdatedAt = Number(remote.updated_at || 0);
  const remoteWins = remoteUpdatedAt >= localUpdatedAt;

  const localTopics = getCardTopics(local).filter((t) => !deletedTopicSet.has(t));
  let mergedTopics: TopicTag[];
  if (unionTags) {
    mergedTopics = remoteWins
      ? normalizeCardTopics([...cleanRemoteTopics, ...localTopics])
      : normalizeCardTopics([...localTopics, ...cleanRemoteTopics]);
  } else {
    mergedTopics = remoteWins
      ? normalizeCardTopics(cleanRemoteTopics)
      : normalizeCardTopics(localTopics);
  }

  const winnerContent = remoteWins
    ? {
        ipa: remote.ipa || local.ipa,
        ipaUk: remote.ipa_uk || local.ipaUk,
        pos: remote.pos || local.pos,
        viMeaning: remote.vi_meaning || local.viMeaning,
        enDefinition: remote.en_definition || local.enDefinition,
        exampleEn: remote.example_en || local.exampleEn,
        exampleVi: remote.example_vi || local.exampleVi,
        mnemonic: remote.mnemonic || local.mnemonic,
        imageQuery: remote.image_query || local.imageQuery,
        isEnriched: (remote.is_enriched || local.isEnriched ? 1 : 0) as 0 | 1,
        enrichedAt: remote.enriched_at ?? local.enrichedAt ?? undefined,
      }
    : {
        ipa: local.ipa || remote.ipa,
        ipaUk: local.ipaUk || remote.ipa_uk,
        pos: local.pos || remote.pos,
        viMeaning: local.viMeaning || remote.vi_meaning,
        enDefinition: local.enDefinition || remote.en_definition,
        exampleEn: local.exampleEn || remote.example_en,
        exampleVi: local.exampleVi || remote.example_vi,
        mnemonic: local.mnemonic || remote.mnemonic,
        imageQuery: local.imageQuery || remote.image_query,
        isEnriched: (local.isEnriched || remote.is_enriched ? 1 : 0) as 0 | 1,
        enrichedAt: local.enrichedAt ?? remote.enriched_at ?? undefined,
      };

  const progress = remoteWins
    ? {
        status: (remote.status as CardStatus) || 'new',
        interval: Number(remote.interval) || 0,
        easeFactor: Math.max(1.3, Number(remote.ease_factor) || 2.5),
        repetitions: Number(remote.repetitions) || 0,
        lapses: Number(remote.lapses) || 0,
        nextReviewDate: Number(remote.next_review_date) || 0,
        lastReviewedAt: remote.last_reviewed_at ?? undefined,
      }
    : {
        status: local.status,
        interval: local.interval,
        easeFactor: local.easeFactor,
        repetitions: local.repetitions,
        lapses: local.lapses,
        nextReviewDate: local.nextReviewDate,
        lastReviewedAt: local.lastReviewedAt,
      };

  return {
    ...local,
    ...winnerContent,
    ...progress,
    topic: mergedTopics[0],
    topics: mergedTopics,
    imageUrl: (remoteWins ? remote.image_url : local.imageUrl) || local.imageUrl || remote.image_url || undefined,
    imageSource:
      ((remoteWins ? remote.image_source : local.imageSource) as ImageSource) ||
      local.imageSource ||
      (remote.image_source as ImageSource) ||
      undefined,
    imageVariantIndex:
      (remoteWins ? remote.image_variant_index : local.imageVariantIndex) ??
      local.imageVariantIndex ??
      remote.image_variant_index ??
      undefined,
    audioUrlUs: local.audioUrlUs || remote.audio_url_us || undefined,
    audioUrlUk: local.audioUrlUk || remote.audio_url_uk || undefined,
    updatedAt: Math.max(localUpdatedAt, remoteUpdatedAt),
  };
}

function cardToRemoteRow(userId: string, card: VocabCard): RemoteWordStateRow {
  const topics = getCardTopics(card);
  return {
    user_id: userId,
    word_id: card.id,
    word: card.word,
    rank: Number(card.rank) || 0,
    ipa: card.ipa || '',
    ipa_uk: card.ipaUk || card.ipa || '',
    pos: card.pos || '',
    topic: topics[0],
    topics,
    vi_meaning: card.viMeaning || '',
    en_definition: card.enDefinition || '',
    example_en: card.exampleEn || '',
    example_vi: card.exampleVi || '',
    mnemonic: card.mnemonic || '',
    image_query: card.imageQuery || '',
    image_url: card.imageUrl || null,
    image_source: card.imageSource || null,
    image_variant_index: card.imageVariantIndex ?? null,
    audio_url_us: card.audioUrlUs || null,
    audio_url_uk: card.audioUrlUk || null,
    source: card.source || 'pdf-v2',
    is_enriched: card.isEnriched ? 1 : 0,
    enriched_at: card.enrichedAt ?? null,
    status: card.status || 'new',
    interval: Number(card.interval) || 0,
    ease_factor: Math.max(1.3, Number(card.easeFactor) || 2.5),
    repetitions: Number(card.repetitions) || 0,
    lapses: Number(card.lapses) || 0,
    next_review_date: Number(card.nextReviewDate) || 0,
    last_reviewed_at: card.lastReviewedAt ?? null,
    updated_at: Number(card.updatedAt || card.lastReviewedAt || Date.now()),
  };
}

function isLocallyModifiedWord(w: VocabCard): boolean {
  if (w.status !== 'new') return true;
  if (w.source === 'custom') return true;
  if (w.updatedAt || w.lastReviewedAt) return true;
  if (w.imageUrl || w.audioUrlUs || w.audioUrlUk) return true;
  const currentTopics = getCardTopics(w);
  const autoTopics = getAutoCrossTagsForWord(w.word, currentTopics[0]);
  if (currentTopics.length !== autoTopics.length) return true;
  for (let i = 0; i < currentTopics.length; i++) {
    if (currentTopics[i] !== autoTopics[i]) return true;
  }
  return false;
}

export async function inspectLocalDataForMigration(): Promise<LocalDataSummary> {
  const [words, customTopicsCount, dailyLogsCount, reviewEventsCount] = await Promise.all([
    db.words.toArray(),
    db.customTopics.count(),
    db.dailyLogs.count(),
    db.reviewEvents.count(),
  ]);
  const touchedWords = words.filter(isLocallyModifiedWord).length;
  const gameStats = loadGameStats();
  return {
    touchedWords,
    customTopics: customTopicsCount,
    dailyLogs: dailyLogsCount,
    reviewEvents: reviewEventsCount,
    gamesPlayed: gameStats.totalGamesPlayed,
  };
}

export function hasMeaningfulLocalData(summary: LocalDataSummary): boolean {
  return (
    summary.touchedWords > 0 ||
    summary.customTopics > 0 ||
    summary.dailyLogs > 0 ||
    summary.reviewEvents > 0 ||
    summary.gamesPlayed > 0
  );
}

export async function resetLocalAccountData(): Promise<void> {
  await runWithRemoteSyncGuard(async () => {
    await db.transaction('rw', db.words, db.customTopics, db.dailyLogs, db.reviewEvents, async () => {
      await db.words.clear();
      await db.customTopics.clear();
      await db.dailyLogs.clear();
      await db.reviewEvents.clear();
    });
    await clearCustomAppAvatar();
    await clearAllSyncMeta();
    resetGameStats();
    resetSettingsToDefaults(false);
    await ensureDatabaseSeeded(() => {}, true);
  });
}

function formatSupabaseError(err: unknown): string {
  const obj = err as { code?: string; message?: string; status?: number };
  const msg = String(obj?.message || err || 'Lỗi không xác định');
  const code = String(obj?.code || '');

  if (code === '42P01' || code === 'PGRST205' || msg.includes('Could not find the table')) {
    return 'Cơ sở dữ liệu Supabase chưa có bảng đồng bộ. Hãy chạy file supabase/schema.sql trong SQL Editor.';
  }
  if (msg.toLowerCase().includes('failed to fetch') || msg.toLowerCase().includes('networkerror')) {
    return 'Không kết nối được tới máy chủ Supabase (mất mạng hoặc sai URL).';
  }
  if (code === '42501' || msg.toLowerCase().includes('permission denied for table')) {
    return 'Thiếu quyền truy cập bảng trên Supabase (42501). Hãy chạy lại file supabase/schema.sql (có lệnh GRANT cho role authenticated) trong SQL Editor.';
  }
  if (code === 'PGRST301' || msg.toLowerCase().includes('jwt expired') || obj?.status === 401) {
    return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  }
  return msg;
}

async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return all;
}

async function upsertInChunks(
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || rows.length === 0) return;
  for (let i = 0; i < rows.length; i += UPSERT_CHUNK) {
    const chunk = rows.slice(i, i + UPSERT_CHUNK);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict });
    if (error) throw error;
  }
}

export interface SyncRunResult {
  syncedAt: number;
  pushedWords: number;
  pulledWords: number;
}

let inFlightSync: Promise<SyncRunResult> | null = null;

async function performSync(
  userId: string,
  displayNameFallback: string,
  mode: 'normal' | 'merge' | 'cloud-only' | 'push-only'
): Promise<SyncRunResult> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Chưa cấu hình Supabase URL & Key.');
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Thiết bị đang Offline.');
  }

  const now = Date.now();
  const snap = await getPendingSyncSnapshot();
  const isFreshCloudPull = mode === 'cloud-only' || snap.lastUserId !== userId;

  // 1. Pull Profile (unless push-only)
  let remoteProfile: RemoteProfileRow | null = null;
  if (mode !== 'push-only') {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    remoteProfile = (data as RemoteProfileRow | null) || null;
  }

  const deletedTopicSet = new Set<string>([
    ...snap.deletedTopicIds,
    ...(remoteProfile?.deleted_topic_ids || []),
  ]);

  let pulledWordsCount = 0;
  let pushedWordsCount = 0;
  let maxPulledEventTs = snap.lastPulledEventTs;
  let maxPushedEventTs = snap.lastPushedEventTs;

  // 2. Pull & Apply Remote Data (normal, merge, cloud-only)
  let remoteTopics: RemoteCustomTopicRow[] = [];
  let remoteWords: RemoteWordStateRow[] = [];
  let remoteLogs: RemoteDailyLogRow[] = [];
  let remoteEvents: RemoteReviewEventRow[] = [];

  if (mode !== 'push-only') {
    [remoteTopics, remoteWords, remoteLogs, remoteEvents] = await Promise.all([
      fetchAllRows<RemoteCustomTopicRow>((from, to) =>
        supabase.from('user_custom_topics').select('*').eq('user_id', userId).range(from, to)
      ),
      fetchAllRows<RemoteWordStateRow>((from, to) => {
        const q = supabase.from('user_word_states').select('*').eq('user_id', userId);
        return (isFreshCloudPull || mode === 'merge' || snap.lastSyncedAt === 0
          ? q
          : q.gt('updated_at', Math.max(0, snap.lastSyncedAt - 5000))
        ).range(from, to);
      }),
      fetchAllRows<RemoteDailyLogRow>((from, to) =>
        supabase.from('user_daily_logs').select('*').eq('user_id', userId).range(from, to)
      ),
      fetchAllRows<RemoteReviewEventRow>((from, to) => {
        const q = supabase
          .from('user_review_events')
          .select('*')
          .eq('user_id', userId)
          .order('timestamp', { ascending: true });
        return (isFreshCloudPull || mode === 'merge' || snap.lastPulledEventTs === 0
          ? q
          : q.gt('timestamp', snap.lastPulledEventTs)
        ).range(from, to);
      }),
    ]);

    for (const rt of remoteTopics) {
      if (rt.deleted_at) deletedTopicSet.add(rt.id);
    }

    await runWithRemoteSyncGuard(async () => {
      if (mode === 'cloud-only') {
        await db.transaction('rw', db.words, db.customTopics, db.dailyLogs, db.reviewEvents, async () => {
          await db.words.clear();
          await db.customTopics.clear();
          await db.dailyLogs.clear();
          await db.reviewEvents.clear();
        });
        await ensureDatabaseSeeded(() => {}, true);
        await clearCustomAppAvatar();
        resetGameStats();
        resetSettingsToDefaults(true);
      }

      // Apply custom topics first
      const existingTopics = await db.customTopics.toArray();
      const topicById = new Map(existingTopics.map((t) => [t.id, t]));
      const topicByNameLower = new Map(existingTopics.map((t) => [t.name.trim().toLowerCase(), t]));
      const topicsToPut: CustomTopicTag[] = [];
      const topicsToDelete: string[] = [];
      const idRemap = new Map<string, string>();

      for (const rt of remoteTopics) {
        if (rt.deleted_at || deletedTopicSet.has(rt.id)) {
          if (topicById.has(rt.id)) topicsToDelete.push(rt.id);
          continue;
        }
        const local = topicById.get(rt.id);
        const nameClash = topicByNameLower.get(rt.name.trim().toLowerCase());
        if (nameClash && nameClash.id !== rt.id) {
          // Remote canonical ID wins on name collision to satisfy Dexie &name unique index
          topicsToDelete.push(nameClash.id);
          idRemap.set(nameClash.id, rt.id);
          topicByNameLower.delete(nameClash.name.trim().toLowerCase());
        }
        const remoteUpdated = Number(rt.updated_at) || 0;
        const localUpdated = Number(local?.updatedAt || local?.createdAt || 0);
        if (!local || mode === 'cloud-only' || remoteUpdated >= localUpdated) {
          topicsToPut.push({
            id: rt.id,
            name: rt.name,
            color: VALID_COLORS.has(rt.color as TagColorKey) ? (rt.color as TagColorKey) : 'sky',
            description: rt.description || undefined,
            createdAt: Number(rt.created_at) || Date.now(),
            updatedAt: remoteUpdated || Date.now(),
          });
        }
      }

      for (const delId of deletedTopicSet) {
        if (topicById.has(delId)) topicsToDelete.push(delId);
      }

      await db.transaction('rw', db.customTopics, db.words, async () => {
        if (topicsToDelete.length > 0) {
          await db.customTopics.bulkDelete(Array.from(new Set(topicsToDelete)));
        }
        if (topicsToPut.length > 0) {
          await db.customTopics.bulkPut(topicsToPut);
        }

        // Strip deleted custom topic IDs or apply remaps on affected local words
        const remapList = Array.from(idRemap.entries());
        if (deletedTopicSet.size > 0 || remapList.length > 0) {
          const allLocalWords = await db.words.toArray();
          const fixedWords: VocabCard[] = [];
          for (const w of allLocalWords) {
            const orig = getCardTopics(w);
            const cleaned = orig
              .map((t) => idRemap.get(t) || t)
              .filter((t) => !deletedTopicSet.has(t));
            const next = normalizeCardTopics(cleaned);
            const changed =
              next.length !== orig.length || next.some((val, i) => val !== orig[i]);
            if (changed) {
              fixedWords.push({ ...w, topics: next, topic: next[0] });
            }
          }
          if (fixedWords.length > 0) {
            await db.words.bulkPut(fixedWords);
          }
        }
      });

      // Apply remote word states
      if (remoteWords.length > 0) {
        const localMatches = await db.words.bulkGet(remoteWords.map((r) => r.word_id));
        const wordsToPut: VocabCard[] = [];
        for (let i = 0; i < remoteWords.length; i++) {
          const rw = remoteWords[i];
          const merged = mergeWordState(localMatches[i], rw, deletedTopicSet, mode === 'merge');
          wordsToPut.push(merged);
        }
        await db.words.bulkPut(wordsToPut);
        pulledWordsCount = wordsToPut.length;
      }

      // Apply daily logs (Math.max per date)
      if (remoteLogs.length > 0) {
        const existingLogs = await db.dailyLogs.bulkGet(remoteLogs.map((l) => l.date));
        const logsToPut: DailyLog[] = remoteLogs.map((rl, i) =>
          mergeDailyLog(existingLogs[i], {
            date: rl.date,
            newStudied: Number(rl.new_studied) || 0,
            reviewed: Number(rl.reviewed) || 0,
            againCount: Number(rl.again_count) || 0,
            hardCount: Number(rl.hard_count) || 0,
            goodCount: Number(rl.good_count) || 0,
            easyCount: Number(rl.easy_count) || 0,
          })
        );
        await db.dailyLogs.bulkPut(logsToPut);
      }

      // Apply review events (dedup by wordId|timestamp)
      if (remoteEvents.length > 0) {
        const existingEvents = await db.reviewEvents.toArray();
        const existingKeys = new Set(existingEvents.map((e) => `${e.wordId}|${e.timestamp}`));
        const newEvents: ReviewEvent[] = [];
        for (const re of remoteEvents) {
          const ts = Number(re.timestamp) || 0;
          if (ts > maxPulledEventTs) maxPulledEventTs = ts;
          const k = `${re.word_id}|${ts}`;
          if (existingKeys.has(k)) continue;
          existingKeys.add(k);
          newEvents.push({
            wordId: re.word_id,
            word: re.word,
            topic: re.topic,
            rating: (re.rating as SrsRating) || 'good',
            wasNew: re.was_new ? 1 : 0,
            date: re.date,
            timestamp: ts,
          });
        }
        if (newEvents.length > 0) {
          await db.reviewEvents.bulkAdd(newEvents);
        }
      }

      // Apply profile settings, avatar, and game stats
      if (remoteProfile) {
        const localSettings = loadSettings();
        const shouldUseRemoteProfile =
          mode === 'cloud-only' ||
          !snap.dirtyProfile ||
          Number(remoteProfile.updated_at || 0) >= now - 1000;

        if (shouldUseRemoteProfile) {
          const effectiveSyncApiKeys =
            mode === 'cloud-only'
              ? Boolean(remoteProfile.sync_api_keys)
              : snap.dirtyProfile
                ? localSettings.syncApiKeys
                : Boolean(remoteProfile.sync_api_keys);

          const nextSettings = applyCloudSettingsToLocal(
            localSettings,
            remoteProfile.settings,
            effectiveSyncApiKeys,
            remoteProfile.api_keys
          );
          saveSettings(nextSettings);

          if (remoteProfile.custom_avatar && remoteProfile.custom_avatar.startsWith('data:image/')) {
            await saveCustomAppAvatar(remoteProfile.custom_avatar);
          } else if (mode === 'cloud-only' || !remoteProfile.custom_avatar) {
            if (remoteProfile.settings && remoteProfile.settings.hasCustomAvatar === false) {
              await clearCustomAppAvatar();
            }
          }
        }

        const mergedStats =
          mode === 'cloud-only'
            ? mergeGameStats(createEmptyGameStats(), remoteProfile.game_stats)
            : mergeGameStats(loadGameStats(), remoteProfile.game_stats);
        replaceGameStats(mergedStats);
      }
    });
  }

  // 3. Push Local Changes (normal, merge, push-only)
  const localSettings = loadSettings();
  let pushedWordIds: string[] = [];
  let pushedTopicIds: string[] = [];
  let pushedLogDates: string[] = [];
  let pushedEvents = false;
  let pushedProfile = false;
  let nextLastSyncedBgPreset = snap.lastSyncedBgPreset || (localSettings.bgPreset !== 'custom-image' ? localSettings.bgPreset : 'default');

  if (mode !== 'cloud-only') {
    // 3a. Words
    if (mode === 'merge') {
      const allLocalWords = await db.words.toArray();
      const modified = allLocalWords.filter(isLocallyModifiedWord);
      const rows = modified.map((w) => cardToRemoteRow(userId, w));
      await upsertInChunks('user_word_states', rows as unknown as Record<string, unknown>[], 'user_id,word_id');
      pushedWordsCount = rows.length;
      pushedWordIds = snap.dirtyWordIds;
    } else if (snap.dirtyWordIds.length > 0) {
      const dirtyCards = (await db.words.bulkGet(snap.dirtyWordIds)).filter(
        (c): c is VocabCard => Boolean(c)
      );
      if (dirtyCards.length > 0) {
        const rows = dirtyCards.map((w) => cardToRemoteRow(userId, w));
        await upsertInChunks('user_word_states', rows as unknown as Record<string, unknown>[], 'user_id,word_id');
        pushedWordsCount = rows.length;
      }
      pushedWordIds = snap.dirtyWordIds;
    }

    // 3b. Custom Topics (active + soft-deleted tombstones)
    const topicRowsToPush: RemoteCustomTopicRow[] = [];
    if (mode === 'merge') {
      const allTopics = await db.customTopics.toArray();
      for (const ct of allTopics) {
        if (deletedTopicSet.has(ct.id)) continue;
        topicRowsToPush.push({
          user_id: userId,
          id: ct.id,
          name: ct.name,
          color: ct.color,
          description: ct.description || null,
          created_at: ct.createdAt,
          updated_at: ct.updatedAt || ct.createdAt,
          deleted_at: null,
        });
      }
      pushedTopicIds = snap.dirtyTopicIds;
    } else if (snap.dirtyTopicIds.length > 0) {
      const dirtyTopics = (await db.customTopics.bulkGet(snap.dirtyTopicIds)).filter(
        (t): t is CustomTopicTag => Boolean(t)
      );
      for (const ct of dirtyTopics) {
        topicRowsToPush.push({
          user_id: userId,
          id: ct.id,
          name: ct.name,
          color: ct.color,
          description: ct.description || null,
          created_at: ct.createdAt,
          updated_at: ct.updatedAt || ct.createdAt,
          deleted_at: null,
        });
      }
      pushedTopicIds = snap.dirtyTopicIds;
    }

    for (const delId of snap.deletedTopicIds) {
      const remoteMatch = remoteTopics.find((r) => r.id === delId);
      topicRowsToPush.push({
        user_id: userId,
        id: delId,
        name: remoteMatch?.name || delId,
        color: remoteMatch?.color || 'slate',
        description: remoteMatch?.description || null,
        created_at: remoteMatch?.created_at || now,
        updated_at: now,
        deleted_at: remoteMatch?.deleted_at || now,
      });
    }

    if (topicRowsToPush.length > 0) {
      await upsertInChunks('user_custom_topics', topicRowsToPush as unknown as Record<string, unknown>[], 'user_id,id');
    }

    // 3c. Daily Logs
    if (mode === 'merge') {
      const allLogs = await db.dailyLogs.toArray();
      if (allLogs.length > 0) {
        const logRows: RemoteDailyLogRow[] = allLogs.map((l) => ({
          user_id: userId,
          date: l.date,
          new_studied: l.newStudied,
          reviewed: l.reviewed,
          again_count: l.againCount,
          hard_count: l.hardCount,
          good_count: l.goodCount,
          easy_count: l.easyCount,
          updated_at: now,
        }));
        await upsertInChunks('user_daily_logs', logRows as unknown as Record<string, unknown>[], 'user_id,date');
      }
      pushedLogDates = snap.dirtyLogDates;
    } else if (snap.dirtyLogDates.length > 0) {
      const dirtyLogs = (await db.dailyLogs.bulkGet(snap.dirtyLogDates)).filter(
        (l): l is DailyLog => Boolean(l)
      );
      if (dirtyLogs.length > 0) {
        const logRows: RemoteDailyLogRow[] = dirtyLogs.map((l) => ({
          user_id: userId,
          date: l.date,
          new_studied: l.newStudied,
          reviewed: l.reviewed,
          again_count: l.againCount,
          hard_count: l.hardCount,
          good_count: l.goodCount,
          easy_count: l.easyCount,
          updated_at: now,
        }));
        await upsertInChunks('user_daily_logs', logRows as unknown as Record<string, unknown>[], 'user_id,date');
      }
      pushedLogDates = snap.dirtyLogDates;
    }

    // 3d. Review Events
    if (mode === 'merge' || snap.dirtyEvents) {
      const eventsQuery =
        mode === 'merge' || snap.lastPushedEventTs === 0
          ? db.reviewEvents.toArray()
          : db.reviewEvents.where('timestamp').above(snap.lastPushedEventTs).toArray();
      const eventsToPush = await eventsQuery;
      if (eventsToPush.length > 0) {
        const eventRows: RemoteReviewEventRow[] = eventsToPush.map((ev) => {
          if (ev.timestamp > maxPushedEventTs) maxPushedEventTs = ev.timestamp;
          return {
            user_id: userId,
            word_id: ev.wordId,
            timestamp: ev.timestamp,
            word: ev.word,
            topic: ev.topic,
            rating: ev.rating,
            was_new: ev.wasNew ? 1 : 0,
            date: ev.date,
          };
        });
        await upsertInChunks(
          'user_review_events',
          eventRows as unknown as Record<string, unknown>[],
          'user_id,word_id,timestamp'
        );
      }
      pushedEvents = true;
    }

    // 3e. Profile (always push on merge, when dirty, when no remote profile yet, or when wiping opt-out API keys)
    const mustWipeRemoteKeys =
      !localSettings.syncApiKeys &&
      Boolean(remoteProfile?.sync_api_keys || (remoteProfile?.api_keys && Object.keys(remoteProfile.api_keys).length > 0));

    if (mode === 'merge' || !remoteProfile || snap.dirtyProfile || mustWipeRemoteKeys) {
      const customAvatar = await loadCustomAppAvatar();
      const cloudSettings = buildCloudSettingsPayload(localSettings, nextLastSyncedBgPreset);
      if (cloudSettings.bgPreset && cloudSettings.bgPreset !== 'custom-image') {
        nextLastSyncedBgPreset = cloudSettings.bgPreset;
      }

      const apiKeysPayload: Record<string, string> = localSettings.syncApiKeys
        ? {
            geminiApiKey: localSettings.geminiApiKey || '',
            openaiApiKey: localSettings.openaiApiKey || '',
            pexelsApiKey: localSettings.pexelsApiKey || '',
            unsplashAccessKey: localSettings.unsplashAccessKey || '',
          }
        : {};

      const profileRow: RemoteProfileRow = {
        user_id: userId,
        display_name: displayNameFallback || remoteProfile?.display_name || '',
        settings: cloudSettings,
        custom_avatar: customAvatar || null,
        game_stats: loadGameStats(),
        deleted_topic_ids: Array.from(deletedTopicSet),
        sync_api_keys: localSettings.syncApiKeys,
        api_keys: apiKeysPayload,
        updated_at: now,
      };
      const { error } = await supabase.from('user_profiles').upsert(profileRow, { onConflict: 'user_id' });
      if (error) throw error;
      pushedProfile = true;
    }
  } else if (remoteProfile?.settings?.bgPreset && remoteProfile.settings.bgPreset !== 'custom-image') {
    nextLastSyncedBgPreset = remoteProfile.settings.bgPreset;
  }

  await clearPushedDirtyMarkers({
    wordIds: pushedWordIds,
    topicIds: pushedTopicIds,
    logDates: pushedLogDates,
    events: pushedEvents,
    profile: pushedProfile,
    deletedTopicIdsMerged: Array.from(deletedTopicSet),
    lastSyncedAt: now,
    lastUserId: userId,
    lastPushedEventTs: maxPushedEventTs,
    lastPulledEventTs: maxPulledEventTs,
    lastSyncedBgPreset: nextLastSyncedBgPreset,
  });

  return { syncedAt: now, pushedWords: pushedWordsCount, pulledWords: pulledWordsCount };
}

export async function syncWithCloud(
  userId: string,
  displayNameFallback = '',
  options?: { mode?: 'normal' | 'merge' | 'cloud-only' | 'push-only' }
): Promise<SyncRunResult> {
  const mode = options?.mode || 'normal';
  if (inFlightSync) {
    if (mode === 'normal') return inFlightSync;
    await inFlightSync.catch(() => {});
  }

  const run = performSync(userId, displayNameFallback, mode).catch((err) => {
    throw new Error(formatSupabaseError(err));
  });
  inFlightSync = run;
  try {
    return await run;
  } finally {
    if (inFlightSync === run) inFlightSync = null;
  }
}

export async function pushProfileDisplayName(userId: string, displayName: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase
    .from('user_profiles')
    .update({ display_name: displayName, updated_at: Date.now() })
    .eq('user_id', userId);
  if (error) {
    // Profile row might not exist yet; create it via normal sync
    await syncWithCloud(userId, displayName, { mode: 'push-only' });
  }
}
