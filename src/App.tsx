/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Mic,
  FileAudio,
  FileText,
  Upload,
  Wand2,
  Copy,
  Check,
  Loader2,
  Search,
  Settings2,
  Sparkles,
  History,
  Download,
  X,
  AlertCircle,
  Trash2,
  Gift,
  Share2,
  FolderArchive,
  CalendarDays,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LEAD_MAGNET_OPTIONS,
  type BlogResult,
  type ContentKind,
  type HistoryItem,
  type InputMode,
  type LeadMagnetFormat,
  type LeadMagnetResult,
  type OutputTab,
  type PrimaryOutputMode,
  type BannerAspectRatio,
  type BannerEngine,
  type BannerStyle,
  type SocialGoalFilter,
  type SocialPlatform,
  type SocialPostItem,
} from './types/content';
import LeadMagnetView from './components/LeadMagnetView';
import SocialPostsView from './components/SocialPostsView';
import ExportProjectModal from './components/ExportProjectModal';
import { renderSocialBanner } from './utils/bannerRenderer';
import {
  MAX_AUDIO_SIZE_BYTES,
  MAX_TRANSCRIPT_FILE_BYTES,
  countWords,
  fileToBase64,
  formatFileSize,
  getAudioMimeType,
  isSupportedTranscriptFile,
  parseTranscriptFile,
  slugifyFilename,
} from './utils/transcript';

const HISTORY_STORAGE_KEY = 'podscribe_seo_history_v1';
const MAX_HISTORY_ITEMS = 15;

