import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Flame,
  Gamepad2,
  HeartPulse,
  NotebookText,
  Sparkles,
} from 'lucide-react';
import { db } from '../db/database';
import {
  GENERAL_TOEIC_TOPICS,
  HEALTHCARE_TOPICS,
  TOEIC_TOPICS,
  TOPIC_META,
  type AppSettings,
  type StudyTopicFilter,
  type TopicTag,
  type VocabCard,
} from '../types/vocab';
import { TOPIC_ICON } from '../utils/topicIcons';
import { cardIsHealthcare, getCardTopics } from '../utils/topicTags';
import { calculateStreak, getTodayDateKey } from '../services/srsEngine';
import { getActiveAiLabel, hasActiveAiKey } from '../services/settingsStore';
import { BatchEnrichModal } from '../components/BatchEnrichModal';

interface DashboardPageProps {
  settings: AppSettings;
  onStartStudy: (topic: StudyTopicFilter) => void;
  onGoGames: () => void;
  onGoHealthcareGames: () => void;
  onGoTopics: () => void;
  onGoJournal: () => void;
  onGoSettings: () => void;
}

export function DashboardPage({
  settings,
  onStartStudy,
  onGoGames,
  onGoHealthcareGames,
  onGoTopics,
  onGoJournal,
  onGoSettings,
}: DashboardPageProps) {
  const [batchOpen, setBatchOpen] = useState(false);

  const allWords = useLiveQuery(() => db.words.toArray(), []);
  const allLogs = useLiveQuery(() => db.dailyLogs.toArray(), []);

  const stats = useMemo(() => {
    const words = allWords || [];
    const logs = allLogs || [];
    const now = Date.now();
    const todayKey = getTodayDateKey(new Date(now));
    const todayLog = logs.find((l) => l.date === todayKey);

    const todayNewStudied = todayLog?.newStudied || 0;
    const todayReviewed = todayLog?.reviewed || 0;
    const remainingNewQuota = Math.max(0, settings.dailyNewLimit - todayNewStudied);
    const remainingReviewQuota = Math.max(0, settings.dailyReviewLimit - todayReviewed);

    let mastered = 0;
    let learning = 0;
    let newTotal = 0;
    let dueNow = 0;
    let withMeaningTotal = 0;
    let withExampleTotal = 0;
    let healthcareTotal = 0;
    let healthcareMastered = 0;
    let healthcareDue = 0;

    const topicCounts = Object.fromEntries(
      TOEIC_TOPICS.map((t) => [t, { total: 0, mastered: 0, due: 0 }])
    ) as Record<TopicTag, { total: number; mastered: number; due: number }>;

    const dueList: VocabCard[] = [];
    const newList: VocabCard[] = [];

    for (const w of words) {
      if (w.viMeaning) withMeaningTotal += 1;
      if (w.isEnriched === 1 || (w.viMeaning && w.exampleEn)) withExampleTotal += 1;

      const tags = getCardTopics(w);
      const isMed = cardIsHealthcare(w);
      const isMastered = w.status === 'mastered';
      const isDue = w.status !== 'new' && w.nextReviewDate <= now;

      for (const tag of tags) {
        if (!topicCounts[tag]) {
          topicCounts[tag] = { total: 0, mastered: 0, due: 0 };
        }
        topicCounts[tag].total += 1;
        if (isMastered) topicCounts[tag].mastered += 1;
        if (isDue) topicCounts[tag].due += 1;
      }

      if (isMed) healthcareTotal += 1;

      if (isMastered) {
        mastered += 1;
        if (isMed) healthcareMastered += 1;
      } else if (w.status === 'new') {
        newTotal += 1;
        newList.push(w);
      } else {
        learning += 1;
      }

      if (isDue) {
        dueNow += 1;
        if (isMed) healthcareDue += 1;
        dueList.push(w);
      }
    }

    dueList.sort((a, b) => a.nextReviewDate - b.nextReviewDate);
    newList.sort((a, b) => a.rank - b.rank);

    const todayQueue = [
      ...dueList.slice(0, remainingReviewQuota),
      ...newList.slice(0, remainingNewQuota),
    ];
    const unenrichedToday = todayQueue.filter((c) => !c.viMeaning || !c.exampleEn);

    return {
      total: words.length,
      healthcareTotal,
      healthcareMastered,
      healthcareDue,
      mastered,
      learning,
      newTotal,
      dueNow,
      dueTodayCount: Math.min(dueNow, remainingReviewQuota),
      newTodayRemaining: Math.min(newTotal, remainingNewQuota),
      todayNewStudied,
      todayReviewed,
      withMeaningTotal,
      withExampleTotal,
      streak: calculateStreak(logs),
      topicCounts,
      todayQueue,
      unenrichedToday,
    };
  }, [allWords, allLogs, settings.dailyNewLimit, settings.dailyReviewLimit]);

  const totalPctBase = Math.max(1, stats.total);
  const masteredPct = (stats.mastered / totalPctBase) * 100;
  const learningPct = (stats.learning / totalPctBase) * 100;
  const hasAiKey = hasActiveAiKey(settings);

  return (
    <div className="space-y-6">
      {/* Greeting & Streak */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Sẵn sàng cho phiên học hôm nay
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-white">
              {stats.total.toLocaleString('vi-VN')} từ vựng
            </strong>{' '}
            ·{' '}
            <strong className="text-[#0F4C81] dark:text-sky-400">
              {stats.withMeaningTotal.toLocaleString('vi-VN')}
            </strong>{' '}
            có nghĩa Việt · {stats.withExampleTotal.toLocaleString('vi-VN')} có ví dụ
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/95 px-3.5 py-1.5 text-sm font-bold text-amber-700 backdrop-blur-xs dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300">
            <Flame className="h-4 w-4 text-amber-500" />
            <span>{stats.streak} ngày liên tiếp</span>
          </div>
          <button
            type="button"
            onClick={onGoSettings}
            className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold backdrop-blur-xs transition sm:inline-flex ${
              hasAiKey
                ? 'border-sky-200 bg-sky-50/95 text-[#0F4C81] hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/60 dark:text-sky-300'
                : 'border-slate-200 bg-white/95 text-slate-600 hover:bg-white dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-300'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {hasAiKey ? getActiveAiLabel(settings) : 'Chưa gắn AI Key'}
          </button>
        </div>
      </div>

      {/* Hero Study Session Card */}
      <section className="overflow-hidden rounded-3xl border border-[#0F4C81]/15 bg-[#0F4C81] p-6 text-white shadow-sm sm:p-7 dark:border-sky-900/50 dark:bg-gradient-to-br dark:from-[#0F3A60] dark:to-[#132642]">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white/95">
              <BookOpenCheck className="h-3.5 w-3.5" />
              Mục tiêu ngày: {settings.dailyNewLimit} từ mới · tối đa {settings.dailyReviewLimit} thẻ ôn
            </span>
            <h2 className="text-xl font-extrabold sm:text-2xl">
              {stats.todayQueue.length > 0 ? (
                <>
                  Hôm nay còn <span className="text-amber-300">{stats.dueTodayCount} từ ôn</span> và{' '}
                  <span className="text-sky-200">{stats.newTodayRemaining} từ mới</span>
                </>
              ) : (
                'Bạn đã hoàn thành mục tiêu hôm nay!'
              )}
            </h2>
            <p className="text-xs text-white/80 sm:text-sm">
              Đã học hôm nay: {stats.todayNewStudied} từ mới, {stats.todayReviewed} lượt ôn tập.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:shrink-0">
            <button
              type="button"
              id="btn-start-today"
              onClick={() => onStartStudy('ALL')}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-[#0F4C81] shadow-xs transition hover:bg-sky-50"
            >
              <span>Bắt đầu học hôm nay</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              id="btn-open-ai-batch"
              onClick={() => setBatchOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>Chuẩn bị bài hôm nay (AI Batch)</span>
              {stats.unenrichedToday.length > 0 && (
                <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-slate-900">
                  {stats.unenrichedToday.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* 4 Summary Stat Tiles */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Cần ôn hôm nay</p>
          <p className="mt-1.5 text-2xl font-extrabold text-rose-600 dark:text-rose-400">
            {stats.dueTodayCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Tổng chờ ôn: {stats.dueNow}</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Từ mới còn lại</p>
          <p className="mt-1.5 text-2xl font-extrabold text-[#0F4C81] dark:text-sky-400">
            {stats.newTodayRemaining}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Đã học: {stats.todayNewStudied}/{settings.dailyNewLimit}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Đã thuộc vững</p>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {stats.mastered}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats.total > 0 ? Math.round((stats.mastered / stats.total) * 100) : 0}% toàn bộ
          </p>
        </div>

        <button
          type="button"
          onClick={onGoJournal}
          className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 text-left shadow-xs backdrop-blur-xs transition hover:border-[#0F4C81]/40 dark:border-slate-800 dark:bg-[#131C2E]/95 dark:hover:border-sky-500/40"
        >
          <p className="flex items-center gap-1 text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
            <NotebookText className="h-3.5 w-3.5" />
            Nhật ký học
          </p>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white">
            {stats.mastered + stats.learning}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Copy từ → AI tạo bài tập →
          </p>
        </button>
      </section>

      {/* Quick Launch Mini Games */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xs backdrop-blur-xs sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-slate-800 dark:bg-[#131C2E]/95">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-[#0F4C81] dark:bg-sky-950/70 dark:text-sky-300">
            <Gamepad2 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Luyện tập qua Mini Game
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              RPG Đấu Quái Pixel · Bắn Thiên Thạch · Chạy Đua Pixel · Trắc nghiệm · Ghép cặp
            </p>
          </div>
        </div>
        <button
          type="button"
          id="btn-go-games"
          onClick={onGoGames}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0F4C81] px-4 text-xs font-bold text-white transition hover:bg-[#0c3f6b] sm:text-sm dark:bg-sky-600 dark:hover:bg-sky-500"
        >
          Chơi ngay
          <ArrowRight className="h-4 w-4" />
        </button>
      </section>

      {/* Segmented Mastery Bar */}
      <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-[#131C2E]/95">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Tiến độ {stats.total.toLocaleString('vi-VN')} từ vựng TOEIC
          </h2>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {stats.mastered + stats.learning} / {stats.total} đã bắt đầu
          </span>
        </div>
        <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${masteredPct}%` }}
            title={`Đã thuộc: ${stats.mastered}`}
          />
          <div
            className="h-full bg-[#0F4C81] transition-all duration-300 dark:bg-sky-500"
            style={{ width: `${learningPct}%` }}
            title={`Đang học: ${stats.learning}`}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Đã thuộc ({stats.mastered})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0F4C81] dark:bg-sky-500" />
            Đang học ({stats.learning})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
            Chưa học ({stats.newTotal})
          </span>
        </div>
      </section>

      {/* Dedicated Healthcare Staff Pack (3 roles) */}
      <section
        id="section-healthcare-pack"
        className="space-y-3 rounded-3xl border border-teal-200/80 bg-white/95 p-4 shadow-xs backdrop-blur-xs sm:p-5 dark:border-teal-900/60 dark:bg-[#131C2E]/95"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300">
              <HeartPulse className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Bộ chuyên ngành Nhân viên Y tế ({HEALTHCARE_TOPICS.length} vai trò)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {stats.healthcareTotal} từ & cụm từ có sẵn IPA, nghĩa, ví dụ lâm sàng — học offline ngay
                {stats.healthcareDue > 0 ? ` · ${stats.healthcareDue} thẻ đến hạn` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              id="btn-study-healthcare-all"
              onClick={() => onStartStudy('HEALTHCARE')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 text-xs font-bold text-white transition hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              Học cả 3 vai trò
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              id="btn-games-healthcare"
              onClick={onGoHealthcareGames}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Mini Game Y tế
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {HEALTHCARE_TOPICS.map((topic) => {
            const meta = TOPIC_META[topic];
            const Icon = TOPIC_ICON[topic];
            const c = stats.topicCounts[topic];
            const pct = c.total > 0 ? Math.round((c.mastered / c.total) * 100) : 0;
            const roleId =
              topic === 'Medical: Doctor'
                ? 'btn-study-medical-doctor'
                : topic === 'Medical: Lab Tech'
                  ? 'btn-study-medical-lab'
                  : 'btn-study-medical-reception';

            return (
              <button
                key={topic}
                id={roleId}
                type="button"
                onClick={() => onStartStudy(topic)}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 text-left transition hover:border-teal-400 hover:bg-white hover:shadow-xs dark:border-slate-700/80 dark:bg-slate-900/50 dark:hover:border-teal-500/60"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${meta.accentBg} ${meta.accentText}`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <div className="flex items-center gap-1.5">
                      {c.due > 0 && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                          {c.due} ôn
                        </span>
                      )}
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 shadow-xs dark:bg-slate-800 dark:text-slate-300">
                        {c.total} từ
                      </span>
                    </div>
                  </div>
                  <p className="mt-3 text-sm font-extrabold text-slate-900 group-hover:text-teal-700 dark:text-white dark:group-hover:text-teal-300">
                    {meta.labelVi}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {meta.description}
                  </p>
                </div>

                <div className="mt-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
                    <div className={`h-full rounded-full ${meta.barColor}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-slate-400">
                    <span>
                      {c.mastered}/{c.total} đã thuộc
                    </span>
                    <span>{pct}%</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Topics Quick Access (10 specific TOEIC topics) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Học theo chủ đề TOEIC ({GENERAL_TOEIC_TOPICS.length})
          </h2>
          <button
            type="button"
            onClick={onGoTopics}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C81] hover:underline dark:text-sky-400"
          >
            Xem tất cả & tra cứu
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {GENERAL_TOEIC_TOPICS.map((topic) => {
            const meta = TOPIC_META[topic];
            const Icon = TOPIC_ICON[topic];
            const c = stats.topicCounts[topic];
            const pct = c.total > 0 ? Math.round((c.mastered / c.total) * 100) : 0;

            return (
              <button
                key={topic}
                type="button"
                onClick={() => onStartStudy(topic)}
                className="group flex flex-col rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 text-left shadow-xs backdrop-blur-xs transition hover:border-[#0F4C81]/40 hover:shadow-sm dark:border-slate-800 dark:bg-[#131C2E]/95 dark:hover:border-sky-500/40"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-xl ${meta.accentBg} ${meta.accentText}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  {c.due > 0 && (
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                      {c.due} ôn
                    </span>
                  )}
                </div>
                <p className="mt-2.5 text-xs font-bold text-slate-900 group-hover:text-[#0F4C81] dark:text-white dark:group-hover:text-sky-300">
                  {topic}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{meta.labelVi}</p>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className={`h-full rounded-full ${meta.barColor}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] font-medium text-slate-400">
                  <span>
                    {c.mastered}/{c.total} từ
                  </span>
                  <span>{pct}%</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <BatchEnrichModal
        open={batchOpen}
        cards={stats.todayQueue}
        settings={settings}
        onClose={() => setBatchOpen(false)}
        onOpenSettings={onGoSettings}
      />
    </div>
  );
}
