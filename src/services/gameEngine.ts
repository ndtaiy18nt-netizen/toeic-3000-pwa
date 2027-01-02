import { db } from '../db/database';
import type {
  DailyLog,
  GameConfig,
  GameModeStats,
  GameResultSummary,
  GameStatsStore,
  GameType,
  VocabCard,
} from '../types/vocab';
import { cardHasTopic, cardIsHealthcare, getCardTopics } from '../utils/topicTags';
import { getTodayDateKey } from './srsEngine';
import {
  isApplyingRemoteSync,
  markDailyLogDirty,
  markProfileDirty,
  markReviewEventsDirty,
  markWordsDirty,
} from './syncTracker';

const GAME_STATS_KEY = 'toeic3000_game_stats_v1';
export const GAME_STATS_CHANGED_EVENT = 'toeic3000:game-stats-changed';

const GAME_TYPES: GameType[] = [
  'pixel-rpg',
  'pixel-shooter',
  'pixel-runner',
  'speed-quiz',
  'word-match',
  'listening',
  'scramble',
];

function emptyModeStats(): GameModeStats {
  return {
    bestScore: 0,
    bestAccuracy: 0,
    bestCombo: 0,
    playsCount: 0,
  };
}

export function createEmptyGameStats(): GameStatsStore {
  return {
    totalGamesPlayed: 0,
    totalCorrect: 0,
    totalAttempted: 0,
    modes: {
      'pixel-rpg': emptyModeStats(),
      'pixel-shooter': emptyModeStats(),
      'pixel-runner': emptyModeStats(),
      'speed-quiz': emptyModeStats(),
      'word-match': emptyModeStats(),
      listening: emptyModeStats(),
      scramble: emptyModeStats(),
    },
  };
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function isScrambleEligible(card: VocabCard): boolean {
  return Boolean(card.viMeaning?.trim()) && /^[a-zA-Z]{3,14}$/.test(card.word.trim());
}

function normalizeMeaning(meaning: string): string {
  return meaning.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeWord(word: string): string {
  return word.trim().toLowerCase();
}

function dedupeDeck(cards: VocabCard[]): VocabCard[] {
  const seenWords = new Set<string>();
  const seenMeanings = new Set<string>();
  const result: VocabCard[] = [];

  for (const card of cards) {
    const wKey = normalizeWord(card.word);
    const mKey = normalizeMeaning(card.viMeaning || '');
    if (!wKey || !mKey) continue;
    if (seenWords.has(wKey) || seenMeanings.has(mKey)) continue;
    seenWords.add(wKey);
    seenMeanings.add(mKey);
    result.push(card);
  }
  return result;
}

export interface GameDeckResult {
  deck: VocabCard[];
  distractorPool: VocabCard[];
  note?: string;
}

export function buildGameDeck(
  allWords: VocabCard[],
  config: GameConfig,
  gameType: GameType
): GameDeckResult {
  const validPool = allWords.filter((w) => {
    if (!w.viMeaning?.trim()) return false;
    if (gameType === 'scramble') return isScrambleEligible(w);
    return true;
  });

  const targetCount = config.questionCount;
  if (validPool.length === 0) {
    return { deck: [], distractorPool: [] };
  }

  let selected: VocabCard[] = [];
  let note: string | undefined;

  const appendUnique = (candidates: VocabCard[]) => {
    const usedWords = new Set(selected.map((c) => normalizeWord(c.word)));
    const usedMeanings = new Set(selected.map((c) => normalizeMeaning(c.viMeaning)));
    for (const c of candidates) {
      if (selected.length >= targetCount) break;
      const wKey = normalizeWord(c.word);
      const mKey = normalizeMeaning(c.viMeaning);
      if (usedWords.has(wKey) || usedMeanings.has(mKey)) continue;
      usedWords.add(wKey);
      usedMeanings.add(mKey);
      selected.push(c);
    }
  };

  if (config.poolMode === 'studied') {
    const studied = validPool.filter((w) => w.status !== 'new');
    const lapsedBucket = shuffleArray(studied.filter((w) => w.lapses > 0)).sort(
      (a, b) => (a.easeFactor || 2.5) - (b.easeFactor || 2.5)
    );
    const otherStudiedBucket = shuffleArray(studied.filter((w) => w.lapses === 0)).sort(
      (a, b) => (a.nextReviewDate || 0) - (b.nextReviewDate || 0)
    );

    selected = dedupeDeck([...lapsedBucket, ...otherStudiedBucket]).slice(0, targetCount);

    if (selected.length < targetCount) {
      const studiedCount = selected.length;
      const rankedRest = validPool
        .filter((w) => w.status === 'new')
        .sort((a, b) => (a.rank || 99999) - (b.rank || 99999));
      const padPool = shuffleArray(rankedRest.slice(0, Math.max(targetCount * 8, 250)));
      appendUnique(padPool);
      if (selected.length < targetCount) {
        appendUnique(shuffleArray(validPool));
      }
      if (studiedCount === 0) {
        note = `Bạn chưa có từ nào đã học — đã tự động lấy ${selected.length} từ phổ biến trong bộ 3.472 từ.`;
      } else {
        note = `Hiện có ${studiedCount} từ đã học phù hợp — đã tự động bổ sung thêm từ bộ 3.472 từ để đủ ${selected.length} lượt chơi.`;
      }
    }
    selected = shuffleArray(selected);
  } else if (config.poolMode === 'healthcare') {
    const medicalCards = validPool.filter((w) => cardIsHealthcare(w));
    selected = dedupeDeck(shuffleArray(medicalCards)).slice(0, targetCount);
    if (selected.length < targetCount) {
      const medCount = selected.length;
      appendUnique(shuffleArray(validPool));
      note = `Bộ Y tế hiện có ${medCount} từ phù hợp — đã bổ sung thêm từ khác để đủ ${selected.length} lượt.`;
    }
  } else if (config.poolMode === 'topic') {
    const topicCards = validPool.filter((w) => cardHasTopic(w, config.topic));
    selected = dedupeDeck(shuffleArray(topicCards)).slice(0, targetCount);
    if (selected.length < targetCount) {
      const topicCount = selected.length;
      appendUnique(shuffleArray(validPool));
      note = `Chủ đề này có ${topicCount} từ phù hợp — đã bổ sung thêm từ khác để đủ ${selected.length} lượt.`;
    }
  } else {
    selected = dedupeDeck(shuffleArray(validPool)).slice(0, targetCount);
  }

  return {
    deck: selected,
    distractorPool: validPool,
    note,
  };
}

export function pickDistractors(target: VocabCard, pool: VocabCard[], count = 3): VocabCard[] {
  const chosen: VocabCard[] = [];
  const usedWords = new Set<string>([normalizeWord(target.word)]);
  const usedMeanings = new Set<string>([normalizeMeaning(target.viMeaning)]);
  const targetTagSet = new Set(getCardTopics(target));
  const sharesTag = (c: VocabCard) => getCardTopics(c).some((t) => targetTagSet.has(t));

  const tryAddFrom = (candidates: VocabCard[]) => {
    const shuffled = shuffleArray(candidates);
    for (const c of shuffled) {
      if (chosen.length >= count) break;
      const wKey = normalizeWord(c.word);
      const mKey = normalizeMeaning(c.viMeaning || '');
      if (!wKey || !mKey) continue;
      if (usedWords.has(wKey) || usedMeanings.has(mKey)) continue;
      usedWords.add(wKey);
      usedMeanings.add(mKey);
      chosen.push(c);
    }
  };

  // Tier 1: shares at least one tag AND same part of speech
  if (target.pos?.trim()) {
    const targetPos = target.pos.trim().toLowerCase();
    tryAddFrom(
      pool.filter(
        (c) => sharesTag(c) && (c.pos || '').trim().toLowerCase() === targetPos
      )
    );
  }

  // Tier 2: shares at least one tag
  if (chosen.length < count) {
    tryAddFrom(pool.filter(sharesTag));
  }

  // Tier 2.5: sibling healthcare roles stay contextually relevant
  if (chosen.length < count && cardIsHealthcare(target)) {
    tryAddFrom(pool.filter((c) => cardIsHealthcare(c)));
  }

  // Tier 3: entire pool
  if (chosen.length < count) {
    tryAddFrom(pool);
  }

  return chosen;
}

export interface ScrambledTile {
  id: number;
  char: string;
}

export function scrambleLetters(word: string): ScrambledTile[] {
  const letters = word
    .trim()
    .toLowerCase()
    .split('')
    .map((char, id) => ({ id, char }));

  const distinctCount = new Set(letters.map((l) => l.char)).size;
  if (distinctCount < 2) return letters;

  const original = letters.map((l) => l.char).join('');
  let best = letters;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = shuffleArray(letters);
    best = candidate;
    if (candidate.map((l) => l.char).join('') !== original) {
      return candidate;
    }
  }
  return best;
}

export function loadGameStats(): GameStatsStore {
  if (typeof window === 'undefined') return createEmptyGameStats();
  try {
    const raw = window.localStorage.getItem(GAME_STATS_KEY);
    if (!raw) return createEmptyGameStats();
    const parsed = JSON.parse(raw) as Partial<GameStatsStore>;
    const base = createEmptyGameStats();
    base.totalGamesPlayed = Number(parsed.totalGamesPlayed) || 0;
    base.totalCorrect = Number(parsed.totalCorrect) || 0;
    base.totalAttempted = Number(parsed.totalAttempted) || 0;
    if (parsed.modes) {
      for (const gt of GAME_TYPES) {
        const m = parsed.modes[gt];
        if (!m) continue;
        base.modes[gt] = {
          bestScore: Number(m.bestScore) || 0,
          bestAccuracy: Number(m.bestAccuracy) || 0,
          bestCombo: Number(m.bestCombo) || 0,
          bestTimeSec: typeof m.bestTimeSec === 'number' && Number.isFinite(m.bestTimeSec) ? m.bestTimeSec : undefined,
          playsCount: Number(m.playsCount) || 0,
          lastPlayedAt: typeof m.lastPlayedAt === 'number' ? m.lastPlayedAt : undefined,
        };
      }
    }
    return base;
  } catch {
    return createEmptyGameStats();
  }
}

export function saveGameResult(summary: GameResultSummary): {
  stats: GameStatsStore;
  isNewRecord: boolean;
} {
  const stats = loadGameStats();
  const mode = stats.modes[summary.gameType] || emptyModeStats();
  const accuracy =
    summary.totalCount > 0 ? Math.round((summary.correctCount / summary.totalCount) * 100) : 0;

  let isNewRecord = false;
  if (mode.playsCount === 0) {
    isNewRecord = summary.score > 0;
  } else if (summary.gameType === 'word-match') {
    isNewRecord =
      summary.score > mode.bestScore ||
      (summary.score === mode.bestScore &&
        (mode.bestTimeSec === undefined || summary.durationSec < mode.bestTimeSec));
  } else {
    isNewRecord = summary.score > mode.bestScore;
  }

  mode.playsCount += 1;
  mode.bestScore = Math.max(mode.bestScore, summary.score);
  mode.bestAccuracy = Math.max(mode.bestAccuracy, accuracy);
  mode.bestCombo = Math.max(mode.bestCombo, summary.bestCombo);
  if (summary.gameType === 'word-match' && summary.durationSec > 0) {
    mode.bestTimeSec =
      mode.bestTimeSec === undefined
        ? summary.durationSec
        : Math.min(mode.bestTimeSec, summary.durationSec);
  }
  mode.lastPlayedAt = Date.now();

  stats.modes[summary.gameType] = mode;
  stats.totalGamesPlayed += 1;
  stats.totalCorrect += summary.correctCount;
  stats.totalAttempted += summary.totalCount;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GAME_STATS_KEY, JSON.stringify(stats));
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent(GAME_STATS_CHANGED_EVENT, { detail: stats }));
  }
  if (!isApplyingRemoteSync()) {
    markProfileDirty();
  }

  return { stats, isNewRecord };
}

