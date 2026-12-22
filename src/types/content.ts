export type ContentKind = 'podcast' | 'event';
export type InputMode = 'audio' | 'transcript';
export type PrimaryOutputMode = 'blog' | 'lead-magnet';
export type OutputTab = 'blog' | 'lead-magnets' | 'social' | 'transcript';

export interface EventDetails {
  eventName?: string;
  speakerNames?: string;
}

export type SocialPlatform = 'linkedin' | 'instagram' | 'x' | 'facebook' | 'youtube';
export type SocialGoal = 'engagement' | 'episode' | 'meeting';
export type SocialGoalFilter = 'balanced' | SocialGoal;

export interface SocialPlatformOption {
  id: SocialPlatform;
  label: string;
  shortLabel: string;
  hint: string;
}

export const SOCIAL_PLATFORM_OPTIONS: SocialPlatformOption[] = [
  { id: 'linkedin', label: 'LinkedIn', shortLabel: 'LinkedIn', hint: 'Authority & B2B bookings' },
  { id: 'instagram', label: 'Instagram', shortLabel: 'Instagram', hint: 'Carousels & DM triggers' },
  { id: 'x', label: 'X / Twitter', shortLabel: 'X', hint: 'Threads & sharp hooks' },
  { id: 'facebook', label: 'Facebook', shortLabel: 'Facebook', hint: 'Community discussion' },
  { id: 'youtube', label: 'YouTube / Video', shortLabel: 'YouTube', hint: 'Full recording watch promo' },
];

export function getSocialGoalOptions(contentKind: ContentKind = 'podcast'): Array<{
  id: SocialGoalFilter;
  label: string;
  description: string;
}> {
  const isEvent = contentKind === 'event';
  return [
    {
      id: 'balanced',
      label: 'Balanced Mix',
      description: isEvent
        ? 'Engagement, watch full replay, and Ekwa meeting bookings.'
        : 'Engagement, watch full episode, and Ekwa meeting bookings.',
    },
    {
      id: 'engagement',
      label: 'Create Engagement',
      description: 'Comments, saves, polls, and DM keyword freebie triggers.',
    },
    {
      id: 'episode',
      label: isEvent ? 'Watch Full Replay' : 'Watch Full Episode',
      description: isEvent
        ? 'Curiosity hooks driving viewers to the full event recording.'
        : 'Curiosity hooks driving viewers to the full episode.',
    },
    {
      id: 'meeting',
      label: 'Book Ekwa Meeting',
      description: 'Diagnostic posts inviting prospects to book further analysis.',
    },
  ];
}

export const SOCIAL_GOAL_OPTIONS = getSocialGoalOptions('podcast');

export type BannerStyle = 'editorial' | 'minimal' | 'warm' | 'dark-tech';
export type BannerAspectRatio = '1:1' | '4:5' | '16:9' | '4:3';

export const BANNER_STYLE_OPTIONS: Array<{
  id: BannerStyle;
  label: string;
  description: string;
}> = [
  { id: 'editorial', label: 'Modern Editorial', description: 'Crisp light canvas with bold accent bars' },
  { id: 'minimal', label: 'Bold Minimal', description: 'High-contrast typography and clean space' },
  { id: 'warm', label: 'Warm Studio', description: 'Soft cream tones with warm editorial accents' },
  { id: 'dark-tech', label: 'Dark Executive', description: 'Deep slate background with sharp cyan highlights' },
];

export const BANNER_ASPECT_OPTIONS: Array<{
  id: BannerAspectRatio;
  label: string;
}> = [
  { id: '16:9', label: '16:9 Landscape' },
  { id: '1:1', label: '1:1 Square' },
  { id: '4:5', label: '4:5 Portrait' },
  { id: '4:3', label: '4:3 Classic' },
];

export type BannerEngine = 'canvas' | 'ai';

export interface SocialPostItem {
  id: string;
  leadMagnetId?: string;
  leadMagnetTitle?: string;
  platform: SocialPlatform;
  goal: SocialGoal;
  format: string;
  hook: string;
  body: string;
  cta: string;
  hashtags: string[];
  visualIdea: string;
  engagementPrompt: string;
  bannerUrl?: string;
  bannerAspectRatio?: BannerAspectRatio;
  bannerStyle?: BannerStyle;
  bannerSource?: BannerEngine;
  bannerVariant?: number;
  createdAt: string;
}

export interface LeadMagnetResult {
  id: string;
  format: LeadMagnetFormat;
  title: string;
  subtitle: string;
  targetAudience: string;
  estimatedTime: string;
  hook: string;
  content: string;
  checklistSections?: ChecklistSection[];
  optInCopy: OptInCopy;
  createdAt: string;
}

export interface BlogResult {
  title: string;
  content: string;
  metaDescription: string;
  suggestedKeywords: string[];
  transcript?: string;
  contentKind?: ContentKind;
  eventDetails?: EventDetails;
  leadMagnets?: LeadMagnetResult[];
  socialPosts?: SocialPostItem[];
}

export interface HistoryItem extends BlogResult {
  id: string;
  sourceLabel: string;
  sourceType: InputMode;
  createdAt: string;
}

export type LeadMagnetFormat =
  | 'checklist'
  | 'playbook'
  | 'workbook'
  | 'cheatsheet'
  | 'challenge'
  | 'templates';

export interface LeadMagnetOption {
  id: LeadMagnetFormat;
  label: string;
  shortLabel: string;
  description: string;
  badge: string;
}

export const LEAD_MAGNET_OPTIONS: LeadMagnetOption[] = [
  {
    id: 'checklist',
    label: 'Actionable Checklist',
    shortLabel: 'Checklist',
    description: 'Phased, tick-off action steps readers can execute immediately.',
    badge: 'Quick Win',
  },
  {
    id: 'playbook',
    label: 'Deep-Dive Playbook',
    shortLabel: 'Playbook',
    description: 'Multi-section guide with frameworks, strategy, and implementation steps.',
    badge: 'Heavy Guide',
  },
  {
    id: 'workbook',
    label: 'Interactive Workbook',
    shortLabel: 'Workbook',
    description: 'Guided reflection prompts, self-audit scorecards, and fill-in exercises.',
    badge: 'Heavy Guide',
  },
  {
    id: 'cheatsheet',
    label: 'Cheat Sheet & Reference',
    shortLabel: 'Cheat Sheet',
    description: 'High-density one-pager of core rules, do’s & don’ts, and shortcuts.',
    badge: 'One-Pager',
  },
  {
    id: 'challenge',
    label: '7-Day Action Challenge',
    shortLabel: '7-Day Plan',
    description: 'Structured daily sprint with goals, tasks, and measurable wins.',
    badge: 'Campaign',
  },
  {
    id: 'templates',
    label: 'Swipe File & Templates',
    shortLabel: 'Swipe File',
    description: 'Copy-ready scripts, frameworks, and fill-in-the-blank prompts.',
    badge: 'Plug & Play',
  },
];

export interface ChecklistItem {
  id: string;
  task: string;
  detail?: string;
  priority?: 'high' | 'medium' | 'low';
}

export interface ChecklistSection {
  title: string;
  description?: string;
  items: ChecklistItem[];
}

export interface OptInCopy {
  headline: string;
  subheadline: string;
  bulletPoints: string[];
  ctaText: string;
}
