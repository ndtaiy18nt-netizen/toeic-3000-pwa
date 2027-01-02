import { db } from '../db/database';
import {
  TOEIC_TOPICS,
  TOPIC_META,
  type CustomTopicTag,
  type HealthcareTopic,
  type TagColorKey,
  type TopicTag,
  type VocabCard,
} from '../types/vocab';
import { getCardTopics, normalizeCardTopics } from '../utils/topicTags';
import { markTopicDeleted, markTopicsDirty, markWordsDirty } from './syncTracker';

/**
 * Broad cross-tags (~65-70 practical clinical, lab, front-desk & foundational hospital words per role)
 * applied non-destructively to existing TOEIC words while keeping their original primary topic first.
 */
export const BROAD_HEALTHCARE_CROSS_TAGS: Record<HealthcareTopic, Set<string>> = {
  'Medical: Doctor': new Set([
    'accident', 'aid', 'ambulance', 'arm', 'bacteria', 'bandage', 'blood', 'body', 'bone',
    'brain', 'breath', 'breathe', 'burn', 'cancer', 'chest', 'cold', 'cough', 'coughing',
    'cure', 'cut', 'dead', 'death', 'dentist', 'diet', 'disease', 'doctor', 'drug', 'ear',
    'emergency', 'exercise', 'eye', 'face', 'fever', 'finger', 'foot', 'head', 'headache',
    'health', 'healthy', 'heart', 'hospital', 'hurt', 'ill', 'illness', 'infect', 'infected',
    'infection', 'injure', 'injured', 'injury', 'leg', 'lung', 'medical', 'medicine', 'mental',
    'mouth', 'muscle', 'neck', 'needle', 'nerve', 'nurse', 'operation', 'pain', 'painful',
    'patient', 'pregnant', 'pressure', 'recover', 'recovery', 'rest', 'sick', 'skin',
    'specialist', 'stomach', 'stress', 'suffer', 'swelling', 'tablet', 'temperature', 'throat',
    'tired', 'tooth', 'treat', 'treatment', 'unconscious', 'weak', 'weight', 'wound',
  ]),
  'Medical: Lab Tech': new Set([
    'accurate', 'acid', 'amount', 'analysis', 'average', 'bacteria', 'bottle', 'calculate',
    'cell', 'chart', 'check', 'chemical', 'chemistry', 'clean', 'code', 'compare', 'condition',
    'confirm', 'container', 'correct', 'count', 'culture', 'cup', 'data', 'degree', 'detect',
    'device', 'dry', 'equipment', 'error', 'evidence', 'exact', 'examine', 'experiment',
    'false', 'filter', 'flow', 'fluid', 'freeze', 'frozen', 'gas', 'glass', 'glove', 'handle',
    'heat', 'identify', 'indicate', 'instrument', 'label', 'level', 'limit', 'liquid', 'machine',
    'mark', 'material', 'measure', 'measurement', 'method', 'mix', 'mixture', 'monitor',
    'negative', 'normal', 'observe', 'plastic', 'positive', 'pour', 'prepare', 'process',
    'pure', 'quality', 'range', 'rate', 'record', 'repeat', 'report', 'result', 'safe',
    'safety', 'sample', 'scale', 'science', 'scientific', 'seal', 'separate', 'solid',
    'solution', 'standard', 'store', 'substance', 'system', 'technique', 'temperature', 'test',
    'testing', 'tube', 'unit', 'valid', 'value', 'verify', 'volume', 'wash', 'water', 'weight',
  ]),
  'Medical: Reception': new Set([
    'account', 'address', 'answer', 'apologize', 'appointment', 'arrange', 'arrive', 'assist',
    'assistance', 'available', 'bill', 'book', 'building', 'call', 'cancel', 'card', 'care',
    'cash', 'chair', 'charge', 'check', 'client', 'comfortable', 'complain', 'complaint',
    'confirm', 'contact', 'copy', 'cost', 'counter', 'credit', 'customer', 'date', 'delay',
    'department', 'desk', 'direction', 'discount', 'document', 'door', 'email', 'emergency',
    'entrance', 'exit', 'explain', 'fee', 'file', 'fill', 'floor', 'form', 'front', 'guide',
    'help', 'hospital', 'hour', 'identify', 'information', 'insurance', 'list', 'locate',
    'manager', 'map', 'message', 'name', 'note', 'number', 'office', 'open', 'parking',
    'patient', 'pay', 'payment', 'phone', 'policy', 'price', 'print', 'private', 'queue',
    'quiet', 'receipt', 'reception', 'record', 'refund', 'register', 'reply', 'request',
    'reserve', 'room', 'schedule', 'seat', 'service', 'sheet', 'sign', 'signature', 'sorry',
    'specialist', 'staff', 'stamp', 'support', 'telephone', 'ticket', 'time', 'today',
    'tomorrow', 'total', 'translate', 'visit', 'visitor', 'wait', 'waiting', 'welcome',
  ]),
};

export function getAutoCrossTagsForWord(word: string, baseTopic: TopicTag): TopicTag[] {
  const w = word.trim().toLowerCase();
  const out: TopicTag[] = [baseTopic];
  const roles: HealthcareTopic[] = ['Medical: Doctor', 'Medical: Lab Tech', 'Medical: Reception'];
  for (const role of roles) {
    if (BROAD_HEALTHCARE_CROSS_TAGS[role].has(w) && !out.includes(role)) {
      out.push(role);
    }
  }
  return normalizeCardTopics(out, baseTopic);
}

function slugifyTag(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'tag';
}

