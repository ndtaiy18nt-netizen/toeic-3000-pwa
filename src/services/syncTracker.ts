import { db } from '../db/database';

export const LOCAL_DATA_CHANGED_EVENT = 'toeic3000:local-data-changed';

export const SYNC_META_KEYS = {
  dirtyWords: 'sync_dirty_words',
  dirtyTopics: 'sync_dirty_topics',
  deletedTopics: 'sync_deleted_topics',
  dirtyLogs: 'sync_dirty_logs',
  dirtyEvents: 'sync_dirty_events',
  dirtyProfile: 'sync_dirty_profile',
  lastSyncedAt: 'sync_last_synced_at',
  lastUserId: 'sync_last_user_id',
  lastPushedEventTs: 'sync_last_pushed_event_ts',
  lastPulledEventTs: 'sync_last_pulled_event_ts',
  lastSyncedBgPreset: 'sync_last_synced_bg_preset',
} as const;

let remoteGuardDepth = 0;

export function isApplyingRemoteSync(): boolean {
  return remoteGuardDepth > 0;
}

export async function runWithRemoteSyncGuard<T>(fn: () => Promise<T> | T): Promise<T> {
  remoteGuardDepth += 1;
  try {
    return await fn();
  } finally {
    remoteGuardDepth = Math.max(0, remoteGuardDepth - 1);
  }
}

async function readStringArray(key: string): Promise<string[]> {
  try {
    const entry = await db.meta.get(key);
    if (!entry || typeof entry.value !== 'string') return [];
    const parsed = JSON.parse(entry.value);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function writeStringArray(key: string, values: string[]): Promise<void> {
  const deduped = Array.from(new Set(values.filter(Boolean)));
  await db.meta.put({ key, value: JSON.stringify(deduped) });
}

function notifyLocalDataChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LOCAL_DATA_CHANGED_EVENT));
  }
}

// Serialize meta read-modify-write updates so rapid actions never clobber dirty sets
let metaWriteQueue: Promise<void> = Promise.resolve();
function enqueueMetaWrite(task: () => Promise<void>): Promise<void> {
  const run = metaWriteQueue.then(task, task);
  metaWriteQueue = run.catch(() => {});
  return run;
}

export function markWordsDirty(wordIds: string[]): void {
  if (isApplyingRemoteSync() || wordIds.length === 0) return;
  const cleanIds = wordIds.filter(Boolean);
  if (cleanIds.length === 0) return;
  void enqueueMetaWrite(async () => {
    const cur = await readStringArray(SYNC_META_KEYS.dirtyWords);
    await writeStringArray(SYNC_META_KEYS.dirtyWords, [...cur, ...cleanIds]);
    notifyLocalDataChanged();
  });
}

export function markTopicsDirty(topicIds: string[]): void {
  if (isApplyingRemoteSync() || topicIds.length === 0) return;
  const cleanIds = topicIds.filter(Boolean);
  if (cleanIds.length === 0) return;
  void enqueueMetaWrite(async () => {
    const [cur, deleted] = await Promise.all([
      readStringArray(SYNC_META_KEYS.dirtyTopics),
      readStringArray(SYNC_META_KEYS.deletedTopics),
    ]);
    await writeStringArray(SYNC_META_KEYS.dirtyTopics, [...cur, ...cleanIds]);
    // If recreated/updated, ensure it's removed from tombstone list
    const cleanSet = new Set(cleanIds);
    const remainingDeleted = deleted.filter((id) => !cleanSet.has(id));
    if (remainingDeleted.length !== deleted.length) {
      await writeStringArray(SYNC_META_KEYS.deletedTopics, remainingDeleted);
    }
    notifyLocalDataChanged();
  });
}

