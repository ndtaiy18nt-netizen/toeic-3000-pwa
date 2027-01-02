import { db } from '../db/database';
import { markDailyLogDirty, markReviewEventsDirty, markWordsDirty } from './syncTracker';
import {
  HEALTHCARE_TOPICS,
  type AppSettings,
  type CardStatus,
  type DailyLog,
  type SrsPreview,
  type SrsRating,
  type StudyTopicFilter,
  type VocabCard,
} from '../types/vocab';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_INTERVAL_DAYS = 365;
const MIN_EASE_FACTOR = 1.3;

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIntervalVi(days: number, againMinutes = 10): string {
  if (days <= 0) return `${againMinutes} phút`;
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    return `${hours} giờ`;
  }
  if (days < 14) {
    const rounded = Math.round(days);
    return `${rounded} ngày`;
  }
  if (days < 45) {
    const weeks = Math.round((days / 7) * 10) / 10;
    return `${Number.isInteger(weeks) ? weeks : weeks.toFixed(1)} tuần`;
  }
  const months = Math.round((days / 30) * 10) / 10;
  return `${Number.isInteger(months) ? months : months.toFixed(1)} tháng`;
}

function clampEase(ef: number): number {
  return Math.round(Math.max(MIN_EASE_FACTOR, ef) * 100) / 100;
}

function statusForInterval(interval: number, repetitions: number): CardStatus {
  if (repetitions === 0 || interval < 1) return 'learning';
  if (interval >= 21) return 'mastered';
  return 'review';
}

/**
 * Improved SM-2 algorithm (Anki-inspired) ensuring strict monotonicity:
 * interval(again) < interval(hard) < interval(good) < interval(easy)
 */
export function computeNextSrs(
  card: Pick<VocabCard, 'interval' | 'easeFactor' | 'repetitions' | 'lapses' | 'status'>,
  rating: SrsRating,
  now = Date.now()
): SrsPreview {
  const prevEf = Math.max(MIN_EASE_FACTOR, card.easeFactor || 2.5);
  const prevReps = card.repetitions || 0;
  const prevInterval = Math.max(0, card.interval || 0);
  const prevLapses = card.lapses || 0;

  // Again always resets to short re-learning interval (10 minutes)
  if (rating === 'again') {
    const ef = clampEase(prevEf - 0.2);
    const lapses = card.status === 'new' ? prevLapses : prevLapses + 1;
    return {
      interval: 0,
      easeFactor: ef,
      repetitions: 0,
      lapses,
      status: 'learning',
      nextReviewDate: now + 10 * MINUTE_MS,
      labelVi: formatIntervalVi(0, 10),
    };
  }

  let hardInterval: number;
  let goodInterval: number;
  let easyInterval: number;

  if (prevReps === 0) {
    hardInterval = 0.5; // 12 hours
    goodInterval = 1;
    easyInterval = 4;
  } else if (prevReps === 1) {
    hardInterval = 2;
    goodInterval = 6;
    easyInterval = 8;
  } else {
    const base = Math.max(1, prevInterval);
    hardInterval = Math.min(MAX_INTERVAL_DAYS, Math.max(Math.round(base) + 1, Math.round(base * 1.2)));
    goodInterval = Math.min(MAX_INTERVAL_DAYS, Math.max(hardInterval + 1, Math.round(base * prevEf)));
    easyInterval = Math.min(
      MAX_INTERVAL_DAYS,
      Math.max(goodInterval + 1, Math.round(base * prevEf * 1.3))
    );
    // Guarantee strict ordering even at upper cap boundary edge cases
    if (hardInterval >= MAX_INTERVAL_DAYS) hardInterval = MAX_INTERVAL_DAYS - 2;
    if (goodInterval <= hardInterval) goodInterval = hardInterval + 1;
    if (easyInterval <= goodInterval) easyInterval = goodInterval + 1;
  }

  if (rating === 'hard') {
    const ef = clampEase(prevEf - 0.15);
    const repetitions = prevReps + 1;
    return {
      interval: hardInterval,
      easeFactor: ef,
      repetitions,
      lapses: prevLapses,
      status: statusForInterval(hardInterval, repetitions),
      nextReviewDate: now + hardInterval * DAY_MS,
      labelVi: formatIntervalVi(hardInterval),
    };
  }

  if (rating === 'good') {
    const ef = clampEase(prevEf);
    const repetitions = prevReps + 1;
    return {
      interval: goodInterval,
      easeFactor: ef,
      repetitions,
      lapses: prevLapses,
      status: statusForInterval(goodInterval, repetitions),
      nextReviewDate: now + goodInterval * DAY_MS,
      labelVi: formatIntervalVi(goodInterval),
    };
  }

  // Easy
  const ef = clampEase(prevEf + 0.15);
  const repetitions = Math.max(prevReps + 1, 2);
  return {
    interval: easyInterval,
    easeFactor: ef,
    repetitions,
    lapses: prevLapses,
    status: statusForInterval(easyInterval, repetitions),
    nextReviewDate: now + easyInterval * DAY_MS,
    labelVi: formatIntervalVi(easyInterval),
  };
}

