import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  Footprints,
  Gamepad2,
  Headphones,
  LayoutGrid,
  Play,
  Rocket,
  RotateCcw,
  Sparkles,
  SpellCheck,
  Swords,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { db } from '../db/database';
import {
  GENERAL_TOEIC_TOPICS,
  HEALTHCARE_TOPICS,
  TOEIC_TOPICS,
  TOPIC_META,
  type AppSettings,
  type GameConfig,
  type GamePoolMode,
  type GameResultSummary,
  type GameStatsStore,
  type GameType,
  type QuizDirection,
  type TopicTag,
  type VocabCard,
} from '../types/vocab';
import { cardIsHealthcare, getCardTopics } from '../utils/topicTags';
import {
  buildGameDeck,
  formatDuration,
  GAME_STATS_CHANGED_EVENT,
  isScrambleEligible,
  loadGameStats,
  markMistakesForReview,
  saveGameResult,
} from '../services/gameEngine';
import { playWordAudio } from '../services/audioService';
import { PixelRpgGame } from '../components/games/PixelRpgGame';
import { PixelShooterGame } from '../components/games/PixelShooterGame';
import { PixelRunnerGame } from '../components/games/PixelRunnerGame';
import { SpeedQuizGame } from '../components/games/SpeedQuizGame';
import { WordMatchGame } from '../components/games/WordMatchGame';
import { ListeningGame } from '../components/games/ListeningGame';
import { WordScrambleGame } from '../components/games/WordScrambleGame';

interface GamesPageProps {
  settings: AppSettings;
  initialPoolMode?: GamePoolMode | null;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onPlayingChange: (playing: boolean) => void;
  onGoStudy: () => void;
}

const DEFAULT_CONFIG: GameConfig = {
  poolMode: 'studied',
  topic: 'Office',
  questionCount: 10,
  quizDirection: 'en-to-vi',
  timedQuiz: false,
  autoAudio: true,
};

const GAME_META: Record<
  GameType,
  {
    title: string;
    subtitle: string;
    badge: string;
    icon: typeof Zap;
    accentBg: string;
    accentText: string;
    btnClass: string;
  }
> = {
  'pixel-rpg': {
    title: 'RPG Đấu Quái Pixel',
    subtitle: 'Chọn đúng nghĩa tung chưởng diệt quái & Boss rồng! Có nhân vật Bác sĩ áo blouse khi học bộ Y tế.',
    badge: 'PIXEL RPG',
    icon: Swords,
    accentBg: 'bg-teal-50 dark:bg-teal-950/70',
    accentText: 'text-teal-700 dark:text-teal-300',
    btnClass: 'bg-teal-600 hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500',
  },
  'pixel-shooter': {
    title: 'Bắn Thiên Thạch Pixel',
    subtitle: 'Phi thuyền bắn tia laser phá hủy thiên thạch mang đúng từ tiếng Anh trước khi chạm khiên!',
    badge: 'ARCADE SHOOTER',
    icon: Rocket,
    accentBg: 'bg-sky-50 dark:bg-sky-950/70',
    accentText: 'text-[#0F4C81] dark:text-sky-300',
    btnClass: 'bg-[#0F4C81] hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500',
  },
  'pixel-runner': {
    title: 'Chạy Đua Từ Vựng Pixel',
    subtitle: 'Chuyển làn Trên / Dưới tránh bẫy, gom sao vàng theo đúng nghĩa tiếng Việt với nút Tăng tốc.',
    badge: 'PIXEL RUNNER',
    icon: Footprints,
    accentBg: 'bg-amber-50 dark:bg-amber-950/70',
    accentText: 'text-amber-700 dark:text-amber-300',
    btnClass: 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500',
  },
  'speed-quiz': {
    title: 'Trắc nghiệm Tốc độ',
    subtitle: 'Phản xạ nhanh 4 lựa chọn Anh ↔ Việt, nhân điểm combo và tùy chọn đếm ngược 12 giây.',
    badge: 'Phản xạ',
    icon: Zap,
    accentBg: 'bg-sky-50 dark:bg-sky-950/60',
    accentText: 'text-[#0F4C81] dark:text-sky-300',
    btnClass: 'bg-[#0F4C81] hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500',
  },
  'word-match': {
    title: 'Ghép cặp Siêu tốc',
    subtitle: 'Chạm nối từ tiếng Anh với nghĩa Việt theo từng bảng 5 cặp — mượt trên màn hình Android.',
    badge: 'Chạm nhanh',
    icon: LayoutGrid,
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/60',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    btnClass: 'bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500',
  },
  listening: {
    title: 'Nghe & Đoán từ',
    subtitle: 'Luyện tai TOEIC Listening: nghe phát âm US/UK (0.75x / 1x) và chọn đúng từ tiếng Anh.',
    badge: 'Nghe TOEIC',
    icon: Headphones,
    accentBg: 'bg-cyan-50 dark:bg-cyan-950/60',
    accentText: 'text-cyan-700 dark:text-cyan-300',
    btnClass: 'bg-cyan-700 hover:bg-cyan-800 dark:bg-cyan-600 dark:hover:bg-cyan-500',
  },
  scramble: {
    title: 'Xếp chữ & Chính tả',
    subtitle: 'Ghép chữ cái xáo trộn thành từ hoàn chỉnh bằng chạm màn hình hoặc gõ bàn phím A–Z.',
    badge: 'Chính tả',
    icon: SpellCheck,
    accentBg: 'bg-amber-50 dark:bg-amber-950/60',
    accentText: 'text-amber-700 dark:text-amber-300',
    btnClass: 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500',
  },
};

