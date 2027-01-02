import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Loader2, Plus, Star, Tag, X } from 'lucide-react';
import { db } from '../db/database';
import {
  GENERAL_TOEIC_TOPICS,
  HEALTHCARE_TOPICS,
  type CustomTopicTag,
  type TagColorKey,
  type TopicTag,
  type VocabCard,
} from '../types/vocab';
import {
  bulkUpdateWordTopics,
  createCustomTopic,
  setWordTopics,
} from '../services/tagService';
import {
  getCardTopics,
  resolveTopicDisplay,
  TAG_COLOR_KEYS,
  TAG_COLOR_STYLES,
} from '../utils/topicTags';

interface TagManagerModalProps {
  open: boolean;
  mode: 'single' | 'bulk';
  wordCard?: VocabCard | null;
  wordIds?: string[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function TagManagerModal({
  open,
  mode,
  wordCard,
  wordIds = [],
  onClose,
  onSaved,
}: TagManagerModalProps) {
  const [selectedTopics, setSelectedTopics] = useState<TopicTag[]>([]);
  const [bulkAction, setBulkAction] = useState<'add' | 'remove'>('add');
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<TagColorKey>('sky');
  const [creatingTag, setCreatingTag] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const customTopics = useLiveQuery(() => db.customTopics.orderBy('createdAt').toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );

  useEffect(() => {
    if (!open) return;
    setError('');
    setShowQuickCreate(false);
    setNewTagName('');
    setNewTagColor('sky');
    if (mode === 'single' && wordCard) {
      setSelectedTopics(getCardTopics(wordCard));
    } else {
      setBulkAction('add');
      setSelectedTopics([]);
    }
  }, [open, mode, wordCard]);

  if (!open) return null;

  const toggleTag = (tagId: TopicTag) => {
    setSelectedTopics((prev) =>
      prev.includes(tagId) ? prev.filter((t) => t !== tagId) : [...prev, tagId]
    );
  };

  const promotePrimary = (tagId: TopicTag) => {
    setSelectedTopics((prev) => [tagId, ...prev.filter((t) => t !== tagId)]);
  };

  const handleQuickCreate = async () => {
    setError('');
    setCreatingTag(true);
    try {
      const created = await createCustomTopic(newTagName, newTagColor);
      setSelectedTopics((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      setNewTagName('');
      setShowQuickCreate(false);
    } catch (err) {
      setError((err as Error)?.message || 'Không tạo được tag mới.');
    } finally {
      setCreatingTag(false);
    }
  };

  const handleSave = async () => {
    setError('');
    setSaving(true);
    try {
      if (mode === 'single' && wordCard) {
        await setWordTopics(wordCard.id, selectedTopics);
        const finalCount = selectedTopics.length > 0 ? selectedTopics.length : 1;
        onSaved(`Đã cập nhật ${finalCount} tag cho "${wordCard.word}".`);
        onClose();
      } else if (mode === 'bulk') {
        if (selectedTopics.length === 0) {
          setError('Vui lòng chọn ít nhất 1 tag để áp dụng.');
          setSaving(false);
          return;
        }
        const count = await bulkUpdateWordTopics(
          wordIds,
          bulkAction === 'add' ? selectedTopics : [],
          bulkAction === 'remove' ? selectedTopics : []
        );
        onSaved(
          bulkAction === 'add'
            ? `Đã gắn ${selectedTopics.length} tag cho ${count} từ.`
            : `Đã gỡ ${selectedTopics.length} tag khỏi ${count} từ.`
        );
        onClose();
      }
    } catch (err) {
      setError((err as Error)?.message || 'Không lưu được thay đổi tag.');
    } finally {
      setSaving(false);
    }
  };

  const renderGroup = (title: string, ids: TopicTag[]) => {
    if (ids.length === 0) return null;
    return (
      <div className="space-y-2">
        <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">{title}</p>
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id) => {
            const meta = resolveTopicDisplay(id, customMap);
            const isSelected = selectedTopics.includes(id);
            const isPrimary = mode === 'single' && isSelected && selectedTopics[0] === id;

            return (
              <div
                key={id}
                className={`inline-flex items-center overflow-hidden rounded-full border text-xs font-semibold transition ${
                  isSelected
                    ? `${meta.accentBg} ${meta.accentText} border-current/40 shadow-xs`
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                }`}
              >
                <button
                  type="button"
                  data-tag-option={id}
                  onClick={() => toggleTag(id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5"
                >
                  {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                  <span>{meta.shortLabel}</span>
                </button>
                {mode === 'single' && isSelected && (
                  <button
                    type="button"
                    data-promote-tag={id}
                    onClick={() => promotePrimary(id)}
                    title={isPrimary ? 'Tag chính (đang ưu tiên)' : 'Đặt làm tag chính'}
                    aria-label={isPrimary ? 'Tag chính' : 'Đặt làm tag chính'}
                    className={`border-l border-current/20 px-2 py-1.5 transition ${
                      isPrimary ? 'text-amber-500' : 'text-current/50 hover:text-amber-500'
                    }`}
                  >
                    <Star className={`h-3 w-3 ${isPrimary ? 'fill-amber-500' : ''}`} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#131C2E]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Tag className="h-4 w-4 shrink-0 text-[#0F4C81] dark:text-sky-400" />
            <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
              {mode === 'single' && wordCard
                ? `Gắn tag: ${wordCard.word}`
                : `Gắn tag hàng loạt (${wordIds.length} từ)`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'bulk' && (
          <div className="grid grid-cols-2 gap-1.5 border-b border-slate-100 px-5 py-2.5 dark:border-slate-800">
            <button
              id="btn-bulk-mode-add"
              type="button"
              onClick={() => {
                setBulkAction('add');
                setSelectedTopics([]);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                bulkAction === 'add'
                  ? 'bg-[#0F4C81] text-white dark:bg-sky-600'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Gắn thêm tag
            </button>
            <button
              id="btn-bulk-mode-remove"
              type="button"
              onClick={() => {
                setBulkAction('remove');
                setSelectedTopics([]);
                setShowQuickCreate(false);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                bulkAction === 'remove'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Gỡ tag
            </button>
          </div>
        )}

        <div className="subtle-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          {mode === 'single' && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chạm để bật/tắt tag. Nhấn biểu tượng <Star className="inline h-3 w-3 text-amber-500" /> để đặt tag chính (ưu tiên nhóm trong Nhật ký).
            </p>
          )}

          {mode === 'single' && selectedTopics.length === 0 && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              Chưa chọn tag nào — khi lưu, từ sẽ tự giữ tag General.
            </p>
          )}

          {mode === 'bulk' && bulkAction === 'remove' && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Từ bị gỡ hết tag sẽ tự chuyển về General, không bị xóa khỏi kho.
            </p>
          )}

          {/* Selected order preview for single mode */}
          {mode === 'single' && selectedTopics.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-900/50">
              <span className="text-[11px] font-semibold text-slate-500">Đang gắn:</span>
              {selectedTopics.map((id, idx) => {
                const meta = resolveTopicDisplay(id, customMap);
                return (
                  <span
                    key={id}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.accentBg} ${meta.accentText}`}
                  >
                    {idx === 0 && <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />}
                    {meta.shortLabel}
                  </span>
                );
              })}
            </div>
          )}

          {renderGroup('Bộ Nhân viên Y tế', [...HEALTHCARE_TOPICS])}
          {renderGroup('Tag chủ đề tự tạo', customTopics.map((c) => c.id))}
          {renderGroup('Bộ TOEIC 3000', [...GENERAL_TOEIC_TOPICS])}

          {/* Inline quick create custom tag */}
          {(mode === 'single' || bulkAction === 'add') && (
            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              {!showQuickCreate ? (
                <button
                  id="btn-toggle-inline-create-tag"
                  type="button"
                  onClick={() => setShowQuickCreate(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-semibold text-[#0F4C81] hover:border-[#0F4C81] hover:bg-sky-50/60 dark:border-slate-700 dark:text-sky-300 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tạo tag mới
                </button>
              ) : (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60">
                  <div className="flex gap-2">
                    <input
                      id="inline-new-tag-name"
                      type="text"
                      maxLength={40}
                      value={newTagName}
                      onChange={(e) => setNewTagName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (newTagName.trim()) void handleQuickCreate();
                        }
                      }}
                      placeholder="Tên tag mới (vd: Cấp cứu)..."
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      id="btn-inline-create-tag"
                      type="button"
                      disabled={creatingTag || !newTagName.trim()}
                      onClick={() => void handleQuickCreate()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50 dark:bg-sky-600"
                    >
                      {creatingTag && <Loader2 className="h-3 w-3 animate-spin" />}
                      Tạo & chọn
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {TAG_COLOR_KEYS.map((k) => {
                      const st = TAG_COLOR_STYLES[k];
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setNewTagColor(k)}
                          aria-label={st.labelVi}
                          className={`h-6 w-6 rounded-full border-2 transition ${
                            newTagColor === k ? 'scale-110 border-slate-900 dark:border-white' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: st.swatchHex }}
                        />
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setShowQuickCreate(false)}
                      className="ml-auto text-[11px] font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy
          </button>
          <button
            id="btn-save-word-tags"
            type="button"
            disabled={saving || (mode === 'bulk' && selectedTopics.length === 0)}
            onClick={() => void handleSave()}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
              mode === 'bulk' && bulkAction === 'remove'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#0F4C81] hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500'
            }`}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'single' ? 'Lưu tag' : bulkAction === 'add' ? 'Gắn tag' : 'Gỡ tag'}
          </button>
        </div>
      </div>
    </div>
  );
}
