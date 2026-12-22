import "dotenv/config";
import express from "express";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
  "audio/ogg",
  "audio/webm",
  "audio/flac",
  "audio/x-flac",
]);

const MIME_ALIAS_MAP: Record<string, string> = {
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/x-m4a": "audio/m4a",
  "audio/mp3": "audio/mpeg",
  "audio/x-flac": "audio/flac",
};

const MAX_AUDIO_BASE64_LENGTH = 29_000_000; // ~21MB binary
const MAX_TRANSCRIPT_CHARS = 500_000;

const ALLOWED_TONES = new Set([
  "Professional",
  "Conversational",
  "Educational",
  "Witty & Humorous",
  "Inspirational",
]);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface BlogGenerationResult {
  title: string;
  content: string;
  metaDescription: string;
  suggestedKeywords: string[];
}

function getFriendlyApiError(error: unknown): { status: number; message: string } {
  const err = error as { status?: number; code?: number; message?: string };
  const rawMessage = err?.message || "";
  const status = err?.status || err?.code || 500;

  if (
    status === 403 ||
    rawMessage.includes("PERMISSION_DENIED") ||
    rawMessage.includes("API_KEY_INVALID") ||
    !process.env.GEMINI_API_KEY
  ) {
    return {
      status: 403,
      message:
        "Unable to access the Gemini API. Please check your API key in Settings > Secrets.",
    };
  }

  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    const isFreeTierZeroLimit =
      rawMessage.includes("limit: 0") ||
      rawMessage.toLowerCase().includes("free tier");
    return {
      status: 429,
      message: isFreeTierZeroLimit
        ? "Image design generation requires a billing-enabled (paid) Gemini API key. Your current key is on the Free Tier with zero quota for image generation. Please select a paid API key in Settings > Secrets and try again."
        : "API rate limit or quota exceeded. Please try again in a moment or check your billing-enabled API key in Settings > Secrets.",
    };
  }

  if (status === 413 || rawMessage.toLowerCase().includes("too large")) {
    return {
      status: 413,
      message: "The uploaded file is too large. Please keep audio files under 20MB.",
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message:
      rawMessage && rawMessage.length < 240
        ? rawMessage
        : "Failed to generate the blog post. Please try again.",
  };
}

type LeadMagnetFormat =
  | "checklist"
  | "playbook"
  | "workbook"
  | "cheatsheet"
  | "challenge"
  | "templates";

const LEAD_MAGNET_PROMPTS: Record<
  LeadMagnetFormat,
  { name: string; instructions: string; includeChecklistSections: boolean }
> = {
  checklist: {
    name: "Actionable Implementation Checklist",
    instructions:
      "Design a practical step-by-step checklist grouped into logical phases based only on steps and actions actually discussed in the transcript (typically 3 to 6 phases; do not invent extra phases or filler steps just to hit a count). Populate `checklistSections` with concrete, verb-led tasks, brief execution hints grounded in the transcript, and priority levels ('high', 'medium', or 'low'). Also write a short introductory overview with 2 to 3 verbatim speaker quotes and a 'Common Mistakes Mentioned' section in `content` (Markdown) only if mistakes were discussed in the transcript.",
    includeChecklistSections: true,
  },
  playbook: {
    name: "Comprehensive Deep-Dive Playbook / eBook Guide",
    instructions:
      "Write a substantial lead-magnet playbook in `content` (Markdown) drawn strictly from the transcript. Include: Executive Summary, Why This Matters (using only reasons stated in the transcript), dedicated chapter sections (H2/H3) covering the methods and examples actually shared by the speaker, step-by-step workflows only for processes described in the source, 2 to 3 verbatim quotes from the guest keeping their exact phrasing, and a FAQ / Common Questions section using questions or objections raised in the transcript. Do NOT invent unmentioned steps, extra claims, or a time-based roadmap promise.",
    includeChecklistSections: false,
  },
  workbook: {
    name: "Interactive Self-Audit & Implementation Workbook",
    instructions:
      "Create a hands-on workbook in `content` (Markdown) grounded strictly in the transcript. Include: How to Use This Workbook, a Diagnostic Self-Audit Scorecard (Markdown table with 1-5 rating prompts tied strictly to criteria mentioned in the transcript), themed Workshop Modules covering the topics actually discussed (each with concise notes, reflection questions, 2 to 3 verbatim quotes across the workbook, and fill-in-the-blank prompt lines like `> **Your Answer:** _______________`), plus a Final Action Commitment block. Include a short Quick-Start Prep checklist in `checklistSections` using only actions supported by the transcript.",
    includeChecklistSections: true,
  },
  cheatsheet: {
    name: "High-Density Cheat Sheet & Quick Reference Card",
    instructions:
      "Produce a scannable cheat sheet in `content` (Markdown) drawn strictly from the transcript. Use structured Markdown tables, crisp bulleted frameworks, a 'Do This vs. Avoid This' comparison table (only items supported by the source), rules of thumb stated by the speaker, 2 to 3 verbatim guest quotes, and a concise Reference Glossary/Key Terms summary.",
    includeChecklistSections: false,
  },
  challenge: {
    name: "7-Day Guided Action Challenge",
    instructions:
      "Build a 7-Day Action Challenge in `content` (Markdown) that sequences ONLY the practices, habits, and steps explicitly discussed in the transcript across Day 1 through Day 7 (split multi-part transcript ideas cleanly; do NOT invent new outside tactics or promise specific results within 7 days). Each day includes: Daily Theme, Action Steps drawn from the transcript, and a Daily Check. Include 2 to 3 verbatim speaker quotes. Also populate `checklistSections` with one section summarizing the 7 daily milestones.",
    includeChecklistSections: true,
  },
  templates: {
    name: "Copy-Ready Swipe File & Templates Pack",
    instructions:
      "Create a plug-and-play swipe file in `content` (Markdown) based strictly on the ideas, scripts, and advice actually in the transcript. Include only as many ready-to-use templates, scripts, or fill-in-the-blank prompts as the transcript genuinely supports (aim for 4 to 8, never padding with invented tactics), each formatted inside a clear blockquote or fenced text block with `[BRACKETED PLACEHOLDERS]` and a short 'When to use it' note. Preserve 2 to 3 verbatim guest quotes where relevant.",
    includeChecklistSections: false,
  },
};

const STRICT_GROUNDING_RULE =
  "Strict grounding rule: Use ONLY facts, claims, numbers, examples, recommendations, and steps that actually appear in or are directly supported by the transcript. NEVER invent outside statistics, bonus steps, unmentioned tools, extra frameworks, or fabricated claims. If the transcript mentions 3 steps, write 3 steps instead of padding with invented ones.";

const VERBATIM_QUOTES_RULE =
  "Verbatim guest quotes rule: Include 2 to 3 verbatim quotes lifted directly from the guest or speaker in the transcript, preserving their exact wording and natural phrasing inside double quotation marks or Markdown blockquotes (`> \"...\"`). Attribute each quote to the speaker when known. NEVER paraphrase, polish, or rewrite text inside quotation marks, and NEVER invent quotes.";

const HEADLINE_RULE =
  "Headline and title rule: Write titles and headlines from what actually happened or what the speaker specifically described, decided, challenged, or discovered in the transcript. NEVER use time-based promises or countdown hooks (no 'in 10 minutes', 'in 15 minutes', 'in 7 days', 'in 30 days', 'in under an hour', 'this week', 'overnight', 'fast-track', or 'before Friday').";

const BANNED_CONSTRUCTIONS_RULE =
  "Banned stock constructions (strict): NEVER use \"wasn't the issue\", \"isn't the issue\", \"wasn't the problem\", \"isn't the problem\", \"X wasn't the real problem, Y was\", \"In short\", \"The short version\", \"Put simply\", \"The bottom line\", \"Here's the thing\", \"Here's the catch\", \"The truth is\", \"And that's the point\", \"At the end of the day\", \"It's not just X, it's Y\", \"Whether you're A or B\", \"From X to Y\", \"Let's dive in\", \"Without further ado\", \"In today's fast-paced world\", \"It is worth noting\", \"At its core\", \"When it comes to\", \"Needless to say\", \"In conclusion\", or \"To sum up\". Do NOT end paragraphs, sections, or posts with aphorism closers, punchy slogan fragments, or fortune-cookie one-liners (examples to avoid: \"Because clarity beats cleverness.\", \"Action beats perfection.\", \"That's where the magic happens.\", \"Small steps lead to big wins.\"). End with a concrete detail, direct takeaway, or plain next step instead.";

