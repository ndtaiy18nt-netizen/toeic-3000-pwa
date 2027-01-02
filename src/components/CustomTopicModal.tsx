import { useEffect, useState } from 'react';
import { Loader2, Tag, X } from 'lucide-react';
import type { CustomTopicTag, TagColorKey } from '../types/vocab';
import { createCustomTopic, updateCustomTopic } from '../services/tagService';
import { TAG_COLOR_KEYS, TAG_COLOR_STYLES } from '../utils/topicTags';

interface CustomTopicModalProps {
  open: boolean;
  editingTopic?: CustomTopicTag | null;
  onClose: () => void;
  onSaved: (tag: CustomTopicTag, mode: 'create' | 'edit') => void;
}

export function CustomTopicModal({
  open,
  editingTopic,
  onClose,
  onSaved,
}: CustomTopicModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<TagColorKey>('sky');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingTopic) {
      setName(editingTopic.name);
      setColor(editingTopic.color);
      setDescription(editingTopic.description || '');
    } else {
      setName('');
      setColor('sky');
      setDescription('');
    }
  }, [open, editingTopic]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editingTopic) {
        const updated = await updateCustomTopic(editingTopic.id, { name, color, description });
        onSaved(updated, 'edit');
      } else {
        const created = await createCustomTopic(name, color, description);
        onSaved(created, 'create');
      }
      onClose();
    } catch (err) {
      setError((err as Error)?.message || 'Không lưu được tag chủ đề.');
    } finally {
      setSaving(false);
    }
  };

  const previewStyle = TAG_COLOR_STYLES[color];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#131C2E]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {editingTopic ? 'Sửa tag chủ đề' : 'Tạo tag chủ đề mới'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form id="custom-topic-form" onSubmit={(e) => void handleSubmit(e)} className="subtle-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="custom-topic-name-input" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Tên tag (tối đa 40 ký tự) *
            </label>
            <input
              id="custom-topic-name-input"
              type="text"
              maxLength={40}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Cấp cứu, Giao tiếp phòng khám..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Màu hiển thị
            </span>
            <div className="flex flex-wrap gap-2">
              {TAG_COLOR_KEYS.map((key) => {
                const st = TAG_COLOR_STYLES[key];
                const active = color === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setColor(key)}
                    aria-label={st.labelVi}
                    title={st.labelVi}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition ${
                      active ? 'scale-110 border-slate-900 dark:border-white' : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: st.swatchHex }}
                  >
                    {active && <span className="h-2.5 w-2.5 rounded-full bg-white" />}
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${previewStyle.accentBg} ${previewStyle.accentText}`}>
                <Tag className="h-3 w-3" />
                {name.trim() || 'Xem trước tag'}
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="custom-topic-desc-input" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Mô tả ngắn (tùy chọn)
            </label>
            <textarea
              id="custom-topic-desc-input"
              rows={2}
              maxLength={120}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú phạm vi từ vựng của tag này..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        </form>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy
          </button>
          <button
            id="btn-save-custom-topic"
            type="submit"
            form="custom-topic-form"
            disabled={saving || !name.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c3f6b] disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingTopic ? 'Lưu thay đổi' : 'Tạo tag'}
          </button>
        </div>
      </div>
    </div>
  );
}
