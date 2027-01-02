import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import type { LocalDataSummary, SyncStatus } from '../types/vocab';
import {
  clearSupabaseConfigOverride,
  getAppRedirectUrl,
  getSupabaseClient,
  getSupabaseConfig,
  saveSupabaseConfigOverride,
  SUPABASE_CONFIG_CHANGED_EVENT,
  testSupabaseConfig,
  type SupabaseRuntimeConfig,
} from '../services/supabaseClient';
import {
  hasMeaningfulLocalData,
  inspectLocalDataForMigration,
  pushProfileDisplayName,
  resetLocalAccountData,
  syncWithCloud,
} from '../services/syncService';
import { getLastSyncedMeta, LOCAL_DATA_CHANGED_EVENT } from '../services/syncTracker';

export type AuthModalMode = 'login' | 'register' | 'forgot' | 'recovery';

export interface AuthUserInfo {
  id: string;
  email: string;
  displayName: string;
}

interface AuthContextValue {
  supabaseConfig: SupabaseRuntimeConfig;
  user: AuthUserInfo | null;
  session: Session | null;
  authLoading: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  syncError: string;
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  openAuthModal: (mode?: AuthModalMode) => void;
  closeAuthModal: () => void;
  migrationPending: LocalDataSummary | null;
  migrationBusy: boolean;
  resolveMigration: (strategy: 'merge' | 'cloud-only') => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<{ needsEmailConfirm: boolean }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  syncNow: (mode?: 'normal' | 'merge' | 'cloud-only' | 'push-only') => Promise<void>;
  saveSupabaseConfig: (url: string, anonKey: string) => Promise<{ reachable: boolean; ok: boolean; message: string }>;
  clearSupabaseConfig: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function extractUserInfo(session: Session | null): AuthUserInfo | null {
  const u = session?.user;
  if (!u) return null;
  const metaName =
    typeof u.user_metadata?.display_name === 'string'
      ? u.user_metadata.display_name.trim()
      : '';
  const fallback = (u.email || '').split('@')[0] || 'Người dùng';
  return {
    id: u.id,
    email: u.email || '',
    displayName: metaName || fallback,
  };
}

function mapAuthError(err: unknown): string {
  const msg = String((err as { message?: string })?.message || err || 'Lỗi xác thực.');
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) return 'Email hoặc mật khẩu không đúng.';
  if (lower.includes('email not confirmed')) return 'Email chưa được xác nhận. Vui lòng kiểm tra hộp thư.';
  if (lower.includes('user already registered')) return 'Email này đã được đăng ký trước đó.';
  if (lower.includes('password should be at least')) return 'Mật khẩu cần tối thiểu 6 ký tự.';
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Gửi yêu cầu quá nhanh. Vui lòng đợi ít phút rồi thử lại.';
  }
  if (lower.includes('failed to fetch')) return 'Không kết nối được tới máy chủ Supabase (kiểm tra mạng/URL).';
  return msg;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseRuntimeConfig>(() => getSupabaseConfig());
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    getSupabaseConfig().isConfigured ? 'guest' : 'unconfigured'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState('');

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');

  const [migrationPending, setMigrationPending] = useState<LocalDataSummary | null>(null);
  const [migrationBusy, setMigrationBusy] = useState(false);

  const user = useMemo(() => extractUserInfo(session), [session]);
  const userRef = useRef<AuthUserInfo | null>(null);
  const migrationPendingRef = useRef<LocalDataSummary | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const lastVisibilitySyncRef = useRef(0);
  const handledUserInitRef = useRef<string>('');

  userRef.current = user;
  migrationPendingRef.current = migrationPending;

  const openAuthModal = useCallback((mode: AuthModalMode = 'login') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const runSync = useCallback(
    async (mode: 'normal' | 'merge' | 'cloud-only' | 'push-only' = 'normal') => {
      const currentUser = userRef.current;
      if (!currentUser) return;
      if (!getSupabaseConfig().isConfigured) {
        setSyncStatus('unconfigured');
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        setSyncError('Đang ở chế độ Offline — dữ liệu sẽ tự đồng bộ khi có mạng.');
        return;
      }

      setSyncStatus('syncing');
      setSyncError('');
      try {
        const res = await syncWithCloud(currentUser.id, currentUser.displayName, { mode });
        setLastSyncedAt(res.syncedAt);
        setSyncStatus('synced');
      } catch (err) {
        const msg = (err as Error)?.message || 'Không đồng bộ được dữ liệu.';
        setSyncError(msg);
        setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      }
    },
    []
  );

  const handleAuthenticatedUser = useCallback(
    async (info: AuthUserInfo) => {
      if (handledUserInitRef.current === info.id) return;
      handledUserInitRef.current = info.id;

      const meta = await getLastSyncedMeta();
      if (meta.lastSyncedAt > 0 && meta.lastUserId === info.id) {
        setLastSyncedAt(meta.lastSyncedAt);
        void runSync('normal');
        return;
      }

      // First time connecting this account on this device
      const summary = await inspectLocalDataForMigration();
      if (hasMeaningfulLocalData(summary)) {
        setMigrationPending(summary);
        setSyncStatus('idle');
      } else {
        await runSync('cloud-only');
      }
    },
    [runSync]
  );

  // Listen to runtime Supabase config changes
  useEffect(() => {
    const onConfigChanged = () => {
      const next = getSupabaseConfig();
      setSupabaseConfig(next);
      handledUserInitRef.current = '';
      if (!next.isConfigured) {
        setSession(null);
        setMigrationPending(null);
        setSyncError('');
        setSyncStatus('unconfigured');
      }
    };
    window.addEventListener(SUPABASE_CONFIG_CHANGED_EVENT, onConfigChanged);
    return () => window.removeEventListener(SUPABASE_CONFIG_CHANGED_EVENT, onConfigChanged);
  }, []);

  // Initialize Supabase auth session & listener
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setSession(null);
      setAuthLoading(false);
      setSyncStatus('unconfigured');
      return;
    }

    let mounted = true;
    setAuthLoading(true);

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        const info = extractUserInfo(data.session);
        if (info) {
          void handleAuthenticatedUser(info);
        } else {
          setSyncStatus(navigator.onLine ? 'guest' : 'offline');
        }
      })
      .catch(() => {
        if (mounted) setSyncStatus(navigator.onLine ? 'guest' : 'offline');
      })
      .finally(() => {
        if (mounted) setAuthLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);

      if (event === 'PASSWORD_RECOVERY') {
        setAuthModalMode('recovery');
        setAuthModalOpen(true);
      }

      if (event === 'SIGNED_OUT') {
        handledUserInitRef.current = '';
        setMigrationPending(null);
        setLastSyncedAt(null);
        setSyncError('');
        setSyncStatus(navigator.onLine ? 'guest' : 'offline');
        return;
      }

      const info = extractUserInfo(nextSession);
      if (info && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED')) {
        if (event === 'SIGNED_IN') {
          setAuthModalOpen(false);
        }
        void handleAuthenticatedUser(info);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [supabaseConfig.url, supabaseConfig.anonKey, handleAuthenticatedUser]);

  // Debounced auto-sync when local data changes
  useEffect(() => {
    const onLocalChange = () => {
      if (!userRef.current || migrationPendingRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      setSyncStatus('idle');
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        void runSync('normal');
      }, 2500);
    };

    const onOnline = () => {
      if (userRef.current && !migrationPendingRef.current) {
        void runSync('normal');
      } else if (getSupabaseConfig().isConfigured) {
        setSyncStatus('guest');
      }
    };

    const onOffline = () => {
      if (userRef.current) setSyncStatus('offline');
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (!userRef.current || migrationPendingRef.current) return;
      const now = Date.now();
      if (now - lastVisibilitySyncRef.current < 20000) return;
      lastVisibilitySyncRef.current = now;
      void runSync('normal');
    };

    window.addEventListener(LOCAL_DATA_CHANGED_EVENT, onLocalChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
      window.removeEventListener(LOCAL_DATA_CHANGED_EVENT, onLocalChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [runSync]);

  const resolveMigration = useCallback(
    async (strategy: 'merge' | 'cloud-only') => {
      if (!userRef.current) return;
      setMigrationBusy(true);
      setSyncError('');
      try {
        await runSync(strategy);
        setMigrationPending(null);
      } finally {
        setMigrationBusy(false);
      }
    },
    [runSync]
  );

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Chưa cấu hình Supabase URL & Key.');
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(mapAuthError(error));
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Chưa cấu hình Supabase URL & Key.');
    const cleanName = displayName.trim();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: getAppRedirectUrl(),
        data: { display_name: cleanName },
      },
    });
    if (error) throw new Error(mapAuthError(error));
    return { needsEmailConfirm: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const currentUser = userRef.current;
    const supabase = getSupabaseClient();
    if (currentUser && supabase && navigator.onLine && !migrationPendingRef.current) {
      try {
        await syncWithCloud(currentUser.id, currentUser.displayName, { mode: 'push-only' });
      } catch {
        // Proceed with sign-out even if final flush fails
      }
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    await resetLocalAccountData();
    handledUserInitRef.current = '';
    setSession(null);
    setMigrationPending(null);
    setLastSyncedAt(null);
    setSyncError('');
    setSyncStatus(getSupabaseConfig().isConfigured ? 'guest' : 'unconfigured');
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Chưa cấu hình Supabase URL & Key.');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: getAppRedirectUrl(),
    });
    if (error) throw new Error(mapAuthError(error));
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Chưa cấu hình Supabase URL & Key.');
    if (newPassword.length < 6) throw new Error('Mật khẩu mới cần tối thiểu 6 ký tự.');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw new Error(mapAuthError(error));
  }, []);

  const updateDisplayName = useCallback(async (name: string) => {
    const supabase = getSupabaseClient();
    const currentUser = userRef.current;
    if (!supabase || !currentUser) throw new Error('Bạn chưa đăng nhập.');
    const clean = name.trim().slice(0, 50);
    if (!clean) throw new Error('Vui lòng nhập tên hiển thị.');
    const { data, error } = await supabase.auth.updateUser({
      data: { display_name: clean },
    });
    if (error) throw new Error(mapAuthError(error));
    if (data.user) {
      setSession((prev) => (prev ? { ...prev, user: data.user } : prev));
    }
    await pushProfileDisplayName(currentUser.id, clean);
  }, []);

  const saveSupabaseConfig = useCallback(async (url: string, anonKey: string) => {
    const check = await testSupabaseConfig(url, anonKey);
    // Save override if URL & key format are valid even if offline right now
    saveSupabaseConfigOverride(url, anonKey);
    return check;
  }, []);

  const clearSupabaseConfig = useCallback(() => {
    clearSupabaseConfigOverride();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      supabaseConfig,
      user,
      session,
      authLoading,
      syncStatus,
      lastSyncedAt,
      syncError,
      authModalOpen,
      authModalMode,
      openAuthModal,
      closeAuthModal,
      migrationPending,
      migrationBusy,
      resolveMigration,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      updatePassword,
      updateDisplayName,
      syncNow: runSync,
      saveSupabaseConfig,
      clearSupabaseConfig,
    }),
    [
      supabaseConfig,
      user,
      session,
      authLoading,
      syncStatus,
      lastSyncedAt,
      syncError,
      authModalOpen,
      authModalMode,
      openAuthModal,
      closeAuthModal,
      migrationPending,
      migrationBusy,
      resolveMigration,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      updatePassword,
      updateDisplayName,
      runSync,
      saveSupabaseConfig,
      clearSupabaseConfig,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
