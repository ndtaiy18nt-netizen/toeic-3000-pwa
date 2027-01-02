import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_CONFIG_STORAGE_KEY = 'toeic3000_supabase_config_v1';
export const SUPABASE_CONFIG_CHANGED_EVENT = 'toeic3000:supabase-config-changed';

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
  source: 'override' | 'env' | 'none';
  isConfigured: boolean;
}

let cachedKey = '';
let cachedClient: SupabaseClient | null = null;

export function normalizeSupabaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function validateSupabaseConfigInput(url: string, anonKey: string): string | null {
  const cleanUrl = normalizeSupabaseUrl(url);
  const cleanKey = anonKey.trim();
  if (!cleanUrl) return 'Vui lòng nhập Supabase Project URL.';
  try {
    const parsed = new URL(cleanUrl);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return 'Project URL phải bắt đầu bằng https://';
    }
  } catch {
    return 'Project URL không hợp lệ (ví dụ: https://abcxyz.supabase.co).';
  }
  if (!cleanKey || cleanKey.length < 16) {
    return 'Vui lòng nhập Publishable Key hoặc Anon Key hợp lệ từ Supabase.';
  }
  return null;
}

export function getSupabaseConfig(): SupabaseRuntimeConfig {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(SUPABASE_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { url?: string; anonKey?: string };
        const url = typeof parsed.url === 'string' ? normalizeSupabaseUrl(parsed.url) : '';
        const anonKey = typeof parsed.anonKey === 'string' ? parsed.anonKey.trim() : '';
        if (url && anonKey) {
          return { url, anonKey, source: 'override', isConfigured: true };
        }
      }
    } catch {
      // Ignore invalid localStorage override
    }
  }

  const envUrl =
    typeof import.meta !== 'undefined' && typeof import.meta.env?.VITE_SUPABASE_URL === 'string'
      ? normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL)
      : '';
  const envKey =
    typeof import.meta !== 'undefined' && typeof import.meta.env?.VITE_SUPABASE_ANON_KEY === 'string'
      ? import.meta.env.VITE_SUPABASE_ANON_KEY.trim()
      : '';

  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey, source: 'env', isConfigured: true };
  }

  return { url: '', anonKey: '', source: 'none', isConfigured: false };
}

function resetClientCache(): void {
  cachedKey = '';
  cachedClient = null;
}

export function saveSupabaseConfigOverride(url: string, anonKey: string): SupabaseRuntimeConfig {
  const err = validateSupabaseConfigInput(url, anonKey);
  if (err) throw new Error(err);

  const cleanUrl = normalizeSupabaseUrl(url);
  const cleanKey = anonKey.trim();

  if (typeof window !== 'undefined') {
    window.localStorage.setItem(
      SUPABASE_CONFIG_STORAGE_KEY,
      JSON.stringify({ url: cleanUrl, anonKey: cleanKey })
    );
    resetClientCache();
    window.dispatchEvent(new CustomEvent(SUPABASE_CONFIG_CHANGED_EVENT));
  }
  return getSupabaseConfig();
}

export function clearSupabaseConfigOverride(): SupabaseRuntimeConfig {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(SUPABASE_CONFIG_STORAGE_KEY);
    resetClientCache();
    window.dispatchEvent(new CustomEvent(SUPABASE_CONFIG_CHANGED_EVENT));
  }
  return getSupabaseConfig();
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.isConfigured) return null;

  const key = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedKey === key) {
    return cachedClient;
  }

  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'toeic3000_supabase_auth_v1',
    },
  });
  cachedKey = key;
  return cachedClient;
}

export function getAppRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export async function testSupabaseConfig(
  url: string,
  anonKey: string
): Promise<{ reachable: boolean; ok: boolean; message: string }> {
  const validationErr = validateSupabaseConfigInput(url, anonKey);
  if (validationErr) {
    return { reachable: false, ok: false, message: validationErr };
  }
  const cleanUrl = normalizeSupabaseUrl(url);
  const cleanKey = anonKey.trim();

  try {
    const headers: Record<string, string> = { apikey: cleanKey };
    // Publishable keys are opaque strings (not JWTs) and must not be sent as Bearer tokens
    if (!cleanKey.startsWith('sb_publishable_')) {
      headers.Authorization = `Bearer ${cleanKey}`;
    }
    const res = await fetch(`${cleanUrl}/auth/v1/health`, {
      method: 'GET',
      headers,
    });
    if (res.ok) {
      return {
        reachable: true,
        ok: true,
        message: 'Kết nối Supabase thành công! Đã sẵn sàng đăng nhập & đồng bộ.',
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        reachable: true,
        ok: false,
        message: 'Máy chủ phản hồi nhưng Anon/Publishable Key không hợp lệ (401/403).',
      };
    }
    return {
      reachable: true,
      ok: false,
      message: `Supabase phản hồi HTTP ${res.status}. Kiểm tra lại Project URL & Key.`,
    };
  } catch {
    return {
      reachable: false,
      ok: false,
      message: 'Không kết nối được tới Supabase (có thể do mất mạng hoặc URL sai). Cấu hình vẫn đã được lưu để thử lại sau.',
    };
  }
}
