import { db, loadCustomAppAvatar, saveCustomAppAvatar } from './database';
import { loadSettings, patchSettings } from '../services/settingsStore';
import {
  TOEIC_TOPICS,
  type BackupPayload,
  type DailyLog,
  type ReviewEvent,
  type ToeicTopic,
  type VocabCard,
} from '../types/vocab';

function getDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function exportBackupJson(): Promise<{ wordsCount: number; logsCount: number; eventsCount: number }> {
  const [words, dailyLogs, reviewEvents, customAppAvatar] = await Promise.all([
    db.words.toArray(),
    db.dailyLogs.toArray(),
    db.reviewEvents.toArray(),
    loadCustomAppAvatar(),
  ]);
  const settings = loadSettings();

  // Intentionally exclude API keys from backup file for security
  const payload: BackupPayload = {
    schemaVersion: 2,
    app: 'toeic-3000-pwa',
    exportedAt: new Date().toISOString(),
    words,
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

  return { wordsCount: words.length, logsCount: dailyLogs.length, eventsCount: reviewEvents.length };
}

export interface ParsedCustomWord {
  word: string;
  ipa?: string;
  pos?: string;
  topic?: ToeicTopic;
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
    results.push({
      word,
      ipa: pick(r, ['ipa', 'phonetic'], 1),
      pos: pick(r, ['pos', 'partofspeech', 'type'], 2),
      topic: coerceTopic(pick(r, ['topic', 'category'], 3)),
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
        words.push({
          word: w,
          ipa: typeof item.ipa === 'string' ? item.ipa : '',
          pos: typeof item.pos === 'string' ? item.pos : '',
          topic: coerceTopic(item.topic),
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
  const cleanWords: VocabCard[] = payload.words
    .filter((w) => w && typeof w.word === 'string' && w.word.trim().length > 0)
    .map((w, idx) => {
      const id = w.id || w.word.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const isEnriched: 0 | 1 = w.viMeaning?.trim() && w.exampleEn?.trim() ? 1 : w.isEnriched ? 1 : 0;
      return {
        ...w,
        id,
        word: w.word.trim().toLowerCase(),
        rank: Number(w.rank) || idx + 1,
        ipa: w.ipa || '',
        ipaUk: w.ipaUk || w.ipa || '',
        pos: w.pos || '',
        topic: coerceTopic(w.topic),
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
          topic: coerceTopic(e.topic),
          rating: e.rating,
          wasNew: e.wasNew ? 1 : 0,
          date: e.date,
          timestamp: e.timestamp,
        }))
    : [];

  await db.transaction('rw', db.words, db.dailyLogs, db.reviewEvents, async () => {
    if (mode === 'replace') {
      await db.words.clear();
      await db.dailyLogs.clear();
      await db.reviewEvents.clear();
      await db.words.bulkPut(cleanWords);
      await db.dailyLogs.bulkPut(cleanLogs);
      if (cleanEvents.length > 0) await db.reviewEvents.bulkAdd(cleanEvents);
    } else {
      // Merge: prefer more recently reviewed or enriched records
      const existingWords = await db.words.toArray();
      const existingMap = new Map(existingWords.map((e) => [e.id, e]));
      const toPut: VocabCard[] = [];

      for (const incoming of cleanWords) {
        const cur = existingMap.get(incoming.id);
        if (!cur) {
          toPut.push(incoming);
        } else {
          const keepIncomingProgress = (incoming.lastReviewedAt || 0) >= (cur.lastReviewedAt || 0);
          const preferIncomingContent = incoming.isEnriched === 1 && (cur.isEnriched === 0 || (incoming.enrichedAt || 0) >= (cur.enrichedAt || 0));

          toPut.push({
            ...cur,
            ...(preferIncomingContent
              ? {
                  ipa: incoming.ipa || cur.ipa,
                  ipaUk: incoming.ipaUk || cur.ipaUk,
                  pos: incoming.pos || cur.pos,
                  topic: incoming.topic || cur.topic,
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
        const newEvents = cleanEvents.filter((ev) => !existingKeys.has(`${ev.wordId}|${ev.timestamp}`));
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
    if (existing) {
      const viMeaning = r.viMeaning?.trim() || existing.viMeaning;
      const exampleEn = r.exampleEn?.trim() || existing.exampleEn;
      const isEnriched: 0 | 1 = viMeaning && exampleEn ? 1 : existing.isEnriched;
      const merged: VocabCard = {
        ...existing,
        ipa: r.ipa?.trim() || existing.ipa,
        pos: r.pos?.trim() || existing.pos,
        topic: r.topic || existing.topic,
        viMeaning,
        enDefinition: r.enDefinition?.trim() || existing.enDefinition,
        exampleEn,
        exampleVi: r.exampleVi?.trim() || existing.exampleVi,
        mnemonic: r.mnemonic?.trim() || existing.mnemonic,
        imageQuery: r.imageQuery?.trim() || existing.imageQuery,
        isEnriched,
        enrichedAt: isEnriched ? Date.now() : existing.enrichedAt,
      };
      toPut.push(merged);
      byWord.set(cleanWord, merged);
      updated++;
    } else {
      const id = cleanWord.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `custom-${Date.now()}`;
      const viMeaning = (r.viMeaning || '').trim();
      const exampleEn = (r.exampleEn || '').trim();
      const isEnriched: 0 | 1 = viMeaning && exampleEn ? 1 : 0;
      const card: VocabCard = {
        id,
        word: cleanWord,
        rank: nextRank++,
        ipa: (r.ipa || '').trim(),
        ipaUk: (r.ipa || '').trim(),
        pos: (r.pos || '').trim(),
        topic: r.topic || 'General',
        viMeaning,
        enDefinition: (r.enDefinition || '').trim(),
        exampleEn,
        exampleVi: (r.exampleVi || '').trim(),
        mnemonic: (r.mnemonic || '').trim(),
        imageQuery: (r.imageQuery || '').trim(),
        source: 'custom',
        isEnriched,
        enrichedAt: isEnriched ? Date.now() : undefined,
        status: 'new',
        interval: 0,
        easeFactor: 2.5,
        repetitions: 0,
        lapses: 0,
        nextReviewDate: 0,
      };
      toPut.push(card);
      byWord.set(cleanWord, card);
      added++;
    }
  }

  if (toPut.length > 0) {
    await db.words.bulkPut(toPut);
  }
  return { added, updated, skipped };
}

export async function resetAllProgress(): Promise<void> {
  await db.transaction('rw', db.words, db.dailyLogs, db.reviewEvents, async () => {
    await db.words.toCollection().modify((card) => {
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
}
