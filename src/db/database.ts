import Dexie, { type Table } from 'dexie';
import type { DailyLog, ImageCacheEntry, MetaEntry, VocabCard } from '../types/vocab';

export class ToeicDatabase extends Dexie {
  words!: Table<VocabCard, string>;
  dailyLogs!: Table<DailyLog, string>;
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
  }
}

export const db = new ToeicDatabase();
