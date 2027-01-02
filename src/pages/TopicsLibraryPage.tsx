import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  HeartPulse,
  List,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { db } from '../db/database';
import {
  GENERAL_TOEIC_TOPICS,
  HEALTHCARE_TOPICS,
  isHealthcareTopic,
  TOEIC_TOPICS,
  TOPIC_META,
  type AppSettings,
  type CardStatus,
  type StudyTopicFilter,
  type ToeicTopic,
  type VocabCard,
} from '../types/vocab';
import { TOPIC_ICON } from '../utils/topicIcons';
import { hasActiveAiKey } from '../services/settingsStore';
import { enrichAndSaveCard } from '../services/aiService';
import { playWordAudio } from '../services/audioService';
import { BatchEnrichModal } from '../components/BatchEnrichModal';
import { WordEditorModal } from '../components/WordEditorModal';

interface TopicsLibraryPageProps {
  settings: AppSettings;
  onStartStudy: (topic: StudyTopicFilter) => void;
  onOpenSettings: () => void;
}

type LibrarySort = 'rank' | 'alpha' | 'topic' | 'status';

const PAGE_SIZE = 50;

export function TopicsLibraryPage({
  settings,
  onStartStudy,
  onOpenSettings,
}: TopicsLibraryPageProps) {
  const [subTab, setSubTab] = useState<'topics' | 'library'>('topics');
  const [search, setSearch] = useState('');
  const [filterTopic, setFilterTopic] = useState<StudyTopicFilter>('ALL');
  const [filterStatus, setFilterStatus] = useState<CardStatus | 'ALL'>('ALL');
  const [filterEnriched, setFilterEnriched] = useState<'ALL' | 'ENRICHED' | 'MISSING'>('ALL');
  const [sortBy, setSortBy] = useState<LibrarySort>('rank');
  const [page, setPage] = useState(1);

  const [batchCards, setBatchCards] = useState<VocabCard[]>([]);
  const [batchTitle, setBatchTitle] = useState('');
  const [batchOpen, setBatchOpen] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<'manual' | 'import'>('manual');
  const [editingCard, setEditingCard] = useState<VocabCard | null>(null);
  const [enrichingWordId, setEnrichingWordId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const allWords = useLiveQuery(() => db.words.orderBy('rank').toArray(), []);
  const hasAiKey = hasActiveAiKey(settings);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const topicStats = useMemo(() => {
    const words = allWords || [];
    const now = Date.now();
    const map = Object.fromEntries(
      TOEIC_TOPICS.map((t) => [t, { total: 0, mastered: 0, due: 0, missingCards: [] as VocabCard[] }])
    ) as Record<ToeicTopic, { total: number; mastered: number; due: number; missingCards: VocabCard[] }>;

    let totalMastered = 0;
    let totalDue = 0;
    let healthcareTotal = 0;
    let healthcareMastered = 0;
    let healthcareDue = 0;

    for (const w of words) {
      const bucket = map[w.topic] || map.General;
      bucket.total += 1;
      const isMed = isHealthcareTopic(w.topic);
      if (isMed) healthcareTotal += 1;

      if (w.status === 'mastered') {
        bucket.mastered += 1;
        totalMastered += 1;
        if (isMed) healthcareMastered += 1;
      }
      if (w.status !== 'new' && w.nextReviewDate <= now) {
        bucket.due += 1;
        totalDue += 1;
        if (isMed) healthcareDue += 1;
      }
      if (!w.viMeaning || !w.exampleEn) {
        bucket.missingCards.push(w);
      }
    }
    return {
      map,
      total: words.length,
      totalMastered,
      totalDue,
      healthcareTotal,
      healthcareMastered,
      healthcareDue,
    };
  }, [allWords]);

  const filteredWords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (allWords || []).filter((w) => {
      if (filterTopic === 'HEALTHCARE' && !isHealthcareTopic(w.topic)) return false;
      if (filterTopic !== 'ALL' && filterTopic !== 'HEALTHCARE' && w.topic !== filterTopic) return false;
      if (filterStatus !== 'ALL' && w.status !== filterStatus) return false;
      const isRich = Boolean(w.viMeaning && w.exampleEn);
      if (filterEnriched === 'ENRICHED' && !isRich) return false;
      if (filterEnriched === 'MISSING' && isRich) return false;
      if (q) {
        const hit =
          w.word.toLowerCase().includes(q) ||
          w.viMeaning.toLowerCase().includes(q) ||
          w.topic.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    if (sortBy === 'alpha') {
      return [...list].sort((a, b) => a.word.localeCompare(b.word));
    }
    if (sortBy === 'topic') {
      return [...list].sort((a, b) => {
        const ia = TOEIC_TOPICS.indexOf(a.topic);
        const ib = TOEIC_TOPICS.indexOf(b.topic);
        if (ia !== ib) return ia - ib;
        return a.rank - b.rank;
      });
    }
    if (sortBy === 'status') {
      const order: Record<CardStatus, number> = { learning: 0, review: 1, new: 2, mastered: 3 };
      return [...list].sort((a, b) => {
        if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
        return a.rank - b.rank;
      });
    }
    return list;
  }, [allWords, search, filterTopic, filterStatus, filterEnriched, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredWords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredWords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleOpenTopicBatch = (topic: ToeicTopic) => {
    const nextMissing = topicStats.map[topic].missingCards.slice(0, Math.max(settings.dailyNewLimit, 12));
    setBatchTitle(`AI Batch · ${topic} (${nextMissing.length} từ kế tiếp)`);
    setBatchCards(nextMissing);
    setBatchOpen(true);
  };

  const handleSingleEnrich = async (card: VocabCard) => {
    if (!hasAiKey) {
      onOpenSettings();
      return;
    }
    setEnrichingWordId(card.id);
    try {
      await enrichAndSaveCard(card, settings);
      showToast(`AI đã bổ sung ví dụ & mẹo nhớ cho "${card.word}".`);
    } catch (err) {
      showToast((err as Error)?.message || 'Không gọi được AI.');
    } finally {
      setEnrichingWordId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Chủ đề & Kho từ vựng
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            Sắp xếp theo {TOEIC_TOPICS.length} chủ đề TOEIC cụ thể, tra cứu nhanh hoặc thêm từ vựng mới.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            id="btn-import-words"
            onClick={() => {
              setEditingCard(null);
              setEditorMode('import');
              setEditorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-200"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV/JSON
          </button>
          <button
            type="button"
            id="btn-add-word"
            onClick={() => {
              setEditingCard(null);
              setEditorMode('manual');
              setEditorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F4C81] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm từ mới
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/95 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300">
          {toast}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white/95 p-1 backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
        <button
          type="button"
          onClick={() => setSubTab('topics')}
          className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${
            subTab === 'topics'
              ? 'bg-[#0F4C81] text-white dark:bg-sky-600'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
          }`}
        >
          Chủ đề TOEIC ({TOEIC_TOPICS.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('library')}
          className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${
            subTab === 'library'
              ? 'bg-[#0F4C81] text-white dark:bg-sky-600'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
          }`}
        >
          Kho từ vựng ({topicStats.total.toLocaleString('vi-VN')})
        </button>
      </div>

      {subTab === 'topics' ? (
        <div className="space-y-6">
          {/* Dedicated Healthcare Staff Pack */}
          <div className="space-y-3">
            <div className="flex flex-col gap-3 rounded-2xl border border-teal-200/80 bg-white/95 p-5 shadow-xs backdrop-blur-xs sm:flex-row sm:items-center sm:justify-between dark:border-teal-900/60 dark:bg-[#131C2E]/95">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white">
                  <HeartPulse className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Bộ chuyên ngành Nhân viên Y tế (Bác sĩ · KTV XN · Lễ tân)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {topicStats.healthcareTotal} từ có sẵn IPA, nghĩa, ví dụ & mẹo nhớ ·{' '}
                    {topicStats.healthcareMastered} đã thuộc · {topicStats.healthcareDue} chờ ôn
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onStartStudy('HEALTHCARE')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700"
              >
                Học toàn bộ khối Y tế
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              {HEALTHCARE_TOPICS.map((topic) => {
                const meta = TOPIC_META[topic];
                const Icon = TOPIC_ICON[topic];
                const s = topicStats.map[topic];
                const pct = s.total > 0 ? Math.round((s.mastered / s.total) * 100) : 0;

                return (
                  <div
                    key={topic}
                    className="flex flex-col justify-between rounded-2xl border border-teal-200/70 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-teal-900/50 dark:bg-[#131C2E]/95"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.accentBg} ${meta.accentText}`}
                          >
                            <Icon className="h-5 w-5" />
                          </span>
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {meta.labelVi}
                            </h3>
                            <p className="text-[11px] font-medium text-slate-400">{topic}</p>
                          </div>
                        </div>
                        {s.due > 0 && (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                            {s.due} ôn
                          </span>
                        )}
                      </div>
                      <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                        {meta.description}
                      </p>
                      <div className="mt-3.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-slate-600 dark:text-slate-300">
                            {s.mastered} / {s.total} đã thuộc
                          </span>
                          <span className="font-mono text-teal-700 dark:text-teal-400">{pct}%</span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div className={`h-full rounded-full ${meta.barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => onStartStudy(topic)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-3 py-2 text-xs font-bold text-white hover:bg-teal-700"
                      >
                        Học vai trò này
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFilterTopic(topic);
                          setPage(1);
                          setSubTab('library');
                        }}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <List className="h-3.5 w-3.5" />
                        Xem danh sách từ ({s.total})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* General TOEIC 3000 Section */}
          <div className="space-y-3">
            <div className="flex flex-col gap-4 rounded-2xl border border-[#0F4C81]/25 bg-white/95 p-5 shadow-xs backdrop-blur-xs sm:flex-row sm:items-center sm:justify-between dark:border-sky-800/60 dark:bg-[#131C2E]/95">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0F4C81] text-white dark:bg-sky-600">
                  <BookOpen className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Bộ TOEIC 3000 cơ bản (Lộ trình tổng hợp · {topicStats.total.toLocaleString('vi-VN')} từ)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {topicStats.totalMastered} / {topicStats.total} từ đã thuộc ·{' '}
                    {topicStats.totalDue} thẻ đang chờ ôn tập
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onStartStudy('ALL')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F4C81] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                Học theo lộ trình
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {/* 10 Topic Cards */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {GENERAL_TOEIC_TOPICS.map((topic) => {
                const meta = TOPIC_META[topic];
                const Icon = TOPIC_ICON[topic];
                const s = topicStats.map[topic];
                const pct = s.total > 0 ? Math.round((s.mastered / s.total) * 100) : 0;

                return (
                  <div
                    key={topic}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-10 w-10 items-center justify-center rounded-xl ${meta.accentBg} ${meta.accentText}`}
                          >
                            <Icon className="h-5 w-5" />
                          </span>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              {topic}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {meta.labelVi}
                            </p>
                          </div>
                        </div>
                        {s.due > 0 && (
                          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                            {s.due} ôn
                          </span>
                        )}
                      </div>
                      <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                        {meta.description}
                      </p>
                      <div className="mt-3.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-slate-600 dark:text-slate-300">
                            {s.mastered} / {s.total} đã thuộc
                          </span>
                          <span className="font-mono text-[#0F4C81] dark:text-sky-400">{pct}%</span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div className={`h-full rounded-full ${meta.barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartStudy(topic)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0F4C81] px-3 py-2 text-xs font-bold text-white hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
                      >
                        Học chủ đề này
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      {s.missingCards.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenTopicBatch(topic)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          title={`Bổ sung ví dụ bằng AI cho ${topic}`}
                        >
                          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                          AI ({s.missingCards.length})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Search, Filters & Sort */}
          <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 backdrop-blur-xs sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800 dark:bg-[#131C2E]/95">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm từ, nghĩa..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-[#0F4C81] focus:bg-white dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <select
              id="library-topic-filter"
              value={filterTopic}
              onChange={(e) => {
                setFilterTopic(e.target.value as StudyTopicFilter);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">Mọi chủ đề</option>
              <option value="HEALTHCARE">
                Tất cả bộ Nhân viên Y tế ({topicStats.healthcareTotal})
              </option>
              <optgroup label="Bộ Nhân viên Y tế (3 vai trò)">
                {HEALTHCARE_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {TOPIC_META[t].labelVi} ({topicStats.map[t].total})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Bộ TOEIC 3000 (10 chủ đề)">
                {GENERAL_TOEIC_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t} ({topicStats.map[t].total})
                  </option>
                ))}
              </optgroup>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value as CardStatus | 'ALL');
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">Mọi trạng thái</option>
              <option value="new">Chưa học</option>
              <option value="learning">Đang học</option>
              <option value="review">Đang ôn</option>
              <option value="mastered">Đã thuộc</option>
            </select>

            <select
              value={filterEnriched}
              onChange={(e) => {
                setFilterEnriched(e.target.value as 'ALL' | 'ENRICHED' | 'MISSING');
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">Tất cả dữ liệu</option>
              <option value="ENRICHED">Đã có nghĩa + ví dụ</option>
              <option value="MISSING">Thiếu ví dụ AI</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as LibrarySort);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="rank">Sắp xếp: STT gốc (PDF)</option>
              <option value="topic">Sắp xếp: Theo chủ đề cụ thể</option>
              <option value="alpha">Sắp xếp: A → Z</option>
              <option value="status">Sắp xếp: Trạng thái học</option>
            </select>
          </div>

          {/* Results Table / Cards */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {pageItems.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Không tìm thấy từ vựng phù hợp bộ lọc.
                </div>
              ) : (
                pageItems.map((card) => {
                  const meta = TOPIC_META[card.topic] || TOPIC_META.General;
                  const statusBadge: Record<CardStatus, { label: string; cls: string }> = {
                    new: { label: 'Mới', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
                    learning: { label: 'Đang học', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' },
                    review: { label: 'Ôn tập', cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300' },
                    mastered: { label: 'Đã thuộc', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
                  };
                  const sb = statusBadge[card.status];

                  return (
                    <div
                      key={card.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-400">#{card.rank}</span>
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {card.word}
                          </span>
                          {card.pos && (
                            <span className="font-mono text-[11px] text-slate-400">{card.pos}</span>
                          )}
                          {card.ipa && (
                            <span className="hidden font-mono text-xs text-slate-400 sm:inline">
                              {card.ipa}
                            </span>
                          )}
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.accentBg} ${meta.accentText}`}>
                            {card.topic}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${sb.cls}`}>
                            {sb.label}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">
                          {card.viMeaning || (
                            <span className="italic text-slate-400">
                              Chưa có nghĩa Việt{card.enDefinition ? ` · ${card.enDefinition}` : ''}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void playWordAudio(card, settings.accent, settings.speechRate)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-[#0F4C81] dark:border-slate-700 dark:text-slate-400 dark:hover:text-sky-300"
                          title="Nghe phát âm"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                        {(!card.viMeaning || !card.exampleEn) && (
                          <button
                            type="button"
                            onClick={() => void handleSingleEnrich(card)}
                            disabled={enrichingWordId === card.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1.5 text-[11px] font-semibold text-[#0F4C81] hover:bg-sky-100 disabled:opacity-60 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300"
                            title="Dùng AI bổ sung ví dụ & mẹo nhớ"
                          >
                            {enrichingWordId === card.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Sparkles className="h-3 w-3" />
                            )}
                            AI
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCard(card);
                            setEditorMode('manual');
                            setEditorOpen(true);
                          }}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:text-white"
                          title="Chỉnh sửa"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
              <span>
                Hiển thị {filteredWords.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredWords.length)} / {filteredWords.length} từ
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 font-mono font-semibold">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <BatchEnrichModal
        open={batchOpen}
        title={batchTitle}
        cards={batchCards}
        settings={settings}
        onClose={() => setBatchOpen(false)}
        onOpenSettings={onOpenSettings}
      />

      <WordEditorModal
        open={editorOpen}
        initialMode={editorMode}
        editingCard={editingCard}
        settings={settings}
        onClose={() => setEditorOpen(false)}
        onSaved={(msg) => showToast(msg)}
      />
    </div>
  );
}
