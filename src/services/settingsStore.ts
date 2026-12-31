import { useEffect, useState } from 'react';
import type { AppSettings } from '../types/vocab';

const STORAGE_KEY = 'toeic3000_settings_v1';
const SETTINGS_EVENT = 'toeic3000:settings-changed';

export const DEFAULT_SETTINGS: AppSettings = {
  dailyNewLimit: 20,
  dailyReviewLimit: 100,
  accent: 'US',
  speechRate: 1,
  autoPlayAudio: false,
  theme: 'light',
  aiProvider: 'gemini',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  pexelsApiKey: '',
  unsplashAccessKey: '',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      dailyNewLimit: Math.max(1, Math.min(500, Number(parsed.dailyNewLimit) || DEFAULT_SETTINGS.dailyNewLimit)),
      dailyReviewLimit: Math.max(1, Math.min(1000, Number(parsed.dailyReviewLimit) || DEFAULT_SETTINGS.dailyReviewLimit)),
      speechRate: parsed.speechRate === 0.75 ? 0.75 : 1,
      accent: parsed.accent === 'UK' ? 'UK' : 'US',
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      aiProvider: parsed.aiProvider === 'openai-compatible' ? 'openai-compatible' : 'gemini',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function applyThemeToDocument(theme: 'light' | 'dark'): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function saveSettings(next: AppSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  applyThemeToDocument(next.theme);
  window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: next }));
}

export function patchSettings(partial: Partial<AppSettings>): AppSettings {
  const updated = { ...loadSettings(), ...partial };
  saveSettings(updated);
  return updated;
}

export function hasActiveAiKey(settings: AppSettings): boolean {
  if (settings.aiProvider === 'gemini') {
    return settings.geminiApiKey.trim().length > 0;
  }
  return settings.openaiApiKey.trim().length > 0 && settings.openaiBaseUrl.trim().length > 0;
}

export function getActiveAiLabel(settings: AppSettings): string {
  if (settings.aiProvider === 'gemini') {
    return `Gemini · ${settings.geminiModel.trim() || 'gemini-2.5-flash'}`;
  }
  return `${settings.openaiModel.trim() || 'gpt-4o-mini'}`;
}

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  useEffect(() => {
    applyThemeToDocument(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<AppSettings>;
      if (custom.detail) {
        setSettings(custom.detail);
      } else {
        setSettings(loadSettings());
      }
    };
    const storageHandler = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSettings(loadSettings());
      }
    };
    window.addEventListener(SETTINGS_EVENT, handler);
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener(SETTINGS_EVENT, handler);
      window.removeEventListener('storage', storageHandler);
    };
  }, []);

  return {
    settings,
    updateSettings: patchSettings,
    replaceSettings: saveSettings,
  };
}
