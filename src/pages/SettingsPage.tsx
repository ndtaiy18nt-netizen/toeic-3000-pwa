import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Moon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { AppSettings, BackupPayload } from '../types/vocab';
import { hasActiveAiKey } from '../services/settingsStore';
import { testAiConnection } from '../services/aiService';
import { clearImageCache, getImageCacheStats } from '../services/imageService';
import {
  exportBackupJson,
  importBackup,
  parseBackupOrWordlistFile,
  resetAllProgress,
} from '../db/backupService';
import { usePwaInstall } from '../hooks/usePwaInstall';

interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
}

const DAILY_PRESETS = [10, 20, 30, 50];

export function SettingsPage({ settings, onUpdateSettings }: SettingsPageProps) {
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showOpenaiKey, setShowOpenaiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [imgCacheStats, setImgCacheStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });

  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReset, setConfirmReset] = useState(false);

  const { canInstall, isInstalled, promptInstall } = usePwaInstall();

  const refreshCacheStats = async () => {
    const s = await getImageCacheStats();
    setImgCacheStats(s);
  };

  useEffect(() => {
    void refreshCacheStats();
  }, []);

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiTestResult(null);
    try {
      const sample = await testAiConnection(settings);
      setAiTestResult({
        ok: true,
        text: `Kết nối thành công! Mẫu "contract" → ${sample.viMeaning} (${sample.topic})`,
      });
    } catch (err) {
      setAiTestResult({
        ok: false,
        text: (err as Error)?.message || 'Không thể kết nối AI API.',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await exportBackupJson();
      setBackupMsg({
        ok: true,
        text: `Đã xuất ${res.wordsCount.toLocaleString('vi-VN')} từ vựng và ${res.logsCount} ngày lịch sử học (không bao gồm API Key).`,
      });
    } catch (err) {
      setBackupMsg({ ok: false, text: (err as Error)?.message || 'Lỗi khi xuất file JSON.' });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupMsg(null);
    try {
      const parsed = await parseBackupOrWordlistFile(file);
      if (parsed.kind === 'backup') {
        setPendingBackup(parsed.payload);
      } else {
        setBackupMsg({
          ok: false,
          text: 'File này là danh sách từ (không phải file backup tiến độ). Hãy import tại mục "Chủ đề & Kho từ".',
        });
      }
    } catch (err) {
      setBackupMsg({ ok: false, text: (err as Error)?.message || 'File JSON không hợp lệ.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    try {
      const res = await importBackup(pendingBackup, importMode);
      setBackupMsg({
        ok: true,
        text: `Đã khôi phục ${res.importedWords.toLocaleString('vi-VN')} từ và ${res.importedLogs} ngày lịch sử (${importMode === 'merge' ? 'gộp' : 'ghi đè'}).`,
      });
      setPendingBackup(null);
    } catch (err) {
      setBackupMsg({ ok: false, text: (err as Error)?.message || 'Lỗi khi nhập backup.' });
    }
  };

  const handleClearCache = async () => {
    await clearImageCache();
    await refreshCacheStats();
    setBackupMsg({ ok: true, text: 'Đã xóa toàn bộ bộ nhớ đệm hình ảnh.' });
  };

  const handleResetProgress = async () => {
    await resetAllProgress();
    setConfirmReset(false);
    setBackupMsg({ ok: true, text: 'Đã đặt lại toàn bộ tiến độ học về trạng thái ban đầu.' });
  };

  const applyOpenAiPreset = (preset: 'openai' | 'groq' | 'openrouter') => {
    if (preset === 'openai') {
      onUpdateSettings({
        aiProvider: 'openai-compatible',
        openaiBaseUrl: 'https://api.openai.com/v1',
        openaiModel: 'gpt-4o-mini',
      });
    } else if (preset === 'groq') {
      onUpdateSettings({
        aiProvider: 'openai-compatible',
        openaiBaseUrl: 'https://api.groq.com/openai/v1',
        openaiModel: 'llama-3.3-70b-versatile',
      });
    } else {
      onUpdateSettings({
        aiProvider: 'openai-compatible',
        openaiBaseUrl: 'https://openrouter.ai/api/v1',
        openaiModel: 'google/gemini-2.5-flash',
      });
    }
  };

  const cacheMb = (imgCacheStats.totalBytes / (1024 * 1024)).toFixed(2);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Cài đặt & Sao lưu
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Toàn bộ cấu hình và API Key chỉ lưu cục bộ trên thiết bị của bạn.
        </p>
      </div>

      {/* 1. Daily Goals */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-[#131C2E]">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">Mục tiêu học mỗi ngày</h2>
        <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Số từ mới mỗi ngày
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {DAILY_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onUpdateSettings({ dailyNewLimit: n })}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    settings.dailyNewLimit === n
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {n} từ
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={300}
                value={settings.dailyNewLimit}
                onChange={(e) =>
                  onUpdateSettings({ dailyNewLimit: Math.max(1, Math.min(300, Number(e.target.value) || 20)) })
                }
                className="w-20 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-center font-mono text-xs font-semibold outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                aria-label="Số từ mới tùy chỉnh"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Giới hạn thẻ ôn tập tối đa / ngày
            </label>
            <input
              type="number"
              min={10}
              max={1000}
              value={settings.dailyReviewLimit}
              onChange={(e) =>
                onUpdateSettings({
                  dailyReviewLimit: Math.max(10, Math.min(1000, Number(e.target.value) || 100)),
                })
              }
              className="mt-2 w-full max-w-[180px] rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-semibold outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        </div>
      </section>

      {/* 2. Audio & Theme */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-[#131C2E]">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4.5 w-4.5 text-[#0F4C81] dark:text-sky-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Phát âm & Giao diện</h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Giọng đọc</span>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {(['US', 'UK'] as const).map((acc) => (
                <button
                  key={acc}
                  type="button"
                  onClick={() => onUpdateSettings({ accent: acc })}
                  className={`rounded-xl border py-2 text-xs font-bold ${
                    settings.accent === acc
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {acc === 'US' ? 'Anh-Mỹ (US)' : 'Anh-Anh (UK)'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Tốc độ đọc</span>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {([0.75, 1] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onUpdateSettings({ speechRate: rate })}
                  className={`rounded-xl border py-2 font-mono text-xs font-bold ${
                    settings.speechRate === rate
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Tự động phát khi mở thẻ</span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ autoPlayAudio: !settings.autoPlayAudio })}
              className={`mt-2 w-full rounded-xl border py-2 text-xs font-bold transition ${
                settings.autoPlayAudio
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {settings.autoPlayAudio ? 'Đang bật' : 'Đang tắt'}
            </button>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Giao diện</span>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold ${
                  settings.theme === 'light'
                    ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Sáng
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold ${
                  settings.theme === 'dark'
                    ? 'border-sky-500 bg-sky-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Tối
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. AI Provider Configuration */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-[#131C2E]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-amber-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Cấu hình AI tự động bổ sung dữ liệu
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Chỉ lưu localStorage
          </span>
        </div>

        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          API Key được trình duyệt gọi trực tiếp tới Gemini/OpenAI, không gửi qua bất kỳ máy chủ trung gian nào và không đi kèm file backup JSON.
        </p>

        {/* Provider Selector */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ aiProvider: 'gemini' })}
            className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
              settings.aiProvider === 'gemini'
                ? 'border-[#0F4C81] bg-[#0F4C81]/8 text-[#0F4C81] dark:border-sky-500 dark:bg-sky-500/15 dark:text-sky-300'
                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Google Gemini API (Mặc định)
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ aiProvider: 'openai-compatible' })}
            className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
              settings.aiProvider === 'openai-compatible'
                ? 'border-[#0F4C81] bg-[#0F4C81]/8 text-[#0F4C81] dark:border-sky-500 dark:bg-sky-500/15 dark:text-sky-300'
                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            OpenAI-compatible (OpenAI/Groq/OpenRouter)
          </button>
        </div>

        {settings.aiProvider === 'gemini' ? (
          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Gemini API Key (Miễn phí tại Google AI Studio)
              </label>
              <div className="relative">
                <input
                  type={showGeminiKey ? 'text' : 'password'}
                  value={settings.geminiApiKey}
                  onChange={(e) => onUpdateSettings({ geminiApiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-3 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey((s) => !s)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showGeminiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tên Model
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={settings.geminiModel}
                  onChange={(e) => onUpdateSettings({ geminiModel: e.target.value })}
                  className="w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
                {['gemini-2.5-flash', 'gemini-2.5-flash-lite'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onUpdateSettings({ geminiModel: m })}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => applyOpenAiPreset('openai')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                Preset OpenAI
              </button>
              <button
                type="button"
                onClick={() => applyOpenAiPreset('groq')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                Preset Groq
              </button>
              <button
                type="button"
                onClick={() => applyOpenAiPreset('openrouter')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                Preset OpenRouter
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Base URL
                </label>
                <input
                  type="text"
                  value={settings.openaiBaseUrl}
                  onChange={(e) => onUpdateSettings({ openaiBaseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Model
                </label>
                <input
                  type="text"
                  value={settings.openaiModel}
                  onChange={(e) => onUpdateSettings({ openaiModel: e.target.value })}
                  placeholder="gpt-4o-mini"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                API Key
              </label>
              <div className="relative">
                <input
                  type={showOpenaiKey ? 'text' : 'password'}
                  value={settings.openaiApiKey}
                  onChange={(e) => onUpdateSettings({ openaiApiKey: e.target.value })}
                  placeholder="sk-..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-3 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowOpenaiKey((s) => !s)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showOpenaiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={testingAi || !hasActiveAiKey(settings)}
            onClick={() => void handleTestAi()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b] disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            {testingAi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Kiểm tra kết nối AI
          </button>
          {aiTestResult && (
            <span
              className={`text-xs font-semibold ${
                aiTestResult.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {aiTestResult.text}
            </span>
          )}
        </div>
      </section>

      {/* 4. Image API Keys (Optional) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-[#131C2E]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4.5 w-4.5 text-[#0F4C81] dark:text-sky-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Hình ảnh minh họa (Tùy chọn)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void handleClearCache()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Trash2 className="h-3 w-3" />
            Xóa cache ({imgCacheStats.count} ảnh · {cacheMb} MB)
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Mặc định ứng dụng tự tìm ảnh qua Wikipedia / Wikimedia Commons / Openverse (miễn phí, không cần Key) và dự phòng minh họa tối giản tích hợp sẵn (hoạt động cả offline). Nhập Key bên dưới nếu muốn ảnh đời thực sắc nét từ Pexels hoặc Unsplash.
        </p>
        <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Pexels API Key (Ưu tiên #1)
            </label>
            <input
              type="password"
              value={settings.pexelsApiKey}
              onChange={(e) => onUpdateSettings({ pexelsApiKey: e.target.value })}
              placeholder="Không bắt buộc"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Unsplash Access Key (Ưu tiên #2)
            </label>
            <input
              type="password"
              value={settings.unsplashAccessKey}
              onChange={(e) => onUpdateSettings({ unsplashAccessKey: e.target.value })}
              placeholder="Không bắt buộc"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        </div>
      </section>

      {/* 5. Backup / Restore */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-[#131C2E]">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Sao lưu & Đồng bộ thủ công (PC ↔ Android)
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Xuất file JSON chứa toàn bộ từ vựng, dữ liệu AI đã lưu và tiến độ SRS để chuyển sang thiết bị khác hoặc sao lưu an toàn.
        </p>

        {backupMsg && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              backupMsg.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
            }`}
          >
            {backupMsg.text}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            id="btn-export-backup"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <Download className="h-4 w-4" />
            Export dữ liệu (.json)
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Upload className="h-4 w-4" />
            Import dữ liệu (.json)
            <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          </label>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Đặt lại tiến độ
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 dark:border-rose-800 dark:bg-rose-950/60">
              <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">Chắc chắn xóa lịch sử SRS?</span>
              <button
                type="button"
                onClick={() => void handleResetProgress()}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white"
              >
                Xóa
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Hủy
              </button>
            </div>
          )}
        </div>

        {/* Pending Backup Confirm */}
        {pendingBackup && (
          <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900/60 dark:bg-sky-950/30">
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Sẵn sàng khôi phục file backup ({pendingBackup.words.length.toLocaleString('vi-VN')} từ,{' '}
              {pendingBackup.dailyLogs?.length || 0} ngày học)
            </p>
            <div className="mt-2.5 flex flex-wrap gap-3 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                />
                <span>Gộp thông minh (giữ bản mới hơn)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                />
                <span>Ghi đè toàn bộ</span>
              </label>
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => void handleConfirmRestore()}
                className="rounded-xl bg-[#0F4C81] px-4 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b]"
              >
                Xác nhận khôi phục
              </button>
              <button
                type="button"
                onClick={() => setPendingBackup(null)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                Hủy
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 6. PWA Install */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-[#131C2E]">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4.5 w-4.5 text-[#0F4C81] dark:text-sky-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Cài đặt dạng ứng dụng (PWA)
          </h2>
        </div>
        {isInstalled ? (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            Ứng dụng đã được cài đặt trên thiết bị này.
          </p>
        ) : (
          <div className="mt-2 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
            <p>
              Trên <strong>Android (Chrome)</strong>: nhấn menu <code>⋮</code> ở góc trên bên phải → chọn{' '}
              <strong>&ldquo;Cài đặt ứng dụng&rdquo; / &ldquo;Thêm vào màn hình chính&rdquo; (Add to Home Screen)</strong> để học toàn màn hình offline.
            </p>
            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b]"
              >
                <Download className="h-3.5 w-3.5" />
                Cài đặt ngay lên máy này
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
