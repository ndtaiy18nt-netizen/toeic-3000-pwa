import { CloudDownload, Loader2, Merge } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function SyncMigrationModal() {
  const { user, migrationPending, migrationBusy, resolveMigration } = useAuth();

  if (!migrationPending || !user) return null;

  return (
    <div
      id="sync-migration-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Đồng bộ dữ liệu cục bộ"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#131C2E]"
      >
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
          Phát hiện tiến độ học sẵn trên máy
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          Bạn vừa đăng nhập <strong>{user.email}</strong> trên thiết bị đang có sẵn dữ liệu cục bộ:
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/60">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Từ đã học/sửa:</span>{' '}
            <strong className="text-slate-900 dark:text-white">{migrationPending.touchedWords}</strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Tag tự tạo:</span>{' '}
            <strong className="text-slate-900 dark:text-white">{migrationPending.customTopics}</strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Ngày học:</span>{' '}
            <strong className="text-slate-900 dark:text-white">{migrationPending.dailyLogs}</strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Lượt nhật ký:</span>{' '}
            <strong className="text-slate-900 dark:text-white">{migrationPending.reviewEvents}</strong>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Bạn muốn xử lý dữ liệu hiện có trên máy thế nào?
        </p>

        <div className="mt-4 flex flex-col gap-2">
          <button
            id="btn-migration-merge"
            type="button"
            disabled={migrationBusy}
            onClick={() => void resolveMigration('merge')}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0c3f6b] disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            {migrationBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Merge className="h-4 w-4" />}
            Gộp tiến độ cục bộ lên tài khoản
          </button>
          <button
            id="btn-migration-cloud"
            type="button"
            disabled={migrationBusy}
            onClick={() => void resolveMigration('cloud-only')}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <CloudDownload className="h-4 w-4" />
            Bỏ qua local, tải nguyên dữ liệu từ Cloud
          </button>
        </div>
      </div>
    </div>
  );
}