export function replaceGameStats(stats: GameStatsStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GAME_STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(GAME_STATS_CHANGED_EVENT, { detail: stats }));
}

export function resetGameStats(): void {
  replaceGameStats(createEmptyGameStats());
}

export function mergeGameStats(a: GameStatsStore, b: Partial<GameStatsStore> | null | undefined): GameStatsStore {
  const out = createEmptyGameStats();
  if (!b || typeof b !== 'object') return a;

  out.totalGamesPlayed = Math.max(Number(a.totalGamesPlayed) || 0, Number(b.totalGamesPlayed) || 0);
  out.totalCorrect = Math.max(Number(a.totalCorrect) || 0, Number(b.totalCorrect) || 0);
  out.totalAttempted = Math.max(Number(a.totalAttempted) || 0, Number(b.totalAttempted) || 0);

  for (const gt of GAME_TYPES) {
    const ma = a.modes?.[gt] || emptyModeStats();
    const mb = b.modes?.[gt];
    if (!mb) {
      out.modes[gt] = { ...ma };
      continue;
    }
    const timeA = typeof ma.bestTimeSec === 'number' && Number.isFinite(ma.bestTimeSec) ? ma.bestTimeSec : undefined;
    const timeB = typeof mb.bestTimeSec === 'number' && Number.isFinite(mb.bestTimeSec) ? mb.bestTimeSec : undefined;
    const bestTimeSec =
      timeA !== undefined && timeB !== undefined ? Math.min(timeA, timeB) : timeA ?? timeB;
    const lastA = typeof ma.lastPlayedAt === 'number' ? ma.lastPlayedAt : undefined;
    const lastB = typeof mb.lastPlayedAt === 'number' ? mb.lastPlayedAt : undefined;
    const lastPlayedAt =
      lastA !== undefined && lastB !== undefined ? Math.max(lastA, lastB) : lastA ?? lastB;

    out.modes[gt] = {
      bestScore: Math.max(Number(ma.bestScore) || 0, Number(mb.bestScore) || 0),
      bestAccuracy: Math.max(Number(ma.bestAccuracy) || 0, Number(mb.bestAccuracy) || 0),
      bestCombo: Math.max(Number(ma.bestCombo) || 0, Number(mb.bestCombo) || 0),
      bestTimeSec,
      playsCount: Math.max(Number(ma.playsCount) || 0, Number(mb.playsCount) || 0),
      lastPlayedAt,
    };
  }
  return out;
}

