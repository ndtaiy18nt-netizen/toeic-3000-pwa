import { useEffect, useState, type CSSProperties } from 'react';
import { BG_IMAGE_CHANGED_EVENT, loadCustomBgImage } from '../db/database';
import type { AppSettings, BgPreset } from '../types/vocab';
import { isApplyingRemoteSync, markProfileDirty } from './syncTracker';

const STORAGE_KEY = 'toeic3000_settings_v1';
const SETTINGS_EVENT = 'toeic3000:settings-changed';

export interface BgPresetMeta {
  id: BgPreset;
  labelVi: string;
  isDark: boolean;
  swatch: string;
  cssBackground: string;
}

export const BG_PRESETS: BgPresetMeta[] = [
  {
    id: 'default',
    labelVi: 'Mặc định',
    isDark: false,
    swatch: '#F6F7F9',
    cssBackground: '#F6F7F9',
  },
  {
    id: 'warm-paper',
    labelVi: 'Giấy ấm',
    isDark: false,
    swatch: '#FBF6EC',
    cssBackground: 'linear-gradient(160deg, #FDF8EF 0%, #F4EBDA 100%)',
  },
  {
    id: 'mint-desk',
    labelVi: 'Xanh bạc hà',
    isDark: false,
    swatch: '#ECF7F3',
    cssBackground: 'linear-gradient(160deg, #F0FAF6 0%, #DFEFE9 100%)',
  },
  {
    id: 'ocean-mist',
    labelVi: 'Sương đại dương',
    isDark: false,
    swatch: '#EAF3FB',
    cssBackground: 'linear-gradient(160deg, #F0F6FC 0%, #DDEBF7 100%)',
  },
  {
    id: 'sunset-sand',
    labelVi: 'Hoàng hôn ấm',
    isDark: false,
    swatch: '#FAF0EA',
    cssBackground: 'linear-gradient(160deg, #FCF3EC 0%, #F3E2D8 100%)',
  },
  {
    id: 'midnight-slate',
    labelVi: 'Đêm xanh sâu',
    isDark: true,
    swatch: '#0B1220',
    cssBackground: 'linear-gradient(160deg, #0B1220 0%, #111D33 100%)',
  },
  {
    id: 'deep-forest',
    labelVi: 'Rừng đêm',
    isDark: true,
    swatch: '#0B1815',
    cssBackground: 'linear-gradient(160deg, #0B1815 0%, #112621 100%)',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  dailyNewLimit: 20,
  dailyReviewLimit: 100,
  accent: 'US',
  speechRate: 1,
  autoPlayAudio: false,
  theme: 'light',
  bgPreset: 'default',
  customBgColor: '#EEF2F6',
  bgOverlayOpacity: 35,
  hasCustomBgImage: false,
  hasCustomAvatar: false,
  avatarShape: 'rounded',
  aiProvider: 'gemini',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  pexelsApiKey: '',
  unsplashAccessKey: '',
  syncApiKeys: false,
};

const VALID_PRESETS: BgPreset[] = [
  'default',
  'warm-paper',
  'mint-desk',
  'ocean-mist',
  'sunset-sand',
  'midnight-slate',
  'deep-forest',
  'custom-color',
  'custom-image',
];

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const bgPreset: BgPreset = VALID_PRESETS.includes(parsed.bgPreset as BgPreset)
      ? (parsed.bgPreset as BgPreset)
      : 'default';

    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      dailyNewLimit: Math.max(1, Math.min(500, Number(parsed.dailyNewLimit) || DEFAULT_SETTINGS.dailyNewLimit)),
      dailyReviewLimit: Math.max(1, Math.min(1000, Number(parsed.dailyReviewLimit) || DEFAULT_SETTINGS.dailyReviewLimit)),
      speechRate: parsed.speechRate === 0.75 ? 0.75 : 1,
      accent: parsed.accent === 'UK' ? 'UK' : 'US',
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      bgPreset,
      customBgColor:
        typeof parsed.customBgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.customBgColor)
          ? parsed.customBgColor
          : DEFAULT_SETTINGS.customBgColor,
      bgOverlayOpacity: Math.max(0, Math.min(85, Number(parsed.bgOverlayOpacity ?? DEFAULT_SETTINGS.bgOverlayOpacity))),
      hasCustomBgImage: Boolean(parsed.hasCustomBgImage),
      hasCustomAvatar: Boolean(parsed.hasCustomAvatar),
      avatarShape: parsed.avatarShape === 'circle' ? 'circle' : 'rounded',
      aiProvider: parsed.aiProvider === 'openai-compatible' ? 'openai-compatible' : 'gemini',
      syncApiKeys: Boolean(parsed.syncApiKeys),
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
  if (!isApplyingRemoteSync()) {
    markProfileDirty();
  }
}

export function patchSettings(partial: Partial<AppSettings>): AppSettings {
  const updated = { ...loadSettings(), ...partial };
  saveSettings(updated);
  return updated;
}

export function resetSettingsToDefaults(preserveDeviceBg = false): AppSettings {
  const current = loadSettings();
  const next: AppSettings = preserveDeviceBg
    ? {
        ...DEFAULT_SETTINGS,
        hasCustomBgImage: current.hasCustomBgImage,
        bgPreset: current.bgPreset === 'custom-image' ? 'custom-image' : DEFAULT_SETTINGS.bgPreset,
        bgOverlayOpacity: current.bgOverlayOpacity,
      }
    : { ...DEFAULT_SETTINGS };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  applyThemeToDocument(next.theme);
  window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: next }));
  return next;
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

export function useBackgroundStyle(settings: AppSettings): CSSProperties {
  const [customImg, setCustomImg] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (settings.bgPreset === 'custom-image' || settings.hasCustomBgImage) {
      void loadCustomBgImage().then((dataUrl) => {
        if (active) setCustomImg(dataUrl);
      });
    }
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setCustomImg(typeof detail === 'string' ? detail : '');
    };
    window.addEventListener(BG_IMAGE_CHANGED_EVENT, onChanged);
    return () => {
      active = false;
      window.removeEventListener(BG_IMAGE_CHANGED_EVENT, onChanged);
    };
  }, [settings.bgPreset, settings.hasCustomBgImage]);

  if (settings.bgPreset === 'custom-image' && customImg) {
    const alpha = Math.max(0, Math.min(85, settings.bgOverlayOpacity)) / 100;
    const scrim =
      settings.theme === 'dark'
        ? `rgba(11, 18, 32, ${alpha})`
        : `rgba(246, 247, 249, ${alpha})`;
    return {
      backgroundImage: `linear-gradient(${scrim}, ${scrim}), url("${customImg}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundAttachment: 'fixed',
    };
  }

  if (settings.bgPreset === 'custom-color') {
    return {
      backgroundColor: settings.customBgColor,
    };
  }

  const preset = BG_PRESETS.find((p) => p.id === settings.bgPreset);
  if (preset && preset.id !== 'default') {
    return {
      background: preset.cssBackground,
    };
  }

  return {};
}
