import React, { useState, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  CheckSquare,
  BookOpen,
  ClipboardList,
  Zap,
  Calendar,
  Layers,
  Copy,
  Check,
  Download,
  Printer,
  Plus,
  Loader2,
  Trash2,
  Sparkles,
  Megaphone,
  Clock,
  Users,
  Share2,
} from 'lucide-react';
import {
  LEAD_MAGNET_OPTIONS,
  type ContentKind,
  type LeadMagnetFormat,
  type LeadMagnetResult,
} from '../types/content';
import { slugifyFilename } from '../utils/transcript';

interface LeadMagnetViewProps {
  leadMagnets: LeadMagnetResult[];
  isGenerating: boolean;
  onGenerate: (params: {
    format: LeadMagnetFormat;
    targetAudience: string;
    ctaGoal: string;
  }) => Promise<void>;
  onDelete: (id: string) => void;
  onCreateSocialPosts?: (leadMagnet: LeadMagnetResult) => void;
  onHumanize?: (leadMagnet: LeadMagnetResult) => Promise<boolean>;
  defaultAudience?: string;
  contentKind?: ContentKind;
}

const FORMAT_ICON_MAP: Record<LeadMagnetFormat, React.ComponentType<{ className?: string }>> = {
  checklist: CheckSquare,
  playbook: BookOpen,
  workbook: ClipboardList,
  cheatsheet: Zap,
  challenge: Calendar,
  templates: Layers,
};

