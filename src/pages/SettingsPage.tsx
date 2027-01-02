import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Moon,
  Palette,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { AppSettings, BackupPayload } from '../types/vocab';
import { BG_PRESETS, hasActiveAiKey } from '../services/settingsStore';
import {
  clearCustomAppAvatar,
  clearCustomBgImage,
  saveCustomAppAvatar,
  saveCustomBgImage,
} from '../db/database';
import {
  AVATAR_PRESETS,
  buildAvatarPresetSvg,
  cropSquareAvatarToPng,
  getAvatarPresetDataUrl,
  svgToPngDataUrl,
  useAppAvatar,
  type AvatarPresetMeta,
} from '../services/appAvatarService';
import { ensureDatabaseSeeded } from '../db/seedLoader';
import { testAiConnection } from '../services/aiService';
import { clearImageCache, getImageCacheStats } from '../services/imageService';
import {
  exportBackupJson,
  importBackup,
  parseBackupOrWordlistFile,
  resetAllProgress,
} from '../db/backupService';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { CloudAccountSection } from '../components/CloudAccountSection';

interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
}

const DAILY_PRESETS = [10, 20, 30, 50];

function compressImageToDataUrl(file: File, maxDim = 1280, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function SettingsPage({ settings, onUpdateSettings }: SettingsPageProps) {
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showOpenaiKey, setShowOpenaiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [imgCacheStats, setImgCacheStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });

  const [bgMsg, setBgMsg] = useState('');
  const [uploadingBg, setUploadingBg] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [syncingVocab, setSyncingVocab] = useState(false);

  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReset, setConfirmReset] = useState(false);

  const { canInstall, isInstalled, promptInstall } = usePwaInstall();
  const { avatarSrc, isCustom: isCustomAvatar } = useAppAvatar(settings);

  const refreshCacheStats = async () => {
    const s = await getImageCacheStats();
    setImgCacheStats(s);
  };

  useEffect(() => {
    void refreshCacheStats();
  }, []);

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setAvatarMsg('');
    try {
      const pngDataUrl = await cropSquareAvatarToPng(file, 256);
      await saveCustomAppAvatar(pngDataUrl);
      onUpdateSettings({ hasCustomAvatar: true });
      setAvatarMsg('Đã cập nhật ảnh đại diện ứng dụng (lưu offline trên máy).');
    } catch (err) {
      setAvatarMsg((err as Error)?.message || 'Lỗi tải ảnh đại diện.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSelectAvatarPreset = async (preset: AvatarPresetMeta) => {
    setUploadingAvatar(true);
    setAvatarMsg('');
    try {
      const pngDataUrl = await svgToPngDataUrl(buildAvatarPresetSvg(preset), 256);
      await saveCustomAppAvatar(pngDataUrl);
      onUpdateSettings({ hasCustomAvatar: true });
      setAvatarMsg(`Đã đổi biểu tượng ứng dụng sang "${preset.labelVi}".`);
    } catch (err) {
      setAvatarMsg((err as Error)?.message || 'Không thể áp dụng biểu tượng mẫu.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleResetAvatar = async () => {
    await clearCustomAppAvatar();
    onUpdateSettings({ hasCustomAvatar: false });
    setAvatarMsg('Đã khôi phục ảnh đại diện mặc định.');
  };

  const handleUploadBgImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBg(true);
    setBgMsg('');
    try {
      const dataUrl = await compressImageToDataUrl(file);
      await saveCustomBgImage(dataUrl);
      onUpdateSettings({ bgPreset: 'custom-image', hasCustomBgImage: true });
      setBgMsg('Đã lưu ảnh nền cá nhân (offline trên thiết bị).');
    } catch (err) {
      setBgMsg((err as Error)?.message || 'Lỗi tải ảnh nền.');
    } finally {
      setUploadingBg(false);
      e.target.value = '';
    }
  };

  const handleRemoveBgImage = async () => {
    await clearCustomBgImage();
    onUpdateSettings({
      hasCustomBgImage: false,
      bgPreset: settings.bgPreset === 'custom-image' ? 'default' : settings.bgPreset,
    });
    setBgMsg('Đã xóa ảnh nền cá nhân.');
  };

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
        text: `Đã xuất ${res.wordsCount.toLocaleString('vi-VN')} từ, ${res.logsCount} ngày thống kê và ${res.eventsCount} lượt nhật ký (không bao gồm API Key).`,
      });
    } catch (err) {
      setBackupMsg({ ok: false, text: (err as Error)?.message || 'Lỗi khi xuất file JSON.' });
    }
  };

  const handleResyncPdfDataset = async () => {
    setSyncingVocab(true);
    setBackupMsg(null);
    try {
      const res = await ensureDatabaseSeeded(() => {}, true);
      setBackupMsg({
        ok: true,
        text: `Đã đồng bộ bộ từ vựng v2 (PDF): ${res.total.toLocaleString('vi-VN')} từ (giữ nguyên toàn bộ tiến độ SRS & từ tự thêm).`,
      });
    } catch (err) {
      setBackupMsg({ ok: false, text: (err as Error)?.message || 'Không thể đồng bộ dữ liệu.' });
    } finally {
      setSyncingVocab(false);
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
          text: 'File này là danh sách từ (không phải file backup tiến độ). Hãy import tại mục "Chủ đề".',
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
    setBackupMsg({ ok: true, text: 'Đã đặt lại toàn bộ tiến độ học và nhật ký về ban đầu.' });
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
          Cài đặt &amp; Đồng bộ
        </h1>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
          Hoạt động offline-first trên từng thiết bị; đăng nhập để đồng bộ tiến trình học &amp; cài đặt lên Cloud. Ảnh nền tự tải lên và API Key mặc định giữ cục bộ trên máy.
        </p>
      </div>

      {/* 0. Cloud Account & Sync (Supabase) */}
      <CloudAccountSection settings={settings} onUpdateSettings={onUpdateSettings} />

      {/* 1. App Avatar / Logo Customization */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-4.5 w-4.5 text-[#0F4C81] dark:text-sky-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Ảnh đại diện của ứng dụng
          </h2>
        </div>

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <img
              id="settings-avatar-preview"
              src={avatarSrc}
              alt="Xem trước ảnh đại diện TOEIC 3000"
              className={`h-16 w-16 shrink-0 border border-slate-200 object-cover shadow-xs dark:border-slate-700 ${
                settings.avatarShape === 'circle' ? 'rounded-full' : 'rounded-2xl'
              }`}
            />
            <div>
              <p className="text-sm font-extrabold tracking-tight text-[#0F4C81] dark:text-sky-400">
                TOEIC 3000
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">SRS Flashcards v2</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  id="avatar-shape-rounded"
                  type="button"
                  onClick={() => onUpdateSettings({ avatarShape: 'rounded' })}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    settings.avatarShape === 'rounded'
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  Bo góc vuông
                </button>
                <button
                  id="avatar-shape-circle"
                  type="button"
                  onClick={() => onUpdateSettings({ avatarShape: 'circle' })}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    settings.avatarShape === 'circle'
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  Hình tròn
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0F4C81] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500">
              {uploadingAvatar ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Chọn ảnh từ máy
              <input
                id="input-app-avatar"
                type="file"
                accept="image/*"
                onChange={handleUploadAvatar}
                className="hidden"
              />
            </label>

            {isCustomAvatar && (
              <button
                id="btn-reset-avatar"
                type="button"
                onClick={() => void handleResetAvatar()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Khôi phục mặc định
              </button>
            )}
          </div>
        </div>

        {/* Built-in Avatar Presets */}
        <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
          <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Biểu tượng mẫu nhanh
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              id="avatar-preset-default"
              type="button"
              onClick={() => void handleResetAvatar()}
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                !isCustomAvatar
                  ? 'border-[#0F4C81] ring-2 ring-[#0F4C81]/20 dark:border-sky-400'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
              }`}
            >
              <img
                src="./favicon.svg"
                alt="Mặc định"
                className={`h-7 w-7 object-cover ${settings.avatarShape === 'circle' ? 'rounded-full' : 'rounded-lg'}`}
              />
              <span className="text-slate-700 dark:text-slate-200">Mặc định</span>
            </button>

            {AVATAR_PRESETS.map((preset) => (
              <button
                key={preset.id}
                id={`avatar-preset-${preset.id}`}
                type="button"
                disabled={uploadingAvatar}
                onClick={() => void handleSelectAvatarPreset(preset)}
                className="flex items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold transition hover:border-[#0F4C81] disabled:opacity-50 dark:border-slate-700 dark:hover:border-sky-400"
              >
                <img
                  src={getAvatarPresetDataUrl(preset)}
                  alt={preset.labelVi}
                  className={`h-7 w-7 object-cover ${settings.avatarShape === 'circle' ? 'rounded-full' : 'rounded-lg'}`}
                />
                <span className="text-slate-700 dark:text-slate-200">{preset.labelVi}</span>
              </button>
            ))}
          </div>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Ảnh đại diện mới áp dụng ngay cho logo ứng dụng, màn hình tải và biểu tượng tab trình duyệt. Nếu đã cài app ra màn hình chính Android, hãy gỡ lối tắt cũ rồi chọn &ldquo;Thêm vào màn hình chính&rdquo; lại để cập nhật icon ngoài màn hình chính.
        </p>

        {avatarMsg && (
          <p className="mt-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">{avatarMsg}</p>
        )}
      </section>

      {/* 1. Background Customization (New in v2!) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
        <div className="flex items-center gap-2">
          <Palette className="h-4.5 w-4.5 text-[#0F4C81] dark:text-sky-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Tùy chỉnh giao diện nền
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Chọn tông nền dịu mắt, màu tùy ý hoặc tải ảnh nền cá nhân (tự nén lưu offline trong trình duyệt).
        </p>

        {/* Preset Swatches */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {BG_PRESETS.map((preset) => {
            const active = settings.bgPreset === preset.id;
            return (
              <button
                key={preset.id}
                id={`bg-preset-${preset.id}`}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    bgPreset: preset.id,
                    theme: preset.isDark ? 'dark' : 'light',
                  })
                }
                className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition ${
                  active
                    ? 'border-[#0F4C81] ring-2 ring-[#0F4C81]/25 dark:border-sky-400 dark:ring-sky-400/25'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                }`}
              >
                <span
                  className="h-10 w-full rounded-lg border border-black/10 shadow-inner"
                  style={{ background: preset.cssBackground }}
                />
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {preset.labelVi}
                </span>
              </button>
            );
          })}
        </div>

        {/* Custom Color + Image Upload */}
        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Màu nền tự chọn
            </label>
            <div className="flex items-center gap-2.5">
              <input
                type="color"
                value={settings.customBgColor}
                onChange={(e) =>
                  onUpdateSettings({
                    customBgColor: e.target.value,
                    bgPreset: 'custom-color',
                  })
                }
                className="h-10 w-14 cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700"
                aria-label="Chọn màu nền tùy chỉnh"
              />
              <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                {settings.customBgColor.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ bgPreset: 'custom-color' })}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                  settings.bgPreset === 'custom-color'
                    ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                Áp dụng màu
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Ảnh nền cá nhân (lưu offline)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0F4C81] px-3 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500">
                {uploadingBg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                Tải ảnh từ máy
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadBgImage}
                  className="hidden"
                />
              </label>

              {settings.hasCustomBgImage && (
                <>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ bgPreset: 'custom-image' })}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      settings.bgPreset === 'custom-image'
                        ? 'border-[#0F4C81] bg-[#0F4C81]/10 text-[#0F4C81] dark:border-sky-400 dark:text-sky-300'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Dùng lại ảnh
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemoveBgImage()}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa ảnh
                  </button>
                </>
              )}
            </div>

            {settings.hasCustomBgImage && (
              <div className="pt-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>Độ phủ làm dịu nền (giúp chữ dễ đọc)</span>
                  <span className="font-mono font-bold">{settings.bgOverlayOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={85}
                  value={settings.bgOverlayOpacity}
                  onChange={(e) =>
                    onUpdateSettings({
                      bgOverlayOpacity: Number(e.target.value),
                      bgPreset: 'custom-image',
                    })
                  }
                  className="mt-1 w-full accent-[#0F4C81]"
                />
              </div>
            )}
          </div>
        </div>

        {bgMsg && (
          <p className="mt-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">{bgMsg}</p>
        )}
      </section>

      {/* 2. Daily Goals */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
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

      {/* 3. Audio & Theme Mode */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4.5 w-4.5 text-[#0F4C81] dark:text-sky-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Phát âm & Chế độ chữ</h2>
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
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Chế độ thẻ</span>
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

      {/* 4. AI Provider Configuration */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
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

      {/* 5. Image API Keys (Optional) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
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

      {/* 6. Backup / Restore & v2 Resync */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Sao lưu, Đồng bộ & Dữ liệu v2 (PC ↔ Android)
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Xuất file JSON chứa toàn bộ từ vựng, dữ liệu AI, tiến độ SRS và nhật ký ôn tập để chuyển sang thiết bị khác hoặc sao lưu an toàn.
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

          <button
            type="button"
            disabled={syncingVocab}
            onClick={() => void handleResyncPdfDataset()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingVocab ? 'animate-spin' : ''}`} />
            Đồng bộ lại bộ PDF v2
          </button>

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

      {/* 7. PWA Install */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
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