const ADJECTIVE_CAP_RULE =
  "Repeated adjective cap: Do NOT use the same descriptive adjective more than 2 times across the entire piece (and never twice in the same paragraph). Especially watch overused words like 'practical', 'clear', 'simple', 'real', 'strong', 'actionable', 'honest', 'quiet', 'sharp', 'key', 'specific', 'effective', 'proven', 'exact', and 'concrete'. Drop filler adjectives or use plain nouns and verbs instead.";

const HUMAN_WRITING_RULE = `Human writing style rules (strict): NEVER use em-dashes (—) or en-dashes (–) anywhere. Use periods, commas, colons, parentheses, or short separate sentences instead. For numeric ranges write '1 to 5' or '1-5'. Write like a thoughtful human speaking directly to a peer. Avoid AI-sounding words and filler ('delve', 'unlock', 'game-changer', 'navigate', 'elevate', 'leverage', 'tapestry', 'seamless', 'crucial', 'harness', 'testament', 'supercharge', 'robust', 'pivotal', 'holistic', 'empower', 'streamline', 'transformative', 'utilize', 'foster'). Mix short and medium sentences naturally, and keep paragraphs easy to read. ${BANNED_CONSTRUCTIONS_RULE} ${ADJECTIVE_CAP_RULE}`;

function cleanLongDashes(text: string): string {
  return text
    // Numeric ranges like 1–5 or 150–160 -> 1-5, 150-160
    .replace(/(\d)[ \t]*[—–][ \t]*(\d)/g, "$1-$2")
    // Long dash right at the end of a line
    .replace(/[ \t]*[—–]+[ \t]*$/gm, "")
    // Long dash right after punctuation (keeps newlines intact)
    .replace(/([.!?,;:])[ \t]*[—–]+[ \t]*/g, "$1 ")
    // Spaced or unspaced em/en dashes between words -> ", " (keeps newlines intact)
    .replace(/[ \t]*[—–]+[ \t]*/g, ", ")
    // Clean accidental double punctuation created by replacement
    .replace(/,[ \t]*([.!?,;:])/g, "$1")
    .replace(/:[ \t]*,/g, ":")
    .replace(/[ \t]{2,}/g, (match, offset, full) => {
      // Preserve intentional indentation at the start of a line
      const prevChar = offset > 0 ? full[offset - 1] : "\n";
      return prevChar === "\n" ? match : " ";
    });
}

function sanitizeNoLongDashes<T>(value: T): T {
  if (typeof value === "string") {
    return cleanLongDashes(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeNoLongDashes(item)) as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeNoLongDashes(v);
    }
    return out as T;
  }
  return value;
}

const HUMANIZE_SYSTEM_INSTRUCTION = `You are a blunt, seasoned human editor doing a final humanize pass on draft marketing and editorial copy.
Your job is to rewrite stiff, predictable, AI-sounding phrasing so it reads like a real practitioner wrote it naturally, without losing structure, formatting, quotes, or factual fidelity.

What to remove and fix:
- Corporate buzzwords and AI cliches: delve, unlock, game-changer, elevate, leverage, navigate, landscape, tapestry, seamless, crucial, pivotal, harness, testament, supercharge, robust, holistic, synergy, realm, embark, ever-evolving, foster, utilize, empower, streamline, cutting-edge, transformative, actionable insights.
- Stock constructions (MUST remove): "wasn't the issue", "isn't the issue", "wasn't the problem", "isn't the problem", "X wasn't the real problem, Y was", "In short", "The short version", "Put simply", "The bottom line", "Here's the thing", "Here's the catch", "The truth is", "And that's the point", "At the end of the day", "In today's fast-paced world", "In this guide, we will explore", "Let's dive in", "Without further ado", "It is worth noting that", "It is important to remember", "At its core", "When it comes to", "Needless to say", "In conclusion", "To sum up", "It's not just X, it's Y", "Whether you're A or B", "From X to Y", excessive rule-of-three padding, fake enthusiasm ("Exciting news!", "Ready to take things to the next level?").
- Aphorism closers: remove pithy slogan endings, mic-drop fragments, or fortune-cookie one-liners at the end of paragraphs, sections, or posts. End cleanly on a factual detail, concrete takeaway, or plain next step.
- Repeated adjectives: cap any single descriptive adjective at 2 uses across the entire piece (and never twice in the same paragraph). Remove filler adjectives like repeated uses of 'practical', 'clear', 'simple', 'real', 'strong', 'actionable', 'honest', 'quiet', 'sharp', 'key', 'specific', 'effective', 'proven', or 'exact'.
- Time-based headline promises: if any title or headline promises results in a timeframe (like 'in 15 minutes', 'in 7 days', 'in 30 days', 'in under an hour', 'this week', 'overnight'), rewrite it strictly from what actually happened or what the speaker specifically covered.
- Stiff transitions: replace "Furthermore", "Moreover", "Additionally", "Consequently" with natural flow or start the next sentence directly.
- Punctuation: NEVER use em-dashes or en-dashes. Use periods, commas, colons, parentheses, or short separate sentences. For numeric ranges use '1 to 5' or '1-5'.

What to strictly preserve (CRITICAL):
- Preserve ALL line breaks and blank lines (\\n and \\n\\n) and ALL Markdown formatting exactly: keep H2/H3 headings ('## ', '### ') on their own lines with a blank line before and after, keep bullet/numbered list items on separate lines, keep Markdown tables row-by-row with newline separators, keep blockquotes ('> ') on separate lines, keep bold/italic markers, horizontal rules ('---'), and fenced code blocks intact. Never collapse paragraphs or list items into a single line or block of text.
- Preserve every verbatim quote word for word inside quotation marks or blockquotes ('> "..."'). NEVER paraphrase, smooth out, or alter phrasing inside quotation marks.
- Preserve every fact, number, speaker name, example, URL, placeholder like [Full Episode Link], CTA intent, and hashtag format.
- Do NOT add any new claims, statistics, examples, or steps that were not already in the input draft.
- Use natural contractions (you'll, don't, it's, we've) where they fit the requested tone.
- Return valid JSON matching the exact input schema with no extra wrapper keys or commentary.`;