export async function markMistakesForReview(cards: VocabCard[]): Promise<number> {
  const uniqueMap = new Map<string, VocabCard>();
  for (const c of cards) {
    if (c?.id) uniqueMap.set(c.id, c);
  }
  const uniqueCards = Array.from(uniqueMap.values());
  if (uniqueCards.length === 0) return 0;

  const now = Date.now();
  const todayKey = getTodayDateKey(new Date(now));
  let updatedCount = 0;
  const updatedIds: string[] = [];

  await db.transaction('rw', db.words, db.dailyLogs, db.reviewEvents, async () => {
    const existingLog = await db.dailyLogs.get(todayKey);
    const log: DailyLog = existingLog || {
      date: todayKey,
      newStudied: 0,
      reviewed: 0,
      againCount: 0,
      hardCount: 0,
      goodCount: 0,
      easyCount: 0,
    };

    for (const c of uniqueCards) {
      const cur = await db.words.get(c.id);
      if (!cur) continue;
      const wasNew = cur.status === 'new';
      const nextEase = Math.max(1.3, Math.round(((cur.easeFactor || 2.5) - 0.15) * 100) / 100);

      await db.words.put({
        ...cur,
        status: 'learning',
        interval: 0,
        repetitions: 0,
        easeFactor: nextEase,
        lapses: wasNew ? cur.lapses : cur.lapses + 1,
        nextReviewDate: now,
        lastReviewedAt: now,
        updatedAt: now,
      });

      await db.reviewEvents.add({
        wordId: cur.id,
        word: cur.word,
        topic: cur.topic,
        rating: 'again',
        wasNew: wasNew ? 1 : 0,
        date: todayKey,
        timestamp: now,
      });

      if (wasNew) log.newStudied += 1;
      else log.reviewed += 1;
      log.againCount += 1;
      updatedCount += 1;
      updatedIds.push(cur.id);
    }

    if (updatedCount > 0) {
      await db.dailyLogs.put(log);
    }
  });

  if (updatedIds.length > 0) {
    markWordsDirty(updatedIds);
    markDailyLogDirty(todayKey);
    markReviewEventsDirty();
  }

  return updatedCount;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return mins > 0 ? `${mins}:${String(rem).padStart(2, '0')}` : `${rem}s`;
}