function assertValidTagName(name: string, existing: CustomTopicTag[], ignoreId?: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('Vui lòng nhập tên tag chủ đề.');
  if (clean.length > 40) throw new Error('Tên tag tối đa 40 ký tự.');

  const lower = clean.toLowerCase();
  if (lower === 'all' || lower === 'healthcare') {
    throw new Error('Tên tag này trùng với bộ lọc hệ thống.');
  }
  for (const t of TOEIC_TOPICS) {
    if (t.toLowerCase() === lower || TOPIC_META[t].labelVi.toLowerCase() === lower) {
      throw new Error(`Tên tag "${clean}" đã trùng với chủ đề có sẵn.`);
    }
  }
  const clash = existing.find((c) => c.id !== ignoreId && c.name.trim().toLowerCase() === lower);
  if (clash) {
    throw new Error(`Tag "${clean}" đã tồn tại.`);
  }
  return clean;
}

export async function createCustomTopic(
  name: string,
  color: TagColorKey,
  description = ''
): Promise<CustomTopicTag> {
  const existing = await db.customTopics.toArray();
  const cleanName = assertValidTagName(name, existing);
  const now = Date.now();
  const tag: CustomTopicTag = {
    id: `tag-${slugifyTag(cleanName)}-${now.toString(36)}`,
    name: cleanName,
    color,
    description: description.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
  await db.customTopics.put(tag);
  markTopicsDirty([tag.id]);
  return tag;
}

export async function updateCustomTopic(
  id: string,
  patch: { name?: string; color?: TagColorKey; description?: string }
): Promise<CustomTopicTag> {
  const existing = await db.customTopics.toArray();
  const current = existing.find((c) => c.id === id);
  if (!current) throw new Error('Không tìm thấy tag chủ đề.');

  const nextName =
    patch.name !== undefined ? assertValidTagName(patch.name, existing, id) : current.name;
  const updated: CustomTopicTag = {
    ...current,
    name: nextName,
    color: patch.color ?? current.color,
    description:
      patch.description !== undefined ? patch.description.trim() || undefined : current.description,
    updatedAt: Date.now(),
  };
  await db.customTopics.put(updated);
  markTopicsDirty([updated.id]);
  return updated;
}

export async function deleteCustomTopic(id: string): Promise<{ affectedWords: number }> {
  let affectedWords = 0;
  const affectedIds: string[] = [];
  const now = Date.now();
  await db.transaction('rw', db.words, db.customTopics, async () => {
    const cards = await db.words.where('topics').equals(id).distinct().toArray();
    const toPut: VocabCard[] = [];
    for (const card of cards) {
      const remaining = getCardTopics(card).filter((t) => t !== id);
      const nextTopics = normalizeCardTopics(remaining);
      toPut.push({
        ...card,
        topics: nextTopics,
        topic: nextTopics[0],
        updatedAt: now,
      });
      affectedIds.push(card.id);
    }
    if (toPut.length > 0) {
      await db.words.bulkPut(toPut);
      affectedWords = toPut.length;
    }
    await db.customTopics.delete(id);
  });
  markTopicDeleted(id);
  if (affectedIds.length > 0) {
    markWordsDirty(affectedIds);
  }
  return { affectedWords };
}

export async function setWordTopics(
  wordId: string,
  nextTopics: TopicTag[]
): Promise<VocabCard | null> {
  const card = await db.words.get(wordId);
  if (!card) return null;
  const normalized = normalizeCardTopics(nextTopics);
  const updated: VocabCard = {
    ...card,
    topics: normalized,
    topic: normalized[0],
    updatedAt: Date.now(),
  };
  await db.words.put(updated);
  markWordsDirty([wordId]);
  return updated;
}

export async function promotePrimaryTopic(
  wordId: string,
  tagId: TopicTag
): Promise<VocabCard | null> {
  const card = await db.words.get(wordId);
  if (!card) return null;
  const rest = getCardTopics(card).filter((t) => t !== tagId);
  const nextTopics = normalizeCardTopics([tagId, ...rest]);
  const updated: VocabCard = {
    ...card,
    topics: nextTopics,
    topic: nextTopics[0],
    updatedAt: Date.now(),
  };
  await db.words.put(updated);
  markWordsDirty([wordId]);
  return updated;
}

export async function bulkUpdateWordTopics(
  wordIds: string[],
  addTags: TopicTag[],
  removeTags: TopicTag[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(wordIds));
  if (uniqueIds.length === 0) return 0;
  const removeSet = new Set(removeTags);
  const now = Date.now();
  let updatedCount = 0;
  const dirtyIds: string[] = [];

  await db.transaction('rw', db.words, async () => {
    const cards = await db.words.bulkGet(uniqueIds);
    const toPut: VocabCard[] = [];
    for (const card of cards) {
      if (!card) continue;
      const cur = getCardTopics(card);
      const filtered = removeSet.size > 0 ? cur.filter((t) => !removeSet.has(t)) : cur.slice();
      for (const add of addTags) {
        if (!filtered.includes(add)) filtered.push(add);
      }
      const nextTopics = normalizeCardTopics(filtered);
      toPut.push({
        ...card,
        topics: nextTopics,
        topic: nextTopics[0],
        updatedAt: now,
      });
      dirtyIds.push(card.id);
    }
    if (toPut.length > 0) {
      await db.words.bulkPut(toPut);
      updatedCount = toPut.length;
    }
  });
  if (dirtyIds.length > 0) {
    markWordsDirty(dirtyIds);
  }
  return updatedCount;
}