const ARCADE_ORDER: GameType[] = ['pixel-rpg', 'pixel-shooter', 'pixel-runner'];
const CLASSIC_ORDER: GameType[] = ['speed-quiz', 'word-match', 'listening', 'scramble'];

export function GamesPage({
  settings,
  initialPoolMode,
  onUpdateSettings,
  onPlayingChange,
  onGoStudy,
}: GamesPageProps) {
  const allWords = useLiveQuery(() => db.words.toArray(), []);
  const customTopics = useLiveQuery(() => db.customTopics.orderBy('createdAt').toArray(), []) || [];

  const [view, setView] = useState<'hub' | 'playing' | 'summary'>('hub');
  const [selectedGame, setSelectedGame] = useState<GameType>('speed-quiz');
  const [config, setConfig] = useState<GameConfig>(() => ({
    ...DEFAULT_CONFIG,
    poolMode: initialPoolMode || DEFAULT_CONFIG.poolMode,
  }));
  const [gameStats, setGameStats] = useState<GameStatsStore>(() => loadGameStats());

  const [activeDeck, setActiveDeck] = useState<VocabCard[]>([]);
  const [distractorPool, setDistractorPool] = useState<VocabCard[]>([]);
  const [poolNote, setPoolNote] = useState<string | undefined>(undefined);
  const [launchError, setLaunchError] = useState('');

  const [lastResult, setLastResult] = useState<GameResultSummary | null>(null);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [srsSaving, setSrsSaving] = useState(false);
  const [srsSavedCount, setSrsSavedCount] = useState<number | null>(null);

  useEffect(() => {
    if (initialPoolMode) {
      setConfig((prev) => ({ ...prev, poolMode: initialPoolMode }));
    }
  }, [initialPoolMode]);

  useEffect(() => {
    onPlayingChange(view === 'playing');
  }, [onPlayingChange, view]);

  useEffect(() => {
    return () => onPlayingChange(false);
  }, [onPlayingChange]);

  useEffect(() => {
    const onStatsChanged = (e: Event) => {
      const detail = (e as CustomEvent<GameStatsStore>).detail;
      setGameStats(detail || loadGameStats());
    };
    window.addEventListener(GAME_STATS_CHANGED_EVENT, onStatsChanged);
    return () => window.removeEventListener(GAME_STATS_CHANGED_EVENT, onStatsChanged);
  }, []);

  const poolStats = useMemo(() => {
    const words = allWords || [];
    const valid = words.filter((w) => Boolean(w.viMeaning?.trim()));
    const studied = valid.filter((w) => w.status !== 'new');
    const healthcare = valid.filter((w) => cardIsHealthcare(w));
    const scrambleEligible = valid.filter(isScrambleEligible);
    const byTopic = Object.fromEntries(
      TOEIC_TOPICS.map((t) => [t, 0])
    ) as Record<TopicTag, number>;
    for (const w of valid) {
      for (const tag of getCardTopics(w)) {
        byTopic[tag] = (byTopic[tag] || 0) + 1;
      }
    }
    return {
      totalValid: valid.length,
      studiedCount: studied.length,
      healthcareCount: healthcare.length,
      scrambleCount: scrambleEligible.length,
      byTopic,
    };
  }, [allWords]);

  const overallAccuracy =
    gameStats.totalAttempted > 0
      ? Math.round((gameStats.totalCorrect / gameStats.totalAttempted) * 100)
      : 0;

  const startGame = (gameType: GameType) => {
    setLaunchError('');
    const words = allWords || [];
    if (words.length === 0) {
      setLaunchError('Dữ liệu từ vựng đang được nạp, vui lòng thử lại sau giây lát.');
      return;
    }
    const built = buildGameDeck(words, config, gameType);
    if (built.deck.length === 0) {
      setLaunchError('Không đủ từ hợp lệ để bắt đầu trò chơi này.');
      return;
    }
    setSelectedGame(gameType);
    setActiveDeck(built.deck);
    setDistractorPool(built.distractorPool);
    setPoolNote(built.note);
    setLastResult(null);
    setIsNewRecord(false);
    setSrsSavedCount(null);
    setView('playing');
  };

  const handleComplete = (summary: GameResultSummary) => {
    const saved = saveGameResult(summary);
    setGameStats(saved.stats);
    setIsNewRecord(saved.isNewRecord);
    setLastResult(summary);
    setSrsSavedCount(null);
    setView('summary');
  };

  const handleSendMistakesToSrs = async () => {
    if (!lastResult || lastResult.mistakes.length === 0 || srsSaving || srsSavedCount !== null) {
      return;
    }
    setSrsSaving(true);
    try {
      const count = await markMistakesForReview(lastResult.mistakes);
      setSrsSavedCount(count);
    } finally {
      setSrsSaving(false);
    }
  };

  if (view === 'playing') {
    const exitToHub = () => setView('hub');
    if (selectedGame === 'pixel-rpg') {
      return (
        <PixelRpgGame
          deck={activeDeck}
          distractorPool={distractorPool}
          config={config}
          settings={settings}
          poolNote={poolNote}
          onComplete={handleComplete}
          onExit={exitToHub}
        />
      );
    }
    if (selectedGame === 'pixel-shooter') {
      return (
        <PixelShooterGame
          deck={activeDeck}
          distractorPool={distractorPool}
          config={config}
          settings={settings}
          poolNote={poolNote}
          onComplete={handleComplete}
          onExit={exitToHub}
        />
      );
    }
    if (selectedGame === 'pixel-runner') {
      return (
        <PixelRunnerGame
          deck={activeDeck}
          distractorPool={distractorPool}
          config={config}
          settings={settings}
          poolNote={poolNote}
          onComplete={handleComplete}
          onExit={exitToHub}
        />
      );
    }
    if (selectedGame === 'speed-quiz') {
      return (
        <SpeedQuizGame
          deck={activeDeck}
          distractorPool={distractorPool}
          config={config}
          settings={settings}
          poolNote={poolNote}
          onComplete={handleComplete}
          onExit={exitToHub}
        />
      );
    }
    if (selectedGame === 'word-match') {
      return (
        <WordMatchGame
          deck={activeDeck}
          config={config}
          settings={settings}
          poolNote={poolNote}
          onComplete={handleComplete}
          onExit={exitToHub}
        />
      );
    }
    if (selectedGame === 'listening') {
      return (
        <ListeningGame
          deck={activeDeck}
          distractorPool={distractorPool}
          config={config}
          settings={settings}
          poolNote={poolNote}
          onUpdateSettings={onUpdateSettings}
          onComplete={handleComplete}
          onExit={exitToHub}
        />
      );
    }
    return (
      <WordScrambleGame
        deck={activeDeck}
        config={config}
        settings={settings}
        poolNote={poolNote}
        onComplete={handleComplete}
        onExit={exitToHub}
      />
    );
  }

  if (view === 'summary' && lastResult) {
    const meta = GAME_META[lastResult.gameType];
    const accuracy =
      lastResult.totalCount > 0
        ? Math.round((lastResult.correctCount / lastResult.totalCount) * 100)
        : 0;
    const modeBest = gameStats.modes[lastResult.gameType];

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="rounded-3xl border border-slate-200/90 bg-white/95 p-6 text-center shadow-sm backdrop-blur-xs sm:p-8 dark:border-slate-800 dark:bg-[#131C2E]/95">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0F4C81]/10 text-[#0F4C81] dark:bg-sky-500/20 dark:text-sky-300">
            <Trophy className="h-7 w-7" />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {meta.title}
            </span>
            {isNewRecord && (
              <span className="animate-pop-in inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Kỷ lục mới!
              </span>
            )}
          </div>

          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {lastResult.score.toLocaleString('vi-VN')} điểm
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Kỷ lục cao nhất: {modeBest.bestScore.toLocaleString('vi-VN')} điểm · Đã chơi {modeBest.playsCount} ván
          </p>

          <div className="mt-5 grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Độ chính xác</p>
              <p className="mt-1 text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {accuracy}%
              </p>
              <p className="text-[11px] text-slate-400">
                {lastResult.correctCount}/{lastResult.totalCount}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Combo tối đa</p>
              <p className="mt-1 inline-flex items-center gap-1 text-xl font-extrabold text-amber-600 dark:text-amber-400">
                <Flame className="h-4 w-4" />
                {lastResult.bestCombo}
              </p>
              <p className="text-[11px] text-slate-400">liên tiếp</p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Thời gian</p>
              <p className="mt-1 inline-flex items-center gap-1 text-xl font-extrabold text-slate-800 dark:text-white">
                <Clock className="h-4 w-4 text-slate-400" />
                {formatDuration(lastResult.durationSec)}
              </p>
              <p className="text-[11px] text-slate-400">hoàn thành</p>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              id="btn-game-replay"
              onClick={() => startGame(lastResult.gameType)}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#0F4C81] px-5 text-sm font-bold text-white transition hover:bg-[#0c3f6b] dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <RotateCcw className="h-4 w-4" />
              Chơi lại
            </button>
            <button
              type="button"
              id="btn-game-back-hub"
              onClick={() => setView('hub')}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Gamepad2 className="h-4 w-4" />
              Về sảnh Mini Game
            </button>
          </div>
        </section>

        {/* Mistakes Review & Safe SRS Queueing */}
        {lastResult.mistakes.length > 0 ? (
          <section className="space-y-4 rounded-3xl border border-slate-200/90 bg-white/95 p-5 shadow-sm backdrop-blur-xs sm:p-6 dark:border-slate-800 dark:bg-[#131C2E]/95">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Từ cần lưu ý ({lastResult.mistakes.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nghe lại hoặc đưa các từ sai vào hàng đợi ôn tập SRS ngay hôm nay.
                </p>
              </div>
              {srsSavedCount === null ? (
                <button
                  type="button"
                  id="btn-send-mistakes-srs"
                  disabled={srsSaving}
                  onClick={() => void handleSendMistakesToSrs()}
                  className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
                >
                  {srsSaving
                    ? 'Đang cập nhật SRS...'
                    : `Đưa ${lastResult.mistakes.length} từ sai vào ôn SRS ngay (Again)`}
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Đã thêm {srsSavedCount} từ vào SRS
                  </span>
                  <button
                    type="button"
                    onClick={onGoStudy}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#0F4C81] px-3 py-1.5 text-xs font-bold text-white dark:bg-sky-600"
                  >
                    Ôn ngay
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lastResult.mistakes.map((card) => (
                <div key={card.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {card.word}
                      </span>
                      {card.pos && (
                        <span className="text-[11px] font-semibold text-slate-400">{card.pos}</span>
                      )}
                      {card.ipa && (
                        <span className="font-mono text-[11px] text-slate-400">{card.ipa}</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {card.viMeaning}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void playWordAudio(card, settings.accent, settings.speechRate)}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#0F4C81] transition hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
                    aria-label={`Nghe phát âm ${card.word}`}
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/95 p-4 text-emerald-800 backdrop-blur-xs dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <p className="text-sm font-bold">Xuất sắc! Không sai từ nào trong phiên này.</p>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            <Gamepad2 className="h-7 w-7 text-[#0F4C81] dark:text-sky-400" />
            Mini Game luyện từ TOEIC
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            7 trò chơi (3 game điện tử Pixel + 4 chế độ luyện nhanh) — chạy 100% offline.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-xs backdrop-blur-xs dark:border-slate-700 dark:bg-[#131C2E]/95 dark:text-slate-200">
          <Trophy className="h-4 w-4 text-amber-500" />
          <span>{gameStats.totalGamesPlayed} ván</span>
          <span className="text-slate-300 dark:text-slate-600">•</span>
          <span className="text-emerald-600 dark:text-emerald-400">{overallAccuracy}% chính xác</span>
        </div>
      </div>

      {/* Shared Pool Configuration */}
      <section className="space-y-4 rounded-3xl border border-slate-200/90 bg-white/95 p-4 shadow-xs backdrop-blur-xs sm:p-5 dark:border-slate-800 dark:bg-[#131C2E]/95">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Pool Mode */}
          <div className="space-y-1.5">
            <p className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Nguồn từ luyện tập
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'studied', label: `Từ đang học & hay quên (${poolStats.studiedCount})` },
                  { id: 'healthcare', label: `Bộ Y tế (${poolStats.healthcareCount} từ)` },
                  { id: 'topic', label: 'Theo chủ đề' },
                  { id: 'all', label: `Ngẫu nhiên (${poolStats.totalValid.toLocaleString('vi-VN')} từ)` },
                ] as Array<{ id: GamePoolMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  id={`pool-mode-${opt.id}`}
                  onClick={() => setConfig((prev) => ({ ...prev, poolMode: opt.id }))}
                  className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    config.poolMode === opt.id
                      ? opt.id === 'healthcare'
                        ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-500 dark:bg-teal-600'
                        : 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Round Size + Auto Audio */}
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Số câu / cặp
              </p>
              <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800/80">
                {([10, 15, 20] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    id={`round-count-${cnt}`}
                    onClick={() => setConfig((prev) => ({ ...prev, questionCount: cnt }))}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-bold transition ${
                      config.questionCount === cnt
                        ? 'bg-white text-[#0F4C81] shadow-xs dark:bg-[#131C2E] dark:text-sky-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              id="btn-toggle-game-audio"
              onClick={() => setConfig((prev) => ({ ...prev, autoAudio: !prev.autoAudio }))}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                config.autoAudio
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400'
              }`}
            >
              {config.autoAudio ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {config.autoAudio ? 'Tự đọc từ: Bật' : 'Tự đọc từ: Tắt'}
            </button>
          </div>
        </div>

        {/* Topic Selector */}
        {config.poolMode === 'topic' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <label htmlFor="game-topic-select" className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Chọn chủ đề / vai trò:
            </label>
            <select
              id="game-topic-select"
              value={config.topic}
              onChange={(e) => setConfig((prev) => ({ ...prev, topic: e.target.value as TopicTag }))}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F4C81] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <optgroup label="Bộ Nhân viên Y tế (3 vai trò)">
                {HEALTHCARE_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {TOPIC_META[t].labelVi} ({poolStats.byTopic[t] || 0} từ)
                  </option>
                ))}
              </optgroup>
              {customTopics.length > 0 && (
                <optgroup label="Tag chủ đề tự tạo">
                  {customTopics.map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.name} ({poolStats.byTopic[ct.id] || 0} từ)
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Bộ TOEIC 3000 (10 chủ đề)">
                {GENERAL_TOEIC_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t} — {TOPIC_META[t].labelVi} ({poolStats.byTopic[t] || 0} từ)
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        )}

        {/* Helpful Studied Fallback Note */}
        {config.poolMode === 'studied' && poolStats.studiedCount < config.questionCount && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            Bạn hiện có <strong>{poolStats.studiedCount}</strong> từ đã học trong SRS. Khi bắt đầu chơi, hệ thống sẽ ưu tiên hết từ đã học rồi tự động bổ sung từ bộ {poolStats.totalValid.toLocaleString('vi-VN')} từ để đủ {config.questionCount} lượt chơi.
          </p>
        )}

        {launchError && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
            {launchError}
          </p>
        )}
      </section>

      {/* Retro Pixel-Art Arcade Section (3 games) */}
      <section id="section-pixel-arcade" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 font-mono text-xs text-amber-300 dark:bg-sky-500/20">
                8B
              </span>
              Trò chơi điện tử Pixel (Arcade · 3 game)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Đồ họa pixel cổ điển + hiệu ứng âm thanh 8-bit · tự đổi nhân vật Bác sĩ khi chơi Bộ Y tế.
            </p>
          </div>
          <span className="rounded-full bg-slate-900 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300 dark:bg-slate-800">
            60 FPS · OFFLINE
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {ARCADE_ORDER.map((gt) => {
            const meta = GAME_META[gt];
            const Icon = meta.icon;
            const mStats = gameStats.modes[gt];

            return (
              <article
                key={gt}
                id={`game-card-${gt}`}
                className="flex flex-col justify-between gap-4 rounded-3xl border-2 border-slate-800/15 bg-white/95 p-5 shadow-xs backdrop-blur-xs transition hover:border-slate-800/40 hover:shadow-sm dark:border-slate-700 dark:bg-[#131C2E]/95 dark:hover:border-sky-500/50"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-current/20 ${meta.accentBg} ${meta.accentText}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>

                    {mStats.playsCount > 0 ? (
                      <div className="text-right">
                        <p className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
                          {mStats.bestScore.toLocaleString('vi-VN')} đ
                        </p>
                        <p className="text-[11px] font-medium text-slate-400">
                          Combo: x{mStats.bestCombo}
                        </p>
                      </div>
                    ) : (
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-amber-300 dark:bg-slate-800">
                        {meta.badge}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {meta.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {meta.subtitle}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id={`btn-play-${gt}`}
                  onClick={() => startGame(gt)}
                  className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-white shadow-xs transition active:scale-[0.98] ${meta.btnClass}`}
                >
                  <Play className="h-4 w-4 fill-current" />
                  Vào chơi
                </button>
              </article>
            );
          })}
        </div>
      </section>

      {/* Classic Practice Drills Grid (4 modes) */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Luyện tập nhanh (4 chế độ)
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {CLASSIC_ORDER.map((gt) => {
          const meta = GAME_META[gt];
          const Icon = meta.icon;
          const mStats = gameStats.modes[gt];

          return (
            <article
              key={gt}
              id={`game-card-${gt}`}
              className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white/95 p-5 shadow-xs backdrop-blur-xs transition hover:border-[#0F4C81]/35 hover:shadow-sm dark:border-slate-800 dark:bg-[#131C2E]/95 dark:hover:border-sky-500/40"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${meta.accentBg} ${meta.accentText}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {meta.badge}
                      </span>
                      <h2 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white">
                        {meta.title}
                      </h2>
                    </div>
                  </div>

                  {mStats.playsCount > 0 ? (
                    <div className="text-right">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {mStats.bestScore.toLocaleString('vi-VN')} đ
                      </p>
                      <p className="text-[11px] font-medium text-slate-400">
                        {gt === 'word-match' && mStats.bestTimeSec
                          ? `Nhanh nhất: ${formatDuration(mStats.bestTimeSec)}`
                          : `Cao nhất: ${mStats.bestAccuracy}%`}
                      </p>
                    </div>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-400 dark:bg-slate-800">
                      Chưa chơi
                    </span>
                  )}
                </div>

                <p className="text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                  {meta.subtitle}
                </p>

                {/* Inline Speed Quiz options */}
                {gt === 'speed-quiz' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800/80">
                      {(
                        [
                          { id: 'en-to-vi', label: 'A→V' },
                          { id: 'vi-to-en', label: 'V→A' },
                          { id: 'mixed', label: 'Trộn' },
                        ] as Array<{ id: QuizDirection; label: string }>
                      ).map((dir) => (
                        <button
                          key={dir.id}
                          type="button"
                          onClick={() => setConfig((prev) => ({ ...prev, quizDirection: dir.id }))}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            config.quizDirection === dir.id
                              ? 'bg-white text-[#0F4C81] shadow-xs dark:bg-[#131C2E] dark:text-sky-300'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {dir.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, timedQuiz: !prev.timedQuiz }))}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                        config.timedQuiz
                          ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400'
                      }`}
                    >
                      <Timer className="h-3 w-3" />
                      {config.timedQuiz ? '12s / câu: Bật' : 'Đếm giờ: Tắt'}
                    </button>
                  </div>
                )}

                {gt === 'scramble' && (
                  <p className="text-[11px] font-medium text-slate-400">
                    Sẵn sàng: {poolStats.scrambleCount.toLocaleString('vi-VN')} từ đơn (3–14 chữ cái)
                  </p>
                )}
              </div>

              <button
                type="button"
                id={`btn-play-${gt}`}
                onClick={() => startGame(gt)}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold text-white shadow-xs transition ${meta.btnClass}`}
              >
                <Play className="h-4 w-4 fill-current" />
                Bắt đầu chơi
              </button>
            </article>
          );
        })}
        </div>
      </section>
    </div>
  );
}
