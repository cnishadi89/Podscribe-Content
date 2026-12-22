import React, { useEffect, useState } from 'react';
import {
  X,
  Download,
  Copy,
  Check,
  Mail,
  FolderArchive,
  Loader2,
  AlertCircle,
  Send,
  LogOut,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Paperclip,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { User } from 'firebase/auth';
import {
  initAuth,
  googleSignIn,
  clearAccessToken,
  logout,
} from '../lib/firebaseAuth';

interface ExportProjectModalProps {
  open: boolean;
  onClose: () => void;
}

const DEFAULT_RECIPIENT = 'chamika.p@ekwa.co';
const DEFAULT_SUBJECT = 'Content Studio Source Files and External Hosting Instructions';

const EMAIL_BODY = `Hi Chamika,

Please find attached the full source package for Content Studio (content-studio-project.zip), including the Dockerfile and HOSTING_GUIDE.md.

What this app does:
- Converts podcast or event audio (.mp3, .wav, .m4a, etc.) and transcripts (.txt, .md, .srt, .vtt) from webinars, keynotes, panels, or workshops into SEO blog posts and recaps.
- Runs a humanize editing pass (automatic and one-click) to strip AI-sounding phrasing and long dashes.
- Creates lead magnets (checklists, playbooks, workbooks, cheat sheets, 7-day plans, swipe files) with opt-in copy and Print/PDF support.
- Turns lead magnets into platform-native social posts (LinkedIn, Instagram, X, Facebook, YouTube) driving engagement, episode or event replay views, and Ekwa analysis meetings.
- Generates downloadable PNG social banners in 16:9, 1:1, 4:5, or 4:3 formats.

Requirements before hosting:
1. Node.js 22+ (or Docker).
2. A paid Gemini API key from Google AI Studio (https://aistudio.google.com/apikey). A paid key is required for social banner image generation.
3. Environment variables:
   - GEMINI_API_KEY=<your key>
   - NODE_ENV=production
   - PORT=3000

Quick hosting options (full step-by-step details are inside HOSTING_GUIDE.md):
- Railway (easiest): Push the unzipped files to GitHub, connect the repo in Railway, add GEMINI_API_KEY and NODE_ENV=production, and deploy. It detects the Dockerfile automatically.
- Render: Create a Web Service from GitHub using Docker runtime (recommended) or Node with:
  Build Command: npm install --include=dev && npm run build
  Start Command: NODE_ENV=production npx tsx server.ts
- DigitalOcean App Platform: Create App from GitHub using the Dockerfile, add GEMINI_API_KEY as an encrypted env var, set HTTP port to 3000.
- Fly.io: Run fly launch --no-deploy, set secrets with fly secrets set GEMINI_API_KEY="..." NODE_ENV="production", then fly deploy.
- Linux VPS with Docker:
  docker build -t content-studio .
  docker run -d --name content-studio --restart unless-stopped -p 3000:3000 -e GEMINI_API_KEY="your_key" -e NODE_ENV="production" content-studio
- If placing Nginx in front, set client_max_body_size 40M; and proxy_read_timeout 180s; to support audio uploads up to 20 MB.

Note on privacy and data:
- History is stored in each user's browser (localStorage).
- The app has no built-in login screen, so please put it behind Cloudflare Access or password protection if you want Ekwa-only access.

Please let me know once you have it deployed or if you need any help with setup.

Best regards`;

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function GoogleLogo() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-[18px] h-[18px] shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

export default function ExportProjectModal({ open, onClose }: ExportProjectModalProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'to' | 'subject' | 'body' | null>(null);
  const [showManualFallback, setShowManualFallback] = useState(false);

  // Gmail OAuth state (token stays in memory only)
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Editable Gmail compose state
  const [recipient, setRecipient] = useState(DEFAULT_RECIPIENT);
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [emailBody, setEmailBody] = useState(EMAIL_BODY);

  // Send confirmation & status
  const [showConfirmSend, setShowConfirmSend] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<{ recipient: string; id?: string } | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
      },
      () => {
        setUser(null);
        setAccessToken(null);
      },
    );
    return unsubscribe;
  }, []);

  const handleClose = () => {
    if (isSending) return;
    setShowConfirmSend(false);
    onClose();
  };

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setSendError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Google sign-in was cancelled or blocked. Please allow pop-ups and try again.';
      setAuthError(
        message.includes('popup-closed-by-user') || message.includes('cancelled')
          ? 'Sign-in was cancelled. Click the button again when you are ready to connect Gmail.'
          : message.includes('popup-blocked')
          ? 'Your browser blocked the sign-in pop-up. Please allow pop-ups for this site and try again.'
          : message,
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setShowConfirmSend(false);
    setSendError(null);
    setSendSuccess(null);
    await logout();
    setUser(null);
    setAccessToken(null);
  };

  const handleRequestSend = () => {
    setSendError(null);
    setSendSuccess(null);
    const trimmedTo = recipient.trim();
    if (!SIMPLE_EMAIL_REGEX.test(trimmedTo)) {
      setSendError('Please enter a valid recipient email address.');
      return;
    }
    if (!subject.trim()) {
      setSendError('Please enter a subject line before sending.');
      return;
    }
    if (!emailBody.trim()) {
      setSendError('Please include a message body before sending.');
      return;
    }
    setShowConfirmSend(true);
  };

  const handleConfirmSend = async () => {
    if (!accessToken) {
      setShowConfirmSend(false);
      setUser(null);
      setAuthError('Your Gmail session expired. Please sign in with Google again.');
      return;
    }

    const trimmedTo = recipient.trim();
    const trimmedSubject = subject.trim();
    setIsSending(true);
    setSendError(null);

    try {
      const response = await fetch('/api/send-project-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          to: trimmedTo,
          subject: trimmedSubject,
          body: emailBody,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.status === 401) {
        clearAccessToken();
        setAccessToken(null);
        setUser(null);
        setShowConfirmSend(false);
        setAuthError(
          data?.error || 'Your Gmail session expired. Please sign in with Google again to send.',
        );
        return;
      }

      if (!response.ok) {
        throw new Error(data?.error || 'Could not send email via Gmail. Please try again.');
      }

      setShowConfirmSend(false);
      setSendSuccess({ recipient: data?.recipient || trimmedTo, id: data?.id });
    } catch (err) {
      setShowConfirmSend(false);
      setSendError(
        err instanceof Error ? err.message : 'Failed to send email via Gmail.',
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleDownloadZip = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const response = await fetch('/api/export-project');
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData?.error || 'Could not download project archive.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'content-studio-project.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Failed to export project files.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const copyValue = (field: 'to' | 'subject' | 'body', value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const mailtoHref = `mailto:${encodeURIComponent(recipient.trim() || DEFAULT_RECIPIENT)}?subject=${encodeURIComponent(
    subject.trim() || DEFAULT_SUBJECT,
  )}&body=${encodeURIComponent(emailBody || EMAIL_BODY)}`;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="no-print fixed inset-0 bg-slate-900/40 z-40"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-modal-title"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            className="no-print fixed inset-4 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:w-full sm:max-w-2xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slate-900 text-white">
                  <FolderArchive className="w-4 h-4" />
                </div>
                <div>
                  <h2 id="export-modal-title" className="text-base font-bold text-slate-900">
                    Export Project & Hosting Email
                  </h2>
                  <p className="text-xs text-slate-500">
                    Download the source ZIP or send it directly via Gmail.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={isSending}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                aria-label="Close export dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="relative flex-1 overflow-y-auto p-6 space-y-5">
              {/* Source Package Download */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Source Package
                  </p>
                  <p className="text-sm font-medium text-slate-800">
                    content-studio-project.zip
                  </p>
                  <p className="text-xs text-slate-500">
                    Includes all source files, firebase-applet-config.json (public client config), Dockerfile, .dockerignore, and HOSTING_GUIDE.md. No API secrets or node_modules are included.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadZip}
                  disabled={isDownloading}
                  className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isDownloading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Packing ZIP...
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      Download ZIP
                    </>
                  )}
                </button>
              </div>

              {downloadError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{downloadError}</span>
                </div>
              )}

              {/* Primary: Send Directly via Gmail */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-brand-600" />
                    <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Send Directly via Gmail
                    </p>
                  </div>
                  {user && accessToken && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 truncate max-w-[200px]">
                        {user.email}
                      </span>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <LogOut className="w-3 h-3" />
                        Sign out
                      </button>
                    </div>
                  )}
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                )}

                {!user || !accessToken ? (
                  <div className="py-4 px-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 flex flex-col items-center text-center gap-3">
                    <p className="text-xs text-slate-600 max-w-md leading-relaxed">
                      Connect your Gmail account to send{' '}
                      <strong className="text-slate-800">content-studio-project.zip</strong> and the
                      external hosting instructions straight to{' '}
                      <strong className="text-slate-800">{DEFAULT_RECIPIENT}</strong>. You will
                      review and confirm before anything is sent.
                    </p>
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={isSigningIn}
                      className="inline-flex items-center justify-center gap-3 h-10 px-4 rounded-full bg-white border border-[#747775] text-[#1f1f1f] text-sm font-medium tracking-[0.25px] hover:bg-[#f8f9fa] hover:shadow-sm transition-all cursor-pointer disabled:opacity-60"
                    >
                      {isSigningIn ? (
                        <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                      ) : (
                        <GoogleLogo />
                      )}
                      <span>{isSigningIn ? 'Connecting...' : 'Sign in with Google'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sendSuccess && (
                      <div
                        role="status"
                        className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                        <span>
                          Sent to <strong>{sendSuccess.recipient}</strong> with{' '}
                          <strong>content-studio-project.zip</strong> attached.
                        </span>
                      </div>
                    )}

                    {sendError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{sendError}</span>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label
                        htmlFor="gmail-recipient"
                        className="block text-[11px] font-bold text-slate-500 uppercase"
                      >
                        To
                      </label>
                      <input
                        id="gmail-recipient"
                        type="email"
                        value={recipient}
                        onChange={(e) => {
                          setRecipient(e.target.value);
                          setSendSuccess(null);
                        }}
                        placeholder="chamika.p@ekwa.co"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="gmail-subject"
                        className="block text-[11px] font-bold text-slate-500 uppercase"
                      >
                        Subject
                      </label>
                      <input
                        id="gmail-subject"
                        type="text"
                        value={subject}
                        onChange={(e) => {
                          setSubject(e.target.value);
                          setSendSuccess(null);
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="gmail-body"
                        className="block text-[11px] font-bold text-slate-500 uppercase"
                      >
                        Message Body
                      </label>
                      <textarea
                        id="gmail-body"
                        value={emailBody}
                        onChange={(e) => {
                          setEmailBody(e.target.value);
                          setSendSuccess(null);
                        }}
                        rows={8}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/60 text-xs text-slate-800 leading-relaxed font-mono focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 resize-y"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Will attach content-studio-project.zip automatically</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRequestSend}
                        disabled={isSending}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-bold hover:bg-brand-700 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-4 h-4" />
                        Send via Gmail
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Secondary Fallback: Manual Email Client */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowManualFallback((prev) => !prev)}
                  className="w-full px-4 py-3 bg-slate-50/70 flex items-center justify-between text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
                >
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Or send from another email client
                  </span>
                  {showManualFallback ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {showManualFallback && (
                  <div className="p-4 space-y-3 border-t border-slate-200 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-500">
                        Download the ZIP above, then paste these details into your mail app.
                      </p>
                      <a
                        href={mailtoHref}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Open in Mail App
                      </a>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm">
                      <div className="min-w-0 truncate">
                        <span className="text-xs font-bold text-slate-400 uppercase mr-2">To:</span>
                        <span className="font-medium text-slate-900">
                          {recipient.trim() || DEFAULT_RECIPIENT}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyValue('to', recipient.trim() || DEFAULT_RECIPIENT)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {copiedField === 'to' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedField === 'to' ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm">
                      <div className="min-w-0 truncate">
                        <span className="text-xs font-bold text-slate-400 uppercase mr-2">
                          Subject:
                        </span>
                        <span className="font-medium text-slate-900">
                          {subject.trim() || DEFAULT_SUBJECT}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyValue('subject', subject.trim() || DEFAULT_SUBJECT)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {copiedField === 'subject' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedField === 'subject' ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-slate-400">
                        Remember to attach <strong className="text-slate-600">content-studio-project.zip</strong>.
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue('body', emailBody)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {copiedField === 'body' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedField === 'body' ? 'Copied Body' : 'Copy Body'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Mandatory Explicit Send Confirmation Overlay */}
              <AnimatePresence>
                {showConfirmSend && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 bg-slate-900/50 z-10 flex items-center justify-center p-4"
                  >
                    <motion.div
                      role="alertdialog"
                      aria-modal="true"
                      aria-labelledby="confirm-send-title"
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4"
                    >
                      <div className="space-y-1">
                        <h3
                          id="confirm-send-title"
                          className="text-base font-bold text-slate-900"
                        >
                          Confirm Gmail Send
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          This will send an email from your Gmail account with the project ZIP attached.
                        </p>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
                        <div className="flex gap-2">
                          <span className="font-bold text-slate-500 w-20 shrink-0">From:</span>
                          <span className="text-slate-900 break-all">
                            {user?.email || 'Connected Gmail account'}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <span className="font-bold text-slate-500 w-20 shrink-0">To:</span>
                          <span className="text-slate-900 font-medium break-all">
                            {recipient.trim()}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <span className="font-bold text-slate-500 w-20 shrink-0">Subject:</span>
                          <span className="text-slate-900 break-words">{subject.trim()}</span>
                        </div>
                        <div className="flex gap-2">
                          <span className="font-bold text-slate-500 w-20 shrink-0">Attachment:</span>
                          <span className="text-slate-900 inline-flex items-center gap-1">
                            <Paperclip className="w-3 h-3 text-slate-500" />
                            content-studio-project.zip
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowConfirmSend(false)}
                          disabled={isSending}
                          className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmSend}
                          disabled={isSending}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold hover:bg-brand-700 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {isSending ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Sending...
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5" />
                              Confirm & Send
                            </>
                          )}
                        </button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
