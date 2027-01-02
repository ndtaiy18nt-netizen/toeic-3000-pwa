import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ImageOff,
  Lightbulb,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { db } from '../db/database';
import { type AppSettings, type CustomTopicTag, type ImageSource, type VocabCard } from '../types/vocab';
import { getTopicIcon } from '../utils/topicIcons';
import { getCardTopics, resolveTopicDisplay } from '../utils/topicTags';
import { getFallbackIllustration, resolveCardImage } from '../services/imageService';
import { playWordAudio, speakText } from '../services/audioService';

interface FlashcardViewProps {
  card: VocabCard;
  isFlipped: boolean;
  onFlip: () => void;
  onSwipeRate?: (rating: 'again' | 'good') => void;
  settings: AppSettings;
  isEnriching: boolean;
  enrichError?: string;
  hasAiKey: boolean;
  onRequestAiEnrich: () => void;
  onOpenSettings: () => void;
  onCardUpdated: (updated: VocabCard) => void;
  audioTriggerKey?: number;
}

const SOURCE_LABEL: Record<ImageSource, string> = {
  pexels: 'Pexels',
  unsplash: 'Unsplash',
  wikipedia: 'Wikipedia',
  wikimedia: 'Wikimedia',
  openverse: 'Openverse',
  illustration: 'Minh họa',
  none: 'Offline',
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedSentence(sentence: string, word: string) {
  if (!sentence || !word) return sentence;
  const stem = word.length > 5 && word.endsWith('e') ? word.slice(0, -1) : word;
  const pattern = new RegExp(`(\\b${escapeRegex(word)}[a-z]*|\\b${escapeRegex(stem)}(?:s|es|ed|ing|er|ers|d)?)`, 'gi');
  const parts = sentence.split(pattern);
  return parts.map((part, idx) => {
    if (pattern.test(part)) {
      return (
        <mark
          key={idx}
          className="rounded bg-[#0F4C81]/12 px-1 py-0.5 font-bold text-[#0F4C81] dark:bg-sky-500/20 dark:text-sky-300"
        >
          {part}
        </mark>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function FlashcardView({
  card,
  isFlipped,
  onFlip,
  onSwipeRate,
  settings,
  isEnriching,
  enrichError,
  hasAiKey,
  onRequestAiEnrich,
  onOpenSettings,
  onCardUpdated,
  audioTriggerKey = 0,
}: FlashcardViewProps) {
  const [imgUrl, setImgUrl] = useState<string>('');
  const [imgSource, setImgSource] = useState<ImageSource>('none');
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [isPlayingWord, setIsPlayingWord] = useState(false);
  const [isPlayingSentence, setIsPlayingSentence] = useState(false);
  const [swipeX, setSwipeX] = useState(0);

  const objectUrlRef = useRef<string | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);

  const customTopics = useLiveQuery(() => db.customTopics.toArray(), []) || [];
  const customMap = useMemo(
    () => new Map<string, CustomTopicTag>(customTopics.map((c) => [c.id, c])),
    [customTopics]
  );
  const cardTopics = useMemo(() => getCardTopics(card), [card.topic, card.topics]);
  const primaryTopicId = cardTopics[0];
  const topicMeta = resolveTopicDisplay(primaryTopicId, customMap);
  const TopicIcon = getTopicIcon(primaryTopicId);

  const revokeObjUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  // Load illustration smoothly when card is flipped (or changes)
  useEffect(() => {
    let active = true;
    revokeObjUrl();
    setImgError(false);

    if (!isFlipped) {
      return;
    }

    const loadImg = async () => {
      setImgLoading(true);
      try {
        const res = await resolveCardImage(card, settings, { forceNext: false });
        if (!active) {
          if (res.isObjectUrl) URL.revokeObjectURL(res.url);
          return;
        }
        if (res.isObjectUrl) {
          objectUrlRef.current = res.url;
        }
        setImgUrl(res.url);
        setImgSource(res.source);
        if (!res.url) {
          setImgError(true);
        }
      } catch {
        if (active) {
          setImgUrl('');
          setImgError(true);
        }
      } finally {
        if (active) setImgLoading(false);
      }
    };

    void loadImg();
    return () => {
      active = false;
      revokeObjUrl();
    };
  }, [card.id, card.imageQuery, isFlipped, settings.pexelsApiKey, settings.unsplashAccessKey]);

  // Keyboard shortcut 'R' triggers word audio from StudyPage
  useEffect(() => {
    if (audioTriggerKey > 0) {
      void handlePlayWord();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioTriggerKey]);

  // Reset swipe offset when card changes
  useEffect(() => {
    setSwipeX(0);
    swipedRef.current = false;
  }, [card.id, isFlipped]);

  const handlePlayWord = async () => {
    setIsPlayingWord(true);
    try {
      await playWordAudio(card, settings.accent, settings.speechRate);
    } finally {
      setIsPlayingWord(false);
    }
  };

  const handlePlaySentence = async () => {
    if (!card.exampleEn) return;
    setIsPlayingSentence(true);
    try {
      await speakText(card.exampleEn, settings.accent, settings.speechRate);
    } finally {
      setIsPlayingSentence(false);
    }
  };

  const handleChangeImage = async () => {
    setImgLoading(true);
    setImgError(false);
    revokeObjUrl();
    try {
      const res = await resolveCardImage(card, settings, {
        forceNext: true,
        variantIndex: card.imageVariantIndex || 0,
      });
      if (res.isObjectUrl) objectUrlRef.current = res.url;
      setImgUrl(res.url);
      setImgSource(res.source);
      onCardUpdated({
        ...card,
        imageUrl: res.isObjectUrl ? card.imageUrl : res.url,
        imageSource: res.source,
        imageVariantIndex: res.variantIndex,
      });
      if (!res.url) setImgError(true);
    } catch {
      setImgError(true);
    } finally {
      setImgLoading(false);
    }
  };

  // Horizontal touch swipe gestures on flipped cards (Android thumb UX)
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    swipedRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || !isFlipped || !onSwipeRate) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    if (Math.abs(dx) > Math.abs(dy) * 1.4 && Math.abs(dx) > 12) {
      swipedRef.current = true;
      setSwipeX(Math.max(-140, Math.min(140, dx)));
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current) return;
    const finalX = swipeX;
    touchStartRef.current = null;
    setSwipeX(0);

    if (isFlipped && onSwipeRate && Math.abs(finalX) > 85) {
      if (finalX < 0) onSwipeRate('again');
      else onSwipeRate('good');
    }
  };

  const displayIpa = settings.accent === 'UK' ? card.ipaUk || card.ipa : card.ipa || card.ipaUk;
  const isUnenriched = !card.viMeaning || !card.exampleEn;

  const swipeRotate = swipeX * 0.04;
  const swipeHintAgain = swipeX < -35;
  const swipeHintGood = swipeX > 35;

  return (
    <div
      className="relative mx-auto h-full w-full max-w-xl select-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform: swipeX !== 0 ? `translateX(${swipeX}px) rotate(${swipeRotate}deg)` : undefined,
        transition: swipeX === 0 ? 'transform 0.2s ease-out' : 'none',
      }}
    >
      {/* Directional Swipe Indicators */}
      {swipeHintAgain && (
        <div className="pointer-events-none absolute top-4 left-4 z-20 rounded-xl border-2 border-rose-500 bg-rose-50/95 px-3 py-1.5 text-sm font-bold text-rose-600 shadow-sm dark:bg-rose-950/90 dark:text-rose-300">
          ← Quên (Học lại)
        </div>
      )}
      {swipeHintGood && (
        <div className="pointer-events-none absolute top-4 right-4 z-20 rounded-xl border-2 border-emerald-500 bg-emerald-50/95 px-3 py-1.5 text-sm font-bold text-emerald-700 shadow-sm dark:bg-emerald-950/90 dark:text-emerald-300">
          Nhớ (Tốt) →
        </div>
      )}

      <div className="flashcard-perspective h-full w-full">
        <div className={`flashcard-inner ${isFlipped ? 'is-flipped' : ''}`}>
          {/* FRONT FACE */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Chạm để lật thẻ xem đáp án"
            onClick={() => {
              if (!swipedRef.current) onFlip();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onFlip();
            }}
            className="flashcard-face flex cursor-pointer flex-col rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm transition hover:border-slate-300 sm:p-8 dark:border-slate-800 dark:bg-[#131C2E] dark:hover:border-slate-700"
          >
            {/* Top Meta */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${topicMeta.accentBg} ${topicMeta.accentText}`}
                >
                  <TopicIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[140px] truncate">{topicMeta.shortLabel}</span>
                </span>
                {cardTopics.slice(1, 3).map((tagId) => {
                  const secMeta = resolveTopicDisplay(tagId, customMap);
                  return (
                    <span
                      key={tagId}
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${secMeta.accentBg} ${secMeta.accentText}`}
                    >
                      {secMeta.shortLabel}
                    </span>
                  );
                })}
                {cardTopics.length > 3 && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    +{cardTopics.length - 3}
                  </span>
                )}
              </div>
              <span className="shrink-0 font-mono text-xs font-medium text-slate-400">
                #{card.rank}
              </span>
            </div>

            {/* Center Word Block */}
            <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
              {card.pos && (
                <span className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                  {card.pos}
                </span>
              )}

              <h2 className="break-words text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
                {card.word}
              </h2>

              {displayIpa && (
                <p className="mt-3 font-mono text-base text-slate-500 sm:text-lg dark:text-slate-400">
                  {displayIpa}
                </p>
              )}

              <button
                type="button"
                id="btn-audio-front"
                onClick={(e) => {
                  e.stopPropagation();
                  void handlePlayWord();
                }}
                className={`mt-7 inline-flex items-center gap-2.5 rounded-full border px-5 py-2.5 text-sm font-semibold transition ${
                  isPlayingWord
                    ? 'border-[#0F4C81] bg-[#0F4C81] text-white dark:border-sky-500 dark:bg-sky-500'
                    : 'border-slate-200 bg-slate-50 text-[#0F4C81] hover:border-[#0F4C81]/40 hover:bg-[#0F4C81]/5 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:border-sky-500/50'
                }`}
              >
                <Volume2 className={`h-4 w-4 ${isPlayingWord ? 'animate-pulse' : ''}`} />
                <span>
                  Nghe phát âm ({settings.accent} · {settings.speechRate}x)
                </span>
                <kbd className="kbd-cap hidden sm:inline">R</kbd>
              </button>
            </div>

            {/* Bottom Flip Cue */}
            <div className="flex items-center justify-center gap-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-400 dark:border-slate-800/80 dark:text-slate-500">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Chạm vào thẻ hoặc nhấn</span>
              <kbd className="kbd-cap">Space</kbd>
              <span>để lật xem nghĩa</span>
            </div>
          </div>

          {/* BACK FACE */}
          <div className="flashcard-face flashcard-back flex flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-[#131C2E]">
            {/* Compact Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3 dark:border-slate-800/80">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  id="btn-audio-back"
                  onClick={() => void handlePlayWord()}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
                    isPlayingWord
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                      : 'border-slate-200 bg-slate-50 text-[#0F4C81] hover:bg-[#0F4C81]/10 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300'
                  }`}
                  title="Nghe lại (R)"
                >
                  <Volume2 className={`h-4 w-4 ${isPlayingWord ? 'animate-pulse' : ''}`} />
                </button>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-lg font-extrabold text-slate-900 dark:text-white">
                      {card.word}
                    </span>
                    {card.pos && (
                      <span className="shrink-0 font-mono text-xs font-medium text-slate-400">
                        {card.pos}
                      </span>
                    )}
                  </div>
                  {displayIpa && (
                    <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                      {displayIpa}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onFlip}
                className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                Mặt trước
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="subtle-scroll flex-1 space-y-2.5 overflow-y-auto px-5 py-2.5">
              {/* Illustration Slot */}
              <div className="relative h-32 w-full overflow-hidden rounded-2xl border border-slate-200/70 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
                {imgLoading && <div className="skeleton-shimmer h-full w-full" />}

                {!imgLoading && imgUrl && !imgError && (
                  <img
                    src={imgUrl}
                    alt={card.word}
                    className="h-full w-full object-cover"
                    loading="eager"
                    onError={() => {
                      const fb = getFallbackIllustration(card, 0);
                      setImgUrl(fb.url);
                      setImgSource(fb.source);
                      setImgError(false);
                    }}
                  />
                )}

                {!imgLoading && (imgError || !imgUrl) && (
                  <div
                    className={`flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center ${topicMeta.accentBg}`}
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 shadow-xs dark:bg-slate-900/70">
                      {navigator.onLine ? (
                        <TopicIcon className={`h-6 w-6 ${topicMeta.accentText}`} />
                      ) : (
                        <ImageOff className="h-6 w-6 text-slate-400" />
                      )}
                    </div>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {navigator.onLine ? topicMeta.shortLabel : 'Ảnh chưa được lưu offline'}
                    </span>
                  </div>
                )}

                {/* Image source pill & Switch button */}
                <div className="absolute right-2 bottom-2 left-2 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-slate-900/65 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                    {SOURCE_LABEL[imgSource] || 'Minh họa'}
                  </span>
                  <button
                    type="button"
                    id="btn-change-image"
                    onClick={() => void handleChangeImage()}
                    disabled={imgLoading}
                    className="inline-flex items-center gap-1 rounded-full bg-white/92 px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-xs backdrop-blur-xs transition hover:bg-white disabled:opacity-60 dark:bg-slate-900/85 dark:text-slate-100"
                  >
                    <RefreshCw className={`h-3 w-3 ${imgLoading ? 'animate-spin' : ''}`} />
                    Đổi ảnh khác
                  </button>
                </div>
              </div>

              {/* AI Enriching Banner */}
              {isEnriching && (
                <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  <span>AI đang bổ sung nghĩa tiếng Việt, ví dụ và mẹo nhớ...</span>
                </div>
              )}

              {enrichError && !isEnriching && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {enrichError}
                </div>
              )}

              {/* Meaning Block */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Nghĩa tiếng Việt
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${topicMeta.accentBg} ${topicMeta.accentText}`}>
                    {topicMeta.shortLabel}
                  </span>
                </div>

                {card.viMeaning ? (
                  <p className="mt-1 text-xl font-bold leading-snug text-[#0F4C81] sm:text-2xl dark:text-sky-300">
                    {card.viMeaning}
                  </p>
                ) : (
                  <div className="mt-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
                    <p className="font-medium">Chưa có nghĩa tiếng Việt cho từ này.</p>
                    {card.enDefinition && (
                      <p className="mt-1 text-xs italic text-slate-500 dark:text-slate-400">
                        EN: {card.enDefinition}
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {hasAiKey ? (
                        <button
                          type="button"
                          onClick={onRequestAiEnrich}
                          disabled={isEnriching}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0c3f6b] disabled:opacity-60"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Bổ sung bằng AI ngay
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F4C81]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F4C81] transition hover:bg-[#0F4C81]/5 dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-300"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Nhập Gemini API Key để tự động điền
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {card.viMeaning && card.enDefinition && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {card.enDefinition}
                  </p>
                )}
              </div>

              {/* Example Sentence */}
              {card.exampleEn ? (
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        Ví dụ ngữ cảnh TOEIC
                      </span>
                      <p className="mt-1 text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                        {renderHighlightedSentence(card.exampleEn, card.word)}
                      </p>
                    </div>
                    <button
                      type="button"
                      id="btn-play-sentence"
                      onClick={() => void handlePlaySentence()}
                      className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
                        isPlayingSentence
                          ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:text-[#0F4C81] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                      title="Đọc cả câu ví dụ"
                    >
                      <Volume2 className={`h-3.5 w-3.5 ${isPlayingSentence ? 'animate-pulse' : ''}`} />
                    </button>
                  </div>
                  {card.exampleVi && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {card.exampleVi}
                    </p>
                  )}
                </div>
              ) : (
                card.viMeaning && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300">
                    <span>Chưa có câu ví dụ TOEIC & mẹo nhớ</span>
                    {hasAiKey ? (
                      <button
                        type="button"
                        onClick={onRequestAiEnrich}
                        disabled={isEnriching}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C81] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0c3f6b] disabled:opacity-60"
                      >
                        <Sparkles className="h-3 w-3" />
                        Bổ sung ví dụ bằng AI
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#0F4C81]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F4C81] dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-300"
                      >
                        <Sparkles className="h-3 w-3" />
                        Nhập Gemini Key
                      </button>
                    )}
                  </div>
                )
              )}

              {/* Mnemonic Tip */}
              {card.mnemonic && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/90 bg-amber-50/80 px-3.5 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/35">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                    <span className="font-bold">Mẹo nhớ: </span>
                    {card.mnemonic}
                  </p>
                </div>
              )}

              {/* Secondary action: Regenerate with AI */}
              {!isUnenriched && hasAiKey && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={onRequestAiEnrich}
                    disabled={isEnriching}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-slate-100 hover:text-[#0F4C81] disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                  >
                    <Sparkles className="h-3 w-3" />
                    Tạo lại nghĩa & ví dụ bằng AI
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
