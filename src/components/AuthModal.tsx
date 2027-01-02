import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Settings,
  User,
  X,
} from 'lucide-react';
import { useAuth, type AuthModalMode } from '../contexts/AuthContext';

interface AuthModalProps {
  onGoSettings: () => void;
}

export function AuthModal({ onGoSettings }: AuthModalProps) {
  const {
    supabaseConfig,
    authModalOpen,
    authModalMode,
    openAuthModal,
    closeAuthModal,
    signIn,
    signUp,
    requestPasswordReset,
    updatePassword,
  } = useAuth();

  const [mode, setMode] = useState<AuthModalMode>(authModalMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (!authModalOpen) return;
    setMode(authModalMode);
    setError('');
    setInfo('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  }, [authModalOpen, authModalMode]);

  if (!authModalOpen) return null;

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setError('');
    setInfo('');
    openAuthModal(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (mode === 'recovery') {
      if (password.length < 6) {
        setError('Mật khẩu mới cần tối thiểu 6 ký tự.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu xác nhận không khớp.');
        return;
      }
      setLoading(true);
      try {
        await updatePassword(password);
        setInfo('Đã cập nhật mật khẩu mới thành công!');
        setTimeout(() => closeAuthModal(), 1200);
      } catch (err) {
        setError((err as Error)?.message || 'Không đổi được mật khẩu.');
      } finally {
        setLoading(false);
      }
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }

    if (mode === 'forgot') {
      setLoading(true);
      try {
        await requestPasswordReset(cleanEmail);
        setInfo('Đã gửi link đặt lại mật khẩu. Vui lòng kiểm tra hộp thư (kể cả mục Spam).');
      } catch (err) {
        setError((err as Error)?.message || 'Không gửi được email khôi phục.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('Mật khẩu cần tối thiểu 6 ký tự.');
      return;
    }

    if (mode === 'register' && password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(cleanEmail, password);
        closeAuthModal();
      } else {
        const res = await signUp(cleanEmail, password, displayName);
        if (res.needsEmailConfirm) {
          setInfo(
            'Đăng ký thành công! Vui lòng mở email để xác nhận tài khoản trước khi đăng nhập.'
          );
          setMode('login');
        } else {
          closeAuthModal();
        }
      }
    } catch (err) {
      setError((err as Error)?.message || 'Thao tác không thành công.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      id="auth-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tài khoản đồng bộ Cloud"
        className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#131C2E]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0F4C81]/10 text-[#0F4C81] dark:bg-sky-500/20 dark:text-sky-300">
              <Cloud className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {mode === 'login'
                  ? 'Đăng nhập tài khoản'
                  : mode === 'register'
                    ? 'Đăng ký tài khoản mới'
                    : mode === 'forgot'
                      ? 'Quên mật khẩu'
                      : 'Đặt mật khẩu mới'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Đồng bộ tiến trình học trên PC & Android
              </p>
            </div>
          </div>
          <button
            type="button"
            id="btn-close-auth-modal"
            onClick={closeAuthModal}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        {mode !== 'recovery' && (
          <div className="grid grid-cols-3 gap-1 border-b border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-900/40">
            {([
              { id: 'login', label: 'Đăng nhập' },
              { id: 'register', label: 'Đăng ký' },
              { id: 'forgot', label: 'Quên MK' },
            ] as Array<{ id: AuthModalMode; label: string }>).map((t) => (
              <button
                key={t.id}
                id={`auth-tab-${t.id}`}
                type="button"
                onClick={() => switchMode(t.id)}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  mode === t.id
                    ? 'bg-[#0F4C81] text-white shadow-xs dark:bg-sky-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="subtle-scroll flex-1 overflow-y-auto px-5 py-4">
          {!supabaseConfig.isConfigured && mode !== 'recovery' ? (
            <div
              id="auth-unconfigured-notice"
              className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/90 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-bold">Chưa cấu hình máy chủ Supabase</p>
                  <p className="mt-1">
                    Bạn vẫn có thể học Offline ở chế độ <strong>Khách (Guest)</strong>. Để đăng nhập và đồng bộ nhiều thiết bị, hãy nhập <strong>Project URL</strong> &amp; <strong>Anon/Publishable Key</strong> trong Cài đặt.
                  </p>
                </div>
              </div>
              <button
                id="btn-auth-goto-settings"
                type="button"
                onClick={() => {
                  closeAuthModal();
                  onGoSettings();
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0F4C81] px-4 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b] dark:bg-sky-600"
              >
                <Settings className="h-3.5 w-3.5" />
                Mở Cài đặt → Cấu hình Supabase
              </button>
            </div>
          ) : (
            <form id="auth-modal-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {info && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{info}</span>
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-display-name" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Tên hiển thị (tùy chọn)
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-display-name"
                      type="text"
                      maxLength={50}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ví dụ: BS. Tài"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>
              )}

              {mode !== 'recovery' && (
                <div>
                  <label htmlFor="auth-email" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Email *
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <label htmlFor="auth-password" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {mode === 'recovery' ? 'Mật khẩu mới *' : 'Mật khẩu *'}
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Tối thiểu 6 ký tự"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-9 text-sm outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600"
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {(mode === 'register' || mode === 'recovery') && (
                <div>
                  <label htmlFor="auth-confirm-password" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nhập lại mật khẩu *
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Khớp với mật khẩu phía trên"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>
              )}

              <button
                id="btn-auth-submit"
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#0c3f6b] disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login'
                  ? 'Đăng nhập'
                  : mode === 'register'
                    ? 'Tạo tài khoản'
                    : mode === 'forgot'
                      ? 'Gửi email khôi phục'
                      : 'Lưu mật khẩu mới'}
              </button>

              {mode === 'login' && (
                <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                  Vẫn có thể đóng cửa sổ này để học Offline ở chế độ Khách (Guest).
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
