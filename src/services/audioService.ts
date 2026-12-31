import { db } from '../db/database';
import type { VocabCard } from '../types/vocab';

let currentAudio: HTMLAudioElement | null = null;

function stopActiveAudio(): void {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakText(text: string, accent: 'US' | 'UK' = 'US', rate: 0.75 | 1 = 1): Promise<void> {
  return new Promise((resolve) => {
    if (!text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }

    stopActiveAudio();
    const utterance = new SpeechSynthesisUtterance(text);
    const targetLang = accent === 'UK' ? 'en-GB' : 'en-US';
    utterance.lang = targetLang;
    utterance.rate = rate;

    const voices = window.speechSynthesis.getVoices();
    const exactVoice = voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase());
    const prefixVoice = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (exactVoice) utterance.voice = exactVoice;
    else if (prefixVoice) utterance.voice = prefixVoice;

    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}

function playAudioUrl(url: string, rate: 0.75 | 1): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      stopActiveAudio();
      const audio = new Audio(url);
      audio.playbackRate = rate;
      currentAudio = audio;

      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (currentAudio === audio) currentAudio = null;
        resolve(ok);
      };

      audio.onended = () => done(true);
      audio.onerror = () => done(false);
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.catch(() => done(false));
      }
      // Safety timeout so UI spinner never hangs forever
      setTimeout(() => done(true), 6000);
    } catch {
      resolve(false);
    }
  });
}

interface DictEntry {
  phonetic?: string;
  phonetics?: Array<{ text?: string; audio?: string }>;
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{ definition?: string; example?: string }>;
  }>;
}

export async function lookupDictionaryApi(
  word: string
): Promise<{
  audioUrlUs: string;
  audioUrlUk: string;
  ipa: string;
  enDefinition: string;
  pos: string;
} | null> {
  if (!navigator.onLine) return null;
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as DictEntry[];
    if (!Array.isArray(data) || data.length === 0) return null;

    const entry = data[0];
    let audioUrlUs = '';
    let audioUrlUk = '';
    let anyAudio = '';
    let ipa = entry.phonetic || '';

    for (const p of entry.phonetics || []) {
      if (!ipa && p.text) ipa = p.text;
      if (p.audio) {
        const lower = p.audio.toLowerCase();
        if (!anyAudio) anyAudio = p.audio;
        if (lower.includes('-us') || lower.includes('_us')) audioUrlUs = p.audio;
        if (lower.includes('-uk') || lower.includes('_uk') || lower.includes('-gb')) audioUrlUk = p.audio;
      }
    }

    const firstMeaning = entry.meanings?.[0];
    const enDefinition = firstMeaning?.definitions?.[0]?.definition || '';
    const posRaw = firstMeaning?.partOfSpeech || '';
    const posMap: Record<string, string> = {
      noun: 'n.',
      verb: 'v.',
      adjective: 'adj.',
      adverb: 'adv.',
      preposition: 'prep.',
      conjunction: 'conj.',
      pronoun: 'pron.',
    };

    return {
      audioUrlUs: audioUrlUs || anyAudio,
      audioUrlUk: audioUrlUk || anyAudio,
      ipa: ipa ? (ipa.startsWith('/') ? ipa : `/${ipa.replace(/^\/+|\/+$/g, '')}/`) : '',
      enDefinition,
      pos: posMap[posRaw.toLowerCase()] || '',
    };
  } catch {
    return null;
  }
}

export async function playWordAudio(
  card: VocabCard,
  accent: 'US' | 'UK' = 'US',
  rate: 0.75 | 1 = 1
): Promise<{ source: 'dictionary' | 'tts' }> {
  const cachedUrl = accent === 'UK' ? card.audioUrlUk || card.audioUrlUs : card.audioUrlUs || card.audioUrlUk;

  if (cachedUrl) {
    const ok = await playAudioUrl(cachedUrl, rate);
    if (ok) return { source: 'dictionary' };
  }

  if (navigator.onLine) {
    const info = await lookupDictionaryApi(card.word);
    if (info) {
      const updates: Partial<VocabCard> = {};
      if (info.audioUrlUs) updates.audioUrlUs = info.audioUrlUs;
      if (info.audioUrlUk) updates.audioUrlUk = info.audioUrlUk;
      if (!card.ipa && info.ipa) updates.ipa = info.ipa;
      if (!card.enDefinition && info.enDefinition) updates.enDefinition = info.enDefinition;
      if (!card.pos && info.pos) updates.pos = info.pos;

      if (Object.keys(updates).length > 0) {
        void db.words.update(card.id, updates);
      }

      const chosenUrl = accent === 'UK' ? info.audioUrlUk || info.audioUrlUs : info.audioUrlUs || info.audioUrlUk;
      if (chosenUrl) {
        const ok = await playAudioUrl(chosenUrl, rate);
        if (ok) return { source: 'dictionary' };
      }
    }
  }

  await speakText(card.word, accent, rate);
  return { source: 'tts' };
}
