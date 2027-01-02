import {
  Briefcase,
  Building2,
  ClipboardList,
  Cpu,
  Factory,
  FlaskConical,
  Globe,
  Megaphone,
  Plane,
  Stethoscope,
  Tag,
  Users,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ToeicTopic } from '../types/vocab';

export const TOPIC_ICON: Record<ToeicTopic, LucideIcon> = {
  'Medical: Doctor': Stethoscope,
  'Medical: Lab Tech': FlaskConical,
  'Medical: Reception': ClipboardList,
  Office: Building2,
  'Finance & Banking': Wallet,
  'HR & Recruitment': Users,
  'Marketing & Sales': Megaphone,
  'Travel & Logistics': Plane,
  Manufacturing: Factory,
  'Daily Business': Briefcase,
  'Technology & Media': Cpu,
  'Dining, Health & Housing': Utensils,
  General: Globe,
};

export function getTopicIcon(tagId: string): LucideIcon {
  return TOPIC_ICON[tagId as ToeicTopic] || Tag;
}