function restoreMarkdownSpacing(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    // Ensure headings dragged inline start cleanly on a new paragraph
    .replace(/([^\n#])\s+(#{2,4}\s+)/g, "$1\n\n$2")
    // Ensure horizontal rules start cleanly on their own line
    .replace(/([^\n])\s+(---)\s+/g, "$1\n\n$2\n\n")
    // Ensure blockquotes dragged inline after sentence punctuation break onto a new line
    .replace(/([.!?])\s+(>\s)/g, "$1\n\n$2")
    // Ensure bullet items dragged inline right after a colon break onto a new line
    .replace(/(:)\s+(-\s+\*\*)/g, "$1\n\n$2")
    // Collapse accidental triple+ blank lines back to a clean paragraph break
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeHumanizedMarkdown<T>(value: T): T {
  if (!value || typeof value !== "object") return value;
  const out = { ...(value as Record<string, unknown>) };
  if (typeof out.content === "string") {
    out.content = restoreMarkdownSpacing(out.content);
  }
  if (typeof out.body === "string") {
    out.body = out.body.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  if (Array.isArray(out.posts)) {
    out.posts = out.posts.map((post) => normalizeHumanizedMarkdown(post));
  }
  return out as T;
}

async function runHumanizePass<T extends object>(
  kind: "blog" | "lead-magnet" | "social-post" | "social-posts",
  payload: T,
  tone: string,
  schema: Record<string, unknown>,
): Promise<T> {
  const kindLabel =
    kind === "blog"
      ? "SEO blog article"
      : kind === "lead-magnet"
        ? "lead magnet (including opt-in copy and checklist items if present)"
        : kind === "social-post"
          ? "single social media post"
          : "list of social media posts";

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: HUMANIZE_SYSTEM_INSTRUCTION,
    input: `Humanize this ${kindLabel}. Keep the requested tone (${tone}). Do not cut substance, do not add new claims or steps, preserve every verbatim quote unchanged, and keep ALL Markdown syntax and newline breaks (\\n and \\n\\n) intact in every field. Strip stock constructions ("wasn't the issue", "In short", aphorism closers), cap repeated adjectives at 2 uses, replace any time-based headline promise with what actually happened, and remove all long dashes.

Input JSON:
${JSON.stringify(payload, null, 2)}`,
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema,
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error("Humanize pass returned empty output.");
  }
  const rewritten = parseJsonObject<T>(raw);
  return normalizeHumanizedMarkdown(sanitizeNoLongDashes(rewritten));
}

const BLOG_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    title: {
      type: "string",
      description:
        "Concrete SEO-friendly H1 title describing what actually happened or was discussed in the transcript (50-65 characters ideal). No time-based promises.",
    },
    content: {
      type: "string",
      description:
        "Complete blog post body in Markdown with H2/H3 headings, bullet lists, bold emphasis, key takeaways, and a call to action. Do not include the H1 title.",
    },
    metaDescription: {
      type: "string",
      description: "Concise 150-160 character SEO meta description.",
    },
    suggestedKeywords: {
      type: "array",
      items: { type: "string" },
      description: "5 to 8 relevant target and long-tail SEO keywords.",
    },
  },
  required: ["title", "content", "metaDescription", "suggestedKeywords"],
};

const SOCIAL_POST_ITEM_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    platform: {
      type: "string",
      enum: ["linkedin", "instagram", "x", "facebook", "youtube"],
    },
    goal: {
      type: "string",
      enum: ["engagement", "episode", "meeting"],
    },
    format: {
      type: "string",
      description:
        "Native format label, e.g. 'Thought Leadership Post', '5-Slide Carousel Caption', 'X Thread', 'Diagnostic Poll', 'Short/Video Teaser'.",
    },
    hook: {
      type: "string",
      description: "First 1-2 lines grounded in what actually happened or was said in the transcript. No time-based promises or stock openers.",
    },
    body: {
      type: "string",
      description:
        "Full publish-ready body copy with clean line breaks and real value extracted from the lead magnet. For X threads, number tweets like 1/ ... 2/ ...",
    },
    cta: {
      type: "string",
      description:
        "Clear conversion CTA matching the goal (comment keyword, watch full episode or replay, or book analysis meeting with the Ekwa team).",
    },
    hashtags: {
      type: "array",
      items: { type: "string" },
      description: "3 to 5 relevant hashtags without overly generic spam tags.",
    },
    visualIdea: {
      type: "string",
      description:
        "Concrete creative/carousel/video clip direction so the team can pair the post with a strong visual.",
    },
    engagementPrompt: {
      type: "string",
      description:
        "Ready-to-post pinned first comment (either sparking debate or cleanly sharing the episode/booking link).",
    },
  },
  required: [
    "platform",
    "goal",
    "format",
    "hook",
    "body",
    "cta",
    "hashtags",
    "visualIdea",
    "engagementPrompt",
  ],
};

function parseJsonObject<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  return JSON.parse(cleaned) as T;
}

type ContentKind = "podcast" | "event";

function normalizeContentKind(raw: unknown): ContentKind {
  return raw === "event" ? "event" : "podcast";
}

