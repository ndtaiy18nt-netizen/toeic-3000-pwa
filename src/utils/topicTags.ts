import {
  GENERAL_TOEIC_TOPICS,
  HEALTHCARE_TOPICS,
  isHealthcareTopic,
  TOEIC_TOPICS,
  TOPIC_META,
  type CustomTopicTag,
  type TagColorKey,
  type ToeicTopic,
  type TopicTag,
  type VocabCard,
} from '../types/vocab';

export const TAG_COLOR_KEYS: TagColorKey[] = [
  'sky',
  'teal',
  'emerald',
  'amber',
  'rose',
  'indigo',
  'orange',
  'slate',
];

export const TAG_COLOR_STYLES: Record<
  TagColorKey,
  { accentBg: string; accentText: string; barColor: string; swatchHex: string; labelVi: string }
> = {
  sky: {
    accentBg: 'bg-sky-50 dark:bg-sky-950/60',
    accentText: 'text-sky-700 dark:text-sky-300',
    barColor: 'bg-sky-600',
    swatchHex: '#0284C7',
    labelVi: 'Xanh dương',
  },
  teal: {
    accentBg: 'bg-teal-50 dark:bg-teal-950/60',
    accentText: 'text-teal-700 dark:text-teal-300',
    barColor: 'bg-teal-600',
    swatchHex: '#0D9488',
    labelVi: 'Xanh ngọc',
  },
  emerald: {
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/60',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    barColor: 'bg-emerald-600',
    swatchHex: '#059669',
    labelVi: 'Xanh lá',
  },
  amber: {
    accentBg: 'bg-amber-50 dark:bg-amber-950/60',
    accentText: 'text-amber-700 dark:text-amber-300',
    barColor: 'bg-amber-600',
    swatchHex: '#D97706',
    labelVi: 'Vàng hổ phách',
  },
  rose: {
    accentBg: 'bg-rose-50 dark:bg-rose-950/60',
    accentText: 'text-rose-700 dark:text-rose-300',
    barColor: 'bg-rose-600',
    swatchHex: '#E11D48',
    labelVi: 'Đỏ hồng',
  },
  indigo: {
    accentBg: 'bg-indigo-50 dark:bg-indigo-950/60',
    accentText: 'text-indigo-700 dark:text-indigo-300',
    barColor: 'bg-indigo-600',
    swatchHex: '#4F46E5',
    labelVi: 'Xanh chàm',
  },
  orange: {
    accentBg: 'bg-orange-50 dark:bg-orange-950/60',
    accentText: 'text-orange-700 dark:text-orange-300',
    barColor: 'bg-orange-600',
    swatchHex: '#EA580C',
    labelVi: 'Cam',
  },
  slate: {
    accentBg: 'bg-slate-100 dark:bg-slate-800/80',
    accentText: 'text-slate-700 dark:text-slate-300',
    barColor: 'bg-slate-600',
    swatchHex: '#475569',
    labelVi: 'Xám đá',
  },
};

const BUILT_IN_SET = new Set<string>(TOEIC_TOPICS);

export function isBuiltInTopic(id: string): id is ToeicTopic {
  return BUILT_IN_SET.has(id);
}

/**
 * Deduplicates and normalizes a word's topic tag array.
 * Guarantees at least one tag (falling back to 'General').
 */
export function normalizeCardTopics(topics?: readonly string[], fallbackPrimary?: string): TopicTag[] {
  const seen = new Set<string>();
  const out: TopicTag[] = [];

  const push = (raw?: string) => {
    if (typeof raw !== 'string') return;
    const clean = raw.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };

  if (Array.isArray(topics) && topics.length > 0) {
    for (const t of topics) push(t);
  }
  if (out.length === 0 && fallbackPrimary) {
    push(fallbackPrimary);
  }
  if (out.length === 0) {
    out.push('General');
  }
  return out;
}

export function getCardTopics(card: Pick<VocabCard, 'topic' | 'topics'>): TopicTag[] {
  if (Array.isArray(card.topics) && card.topics.length > 0) {
    return normalizeCardTopics(card.topics, card.topic);
  }
  return normalizeCardTopics(undefined, card.topic);
}

export function cardHasTopic(card: Pick<VocabCard, 'topic' | 'topics'>, tagId: string): boolean {
  return getCardTopics(card).includes(tagId);
}

export function cardIsHealthcare(card: Pick<VocabCard, 'topic' | 'topics'>): boolean {
  return getCardTopics(card).some((t) => isHealthcareTopic(t));
}

export interface TopicDisplayMeta {
  id: TopicTag;
  title: string;
  labelVi: string;
  shortLabel: string;
  description: string;
  accentBg: string;
  accentText: string;
  barColor: string;
  isBuiltIn: boolean;
  isHealthcare: boolean;
  isCustom: boolean;
}

export function resolveTopicDisplay(
  tagId: string,
  customMap?: Map<string, CustomTopicTag>
): TopicDisplayMeta {
  if (isBuiltInTopic(tagId)) {
    const meta = TOPIC_META[tagId];
    const isMed = isHealthcareTopic(tagId);
    return {
      id: tagId,
      title: isMed ? meta.labelVi : tagId,
      labelVi: meta.labelVi,
      shortLabel: isMed && meta.roleVi ? meta.roleVi : tagId,
      description: meta.description,
      accentBg: meta.accentBg,
      accentText: meta.accentText,
      barColor: meta.barColor,
      isBuiltIn: true,
      isHealthcare: isMed,
      isCustom: false,
    };
  }

  const custom = customMap?.get(tagId);
  if (custom) {
    const style = TAG_COLOR_STYLES[custom.color] || TAG_COLOR_STYLES.slate;
    return {
      id: custom.id,
      title: custom.name,
      labelVi: custom.name,
      shortLabel: custom.name,
      description: custom.description || 'Tag chủ đề tự tạo.',
      accentBg: style.accentBg,
      accentText: style.accentText,
      barColor: style.barColor,
      isBuiltIn: false,
      isHealthcare: false,
      isCustom: true,
    };
  }

  const fallback = TOPIC_META.General;
  return {
    id: tagId || 'General',
    title: tagId || 'General',
    labelVi: tagId || fallback.labelVi,
    shortLabel: tagId || 'General',
    description: fallback.description,
    accentBg: fallback.accentBg,
    accentText: fallback.accentText,
    barColor: fallback.barColor,
    isBuiltIn: false,
    isHealthcare: false,
    isCustom: false,
  };
}

export function getAllOrderedTopicIds(customTopics: CustomTopicTag[] = []): TopicTag[] {
  return [
    ...HEALTHCARE_TOPICS,
    ...customTopics.map((c) => c.id),
    ...GENERAL_TOEIC_TOPICS,
  ];
}