const PRIORITY_STYLES: Record<string, string> = {
  high: 'bg-amber-50 text-amber-700 border-amber-200',
  medium: 'bg-sky-50 text-sky-700 border-sky-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};

function leadMagnetToMarkdown(lm: LeadMagnetResult): string {
  const parts: string[] = [
    `# ${lm.title}`,
    lm.subtitle ? `*${lm.subtitle}*` : '',
    '',
    `**Audience:** ${lm.targetAudience} | **Time:** ${lm.estimatedTime}`,
    '',
    lm.hook ? `> ${lm.hook}` : '',
    '',
  ];

  if (lm.checklistSections && lm.checklistSections.length > 0) {
    for (const section of lm.checklistSections) {
      parts.push(`## ${section.title}`);
      if (section.description) {
        parts.push(section.description);
      }
      parts.push('');
      for (const item of section.items) {
        const priorityTag = item.priority ? ` *(Priority: ${item.priority})*` : '';
        parts.push(`- [ ] **${item.task}**${priorityTag}`);
        if (item.detail) {
          parts.push(`  - ${item.detail}`);
        }
      }
      parts.push('');
    }
  }

  parts.push(lm.content);
  parts.push('');
  parts.push('---');
  parts.push('## Landing Page Opt-In Copy');
  parts.push(`**Headline:** ${lm.optInCopy.headline}`);
  parts.push(`**Subheadline:** ${lm.optInCopy.subheadline}`);
  if (lm.optInCopy.bulletPoints.length > 0) {
    parts.push('');
    for (const bullet of lm.optInCopy.bulletPoints) {
      parts.push(`- ${bullet}`);
    }
  }
  parts.push('');
  parts.push(`**CTA Button:** ${lm.optInCopy.ctaText}`);

  return parts.filter((line) => line !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export default function LeadMagnetView({
  leadMagnets,
  isGenerating,
  onGenerate,
  onDelete,
  onCreateSocialPosts,
  onHumanize,
  defaultAudience = '',
  contentKind = 'podcast',
}: LeadMagnetViewProps) {
  const isEvent = contentKind === 'event';
  const [selectedFormat, setSelectedFormat] = useState<LeadMagnetFormat>('checklist');
  const [targetAudience, setTargetAudience] = useState(defaultAudience);
  const [ctaGoal, setCtaGoal] = useState('');
  const [showBuilder, setShowBuilder] = useState(leadMagnets.length === 0);
  const [activeId, setActiveId] = useState<string | null>(leadMagnets[0]?.id ?? null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<'md' | 'optin' | null>(null);
  const [humanizingId, setHumanizingId] = useState<string | null>(null);
  const [humanizedId, setHumanizedId] = useState<string | null>(null);

  const activeLeadMagnet = useMemo(() => {
    if (leadMagnets.length === 0) return null;
    return leadMagnets.find((lm) => lm.id === activeId) ?? leadMagnets[0];
  }, [leadMagnets, activeId]);

  const handleCreate = async () => {
    await onGenerate({
      format: selectedFormat,
      targetAudience,
      ctaGoal,
    });
    setShowBuilder(false);
  };

  // Sync activeId when a new lead magnet is added
  React.useEffect(() => {
    if (leadMagnets.length > 0 && (!activeId || !leadMagnets.some((l) => l.id === activeId))) {
      setActiveId(leadMagnets[0].id);
    }
  }, [leadMagnets, activeId]);

  const toggleCheck = (lmId: string, itemId: string) => {
    const key = `${lmId}:${itemId}`;
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopyMarkdown = () => {
    if (!activeLeadMagnet) return;
    navigator.clipboard.writeText(leadMagnetToMarkdown(activeLeadMagnet));
    setCopiedKey('md');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCopyOptIn = () => {
    if (!activeLeadMagnet) return;
    const { headline, subheadline, bulletPoints, ctaText } = activeLeadMagnet.optInCopy;
    const text = [
      headline,
      subheadline,
      '',
      ...bulletPoints.map((b) => `• ${b}`),
      '',
      `[${ctaText}]`,
    ].join('\n');
    navigator.clipboard.writeText(text);
    setCopiedKey('optin');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleDownloadMarkdown = () => {
    if (!activeLeadMagnet) return;
    const blob = new Blob([leadMagnetToMarkdown(activeLeadMagnet)], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugifyFilename(activeLeadMagnet.title)}-${activeLeadMagnet.format}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const checklistStats = useMemo(() => {
    if (!activeLeadMagnet?.checklistSections) return null;
    let total = 0;
    let done = 0;
    for (const sec of activeLeadMagnet.checklistSections) {
      for (const item of sec.items) {
        total += 1;
        if (checkedItems[`${activeLeadMagnet.id}:${item.id}`]) {
          done += 1;
        }
      }
    }
    return { total, done, percent: total > 0 ? Math.round((done / total) * 100) : 0 };
  }, [activeLeadMagnet, checkedItems]);

  const activeOption = activeLeadMagnet
    ? LEAD_MAGNET_OPTIONS.find((o) => o.id === activeLeadMagnet.format)
    : null;

  return (
    <div className="space-y-6">
      {/* Existing Lead Magnets Switcher */}
      {leadMagnets.length > 0 && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            {leadMagnets.map((lm) => {
              const Icon = FORMAT_ICON_MAP[lm.format];
              const isSelected = !showBuilder && activeLeadMagnet?.id === lm.id;
              const opt = LEAD_MAGNET_OPTIONS.find((o) => o.id === lm.format);
              return (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => {
                    setActiveId(lm.id);
                    setShowBuilder(false);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt?.shortLabel || lm.format}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setShowBuilder((prev) => !prev)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-600 bg-brand-50 hover:bg-brand-100 border border-brand-200/60 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {showBuilder ? 'View Selected Freebie' : 'Create Another'}
          </button>
        </div>
      )}

      {/* Builder View */}
      {(showBuilder || leadMagnets.length === 0) && (
        <div className="no-print space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Create a high-value lead magnet
            </h3>
            <p className="text-sm text-slate-500 mt-0.5">
              Turn this {isEvent ? 'event session' : 'episode'} into an email-capture freebie, checklist, or flagship guide.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {LEAD_MAGNET_OPTIONS.map((option) => {
              const Icon = FORMAT_ICON_MAP[option.id];
              const isSelected = selectedFormat === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setSelectedFormat(option.id)}
                  className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'border-brand-500 bg-brand-50/70 ring-1 ring-brand-500'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`p-2 rounded-lg ${
                          isSelected
                            ? 'bg-brand-500 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-medium text-slate-500">
                        {option.badge}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{option.label}</p>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {option.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <label
                htmlFor="lm-audience"
                className="text-xs font-bold text-slate-500 uppercase"
              >
                Target Audience (Optional)
              </label>
              <input
                id="lm-audience"
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder={
                  isEvent
                    ? 'e.g. Conference attendees, webinar registrants'
                    : 'e.g. B2B founders, solo podcasters'
                }
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="lm-cta-goal"
                className="text-xs font-bold text-slate-500 uppercase"
              >
                CTA / Next Step Goal (Optional)
              </label>
              <input
                id="lm-cta-goal"
                type="text"
                value={ctaGoal}
                onChange={(e) => setCtaGoal(e.target.value)}
                placeholder="e.g. Book a strategy call, join newsletter"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleCreate}
              disabled={isGenerating}
              className={`px-5 py-2.5 rounded-xl text-sm font-bold text-white flex items-center gap-2 transition-all shadow-lg ${
                isGenerating
                  ? 'bg-slate-300 cursor-not-allowed shadow-none'
                  : 'bg-brand-600 hover:bg-brand-700 active:scale-[0.98] shadow-brand-500/20 cursor-pointer'
              }`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Building {LEAD_MAGNET_OPTIONS.find((o) => o.id === selectedFormat)?.shortLabel}...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Create {LEAD_MAGNET_OPTIONS.find((o) => o.id === selectedFormat)?.shortLabel}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Active Lead Magnet Document */}
      {!showBuilder && activeLeadMagnet && (
        <article className="print-container space-y-6">
          {/* Action Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold text-brand-600 uppercase tracking-wider">
              {activeOption?.label || activeLeadMagnet.format}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onHumanize && (
                <button
                  type="button"
                  onClick={async () => {
                    if (humanizingId) return;
                    setHumanizingId(activeLeadMagnet.id);
                    try {
                      const ok = await onHumanize(activeLeadMagnet);
                      if (ok) {
                        setHumanizedId(activeLeadMagnet.id);
                        setTimeout(() => setHumanizedId((curr) => (curr === activeLeadMagnet.id ? null : curr)), 2500);
                      }
                    } finally {
                      setHumanizingId(null);
                    }
                  }}
                  disabled={humanizingId === activeLeadMagnet.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
                  title="Rewrite stiff or AI-sounding phrasing to read more naturally"
                >
                  {humanizingId === activeLeadMagnet.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-600" />
                  ) : humanizedId === activeLeadMagnet.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-brand-600" />
                  )}
                  {humanizingId === activeLeadMagnet.id
                    ? 'Humanizing...'
                    : humanizedId === activeLeadMagnet.id
                      ? 'Humanized'
                      : 'Humanize'}
                </button>
              )}
              {onCreateSocialPosts && (
                <button
                  type="button"
                  onClick={() => onCreateSocialPosts(activeLeadMagnet)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-600 text-white rounded-lg text-xs font-semibold hover:bg-brand-700 transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Social Posts
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {copiedKey === 'md' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey === 'md' ? 'Copied' : 'Copy MD'}
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download .md
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-medium hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
              <button
                type="button"
                onClick={() => onDelete(activeLeadMagnet.id)}
                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                aria-label="Delete this lead magnet"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Lead Magnet Cover Header */}
          <div className="print-break-inside-avoid rounded-2xl bg-slate-900 text-white p-6 sm:p-8 space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <span className="font-semibold uppercase tracking-wider text-sky-300">
                Free Resource • {activeOption?.shortLabel || activeLeadMagnet.format}
              </span>
              {activeLeadMagnet.targetAudience && (
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  {activeLeadMagnet.targetAudience}
                </span>
              )}
              {activeLeadMagnet.estimatedTime && (
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {activeLeadMagnet.estimatedTime}
                </span>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold leading-tight text-white">
              {activeLeadMagnet.title}
            </h2>
            {activeLeadMagnet.subtitle && (
              <p className="text-base text-slate-200 leading-relaxed max-w-2xl">
                {activeLeadMagnet.subtitle}
              </p>
            )}
            {activeLeadMagnet.hook && (
              <p className="text-sm text-slate-300 border-l-2 border-sky-400 pl-3.5 pt-1 leading-relaxed max-w-2xl">
                {activeLeadMagnet.hook}
              </p>
            )}
          </div>

          {/* Interactive Checklist Sections */}
          {activeLeadMagnet.checklistSections && activeLeadMagnet.checklistSections.length > 0 && (
            <div className="space-y-4">
              {checklistStats && (
                <div className="no-print bg-slate-50 border border-slate-200/80 rounded-xl p-4 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                      Progress Tracker
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {checklistStats.done} of {checklistStats.total} items completed
                    </p>
                  </div>
                  <div className="flex items-center gap-3 w-40 sm:w-52">
                    <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-brand-500 transition-all duration-300"
                        style={{ width: `${checklistStats.percent}%` }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-slate-700 tabular-nums w-9 text-right">
                      {checklistStats.percent}%
                    </span>
                  </div>
                </div>
              )}

              {activeLeadMagnet.checklistSections.map((section, sIdx) => (
                <div
                  key={`${activeLeadMagnet.id}-sec-${sIdx}`}
                  className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white overflow-hidden"
                >
                  <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200/80">
                    <h3 className="text-base font-bold text-slate-900">
                      {section.title}
                    </h3>
                    {section.description && (
                      <p className="text-xs text-slate-500 mt-0.5">{section.description}</p>
                    )}
                  </div>
                  <ul className="divide-y divide-slate-100">
                    {section.items.map((item) => {
                      const isChecked = Boolean(
                        checkedItems[`${activeLeadMagnet.id}:${item.id}`],
                      );
                      return (
                        <li key={item.id}>
                          <label className="flex items-start gap-3 px-5 py-3.5 hover:bg-slate-50/70 transition-colors cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleCheck(activeLeadMagnet.id, item.id)}
                              className="mt-1 w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0"
                            />
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-sm font-medium transition-colors ${
                                    isChecked
                                      ? 'line-through text-slate-400'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {item.task}
                                </span>
                                {item.priority && (
                                  <span
                                    className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                                      PRIORITY_STYLES[item.priority] || PRIORITY_STYLES.low
                                    }`}
                                  >
                                    {item.priority}
                                  </span>
                                )}
                              </div>
                              {item.detail && (
                                <p className="text-xs text-slate-500 leading-relaxed">
                                  {item.detail}
                                </p>
                              )}
                            </div>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {/* Main Rich Markdown Content */}
          <div className="markdown-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {activeLeadMagnet.content}
            </ReactMarkdown>
          </div>

          {/* Bonus Opt-in Landing Page Copy */}
          <div className="no-print rounded-xl border border-brand-200 bg-brand-50/50 p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-brand-700">
                <Megaphone className="w-4 h-4" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  Ready-to-Use Opt-In Page Copy
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCopyOptIn}
                className="flex items-center gap-1.5 px-2.5 py-1 bg-white border border-brand-200 rounded-lg text-xs font-medium text-brand-700 hover:bg-brand-50 transition-colors cursor-pointer"
              >
                {copiedKey === 'optin' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey === 'optin' ? 'Copied' : 'Copy Opt-In'}
              </button>
            </div>
            <div className="space-y-2">
              <p className="text-base font-bold text-slate-900">
                {activeLeadMagnet.optInCopy.headline}
              </p>
              <p className="text-sm text-slate-600">
                {activeLeadMagnet.optInCopy.subheadline}
              </p>
              {activeLeadMagnet.optInCopy.bulletPoints.length > 0 && (
                <ul className="space-y-1 pt-1">
                  {activeLeadMagnet.optInCopy.bulletPoints.map((bullet, idx) => (
                    <li key={idx} className="text-xs text-slate-700 flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-brand-600 shrink-0 mt-0.5" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="inline-block px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-bold">
                  {activeLeadMagnet.optInCopy.ctaText}
                </span>
                {onCreateSocialPosts && (
                  <button
                    type="button"
                    onClick={() => onCreateSocialPosts(activeLeadMagnet)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Turn into Social Posts
                  </button>
                )}
              </div>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
