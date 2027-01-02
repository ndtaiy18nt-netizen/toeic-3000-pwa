import { db } from '../db/database';
import { hasActiveAiKey } from './settingsStore';
import {
  TOEIC_TOPICS,
  type AiEnrichmentResult,
  type AppSettings,
  type ToeicTopic,
  type VocabCard,
} from '../types/vocab';
import { getCardTopics, normalizeCardTopics } from '../utils/topicTags';
import { markWordsDirty } from './syncTracker';

const BATCH_CHUNK_SIZE = 4;
const BATCH_DELAY_MS = 1200;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

function stripJsonFences(raw: string): string {
  let s = raw.trim();
  if (s.startsWith('```')) {
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  const firstBrace = s.indexOf('{');
  const firstBracket = s.indexOf('[');
  if (firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)) {
    const lastBracket = s.lastIndexOf(']');
    if (lastBracket > firstBracket) return s.slice(firstBracket, lastBracket + 1);
  }
  if (firstBrace !== -1) {
    const lastBrace = s.lastIndexOf('}');
    if (lastBrace > firstBrace) return s.slice(firstBrace, lastBrace + 1);
  }
  return s;
}

function coerceTopic(raw: unknown, fallback: ToeicTopic): ToeicTopic {
  if (typeof raw !== 'string') return fallback;
  const norm = raw.trim().toLowerCase();
  const exact = TOEIC_TOPICS.find((t) => t.toLowerCase() === norm);
  if (exact) return exact;
  if (norm.includes('doctor') || norm.includes('clinical') || norm.includes('physician') || norm.includes('bác sĩ') || norm.includes('symptom') || norm.includes('diagnos'))
    return 'Medical: Doctor';
  if (norm.includes('lab') || norm.includes('specimen') || norm.includes('xét nghiệm') || norm.includes('ktv') || norm.includes('phlebotom') || norm.includes('hematol'))
    return 'Medical: Lab Tech';
  if (norm.includes('triage') || norm.includes('lễ tân') || (norm.includes('reception') && (norm.includes('med') || norm.includes('clinic') || norm.includes('hospital') || norm.includes('patient'))))
    return 'Medical: Reception';
  if (norm.includes('financ') || norm.includes('bank') || norm.includes('money')) return 'Finance & Banking';
  if (norm.includes('hr') || norm.includes('recruit') || norm.includes('human')) return 'HR & Recruitment';
  if (norm.includes('market') || norm.includes('sales') || norm.includes('advert')) return 'Marketing & Sales';
  if (norm.includes('travel') || norm.includes('logistic') || norm.includes('ship')) return 'Travel & Logistics';
  if (norm.includes('manufactur') || norm.includes('factory') || norm.includes('prod')) return 'Manufacturing';
  if (norm.includes('office') || norm.includes('admin')) return 'Office';
  if (norm.includes('tech') || norm.includes('computer') || norm.includes('media') || norm.includes('software') || norm.includes('internet'))
    return 'Technology & Media';
  if (norm.includes('dining') || norm.includes('food') || norm.includes('health') || norm.includes('medical') || norm.includes('house') || norm.includes('home'))
    return 'Dining, Health & Housing';
  if (norm.includes('daily') || norm.includes('business')) return 'Daily Business';
  return fallback;
}

function formatIpa(val: unknown, fallback = ''): string {
  if (typeof val !== 'string' || !val.trim()) return fallback;
  const core = val.trim().replace(/^\/+|\/+$/g, '');
  return core ? `/${core}/` : fallback;
}

function normalizeEnrichment(obj: Record<string, unknown>, fallbackCard: Pick<VocabCard, 'ipa' | 'pos' | 'topic' | 'word'>): AiEnrichmentResult {
  const viMeaning = typeof obj.viMeaning === 'string' ? obj.viMeaning.trim() : '';
  const exampleEn = typeof obj.exampleEn === 'string' ? obj.exampleEn.trim() : '';
  const exampleVi = typeof obj.exampleVi === 'string' ? obj.exampleVi.trim() : '';
  if (!viMeaning || !exampleEn) {
    throw new Error(`Dữ liệu AI trả về thiếu trường bắt buộc cho từ "${fallbackCard.word}".`);
  }

  return {
    ipa: formatIpa(obj.ipa, fallbackCard.ipa),
    pos: typeof obj.pos === 'string' && obj.pos.trim() ? obj.pos.trim() : fallbackCard.pos,
    viMeaning,
    topic: coerceTopic(
      obj.topic,
      TOEIC_TOPICS.includes(fallbackCard.topic as ToeicTopic)
        ? (fallbackCard.topic as ToeicTopic)
        : 'General'
    ),
    exampleEn,
    exampleVi,
    mnemonic: typeof obj.mnemonic === 'string' ? obj.mnemonic.trim() : '',
    imageQuery:
      typeof obj.imageQuery === 'string' && obj.imageQuery.trim()
        ? obj.imageQuery.trim()
        : `${fallbackCard.word} business`,
  };
}