export default function App() {
  const [contentKind, setContentKind] = useState<ContentKind>('podcast');
  const [eventName, setEventName] = useState('');
  const [speakerNames, setSpeakerNames] = useState('');
  const [inputMode, setInputMode] = useState<InputMode>('audio');
  const [primaryOutput, setPrimaryOutput] = useState<PrimaryOutputMode>('blog');
  const [sidebarLmFormat, setSidebarLmFormat] = useState<LeadMagnetFormat>('checklist');
  const [sidebarAudience, setSidebarAudience] = useState('');

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [transcriptText, setTranscriptText] = useState('');
  const [transcriptFileName, setTranscriptFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isGeneratingLm, setIsGeneratingLm] = useState(false);
  const [isGeneratingSocial, setIsGeneratingSocial] = useState(false);
  const [isGeneratingBlogFromTranscript, setIsGeneratingBlogFromTranscript] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<BlogResult | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [preselectedLmIdForSocial, setPreselectedLmIdForSocial] = useState<string | null>(null);
  const [outputTab, setOutputTab] = useState<OutputTab>('blog');

  const [keywords, setKeywords] = useState('');
  const [tone, setTone] = useState('Professional');
  const [humanizeOnGenerate, setHumanizeOnGenerate] = useState(true);
  const [isHumanizingBlog, setIsHumanizingBlog] = useState(false);
  const [blogHumanized, setBlogHumanized] = useState(false);
  const [copied, setCopied] = useState(false);

  const [showHistory, setShowHistory] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as HistoryItem[]) : [];
    } catch {
      return [];
    }
  });

  const audioInputRef = useRef<HTMLInputElement>(null);
  const transcriptInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      // Omit large base64 banner images from localStorage so history stays within browser quota
      const serializable = history.map((item) => ({
        ...item,
        socialPosts: item.socialPosts?.map(({ bannerUrl: _omit, ...rest }) => rest),
      }));
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const validateAndSetAudio = (file: File) => {
    const mime = getAudioMimeType(file);
    if (!mime) {
      setError('Unsupported audio format. Please choose an MP3, WAV, M4A, AAC, OGG, WebM, or FLAC file.');
      return;
    }
    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      setError(`Audio file is ${formatFileSize(file.size)}. Please upload a file under 20 MB.`);
      return;
    }
    setError(null);
    setAudioFile(file);
  };

  const readAndSetTranscriptFile = async (file: File) => {
    if (!isSupportedTranscriptFile(file)) {
      setError('Unsupported transcript format. Please choose a .txt, .md, .srt, or .vtt file.');
      return;
    }
    if (file.size > MAX_TRANSCRIPT_FILE_BYTES) {
      setError(`Transcript file is ${formatFileSize(file.size)}. Please upload a file under 5 MB.`);
      return;
    }

    try {
      const raw = await file.text();
      const parsed = parseTranscriptFile(file.name, raw);
      if (!parsed || parsed.length < 20) {
        setError('That transcript file appears empty or too short. Please check the file or paste text directly.');
        return;
      }
      setError(null);
      setTranscriptText(parsed);
      setTranscriptFileName(file.name);
    } catch {
      setError('Could not read the transcript file. Please try another file or paste the text directly.');
    }
  };

  const handleAudioInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      validateAndSetAudio(file);
    }
    e.target.value = '';
  };

  const handleTranscriptInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await readAndSetTranscriptFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    if (inputMode === 'audio') {
      validateAndSetAudio(file);
    } else {
      await readAndSetTranscriptFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const buildSourcePayload = async (): Promise<{
    payload: Record<string, string>;
    sourceLabel: string;
  }> => {
    if (inputMode === 'audio' && audioFile) {
      const base64Audio = await fileToBase64(audioFile);
      const audioMimeType = getAudioMimeType(audioFile);
      return {
        payload: {
          mode: 'audio',
          audioData: base64Audio,
          audioMimeType,
        },
        sourceLabel: audioFile.name,
      };
    }

    return {
      payload: {
        mode: 'transcript',
        transcript: transcriptText.trim(),
      },
      sourceLabel:
        transcriptFileName ||
        (contentKind === 'event' && eventName.trim()
          ? eventName.trim()
          : contentKind === 'event'
            ? 'Pasted event transcript'
            : 'Pasted transcript'),
    };
  };

  const getEventPayloadFields = (kind: ContentKind, details?: { eventName?: string; speakerNames?: string }) => ({
    contentKind: kind,
    ...(kind === 'event'
      ? {
          eventName: (details?.eventName ?? eventName).trim(),
          speakerNames: (details?.speakerNames ?? speakerNames).trim(),
        }
      : {}),
  });

  const syncHistoryItem = (entryId: string, updated: BlogResult, fallbackSourceLabel?: string) => {
    setHistory((prev) => {
      const exists = prev.some((item) => item.id === entryId);
      if (exists) {
        return prev.map((item) =>
          item.id === entryId ? { ...item, ...updated } : item,
        );
      }
      const newEntry: HistoryItem = {
        ...updated,
        id: entryId,
        sourceLabel:
          fallbackSourceLabel ||
          (updated.contentKind === 'event' ? 'Event Session' : 'Podcast Episode'),
        sourceType: inputMode,
        createdAt: new Date().toISOString(),
      };
      return [newEntry, ...prev].slice(0, MAX_HISTORY_ITEMS);
    });
  };

  const canGenerate =
    !isProcessing &&
    (inputMode === 'audio' ? Boolean(audioFile) : transcriptText.trim().length >= 20);

  const handlePrimaryGenerate = async () => {
    if (!canGenerate) return;

    setIsProcessing(true);
    setError(null);

    try {
      const { payload: sourcePayload, sourceLabel } = await buildSourcePayload();
      const entryId = crypto.randomUUID();

      const currentEventDetails =
        contentKind === 'event'
          ? {
              eventName: eventName.trim() || undefined,
              speakerNames: speakerNames.trim() || undefined,
            }
          : undefined;
      const contextFields = getEventPayloadFields(contentKind, currentEventDetails);

      if (primaryOutput === 'blog') {
        const response = await fetch('/api/generate-blog', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...sourcePayload,
            ...contextFields,
            keywords,
            tone,
            humanize: humanizeOnGenerate,
          }),
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data?.error || 'Failed to generate blog post. Please try again.');
        }

        const blogResult: BlogResult = {
          title: data.title,
          content: data.content,
          metaDescription: data.metaDescription,
          suggestedKeywords: Array.isArray(data.suggestedKeywords) ? data.suggestedKeywords : [],
          transcript: data.transcript,
          contentKind,
          eventDetails: currentEventDetails,
          leadMagnets: [],
        };

        setResult(blogResult);
        setActiveHistoryId(entryId);
        setOutputTab('blog');
        syncHistoryItem(entryId, blogResult, sourceLabel);
      } else {
        const response = await fetch('/api/generate-lead-magnet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...sourcePayload,
            ...contextFields,
            format: sidebarLmFormat,
            targetAudience: sidebarAudience,
            tone,
            humanize: humanizeOnGenerate,
          }),
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data?.error || 'Failed to generate lead magnet. Please try again.');
        }

        const newFreebie: LeadMagnetResult = {
          id: crypto.randomUUID(),
          format: data.format,
          title: data.title,
          subtitle: data.subtitle,
          targetAudience: data.targetAudience,
          estimatedTime: data.estimatedTime,
          hook: data.hook,
          content: data.content,
          checklistSections: data.checklistSections,
          optInCopy: data.optInCopy,
          createdAt: new Date().toISOString(),
        };

        const wrapperResult: BlogResult = {
          title: newFreebie.title,
          content: '',
          metaDescription: newFreebie.subtitle || '',
          suggestedKeywords: [],
          transcript: data.transcript,
          contentKind,
          eventDetails: currentEventDetails,
          leadMagnets: [newFreebie],
        };

        setResult(wrapperResult);
        setActiveHistoryId(entryId);
        setOutputTab('lead-magnets');
        syncHistoryItem(entryId, wrapperResult, sourceLabel);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to process your ${contentKind === 'event' ? 'event recording' : 'podcast'}. Please try again.`,
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleGenerateLeadMagnetFromResult = async (params: {
    format: LeadMagnetFormat;
    targetAudience: string;
    ctaGoal: string;
  }) => {
    if (!result?.transcript) {
      setError('No source transcript available for this episode.');
      return;
    }

    setIsGeneratingLm(true);
    setError(null);

    try {
      const response = await fetch('/api/generate-lead-magnet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'transcript',
          transcript: result.transcript,
          ...getEventPayloadFields(result.contentKind || contentKind, result.eventDetails),
          format: params.format,
          targetAudience: params.targetAudience,
          ctaGoal: params.ctaGoal,
          tone,
          humanize: humanizeOnGenerate,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to generate lead magnet. Please try again.');
      }

      const newFreebie: LeadMagnetResult = {
        id: crypto.randomUUID(),
        format: data.format,
        title: data.title,
        subtitle: data.subtitle,
        targetAudience: data.targetAudience,
        estimatedTime: data.estimatedTime,
        hook: data.hook,
        content: data.content,
        checklistSections: data.checklistSections,
        optInCopy: data.optInCopy,
        createdAt: new Date().toISOString(),
      };

      const updated: BlogResult = {
        ...result,
        leadMagnets: [newFreebie, ...(result.leadMagnets || [])],
      };
      setResult(updated);
      if (activeHistoryId) {
        syncHistoryItem(activeHistoryId, updated);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to create the lead magnet. Please try again.',
      );
    } finally {
      setIsGeneratingLm(false);
    }
  };

  const handleGenerateBlogFromExistingTranscript = async () => {
    if (!result?.transcript) return;
    setIsGeneratingBlogFromTranscript(true);
    setError(null);

    try {
      const response = await fetch('/api/generate-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'transcript',
          transcript: result.transcript,
          ...getEventPayloadFields(result.contentKind || contentKind, result.eventDetails),
          keywords,
          tone,
          humanize: humanizeOnGenerate,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to generate blog post. Please try again.');
      }

      const updated: BlogResult = {
        ...result,
        title: data.title,
        content: data.content,
        metaDescription: data.metaDescription,
        suggestedKeywords: Array.isArray(data.suggestedKeywords) ? data.suggestedKeywords : [],
        transcript: data.transcript || result.transcript,
      };
      setResult(updated);
      if (activeHistoryId) {
        syncHistoryItem(activeHistoryId, updated);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to generate the blog post. Please try again.',
      );
    } finally {
      setIsGeneratingBlogFromTranscript(false);
    }
  };

  const handleDeleteLeadMagnet = (lmId: string) => {
    if (!result) return;
    const updated: BlogResult = {
      ...result,
      leadMagnets: (result.leadMagnets || []).filter((item) => item.id !== lmId),
    };
    setResult(updated);
    if (activeHistoryId) {
      syncHistoryItem(activeHistoryId, updated);
    }
  };

  const handleOpenSocialForLeadMagnet = (leadMagnet: LeadMagnetResult) => {
    setPreselectedLmIdForSocial(leadMagnet.id);
    setOutputTab('social');
  };

  const handleGenerateSocialPosts = async (params: {
    leadMagnet: LeadMagnetResult;
    platforms: SocialPlatform[];
    goal: SocialGoalFilter;
    episodeUrl: string;
    bookingUrl: string;
    commentKeyword: string;
    teamName: string;
  }) => {
    if (!result) return;
    setIsGeneratingSocial(true);
    setError(null);

    try {
      const response = await fetch('/api/generate-social-posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadMagnet: params.leadMagnet,
          platforms: params.platforms,
          goal: params.goal,
          episodeUrl: params.episodeUrl,
          bookingUrl: params.bookingUrl,
          commentKeyword: params.commentKeyword,
          teamName: params.teamName,
          tone,
          humanize: humanizeOnGenerate,
          episodeTranscript: result.transcript || '',
          ...getEventPayloadFields(result.contentKind || contentKind, result.eventDetails),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to generate social posts. Please try again.');
      }

      const incomingPosts: SocialPostItem[] = Array.isArray(data.posts)
        ? data.posts.map((post: Omit<SocialPostItem, 'id' | 'createdAt'>) => ({
            ...post,
            id: crypto.randomUUID(),
            leadMagnetId: params.leadMagnet.id,
            leadMagnetTitle: params.leadMagnet.title,
            createdAt: new Date().toISOString(),
          }))
        : [];

      const updated: BlogResult = {
        ...result,
        socialPosts: [...incomingPosts, ...(result.socialPosts || [])],
      };
      setResult(updated);
      if (activeHistoryId) {
        syncHistoryItem(activeHistoryId, updated);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to generate social posts. Please try again.',
      );
    } finally {
      setIsGeneratingSocial(false);
    }
  };

  const handleDeleteSocialPost = (postId: string) => {
    if (!result) return;
    const updated: BlogResult = {
      ...result,
      socialPosts: (result.socialPosts || []).filter((item) => item.id !== postId),
    };
    setResult(updated);
    if (activeHistoryId) {
      syncHistoryItem(activeHistoryId, updated);
    }
  };

  const handleHumanizeBlog = async () => {
    if (!result?.content || isHumanizingBlog) return;
    setIsHumanizingBlog(true);
    setError(null);
    try {
      const response = await fetch('/api/humanize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'blog',
          tone,
          payload: {
            title: result.title,
            content: result.content,
            metaDescription: result.metaDescription,
            suggestedKeywords: result.suggestedKeywords,
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.data?.content) {
        throw new Error(data?.error || 'Could not humanize the blog post.');
      }
      const updated: BlogResult = {
        ...result,
        title: data.data.title || result.title,
        content: data.data.content,
        metaDescription: data.data.metaDescription || result.metaDescription,
        suggestedKeywords: Array.isArray(data.data.suggestedKeywords)
          ? data.data.suggestedKeywords
          : result.suggestedKeywords,
      };
      setResult(updated);
      if (activeHistoryId) {
        syncHistoryItem(activeHistoryId, updated);
      }
      setBlogHumanized(true);
      setTimeout(() => setBlogHumanized(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not humanize the blog post.',
      );
    } finally {
      setIsHumanizingBlog(false);
    }
  };

  const handleHumanizeLeadMagnet = async (lm: LeadMagnetResult): Promise<boolean> => {
    if (!result) return false;
    setError(null);
    try {
      const response = await fetch('/api/humanize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'lead-magnet',
          tone,
          payload: {
            title: lm.title,
            subtitle: lm.subtitle,
            targetAudience: lm.targetAudience,
            estimatedTime: lm.estimatedTime,
            hook: lm.hook,
            content: lm.content,
            checklistSections: lm.checklistSections,
            optInCopy: lm.optInCopy,
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.data?.content) {
        throw new Error(data?.error || 'Could not humanize the lead magnet.');
      }
      const updatedLm: LeadMagnetResult = {
        ...lm,
        ...data.data,
        checklistSections:
          Array.isArray(data.data.checklistSections) && data.data.checklistSections.length > 0
            ? data.data.checklistSections
            : lm.checklistSections,
        optInCopy: data.data.optInCopy || lm.optInCopy,
      };
      setResult((prev) => {
        if (!prev) return prev;
        const next: BlogResult = {
          ...prev,
          leadMagnets: (prev.leadMagnets || []).map((item) =>
            item.id === lm.id ? updatedLm : item,
          ),
        };
        if (activeHistoryId) {
          syncHistoryItem(activeHistoryId, next);
        }
        return next;
      });
      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not humanize the lead magnet.',
      );
      return false;
    }
  };

  const handleHumanizeSocialPost = async (post: SocialPostItem): Promise<boolean> => {
    if (!result) return false;
    setError(null);
    try {
      const response = await fetch('/api/humanize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'social-post',
          tone,
          payload: {
            platform: post.platform,
            goal: post.goal,
            format: post.format,
            hook: post.hook,
            body: post.body,
            cta: post.cta,
            hashtags: post.hashtags,
            visualIdea: post.visualIdea,
            engagementPrompt: post.engagementPrompt,
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.data?.body) {
        throw new Error(data?.error || 'Could not humanize the social post.');
      }
      setResult((prev) => {
        if (!prev) return prev;
        const next: BlogResult = {
          ...prev,
          socialPosts: (prev.socialPosts || []).map((item) =>
            item.id === post.id
              ? {
                  ...item,
                  hook: data.data.hook || item.hook,
                  body: data.data.body || item.body,
                  cta: data.data.cta || item.cta,
                  engagementPrompt: data.data.engagementPrompt || item.engagementPrompt,
                  visualIdea: data.data.visualIdea || item.visualIdea,
                }
              : item,
          ),
        };
        if (activeHistoryId) {
          syncHistoryItem(activeHistoryId, next);
        }
        return next;
      });
      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not humanize the social post.',
      );
      return false;
    }
  };

  const handleGenerateBanner = async (params: {
    post: SocialPostItem;
    style: BannerStyle;
    aspectRatio: BannerAspectRatio;
    teamName: string;
    engine?: BannerEngine;
    variant?: number;
  }): Promise<{ ok: boolean; error?: string; status?: number }> => {
    setError(null);
    const engine: BannerEngine = params.engine || 'canvas';
    const nextVariant = params.variant ?? 0;

    if (engine === 'canvas') {
      try {
        const imageUrl = await renderSocialBanner({
          hook: params.post.hook,
          headline: params.post.leadMagnetTitle || params.post.hook || result?.title || '',
          platform: params.post.platform,
          goal: params.post.goal,
          style: params.style,
          aspectRatio: params.aspectRatio,
          teamName: params.teamName,
          contentKind: result?.contentKind || contentKind,
          variant: nextVariant,
        });

        setResult((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            socialPosts: (prev.socialPosts || []).map((item) =>
              item.id === params.post.id
                ? {
                    ...item,
                    bannerUrl: imageUrl,
                    bannerAspectRatio: params.aspectRatio,
                    bannerStyle: params.style,
                    bannerSource: 'canvas',
                    bannerVariant: nextVariant,
                  }
                : item,
            ),
          };
        });
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not create the banner design in this browser.';
        setError(message);
        return { ok: false, error: message };
      }
    }

    try {
      const response = await fetch('/api/generate-social-banner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hook: params.post.hook,
          leadMagnetTitle: params.post.leadMagnetTitle || result?.title || '',
          visualIdea: params.post.visualIdea,
          platform: params.post.platform,
          goal: params.post.goal,
          style: params.style,
          aspectRatio: params.aspectRatio,
          teamName: params.teamName,
          contentKind: result?.contentKind || contentKind,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.imageUrl) {
        const message =
          data?.error || 'Failed to generate social banner. Please try again.';
        setError(message);
        return { ok: false, error: message, status: response.status };
      }

      // Use functional update so batch generation never clobbers sibling banners
      setResult((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          socialPosts: (prev.socialPosts || []).map((item) =>
            item.id === params.post.id
              ? {
                  ...item,
                  bannerUrl: data.imageUrl,
                  bannerAspectRatio: data.aspectRatio || params.aspectRatio,
                  bannerStyle: data.style || params.style,
                  bannerSource: 'ai',
                }
              : item,
          ),
        };
      });
      return { ok: true };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to generate the social banner. Please try again.';
      setError(message);
      return { ok: false, error: message };
    }
  };

  const handleDeleteBanner = (postId: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        socialPosts: (prev.socialPosts || []).map((item) =>
          item.id === postId
            ? {
                ...item,
                bannerUrl: undefined,
                bannerAspectRatio: undefined,
                bannerStyle: undefined,
              }
            : item,
        ),
      };
    });
  };

  const getExportMarkdown = () => {
    if (!result) return '';
    const keywordsLine = result.suggestedKeywords.length
      ? `\n**Target Keywords:** ${result.suggestedKeywords.join(', ')}`
      : '';
    return `# ${result.title}\n\n${result.content}\n\n---\n**Meta Description:** ${result.metaDescription}${keywordsLine}\n`;
  };

  const copyContent = () => {
    if (!result) return;
    const textToCopy =
      outputTab === 'transcript' && result.transcript
        ? result.transcript
        : getExportMarkdown();
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadMarkdown = () => {
    if (!result) return;
    const blob = new Blob([getExportMarkdown()], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugifyFilename(result.title)}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const loadHistoryItem = (item: HistoryItem) => {
    const itemKind: ContentKind = item.contentKind || 'podcast';
    setResult({
      title: item.title,
      content: item.content,
      metaDescription: item.metaDescription,
      suggestedKeywords: item.suggestedKeywords,
      transcript: item.transcript,
      contentKind: itemKind,
      eventDetails: item.eventDetails,
      leadMagnets: item.leadMagnets || [],
      socialPosts: item.socialPosts || [],
    });
    setContentKind(itemKind);
    setEventName(item.eventDetails?.eventName || '');
    setSpeakerNames(item.eventDetails?.speakerNames || '');
    setActiveHistoryId(item.id);
    setPreselectedLmIdForSocial(null);
    setOutputTab(item.content ? 'blog' : 'lead-magnets');
    setError(null);
    setShowHistory(false);
  };

  const deleteHistoryItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setHistory((prev) => prev.filter((item) => item.id !== id));
    if (activeHistoryId === id) {
      setActiveHistoryId(null);
    }
  };

  const wordCount = countWords(transcriptText);
  const metaLength = result?.metaDescription?.length ?? 0;
  const hasBlogContent = Boolean(result?.content?.trim());
  const leadMagnetCount = result?.leadMagnets?.length ?? 0;
  const socialPostCount = result?.socialPosts?.length ?? 0;
  const activeKind: ContentKind = result?.contentKind || contentKind;
  const isEventSelected = contentKind === 'event';
  const isEventResult = activeKind === 'event';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header */}
      <header className="no-print bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-2.5">
          <div className="bg-brand-500 p-2 rounded-lg">
            <Mic className="text-white w-5 h-5" />
          </div>
          <span className="text-xl font-bold tracking-tight text-slate-900">Content Studio</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowExport(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Export project files and hosting guide"
          >
            <FolderArchive className="w-4 h-4" />
            <span className="hidden sm:inline">Export App</span>
          </button>
          <button
            onClick={() => setShowHistory(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Open generation history"
          >
            <History className="w-4 h-4" />
            <span className="hidden sm:inline">History</span>
            {history.length > 0 && (
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                ({history.length})
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start print-container">
        {/* Left Column: Controls */}
        <div className="no-print lg:col-span-4 space-y-6">
          <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
              {inputMode === 'audio' ? (
                <FileAudio className="w-4 h-4" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              1. Source Content
            </h2>

            {/* Podcast vs Event Selector */}
            <div className="space-y-2.5">
              <div
                role="tablist"
                aria-label="Content type"
                className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={contentKind === 'podcast'}
                  onClick={() => setContentKind('podcast')}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    contentKind === 'podcast'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  Podcast
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={contentKind === 'event'}
                  onClick={() => setContentKind('event')}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    contentKind === 'event'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  Event / Webinar
                </button>
              </div>

              {isEventSelected && (
                <div className="grid grid-cols-1 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="space-y-1">
                    <label
                      htmlFor="event-name-input"
                      className="text-[11px] font-bold text-slate-500 uppercase"
                    >
                      Event / Session Name (Optional)
                    </label>
                    <input
                      id="event-name-input"
                      type="text"
                      value={eventName}
                      onChange={(e) => setEventName(e.target.value)}
                      placeholder="e.g. Q4 Growth Summit Keynote"
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="event-speakers-input"
                      className="text-[11px] font-bold text-slate-500 uppercase"
                    >
                      Speakers / Panelists (Optional)
                    </label>
                    <input
                      id="event-speakers-input"
                      type="text"
                      value={speakerNames}
                      onChange={(e) => setSpeakerNames(e.target.value)}
                      placeholder="e.g. Maya Patel, David Chen"
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Input source type"
              className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'audio'}
                onClick={() => {
                  setInputMode('audio');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  inputMode === 'audio'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <FileAudio className="w-3.5 h-3.5" />
                Audio File
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'transcript'}
                onClick={() => {
                  setInputMode('transcript');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  inputMode === 'transcript'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Transcript
              </button>
            </div>

            {inputMode === 'audio' ? (
              <div
                onClick={() => !audioFile && audioInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                className={`border-2 border-dashed rounded-xl p-6 text-center transition-all ${
                  isDragging
                    ? 'border-brand-500 bg-brand-50'
                    : audioFile
                      ? 'border-brand-500/60 bg-brand-50/50'
                      : 'border-slate-200 hover:border-brand-400 hover:bg-slate-50 cursor-pointer'
                }`}
              >
                <input
                  type="file"
                  ref={audioInputRef}
                  onChange={handleAudioInputChange}
                  accept=".mp3,.wav,.m4a,.aac,.ogg,.webm,.flac,audio/*"
                  className="hidden"
                />
                {audioFile ? (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2 text-left bg-white p-3 rounded-lg border border-slate-200">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileAudio className="w-6 h-6 text-brand-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {audioFile.name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {formatFileSize(audioFile.size)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAudioFile(null);
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                        aria-label="Remove audio file"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                    >
                      Replace audio file
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 py-2">
                    <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mx-auto">
                      <Upload className="w-5 h-5 text-slate-500" />
                    </div>
                    <p className="text-sm font-medium text-slate-700">
                      Drop audio here or click to upload
                    </p>
                    <p className="text-xs text-slate-400">
                      MP3, WAV, M4A, AAC, OGG, FLAC up to 20 MB
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  onClick={() => transcriptInputRef.current?.click()}
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  className={`border-2 border-dashed rounded-xl px-4 py-4 text-center cursor-pointer transition-all ${
                    isDragging
                      ? 'border-brand-500 bg-brand-50'
                      : 'border-slate-200 hover:border-brand-400 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="file"
                    ref={transcriptInputRef}
                    onChange={handleTranscriptInputChange}
                    accept=".txt,.md,.srt,.vtt,text/plain,text/markdown,text/vtt"
                    className="hidden"
                  />
                  <div className="flex items-center justify-center gap-2 text-sm font-medium text-slate-700">
                    <Upload className="w-4 h-4 text-slate-500" />
                    <span>Upload transcript file</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    .TXT, .MD, .SRT, or .VTT up to 5 MB
                  </p>
                </div>

                {transcriptFileName && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 bg-brand-50 border border-brand-100 rounded-lg text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                      <span className="font-medium text-slate-800 truncate">
                        {transcriptFileName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTranscriptFileName(null);
                        setTranscriptText('');
                      }}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Remove transcript file"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="transcript-textarea"
                      className="text-xs font-bold text-slate-500 uppercase"
                    >
                      Or paste transcript
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 tabular-nums">
                        {wordCount.toLocaleString()} {wordCount === 1 ? 'word' : 'words'}
                      </span>
                      {transcriptText && (
                        <button
                          type="button"
                          onClick={() => {
                            setTranscriptText('');
                            setTranscriptFileName(null);
                          }}
                          className="text-xs font-medium text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    id="transcript-textarea"
                    value={transcriptText}
                    onChange={(e) => {
                      setTranscriptText(e.target.value);
                      if (transcriptFileName && !e.target.value.trim()) {
                        setTranscriptFileName(null);
                      }
                    }}
                    placeholder={
                      isEventSelected
                        ? 'Paste your event, webinar, keynote, or panel transcript here...'
                        : 'Paste your podcast transcript here...'
                    }
                    rows={6}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all resize-y"
                  />
                </div>
              </div>
            )}
          </section>

          <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <Settings2 className="w-4 h-4" />
              2. Output & Settings
            </h2>

            {/* Primary Output Switcher */}
            <div
              role="tablist"
              aria-label="Output format"
              className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={primaryOutput === 'blog'}
                onClick={() => setPrimaryOutput('blog')}
                className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  primaryOutput === 'blog'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                SEO Blog
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={primaryOutput === 'lead-magnet'}
                onClick={() => setPrimaryOutput('lead-magnet')}
                className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  primaryOutput === 'lead-magnet'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                Lead Magnet
              </button>
            </div>

            {primaryOutput === 'blog' ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="target-keywords"
                  className="text-xs font-bold text-slate-500 uppercase"
                >
                  Target Keywords
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    id="target-keywords"
                    type="text"
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                    placeholder="e.g. digital marketing, saas tips"
                    className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="freebie-format"
                    className="text-xs font-bold text-slate-500 uppercase"
                  >
                    Freebie Type
                  </label>
                  <select
                    id="freebie-format"
                    value={sidebarLmFormat}
                    onChange={(e) => setSidebarLmFormat(e.target.value as LeadMagnetFormat)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                  >
                    {LEAD_MAGNET_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="sidebar-audience"
                    className="text-xs font-bold text-slate-500 uppercase"
                  >
                    Target Audience (Optional)
                  </label>
                  <input
                    id="sidebar-audience"
                    type="text"
                    value={sidebarAudience}
                    onChange={(e) => setSidebarAudience(e.target.value)}
                    placeholder="e.g. SaaS founders, coaches"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="content-tone"
                className="text-xs font-bold text-slate-500 uppercase"
              >
                Content Tone
              </label>
              <select
                id="content-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
              >
                <option>Professional</option>
                <option>Conversational</option>
                <option>Educational</option>
                <option>Witty & Humorous</option>
                <option>Inspirational</option>
              </select>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer hover:bg-slate-100/70 transition-colors">
              <input
                type="checkbox"
                checked={humanizeOnGenerate}
                onChange={(e) => setHumanizeOnGenerate(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0"
              />
              <div className="space-y-0.5">
                <span className="block text-xs font-semibold text-slate-800">
                  Auto-humanize output
                </span>
                <span className="block text-[11px] text-slate-500 leading-snug">
                  Runs a second edit pass to strip robotic phrasing, cliches, and stiff transitions.
                </span>
              </div>
            </label>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              onClick={handlePrimaryGenerate}
              disabled={!canGenerate}
              className={`w-full py-3 rounded-xl font-bold text-white flex items-center justify-center gap-2 transition-all shadow-lg ${
                !canGenerate
                  ? 'bg-slate-300 cursor-not-allowed shadow-none'
                  : 'bg-brand-600 hover:bg-brand-700 active:scale-[0.98] shadow-brand-500/20 cursor-pointer'
              }`}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  {inputMode === 'audio' ? 'Transcribing & Crafting...' : 'Crafting Content...'}
                </>
              ) : primaryOutput === 'blog' ? (
                <>
                  <Wand2 className="w-5 h-5" />
                  Generate Blog Post
                </>
              ) : (
                <>
                  <Gift className="w-5 h-5" />
                  Generate {LEAD_MAGNET_OPTIONS.find((o) => o.id === sidebarLmFormat)?.shortLabel}
                </>
              )}
            </button>
          </section>
        </div>

        {/* Right Column: Result */}
        <div className="lg:col-span-8 print-container">
          <AnimatePresence mode="wait">
            {!result && !isProcessing ? (
              <motion.div
                key="empty"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className="min-h-[460px] bg-white rounded-2xl border border-slate-200 border-dashed flex flex-col items-center justify-center text-center p-12"
              >
                <div className="w-16 h-16 bg-brand-50 rounded-2xl flex items-center justify-center mb-5">
                  <Sparkles className="w-8 h-8 text-brand-500" />
                </div>
                <h1 className="text-2xl font-bold text-slate-900 mb-2">
                  Turn podcasts & events into SEO blogs & lead magnets
                </h1>
                <p className="text-slate-500 max-w-md text-sm leading-relaxed">
                  Upload audio or a transcript (.txt, .md, .srt, .vtt) from a podcast, webinar,
                  keynote, panel, or conference session to generate SEO articles, lead magnets,
                  social posts, and banners.
                </p>
              </motion.div>
            ) : isProcessing ? (
              <motion.div
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="min-h-[460px] bg-white rounded-2xl border border-slate-200 flex flex-col items-center justify-center p-12"
              >
                <div className="relative">
                  <div className="w-20 h-20 border-4 border-brand-100 border-t-brand-500 rounded-full animate-spin" />
                  {primaryOutput === 'lead-magnet' ? (
                    <Gift className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 text-brand-500" />
                  ) : inputMode === 'audio' ? (
                    <Mic className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 text-brand-500" />
                  ) : (
                    <FileText className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 text-brand-500" />
                  )}
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-7 mb-2">
                  {primaryOutput === 'lead-magnet'
                    ? 'Designing your lead magnet...'
                    : inputMode === 'audio'
                      ? 'Transcribing audio & drafting article...'
                      : 'Structuring transcript & optimizing SEO...'}
                </h2>
                <p className="text-slate-500 text-center text-sm max-w-sm">
                  {primaryOutput === 'lead-magnet'
                    ? `Extracting frameworks, actionable steps, and opt-in page copy from your ${isEventSelected ? 'event session' : 'episode'}.`
                    : inputMode === 'audio'
                      ? 'Transcribing the recording and writing your formatted, SEO-optimized blog post.'
                      : 'Extracting key themes, headings, and search keywords from your transcript.'}
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="result"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col print-container"
              >
                <div className="no-print px-6 sm:px-8 py-5 border-b border-slate-100 bg-slate-50/60 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-semibold text-brand-600 uppercase tracking-wider">
                        {isEventResult ? 'Event • ' : ''}
                        {outputTab === 'lead-magnets'
                          ? 'Lead Magnet Studio'
                          : outputTab === 'social'
                            ? 'Social Post Studio'
                            : outputTab === 'transcript'
                              ? 'Source Transcript'
                              : isEventResult
                                ? 'Event Recap & SEO Post'
                                : 'SEO Blog Post'}
                      </p>
                      <h1 className="text-2xl font-bold text-slate-900 leading-snug">
                        {result?.title}
                      </h1>
                    </div>

                    {outputTab !== 'lead-magnets' && outputTab !== 'social' && (hasBlogContent || outputTab === 'transcript') && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {outputTab === 'blog' && hasBlogContent && (
                          <button
                            type="button"
                            onClick={handleHumanizeBlog}
                            disabled={isHumanizingBlog}
                            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-all shadow-sm cursor-pointer disabled:opacity-60"
                            title="Rewrite stiff or AI-sounding phrasing in this post"
                          >
                            {isHumanizingBlog ? (
                              <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                            ) : blogHumanized ? (
                              <Check className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Sparkles className="w-4 h-4 text-brand-600" />
                            )}
                            <span>
                              {isHumanizingBlog
                                ? 'Humanizing...'
                                : blogHumanized
                                  ? 'Humanized'
                                  : 'Humanize'}
                            </span>
                          </button>
                        )}
                        <button
                          onClick={copyContent}
                          className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-all shadow-sm cursor-pointer"
                        >
                          {copied ? (
                            <Check className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                          {copied ? 'Copied' : outputTab === 'transcript' ? 'Copy Text' : 'Copy MD'}
                        </button>
                        {outputTab === 'blog' && (
                          <button
                            onClick={downloadMarkdown}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 border border-slate-900 rounded-lg text-sm font-medium text-white hover:bg-slate-800 transition-all shadow-sm cursor-pointer"
                            aria-label="Download blog post as Markdown"
                          >
                            <Download className="w-4 h-4" />
                            <span className="hidden sm:inline">Download</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Result Tabs */}
                  <div className="flex items-center gap-6 border-t border-slate-200/70 pt-3 -mb-5 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setOutputTab('blog')}
                      className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                        outputTab === 'blog'
                          ? 'border-brand-600 text-brand-600'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      SEO Blog Post
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutputTab('lead-magnets')}
                      className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        outputTab === 'lead-magnets'
                          ? 'border-brand-600 text-brand-600'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>Lead Magnets</span>
                      {leadMagnetCount > 0 && (
                        <span className="text-xs font-semibold text-slate-400 tabular-nums">
                          ({leadMagnetCount})
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutputTab('social')}
                      className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        outputTab === 'social'
                          ? 'border-brand-600 text-brand-600'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Social Posts</span>
                      {socialPostCount > 0 && (
                        <span className="text-xs font-semibold text-slate-400 tabular-nums">
                          ({socialPostCount})
                        </span>
                      )}
                    </button>
                    {result?.transcript && (
                      <button
                        type="button"
                        onClick={() => setOutputTab('transcript')}
                        className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                          outputTab === 'transcript'
                            ? 'border-brand-600 text-brand-600'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Transcript
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-6 sm:p-8 print-container">
                  {outputTab === 'blog' && (
                    hasBlogContent ? (
                      <>
                        {/* SEO Metadata Card */}
                        <div className="mb-8 p-4 bg-slate-50 rounded-xl border border-slate-200/80 grid grid-cols-1 md:grid-cols-2 gap-5">
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                                Meta Description
                              </h3>
                              <span
                                className={`text-xs font-medium tabular-nums ${
                                  metaLength >= 140 && metaLength <= 165
                                    ? 'text-emerald-600'
                                    : 'text-slate-400'
                                }`}
                              >
                                {metaLength} chars
                              </span>
                            </div>
                            <p className="text-sm text-slate-600 leading-relaxed">
                              {result?.metaDescription}
                            </p>
                          </div>
                          <div>
                            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                              Suggested Keywords
                            </h3>
                            <div className="flex flex-wrap gap-1.5">
                              {result?.suggestedKeywords.map((kw, i) => (
                                <span
                                  key={i}
                                  className="text-xs bg-white border border-slate-200 px-2.5 py-1 rounded-md text-slate-600"
                                >
                                  {kw}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="markdown-body">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {result?.content || ''}
                          </ReactMarkdown>
                        </div>

                        {/* Subtle CTA to turn this blog/episode into a lead magnet */}
                        <div className="mt-10 p-5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              Want to capture emails from this post?
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Create a checklist, deep-dive playbook, workbook, or swipe file straight from this {isEventResult ? 'event session' : 'episode'}.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setOutputTab('lead-magnets')}
                            className="shrink-0 flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Gift className="w-3.5 h-3.5" />
                            Create Freebie
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="py-16 text-center space-y-4">
                        <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mx-auto">
                          <Wand2 className="w-5 h-5 text-slate-500" />
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-base font-bold text-slate-900">
                            No blog post generated yet
                          </h3>
                          <p className="text-sm text-slate-500 max-w-sm mx-auto">
                            You started with a lead magnet. Generate a matching SEO blog post from the same transcript with one click.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleGenerateBlogFromExistingTranscript}
                          disabled={isGeneratingBlogFromTranscript}
                          className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white transition-all shadow-lg ${
                            isGeneratingBlogFromTranscript
                              ? 'bg-slate-300 cursor-not-allowed shadow-none'
                              : 'bg-brand-600 hover:bg-brand-700 cursor-pointer shadow-brand-500/20'
                          }`}
                        >
                          {isGeneratingBlogFromTranscript ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Writing SEO Blog Post...
                            </>
                          ) : (
                            <>
                              <Wand2 className="w-4 h-4" />
                              Generate SEO Blog Post
                            </>
                          )}
                        </button>
                      </div>
                    )
                  )}

                  {outputTab === 'lead-magnets' && (
                    <LeadMagnetView
                      leadMagnets={result?.leadMagnets || []}
                      isGenerating={isGeneratingLm}
                      onGenerate={handleGenerateLeadMagnetFromResult}
                      onDelete={handleDeleteLeadMagnet}
                      onCreateSocialPosts={handleOpenSocialForLeadMagnet}
                      onHumanize={handleHumanizeLeadMagnet}
                      defaultAudience={sidebarAudience}
                      contentKind={activeKind}
                    />
                  )}

                  {outputTab === 'social' && (
                    <SocialPostsView
                      leadMagnets={result?.leadMagnets || []}
                      socialPosts={result?.socialPosts || []}
                      preselectedLeadMagnetId={preselectedLmIdForSocial}
                      isGenerating={isGeneratingSocial}
                      onGenerate={handleGenerateSocialPosts}
                      onGenerateBanner={handleGenerateBanner}
                      onDeleteBanner={handleDeleteBanner}
                      onDeletePost={handleDeleteSocialPost}
                      onHumanizePost={handleHumanizeSocialPost}
                      onGoToLeadMagnets={() => setOutputTab('lead-magnets')}
                      episodeTitle={result?.title}
                      contentKind={activeKind}
                    />
                  )}

                  {outputTab === 'transcript' && result?.transcript && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                          Source Transcript
                        </h3>
                        <span className="text-xs text-slate-400 tabular-nums">
                          {countWords(result.transcript).toLocaleString()} words
                        </span>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-5 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap font-sans">
                        {result.transcript}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* History Drawer */}
      <AnimatePresence>
        {showHistory && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowHistory(false)}
              className="no-print fixed inset-0 bg-slate-900/30 z-30"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="no-print fixed top-0 right-0 bottom-0 w-full max-w-md bg-white shadow-2xl border-l border-slate-200 z-40 flex flex-col"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-600" />
                  <h2 className="text-base font-bold text-slate-900">Recent Sessions</h2>
                </div>
                <button
                  onClick={() => setShowHistory(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  aria-label="Close history"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {history.length === 0 ? (
                  <div className="py-16 text-center text-sm text-slate-400">
                    Your generated blog posts and lead magnets will appear here.
                  </div>
                ) : (
                  history.map((item) => {
                    const lmCount = item.leadMagnets?.length ?? 0;
                    const spCount = item.socialPosts?.length ?? 0;
                    return (
                      <div
                        key={item.id}
                        onClick={() => loadHistoryItem(item)}
                        className="group p-4 rounded-xl border border-slate-200 hover:border-brand-400 hover:bg-brand-50/30 transition-all cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 line-clamp-2">
                            {item.title}
                          </p>
                          <button
                            type="button"
                            onClick={(e) => deleteHistoryItem(item.id, e)}
                            className="p-1 text-slate-300 hover:text-red-500 transition-colors cursor-pointer shrink-0"
                            aria-label="Delete history item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-2 text-xs text-slate-500">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {item.contentKind === 'event' ? (
                              <CalendarDays className="w-3.5 h-3.5 shrink-0 text-brand-600" />
                            ) : item.sourceType === 'audio' ? (
                              <FileAudio className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                            )}
                            {item.contentKind === 'event' && (
                              <span className="shrink-0 font-semibold text-brand-600">Event</span>
                            )}
                            <span className="truncate">{item.sourceLabel}</span>
                          </div>
                          <div className="shrink-0 flex items-center gap-2.5">
                            {lmCount > 0 && (
                              <span className="flex items-center gap-1 text-brand-600 font-medium">
                                <Gift className="w-3 h-3" />
                                {lmCount}
                              </span>
                            )}
                            {spCount > 0 && (
                              <span className="flex items-center gap-1 text-emerald-600 font-medium">
                                <Share2 className="w-3 h-3" />
                                {spCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <ExportProjectModal open={showExport} onClose={() => setShowExport(false)} />

      <footer className="no-print py-6 text-center text-slate-400 text-xs border-t border-slate-200 bg-white">
        Content Studio • Podcasts, Events & Lead Magnets
      </footer>
    </div>
  );
}
