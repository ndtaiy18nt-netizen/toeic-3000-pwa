import { db, loadCustomAppAvatar, saveCustomAppAvatar } from './database';
import { loadSettings, patchSettings } from '../services/settingsStore';
import {
  TOEIC_TOPICS,
  type BackupPayload,
  type CustomTopicTag,
  type DailyLog,
  type ReviewEvent,
  type ToeicTopic,
  type TopicTag,
  type VocabCard,
} from '../types/vocab';
import { getCardTopics, normalizeCardTopics } from '../utils/topicTags';
import {
  markDailyLogDirty,
  markProfileDirty,
  markReviewEventsDirty,
  markTopicsDirty,
  markWordsDirty,
} from '../services/syncTracker';

function getDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function exportBackupJson(): Promise<{ wordsCount: number; logsCount: number; eventsCount: number }> {
  const [words, customTopics, dailyLogs, reviewEvents, customAppAvatar] = await Promise.all([
    db.words.toArray(),
    db.customTopics.toArray(),
    db.dailyLogs.toArray(),
    db.reviewEvents.toArray(),
    loadCustomAppAvatar(),
  ]);
  const settings = loadSettings();

  const normalizedWords: VocabCard[] = words.map((w) => {
    const topics = getCardTopics(w);
    return { ...w, topic: topics[0], topics };
  });

  // Intentionally exclude API keys from backup file for security
  const payload: BackupPayload = {
    schemaVersion: 3,
    app: 'toeic-3000-pwa',
    exportedAt: new Date().toISOString(),
    words: normalizedWords,
    customTopics,
    dailyLogs,
    reviewEvents,
    customAppAvatar: customAppAvatar || undefined,
    studyPreferences: {
      dailyNewLimit: settings.dailyNewLimit,
      dailyReviewLimit: settings.dailyReviewLimit,
      accent: settings.accent,
      speechRate: settings.speechRate,
      autoPlayAudio: settings.autoPlayAudio,
      theme: settings.theme,
      bgPreset: settings.bgPreset,
      customBgColor: settings.customBgColor,
      bgOverlayOpacity: settings.bgOverlayOpacity,
      avatarShape: settings.avatarShape,
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `toeic-3000-backup-${getDateStamp()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { wordsCount: normalizedWords.length, logsCount: dailyLogs.length, eventsCount: reviewEvents.length };
}

export interface ParsedCustomWord {
  word: string;
  ipa?: string;
  pos?: string;
  topic?: TopicTag;
  topics?: TopicTag[];
  viMeaning?: string;
  enDefinition?: string;
  exampleEn?: string;
  exampleVi?: string;
  mnemonic?: string;
  imageQuery?: string;
}

export type ParsedImportResult =
  | { kind: 'backup'; payload: BackupPayload }
  | { kind: 'wordlist'; words: ParsedCustomWord[] };

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function coerceTopic(raw?: string): ToeicTopic {
  if (!raw) return 'General';
  const norm = raw.trim().toLowerCase();
  const match = TOEIC_TOPICS.find((t) => t.toLowerCase() === norm);
  if (match) return match;
  if (norm.includes('bác sĩ') || norm.includes('doctor') || norm.includes('clinical')) return 'Medical: Doctor';
  if (norm.includes('xét nghiệm') || norm.includes('ktv') || norm.includes('lab')) return 'Medical: Lab Tech';
  if (norm.includes('lễ tân') || norm.includes('reception') || norm.includes('triage')) return 'Medical: Reception';
  return 'General';
}

function parseTopicList(raw: unknown): TopicTag[] {
  if (Array.isArray(raw)) {
    const mapped = raw
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .map((t) => (t.startsWith('tag-') ? t : coerceTopic(t)));
    return normalizeCardTopics(mapped);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parts = raw
      .split(/[;|,]/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('tag-') ? t : coerceTopic(t)));
    return normalizeCardTopics(parts);
  }
  return ['General'];
}

export function parseCsvWordlist(text: string): ParsedCustomWord[] {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];
  const rows = parseCsvRows(clean);
  if (rows.length === 0) return [];

  const firstLower = rows[0].map((c) => c.toLowerCase());
  const hasHeader =
    firstLower.includes('word') ||
    firstLower.includes('vimeaning') ||
    firstLower.includes('meaning') ||
    firstLower.includes('english');

  const headerMap: Record<string, number> = {};
  let dataRows = rows;

  if (hasHeader) {
    rows[0].forEach((col, idx) => {
      const key = col.toLowerCase().replace(/[^a-z0-9]/g, '');
      headerMap[key] = idx;
    });
    dataRows = rows.slice(1);
  }

  const pick = (r: string[], keys: string[], fallbackIdx: number): string => {
    if (hasHeader) {
      for (const k of keys) {
        if (headerMap[k] !== undefined) return (r[headerMap[k]] || '').trim();
      }
      return '';
    }
    return (r[fallbackIdx] || '').trim();
  };

  const results: ParsedCustomWord[] = [];
  for (const r of dataRows) {
    const word = pick(r, ['word', 'english', 'term', 'name'], 0).toLowerCase();
    if (!word || !/^[a-z][a-z' -]{0,40}$/i.test(word)) continue;
    const rawTopics = pick(r, ['topics', 'tags', 'topic', 'category'], 3);
    const parsedTopics = parseTopicList(rawTopics);
    results.push({
      word,
      ipa: pick(r, ['ipa', 'phonetic'], 1),
      pos: pick(r, ['pos', 'partofspeech', 'type'], 2),
      topic: parsedTopics[0],
      topics: parsedTopics,
      viMeaning: pick(r, ['vimeaning', 'meaning', 'vietnamese', 'translation'], 4),
      exampleEn: pick(r, ['exampleen', 'example', 'sentence'], 5),
      exampleVi: pick(r, ['examplevi', 'exampletranslation'], 6),
      mnemonic: pick(r, ['mnemonic', 'note', 'tip'], 7),
      imageQuery: pick(r, ['imagequery', 'image'], 8),
    });
  }
  return results;
}

export function parseImportText(text: string, fileName = ''): ParsedImportResult {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    throw new Error('Nội dung file rỗng.');
  }

  const looksJson = fileName.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[');
  if (looksJson) {
    const parsed = JSON.parse(trimmed);
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Array.isArray(parsed.words) &&
      (parsed.app === 'toeic-3000-pwa' || Array.isArray(parsed.dailyLogs))
    ) {
      return {
        kind: 'backup',
        payload: parsed as BackupPayload,
      };
    }

    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.words)
      ? parsed.words
      : null;

    if (list) {
      const words: ParsedCustomWord[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const w = String(item.word || item.name || '').trim().toLowerCase();
        if (!w || !/^[a-z][a-z' -]{0,40}$/i.test(w)) continue;
        const parsedTopics = parseTopicList(item.topics ?? item.topic);
        words.push({
          word: w,
          ipa: typeof item.ipa === 'string' ? item.ipa : '',
          pos: typeof item.pos === 'string' ? item.pos : '',
          topic: parsedTopics[0],
          topics: parsedTopics,
          viMeaning: typeof item.viMeaning === 'string' ? item.viMeaning : '',
          enDefinition: typeof item.enDefinition === 'string' ? item.enDefinition : '',
          exampleEn: typeof item.exampleEn === 'string' ? item.exampleEn : '',
          exampleVi: typeof item.exampleVi === 'string' ? item.exampleVi : '',
          mnemonic: typeof item.mnemonic === 'string' ? item.mnemonic : '',
          imageQuery: typeof item.imageQuery === 'string' ? item.imageQuery : '',
        });
      }
      return { kind: 'wordlist', words };
    }

    throw new Error('File JSON không khớp cấu trúc sao lưu hoặc danh sách từ.');
  }

  const words = parseCsvWordlist(trimmed);
  if (words.length === 0) {
    throw new Error('Không tìm thấy từ vựng hợp lệ trong dữ liệu CSV.');
  }
  return { kind: 'wordlist', words };
}

export async function parseBackupOrWordlistFile(file: File): Promise<ParsedImportResult> {
  const text = await file.text();
  return parseImportText(text, file.name);
}

export async function importBackup(
  payload: BackupPayload,
  mode: 'merge' | 'replace'
): Promise<{ importedWords: number; importedLogs: number }> {
  const validColors = new Set(['sky', 'teal', 'emerald', 'amber', 'rose', 'indigo', 'orange', 'slate']);
  const cleanCustomTopics: CustomTopicTag[] = Array.isArray(payload.customTopics)
    ? payload.customTopics
        .filter((c) => c && typeof c.id === 'string' && c.id.trim() && typeof c.name === 'string' && c.name.trim())
        .map((c) => ({
          id: c.id.trim(),
          name: c.name.trim().slice(0, 40),
          color: validColors.has(c.color) ? c.color : 'sky',
          description: typeof c.description === 'string' && c.description.trim() ? c.description.trim() : undefined,
          createdAt: Number(c.createdAt) || Date.now(),
        }))
    : [];

  const customIdSet = new Set(cleanCustomTopics.map((c) => c.id));
  const coerceOrKeepTag = (raw: unknown): TopicTag => {
    if (typeof raw !== 'string') return 'General';
    const trimmed = raw.trim();
    if (!trimmed) return 'General';
    if (trimmed.startsWith('tag-') || customIdSet.has(trimmed)) return trimmed;
    return coerceTopic(trimmed);
  };

  const cleanWords: VocabCard[] = payload.words
    .filter((w) => w && typeof w.word === 'string' && w.word.trim().length > 0)
    .map((w, idx) => {
      const id = w.id || w.word.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const isEnriched: 0 | 1 = w.viMeaning?.trim() && w.exampleEn?.trim() ? 1 : w.isEnriched ? 1 : 0;
      const rawTopics = Array.isArray(w.topics) && w.topics.length > 0 ? w.topics : w.topic ? [w.topic] : ['General'];
      const topics = normalizeCardTopics(rawTopics.map(coerceOrKeepTag));
      return {
        ...w,
        id,
        word: w.word.trim().toLowerCase(),
        rank: Number(w.rank) || idx + 1,
        ipa: w.ipa || '',
        ipaUk: w.ipaUk || w.ipa || '',
        pos: w.pos || '',
        topic: topics[0],
        topics,
        viMeaning: w.viMeaning || '',
        enDefinition: w.enDefinition || '',
        exampleEn: w.exampleEn || '',
        exampleVi: w.exampleVi || '',
        mnemonic: w.mnemonic || '',
        imageQuery: w.imageQuery || '',
        source: w.source || 'oxford3000',
        isEnriched,
        status: w.status || 'new',
        interval: Number(w.interval) || 0,
        easeFactor: Math.max(1.3, Number(w.easeFactor) || 2.5),
        repetitions: Number(w.repetitions) || 0,
        lapses: Number(w.lapses) || 0,
        nextReviewDate: Number(w.nextReviewDate) || 0,
      };
    });

  const cleanLogs: DailyLog[] = Array.isArray(payload.dailyLogs)
    ? payload.dailyLogs.filter((l) => l && typeof l.date === 'string')
    : [];

  const cleanEvents: ReviewEvent[] = Array.isArray(payload.reviewEvents)
    ? payload.reviewEvents
        .filter((e) => e && typeof e.wordId === 'string' && typeof e.timestamp === 'number')
        .map((e) => ({
          wordId: e.wordId,
          word: e.word,
          topic: coerceOrKeepTag(e.topic),
          rating: e.rating,
          wasNew: e.wasNew ? 1 : 0,
          date: e.date,
          timestamp: e.timestamp,
        }))
    : [];

  await db.transaction('rw', db.words, db.customTopics, db.dailyLogs, db.reviewEvents, async () => {
    if (mode === 'replace') {
      await db.words.clear();
      await db.customTopics.clear();
      await db.dailyLogs.clear();
      await db.reviewEvents.clear();
      if (cleanCustomTopics.length > 0) await db.customTopics.bulkPut(cleanCustomTopics);
      await db.words.bulkPut(cleanWords);
      await db.dailyLogs.bulkPut(cleanLogs);
      if (cleanEvents.length > 0) await db.reviewEvents.bulkAdd(cleanEvents);
    } else {
      // Merge custom topics first, remapping IDs if a tag name collides with an existing local tag
      const existingCustom = await db.customTopics.toArray();
      const byId = new Map(existingCustom.map((c) => [c.id, c]));
      const byNameLower = new Map(existingCustom.map((c) => [c.name.trim().toLowerCase(), c]));
      const idRemap = new Map<string, string>();
      const newCustomToPut: CustomTopicTag[] = [];

      for (const ct of cleanCustomTopics) {
        if (byId.has(ct.id)) continue;
        const nameClash = byNameLower.get(ct.name.trim().toLowerCase());
        if (nameClash) {
          idRemap.set(ct.id, nameClash.id);
          continue;
        }
        newCustomToPut.push(ct);
        byId.set(ct.id, ct);
        byNameLower.set(ct.name.trim().toLowerCase(), ct);
      }
      if (newCustomToPut.length > 0) {
        await db.customTopics.bulkPut(newCustomToPut);
      }

      const remapTag = (t: TopicTag): TopicTag => idRemap.get(t) || t;

      // Merge: prefer more recently reviewed or enriched records and union topic tags
      const existingWords = await db.words.toArray();
      const existingMap = new Map(existingWords.map((e) => [e.id, e]));
      const toPut: VocabCard[] = [];

      for (const rawIncoming of cleanWords) {
        const remappedIncomingTopics = normalizeCardTopics(getCardTopics(rawIncoming).map(remapTag));
        const incoming: VocabCard = {
          ...rawIncoming,
          topics: remappedIncomingTopics,
          topic: remappedIncomingTopics[0],
        };
        const cur = existingMap.get(incoming.id);
        if (!cur) {
          toPut.push(incoming);
        } else {
          const keepIncomingProgress = (incoming.lastReviewedAt || 0) >= (cur.lastReviewedAt || 0);
          const preferIncomingContent = incoming.isEnriched === 1 && (cur.isEnriched === 0 || (incoming.enrichedAt || 0) >= (cur.enrichedAt || 0));
          const mergedTopics = preferIncomingContent
            ? normalizeCardTopics([...getCardTopics(incoming), ...getCardTopics(cur)])
            : normalizeCardTopics([...getCardTopics(cur), ...getCardTopics(incoming)]);

          toPut.push({
            ...cur,
            ...(preferIncomingContent
              ? {
                  ipa: incoming.ipa || cur.ipa,
                  ipaUk: incoming.ipaUk || cur.ipaUk,
                  pos: incoming.pos || cur.pos,
                  viMeaning: incoming.viMeaning || cur.viMeaning,
                  enDefinition: incoming.enDefinition || cur.enDefinition,
                  exampleEn: incoming.exampleEn || cur.exampleEn,
                  exampleVi: incoming.exampleVi || cur.exampleVi,
                  mnemonic: incoming.mnemonic || cur.mnemonic,
                  imageQuery: incoming.imageQuery || cur.imageQuery,
                  isEnriched: incoming.isEnriched,
                  enrichedAt: incoming.enrichedAt || cur.enrichedAt,
                }
              : {}),
            ...(keepIncomingProgress
              ? {
                  status: incoming.status,
                  interval: incoming.interval,
                  easeFactor: incoming.easeFactor,
                  repetitions: incoming.repetitions,
                  lapses: incoming.lapses,
                  nextReviewDate: incoming.nextReviewDate,
                  lastReviewedAt: incoming.lastReviewedAt,
                }
              : {}),
            topic: mergedTopics[0],
            topics: mergedTopics,
            imageUrl: cur.imageUrl || incoming.imageUrl,
            imageSource: cur.imageSource || incoming.imageSource,
          });
        }
      }
      if (toPut.length > 0) await db.words.bulkPut(toPut);

      const existingLogs = await db.dailyLogs.toArray();
      const logMap = new Map(existingLogs.map((l) => [l.date, l]));
      const mergedLogs: DailyLog[] = [];
      for (const l of cleanLogs) {
        const cur = logMap.get(l.date);
        if (!cur) {
          mergedLogs.push(l);
        } else {
          mergedLogs.push({
            date: l.date,
            newStudied: Math.max(cur.newStudied, l.newStudied),
            reviewed: Math.max(cur.reviewed, l.reviewed),
            againCount: Math.max(cur.againCount, l.againCount),
            hardCount: Math.max(cur.hardCount, l.hardCount),
            goodCount: Math.max(cur.goodCount, l.goodCount),
            easyCount: Math.max(cur.easyCount, l.easyCount),
          });
        }
      }
      if (mergedLogs.length > 0) await db.dailyLogs.bulkPut(mergedLogs);

      if (cleanEvents.length > 0) {
        const existingEvents = await db.reviewEvents.toArray();
        const existingKeys = new Set(existingEvents.map((ev) => `${ev.wordId}|${ev.timestamp}`));
        const newEvents = cleanEvents
          .filter((ev) => !existingKeys.has(`${ev.wordId}|${ev.timestamp}`))
          .map((ev) => ({ ...ev, topic: remapTag(ev.topic) }));
        if (newEvents.length > 0) await db.reviewEvents.bulkAdd(newEvents);
      }
    }
  });

  if (typeof payload.customAppAvatar === 'string' && payload.customAppAvatar.startsWith('data:image/')) {
    await saveCustomAppAvatar(payload.customAppAvatar);
    patchSettings({ ...(payload.studyPreferences || {}), hasCustomAvatar: true });
  } else if (payload.studyPreferences) {
    patchSettings(payload.studyPreferences);
  }

  if (cleanWords.length > 0) markWordsDirty(cleanWords.map((w) => w.id));
  if (cleanCustomTopics.length > 0) markTopicsDirty(cleanCustomTopics.map((c) => c.id));
  for (const l of cleanLogs) markDailyLogDirty(l.date);
  if (cleanEvents.length > 0) markReviewEventsDirty();
  if (payload.customAppAvatar || payload.studyPreferences) markProfileDirty();

  return { importedWords: cleanWords.length, importedLogs: cleanLogs.length };
}

export async function importCustomWords(
  records: ParsedCustomWord[]
): Promise<{ added: number; updated: number; skipped: number }> {
  let added = 0;
  let updated = 0;
  let skipped = 0;

  const currentCount = await db.words.count();
  let nextRank = currentCount + 1;
  const now = Date.now();

  const existingAll = await db.words.toArray();
  const byWord = new Map(existingAll.map((w) => [w.word.toLowerCase(), w]));
  const toPut: VocabCard[] = [];

  for (const r of records) {
    const cleanWord = r.word.trim().toLowerCase();
    if (!cleanWord) {
      skipped++;
      continue;
    }
    const existing = byWord.get(cleanWord);
    const incomingTopics =
      Array.isArray(r.topics) && r.topics.length > 0 ? r.topics : r.topic ? [r.topic] : [];

    if (existing) {
      const viMeaning = r.viMeaning?.trim() || existing.viMeaning;
      const exampleEn = r.exampleEn?.trim() || existing.exampleEn;
      const isEnriched: 0 | 1 = viMeaning && exampleEn ? 1 : existing.isEnriched;
      const mergedTopics =
        incomingTopics.length > 0
          ? normalizeCardTopics([...getCardTopics(existing), ...incomingTopics])
          : getCardTopics(existing);
      const merged: VocabCard = {
        ...existing,
        ipa: r.ipa?.trim() || existing.ipa,
        pos: r.pos?.trim() || existing.pos,
        topic: mergedTopics[0],
        topics: mergedTopics,
        viMeaning,
        enDefinition: r.enDefinition?.trim() || existing.enDefinition,
        exampleEn,
        exampleVi: r.exampleVi?.trim() || existing.exampleVi,
        mnemonic: r.mnemonic?.trim() || existing.mnemonic,
        imageQuery: r.imageQuery?.trim() || existing.imageQuery,
        isEnriched,
        enrichedAt: isEnriched ? now : existing.enrichedAt,
        updatedAt: now,
      };
      toPut.push(merged);
      byWord.set(cleanWord, merged);
      updated++;
    } else {
      const id = cleanWord.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `custom-${now}`;
      const viMeaning = (r.viMeaning || '').trim();
      const exampleEn = (r.exampleEn || '').trim();
      const isEnriched: 0 | 1 = viMeaning && exampleEn ? 1 : 0;
      const initialTopics = normalizeCardTopics(incomingTopics.length > 0 ? incomingTopics : ['General']);
      const card: VocabCard = {
        id,
        word: cleanWord,
        rank: nextRank++,
        ipa: (r.ipa || '').trim(),
        ipaUk: (r.ipa || '').trim(),
        pos: (r.pos || '').trim(),
        topic: initialTopics[0],
        topics: initialTopics,
        viMeaning,
        enDefinition: (r.enDefinition || '').trim(),
        exampleEn,
        exampleVi: (r.exampleVi || '').trim(),
        mnemonic: (r.mnemonic || '').trim(),
        imageQuery: (r.imageQuery || '').trim(),
        source: 'custom',
        isEnriched,
        enrichedAt: isEnriched ? now : undefined,
        status: 'new',
        interval: 0,
        easeFactor: 2.5,
        repetitions: 0,
        lapses: 0,
        nextReviewDate: 0,
        updatedAt: now,
      };
      toPut.push(card);
      byWord.set(cleanWord, card);
      added++;
    }
  }

  if (toPut.length > 0) {
    await db.words.bulkPut(toPut);
    markWordsDirty(toPut.map((w) => w.id));
  }
  return { added, updated, skipped };
}

export async function resetAllProgress(): Promise<void> {
  const now = Date.now();
  const touchedIds: string[] = [];
  await db.transaction('rw', db.words, db.dailyLogs, db.reviewEvents, async () => {
    await db.words.toCollection().modify((card) => {
      if (card.status !== 'new' || card.lastReviewedAt || card.lapses > 0 || card.repetitions > 0) {
        touchedIds.push(card.id);
        card.updatedAt = now;
      }
      card.status = 'new';
      card.interval = 0;
      card.easeFactor = 2.5;
      card.repetitions = 0;
      card.lapses = 0;
      card.nextReviewDate = 0;
      delete card.lastReviewedAt;
    });
    await db.dailyLogs.clear();
    await db.reviewEvents.clear();
  });
  if (touchedIds.length > 0) markWordsDirty(touchedIds);
  markProfileDirty();
}
