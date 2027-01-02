import Dexie, { type Table } from 'dexie';
import type {
  CustomTopicTag,
  DailyLog,
  ImageCacheEntry,
  MetaEntry,
  ReviewEvent,
  VocabCard,
} from '../types/vocab';
import { normalizeCardTopics } from '../utils/topicTags';
import { markProfileDirty } from '../services/syncTracker';

export const CUSTOM_BG_META_KEY = 'customBgImage';
export const BG_IMAGE_CHANGED_EVENT = 'toeic3000:bg-image-changed';
export const CUSTOM_AVATAR_META_KEY = 'customAppAvatar';
export const APP_AVATAR_CHANGED_EVENT = 'toeic3000:app-avatar-changed';

export class ToeicDatabase extends Dexie {
  words!: Table<VocabCard, string>;
  customTopics!: Table<CustomTopicTag, string>;
  dailyLogs!: Table<DailyLog, string>;
  reviewEvents!: Table<ReviewEvent, number>;
  imageCache!: Table<ImageCacheEntry, string>;
  meta!: Table<MetaEntry, string>;

  constructor() {
    super('Toeic3000PwaDB');
    this.version(1).stores({
      words: 'id, &word, rank, topic, status, nextReviewDate, isEnriched, source',
      dailyLogs: 'date',
      imageCache: 'wordId, cachedAt',
      meta: 'key',
    });
    this.version(2).stores({
      words: 'id, &word, rank, topic, status, nextReviewDate, isEnriched, source',
      dailyLogs: 'date',
      reviewEvents: '++id, wordId, date, timestamp, rating, topic',
      imageCache: 'wordId, cachedAt',
      meta: 'key',
    });
    this.version(3)
      .stores({
        words: 'id, &word, rank, topic, *topics, status, nextReviewDate, isEnriched, source',
        customTopics: 'id, &name, createdAt',
        dailyLogs: 'date',
        reviewEvents: '++id, wordId, date, timestamp, rating, topic',
        imageCache: 'wordId, cachedAt',
        meta: 'key',
      })
      .upgrade(async (tx) => {
        await tx
          .table('words')
          .toCollection()
          .modify((card: Partial<VocabCard>) => {
            const nextTopics = normalizeCardTopics(card.topics, card.topic);
            card.topics = nextTopics;
            card.topic = nextTopics[0];
          });
      });
  }
}

export const db = new ToeicDatabase();

export async function saveCustomBgImage(dataUrl: string): Promise<void> {
  await db.meta.put({ key: CUSTOM_BG_META_KEY, value: dataUrl });
  window.dispatchEvent(new CustomEvent(BG_IMAGE_CHANGED_EVENT, { detail: dataUrl }));
}

export async function loadCustomBgImage(): Promise<string> {
  const entry = await db.meta.get(CUSTOM_BG_META_KEY);
  return typeof entry?.value === 'string' ? entry.value : '';
}

export async function clearCustomBgImage(): Promise<void> {
  await db.meta.delete(CUSTOM_BG_META_KEY);
  window.dispatchEvent(new CustomEvent(BG_IMAGE_CHANGED_EVENT, { detail: '' }));
}

export async function saveCustomAppAvatar(dataUrl: string): Promise<void> {
  await db.meta.put({ key: CUSTOM_AVATAR_META_KEY, value: dataUrl });
  markProfileDirty();
  window.dispatchEvent(new CustomEvent(APP_AVATAR_CHANGED_EVENT, { detail: dataUrl }));
}

export async function loadCustomAppAvatar(): Promise<string> {
  const entry = await db.meta.get(CUSTOM_AVATAR_META_KEY);
  return typeof entry?.value === 'string' ? entry.value : '';
}

export async function clearCustomAppAvatar(): Promise<void> {
  await db.meta.delete(CUSTOM_AVATAR_META_KEY);
  markProfileDirty();
  window.dispatchEvent(new CustomEvent(APP_AVATAR_CHANGED_EVENT, { detail: '' }));
}
