import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { AppSettings } from '../types/vocab';
import { useAuth } from '../contexts/AuthContext';

interface CloudAccountSectionProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
}

function formatSyncTimestamp(ts: number | null): string {
  if (!ts) return 'Chưa từng đồng bộ';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} · ${dd}/${mo}/${d.getFullYear()}`;
}

export function CloudAccountSection({ settings, onUpdateSettings }: CloudAccountSectionProps) {
  const {
    supabaseConfig,
    user,
    syncStatus,
    lastSyncedAt,
    syncError,
    openAuthModal,
    syncNow,
    signOut,
    updateDisplayName,
    updatePassword,
    saveSupabaseConfig,
    clearSupabaseConfig,
  } = useAuth();

  const [configOpen, setConfigOpen] = useState(!supabaseConfig.isConfigured);
  const [urlInput, setUrlInput] = useState(supabaseConfig.url);
  const [keyInput, setKeyInput] = useState(
    supabaseConfig.source === 'override' ? supabaseConfig.anonKey : ''
  );
  const [showAnonKey, setShowAnonKey] = useState(false);
  const [configBusy, setConfigBusy] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [nameInput, setNameInput] = useState(user?.displayName || '');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setUrlInput(supabaseConfig.url);
    if (supabaseConfig.source === 'override') {
      setKeyInput(supabaseConfig.anonKey);
    } else if (!supabaseConfig.isConfigured) {
      setKeyInput('');
    }
  }, [supabaseConfig.url, supabaseConfig.anonKey, supabaseConfig.source, supabaseConfig.isConfigured]);

  useEffect(() => {
    if (user?.displayName) setNameInput(user.displayName);
  }, [user?.displayName]);

  const handleSaveSupabaseConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigMsg(null);
    setConfigBusy(true);
    try {
      const res = await saveSupabaseConfig(urlInput, keyInput);
      setConfigMsg({ ok: res.ok, text: res.message });
    } catch (err) {
      setConfigMsg({
        ok: false,
        text: (err as Error)?.message || 'Cấu hình Supabase không hợp lệ.',
      });
    } finally {
      setConfigBusy(false);
    }
  };

  const handleClearConfig = () => {
    clearSupabaseConfig();
    setUrlInput('');
    setKeyInput('');
    setConfigMsg({ ok: true, text: 'Đã xóa cấu hình Supabase tùy chỉnh trên thiết bị này.' });
  };

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameMsg(null);
    setNameBusy(true);
    try {
      await updateDisplayName(nameInput);
      setNameMsg({ ok: true, text: 'Đã cập nhật tên hiển thị.' });
    } catch (err) {
      setNameMsg({ ok: false, text: (err as Error)?.message || 'Không cập nhật được tên.' });
    } finally {
      setNameBusy(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.length < 6) {
      setPwMsg({ ok: false, text: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwMsg({ ok: false, text: 'Mật khẩu xác nhận không khớp.' });
      return;
    }
    setPwBusy(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmNewPassword('');
      setPwMsg({ ok: true, text: 'Đã đổi mật khẩu thành công!' });
    } catch (err) {
      setPwMsg({ ok: false, text: (err as Error)?.message || 'Không đổi được mật khẩu.' });
    } finally {
      setPwBusy(false);
    }
  };

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      setConfirmSignOut(false);
    } finally {
      setSigningOut(false);
    }
  };

  const syncBadge = (() => {
    if (syncStatus === 'syncing') {
      return {
        text: 'Đang đồng bộ...',
        cls: 'bg-sky-50 text-[#0F4C81] border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-900',
      };
    }
    if (syncStatus === 'synced') {
      return {
        text: 'Đã đồng bộ',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900',
      };
    }
    if (syncStatus === 'offline') {
      return {
        text: 'Offline',
        cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900',
      };
    }
    if (syncStatus === 'error') {
      return {
        text: 'Lỗi đồng bộ',
        cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900',
      };
    }
    return {
      text: 'Chờ đồng bộ',
      cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  })();

  return (
    <section
      id="section-cloud-account"
      className="space-y-4 rounded-2xl border border-[#0F4C81]/20 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-sky-900/60 dark:bg-[#131C2E]/95"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cloud className="h-4.5 w-4.5 text-[#0F4C81] dark:text-sky-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Tài khoản &amp; Đồng bộ Cloud (Supabase)
          </h2>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
            user
              ? syncBadge.cls
              : supabaseConfig.isConfigured
                ? 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300'
          }`}
        >
          {user ? syncBadge.text : supabaseConfig.isConfigured ? 'Chế độ Khách (Guest)' : 'Chưa cấu hình Cloud'}
        </span>
      </div>

      {/* Signed-in vs Guest Card */}
      {user ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0F4C81] text-sm font-extrabold text-white dark:bg-sky-600">
                {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                  {user.displayName}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Lần đồng bộ gần nhất: <strong>{formatSyncTimestamp(lastSyncedAt)}</strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                id="btn-sync-now"
                type="button"
                disabled={syncStatus === 'syncing'}
                onClick={() => void syncNow('normal')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F4C81] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b] disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                Đồng bộ ngay
              </button>
              <button
                id="btn-sign-out"
                type="button"
                onClick={() => setConfirmSignOut((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                Đăng xuất
              </button>
            </div>
          </div>

          {syncError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {syncStatus === 'offline' ? (
                <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span>{syncError}</span>
            </div>
          )}

          {confirmSignOut && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <p className="font-bold">Xác nhận đăng xuất khỏi {user.email}?</p>
              <p className="mt-1 leading-relaxed">
                Hệ thống sẽ cố đẩy nốt thay đổi cuối lên Cloud (nếu có mạng), sau đó đặt lại dữ liệu học cục bộ trên máy này về bộ từ gốc sạch để không lẫn giữa các tài khoản.
              </p>
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleConfirmSignOut()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {signingOut && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Xác nhận đăng xuất
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSignOut(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {/* Display Name & Password Forms */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <form onSubmit={(e) => void handleSaveDisplayName(e)} className="space-y-2 rounded-xl border border-slate-200/80 p-3.5 dark:border-slate-800">
              <label htmlFor="input-profile-display-name" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Đổi tên hiển thị
              </label>
              <div className="flex gap-2">
                <input
                  id="input-profile-display-name"
                  type="text"
                  maxLength={50}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  id="btn-save-display-name"
                  type="submit"
                  disabled={nameBusy || !nameInput.trim()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-900 disabled:opacity-50 dark:bg-slate-700 dark:hover:bg-slate-600"
                >
                  {nameBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                  Lưu
                </button>
              </div>
              {nameMsg && (
                <p className={`text-[11px] font-medium ${nameMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {nameMsg.text}
                </p>
              )}
            </form>

            <div className="space-y-2 rounded-xl border border-slate-200/80 p-3.5 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Bảo mật tài khoản</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowPasswordForm((v) => !v);
                    setPwMsg(null);
                  }}
                  className="text-xs font-semibold text-[#0F4C81] hover:underline dark:text-sky-400"
                >
                  {showPasswordForm ? 'Đóng' : 'Đổi mật khẩu'}
                </button>
              </div>
              {showPasswordForm ? (
                <form onSubmit={(e) => void handleSavePassword(e)} className="space-y-2">
                  <input
                    id="input-new-password"
                    type="password"
                    minLength={6}
                    placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    id="input-confirm-new-password"
                    type="password"
                    minLength={6}
                    placeholder="Nhập lại mật khẩu mới"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    id="btn-save-new-password"
                    type="submit"
                    disabled={pwBusy}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#0F4C81] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50 dark:bg-sky-600"
                  >
                    {pwBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                    Cập nhật mật khẩu
                  </button>
                  {pwMsg && (
                    <p className={`text-[11px] font-medium ${pwMsg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {pwMsg.text}
                    </p>
                  )}
                </form>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mật khẩu được mã hóa an toàn bởi Supabase Auth.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#0F4C81] shadow-xs dark:bg-slate-800 dark:text-sky-300">
              <User className="h-5 w-5" />
            </span>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Bạn đang dùng chế độ <strong>Khách (Offline cục bộ)</strong>. Đăng nhập hoặc tạo tài khoản để đồng bộ tiến trình học, tag tự tạo, nhật ký, kỷ lục Mini Game và avatar giữa PC &amp; Android.
            </p>
          </div>
          <button
            id="btn-settings-open-auth"
            type="button"
            onClick={() => openAuthModal('login')}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0F4C81] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <User className="h-3.5 w-3.5" />
            Đăng nhập / Đăng ký
          </button>
        </div>
      )}

      {/* Opt-in API Key Sync Toggle */}
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="flex items-start gap-2.5">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#0F4C81] dark:text-sky-400" />
          <div>
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Đồng bộ API Key lên Cloud (tùy chọn)
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Mặc định tắt (chỉ lưu cục bộ từng máy). Bật để đồng bộ Gemini/OpenAI/Pexels/Unsplash Key riêng theo tài khoản (bảo vệ bằng RLS); tắt đi sẽ xóa bản lưu trên Cloud.
            </p>
          </div>
        </div>
        <input
          id="toggle-sync-api-keys"
          type="checkbox"
          checked={settings.syncApiKeys}
          disabled={!user}
          onChange={(e) => onUpdateSettings({ syncApiKeys: e.target.checked })}
          className="h-4.5 w-4.5 shrink-0 accent-[#0F4C81] disabled:opacity-40"
        />
      </label>

      {/* Collapsible Supabase Config */}
      <div
        id="section-supabase-config"
        className="overflow-hidden rounded-xl border border-slate-200/90 dark:border-slate-800"
      >
        <button
          type="button"
          onClick={() => setConfigOpen((o) => !o)}
          className="flex w-full items-center justify-between gap-2 bg-slate-50/80 px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100/70 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-slate-800/60"
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            <Database className="h-3.5 w-3.5 shrink-0 text-[#0F4C81] dark:text-sky-400" />
            <span className="truncate">Cấu hình máy chủ Supabase</span>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 shadow-2xs dark:bg-slate-800 dark:text-slate-300">
              {supabaseConfig.source === 'override'
                ? 'Tùy chỉnh'
                : supabaseConfig.source === 'env'
                  ? 'Mặc định'
                  : 'Chưa gắn'}
            </span>
          </span>
          {configOpen ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
        </button>

        {configOpen && (
          <form onSubmit={(e) => void handleSaveSupabaseConfig(e)} className="space-y-3 p-4">
            <div>
              <label htmlFor="input-supabase-url" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Supabase Project URL
              </label>
              <input
                id="input-supabase-url"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://your-project-ref.supabase.co"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label htmlFor="input-supabase-anon-key" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Publishable Key / Anon Key
              </label>
              <div className="relative">
                <input
                  id="input-supabase-anon-key"
                  type={showAnonKey ? 'text' : 'password'}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="sb_publishable_... hoặc eyJhbGci..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-9 pl-3 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowAnonKey((s) => !s)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showAnonKey ? 'Ẩn key' : 'Hiện key'}
                >
                  {showAnonKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                id="btn-save-supabase-config"
                type="submit"
                disabled={configBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F4C81] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b] disabled:opacity-60 dark:bg-sky-600"
              >
                {configBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                Lưu &amp; Kiểm tra
              </button>
              {supabaseConfig.source === 'override' && (
                <button
                  id="btn-clear-supabase-config"
                  type="button"
                  onClick={handleClearConfig}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  Xóa cấu hình tùy chỉnh
                </button>
              )}
            </div>

            {configMsg && (
              <div
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                  configMsg.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
                }`}
              >
                {configMsg.ok ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <span>{configMsg.text}</span>
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Hướng dẫn: tạo project miễn phí tại Supabase → chạy file <code>supabase/schema.sql</code> trong SQL Editor → dán URL &amp; Key vào đây (không bao giờ dùng <code>service_role</code> key).
            </p>
          </form>
        )}
      </div>
    </section>
  );
}
