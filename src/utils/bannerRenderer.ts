import type {
  BannerAspectRatio,
  BannerStyle,
  ContentKind,
  SocialGoal,
  SocialPlatform,
} from '../types/content';

export interface RenderBannerParams {
  hook: string;
  headline: string;
  platform: SocialPlatform;
  goal: SocialGoal;
  style: BannerStyle;
  aspectRatio: BannerAspectRatio;
  teamName?: string;
  contentKind?: ContentKind;
  variant?: number;
}

interface Palette {
  bg: string;
  bgAlt: string;
  surface: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  secondary: string;
  line: string;
  glowA: string;
  glowB: string;
  isDark: boolean;
}

const PALETTES: Record<BannerStyle, Palette> = {
  editorial: {
    bg: '#f8fafc',
    bgAlt: '#eef5fc',
    surface: '#ffffff',
    ink: '#0f172a',
    inkMuted: '#475569',
    accent: '#0284c7',
    accentSoft: 'rgba(2, 132, 199, 0.10)',
    accentText: '#ffffff',
    secondary: '#0d9488',
    line: 'rgba(15, 23, 42, 0.09)',
    glowA: 'rgba(14, 165, 233, 0.16)',
    glowB: 'rgba(13, 148, 136, 0.12)',
    isDark: false,
  },
  minimal: {
    bg: '#ffffff',
    bgAlt: '#0f172a',
    surface: '#f1f5f9',
    ink: '#0f172a',
    inkMuted: '#475569',
    accent: '#0284c7',
    accentSoft: 'rgba(2, 132, 199, 0.09)',
    accentText: '#ffffff',
    secondary: '#0f172a',
    line: 'rgba(15, 23, 42, 0.12)',
    glowA: 'rgba(2, 132, 199, 0.08)',
    glowB: 'rgba(15, 23, 42, 0.04)',
    isDark: false,
  },
  warm: {
    bg: '#fbf7f0',
    bgAlt: '#f1e8da',
    surface: '#fffcf7',
    ink: '#1f2421',
    inkMuted: '#5b564d',
    accent: '#c2593a',
    accentSoft: 'rgba(194, 89, 58, 0.11)',
    accentText: '#ffffff',
    secondary: '#366886',
    line: 'rgba(31, 36, 33, 0.11)',
    glowA: 'rgba(194, 89, 58, 0.14)',
    glowB: 'rgba(54, 104, 134, 0.10)',
    isDark: false,
  },
  'dark-tech': {
    bg: '#0b1220',
    bgAlt: '#111c33',
    surface: '#131f38',
    ink: '#f8fafc',
    inkMuted: '#a8b6cf',
    accent: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.14)',
    accentText: '#082032',
    secondary: '#2dd4bf',
    line: 'rgba(148, 163, 184, 0.16)',
    glowA: 'rgba(56, 189, 248, 0.22)',
    glowB: 'rgba(45, 212, 191, 0.16)',
    isDark: true,
  },
};

const DIMENSIONS: Record<BannerAspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
  '4:3': { width: 1200, height: 900 },
};

const PLATFORM_NAMES: Record<SocialPlatform, string> = {
  linkedin: 'LINKEDIN',
  instagram: 'INSTAGRAM',
  x: 'X POST',
  facebook: 'FACEBOOK',
  youtube: 'YOUTUBE',
};

function sanitizeBannerText(text: string): string {
  return text
    .replace(/\s*[\u2014\u2013]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/,\s*,/g, ',')
    .trim();
}

function getGoalEyebrow(
  goal: SocialGoal,
  contentKind: ContentKind,
  teamName: string,
): string {
  const isEvent = contentKind === 'event';
  if (goal === 'episode') {
    return isEvent ? 'WATCH FULL REPLAY' : 'WATCH FULL EPISODE';
  }
  if (goal === 'meeting') {
    return `BOOK A CALL WITH ${teamName.toUpperCase()}`;
  }
  return isEvent ? 'EVENT INSIGHT' : 'PODCAST INSIGHT';
}