export function previewRatings(
  card: Pick<VocabCard, 'interval' | 'easeFactor' | 'repetitions' | 'lapses' | 'status'>,
  now = Date.now()
): Record<SrsRating, SrsPreview> {
  return {
    again: computeNextSrs(card, 'again', now),
    hard: computeNextSrs(card, 'hard', now),
    good: computeNextSrs(card, 'good', now),
    easy: computeNextSrs(card, 'easy', now),
  };
}

export async function applyReviewToDb(card: VocabCard, rating: SrsRating): Promise<VocabCard> {
  const now = Date.now();
  const next = computeNextSrs(card, rating, now);
  const wasNew = card.status === 'new';

  const updatedCard: VocabCard = {
    ...card,
    status: next.status,
    interval: next.interval,
    easeFactor: next.easeFactor,
    repetitions: next.repetitions,
    lapses: next.lapses,
    nextReviewDate: next.nextReviewDate,
    lastReviewedAt: now,
    updatedAt: now,
  };

  const todayKey = getTodayDateKey(new Date(now));

  await db.transaction('rw', db.words, db.dailyLogs, db.reviewEvents, async () => {
    await db.words.put(updatedCard);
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

    if (wasNew) {
      log.newStudied += 1;
    } else {
      log.reviewed += 1;
    }
    if (rating === 'again') log.againCount += 1;
    else if (rating === 'hard') log.hardCount += 1;
    else if (rating === 'good') log.goodCount += 1;
    else log.easyCount += 1;

    await db.dailyLogs.put(log);
    await db.reviewEvents.add({
      wordId: card.id,
      word: card.word,
      topic: card.topic,
      rating,
      wasNew: wasNew ? 1 : 0,
      date: todayKey,
      timestamp: now,
    });
  });

  markWordsDirty([card.id]);
  markDailyLogDirty(todayKey);
  markReviewEventsDirty();

  return updatedCard;
}

export interface StudyQueueResult {
  queue: VocabCard[];
  dueCount: number;
  newCount: number;
  totalDueAvailable: number;
  totalNewAvailable: number;
  todayNewStudied: number;
  todayReviewed: number;
}

export async function buildStudyQueue(
  topic: StudyTopicFilter,
  settings: Pick<AppSettings, 'dailyNewLimit' | 'dailyReviewLimit'>,
  extraNewAllowance = 0
): Promise<StudyQueueResult> {
  const now = Date.now();
  const todayKey = getTodayDateKey(new Date(now));
  const [todayLog, rawWords] = await Promise.all([
    db.dailyLogs.get(todayKey),
    topic === 'ALL'
      ? db.words.toArray()
      : topic === 'HEALTHCARE'
        ? db.words.where('topics').anyOf([...HEALTHCARE_TOPICS]).distinct().toArray()
        : db.words.where('topics').equals(topic).distinct().toArray(),
  ]);

  // Defensive deduplication by unique word id so a multi-tagged card is never queued twice
  const allWords = Array.from(new Map(rawWords.map((w) => [w.id, w])).values());

  const todayNewStudied = todayLog?.newStudied || 0;
  const todayReviewed = todayLog?.reviewed || 0;

  const remainingReview = Math.max(0, settings.dailyReviewLimit - todayReviewed);
  const remainingNew = Math.max(0, settings.dailyNewLimit - todayNewStudied) + extraNewAllowance;

  const dueCards = allWords
    .filter((w) => w.status !== 'new' && w.nextReviewDate <= now)
    .sort((a, b) => a.nextReviewDate - b.nextReviewDate);

  const newCards = allWords
    .filter((w) => w.status === 'new')
    .sort((a, b) => a.rank - b.rank);

  const selectedDue = dueCards.slice(0, remainingReview);
  const selectedNew = newCards.slice(0, remainingNew);

  return {
    queue: [...selectedDue, ...selectedNew],
    dueCount: selectedDue.length,
    newCount: selectedNew.length,
    totalDueAvailable: dueCards.length,
    totalNewAvailable: newCards.length,
    todayNewStudied,
    todayReviewed,
  };
}

export function calculateStreak(logs: DailyLog[]): number {
  const studiedDates = new Set(
    logs.filter((l) => l.newStudied + l.reviewed > 0).map((l) => l.date)
  );
  if (studiedDates.size === 0) return 0;

  const cursor = new Date();
  const todayKey = getTodayDateKey(cursor);

  // Allow streak to continue if user hasn't reviewed yet today, as long as yesterday was active
  if (!studiedDates.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
    if (!studiedDates.has(getTodayDateKey(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (studiedDates.has(getTodayDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
