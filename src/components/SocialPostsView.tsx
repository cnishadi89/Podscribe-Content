import React, { useMemo, useState, useEffect } from 'react';
import {
  Share2,
  MessageSquare,
  PlayCircle,
  CalendarCheck,
  Copy,
  Check,
  Download,
  Loader2,
  Sparkles,
  Plus,
  Trash2,
  Image as ImageIcon,
  CornerDownRight,
  Gift,
  Link2,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import {
  BANNER_ASPECT_OPTIONS,
  BANNER_STYLE_OPTIONS,
  LEAD_MAGNET_OPTIONS,
  SOCIAL_PLATFORM_OPTIONS,
  getSocialGoalOptions,
  type BannerAspectRatio,
  type BannerEngine,
  type BannerStyle,
  type ContentKind,
  type LeadMagnetResult,
  type SocialGoal,
  type SocialGoalFilter,
  type SocialPlatform,
  type SocialPostItem,
} from '../types/content';
import { slugifyFilename } from '../utils/transcript';

interface SocialPostsViewProps {
  leadMagnets: LeadMagnetResult[];
  socialPosts: SocialPostItem[];
  preselectedLeadMagnetId?: string | null;
  isGenerating: boolean;
  onGenerate: (params: {
    leadMagnet: LeadMagnetResult;
    platforms: SocialPlatform[];
    goal: SocialGoalFilter;
    episodeUrl: string;
    bookingUrl: string;
    commentKeyword: string;
    teamName: string;
  }) => Promise<void>;
  onGenerateBanner: (params: {
    post: SocialPostItem;
    style: BannerStyle;
    aspectRatio: BannerAspectRatio;
    teamName: string;
    engine?: BannerEngine;
    variant?: number;
  }) => Promise<{ ok: boolean; error?: string; status?: number }>;
  onDeleteBanner: (postId: string) => void;
  onDeletePost: (id: string) => void;
  onHumanizePost?: (post: SocialPostItem) => Promise<boolean>;
  onGoToLeadMagnets: () => void;
  episodeTitle?: string;
  contentKind?: ContentKind;
}

const PREFS_STORAGE_KEY = 'podscribe_ekwa_social_prefs_v1';

const GOAL_META: Record<
  SocialGoal,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    className: string;
  }