function getGoalCtaLabel(goal: SocialGoal, contentKind: ContentKind): string {
  const isEvent = contentKind === 'event';
  if (goal === 'episode') {
    return isEvent ? 'Full replay linked in post' : 'Full episode linked in post';
  }
  if (goal === 'meeting') {
    return 'Request your strategy review';
  }
  return isEvent ? 'Free event takeaway guide' : 'Free episode resource inside';
}

function trimToWords(text: string, maxWords: number): string {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return text;
  return `${words.slice(0, maxWords).join(' ').replace(/[,:;.\-]+$/, '')}...`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines) {
          const remaining = [word, ...words.slice(i + 1)].join(' ');
          if (remaining.length > 0) {
            let last = lines[maxLines - 1];
            while (last.length > 4 && ctx.measureText(`${last}...`).width > maxWidth) {
              last = last.replace(/\s+\S*$/, '');
            }
            lines[maxLines - 1] = `${last.replace(/[,:;.\-]+$/, '')}...`;
          }
          return lines;
        }
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function fitHeadline(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  startSize: number,
  minSize: number,
  maxLines: number,
  fontFamily: string,
): { fontSize: number; lineHeight: number; lines: string[] } {
  let fontSize = startSize;
  while (fontSize >= minSize) {
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    const lines = wrapLines(ctx, text, maxWidth, maxLines);
    const lineHeight = Math.round(fontSize * 1.12);
    const totalHeight = lines.length * lineHeight;
    const allFit = lines.every((line) => ctx.measureText(line).width <= maxWidth + 2);
    if (allFit && totalHeight <= maxHeight) {
      return { fontSize, lineHeight, lines };
    }
    fontSize -= 2;
  }
  ctx.font = `700 ${minSize}px ${fontFamily}`;
  return {
    fontSize: minSize,
    lineHeight: Math.round(minSize * 1.14),
    lines: wrapLines(ctx, text, maxWidth, maxLines),
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSubtleGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  step: number,
  color: string,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = step; x < width; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = step; y < height; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

function drawGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

function drawSignalMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  accent: string,
  secondary: string,
  lineColor: string,
  isOnAccent = false,
) {
  ctx.save();
  // Concentric editorial rings
  const ringColors = isOnAccent
    ? ['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.14)', 'rgba(255,255,255,0.08)']
    : [accent, secondary, lineColor];

  [0.24, 0.37, 0.5].forEach((ratio, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, size * ratio, 0, Math.PI * 2);
    ctx.strokeStyle = ringColors[idx];
    ctx.globalAlpha = isOnAccent ? 1 : idx === 2 ? 0.9 : 0.25;
    ctx.lineWidth = idx === 0 ? 2.5 : 1.5;
    ctx.stroke();
  });

  // Clean equalizer / editorial bars at center
  ctx.globalAlpha = 1;
  const bars = [0.22, 0.38, 0.56, 0.34, 0.68, 0.44, 0.28];
  const barWidth = Math.max(6, Math.round(size * 0.032));
  const gap = Math.round(barWidth * 0.95);
  const totalW = bars.length * barWidth + (bars.length - 1) * gap;
  const startX = cx - totalW / 2;

  bars.forEach((hRatio, idx) => {
    const bh = Math.round(size * 0.34 * hRatio * 1.4);
    const bx = startX + idx * (barWidth + gap);
    const by = cy - bh / 2;
    drawRoundedRect(ctx, bx, by, barWidth, bh, barWidth / 2);
    ctx.fillStyle = isOnAccent
      ? idx % 2 === 0
        ? 'rgba(255,255,255,0.92)'
        : 'rgba(255,255,255,0.52)'
      : idx % 2 === 0
        ? accent
        : secondary;
    ctx.fill();
  });

  ctx.restore();
}