export function markTopicDeleted(topicId: string): void {
  if (isApplyingRemoteSync() || !topicId) return;
  void enqueueMetaWrite(async () => {
    const [dirtyTopics, deleted] = await Promise.all([
      readStringArray(SYNC_META_KEYS.dirtyTopics),
      readStringArray(SYNC_META_KEYS.deletedTopics),
    ]);
    await writeStringArray(
      SYNC_META_KEYS.dirtyTopics,
      dirtyTopics.filter((id) => id !== topicId)
    );
    await writeStringArray(SYNC_META_KEYS.deletedTopics, [...deleted, topicId]);
    notifyLocalDataChanged();
  });
}

export function markDailyLogDirty(dateKey: string): void {
  if (isApplyingRemoteSync() || !dateKey) return;
  void enqueueMetaWrite(async () => {
    const cur = await readStringArray(SYNC_META_KEYS.dirtyLogs);
    await writeStringArray(SYNC_META_KEYS.dirtyLogs, [...cur, dateKey]);
    notifyLocalDataChanged();
  });
}

export function markReviewEventsDirty(): void {
  if (isApplyingRemoteSync()) return;
  void enqueueMetaWrite(async () => {
    await db.meta.put({ key: SYNC_META_KEYS.dirtyEvents, value: 1 });
    notifyLocalDataChanged();
  });
}

export function markProfileDirty(): void {
  if (isApplyingRemoteSync()) return;
  void enqueueMetaWrite(async () => {
    await db.meta.put({ key: SYNC_META_KEYS.dirtyProfile, value: 1 });
    notifyLocalDataChanged();
  });
}

export interface PendingSyncSnapshot {
  dirtyWordIds: string[];
  dirtyTopicIds: string[];
  deletedTopicIds: string[];
  dirtyLogDates: string[];
  dirtyEvents: boolean;
  dirtyProfile: boolean;
  lastSyncedAt: number;
  lastUserId: string;
  lastPushedEventTs: number;
  lastPulledEventTs: number;
  lastSyncedBgPreset: string;
}

export async function getPendingSyncSnapshot(): Promise<PendingSyncSnapshot> {
  await metaWriteQueue;
  const [
    dirtyWordIds,
    dirtyTopicIds,
    deletedTopicIds,
    dirtyLogDates,
    dirtyEventsEntry,
    dirtyProfileEntry,
    lastSyncedAtEntry,
    lastUserIdEntry,
    lastPushedEventTsEntry,
    lastPulledEventTsEntry,
    lastSyncedBgEntry,
  ] = await Promise.all([
    readStringArray(SYNC_META_KEYS.dirtyWords),
    readStringArray(SYNC_META_KEYS.dirtyTopics),
    readStringArray(SYNC_META_KEYS.deletedTopics),
    readStringArray(SYNC_META_KEYS.dirtyLogs),
    db.meta.get(SYNC_META_KEYS.dirtyEvents),
    db.meta.get(SYNC_META_KEYS.dirtyProfile),
    db.meta.get(SYNC_META_KEYS.lastSyncedAt),
    db.meta.get(SYNC_META_KEYS.lastUserId),
    db.meta.get(SYNC_META_KEYS.lastPushedEventTs),
    db.meta.get(SYNC_META_KEYS.lastPulledEventTs),
    db.meta.get(SYNC_META_KEYS.lastSyncedBgPreset),
  ]);

  return {
    dirtyWordIds,
    dirtyTopicIds,
    deletedTopicIds,
    dirtyLogDates,
    dirtyEvents: Number(dirtyEventsEntry?.value || 0) === 1,
    dirtyProfile: Number(dirtyProfileEntry?.value || 0) === 1,
    lastSyncedAt: Number(lastSyncedAtEntry?.value || 0),
    lastUserId: typeof lastUserIdEntry?.value === 'string' ? lastUserIdEntry.value : '',
    lastPushedEventTs: Number(lastPushedEventTsEntry?.value || 0),
    lastPulledEventTs: Number(lastPulledEventTsEntry?.value || 0),
    lastSyncedBgPreset: typeof lastSyncedBgEntry?.value === 'string' ? lastSyncedBgEntry.value : '',
  };
}

