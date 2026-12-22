const AUDIO_EXTENSION_MIME_MAP: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/m4a',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
  flac: 'audio/flac',
};

export const MAX_AUDIO_SIZE_BYTES = 20 * 1024 * 1024; // 20MB
export const MAX_TRANSCRIPT_FILE_BYTES = 5 * 1024 * 1024; // 5MB

export function getAudioMimeType(file: File): string {
  const normalized = file.type?.split(';')[0].trim().toLowerCase() || '';
  if (normalized.startsWith('audio/')) {
    return normalized;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return AUDIO_EXTENSION_MIME_MAP[ext] || '';
}

export function isSupportedTranscriptFile(file: File): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (['txt', 'md', 'srt', 'vtt'].includes(ext)) {
    return true;
  }
  const mime = file.type?.toLowerCase() || '';
  return mime.startsWith('text/');
}

export function parseTranscriptFile(fileName: string, rawContent: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const text = rawContent.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');

  if (ext === 'srt' || ext === 'vtt') {
    const lines = text.split('\n');
    const cleanedLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      // Skip VTT header/metadata blocks
      if (line === 'WEBVTT' || line.startsWith('NOTE ') || line.startsWith('Kind:') || line.startsWith('Language:')) {
        continue;
      }
      // Skip numeric cue indices
      if (/^\d+$/.test(line)) continue;
      // Skip timestamp lines (SRT comma or VTT dot)
      if (/^\d{1,2}:\d{2}(:\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}(:\d{2})?[.,]\d{3}/.test(line)) {
        continue;
      }
      // Convert WebVTT voice tags (<v Speaker>text) into "Speaker: text" and strip other tags
      const formatted = line
        .replace(/<v\s+([^>]+)>/gi, '$1: ')
        .replace(/<\/?[a-z][^>]*>/gi, '')
        .trim();

      if (formatted) {
        cleanedLines.push(formatted);
      }
    }

    return cleanedLines.join('\n').trim();
  }

  return text.trim();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.split(',')[1];
      if (!base64) {
        reject(new Error('Could not read audio file data.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
  });
}

export function slugifyFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'podcast-blog-post'
  );
}