> = {
  engagement: {
    label: 'Engagement',
    icon: MessageSquare,
    className: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  episode: {
    label: 'Watch Episode',
    icon: PlayCircle,
    className: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  meeting: {
    label: 'Book Ekwa Meeting',
    icon: CalendarCheck,
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

const PLATFORM_BADGE_STYLES: Record<SocialPlatform, string> = {
  linkedin: 'bg-blue-50 text-blue-700 border-blue-200',
  instagram: 'bg-pink-50 text-pink-700 border-pink-200',
  x: 'bg-slate-900 text-white border-slate-900',
  facebook: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  youtube: 'bg-red-50 text-red-700 border-red-200',
};

function formatPostForCopy(post: SocialPostItem): string {
  const tags = post.hashtags.length > 0 ? `\n\n${post.hashtags.join(' ')}` : '';
  return `${post.hook}\n\n${post.body}\n\n${post.cta}${tags}`.trim();
}

function postsToMarkdown(posts: SocialPostItem[], episodeTitle?: string): string {
  const lines: string[] = [
    `# Social Post Campaign${episodeTitle ? `: ${episodeTitle}` : ''}`,
    '',
  ];

  for (const post of posts) {
    const platLabel =
      SOCIAL_PLATFORM_OPTIONS.find((p) => p.id === post.platform)?.label || post.platform;
    const goalLabel = GOAL_META[post.goal]?.label || post.goal;
    lines.push(`## ${platLabel}: ${post.format} (${goalLabel})`);
    if (post.leadMagnetTitle) {
      lines.push(`*Source Freebie: ${post.leadMagnetTitle}*`);
    }
    lines.push('');
    lines.push(formatPostForCopy(post));
    if (post.visualIdea) {
      lines.push('');
      lines.push(`**Visual / Creative Direction:** ${post.visualIdea}`);
    }
    if (post.engagementPrompt) {
      lines.push(`**Pinned First Comment:** ${post.engagementPrompt}`);
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

const DEFAULT_ASPECT_BY_PLATFORM: Record<SocialPlatform, BannerAspectRatio> = {
  linkedin: '16:9',
  instagram: '1:1',
  x: '16:9',
  facebook: '16:9',
  youtube: '16:9',
};

export default function SocialPostsView({
  leadMagnets,
  socialPosts,
  preselectedLeadMagnetId,
  isGenerating,
  onGenerate,
  onGenerateBanner,
  onDeleteBanner,
  onDeletePost,
  onHumanizePost,
  onGoToLeadMagnets,
  episodeTitle,
  contentKind = 'podcast',
}: SocialPostsViewProps) {
  const isEvent = contentKind === 'event';
  const goalOptions = useMemo(() => getSocialGoalOptions(contentKind), [contentKind]);
  const getGoalLabel = (g: SocialGoal) =>
    g === 'episode' ? (isEvent ? 'Watch Replay' : 'Watch Episode') : GOAL_META[g].label;
  const [selectedLmId, setSelectedLmId] = useState<string>(
    preselectedLeadMagnetId || leadMagnets[0]?.id || '',
  );
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatform[]>([
    'linkedin',
    'instagram',
    'x',
    'facebook',
    'youtube',
  ]);
  const [goal, setGoal] = useState<SocialGoalFilter>('balanced');
  const [showBuilder, setShowBuilder] = useState(socialPosts.length === 0);

  const [episodeUrl, setEpisodeUrl] = useState('');
  const [bookingUrl, setBookingUrl] = useState('');
  const [commentKeyword, setCommentKeyword] = useState('');
  const [teamName, setTeamName] = useState('Ekwa team');

  const [filterGoal, setFilterGoal] = useState<'all' | SocialGoal>('all');
  const [filterPlatform, setFilterPlatform] = useState<'all' | SocialPlatform>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [humanizingIds, setHumanizingIds] = useState<Record<string, boolean>>({});
  const [humanizedIds, setHumanizedIds] = useState<Record<string, boolean>>({});

  const [bannerStyle, setBannerStyle] = useState<BannerStyle>('editorial');
  const [bannerEngine, setBannerEngine] = useState<BannerEngine>('canvas');
  const [aspectOverrides, setAspectOverrides] = useState<Record<string, BannerAspectRatio>>({});
  const [generatingBannerIds, setGeneratingBannerIds] = useState<Record<string, boolean>>({});
  const [bannerErrors, setBannerErrors] = useState<Record<string, string>>({});
  const [batchBannerError, setBatchBannerError] = useState<string | null>(null);
  const [batchBannerProgress, setBatchBannerProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PREFS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          bookingUrl?: string;
          teamName?: string;
        };
        if (parsed.bookingUrl) setBookingUrl(parsed.bookingUrl);
        if (parsed.teamName) setTeamName(parsed.teamName);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({ bookingUrl, teamName }),
      );
    } catch {
      // Ignore storage errors
    }
  }, [bookingUrl, teamName]);

  useEffect(() => {
    if (preselectedLeadMagnetId && leadMagnets.some((lm) => lm.id === preselectedLeadMagnetId)) {
      setSelectedLmId(preselectedLeadMagnetId);
      setShowBuilder(true);
    } else if (!selectedLmId && leadMagnets.length > 0) {
      setSelectedLmId(leadMagnets[0].id);
    }
  }, [preselectedLeadMagnetId, leadMagnets, selectedLmId]);

  const activeLeadMagnet = useMemo(
    () => leadMagnets.find((lm) => lm.id === selectedLmId) ?? leadMagnets[0] ?? null,
    [leadMagnets, selectedLmId],
  );

  const togglePlatform = (platform: SocialPlatform) => {
    setSelectedPlatforms((prev) => {
      if (prev.includes(platform)) {
        if (prev.length === 1) return prev; // Keep at least one selected
        return prev.filter((p) => p !== platform);
      }
      return [...prev, platform];
    });
  };

  const handleGenerate = async () => {
    if (!activeLeadMagnet || isGenerating) return;
    await onGenerate({
      leadMagnet: activeLeadMagnet,
      platforms: selectedPlatforms,
      goal,
      episodeUrl,
      bookingUrl,
      commentKeyword,
      teamName: teamName.trim() || 'Ekwa team',
    });
    setShowBuilder(false);
    setFilterGoal('all');
    setFilterPlatform('all');
  };

  const filteredPosts = useMemo(() => {
    return socialPosts.filter((post) => {
      if (filterGoal !== 'all' && post.goal !== filterGoal) return false;
      if (filterPlatform !== 'all' && post.platform !== filterPlatform) return false;
      return true;
    });
  }, [socialPosts, filterGoal, filterPlatform]);

  const goalCounts = useMemo(() => {
    return {
      engagement: socialPosts.filter((p) => p.goal === 'engagement').length,
      episode: socialPosts.filter((p) => p.goal === 'episode').length,
      meeting: socialPosts.filter((p) => p.goal === 'meeting').length,
    };
  }, [socialPosts]);

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDownloadAll = () => {
    const markdown = postsToMarkdown(filteredPosts.length > 0 ? filteredPosts : socialPosts, episodeTitle);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugifyFilename(episodeTitle || 'ekwa')}-social-posts.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const getAspectForPost = (post: SocialPostItem): BannerAspectRatio =>
    aspectOverrides[post.id] || post.bannerAspectRatio || DEFAULT_ASPECT_BY_PLATFORM[post.platform] || '16:9';

  const handleSingleBanner = async (
    post: SocialPostItem,
    overrideEngine?: BannerEngine,
    nextVariant?: number,
    overrideAspect?: BannerAspectRatio,
    overrideStyle?: BannerStyle,
  ) => {
    if (generatingBannerIds[post.id]) return;
    const activeEngine = overrideEngine || bannerEngine;
    const variant =
      typeof nextVariant === 'number'
        ? nextVariant
        : post.bannerUrl && post.bannerSource === 'canvas'
          ? ((post.bannerVariant ?? 0) + 1) % 3
          : 0;
    setGeneratingBannerIds((prev) => ({ ...prev, [post.id]: true }));
    setBatchBannerError(null);
    setBannerErrors((prev) => {
      const next = { ...prev };
      delete next[post.id];
      return next;
    });
    try {
      const res = await onGenerateBanner({
        post,
        style: overrideStyle || bannerStyle,
        aspectRatio: overrideAspect || getAspectForPost(post),
        teamName: teamName.trim() || 'Ekwa',
        engine: activeEngine,
        variant,
      });
      if (!res.ok) {
        const message =
          res.error || 'Failed to generate the social banner. Please try again.';
        setBannerErrors((prev) => ({ ...prev, [post.id]: message }));
      }
    } finally {
      setGeneratingBannerIds((prev) => {
        const next = { ...prev };
        delete next[post.id];
        return next;
      });
    }
  };

  const missingBannerPosts = useMemo(
    () => filteredPosts.filter((p) => !p.bannerUrl),
    [filteredPosts],
  );

  const handleGenerateAllBanners = async (overrideEngine?: BannerEngine) => {
    if (batchBannerProgress || missingBannerPosts.length === 0) return;
    const activeEngine = overrideEngine || bannerEngine;
    const targets = [...missingBannerPosts];
    setBatchBannerError(null);
    setBatchBannerProgress({ done: 0, total: targets.length });
    let failedCount = 0;
    try {
      for (let i = 0; i < targets.length; i += 1) {
        const post = targets[i];
        setGeneratingBannerIds((prev) => ({ ...prev, [post.id]: true }));
        setBannerErrors((prev) => {
          const next = { ...prev };
          delete next[post.id];
          return next;
        });
        try {
          const res = await onGenerateBanner({
            post,
            style: bannerStyle,
            aspectRatio: getAspectForPost(post),
            teamName: teamName.trim() || 'Ekwa',
            engine: activeEngine,
            variant: i % 3,
          });
          if (!res.ok) {
            failedCount += 1;
            const message =
              res.error || 'Failed to generate the social banner. Please try again.';
            setBannerErrors((prev) => ({ ...prev, [post.id]: message }));
            if (res.status === 403 || res.status === 429) {
              setBatchBannerError(message);
              break;
            }
          }
        } finally {
          setGeneratingBannerIds((prev) => {
            const next = { ...prev };
            delete next[post.id];
            return next;
          });
          setBatchBannerProgress({ done: i + 1, total: targets.length });
        }
      }
      if (failedCount > 0) {
        setBatchBannerError((prev) =>
          prev || `${failedCount} banner${failedCount === 1 ? '' : 's'} could not be generated. Check the message on each card below and try again.`,
        );
      }
    } finally {
      setBatchBannerProgress(null);
    }
  };

  const handleDownloadBanner = (post: SocialPostItem) => {
    if (!post.bannerUrl) return;
    const link = document.createElement('a');
    link.href = post.bannerUrl;
    link.download = `${slugifyFilename(post.leadMagnetTitle || episodeTitle || 'ekwa')}-${post.platform}-banner.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (leadMagnets.length === 0) {
    return (
      <div className="py-14 text-center space-y-4">
        <div className="w-14 h-14 bg-brand-50 rounded-2xl flex items-center justify-center mx-auto">
          <Share2 className="w-6 h-6 text-brand-500" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h3 className="text-lg font-bold text-slate-900">
            Create a lead magnet first
          </h3>
          <p className="text-sm text-slate-500 leading-relaxed">
            Generate a checklist, playbook, workbook, or swipe file from this{' '}
            {isEvent ? 'event session' : 'episode'} so we can turn its best insights into social
            posts that drive engagement, {isEvent ? 'replay views' : 'episode views'}, and Ekwa
            analysis meetings.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToLeadMagnets}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-bold hover:bg-brand-700 transition-colors cursor-pointer shadow-lg shadow-brand-500/20"
        >
          <Gift className="w-4 h-4" />
          Go to Lead Magnets
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Bar when posts already exist */}
      {socialPosts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900 tabular-nums">
              {socialPosts.length} {socialPosts.length === 1 ? 'post' : 'posts'}
            </span>
            <span className="text-slate-300">•</span>
            <span className="tabular-nums">{goalCounts.engagement} engagement</span>
            <span className="text-slate-300">•</span>
            <span className="tabular-nums">
              {goalCounts.episode} {isEvent ? 'replay' : 'episode'}
            </span>
            <span className="text-slate-300">•</span>
            <span className="tabular-nums">{goalCounts.meeting} Ekwa booking</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {missingBannerPosts.length > 0 && (
              <button
                type="button"
                onClick={() => handleGenerateAllBanners()}
                disabled={Boolean(batchBannerProgress)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  batchBannerProgress
                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    : 'bg-slate-900 text-white hover:bg-slate-800 cursor-pointer'
                }`}
              >
                {batchBannerProgress ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Banners {batchBannerProgress.done}/{batchBannerProgress.total}
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-3.5 h-3.5" />
                    Generate All Banners ({missingBannerPosts.length})
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleCopy('all', postsToMarkdown(filteredPosts.length > 0 ? filteredPosts : socialPosts, episodeTitle))
              }
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              {copiedId === 'all' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'all' ? 'Copied All' : 'Copy All'}
            </button>
            <button
              type="button"
              onClick={handleDownloadAll}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export .md
            </button>
            <button
              type="button"
              onClick={() => setShowBuilder((prev) => !prev)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-50 text-brand-700 border border-brand-200/70 rounded-lg text-xs font-semibold hover:bg-brand-100 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {showBuilder ? 'Hide Builder' : 'Generate More'}
            </button>
          </div>
        </div>
      )}

      {/* Campaign Builder */}
      {(showBuilder || socialPosts.length === 0) && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Turn a lead magnet into social posts
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Create platform-native posts built to spark engagement, drive{' '}
              {isEvent ? 'full event replay views' : 'full episode views'}, and book analysis
              meetings for the Ekwa team.
            </p>
          </div>

          {/* Source Lead Magnet */}
          <div className="space-y-1.5">
            <label
              htmlFor="social-source-lm"
              className="text-xs font-bold text-slate-500 uppercase"
            >
              Source Lead Magnet
            </label>
            <select
              id="social-source-lm"
              value={activeLeadMagnet?.id || ''}
              onChange={(e) => setSelectedLmId(e.target.value)}
              className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none"
            >
              {leadMagnets.map((lm) => {
                const label =
                  LEAD_MAGNET_OPTIONS.find((o) => o.id === lm.format)?.shortLabel || lm.format;
                return (
                  <option key={lm.id} value={lm.id}>
                    [{label}] {lm.title}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Goal Selection */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-500 uppercase">Conversion Focus</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {goalOptions.map((opt) => {
                const active = goal === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGoal(opt.id)}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-white border-brand-500 ring-1 ring-brand-500 shadow-sm'
                        : 'bg-white/70 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">{opt.label}</p>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Platforms */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-500 uppercase">Target Platforms</p>
            <div className="flex flex-wrap gap-2">
              {SOCIAL_PLATFORM_OPTIONS.map((plat) => {
                const active = selectedPlatforms.includes(plat.id);
                return (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => togglePlatform(plat.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                    title={plat.hint}
                  >
                    {plat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Links & Team Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label
                htmlFor="social-episode-url"
                className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1"
              >
                <Link2 className="w-3 h-3" />
                {isEvent ? 'Full Event Replay URL (Optional)' : 'Full Episode URL (Optional)'}
              </label>
              <input
                id="social-episode-url"
                type="url"
                value={episodeUrl}
                onChange={(e) => setEpisodeUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="social-booking-url"
                className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1"
              >
                <CalendarCheck className="w-3 h-3" />
                Ekwa Booking Link (Optional)
              </label>
              <input
                id="social-booking-url"
                type="url"
                value={bookingUrl}
                onChange={(e) => setBookingUrl(e.target.value)}
                placeholder="https://calendly.com/ekwa-..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="social-keyword"
                className="text-xs font-bold text-slate-500 uppercase"
              >
                Comment Trigger Keyword (Optional)
              </label>
              <input
                id="social-keyword"
                type="text"
                value={commentKeyword}
                onChange={(e) => setCommentKeyword(e.target.value.toUpperCase())}
                placeholder="e.g. CHECKLIST or PLAYBOOK"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm uppercase focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="social-team-name"
                className="text-xs font-bold text-slate-500 uppercase"
              >
                Team / Brand Name
              </label>
              <input
                id="social-team-name"
                type="text"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Ekwa team"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || !activeLeadMagnet}
              className={`px-5 py-2.5 rounded-xl text-sm font-bold text-white flex items-center gap-2 transition-all shadow-lg ${
                isGenerating || !activeLeadMagnet
                  ? 'bg-slate-300 cursor-not-allowed shadow-none'
                  : 'bg-brand-600 hover:bg-brand-700 active:scale-[0.98] shadow-brand-500/20 cursor-pointer'
              }`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Writing Social Campaign...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate Social Posts
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Filters & Post Cards */}
      {socialPosts.length > 0 && (
        <div className="space-y-4">
          {/* Filter Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'engagement', 'episode', 'meeting'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setFilterGoal(g)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    filterGoal === g
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {g === 'all' ? 'All Goals' : getGoalLabel(g)}
                </button>
              ))}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <select
                value={bannerEngine}
                onChange={(e) => {
                  const next = e.target.value as BannerEngine;
                  setBannerEngine(next);
                  setBatchBannerError(null);
                }}
                aria-label="Banner designer mode"
                className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 outline-none"
                title="Built-in Designer runs locally for free. AI Image requires a billing-enabled Gemini API key."
              >
                <option value="canvas">Designer: Built-in (Free)</option>
                <option value="ai">Designer: AI Image (Paid key)</option>
              </select>
              <select
                value={bannerStyle}
                onChange={(e) => setBannerStyle(e.target.value as BannerStyle)}
                aria-label="Banner visual style"
                className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 outline-none"
                title="Visual style used when generating new social banners"
              >
                {BANNER_STYLE_OPTIONS.map((styleOpt) => (
                  <option key={styleOpt.id} value={styleOpt.id}>
                    Style: {styleOpt.label}
                  </option>
                ))}
              </select>
              <select
                value={filterPlatform}
                onChange={(e) => setFilterPlatform(e.target.value as 'all' | SocialPlatform)}
                aria-label="Filter by platform"
                className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 outline-none"
              >
                <option value="all">All Platforms</option>
                {SOCIAL_PLATFORM_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {batchBannerError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-start gap-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
              <div className="flex-1 min-w-[220px] space-y-1">
                <p className="font-semibold text-red-800">AI banner design could not be created</p>
                <p className="text-xs leading-relaxed text-red-700">{batchBannerError}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setBannerEngine('canvas');
                    setBatchBannerError(null);
                    void handleGenerateAllBanners('canvas');
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Use Built-in Designer
                </button>
                <button
                  type="button"
                  onClick={() => setBatchBannerError(null)}
                  className="text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {filteredPosts.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No posts match these filters.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPosts.map((post) => {
                const goalMeta = GOAL_META[post.goal];
                const GoalIcon = goalMeta.icon;
                const platLabel =
                  SOCIAL_PLATFORM_OPTIONS.find((p) => p.id === post.platform)?.label ||
                  post.platform;

                return (
                  <article
                    key={post.id}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    {/* Card Header */}
                    <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                            PLATFORM_BADGE_STYLES[post.platform]
                          }`}
                        >
                          {platLabel}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded border ${goalMeta.className}`}
                        >
                          <GoalIcon className="w-3 h-3" />
                          {getGoalLabel(post.goal)}
                        </span>
                        <span className="text-xs text-slate-500 font-medium">
                          {post.format}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onHumanizePost && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (humanizingIds[post.id]) return;
                              setHumanizingIds((prev) => ({ ...prev, [post.id]: true }));
                              try {
                                const ok = await onHumanizePost(post);
                                if (ok) {
                                  setHumanizedIds((prev) => ({ ...prev, [post.id]: true }));
                                  setTimeout(() => {
                                    setHumanizedIds((prev) => {
                                      const next = { ...prev };
                                      delete next[post.id];
                                      return next;
                                    });
                                  }, 2500);
                                }
                              } finally {
                                setHumanizingIds((prev) => {
                                  const next = { ...prev };
                                  delete next[post.id];
                                  return next;
                                });
                              }
                            }}
                            disabled={Boolean(humanizingIds[post.id])}
                            className="flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            title="Rewrite stiff or AI-sounding phrasing in this post"
                          >
                            {humanizingIds[post.id] ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-600" />
                            ) : humanizedIds[post.id] ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-brand-600" />
                            )}
                            {humanizingIds[post.id]
                              ? 'Polishing...'
                              : humanizedIds[post.id]
                                ? 'Humanized'
                                : 'Humanize'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSingleBanner(post)}
                          disabled={Boolean(generatingBannerIds[post.id])}
                          className="flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {generatingBannerIds[post.id] ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-600" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5 text-brand-600" />
                          )}
                          {generatingBannerIds[post.id]
                            ? 'Designing...'
                            : post.bannerUrl
                              ? 'New Banner'
                              : 'Banner'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(post.id, formatPostForCopy(post))}
                          className="flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          {copiedId === post.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === post.id ? 'Copied' : 'Copy Post'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePost(post.id)}
                          className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          aria-label="Delete social post"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Post Content */}
                    <div className="p-5 space-y-3">
                      <p className="text-sm font-bold text-slate-900 leading-snug">
                        {post.hook}
                      </p>
                      <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                        {post.body}
                      </p>
                      <p className="text-sm font-semibold text-brand-700 leading-relaxed">
                        {post.cta}
                      </p>
                      {post.hashtags.length > 0 && (
                        <p className="text-xs text-slate-500">
                          {post.hashtags.join(' ')}
                        </p>
                      )}

                      {/* Social Banner Preview & Controls */}
                      {generatingBannerIds[post.id] ? (
                        <div className="mt-3 rounded-xl border border-dashed border-brand-200 bg-brand-50/40 p-8 flex flex-col items-center justify-center gap-2 text-center">
                          <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
                          <p className="text-xs font-semibold text-slate-700">
                            Designing {platLabel} banner ({getAspectForPost(post)})...
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Style: {BANNER_STYLE_OPTIONS.find((s) => s.id === bannerStyle)?.label}
                          </p>
                        </div>
                      ) : post.bannerUrl ? (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                          <div className="bg-slate-100 flex items-center justify-center p-2">
                            <img
                              src={post.bannerUrl}
                              alt={`${platLabel} social banner for ${post.leadMagnetTitle || post.hook}`}
                              className="w-full max-h-[420px] object-contain rounded-lg"
                            />
                          </div>
                          <div className="px-3.5 py-2.5 bg-white border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-semibold text-slate-700">
                                {post.bannerSource === 'ai' ? 'AI Image' : 'Built-in'}
                              </span>
                              <span>•</span>
                              <span className="font-semibold text-slate-700">
                                {post.bannerAspectRatio || getAspectForPost(post)}
                              </span>
                              <span>•</span>
                              <span>
                                {BANNER_STYLE_OPTIONS.find((s) => s.id === post.bannerStyle)?.label ||
                                  'Modern Editorial'}
                              </span>
                              <select
                                value={getAspectForPost(post)}
                                onChange={(e) => {
                                  const nextAspect = e.target.value as BannerAspectRatio;
                                  setAspectOverrides((prev) => ({
                                    ...prev,
                                    [post.id]: nextAspect,
                                  }));
                                  if (post.bannerSource === 'canvas') {
                                    void handleSingleBanner(
                                      post,
                                      'canvas',
                                      post.bannerVariant ?? 0,
                                      nextAspect,
                                      post.bannerStyle || bannerStyle,
                                    );
                                  }
                                }}
                                aria-label="Change banner aspect ratio"
                                className="ml-1 px-2 py-0.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-700 outline-none"
                              >
                                {BANNER_ASPECT_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSingleBanner(post)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                                title={
                                  bannerEngine === 'canvas'
                                    ? 'Switch layout composition and apply current style'
                                    : 'Generate a fresh AI banner'
                                }
                              >
                                <RefreshCw className="w-3 h-3" />
                                {bannerEngine === 'canvas' ? 'Next Layout' : 'Regenerate'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadBanner(post)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white rounded-md text-xs font-medium hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                PNG
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteBanner(post.id)}
                                className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                aria-label="Remove banner"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : bannerErrors[post.id] ? (
                        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                            <div className="space-y-0.5">
                              <p className="text-xs font-semibold text-red-800">
                                Banner design failed
                              </p>
                              <p className="text-xs text-red-700 leading-relaxed">
                                {bannerErrors[post.id]}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setBannerEngine('canvas');
                                void handleSingleBanner(post, 'canvas', 0);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white rounded-md text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" />
                              Use Built-in Designer
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSingleBanner(post)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-red-200 rounded-md text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Retry
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {/* Creative & First Comment Notes */}
                      <div className="pt-3 mt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        {post.visualIdea && (
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                                <ImageIcon className="w-3 h-3" />
                                Visual Idea
                              </p>
                              <select
                                value={getAspectForPost(post)}
                                onChange={(e) =>
                                  setAspectOverrides((prev) => ({
                                    ...prev,
                                    [post.id]: e.target.value as BannerAspectRatio,
                                  }))
                                }
                                aria-label="Select banner size"
                                className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] text-slate-600 outline-none"
                              >
                                {BANNER_ASPECT_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.id}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <p className="text-slate-600 leading-relaxed">{post.visualIdea}</p>
                            {!post.bannerUrl && (
                              <button
                                type="button"
                                onClick={() => handleSingleBanner(post)}
                                disabled={Boolean(generatingBannerIds[post.id])}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700 cursor-pointer disabled:opacity-60"
                              >
                                <Sparkles className="w-3 h-3" />
                                Generate banner from this idea
                              </button>
                            )}
                          </div>
                        )}
                        {post.engagementPrompt && (
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                                <CornerDownRight className="w-3 h-3" />
                                First Comment
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(`${post.id}-comment`, post.engagementPrompt)
                                }
                                className="text-[11px] font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                              >
                                {copiedId === `${post.id}-comment` ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                            <p className="text-slate-600 leading-relaxed">
                              {post.engagementPrompt}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
