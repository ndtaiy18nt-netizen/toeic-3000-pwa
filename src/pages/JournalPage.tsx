import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  NotebookText,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { db } from '../db/database';
import {
  isHealthcareTopic,
  type AppSettings,
  type CustomTopicTag,
  type SrsRating,
  type StudyTopicFilter,
  type TopicTag,
  type VocabCard,
} from '../types/vocab';
import {
  getAllOrderedTopicIds,
  getCardTopics,
  normalizeCardTopics,
  resolveTopicDisplay,
} from '../utils/topicTags';
import { getTodayDateKey } from '../services/srsEngine';
import { playWordAudio } from '../services/audioService';

interface JournalPageProps {
  settings: AppSettings;
}

type TimeScope = 'all' | 'month' | 'week' | 'day';
type SortMode = 'by-topic' | 'recent' | 'alpha' | 'weak-first';
type StatusFilter = 'all' | 'weak' | 'mastered';
type CopyFormat =
  | 'prompt-part5'
  | 'prompt-passage'
  | 'prompt-translate'
  | 'prompt-medical-roleplay'
  | 'compact'
  | 'detailed';

interface JournalWordEntry {
  wordId: string;
  word: string;
  pos: string;
  ipa: string;
  viMeaning: string;
  exampleEn: string;
  topic: TopicTag;
  topics: TopicTag[];
  status: VocabCard['status'];
  reviewCount: number;
  lastTimestamp: number;
  lastDate: string;
  lastRating: SrsRating;
  againCount: number;
  hardCount: number;
}