function buildSourceContextHeader(
  contentKind: ContentKind,
  body: Record<string, unknown>,
): string {
  if (contentKind !== "event") {
    return "";
  }
  const eventName =
    typeof body.eventName === "string" ? body.eventName.trim().slice(0, 160) : "";
  const speakerNames =
    typeof body.speakerNames === "string"
      ? body.speakerNames.trim().slice(0, 240)
      : "";
  const lines: string[] = [];
  if (eventName) lines.push(`Event / Session Name: ${eventName}`);
  if (speakerNames) lines.push(`Speakers / Panelists: ${speakerNames}`);
  return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

async function resolveTranscriptFromRequest(
  body: Record<string, unknown>,
  contentKind: ContentKind = "podcast",
): Promise<
  | { ok: true; transcript: string }
  | { ok: false; status: number; error: string }
> {
  const { mode, audioData, audioMimeType, transcript } = body;

  if (mode === "transcript") {
    if (typeof transcript !== "string" || transcript.trim().length < 20) {
      return {
        ok: false,
        status: 400,
        error: "Please provide a transcript with at least a few sentences.",
      };
    }
    if (transcript.length > MAX_TRANSCRIPT_CHARS) {
      return {
        ok: false,
        status: 413,
        error: "Transcript is too long. Please keep it under 500,000 characters.",
      };
    }
    return { ok: true, transcript: transcript.trim() };
  }

  if (mode === "audio") {
    if (typeof audioData !== "string" || audioData.trim().length === 0) {
      return { ok: false, status: 400, error: "Please upload an audio file." };
    }
    if (audioData.length > MAX_AUDIO_BASE64_LENGTH) {
      return { ok: false, status: 413, error: "Audio file exceeds the 20MB limit." };
    }

    const rawMime =
      typeof audioMimeType === "string"
        ? audioMimeType.split(";")[0].trim().toLowerCase()
        : "";
    if (!ALLOWED_AUDIO_MIMES.has(rawMime)) {
      return {
        ok: false,
        status: 400,
        error:
          "Unsupported audio format. Please upload MP3, WAV, M4A, AAC, OGG, WebM, or FLAC.",
      };
    }
    const normalizedMime = MIME_ALIAS_MAP[rawMime] || rawMime;

    const transcribeInstruction =
      contentKind === "event"
        ? "Transcribe this event recording (talk, keynote, panel, webinar, workshop, or Q&A) accurately with clear speaker turns, audience questions when audible, and readable paragraph breaks."
        : "Transcribe this podcast audio accurately with clear speaker turns and readable paragraph breaks.";

    const transcription = await audioAi.interactions.create({
      model: "gemini-3.5-transcribe",
      input: [
        {
          type: "audio",
          data: audioData,
          mime_type: normalizedMime,
        },
        {
          type: "text",
          text: transcribeInstruction,
        },
      ],
      store: false,
    });

    const finalTranscript = transcription.output_text?.trim() || "";
    if (!finalTranscript) {
      return {
        ok: false,
        status: 502,
        error:
          "Could not detect speech in the uploaded audio. Try a clearer recording or upload a transcript instead.",
      };
    }
    return { ok: true, transcript: finalTranscript };
  }

  return {
    ok: false,
    status: 400,
    error: "Invalid input mode. Choose audio or transcript.",
  };
}

function parseBlogResponse(rawText: string): BlogGenerationResult {
  const parsed = parseJsonObject<Partial<BlogGenerationResult>>(rawText);
  if (!parsed.title || !parsed.content || !parsed.metaDescription) {
    throw new Error("Model returned an incomplete blog structure.");
  }

  return {
    title: String(parsed.title).trim(),
    content: String(parsed.content).trim(),
    metaDescription: String(parsed.metaDescription).trim(),
    suggestedKeywords: Array.isArray(parsed.suggestedKeywords)
      ? parsed.suggestedKeywords.map((k) => String(k).trim()).filter(Boolean)
      : [],
  };
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: "35mb" }));

  app.post("/api/generate-blog", async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const contentKind = normalizeContentKind(body.contentKind);
      const resolved = await resolveTranscriptFromRequest(body, contentKind);
      if ("error" in resolved) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }

      const finalTranscript = resolved.transcript;
      const safeTone =
        typeof body.tone === "string" && ALLOWED_TONES.has(body.tone)
          ? body.tone
          : "Professional";
      const safeKeywords =
        typeof body.keywords === "string" ? body.keywords.trim().slice(0, 400) : "";
      const eventContext = buildSourceContextHeader(contentKind, body);
      const sourceNoun =
        contentKind === "event"
          ? "event session (webinar, conference talk, keynote, panel, or workshop)"
          : "podcast";
      const eventExtraRules =
        contentKind === "event"
          ? " Attribute key insights to the named speakers or panelists when clear, highlight memorable Q&A takeaways if present, and frame the recap so both attendees and people who missed the live session get immediate value."
          : "";

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: `You are an experienced SEO strategist and editorial writer. Turn ${sourceNoun} transcripts into clear, useful, search-friendly blog articles.${eventExtraRules} ${STRICT_GROUNDING_RULE} ${VERBATIM_QUOTES_RULE} ${HEADLINE_RULE} Write clean Markdown starting directly with the intro (do not repeat the H1 title inside the content body). Use clear H2 and H3 headings, concise paragraphs separated by blank lines, scannable bullet lists, a Key Takeaways section based strictly on the transcript, and a direct conclusion with a call to action (no aphorism closer). Integrate keywords naturally without stuffing. Keep the metaDescription between 150 and 160 characters. ${HUMAN_WRITING_RULE}`,
        input: `Transform the following ${contentKind === "event" ? "event" : "podcast"} transcript into an SEO-optimized blog post.

${eventContext}Target Keywords: ${safeKeywords || "Extract the strongest primary and secondary keywords from the transcript"}
Desired Tone: ${safeTone}

Transcript:
"""
${finalTranscript}
"""`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: {
                type: "string",
                description:
                  "Concrete SEO-friendly H1 title describing what actually happened or was discussed in the transcript (50-65 characters ideal). No time-based promises.",
              },
              content: {
                type: "string",
                description:
                  "Complete blog post body in Markdown with H2/H3 headings, bullet lists, bold emphasis, key takeaways, and a call to action. Do not include the H1 title.",
              },
              metaDescription: {
                type: "string",
                description: "Concise 150-160 character SEO meta description.",
              },
              suggestedKeywords: {
                type: "array",
                items: { type: "string" },
                description: "5 to 8 relevant target and long-tail SEO keywords.",
              },
            },
            required: ["title", "content", "metaDescription", "suggestedKeywords"],
          },
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({
          error: "The AI did not return any blog content. Please try again.",
        });
        return;
      }

      let blog = sanitizeNoLongDashes(parseBlogResponse(rawOutput));
      const shouldHumanize = body.humanize !== false;
      let humanized = false;
      if (shouldHumanize) {
        try {
          const polished = await runHumanizePass("blog", blog, safeTone, BLOG_JSON_SCHEMA);
          if (polished.title && polished.content && polished.metaDescription) {
            blog = {
              title: String(polished.title).trim(),
              content: String(polished.content).trim(),
              metaDescription: String(polished.metaDescription).trim(),
              suggestedKeywords: Array.isArray(polished.suggestedKeywords)
                ? polished.suggestedKeywords.map((k) => String(k).trim()).filter(Boolean)
                : blog.suggestedKeywords,
            };
            humanized = true;
          }
        } catch (humanizeErr) {
          console.warn("Auto-humanize skipped for /api/generate-blog:", humanizeErr);
        }
      }
      res.json({
        ...blog,
        humanized,
        transcript: finalTranscript,
      });
    } catch (error) {
      console.error("Error in /api/generate-blog:", error);
      const { status, message } = getFriendlyApiError(error);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/generate-lead-magnet", async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const format = body.format as LeadMagnetFormat;

      if (!format || !(format in LEAD_MAGNET_PROMPTS)) {
        res.status(400).json({
          error: "Invalid lead magnet format selected.",
        });
        return;
      }

      const contentKind = normalizeContentKind(body.contentKind);
      const resolved = await resolveTranscriptFromRequest(body, contentKind);
      if ("error" in resolved) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }

      const spec = LEAD_MAGNET_PROMPTS[format];
      const safeTone =
        typeof body.tone === "string" && ALLOWED_TONES.has(body.tone)
          ? body.tone
          : "Professional";
      const safeAudience =
        typeof body.targetAudience === "string"
          ? body.targetAudience.trim().slice(0, 240)
          : "";
      const safeCtaGoal =
        typeof body.ctaGoal === "string"
          ? body.ctaGoal.trim().slice(0, 240)
          : "";
      const eventContext = buildSourceContextHeader(contentKind, body);
      const sourceLabel =
        contentKind === "event"
          ? "event session (webinar, conference talk, keynote, panel, or workshop)"
          : "podcast";

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: `You are a sharp conversion strategist and digital product writer who builds useful lead magnets (freebies) from ${sourceLabel} content. Your resources feel genuinely substantial, never fluffy or generic. ${STRICT_GROUNDING_RULE} ${VERBATIM_QUOTES_RULE} ${HEADLINE_RULE} Write crisp, scannable Markdown with blank lines between every heading, paragraph, list, table, and blockquote, without repeating the title as an H1 inside content. ${HUMAN_WRITING_RULE}`,
        input: `Create a high-value **${spec.name}** lead magnet from the following ${contentKind === "event" ? "event" : "podcast"} transcript.

${eventContext}Format Guidelines:
${spec.instructions}

Desired Tone: ${safeTone}
Target Audience: ${safeAudience || "Infer the ideal reader or attendee from the transcript"}
Offer / CTA Goal: ${safeCtaGoal || "Drive email sign-ups and move readers to take the next step"}

Transcript:
"""
${resolved.transcript}
"""`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: {
                type: "string",
                description:
                  "Concrete lead magnet title based on what was actually covered in the transcript. No time-based promises.",
              },
              subtitle: {
                type: "string",
                description: "Clear one-sentence promise explaining the outcome.",
              },
              targetAudience: {
                type: "string",
                description: "Short label naming who this resource is built for.",
              },
              estimatedTime: {
                type: "string",
                description: "Estimated read or completion time (e.g. '15 min action guide').",
              },
              hook: {
                type: "string",
                description: "Punchy 1-2 sentence intro hook explaining why to use this right now.",
              },
              content: {
                type: "string",
                description:
                  "Rich, well-formatted Markdown body using H2/H3 headings, tables, blockquotes, and lists. Do not include the H1 title.",
              },
              checklistSections: {
                type: "array",
                description: spec.includeChecklistSections
                  ? "Grouped interactive checklist phases with actionable items."
                  : "Optional empty array for non-checklist formats.",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    description: { type: "string" },
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          task: { type: "string" },
                          detail: { type: "string" },
                          priority: {
                            type: "string",
                            enum: ["high", "medium", "low"],
                          },
                        },
                        required: ["task"],
                      },
                    },
                  },
                  required: ["title", "items"],
                },
              },
              optInCopy: {
                type: "object",
                description: "Landing page opt-in copy to promote this freebie.",
                properties: {
                  headline: { type: "string" },
                  subheadline: { type: "string" },
                  bulletPoints: {
                    type: "array",
                    items: { type: "string" },
                    description: "3 to 5 punchy benefit bullets for the signup form.",
                  },
                  ctaText: {
                    type: "string",
                    description: "High-converting button text (e.g. 'Send Me the Free Playbook').",
                  },
                },
                required: ["headline", "subheadline", "bulletPoints", "ctaText"],
              },
            },
            required: [
              "title",
              "subtitle",
              "targetAudience",
              "estimatedTime",
              "hook",
              "content",
              "optInCopy",
            ],
          },
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({
          error: "The AI did not return any lead magnet content. Please try again.",
        });
        return;
      }

      const parsed = parseJsonObject<{
        title?: string;
        subtitle?: string;
        targetAudience?: string;
        estimatedTime?: string;
        hook?: string;
        content?: string;
        checklistSections?: Array<{
          title: string;
          description?: string;
          items: Array<{
            task: string;
            detail?: string;
            priority?: "high" | "medium" | "low";
          }>;
        }>;
        optInCopy?: {
          headline: string;
          subheadline: string;
          bulletPoints: string[];
          ctaText: string;
        };
      }>(rawOutput);

      if (!parsed.title || !parsed.content || !parsed.optInCopy) {
        throw new Error("Model returned an incomplete lead magnet structure.");
      }

      const normalizedSections = Array.isArray(parsed.checklistSections)
        ? parsed.checklistSections
            .filter((s) => s && s.title && Array.isArray(s.items) && s.items.length > 0)
            .map((section, sIdx) => ({
              title: String(section.title).trim(),
              description: section.description ? String(section.description).trim() : undefined,
              items: section.items
                .filter((item) => item && item.task)
                .map((item, iIdx) => ({
                  id: `s${sIdx}-i${iIdx}`,
                  task: String(item.task).trim(),
                  detail: item.detail ? String(item.detail).trim() : undefined,
                  priority:
                    item.priority === "high" ||
                    item.priority === "medium" ||
                    item.priority === "low"
                      ? item.priority
                      : undefined,
                })),
            }))
        : undefined;

      let leadMagnetPayload = sanitizeNoLongDashes({
        title: String(parsed.title).trim(),
        subtitle: String(parsed.subtitle || "").trim(),
        targetAudience: String(parsed.targetAudience || "").trim(),
        estimatedTime: String(parsed.estimatedTime || "").trim(),
        hook: String(parsed.hook || "").trim(),
        content: String(parsed.content).trim(),
        checklistSections:
          normalizedSections && normalizedSections.length > 0
            ? normalizedSections
            : undefined,
        optInCopy: {
          headline: String(parsed.optInCopy.headline || parsed.title).trim(),
          subheadline: String(parsed.optInCopy.subheadline || parsed.subtitle || "").trim(),
          bulletPoints: Array.isArray(parsed.optInCopy.bulletPoints)
            ? parsed.optInCopy.bulletPoints.map((b) => String(b).trim()).filter(Boolean)
            : [],
          ctaText: String(parsed.optInCopy.ctaText || "Download Free Resource").trim(),
        },
      });

      const shouldHumanize = body.humanize !== false;
      let humanized = false;
      if (shouldHumanize) {
        try {
          const lmHumanizeSchema: Record<string, unknown> = {
            type: "object",
            properties: {
              title: { type: "string" },
              subtitle: { type: "string" },
              targetAudience: { type: "string" },
              estimatedTime: { type: "string" },
              hook: { type: "string" },
              content: { type: "string" },
              checklistSections: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    description: { type: "string" },
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          id: { type: "string" },
                          task: { type: "string" },
                          detail: { type: "string" },
                          priority: { type: "string", enum: ["high", "medium", "low"] },
                        },
                        required: ["id", "task"],
                      },
                    },
                  },
                  required: ["title", "items"],
                },
              },
              optInCopy: {
                type: "object",
                properties: {
                  headline: { type: "string" },
                  subheadline: { type: "string" },
                  bulletPoints: { type: "array", items: { type: "string" } },
                  ctaText: { type: "string" },
                },
                required: ["headline", "subheadline", "bulletPoints", "ctaText"],
              },
            },
            required: ["title", "subtitle", "targetAudience", "estimatedTime", "hook", "content", "optInCopy"],
          };
          const polished = await runHumanizePass(
            "lead-magnet",
            leadMagnetPayload,
            safeTone,
            lmHumanizeSchema,
          );
          if (polished.title && polished.content && polished.optInCopy) {
            leadMagnetPayload = {
              ...leadMagnetPayload,
              ...polished,
              checklistSections:
                Array.isArray(polished.checklistSections) && polished.checklistSections.length > 0
                  ? polished.checklistSections
                  : leadMagnetPayload.checklistSections,
            };
            humanized = true;
          }
        } catch (humanizeErr) {
          console.warn("Auto-humanize skipped for /api/generate-lead-magnet:", humanizeErr);
        }
      }

      res.json({
        format,
        ...leadMagnetPayload,
        humanized,
        transcript: resolved.transcript,
      });
    } catch (error) {
      console.error("Error in /api/generate-lead-magnet:", error);
      const { status, message } = getFriendlyApiError(error);
      res.status(status).json({ error: message });
    }
  });

  const ALLOWED_SOCIAL_PLATFORMS = new Set([
    "linkedin",
    "instagram",
    "x",
    "facebook",
    "youtube",
  ]);
  const ALLOWED_SOCIAL_GOALS = new Set([
    "balanced",
    "engagement",
    "episode",
    "meeting",
  ]);
  const PLATFORM_LABELS: Record<string, string> = {
    linkedin: "LinkedIn",
    instagram: "Instagram",
    x: "X (Twitter)",
    facebook: "Facebook",
    youtube: "YouTube Community / Short description",
  };

  app.post("/api/generate-social-posts", async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawLeadMagnet = body.leadMagnet as Record<string, unknown> | undefined;

      if (!rawLeadMagnet || typeof rawLeadMagnet.title !== "string") {
        res.status(400).json({
          error: "Please select a lead magnet to turn into social posts.",
        });
        return;
      }

      const rawPlatforms = Array.isArray(body.platforms)
        ? body.platforms.filter(
            (p): p is string => typeof p === "string" && ALLOWED_SOCIAL_PLATFORMS.has(p),
          )
        : [];
      const selectedPlatforms =
        rawPlatforms.length > 0
          ? Array.from(new Set(rawPlatforms))
          : ["linkedin", "instagram", "x", "facebook", "youtube"];

      const safeGoal =
        typeof body.goal === "string" && ALLOWED_SOCIAL_GOALS.has(body.goal)
          ? body.goal
          : "balanced";

      const safeTone =
        typeof body.tone === "string" && ALLOWED_TONES.has(body.tone)
          ? body.tone
          : "Professional";

      const safeTeamName =
        typeof body.teamName === "string" && body.teamName.trim()
          ? body.teamName.trim().slice(0, 80)
          : "Ekwa team";

      const safeEpisodeUrl =
        typeof body.episodeUrl === "string" ? body.episodeUrl.trim().slice(0, 400) : "";
      const safeBookingUrl =
        typeof body.bookingUrl === "string" ? body.bookingUrl.trim().slice(0, 400) : "";
      const safeCommentKeyword =
        typeof body.commentKeyword === "string"
          ? body.commentKeyword.trim().slice(0, 40).toUpperCase()
          : "";

      const lmTitle = String(rawLeadMagnet.title || "").trim().slice(0, 240);
      const lmSubtitle = String(rawLeadMagnet.subtitle || "").trim().slice(0, 400);
      const lmFormat = String(rawLeadMagnet.format || "resource").trim().slice(0, 60);
      const lmAudience = String(rawLeadMagnet.targetAudience || "").trim().slice(0, 240);
      const lmContent = String(rawLeadMagnet.content || "").trim().slice(0, 14_000);
      const checklistSummary = Array.isArray(rawLeadMagnet.checklistSections)
        ? rawLeadMagnet.checklistSections
            .slice(0, 6)
            .map((sec: { title?: string; items?: Array<{ task?: string }> }) => {
              const items = Array.isArray(sec?.items)
                ? sec.items
                    .slice(0, 6)
                    .map((i) => `- ${String(i?.task || "").trim()}`)
                    .join("\n")
                : "";
              return `### ${String(sec?.title || "").trim()}\n${items}`;
            })
            .join("\n\n")
            .slice(0, 4_000)
        : "";

      const episodeExcerpt =
        typeof body.episodeTranscript === "string"
          ? body.episodeTranscript.trim().slice(0, 5_000)
          : "";
      const contentKind = normalizeContentKind(body.contentKind);
      const isEvent = contentKind === "event";
      const eventContext = buildSourceContextHeader(contentKind, body);
      const watchTarget = isEvent ? "full event replay/recording" : "full podcast episode";
      const watchPlaceholder = isEvent ? "[Full Event Replay Link]" : "[Full Episode Link]";

      const goalGuidance =
        safeGoal === "balanced"
          ? `Create a balanced full-funnel mix across the requested platforms covering ALL THREE conversion goals:
- "engagement": spark comments, saves, and replies (include a comment-keyword CTA if provided, or ask a specific question).
- "episode": build curiosity from a key insight and drive viewers to watch the ${watchTarget}.
- "meeting": position the freebie as a diagnostic starting point and invite readers to book a meeting with the ${safeTeamName} for further personalized analysis.
Include at least 1 post for each platform, and aim for 6 to 8 high-impact posts total spanning all 3 goals evenly.`
          : safeGoal === "engagement"
            ? `Every post must have goal "engagement" and focus on generating comments, saves, debates, shares, and freebie DM requests. Create at least 1 distinct post per requested platform (minimum 4 posts total).`
            : safeGoal === "episode"
              ? `Every post must have goal "episode" and tease a compelling insight, story, speaker takeaway, or open loop from the lead magnet that pushes people to watch the ${watchTarget}. Create at least 1 distinct post per requested platform (minimum 4 posts total).`
              : `Every post must have goal "meeting" and frame the lead magnet findings as a high-stakes diagnostic opportunity, inviting qualified prospects to book a strategy/analysis meeting with the ${safeTeamName} for deeper personalized review. Create at least 1 distinct post per requested platform (minimum 4 posts total).`;

      const linkGuidance = [
        safeEpisodeUrl
          ? `${isEvent ? "Full Event Replay URL" : "Full Episode URL"}: ${safeEpisodeUrl} (use this exact URL in episode-goal CTAs or pinned comments)`
          : `${isEvent ? "Full Event Replay URL" : "Full Episode URL"}: not provided (write "${watchPlaceholder}" where a link belongs. Do NOT invent fake URLs)`,
        safeBookingUrl
          ? `Meeting Booking URL: ${safeBookingUrl} (use this exact URL in meeting-goal CTAs or pinned comments)`
          : `Meeting Booking URL: not provided (write "[Book a Meeting with ${safeTeamName}]" where a link belongs. Do NOT invent fake URLs)`,
        safeCommentKeyword
          ? `Comment DM Keyword: "${safeCommentKeyword}" (use this exact keyword in engagement posts inviting people to comment for the freebie)`
          : `Comment DM Keyword: choose a short, relevant uppercase word from the lead magnet title (e.g., CHECKLIST, GUIDE, AUDIT) if using a comment-for-freebie CTA.`,
      ].join("\n");

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction: `You are a seasoned social media strategist and copywriter supporting the ${safeTeamName}. You turn ${isEvent ? "event" : "podcast"} lead magnets into grounded, platform-native social posts that read like a real person wrote them, never pushy or robotic, while driving three outcomes: (1) genuine engagement and comments, (2) watching the ${watchTarget}, and (3) booking further analysis meetings with the ${safeTeamName}. ${STRICT_GROUNDING_RULE} Across the set of posts, include 2 to 3 verbatim quotes lifted from the guest/speaker in the source transcript or lead magnet and keep their exact phrasing inside quotation marks (do not invent quotes). ${HEADLINE_RULE} Never fabricate stats or URLs. Skip excessive emojis. Adapt formatting natively to each platform (short natural paragraphs with blank lines for LinkedIn, carousel or visual cue for Instagram, crisp thread pacing for X, conversational prompt for Facebook, viewer-retention teaser for YouTube). ${HUMAN_WRITING_RULE}`,
        input: `Turn the following lead magnet into ready-to-publish social media posts.

${eventContext}Target Platforms: ${selectedPlatforms.map((p) => PLATFORM_LABELS[p] || p).join(", ")}
Tone: ${safeTone}

Goal Instructions:
${goalGuidance}

Links & Trigger Keywords:
${linkGuidance}

Lead Magnet Summary:
- Title: ${lmTitle}
- Format: ${lmFormat}
- Subtitle: ${lmSubtitle}
- Target Audience: ${lmAudience || "Infer from content"}

${checklistSummary ? `Checklist Highlights:\n${checklistSummary}\n\n` : ""}Lead Magnet Content:
"""
${lmContent}
"""

${episodeExcerpt ? `Additional ${isEvent ? "Event" : "Podcast"} Context:\n"""\n${episodeExcerpt}\n"""` : ""}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              posts: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    platform: {
                      type: "string",
                      enum: ["linkedin", "instagram", "x", "facebook", "youtube"],
                    },
                    goal: {
                      type: "string",
                      enum: ["engagement", "episode", "meeting"],
                    },
                    format: {
                      type: "string",
                      description:
                        "Native format label, e.g. 'Thought Leadership Post', '5-Slide Carousel Caption', 'X Thread', 'Diagnostic Poll', 'Short/Video Teaser'.",
                    },
                    hook: {
                      type: "string",
                      description: "First 1-2 lines grounded in what actually happened or was said in the transcript. No time-based promises or stock openers.",
                    },
                    body: {
                      type: "string",
                      description:
                        "Full publish-ready body copy with clean line breaks and real value extracted from the lead magnet. For X threads, number tweets like 1/ ... 2/ ...",
                    },
                    cta: {
                      type: "string",
                      description:
                        "Clear conversion CTA matching the goal (comment keyword, watch full episode, or book analysis meeting with the Ekwa team).",
                    },
                    hashtags: {
                      type: "array",
                      items: { type: "string" },
                      description: "3 to 5 relevant hashtags without overly generic spam tags.",
                    },
                    visualIdea: {
                      type: "string",
                      description:
                        "Concrete creative/carousel/video clip direction so the team can pair the post with a strong visual.",
                    },
                    engagementPrompt: {
                      type: "string",
                      description:
                        "Ready-to-post pinned first comment (either sparking debate or cleanly sharing the episode/booking link).",
                    },
                  },
                  required: [
                    "platform",
                    "goal",
                    "format",
                    "hook",
                    "body",
                    "cta",
                    "hashtags",
                    "visualIdea",
                    "engagementPrompt",
                  ],
                },
              },
            },
            required: ["posts"],
          },
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({
          error: "The AI did not return any social posts. Please try again.",
        });
        return;
      }

      const parsed = parseJsonObject<{
        posts?: Array<{
          platform?: string;
          goal?: string;
          format?: string;
          hook?: string;
          body?: string;
          cta?: string;
          hashtags?: string[];
          visualIdea?: string;
          engagementPrompt?: string;
        }>;
      }>(rawOutput);

      if (!Array.isArray(parsed.posts) || parsed.posts.length === 0) {
        throw new Error("Model returned an empty list of social posts.");
      }

      const normalizedPosts = parsed.posts
        .filter((post) => post && post.hook && post.body)
        .map((post) => ({
          platform: ALLOWED_SOCIAL_PLATFORMS.has(String(post.platform))
            ? String(post.platform)
            : selectedPlatforms[0],
          goal:
            post.goal === "engagement" ||
            post.goal === "episode" ||
            post.goal === "meeting"
              ? post.goal
              : safeGoal === "balanced"
                ? "engagement"
                : safeGoal,
          format: String(post.format || "Social Post").trim(),
          hook: String(post.hook || "").trim(),
          body: String(post.body || "").trim(),
          cta: String(post.cta || "").trim(),
          hashtags: Array.isArray(post.hashtags)
            ? post.hashtags
                .map((h) => String(h).trim().replace(/^#*/, ""))
                .filter(Boolean)
                .map((h) => `#${h}`)
            : [],
          visualIdea: String(post.visualIdea || "").trim(),
          engagementPrompt: String(post.engagementPrompt || "").trim(),
        }));

      let cleanPosts = sanitizeNoLongDashes(normalizedPosts);
      const shouldHumanize = body.humanize !== false;
      let humanized = false;
      if (shouldHumanize && cleanPosts.length > 0) {
        try {
          const polished = await runHumanizePass(
            "social-posts",
            { posts: cleanPosts },
            safeTone,
            {
              type: "object",
              properties: {
                posts: {
                  type: "array",
                  items: SOCIAL_POST_ITEM_SCHEMA,
                },
              },
              required: ["posts"],
            },
          );
          if (Array.isArray(polished.posts) && polished.posts.length === cleanPosts.length) {
            cleanPosts = sanitizeNoLongDashes(
              polished.posts.map((p, idx) => ({
                ...cleanPosts[idx],
                hook: String(p.hook || cleanPosts[idx].hook).trim(),
                body: String(p.body || cleanPosts[idx].body).trim(),
                cta: String(p.cta || cleanPosts[idx].cta).trim(),
                engagementPrompt: String(
                  p.engagementPrompt || cleanPosts[idx].engagementPrompt,
                ).trim(),
                visualIdea: String(p.visualIdea || cleanPosts[idx].visualIdea).trim(),
              })),
            );
            humanized = true;
          }
        } catch (humanizeErr) {
          console.warn("Auto-humanize skipped for /api/generate-social-posts:", humanizeErr);
        }
      }

      res.json({ posts: cleanPosts, humanized });
    } catch (error) {
      console.error("Error in /api/generate-social-posts:", error);
      const { status, message } = getFriendlyApiError(error);
      res.status(status).json({ error: message });
    }
  });

  const ALLOWED_BANNER_ASPECTS = new Set(["1:1", "4:5", "16:9", "4:3"]);
  const BANNER_STYLE_PROMPTS: Record<string, string> = {
    editorial:
      "Modern B2B editorial design on a crisp off-white canvas with deep slate typography, structured grid lines, subtle geometric accents in sky blue and warm teal, magazine cover polish, generous negative space.",
    minimal:
      "Bold minimalist graphic poster with strong high-contrast sans-serif typography, clean flat color blocking (slate, white, and crisp blue accent), zero clutter, sharp visual hierarchy.",
    warm:
      "Warm modern podcast studio aesthetic on soft ivory and sand tones, rich charcoal typography, understated terracotta and muted blue geometric accents, inviting editorial warmth.",
    "dark-tech":
      "Sleek dark executive banner on deep charcoal navy background, crisp white display typography, refined sky-blue and teal light accents, subtle abstract depth, premium consulting brand feel.",
  };

  const DEFAULT_PLATFORM_ASPECT: Record<string, string> = {
    linkedin: "16:9",
    instagram: "1:1",
    x: "16:9",
    facebook: "16:9",
    youtube: "16:9",
  };

  app.post("/api/generate-social-banner", async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawHook = typeof body.hook === "string" ? cleanLongDashes(body.hook.trim()).slice(0, 180) : "";
      const rawTitle =
        typeof body.leadMagnetTitle === "string"
          ? cleanLongDashes(body.leadMagnetTitle.trim()).slice(0, 160)
          : "";
      const rawVisualIdea =
        typeof body.visualIdea === "string"
          ? cleanLongDashes(body.visualIdea.trim()).slice(0, 320)
          : "";
      const rawPlatform =
        typeof body.platform === "string" && ALLOWED_SOCIAL_PLATFORMS.has(body.platform)
          ? body.platform
          : "linkedin";
      const rawGoal =
        body.goal === "engagement" || body.goal === "episode" || body.goal === "meeting"
          ? body.goal
          : "engagement";
      const rawTeamName =
        typeof body.teamName === "string" && body.teamName.trim()
          ? cleanLongDashes(body.teamName.trim()).slice(0, 60)
          : "Ekwa";
      const rawStyle =
        typeof body.style === "string" && body.style in BANNER_STYLE_PROMPTS
          ? body.style
          : "editorial";
      const requestedAspect =
        typeof body.aspectRatio === "string" && ALLOWED_BANNER_ASPECTS.has(body.aspectRatio)
          ? body.aspectRatio
          : DEFAULT_PLATFORM_ASPECT[rawPlatform] || "16:9";

      if (!rawHook && !rawTitle) {
        res.status(400).json({
          error: "Missing post headline or hook to design the banner.",
        });
        return;
      }

      const contentKind = normalizeContentKind(body.contentKind);
      const isEvent = contentKind === "event";
      const goalLabel =
        rawGoal === "episode"
          ? isEvent
            ? "Watch Full Event Replay"
            : "Watch Full Episode"
          : rawGoal === "meeting"
            ? `Book a Strategy Call with ${rawTeamName}`
            : isEvent
              ? "Free Event Resource"
              : "Free Podcast Resource";

      const shortHeadline = (rawTitle || rawHook)
        .replace(/[.!?]+$/g, "")
        .split(/\s+/)
        .slice(0, 9)
        .join(" ");

      const prompt = [
        `Design a polished, scroll-stopping ${PLATFORM_LABELS[rawPlatform] || rawPlatform} social media banner image (${requestedAspect} aspect ratio).`,
        `Visual direction: ${BANNER_STYLE_PROMPTS[rawStyle]}`,
        `Primary focal text (render cleanly, spelled accurately, large and legible, no em-dashes or en-dashes): "${shortHeadline}"`,
        `Small crisp eyebrow or badge label: "${goalLabel.toUpperCase()}"`,
        rawTeamName ? `Subtle corner brand tag: "${rawTeamName}"` : "",
        rawVisualIdea ? `Creative motif inspiration (keep clean and abstract or editorial, no cluttered collages): ${rawVisualIdea}` : "",
        `Topic context: ${rawHook}`,
        "Quality requirements: sharp vector-like typography, balanced margins and safe zones, clean editorial layout, modern marketing agency polish. Do NOT include long body paragraphs, watermarks, fake UI screenshots with garbled text, distorted faces, or em-dashes.",
      ]
        .filter(Boolean)
        .join("\n");

      const interaction = await ai.interactions.create({
        model: "gemini-3.1-flash-lite-image",
        input: prompt,
        response_format: {
          type: "image",
          aspect_ratio: requestedAspect as "1:1" | "4:5" | "16:9" | "4:3",
        },
        store: false,
      });

      let imageData = interaction.output_image?.data;
      let mimeType = interaction.output_image?.mime_type || "image/png";

      if (!imageData) {
        for (const step of interaction.steps ?? []) {
          if (step.type === "model_output") {
            for (const block of step.content ?? []) {
              if (block.type === "image" && block.data) {
                imageData = block.data;
                mimeType = block.mime_type || "image/png";
                break;
              }
            }
          }
          if (imageData) break;
        }
      }

      if (!imageData) {
        console.warn("No image data returned from /api/generate-social-banner:", {
          status: interaction.status,
          keys: Object.keys(interaction ?? {}),
          stepTypes: (interaction.steps ?? []).map((s) => s.type),
        });
        res.status(502).json({
          error: "The image generator did not return a banner. Please try again.",
        });
        return;
      }

      res.json({
        imageUrl: `data:${mimeType};base64,${imageData}`,
        aspectRatio: requestedAspect,
        style: rawStyle,
      });
    } catch (error) {
      console.error("Error in /api/generate-social-banner:", error);
      const { status, message } = getFriendlyApiError(error);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/humanize", async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const kind = body.kind;
      const safeTone =
        typeof body.tone === "string" && ALLOWED_TONES.has(body.tone)
          ? body.tone
          : "Professional";

      if (kind === "blog") {
        const draft = body.payload as Partial<BlogGenerationResult> | undefined;
        if (!draft?.title || !draft?.content) {
          res.status(400).json({ error: "Missing blog content to humanize." });
          return;
        }
        const humanized = await runHumanizePass(
          "blog",
          {
            title: String(draft.title).trim(),
            content: String(draft.content).trim(),
            metaDescription: String(draft.metaDescription || "").trim(),
            suggestedKeywords: Array.isArray(draft.suggestedKeywords)
              ? draft.suggestedKeywords.map((k) => String(k).trim()).filter(Boolean)
              : [],
          },
          safeTone,
          BLOG_JSON_SCHEMA,
        );
        res.json({ kind: "blog", data: humanized });
        return;
      }

      if (kind === "lead-magnet") {
        const draft = body.payload as Record<string, unknown> | undefined;
        if (!draft?.title || !draft?.content) {
          res.status(400).json({ error: "Missing lead magnet content to humanize." });
          return;
        }
        const lmSchema: Record<string, unknown> = {
          type: "object",
          properties: {
            title: { type: "string" },
            subtitle: { type: "string" },
            targetAudience: { type: "string" },
            estimatedTime: { type: "string" },
            hook: { type: "string" },
            content: { type: "string" },
            checklistSections: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  description: { type: "string" },
                  items: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        task: { type: "string" },
                        detail: { type: "string" },
                        priority: { type: "string", enum: ["high", "medium", "low"] },
                      },
                      required: ["id", "task"],
                    },
                  },
                },
                required: ["title", "items"],
              },
            },
            optInCopy: {
              type: "object",
              properties: {
                headline: { type: "string" },
                subheadline: { type: "string" },
                bulletPoints: { type: "array", items: { type: "string" } },
                ctaText: { type: "string" },
              },
              required: ["headline", "subheadline", "bulletPoints", "ctaText"],
            },
          },
          required: ["title", "subtitle", "hook", "content", "optInCopy"],
        };
        const sanitizedDraft = sanitizeNoLongDashes({
          title: String(draft.title || "").trim(),
          subtitle: String(draft.subtitle || "").trim(),
          targetAudience: String(draft.targetAudience || "").trim(),
          estimatedTime: String(draft.estimatedTime || "").trim(),
          hook: String(draft.hook || "").trim(),
          content: String(draft.content || "").trim(),
          checklistSections: Array.isArray(draft.checklistSections)
            ? draft.checklistSections
            : undefined,
          optInCopy: draft.optInCopy,
        });
        const humanized = await runHumanizePass("lead-magnet", sanitizedDraft, safeTone, lmSchema);
        res.json({ kind: "lead-magnet", data: humanized });
        return;
      }

      if (kind === "social-post") {
        const draft = body.payload as Record<string, unknown> | undefined;
        if (!draft?.hook || !draft?.body) {
          res.status(400).json({ error: "Missing social post content to humanize." });
          return;
        }
        const postInput = {
          platform: String(draft.platform || "linkedin"),
          goal: String(draft.goal || "engagement"),
          format: String(draft.format || "Social Post"),
          hook: String(draft.hook || "").trim(),
          body: String(draft.body || "").trim(),
          cta: String(draft.cta || "").trim(),
          hashtags: Array.isArray(draft.hashtags)
            ? draft.hashtags.map((h) => String(h).trim()).filter(Boolean)
            : [],
          visualIdea: String(draft.visualIdea || "").trim(),
          engagementPrompt: String(draft.engagementPrompt || "").trim(),
        };
        const humanized = await runHumanizePass(
          "social-post",
          postInput,
          safeTone,
          SOCIAL_POST_ITEM_SCHEMA,
        );
        res.json({ kind: "social-post", data: humanized });
        return;
      }

      res.status(400).json({ error: "Invalid humanize target." });
    } catch (error) {
      console.error("Error in /api/humanize:", error);
      const { status, message } = getFriendlyApiError(error);
      res.status(status).json({ error: message });
    }
  });

  const EXPORT_ROOT_FILES = [
    ".dockerignore",
    ".env.example",
    ".gitignore",
    "Dockerfile",
    "HOSTING_GUIDE.md",
    "firebase-applet-config.json",
    "index.html",
    "metadata.json",
    "package.json",
    "package-lock.json",
    "server.ts",
    "tsconfig.json",
    "vite.config.ts",
  ];

  const EXPORT_ALLOWED_EXTENSIONS = new Set([
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".css",
    ".json",
    ".md",
    ".html",
    ".svg",
    ".png",
  ]);

  async function addDirectoryFiles(
    zip: JSZip,
    absDir: string,
    relDir: string,
  ): Promise<void> {
    const entries = await fs.readdir(absDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".env") || entry.name === "node_modules") {
        continue;
      }
      const absEntry = path.join(absDir, entry.name);
      const relEntry = path.posix.join(relDir, entry.name);
      if (entry.isDirectory()) {
        await addDirectoryFiles(zip, absEntry, relEntry);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (EXPORT_ALLOWED_EXTENSIONS.has(ext)) {
          const data = await fs.readFile(absEntry);
          zip.file(relEntry, data);
        }
      }
    }
  }

  async function buildProjectZipBuffer(): Promise<Buffer> {
    const zip = new JSZip();
    const rootDir = __dirname;

    for (const fileName of EXPORT_ROOT_FILES) {
      const fullPath = path.join(rootDir, fileName);
      try {
        const stat = await fs.stat(fullPath);
        if (stat.isFile()) {
          const data = await fs.readFile(fullPath);
          zip.file(fileName, data);
        }
      } catch {
        // Skip optional root files that do not exist
      }
    }

    const srcDir = path.join(rootDir, "src");
    await addDirectoryFiles(zip, srcDir, "src");

    return zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });
  }

  function wrapBase64(b64: string): string {
    return b64.match(/.{1,76}/g)?.join("\r\n") || "";
  }

  function encodeMimeHeader(value: string): string {
    const singleLine = value.replace(/[\r\n]+/g, " ").trim();
    if (/^[\x20-\x7E]*$/.test(singleLine)) {
      return singleLine;
    }
    return `=?UTF-8?B?${Buffer.from(singleLine, "utf-8").toString("base64")}?=`;
  }

  function toBase64Url(str: string): string {
    return Buffer.from(str, "utf-8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }

  app.get("/api/export-project", async (_req, res) => {
    try {
      const buffer = await buildProjectZipBuffer();
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="content-studio-project.zip"',
      );
      res.send(buffer);
    } catch (error) {
      console.error("Error in /api/export-project:", error);
      res.status(500).json({ error: "Failed to build the project archive." });
    }
  });

  const SAFE_EMAIL_REGEX = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/;

  app.post("/api/send-project-email", async (req, res) => {
    try {
      const authHeader = req.headers.authorization || "";
      if (!authHeader.startsWith("Bearer ") || authHeader.length <= 7) {
        res.status(401).json({
          error: "Please sign in with Google to send the email via Gmail.",
        });
        return;
      }

      const { to, subject, body } = (req.body ?? {}) as {
        to?: unknown;
        subject?: unknown;
        body?: unknown;
      };

      const recipient = typeof to === "string" ? to.trim() : "";
      if (!recipient || !SAFE_EMAIL_REGEX.test(recipient) || recipient.length > 200) {
        res.status(400).json({
          error: "Please enter a valid recipient email address.",
        });
        return;
      }

      const safeSubject =
        typeof subject === "string" && subject.trim()
          ? subject.replace(/[\r\n]+/g, " ").trim().slice(0, 200)
          : "Content Studio Source Files and External Hosting Instructions";

      const safeBody =
        typeof body === "string" && body.trim()
          ? body.replace(/\r\n/g, "\n").slice(0, 30_000)
          : "Please find attached the Content Studio project archive and hosting guide.";

      const zipBuffer = await buildProjectZipBuffer();
      const boundary = `contentstudio_${Date.now().toString(16)}`;
      const attachmentName = "content-studio-project.zip";

      const mimeMessage = [
        `To: ${recipient}`,
        `Subject: ${encodeMimeHeader(safeSubject)}`,
        "MIME-Version: 1.0",
        `Content-Type: multipart/mixed; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        'Content-Type: text/plain; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64(Buffer.from(safeBody, "utf-8").toString("base64")),
        "",
        `--${boundary}`,
        `Content-Type: application/zip; name="${attachmentName}"`,
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${attachmentName}"`,
        "",
        wrapBase64(zipBuffer.toString("base64")),
        "",
        `--${boundary}--`,
      ].join("\r\n");

      const gmailRes = await fetch(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        {
          method: "POST",
          headers: {
            Authorization: authHeader,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            raw: toBase64Url(mimeMessage),
          }),
        },
      );

      const gmailData = (await gmailRes.json().catch(() => ({}))) as {
        id?: string;
        threadId?: string;
        error?: { message?: string; status?: string };
      };

      if (!gmailRes.ok) {
        if (gmailRes.status === 401) {
          res.status(401).json({
            error: "Your Gmail session expired. Please sign in with Google again.",
          });
          return;
        }
        res.status(gmailRes.status >= 400 && gmailRes.status < 600 ? gmailRes.status : 502).json({
          error:
            gmailData?.error?.message ||
            "Gmail could not send the email. Please try again.",
        });
        return;
      }

      res.json({
        sent: true,
        id: gmailData.id || null,
        recipient,
        attachmentSizeBytes: zipBuffer.length,
      });
    } catch (error) {
      console.error("Error in /api/send-project-email:", error);
      res.status(500).json({
        error: "Failed to send project email via Gmail.",
      });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
