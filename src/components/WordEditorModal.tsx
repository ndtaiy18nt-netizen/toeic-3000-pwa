import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Loader2, Sparkles, Star, Upload, X } from 'lucide-react';
import {
  GENERAL_TOEIC_TOPICS,
  HEALTHCARE_TOPICS,
  type AppSettings,
  type CustomTopicTag,
  type TopicTag,
  type VocabCard,
} from '../types/vocab';
import { getCardTopics, normalizeCardTopics, resolveTopicDisplay } from '../utils/topicTags';
import { hasActiveAiKey } from '../services/settingsStore';
import { enrichSingleWord } from '../services/aiService';
import { db } from '../db/database';
import { markWordsDirty } from '../services/syncTracker';
import { importCustomWords, parseImportText, type ParsedCustomWord } from '../db/backupService';

interface WordEditorModalProps {
  open: boolean;
  initialMode?: 'manual' | 'import';
  editingCard?: VocabCard | null;
  settings: AppSettings;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function WordEditorModal({
  open,
  initialMode = 'manual',
  editingCard,
  settings,
  onClose,
  onSaved,
}: WordEditorModalProps) {
  const [mode, setMode] = useState<'manual' | 'import'>(initialMode);
  const [word, setWord] = useState('');
  const [ipa, setIpa] = useState('');
  const [pos, setPos] = useState('');
  const [selectedTopics, setSelectedTopics] = useState<TopicTag[]>(['Office']);
  const [viMeaning, setViMeaning] = useState('');
  const [exampleEn, setExampleEn] = useState('');
  const [exampleVi, setExampleVi] = useState('');
  const [mnemonic, setMnemonic] = useState('');
  const [imageQuery, setImageQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Import state
  const [importText, setImportText] = useState('');
  const [previewWords, setPreviewWords] = useState<ParsedCustomWord[]>([]);

  const customTopics = useLiveQuery(() => db.customTopics.orderBy('createdAt').toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );

  useEffect(() => {
    if (!open) return;
    setMode(editingCard ? 'manual' : initialMode);
    setError('');
    setImportText('');
    setPreviewWords([]);

    if (editingCard) {
      setWord(editingCard.word);
      setIpa(editingCard.ipa);
      setPos(editingCard.pos);
      setSelectedTopics(getCardTopics(editingCard));
      setViMeaning(editingCard.viMeaning);
      setExampleEn(editingCard.exampleEn);
      setExampleVi(editingCard.exampleVi);
      setMnemonic(editingCard.mnemonic);
      setImageQuery(editingCard.imageQuery);
    } else {
      setWord('');
      setIpa('');
      setPos('');
      setSelectedTopics(['Office']);
      setViMeaning('');
      setExampleEn('');
      setExampleVi('');
      setMnemonic('');
      setImageQuery('');
    }
  }, [open, editingCard, initialMode]);

  if (!open) return null;

  const hasKey = hasActiveAiKey(settings);

  const toggleTopic = (tagId: TopicTag) => {
    setSelectedTopics((prev) =>
      prev.includes(tagId) ? prev.filter((t) => t !== tagId) : [...prev, tagId]
    );
  };

  const promoteTopic = (tagId: TopicTag) => {
    setSelectedTopics((prev) => [tagId, ...prev.filter((t) => t !== tagId)]);
  };

  const handleAiAutoFill = async () => {
    const clean = word.trim().toLowerCase();
    if (!clean) {
      setError('Hãy nhập từ tiếng Anh trước khi gọi AI.');
      return;
    }
    setError('');
    setAiLoading(true);
    try {
      const normalized = normalizeCardTopics(selectedTopics);
      const res = await enrichSingleWord(
        { word: clean, ipa, pos, topic: normalized[0], enDefinition: editingCard?.enDefinition || '' },
        settings
      );
      setIpa(res.ipa);
      setPos(res.pos);
      setSelectedTopics((prev) => normalizeCardTopics([...prev, res.topic]));
      setViMeaning(res.viMeaning);
      setExampleEn(res.exampleEn);
      setExampleVi(res.exampleVi);
      setMnemonic(res.mnemonic);
      setImageQuery(res.imageQuery);
    } catch (err) {
      setError((err as Error)?.message || 'Không gọi được AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanWord = word.trim().toLowerCase();
    if (!cleanWord) {
      setError('Vui lòng nhập từ vựng tiếng Anh.');
      return;
    }
    setError('');
    setSaving(true);

    try {
      let finalIpa = ipa.trim();
      let finalPos = pos.trim();
      let finalTopics = normalizeCardTopics(selectedTopics);
      let finalVi = viMeaning.trim();
      let finalExEn = exampleEn.trim();
      let finalExVi = exampleVi.trim();
      let finalMnemonic = mnemonic.trim();
      let finalImgQuery = imageQuery.trim();

      // Auto-enrich new words when AI key exists and meaning/example is blank
      if (!finalVi && !finalExEn && hasKey && navigator.onLine) {
        try {
          const ai = await enrichSingleWord(
            { word: cleanWord, ipa: finalIpa, pos: finalPos, topic: finalTopics[0], enDefinition: '' },
            settings
          );
          finalIpa = finalIpa || ai.ipa;
          finalPos = finalPos || ai.pos;
          finalTopics = normalizeCardTopics([...finalTopics, ai.topic]);
          finalVi = ai.viMeaning;
          finalExEn = ai.exampleEn;
          finalExVi = ai.exampleVi;
          finalMnemonic = ai.mnemonic;
          finalImgQuery = ai.imageQuery;
        } catch {
          // Still save the raw word gracefully
        }
      }

      const isEnriched: 0 | 1 = finalVi && finalExEn ? 1 : 0;

      const now = Date.now();
      if (editingCard) {
        const updated: VocabCard = {
          ...editingCard,
          word: cleanWord,
          ipa: finalIpa,
          ipaUk: editingCard.ipaUk || finalIpa,
          pos: finalPos,
          topic: finalTopics[0],
          topics: finalTopics,
          viMeaning: finalVi,
          exampleEn: finalExEn,
          exampleVi: finalExVi,
          mnemonic: finalMnemonic,
          imageQuery: finalImgQuery,
          isEnriched,
          enrichedAt: isEnriched ? now : editingCard.enrichedAt,
          updatedAt: now,
        };
        await db.words.put(updated);
        markWordsDirty([updated.id]);
        onSaved(`Đã cập nhật từ "${cleanWord}".`);
      } else {
        const existing = await db.words.where('word').equals(cleanWord).first();
        const totalCount = await db.words.count();
        const id = existing?.id || cleanWord.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `w-${now}`;
        const cardTopics = existing ? normalizeCardTopics([...finalTopics, ...getCardTopics(existing)]) : finalTopics;
        const card: VocabCard = {
          ...(existing || {
            status: 'new' as const,
            interval: 0,
            easeFactor: 2.5,
            repetitions: 0,
            lapses: 0,
            nextReviewDate: 0,
            enDefinition: '',
            rank: totalCount + 1,
            source: 'custom' as const,
          }),
          id,
          word: cleanWord,
          ipa: finalIpa,
          ipaUk: existing?.ipaUk || finalIpa,
          pos: finalPos,
          topic: cardTopics[0],
          topics: cardTopics,
          viMeaning: finalVi,
          exampleEn: finalExEn,
          exampleVi: finalExVi,
          mnemonic: finalMnemonic,
          imageQuery: finalImgQuery,
          isEnriched,
          enrichedAt: isEnriched ? now : undefined,
          updatedAt: now,
        };
        await db.words.put(card);
        markWordsDirty([card.id]);
        onSaved(existing ? `Đã cập nhật từ "${cleanWord}".` : `Đã thêm từ mới "${cleanWord}".`);
      }
      onClose();
    } catch (err) {
      setError((err as Error)?.message || 'Không lưu được từ vựng.');
    } finally {
      setSaving(false);
    }
  };

  const handleParseImport = (text: string, name = '') => {
    setError('');
    try {
      const parsed = parseImportText(text, name);
      if (parsed.kind === 'wordlist') {
        setPreviewWords(parsed.words);
      } else {
        setError('File này là file Backup đầy đủ. Vui lòng nhập tại mục Cài đặt → Sao lưu & Đồng bộ.');
        setPreviewWords([]);
      }
    } catch (err) {
      setError((err as Error)?.message || 'Định dạng CSV/JSON không hợp lệ.');
      setPreviewWords([]);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    handleParseImport(text, file.name);
  };

  const handleConfirmImport = async () => {
    if (previewWords.length === 0) return;
    setSaving(true);
    setError('');
    try {
      const res = await importCustomWords(previewWords);
      onSaved(`Đã import: thêm mới ${res.added} từ, cập nhật ${res.updated} từ.`);
      onClose();
    } catch (err) {
      setError((err as Error)?.message || 'Lỗi khi lưu danh sách import.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#131C2E]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {editingCard ? `Chỉnh sửa từ: ${editingCard.word}` : 'Thêm từ vựng / Import'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch */}
        {!editingCard && (
          <div className="grid grid-cols-2 gap-1.5 border-b border-slate-100 px-5 py-2.5 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'manual'
                  ? 'bg-[#0F4C81] text-white dark:bg-sky-600'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Thêm thủ công
            </button>
            <button
              type="button"
              onClick={() => setMode('import')}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'import'
                  ? 'bg-[#0F4C81] text-white dark:bg-sky-600'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Import CSV / JSON
            </button>
          </div>
        )}

        {/* Body */}
        <div className="subtle-scroll flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          {mode === 'manual' ? (
            <form id="word-editor-form" onSubmit={handleSaveManual} className="space-y-3.5">
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Từ vựng (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={word}
                    onChange={(e) => setWord(e.target.value)}
                    placeholder="Ví dụ: reimbursement"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                {hasKey && (
                  <button
                    type="button"
                    onClick={() => void handleAiAutoFill()}
                    disabled={aiLoading}
                    className="mt-5 inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-50 px-3 py-2 text-xs font-semibold text-[#0F4C81] transition hover:bg-sky-100 disabled:opacity-60 dark:bg-sky-950/70 dark:text-sky-300"
                  >
                    {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    AI tự điền
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">IPA</label>
                  <input
                    type="text"
                    value={ipa}
                    onChange={(e) => setIpa(e.target.value)}
                    placeholder="/.../"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Từ loại</label>
                  <input
                    type="text"
                    value={pos}
                    onChange={(e) => setPos(e.target.value)}
                    placeholder="n. / v. / adj."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Tag chủ đề (nhấn <Star className="inline h-3 w-3 text-amber-500" /> để đặt tag chính)
                  </label>
                  {selectedTopics.length === 0 && (
                    <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      Tự giữ General
                    </span>
                  )}
                </div>
                <div className="subtle-scroll max-h-36 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-900/50">
                  {[
                    { label: 'Nhân viên Y tế', ids: [...HEALTHCARE_TOPICS] as TopicTag[] },
                    { label: 'Tag tự tạo', ids: customTopics.map((c) => c.id) },
                    { label: 'TOEIC 3000', ids: [...GENERAL_TOEIC_TOPICS] as TopicTag[] },
                  ].map((group) =>
                    group.ids.length === 0 ? null : (
                      <div key={group.label} className="space-y-1">
                        <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">{group.label}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {group.ids.map((id) => {
                            const meta = resolveTopicDisplay(id, customMap);
                            const active = selectedTopics.includes(id);
                            const isPrimary = active && selectedTopics[0] === id;
                            return (
                              <div
                                key={id}
                                className={`inline-flex items-center overflow-hidden rounded-full border text-[11px] font-semibold transition ${
                                  active
                                    ? `${meta.accentBg} ${meta.accentText} border-current/40`
                                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleTopic(id)}
                                  className="px-2.5 py-1"
                                >
                                  {meta.shortLabel}
                                </button>
                                {active && (
                                  <button
                                    type="button"
                                    onClick={() => promoteTopic(id)}
                                    title={isPrimary ? 'Tag chính' : 'Đặt làm tag chính'}
                                    aria-label={isPrimary ? 'Tag chính' : 'Đặt làm tag chính'}
                                    className={`border-l border-current/20 px-1.5 py-1 ${
                                      isPrimary ? 'text-amber-500' : 'text-current/50 hover:text-amber-500'
                                    }`}
                                  >
                                    <Star className={`h-2.5 w-2.5 ${isPrimary ? 'fill-amber-500' : ''}`} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nghĩa tiếng Việt
                </label>
                <input
                  type="text"
                  value={viMeaning}
                  onChange={(e) => setViMeaning(e.target.value)}
                  placeholder="Để trống AI sẽ tự bổ sung khi lưu (nếu có API Key)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Câu ví dụ (English)
                </label>
                <textarea
                  rows={2}
                  value={exampleEn}
                  onChange={(e) => setExampleEn(e.target.value)}
                  placeholder="Please submit your request for reimbursement."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Dịch câu ví dụ (Tiếng Việt)
                </label>
                <textarea
                  rows={2}
                  value={exampleVi}
                  onChange={(e) => setExampleVi(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Mẹo nhớ nhanh
                  </label>
                  <input
                    type="text"
                    value={mnemonic}
                    onChange={(e) => setMnemonic(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Từ khóa tìm ảnh (EN)
                  </label>
                  <input
                    type="text"
                    value={imageQuery}
                    onChange={(e) => setImageQuery(e.target.value)}
                    placeholder="expense receipt desk"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>
            </form>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-white">Định dạng CSV gợi ý:</p>
                <code className="mt-1 block overflow-x-auto font-mono text-[11px] text-[#0F4C81] dark:text-sky-300">
                  word,ipa,pos,topic,viMeaning,exampleEn,exampleVi
                </code>
                <p className="mt-1 text-[11px] text-slate-500">
                  Hoặc file JSON dạng mảng các object chứa key <code>word</code>, <code>viMeaning</code>...
                </p>
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition hover:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900/40">
                <Upload className="mb-1.5 h-5 w-5 text-[#0F4C81] dark:text-sky-400" />
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Chọn file .CSV hoặc .JSON từ máy
                </span>
                <input type="file" accept=".csv,.json,.txt" onChange={handleFileChange} className="hidden" />
              </label>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Hoặc dán trực tiếp nội dung CSV/JSON:
                </label>
                <textarea
                  rows={4}
                  value={importText}
                  onChange={(e) => {
                    setImportText(e.target.value);
                    if (e.target.value.trim()) handleParseImport(e.target.value);
                    else setPreviewWords([]);
                  }}
                  placeholder={'word,pos,topic,viMeaning\ncommission,n.,Finance & Banking,tiền hoa hồng'}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              {previewWords.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    Xem trước: tìm thấy {previewWords.length} từ hợp lệ
                  </p>
                  <div className="mt-2 max-h-28 overflow-y-auto space-y-1 text-xs">
                    {previewWords.slice(0, 6).map((w, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
                        <span className="font-semibold">{w.word}</span>
                        <span className="truncate text-slate-500">{w.viMeaning || '(chưa có nghĩa)'}</span>
                      </div>
                    ))}
                    {previewWords.length > 6 && (
                      <p className="text-[11px] text-slate-500">... và {previewWords.length - 6} từ khác</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy
          </button>
          {mode === 'manual' ? (
            <button
              type="submit"
              form="word-editor-form"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c3f6b] disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingCard ? 'Lưu thay đổi' : 'Thêm từ vựng'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConfirmImport()}
              disabled={saving || previewWords.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c3f6b] disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Import {previewWords.length > 0 ? `${previewWords.length} từ` : ''}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