class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function callAiRaw(prompt: string, settings: AppSettings, signal?: AbortSignal): Promise<string> {
  if (!hasActiveAiKey(settings)) {
    throw new Error('Chưa cấu hình API Key trong phần Cài đặt.');
  }

  if (settings.aiProvider === 'gemini') {
    const model = settings.geminiModel.trim() || 'gemini-2.5-flash';
    const key = settings.geminiApiKey.trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.25,
          maxOutputTokens: 2048,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new HttpStatusError(res.status, `Gemini API lỗi ${res.status}: ${errText.slice(0, 180)}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('Gemini API không trả về nội dung JSON hợp lệ.');
    }
    return text;
  }

  // OpenAI-compatible (OpenAI, Groq, OpenRouter, etc.)
  const baseUrl = settings.openaiBaseUrl.trim().replace(/\/+$/, '');
  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const model = settings.openaiModel.trim() || 'gpt-4o-mini';
  const apiKey = settings.openaiApiKey.trim();

  const doPost = async (withResponseFormat: boolean) => {
    const payload: Record<string, unknown> = {
      model,
      temperature: 0.25,
      messages: [
        {
          role: 'system',
          content: 'You are a concise TOEIC vocabulary teacher for Vietnamese learners. Always respond ONLY with valid JSON.',
        },
        { role: 'user', content: prompt },
      ],
    };
    if (withResponseFormat) {
      payload.response_format = { type: 'json_object' };
    }

    return fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal,
      body: JSON.stringify(payload),
    });
  };

  let res = await doPost(true);
  if (res.status === 400) {
    const errText = await res.text().catch(() => '');
    if (errText.toLowerCase().includes('response_format') || errText.toLowerCase().includes('json_object')) {
      res = await doPost(false);
    } else {
      throw new HttpStatusError(400, `AI API lỗi 400: ${errText.slice(0, 180)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new HttpStatusError(res.status, `AI API lỗi ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('API không trả về nội dung JSON.');
  }
  return content;
}

async function callWithRetry(
  prompt: string,
  settings: AppSettings,
  signal?: AbortSignal,
  onRetryStatus?: (msg: string) => void
): Promise<string> {
  const delays = [3000, 6000];
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await callAiRaw(prompt, settings, signal);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      const is429 = err instanceof HttpStatusError && err.status === 429;
      if (is429 && attempt < delays.length) {
        const waitMs = delays[attempt];
        onRetryStatus?.(`Gặp giới hạn tốc độ (429), tạm nghỉ ${waitMs / 1000}s rồi thử lại...`);
        await sleep(waitMs, signal);
        continue;
      }
      throw err;
    }
  }
  throw new Error('Không thể gọi AI sau nhiều lần thử.');
}

function buildSinglePrompt(word: string, existingPos = '', existingDef = ''): string {
  return `Hãy cung cấp thông tin học từ vựng TOEIC ngắn gọn, chính xác cho người Việt học tiếng Anh.
Từ vựng: "${word}"${existingPos ? ` (từ loại gợi ý: ${existingPos})` : ''}${existingDef ? ` (nghĩa Anh: ${existingDef})` : ''}

Trả về DUY NHẤT 1 JSON object có đúng các key sau:
{
  "ipa": "phiên âm IPA chuẩn US nằm trong dấu /.../",
  "pos": "từ loại viết tắt như n. / v. / adj. / adv.",
  "viMeaning": "nghĩa tiếng Việt ngắn gọn, sát ngữ cảnh TOEIC (tối đa 10 từ)",
  "topic": "chọn ĐÚNG 1 trong ${TOEIC_TOPICS.length} giá trị: ${TOEIC_TOPICS.join(' | ')}",
  "exampleEn": "1 câu ví dụ tiếng Anh ngắn gọn công sở/TOEIC (phải chứa nguyên từ '${word}')",
  "exampleVi": "dịch tiếng Việt tự nhiên của câu ví dụ",
  "mnemonic": "mẹo nhớ ngắn gọn 1 câu (gốc từ/cách liên tưởng), để chuỗi rỗng nếu không thật sự hay",
  "imageQuery": "2-3 từ khóa tiếng Anh cụ thể mô tả vật thể/bối cảnh dễ tìm ảnh minh họa"
}`;
}

function buildBatchPrompt(cards: VocabCard[]): string {
  const list = cards
    .map((c) => `- "${c.word}"${c.pos ? ` (${c.pos})` : ''}${c.enDefinition ? `: ${c.enDefinition.slice(0, 80)}` : ''}`)
    .join('\n');

  return `Hãy cung cấp thông tin học từ vựng TOEIC ngắn gọn, chính xác cho người Việt học tiếng Anh cho TẤT CẢ các từ sau:
${list}

Trả về DUY NHẤT 1 JSON object với key là "items" chứa mảng các object, mỗi object có đúng các key:
{
  "items": [
    {
      "word": "từ tiếng Anh gốc (viết thường chính xác như danh sách)",
      "ipa": "phiên âm IPA US nằm trong /.../",
      "pos": "n. / v. / adj. / adv.",
      "viMeaning": "nghĩa tiếng Việt ngắn gọn sát ngữ cảnh TOEIC",
      "topic": "chọn ĐÚNG 1 trong ${TOEIC_TOPICS.length} giá trị: ${TOEIC_TOPICS.join(' | ')}",
      "exampleEn": "1 câu ví dụ ngắn ngữ cảnh công sở/TOEIC chứa nguyên từ gốc",
      "exampleVi": "bản dịch tiếng Việt tự nhiên",
      "mnemonic": "mẹo nhớ nhanh 1 câu (hoặc chuỗi rỗng)",
      "imageQuery": "2-3 từ khóa tiếng Anh cụ thể để tìm ảnh minh họa"
    }
  ]
}`;
}

export async function enrichSingleWord(
  card: Pick<VocabCard, 'word' | 'ipa' | 'pos' | 'topic' | 'enDefinition'>,
  settings: AppSettings,
  signal?: AbortSignal,
  onRetryStatus?: (msg: string) => void
): Promise<AiEnrichmentResult> {
  const raw = await callWithRetry(
    buildSinglePrompt(card.word, card.pos, card.enDefinition),
    settings,
    signal,
    onRetryStatus
  );
  const parsed = JSON.parse(stripJsonFences(raw)) as Record<string, unknown>;
  return normalizeEnrichment(parsed, card);
}

export async function enrichAndSaveCard(
  card: VocabCard,
  settings: AppSettings,
  signal?: AbortSignal
): Promise<VocabCard> {
  const result = await enrichSingleWord(card, settings, signal);
  const nextTopics = normalizeCardTopics([...getCardTopics(card), result.topic]);
  const now = Date.now();
  const updated: VocabCard = {
    ...card,
    ipa: result.ipa || card.ipa,
    ipaUk: card.ipaUk || result.ipa,
    pos: result.pos || card.pos,
    viMeaning: result.viMeaning,
    topic: nextTopics[0],
    topics: nextTopics,
    exampleEn: result.exampleEn,
    exampleVi: result.exampleVi,
    mnemonic: result.mnemonic,
    imageQuery: result.imageQuery,
    isEnriched: 1,
    enrichedAt: now,
    updatedAt: now,
  };
  await db.words.put(updated);
  markWordsDirty([updated.id]);
  return updated;
}

export async function enrichBatchChunk(
  cards: VocabCard[],
  settings: AppSettings,
  signal?: AbortSignal,
  onRetryStatus?: (msg: string) => void
): Promise<Record<string, AiEnrichmentResult>> {
  const raw = await callWithRetry(buildBatchPrompt(cards), settings, signal, onRetryStatus);
  const parsed = JSON.parse(stripJsonFences(raw)) as Record<string, unknown> | Array<Record<string, unknown>>;
  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { items?: unknown }).items)
    ? ((parsed as { items: Array<Record<string, unknown>> }).items)
    : [];

  const byWord = new Map(cards.map((c) => [c.word.toLowerCase(), c]));
  const resultMap: Record<string, AiEnrichmentResult> = {};

  for (const item of items) {
    const w = typeof item.word === 'string' ? item.word.trim().toLowerCase() : '';
    const card = byWord.get(w);
    if (!card) continue;
    try {
      resultMap[card.id] = normalizeEnrichment(item, card);
    } catch {
      // Missing fields for this word; caller will retry individually if needed
    }
  }
  return resultMap;
}

export interface BatchEnrichCallbacks {
  onProgress: (info: {
    done: number;
    total: number;
    failed: number;
    currentWords: string[];
    statusText: string;
  }) => void;
  onCardEnriched?: (card: VocabCard) => void;
  signal?: AbortSignal;
}

export async function runBatchEnrichment(
  cards: VocabCard[],
  settings: AppSettings,
  callbacks: BatchEnrichCallbacks
): Promise<{ succeeded: number; failed: number; cancelled: boolean }> {
  const total = cards.length;
  let done = 0;
  let succeeded = 0;
  let failed = 0;
  let cancelled = false;

  for (let i = 0; i < total; i += BATCH_CHUNK_SIZE) {
    if (callbacks.signal?.aborted) {
      cancelled = true;
      break;
    }

    const chunk = cards.slice(i, i + BATCH_CHUNK_SIZE);
    const wordNames = chunk.map((c) => c.word);
    callbacks.onProgress({
      done,
      total,
      failed,
      currentWords: wordNames,
      statusText: `Đang gọi AI bổ sung cụm từ: ${wordNames.join(', ')}...`,
    });

    let chunkResults: Record<string, AiEnrichmentResult> = {};
    try {
      chunkResults = await enrichBatchChunk(chunk, settings, callbacks.signal, (retryMsg) => {
        callbacks.onProgress({
          done,
          total,
          failed,
          currentWords: wordNames,
          statusText: retryMsg,
        });
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        cancelled = true;
        break;
      }
      // Fallback: try one by one if batch response failed to parse or returned unexpected format
      for (const single of chunk) {
        if (callbacks.signal?.aborted) {
          cancelled = true;
          break;
        }
        try {
          const res = await enrichSingleWord(single, settings, callbacks.signal);
          chunkResults[single.id] = res;
        } catch (singleErr) {
          if ((singleErr as Error)?.name === 'AbortError') {
            cancelled = true;
            break;
          }
          console.warn('Single enrich failed for', single.word, singleErr);
        }
      }
      if (cancelled) break;
    }

    const toSave: VocabCard[] = [];
    const batchNow = Date.now();
    for (const card of chunk) {
      const res = chunkResults[card.id];
      if (res) {
        const nextTopics = normalizeCardTopics([...getCardTopics(card), res.topic]);
        const updated: VocabCard = {
          ...card,
          ipa: res.ipa || card.ipa,
          ipaUk: card.ipaUk || res.ipa,
          pos: res.pos || card.pos,
          viMeaning: res.viMeaning,
          topic: nextTopics[0],
          topics: nextTopics,
          exampleEn: res.exampleEn,
          exampleVi: res.exampleVi,
          mnemonic: res.mnemonic,
          imageQuery: res.imageQuery,
          isEnriched: 1,
          enrichedAt: batchNow,
          updatedAt: batchNow,
        };
        toSave.push(updated);
        succeeded += 1;
        callbacks.onCardEnriched?.(updated);
      } else {
        failed += 1;
      }
      done += 1;
    }

    if (toSave.length > 0) {
      await db.words.bulkPut(toSave);
      markWordsDirty(toSave.map((w) => w.id));
    }

    callbacks.onProgress({
      done,
      total,
      failed,
      currentWords: wordNames,
      statusText: done >= total ? 'Đã hoàn tất làm giàu dữ liệu!' : 'Đang tạm nghỉ ngắn tránh lỗi 429...',
    });

    if (i + BATCH_CHUNK_SIZE < total && !callbacks.signal?.aborted) {
      try {
        await sleep(BATCH_DELAY_MS, callbacks.signal);
      } catch {
        cancelled = true;
        break;
      }
    }
  }

  return { succeeded, failed, cancelled };
}

export async function testAiConnection(settings: AppSettings): Promise<AiEnrichmentResult> {
  return enrichSingleWord(
    { word: 'contract', ipa: '/ˈkɑːntrækt/', pos: 'n.', topic: 'Daily Business', enDefinition: 'legal agreement' },
    settings
  );
}