const RATING_LABEL: Record<SrsRating, { text: string; cls: string }> = {
  again: { text: 'Quên', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  hard: { text: 'Khó', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  good: { text: 'Nhớ', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  easy: { text: 'Dễ', cls: 'bg-sky-50 text-[#0F4C81] dark:bg-sky-950/60 dark:text-sky-300' },
};

function getMonday(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function getMonthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatViDateShort(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatWeekLabel(start: Date): string {
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const s = `${String(start.getDate()).padStart(2, '0')}/${String(start.getMonth() + 1).padStart(2, '0')}`;
  const e = `${String(end.getDate()).padStart(2, '0')}/${String(end.getMonth() + 1).padStart(2, '0')}/${end.getFullYear()}`;
  return `${s} – ${e}`;
}

function formatWordsForCopy(
  items: JournalWordEntry[],
  format: CopyFormat,
  groupByTopic: boolean,
  periodLabel: string,
  orderedTopicIds: TopicTag[],
  customMap: Map<string, CustomTopicTag>
): string {
  if (items.length === 0) return '';

  const renderLine = (w: JournalWordEntry) => {
    if (format === 'detailed') {
      const ipa = w.ipa ? ` ${w.ipa}` : '';
      const pos = w.pos ? ` (${w.pos})` : '';
      const ex = w.exampleEn ? ` | Ví dụ: ${w.exampleEn}` : '';
      return `- ${w.word}${pos}${ipa}: ${w.viMeaning || '(chưa có nghĩa)'}${ex}`;
    }
    const pos = w.pos ? ` (${w.pos})` : '';
    return `- ${w.word}${pos}: ${w.viMeaning || '(chưa có nghĩa)'}`;
  };

  let wordListBlock = '';
  if (groupByTopic) {
    // Group each unique word exactly once under its primary tag (item.topic = item.topics[0])
    const groups = new Map<TopicTag, JournalWordEntry[]>();
    for (const item of items) {
      const arr = groups.get(item.topic) || [];
      arr.push(item);
      groups.set(item.topic, arr);
    }
    const sections: string[] = [];
    for (const topic of orderedTopicIds) {
      const arr = groups.get(topic);
      if (!arr || arr.length === 0) continue;
      const meta = resolveTopicDisplay(topic, customMap);
      const heading = meta.isCustom
        ? `${meta.labelVi}`
        : `${topic} - ${meta.labelVi}`;
      sections.push(`[${heading}] (${arr.length} từ)\n${arr.map(renderLine).join('\n')}`);
    }
    wordListBlock = sections.join('\n\n');
  } else {
    wordListBlock = items.map(renderLine).join('\n');
  }

  if (format === 'compact' || format === 'detailed') {
    return `Danh sách ${items.length} từ vựng TOEIC đã học (${periodLabel}):\n\n${wordListBlock}`;
  }

  if (format === 'prompt-part5') {
    return `Hãy đóng vai giáo viên TOEIC chuyên nghiệp. Dựa trên danh sách ${items.length} từ vựng tôi đã học (${periodLabel}) dưới đây, hãy tạo bài tập luyện tập TOEIC Part 5 (điền từ vào chỗ trống, 4 đáp án A/B/C/D):

Yêu cầu:
1. Tạo 10 câu trắc nghiệm Part 5 sát đề thi TOEIC thực tế (ưu tiên lồng ghép các từ trong danh sách, kèm bẫy từ loại / ngữ cảnh / từ đồng âm gần nghĩa).
2. Sau câu hỏi, để riêng phần ĐÁP ÁN & GIẢI THÍCH NGẮN GỌN bằng tiếng Việt (giải thích vì sao đúng, nghĩa các đáp án nhiễu, lưu ý collocation TOEIC).
3. Nếu danh sách ít hơn 10 từ, dùng mỗi từ 1-2 lần ở ngữ cảnh khác nhau.

Danh sách từ vựng:
${wordListBlock}`;
  }

  if (format === 'prompt-passage') {
    return `Hãy đóng vai giáo viên TOEIC. Hãy viết 1 đoạn văn công sở ngắn (email thông báo / memo nội bộ / bài quảng cáo kiểu TOEIC Part 6–7, khoảng 150–200 từ) sử dụng tự nhiên tối đa các từ trong danh sách ${items.length} từ đã học (${periodLabel}) dưới đây.

Yêu cầu:
1. In đậm tất cả từ vựng trong danh sách khi xuất hiện trong đoạn văn.
2. Kèm bản dịch tiếng Việt tự nhiên ngay bên dưới.
3. Tạo 4 câu hỏi đọc hiểu trắc nghiệm (A/B/C/D) + đáp án giải thích.

Danh sách từ vựng:
${wordListBlock}`;
  }

  if (format === 'prompt-medical-roleplay') {
    return `Hãy đóng vai giảng viên tiếng Anh y khoa chuyên nghiệp. Dựa trên danh sách ${items.length} từ/cụm từ tôi đã học (${periodLabel}) dưới đây, hãy tạo tình huống thực hành giao tiếp thực tế tại bệnh viện/phòng khám quốc tế:

Yêu cầu:
1. Viết 1 đoạn hội thoại song ngữ Anh – Việt tự nhiên (8–12 lượt thoại) giữa bệnh nhân nước ngoài và nhân viên y tế (Bác sĩ / KTV Xét nghiệm / Lễ tân Y tế), lồng ghép và in đậm tối đa các từ trong danh sách.
2. Tạo 5 bài tập phản xạ tình huống ngắn (1–2 câu hỏi của bệnh nhân hoặc chỉ đạo nội bộ bằng tiếng Anh/Việt) để tôi tự luyện trả lời, kèm đáp án mẫu ngắn gọn ở cuối.

Danh sách từ vựng:
${wordListBlock}`;
  }

  // prompt-translate
  return `Hãy tạo bài tập luyện viết & dịch câu Việt → Anh (ngữ cảnh công sở / TOEIC) từ ${items.length} từ vựng tôi đã học (${periodLabel}):

Yêu cầu:
1. Cho 8–10 câu tiếng Việt ngắn gọn, tự nhiên (có gợi ý 1 từ vựng tiếng Anh bắt buộc dùng cho mỗi câu).
2. Không đưa đáp án ngay — hãy đợi tôi trả lời rồi mới chấm điểm, sửa ngữ pháp và gợi ý cách diễn đạt tự nhiên hơn (hoặc để đáp án gợi ý cuối cùng trong phần ẩn).

Danh sách từ vựng:
${wordListBlock}`;
}

export function JournalPage({ settings }: JournalPageProps) {
  const [scope, setScope] = useState<TimeScope>('all');
  const [selectedDate, setSelectedDate] = useState(() => getTodayDateKey());
  const [selectedMonth, setSelectedMonth] = useState(() => getMonthKey(new Date()));
  const [selectedWeekStart, setSelectedWeekStart] = useState(() => getMonday(new Date()));

  const [filterTopic, setFilterTopic] = useState<StudyTopicFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('by-topic');
  const [copyFormat, setCopyFormat] = useState<CopyFormat>('prompt-part5');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showPreview, setShowPreview] = useState(false);
  const [copiedBanner, setCopiedBanner] = useState('');

  const allWords = useLiveQuery(() => db.words.toArray(), []);
  const customTopics = useLiveQuery(() => db.customTopics.orderBy('createdAt').toArray(), []) || [];
  const allEvents = useLiveQuery(() => db.reviewEvents.orderBy('timestamp').reverse().toArray(), []);

  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );
  const orderedTopicIds = useMemo(() => getAllOrderedTopicIds(customTopics), [customTopics]);

  const periodRange = useMemo(() => {
    if (scope === 'day') {
      return {
        label: `Ngày ${formatViDateShort(selectedDate)}`,
        matches: (dateKey: string) => dateKey === selectedDate,
      };
    }
    if (scope === 'month') {
      const [y, m] = selectedMonth.split('-');
      return {
        label: `Tháng ${m}/${y}`,
        matches: (dateKey: string) => dateKey.startsWith(selectedMonth),
      };
    }
    if (scope === 'week') {
      const startKey = getTodayDateKey(selectedWeekStart);
      const endDate = new Date(
        selectedWeekStart.getFullYear(),
        selectedWeekStart.getMonth(),
        selectedWeekStart.getDate() + 6
      );
      const endKey = getTodayDateKey(endDate);
      return {
        label: `Tuần ${formatWeekLabel(selectedWeekStart)}`,
        matches: (dateKey: string) => dateKey >= startKey && dateKey <= endKey,
      };
    }
    return {
      label: 'Toàn bộ quá trình',
      matches: () => true,
    };
  }, [scope, selectedDate, selectedMonth, selectedWeekStart]);

  const { entries, totalReviewTurns } = useMemo(() => {
    const words = allWords || [];
    const events = allEvents || [];
    const wordMap = new Map(words.map((w) => [w.id, w]));

    const map = new Map<string, JournalWordEntry>();
    let turns = 0;

    for (const ev of events) {
      if (!periodRange.matches(ev.date)) continue;
      turns += 1;
      const card = wordMap.get(ev.wordId);
      const existing = map.get(ev.wordId);
      if (!existing) {
        const entryTopics = card ? getCardTopics(card) : normalizeCardTopics([ev.topic]);
        map.set(ev.wordId, {
          wordId: ev.wordId,
          word: card?.word || ev.word,
          pos: card?.pos || '',
          ipa: card?.ipa || '',
          viMeaning: card?.viMeaning || '',
          exampleEn: card?.exampleEn || '',
          topic: entryTopics[0],
          topics: entryTopics,
          status: card?.status || 'learning',
          reviewCount: 1,
          lastTimestamp: ev.timestamp,
          lastDate: ev.date,
          lastRating: ev.rating,
          againCount: ev.rating === 'again' ? 1 : 0,
          hardCount: ev.rating === 'hard' ? 1 : 0,
        });
      } else {
        existing.reviewCount += 1;
        if (ev.rating === 'again') existing.againCount += 1;
        if (ev.rating === 'hard') existing.hardCount += 1;
        if (ev.timestamp > existing.lastTimestamp) {
          existing.lastTimestamp = ev.timestamp;
          existing.lastDate = ev.date;
          existing.lastRating = ev.rating;
        }
      }
    }

    // Compatibility fallback for cards reviewed in v1 before reviewEvents table existed
    for (const w of words) {
      if (w.status === 'new' || !w.lastReviewedAt || map.has(w.id)) continue;
      const dKey = getTodayDateKey(new Date(w.lastReviewedAt));
      if (!periodRange.matches(dKey)) continue;
      turns += 1;
      const entryTopics = getCardTopics(w);
      map.set(w.id, {
        wordId: w.id,
        word: w.word,
        pos: w.pos,
        ipa: w.ipa,
        viMeaning: w.viMeaning,
        exampleEn: w.exampleEn,
        topic: entryTopics[0],
        topics: entryTopics,
        status: w.status,
        reviewCount: Math.max(1, w.repetitions + w.lapses),
        lastTimestamp: w.lastReviewedAt,
        lastDate: dKey,
        lastRating: w.status === 'mastered' ? 'easy' : w.lapses > 0 ? 'again' : 'good',
        againCount: w.lapses,
        hardCount: 0,
      });
    }

    return { entries: Array.from(map.values()), totalReviewTurns: turns };
  }, [allWords, allEvents, periodRange]);

  const topicCounts = useMemo(() => {
    const counts: Record<TopicTag, number> = {};
    for (const e of entries) {
      for (const t of e.topics) {
        counts[t] = (counts[t] || 0) + 1;
      }
    }
    return counts;
  }, [entries]);

  const healthcareCount = useMemo(
    () => entries.filter((e) => e.topics.some(isHealthcareTopic)).length,
    [entries]
  );

  const filteredEntries = useMemo(() => {
    const list = entries.filter((e) => {
      if (filterTopic === 'HEALTHCARE' && !e.topics.some(isHealthcareTopic)) return false;
      if (filterTopic !== 'ALL' && filterTopic !== 'HEALTHCARE' && !e.topics.includes(filterTopic)) return false;
      if (statusFilter === 'weak' && !(e.againCount > 0 || e.hardCount > 0 || e.status === 'learning')) {
        return false;
      }
      if (statusFilter === 'mastered' && e.status !== 'mastered') return false;
      return true;
    });

    if (sortMode === 'alpha') {
      return [...list].sort((a, b) => a.word.localeCompare(b.word));
    }
    if (sortMode === 'weak-first') {
      return [...list].sort((a, b) => {
        const wa = a.againCount * 3 + a.hardCount;
        const wb = b.againCount * 3 + b.hardCount;
        if (wb !== wa) return wb - wa;
        return b.lastTimestamp - a.lastTimestamp;
      });
    }
    if (sortMode === 'by-topic') {
      return [...list].sort((a, b) => {
        const ia = orderedTopicIds.indexOf(a.topic);
        const ib = orderedTopicIds.indexOf(b.topic);
        const sa = ia === -1 ? 999 : ia;
        const sb = ib === -1 ? 999 : ib;
        if (sa !== sb) return sa - sb;
        return b.lastTimestamp - a.lastTimestamp;
      });
    }
    return [...list].sort((a, b) => b.lastTimestamp - a.lastTimestamp);
  }, [entries, filterTopic, statusFilter, sortMode, orderedTopicIds]);

  const groupedByTopic = useMemo(() => {
    // Each unique word appears ONCE under its primary tag (e.topic)
    const groups: Array<{ topic: TopicTag; items: JournalWordEntry[] }> = [];
    for (const t of orderedTopicIds) {
      const items = filteredEntries.filter((e) => e.topic === t);
      if (items.length > 0) groups.push({ topic: t, items });
    }
    return groups;
  }, [filteredEntries, orderedTopicIds]);

  const activeTargetList = useMemo(() => {
    if (selectedIds.size === 0) return filteredEntries;
    const picked = filteredEntries.filter((e) => selectedIds.has(e.wordId));
    return picked.length > 0 ? picked : filteredEntries;
  }, [filteredEntries, selectedIds]);

  const generatedCopyText = useMemo(
    () =>
      formatWordsForCopy(
        activeTargetList,
        copyFormat,
        sortMode === 'by-topic' || filterTopic === 'ALL' || filterTopic === 'HEALTHCARE',
        periodRange.label,
        orderedTopicIds,
        customMap
      ),
    [activeTargetList, copyFormat, sortMode, filterTopic, periodRange.label, orderedTopicIds, customMap]
  );

  const toggleSelect = (wordId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(wordId)) next.delete(wordId);
      else next.add(wordId);
      return next;
    });
  };

  const copyTextSafely = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedBanner(label);
    setTimeout(() => setCopiedBanner(''), 3000);
  };

  const handleDownloadTxt = () => {
    if (!generatedCopyText) return;
    const blob = new Blob([generatedCopyText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhat-ky-toeic-${scope}-${getTodayDateKey()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const shiftDay = (delta: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d + delta);
    setSelectedDate(getTodayDateKey(dt));
  };

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(getMonthKey(dt));
  };

  const shiftWeek = (deltaDays: number) => {
    const dt = new Date(
      selectedWeekStart.getFullYear(),
      selectedWeekStart.getMonth(),
      selectedWeekStart.getDate() + deltaDays
    );
    setSelectedWeekStart(dt);
  };

  const weakCount = entries.filter((e) => e.againCount > 0 || e.hardCount > 0 || e.status === 'learning').length;
  const wordById = useMemo(() => new Map((allWords || []).map((w) => [w.id, w])), [allWords]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Nhật ký từ đã học
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Theo dõi quá trình học theo ngày / tuần / tháng, sắp xếp theo chủ đề và copy sang AI tạo bài tập.
          </p>
        </div>
      </div>

      {/* Time Scope Selector */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
        <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
          {([
            { id: 'all', label: 'Toàn bộ' },
            { id: 'month', label: 'Tháng' },
            { id: 'week', label: 'Tuần' },
            { id: 'day', label: 'Ngày' },
          ] as Array<{ id: TimeScope; label: string }>).map((t) => (
            <button
              key={t.id}
              id={`journal-scope-${t.id}`}
              type="button"
              onClick={() => {
                setScope(t.id);
                setSelectedIds(new Set());
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                scope === t.id
                  ? 'bg-[#0F4C81] text-white shadow-xs dark:bg-sky-600'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Sub Date Navigator */}
        {scope === 'day' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftDay(-1)}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700"
                aria-label="Ngày trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={() => shiftDay(1)}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700"
                aria-label="Ngày sau"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDate(getTodayDateKey())}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F4C81] hover:bg-slate-50 dark:border-slate-700 dark:text-sky-300"
            >
              Hôm nay
            </button>
          </div>
        )}

        {scope === 'week' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftWeek(-7)}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700"
                aria-label="Tuần trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                {formatWeekLabel(selectedWeekStart)}
              </span>
              <button
                type="button"
                onClick={() => shiftWeek(7)}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700"
                aria-label="Tuần sau"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSelectedWeekStart(getMonday(new Date()))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F4C81] hover:bg-slate-50 dark:border-slate-700 dark:text-sky-300"
            >
              Tuần này
            </button>
          </div>
        )}

        {scope === 'month' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700"
                aria-label="Tháng trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700"
                aria-label="Tháng sau"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMonth(getMonthKey(new Date()))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F4C81] hover:bg-slate-50 dark:border-slate-700 dark:text-sky-300"
            >
              Tháng này
            </button>
          </div>
        )}

        {/* Quick Period Summary */}
        <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center dark:border-slate-800">
          <div>
            <p className="text-lg font-extrabold text-[#0F4C81] dark:text-sky-400">{entries.length}</p>
            <p className="text-[11px] font-medium text-slate-500">Từ duy nhất</p>
          </div>
          <div>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white">{totalReviewTurns}</p>
            <p className="text-[11px] font-medium text-slate-500">Lượt ôn</p>
          </div>
          <div>
            <p className="text-lg font-extrabold text-rose-600 dark:text-rose-400">{weakCount}</p>
            <p className="text-[11px] font-medium text-slate-500">Từ hay quên / yếu</p>
          </div>
        </div>
      </section>

      {/* AI Copy Studio */}
      <section className="rounded-2xl border border-[#0F4C81]/20 bg-white/95 p-4 shadow-xs backdrop-blur-xs sm:p-5 dark:border-sky-900/60 dark:bg-[#131C2E]/95">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Copy danh sách sang AI khác tạo bài tập
            </h2>
          </div>
          <span className="rounded-full bg-[#0F4C81]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#0F4C81] dark:bg-sky-500/15 dark:text-sky-300">
            {selectedIds.size > 0
              ? `Đang chọn ${activeTargetList.length} từ`
              : `Toàn bộ ${activeTargetList.length} từ đang lọc`}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {([
            { id: 'prompt-medical-roleplay', label: 'Hội thoại Y tế' },
            { id: 'prompt-part5', label: 'Prompt Part 5' },
            { id: 'prompt-passage', label: 'Prompt Đoạn văn' },
            { id: 'prompt-translate', label: 'Prompt Dịch câu' },
            { id: 'compact', label: 'Danh sách gọn' },
            { id: 'detailed', label: 'Chi tiết + Ví dụ' },
          ] as Array<{ id: CopyFormat; label: string }>).map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              onClick={() => setCopyFormat(fmt.id)}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                copyFormat === fmt.id
                  ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {fmt.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-copy-ai"
            disabled={activeTargetList.length === 0}
            onClick={() =>
              void copyTextSafely(
                generatedCopyText,
                `Đã sao chép ${activeTargetList.length} từ! Dán vào ChatGPT / Gemini / Claude để luyện bài tập.`
              )
            }
            className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0F4C81] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0c3f6b] disabled:opacity-45 sm:w-auto dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            {copiedBanner ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>Sao chép để dán vào AI</span>
          </button>

          <button
            type="button"
            disabled={activeTargetList.length === 0}
            onClick={() => setShowPreview((p) => !p)}
            className="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 sm:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {showPreview ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            Xem trước
          </button>

          <button
            type="button"
            disabled={activeTargetList.length === 0}
            onClick={handleDownloadTxt}
            className="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 sm:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Tải .txt
          </button>
        </div>

        {copiedBanner && (
          <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            {copiedBanner}
          </div>
        )}

        {showPreview && generatedCopyText && (
          <pre className="subtle-scroll mt-3 max-h-60 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            {generatedCopyText}
          </pre>
        )}
      </section>

      {/* Filters, Sort & Selection Controls */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-900"
              aria-label="Sắp xếp"
            >
              <option value="by-topic">Sắp xếp: Nhóm theo chủ đề cụ thể</option>
              <option value="recent">Sắp xếp: Gần nhất trước</option>
              <option value="weak-first">Sắp xếp: Ưu tiên từ hay quên</option>
              <option value="alpha">Sắp xếp: A → Z</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold outline-none dark:border-slate-700 dark:bg-slate-900"
              aria-label="Trạng thái"
            >
              <option value="all">Mọi trạng thái</option>
              <option value="weak">Hay quên / Cần ôn</option>
              <option value="mastered">Đã thuộc vững</option>
            </select>
          </div>

          {filteredEntries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (selectedIds.size > 0) setSelectedIds(new Set());
                else setSelectedIds(new Set(filteredEntries.map((e) => e.wordId)));
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#0F4C81] hover:bg-slate-100 dark:text-sky-300 dark:hover:bg-slate-800"
            >
              {selectedIds.size > 0 ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
              {selectedIds.size > 0 ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
            </button>
          )}
        </div>

        {/* Topic Pills */}
        <div className="subtle-scroll flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              setFilterTopic('ALL');
              setSelectedIds(new Set());
            }}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
              filterTopic === 'ALL'
                ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#131C2E] dark:text-slate-300'
            }`}
          >
            Tất cả chủ đề ({entries.length})
          </button>
          {healthcareCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilterTopic('HEALTHCARE');
                setSelectedIds(new Set());
              }}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                filterTopic === 'HEALTHCARE'
                  ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-500 dark:bg-teal-600'
                  : 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
              }`}
            >
              Bộ Nhân viên Y tế ({healthcareCount})
            </button>
          )}
          {orderedTopicIds.filter((t) => (topicCounts[t] || 0) > 0).map((t) => {
            const meta = resolveTopicDisplay(t, customMap);
            return (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setFilterTopic(t);
                  setSelectedIds(new Set());
                }}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  filterTopic === t
                    ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#131C2E] dark:text-slate-300'
                }`}
              >
                {meta.shortLabel} ({topicCounts[t]})
              </button>
            );
          })}
        </div>
      </div>

      {/* Entries List */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white/95 p-10 text-center backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
          <NotebookText className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-bold text-slate-700 dark:text-slate-200">
            Chưa có từ nào trong {periodRange.label.toLowerCase()}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Hãy học một vài thẻ Flashcard để hệ thống tự động ghi lại nhật ký ôn tập tại đây.
          </p>
        </div>
      ) : sortMode === 'by-topic' ? (
        <div className="space-y-4">
          {groupedByTopic.map(({ topic, items }) => {
            const meta = resolveTopicDisplay(topic, customMap);
            return (
              <section
                key={topic}
                className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${meta.accentBg} ${meta.accentText}`}>
                      {meta.shortLabel}
                    </span>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {!meta.isCustom ? `${meta.labelVi} · ` : ''}{items.length} từ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafely(
                        formatWordsForCopy(
                          items,
                          copyFormat,
                          false,
                          `${meta.labelVi} · ${periodRange.label}`,
                          orderedTopicIds,
                          customMap
                        ),
                        `Đã copy ${items.length} từ chủ đề ${meta.shortLabel}!`
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Copy className="h-3 w-3" />
                    Copy nhóm
                  </button>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {items.map((item) => {
                    const rb = RATING_LABEL[item.lastRating];
                    const checked = selectedIds.has(item.wordId);
                    const secondaryTags = item.topics.slice(1);
                    return (
                      <div
                        key={item.wordId}
                        className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <button
                          type="button"
                          onClick={() => toggleSelect(item.wordId)}
                          className="shrink-0 text-slate-400 hover:text-[#0F4C81]"
                          aria-label={`Chọn ${item.word}`}
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-[#0F4C81] dark:text-sky-400" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-900 dark:text-white">{item.word}</span>
                            {item.pos && <span className="font-mono text-[11px] text-slate-400">{item.pos}</span>}
                            {secondaryTags.slice(0, 2).map((secId) => {
                              const secMeta = resolveTopicDisplay(secId, customMap);
                              return (
                                <span
                                  key={secId}
                                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${secMeta.accentBg} ${secMeta.accentText}`}
                                >
                                  {secMeta.shortLabel}
                                </span>
                              );
                            })}
                            {secondaryTags.length > 2 && (
                              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                +{secondaryTags.length - 2}
                              </span>
                            )}
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${rb.cls}`}>
                              {rb.text}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {item.reviewCount} lượt · {formatViDateShort(item.lastDate)}
                            </span>
                          </div>
                          <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                            {item.viMeaning || '(chưa có nghĩa Việt)'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const card = wordById.get(item.wordId);
                            if (card) void playWordAudio(card, settings.accent, settings.speechRate);
                          }}
                          className="shrink-0 rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-[#0F4C81] dark:border-slate-700"
                          title="Nghe phát âm"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {filteredEntries.map((item) => {
              const meta = resolveTopicDisplay(item.topic, customMap);
              const rb = RATING_LABEL[item.lastRating];
              const checked = selectedIds.has(item.wordId);
              const secondaryTags = item.topics.slice(1);
              return (
                <div
                  key={item.wordId}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <button
                    type="button"
                    onClick={() => toggleSelect(item.wordId)}
                    className="shrink-0 text-slate-400 hover:text-[#0F4C81]"
                    aria-label={`Chọn ${item.word}`}
                  >
                    {checked ? (
                      <CheckSquare className="h-4 w-4 text-[#0F4C81] dark:text-sky-400" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{item.word}</span>
                      {item.pos && <span className="font-mono text-[11px] text-slate-400">{item.pos}</span>}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.accentBg} ${meta.accentText}`}>
                        {meta.shortLabel}
                      </span>
                      {secondaryTags.slice(0, 2).map((secId) => {
                        const secMeta = resolveTopicDisplay(secId, customMap);
                        return (
                          <span
                            key={secId}
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${secMeta.accentBg} ${secMeta.accentText}`}
                          >
                            {secMeta.shortLabel}
                          </span>
                        );
                      })}
                      {secondaryTags.length > 2 && (
                        <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          +{secondaryTags.length - 2}
                        </span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${rb.cls}`}>
                        {rb.text}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {item.reviewCount} lượt · {formatViDateShort(item.lastDate)}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                      {item.viMeaning || '(chưa có nghĩa Việt)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const card = wordById.get(item.wordId);
                      if (card) void playWordAudio(card, settings.accent, settings.speechRate);
                    }}
                    className="shrink-0 rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-[#0F4C81] dark:border-slate-700"
                    title="Nghe phát âm"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