export async function clearPushedDirtyMarkers(pushed: {
  wordIds?: string[];
  topicIds?: string[];
  logDates?: string[];
  events?: boolean;
  profile?: boolean;
  lastSyncedAt?: number;
  lastUserId?: string;
  lastPushedEventTs?: number;
  lastPulledEventTs?: number;
  deletedTopicIdsMerged?: string[];
  lastSyncedBgPreset?: string;
}): Promise<void> {
  await enqueueMetaWrite(async () => {
    const writes: Array<{ key: string; value: string | number }> = [];

    if (pushed.wordIds && pushed.wordIds.length > 0) {
      const doneSet = new Set(pushed.wordIds);
      const cur = await readStringArray(SYNC_META_KEYS.dirtyWords);
      writes.push({
        key: SYNC_META_KEYS.dirtyWords,
        value: JSON.stringify(cur.filter((id) => !doneSet.has(id))),
      });
    }

    if (pushed.topicIds && pushed.topicIds.length > 0) {
      const doneSet = new Set(pushed.topicIds);
      const cur = await readStringArray(SYNC_META_KEYS.dirtyTopics);
      writes.push({
        key: SYNC_META_KEYS.dirtyTopics,
        value: JSON.stringify(cur.filter((id) => !doneSet.has(id))),
      });
    }

    if (pushed.logDates && pushed.logDates.length > 0) {
      const doneSet = new Set(pushed.logDates);
      const cur = await readStringArray(SYNC_META_KEYS.dirtyLogs);
      writes.push({
        key: SYNC_META_KEYS.dirtyLogs,
        value: JSON.stringify(cur.filter((d) => !doneSet.has(d))),
      });
    }

    if (pushed.deletedTopicIdsMerged) {
      const merged = Array.from(new Set(pushed.deletedTopicIdsMerged.filter(Boolean)));
      writes.push({
        key: SYNC_META_KEYS.deletedTopics,
        value: JSON.stringify(merged),
      });
    }

    if (pushed.events) {
      writes.push({ key: SYNC_META_KEYS.dirtyEvents, value: 0 });
    }
    if (pushed.profile) {
      writes.push({ key: SYNC_META_KEYS.dirtyProfile, value: 0 });
    }
    if (pushed.lastSyncedAt !== undefined) {
      writes.push({ key: SYNC_META_KEYS.lastSyncedAt, value: pushed.lastSyncedAt });
    }
    if (pushed.lastUserId !== undefined) {
      writes.push({ key: SYNC_META_KEYS.lastUserId, value: pushed.lastUserId });
    }
    if (pushed.lastPushedEventTs !== undefined) {
      writes.push({ key: SYNC_META_KEYS.lastPushedEventTs, value: pushed.lastPushedEventTs });
    }
    if (pushed.lastPulledEventTs !== undefined) {
      writes.push({ key: SYNC_META_KEYS.lastPulledEventTs, value: pushed.lastPulledEventTs });
    }
    if (pushed.lastSyncedBgPreset !== undefined) {
      writes.push({ key: SYNC_META_KEYS.lastSyncedBgPreset, value: pushed.lastSyncedBgPreset });
    }

    if (writes.length > 0) {
      await db.meta.bulkPut(writes);
    }
  });
}

export async function clearAllSyncMeta(): Promise<void> {
  await enqueueMetaWrite(async () => {
    await db.meta.bulkDelete(Object.values(SYNC_META_KEYS));
  });
}

export async function getLastSyncedMeta(): Promise<{ lastSyncedAt: number; lastUserId: string }> {
  const [atEntry, uidEntry] = await Promise.all([
    db.meta.get(SYNC_META_KEYS.lastSyncedAt),
    db.meta.get(SYNC_META_KEYS.lastUserId),
  ]);
  return {
    lastSyncedAt: Number(atEntry?.value || 0),
    lastUserId: typeof uidEntry?.value === 'string' ? uidEntry.value : '',
  };
}