function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  palette: Palette,
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, Math.round(size * 0.24));
  ctx.fillStyle = palette.accent;
  ctx.fill();

  // Simple 3-bar studio mark
  const barW = Math.max(2, Math.round(size * 0.12));
  const gap = Math.round(size * 0.12);
  const heights = [size * 0.32, size * 0.56, size * 0.4];
  const totalW = 3 * barW + 2 * gap;
  const sx = x + (size - totalW) / 2;
  ctx.fillStyle = palette.accentText;
  heights.forEach((bh, i) => {
    const bx = sx + i * (barW + gap);
    const by = y + (size - bh) / 2;
    drawRoundedRect(ctx, bx, by, barW, bh, barW / 2);
    ctx.fill();
  });
  ctx.restore();
}

export async function renderSocialBanner(params: RenderBannerParams): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts
    }
  }

  const { width, height } = DIMENSIONS[params.aspectRatio] || DIMENSIONS['16:9'];
  const palette = PALETTES[params.style] || PALETTES.editorial;
  const variant = ((params.variant ?? 0) % 3 + 3) % 3;
  const isPortrait = height > width;
  const isSquare = Math.abs(width - height) < 10;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize the banner canvas in this browser.');
  }

  const sansFont = '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif';
  const monoFont = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

  const cleanTeam = sanitizeBannerText(params.teamName || 'Ekwa').slice(0, 32) || 'Ekwa';
  const cleanHeadline = sanitizeBannerText(params.headline || params.hook || 'Key Takeaway');
  const displayHeadline = trimToWords(cleanHeadline.replace(/[.]+$/g, ''), isPortrait ? 14 : 11);
  const rawHook = sanitizeBannerText(params.hook || '');
  const showSubtitle =
    rawHook.length > 0 &&
    rawHook.toLowerCase() !== cleanHeadline.toLowerCase() &&
    !cleanHeadline.toLowerCase().includes(rawHook.toLowerCase().slice(0, 28));
  const subtitleText = showSubtitle ? trimToWords(rawHook, isPortrait ? 20 : 16) : '';

  const contentKind = params.contentKind || 'podcast';
  const eyebrow = getGoalEyebrow(params.goal, contentKind, cleanTeam);
  const ctaLabel = getGoalCtaLabel(params.goal, contentKind);
  const platformTag = PLATFORM_NAMES[params.platform] || 'SOCIAL';

  // Base background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  const padX = Math.round(width * 0.075);
  const padY = Math.round(height * (isPortrait ? 0.07 : 0.09));

  if (variant === 0) {
    // Layout 0: Asymmetric Editorial Grid
    drawSubtleGrid(ctx, width, height, Math.round(Math.min(width, height) * 0.085), palette.line);
    drawGlow(ctx, width * 0.86, height * 0.22, Math.max(width, height) * 0.52, palette.glowA);
    drawGlow(ctx, width * 0.14, height * 0.86, Math.max(width, height) * 0.44, palette.glowB);

    // Top accent bar
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 0, width, Math.round(height * 0.014));

    // Right / lower focal motif
    if (isPortrait) {
      drawSignalMotif(
        ctx,
        width * 0.5,
        height * 0.72,
        Math.min(width, height) * 0.34,
        palette.accent,
        palette.secondary,
        palette.line,
      );
    } else if (isSquare) {
      drawSignalMotif(
        ctx,
        width * 0.8,
        height * 0.24,
        width * 0.3,
        palette.accent,
        palette.secondary,
        palette.line,
      );
    } else {
      drawSignalMotif(
        ctx,
        width * 0.82,
        height * 0.47,
        height * 0.52,
        palette.accent,
        palette.secondary,
        palette.line,
      );
    }

    // Header row: eyebrow badge + platform label
    ctx.font = `600 ${Math.round(Math.min(width, height) * 0.021)}px ${monoFont}`;
    const eyebrowW = ctx.measureText(eyebrow).width + 32;
    const badgeH = Math.round(Math.min(width, height) * 0.048);
    drawRoundedRect(ctx, padX, padY, eyebrowW, badgeH, 6);
    ctx.fillStyle = palette.accentSoft;
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = palette.isDark ? palette.accent : palette.accent === '#c2593a' ? '#9e4126' : '#0369a1';
    ctx.textBaseline = 'middle';
    ctx.fillText(eyebrow, padX + 16, padY + badgeH / 2 + 1);

    // Subtle platform label
    ctx.fillStyle = palette.inkMuted;
    ctx.font = `500 ${Math.round(Math.min(width, height) * 0.019)}px ${monoFont}`;
    const platW = ctx.measureText(platformTag).width;
    ctx.fillText(platformTag, width - padX - platW, padY + badgeH / 2 + 1);

    // Headline + vertical accent bar
    const textMaxW = isPortrait ? width - padX * 2 : isSquare ? width - padX * 2 : width * 0.6;
    const headTop = padY + badgeH + Math.round(height * (isPortrait ? 0.07 : 0.085));
    const headMaxH = isPortrait ? height * 0.36 : isSquare ? height * 0.44 : height * 0.46;
    const fitted = fitHeadline(
      ctx,
      displayHeadline,
      textMaxW - 22,
      headMaxH,
      isPortrait ? 86 : isSquare ? 82 : 76,
      36,
      isPortrait ? 5 : 4,
      sansFont,
    );

    const blockH = fitted.lines.length * fitted.lineHeight;
    ctx.fillStyle = palette.accent;
    drawRoundedRect(ctx, padX, headTop + 6, 7, Math.max(48, blockH - 12), 4);
    ctx.fill();

    ctx.fillStyle = palette.ink;
    ctx.font = `700 ${fitted.fontSize}px ${sansFont}`;
    ctx.textBaseline = 'top';
    fitted.lines.forEach((line, idx) => {
      ctx.fillText(line, padX + 26, headTop + idx * fitted.lineHeight);
    });

    // Supporting hook line
    let cursorY = headTop + blockH + Math.round(height * 0.038);
    if (subtitleText) {
      const subSize = isPortrait ? 28 : isSquare ? 26 : 24;
      ctx.font = `400 ${subSize}px ${sansFont}`;
      ctx.fillStyle = palette.inkMuted;
      const subLines = wrapLines(ctx, subtitleText, textMaxW, isPortrait ? 3 : 2);
      const subLH = Math.round(subSize * 1.42);
      subLines.forEach((line, idx) => {
        ctx.fillText(line, padX + 26, cursorY + idx * subLH);
      });
      cursorY += subLines.length * subLH;
    }

    // Bottom footer rule
    const footerY = height - padY - 38;
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, footerY - 22);
    ctx.lineTo(width - padX, footerY - 22);
    ctx.stroke();

    drawBrandMark(ctx, padX, footerY, 38, palette);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.ink;
    ctx.font = `700 ${Math.round(Math.min(width, height) * 0.029)}px ${sansFont}`;
    ctx.fillText(cleanTeam, padX + 52, footerY + 19);

    ctx.fillStyle = palette.inkMuted;
    ctx.font = `500 ${Math.round(Math.min(width, height) * 0.024)}px ${sansFont}`;
    const ctaW = ctx.measureText(ctaLabel).width;
    ctx.fillText(ctaLabel, width - padX - ctaW, footerY + 19);
  } else if (variant === 1) {
    // Layout 1: Split Poster Card
    const splitHorizontal = isPortrait;
    const panelSize = splitHorizontal ? Math.round(height * 0.28) : Math.round(width * 0.31);

    // Accent poster panel
    ctx.fillStyle =
      params.style === 'minimal'
        ? palette.bgAlt
        : params.style === 'dark-tech'
          ? '#0c4a6e'
          : palette.accent;
    if (splitHorizontal) {
      ctx.fillRect(0, 0, width, panelSize);
      drawSignalMotif(
        ctx,
        width * 0.5,
        panelSize * 0.52,
        Math.min(width, panelSize) * 0.72,
        '#ffffff',
        '#ffffff',
        'rgba(255,255,255,0.2)',
        true,
      );
    } else {
      ctx.fillRect(width - panelSize, 0, panelSize, height);
      // Subtle geometric overlay stripes inside panel
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      for (let i = -height; i < height * 2; i += 44) {
        ctx.beginPath();
        ctx.moveTo(width - panelSize, i);
        ctx.lineTo(width, i + panelSize * 0.5);
        ctx.stroke();
      }
      ctx.restore();

      drawSignalMotif(
        ctx,
        width - panelSize / 2,
        height * 0.48,
        Math.min(panelSize, height) * 0.66,
        '#ffffff',
        '#ffffff',
        'rgba(255,255,255,0.22)',
        true,
      );

      // Platform tag inside panel footer
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = `600 18px ${monoFont}`;
      ctx.textBaseline = 'middle';
      const pW = ctx.measureText(platformTag).width;
      ctx.fillText(platformTag, width - panelSize / 2 - pW / 2, height - padY);
    }

    const contentX = padX;
    const contentW = splitHorizontal ? width - padX * 2 : width - panelSize - padX * 1.85;
    const contentTop = splitHorizontal ? panelSize + Math.round(height * 0.075) : padY;

    // Eyebrow line
    ctx.fillStyle = palette.accent;
    ctx.fillRect(contentX, contentTop + 8, 36, 4);
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(Math.min(width, height) * 0.022)}px ${monoFont}`;
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText(eyebrow, contentX + 48, contentTop + 10);

    // Big high-contrast headline
    const headTop = contentTop + Math.round(height * (isPortrait ? 0.065 : 0.095));
    const headMaxH = splitHorizontal ? height * 0.36 : height * 0.48;
    const fitted = fitHeadline(
      ctx,
      displayHeadline,
      contentW,
      headMaxH,
      isPortrait ? 84 : isSquare ? 78 : 74,
      36,
      isPortrait ? 5 : 4,
      sansFont,
    );

    ctx.fillStyle = palette.ink;
    ctx.font = `700 ${fitted.fontSize}px ${sansFont}`;
    ctx.textBaseline = 'top';
    fitted.lines.forEach((line, idx) => {
      ctx.fillText(line, contentX, headTop + idx * fitted.lineHeight);
    });

    if (subtitleText) {
      const subY = headTop + fitted.lines.length * fitted.lineHeight + Math.round(height * 0.04);
      const subSize = isPortrait ? 27 : 23;
      ctx.font = `400 ${subSize}px ${sansFont}`;
      ctx.fillStyle = palette.inkMuted;
      const subLines = wrapLines(ctx, subtitleText, contentW, 2);
      subLines.forEach((line, idx) => {
        ctx.fillText(line, contentX, subY + idx * Math.round(subSize * 1.4));
      });
    }

    // Bottom brand strip
    const footY = height - padY - 36;
    drawBrandMark(ctx, contentX, footY, 36, palette);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.ink;
    ctx.font = `700 22px ${sansFont}`;
    ctx.fillText(cleanTeam, contentX + 48, footY + 18);

    ctx.fillStyle = palette.accent;
    ctx.font = `600 18px ${sansFont}`;
    const ctaW = ctx.measureText(ctaLabel).width;
    if (splitHorizontal) {
      ctx.fillText(ctaLabel, width - padX - ctaW, footY + 18);
    } else if (contentW > ctaW + 220) {
      ctx.fillText(ctaLabel, contentX + contentW - ctaW, footY + 18);
    }
  } else {
    // Layout 2: Framed Studio Card
    drawGlow(ctx, width * 0.2, height * 0.16, Math.max(width, height) * 0.55, palette.glowA);
    drawGlow(ctx, width * 0.85, height * 0.84, Math.max(width, height) * 0.5, palette.glowB);

    const frameMargin = Math.round(Math.min(width, height) * 0.055);
    const frameX = frameMargin;
    const frameY = frameMargin;
    const frameW = width - frameMargin * 2;
    const frameH = height - frameMargin * 2;

    drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 20);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle corner marks
    const tick = 18;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    const drawCorner = (cx: number, cy: number, dx: number, dy: number) => {
      ctx.beginPath();
      ctx.moveTo(cx + dx * tick, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * tick);
      ctx.stroke();
    };
    drawCorner(frameX + 20, frameY + 20, 1, 1);
    drawCorner(frameX + frameW - 20, frameY + 20, -1, 1);
    drawCorner(frameX + 20, frameY + frameH - 20, 1, -1);
    drawCorner(frameX + frameW - 20, frameY + frameH - 20, -1, -1);

    const innerX = frameX + Math.round(frameW * 0.075);
    const innerW = frameW - Math.round(frameW * 0.15);

    // Centered top eyebrow
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(Math.min(width, height) * 0.021)}px ${monoFont}`;
    const eyeW = ctx.measureText(eyebrow).width;
    ctx.fillStyle = palette.accent;
    ctx.fillText(eyebrow, width / 2 - eyeW / 2, frameY + Math.round(frameH * 0.14));

    // Oversized faint quote glyph
    ctx.fillStyle = palette.accentSoft;
    ctx.font = `700 ${Math.round(Math.min(width, height) * 0.24)}px ${sansFont}`;
    ctx.fillText('“', innerX - 18, frameY + Math.round(frameH * 0.34));

    // Centered headline
    const headMaxH = frameH * (isPortrait ? 0.44 : 0.46);
    const fitted = fitHeadline(
      ctx,
      displayHeadline,
      innerW,
      headMaxH,
      isPortrait ? 84 : isSquare ? 78 : 74,
      36,
      isPortrait ? 5 : 4,
      sansFont,
    );

    const totalTextH =
      fitted.lines.length * fitted.lineHeight +
      (subtitleText ? (isPortrait ? 92 : 76) : 0);
    const startY = frameY + (frameH - totalTextH) / 2 + Math.round(frameH * 0.01);

    ctx.fillStyle = palette.ink;
    ctx.font = `700 ${fitted.fontSize}px ${sansFont}`;
    ctx.textBaseline = 'top';
    fitted.lines.forEach((line, idx) => {
      const lw = ctx.measureText(line).width;
      ctx.fillText(line, width / 2 - lw / 2, startY + idx * fitted.lineHeight);
    });

    if (subtitleText) {
      const barY = startY + fitted.lines.length * fitted.lineHeight + 24;
      ctx.fillStyle = palette.accent;
      ctx.fillRect(width / 2 - 28, barY, 56, 3);

      const subSize = isPortrait ? 26 : 22;
      ctx.font = `400 ${subSize}px ${sansFont}`;
      ctx.fillStyle = palette.inkMuted;
      const subLines = wrapLines(ctx, subtitleText, innerW * 0.9, 2);
      subLines.forEach((line, idx) => {
        const lw = ctx.measureText(line).width;
        ctx.fillText(line, width / 2 - lw / 2, barY + 22 + idx * Math.round(subSize * 1.4));
      });
    }

    // Bottom centered brand footer
    const footCenterY = frameY + frameH - Math.round(frameH * 0.11);
    const footerStr = `${cleanTeam}  ·  ${ctaLabel}`;
    ctx.font = `600 ${Math.round(Math.min(width, height) * 0.023)}px ${sansFont}`;
    const fW = ctx.measureText(footerStr).width;
    drawBrandMark(ctx, width / 2 - (fW + 38) / 2, footCenterY - 14, 28, palette);
    ctx.fillStyle = palette.inkMuted;
    ctx.textBaseline = 'middle';
    ctx.fillText(footerStr, width / 2 - (fW + 38) / 2 + 40, footCenterY);
  }

  return canvas.toDataURL('image/png');
}
