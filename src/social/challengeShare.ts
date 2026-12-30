import type { StoredScore } from '../storage/db';
import {
  INSTRUMENT_THEMES,
  normalizeAccentPreset,
  type InstrumentThemeId,
} from '../styles/instrumentThemes';
import { formatDateDdMmYyyy } from '../utils/dateFormatter';

export type ChallengeMode = 'ARCADE' | 'BOSS_BAR' | 'BLITZ';

export interface ChallengePayload {
  mode: ChallengeMode;
  songTitle: string;
  instrument: string;
  barStart: number;
  barEnd: number;
  speed: number;
  accuracy: number;
  maxCombo: number;
  challengerName: string;
  date: string;
  blitzScore?: number;
}

export interface ScoreCardInput {
  title: string;
  subtitle?: string;
  instrumentLabel: string;
  accuracyPercent: number;
  maxCombo: number;
  speed: number;
  date: string;
  challengerName: string;
  mode: ChallengeMode;
  blitzScore?: number;
  barRangeLabel?: string;
}

interface WireChallengePayload {
  m: ChallengeMode;
  t: string;
  i: string;
  bs: number;
  be: number;
  sp: number;
  ac: number;
  mc: number;
  n: string;
  d: string;
  bz?: number;
}

const HASH_PREFIX = '#challenge=';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): Uint8Array {
  if (!/^[A-Za-z0-9\-_]+$/.test(encoded)) {
    throw new Error('Invalid base64url characters');
  }
  let base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) base64 += '=';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sanitizeFilenameSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 48) || 'track';
}

function isChallengeMode(v: unknown): v is ChallengeMode {
  return v === 'ARCADE' || v === 'BOSS_BAR' || v === 'BLITZ';
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hexNumberToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/**
 * Encodes strictly metadata fields (never fileBytes or alphaTex) into a compact URL-safe
 * `#challenge=...` hash fragment.
 */
export function encodeChallengeHash(payload: ChallengePayload): string {
  const barStart = Math.max(1, Math.round(payload.barStart || 1));
  const barEnd = Math.max(barStart, Math.round(payload.barEnd || barStart));
  const wire: WireChallengePayload = {
    m: isChallengeMode(payload.mode) ? payload.mode : 'ARCADE',
    t: String(payload.songTitle || 'Practice Track').trim().slice(0, 120),
    i: String(payload.instrument || 'Guitar').trim().slice(0, 32),
    bs: barStart,
    be: barEnd,
    sp: Math.round(clampNumber(Number(payload.speed) || 1, 0.1, 2.0) * 100) / 100,
    ac: Math.round(clampNumber(Number(payload.accuracy) || 0, 0, 100)),
    mc: Math.max(0, Math.round(Number(payload.maxCombo) || 0)),
    n: String(payload.challengerName || 'A Friend').trim().slice(0, 48) || 'A Friend',
    d: String(payload.date || formatDateDdMmYyyy(Date.now())).trim().slice(0, 16),
  };
  if (typeof payload.blitzScore === 'number' && Number.isFinite(payload.blitzScore)) {
    wire.bz = Math.max(0, Math.round(payload.blitzScore));
  }
  const bytes = new TextEncoder().encode(JSON.stringify(wire));
  return `${HASH_PREFIX}${toBase64Url(bytes)}`;
}

/**
 * Safely parses a `#challenge=...` hash or full URL string. Returns null on any invalid payload.
 */
export function decodeChallengeHash(hashOrUrl: string): ChallengePayload | null {
  if (!hashOrUrl || typeof hashOrUrl !== 'string') return null;
  const idx = hashOrUrl.indexOf(HASH_PREFIX);
  if (idx === -1) return null;
  const rawAfterPrefix = hashOrUrl.slice(idx + HASH_PREFIX.length);
  const encoded = rawAfterPrefix.split('&')[0].trim();
  if (!encoded || encoded.length > 2048) return null;

  try {
    const bytes = fromBase64Url(encoded);
    const jsonText = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(jsonText) as Partial<WireChallengePayload>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.t !== 'string' || !parsed.t.trim()) return null;
    if (typeof parsed.d !== 'string' || !parsed.d.trim()) return null;
    if (typeof parsed.ac !== 'number' || !Number.isFinite(parsed.ac) || parsed.ac < 0 || parsed.ac > 100) {
      return null;
    }
    if (typeof parsed.sp !== 'number' || !Number.isFinite(parsed.sp) || parsed.sp < 0.1 || parsed.sp > 2.0) {
      return null;
    }
    if (typeof parsed.bs !== 'number' || !Number.isFinite(parsed.bs) || parsed.bs < 1) {
      return null;
    }
    if (typeof parsed.be !== 'number' || !Number.isFinite(parsed.be) || parsed.be < parsed.bs) {
      return null;
    }
    if (typeof parsed.mc !== 'number' || !Number.isFinite(parsed.mc) || parsed.mc < 0) {
      return null;
    }

    const mode: ChallengeMode = isChallengeMode(parsed.m) ? parsed.m : 'ARCADE';
    const payload: ChallengePayload = {
      mode,
      songTitle: parsed.t.trim().slice(0, 120),
      instrument: typeof parsed.i === 'string' && parsed.i.trim() ? parsed.i.trim().slice(0, 32) : 'Guitar',
      barStart: Math.round(parsed.bs),
      barEnd: Math.round(parsed.be),
      speed: Math.round(parsed.sp * 100) / 100,
      accuracy: Math.round(parsed.ac),
      maxCombo: Math.round(parsed.mc),
      challengerName:
        typeof parsed.n === 'string' && parsed.n.trim() ? parsed.n.trim().slice(0, 48) : 'A Friend',
      date: parsed.d.trim().slice(0, 16),
    };
    if (typeof parsed.bz === 'number' && Number.isFinite(parsed.bz) && parsed.bz >= 0) {
      payload.blitzScore = Math.round(parsed.bz);
    }
    return payload;
  } catch {
    return null;
  }
}

export function buildChallengeUrl(payload: ChallengePayload, baseHref?: string): string {
  const source = baseHref ?? (typeof window !== 'undefined' ? window.location.href : 'https://localhost/');
  const withoutHash = source.split('#')[0];
  return `${withoutHash}${encodeChallengeHash(payload)}`;
}

export function formatChallengeBannerText(payload: ChallengePayload): string {
  if (payload.mode === 'BLITZ') {
    const score = payload.blitzScore ?? payload.accuracy;
    return `Challenge: Beat ${payload.challengerName}'s ${score} pts in 60-Second Blitz!`;
  }
  const barLabel = payload.barStart === payload.barEnd
    ? `Bar ${payload.barStart}`
    : `Bars ${payload.barStart}–${payload.barEnd}`;
  return `Challenge: Beat ${payload.challengerName}'s ${Math.round(payload.accuracy)}% on ${payload.songTitle} (${barLabel} at ${payload.speed.toFixed(1)}x)!`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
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

function truncateCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

/**
 * Renders a sleek 1080x640 theme-matched PNG score card onto an offscreen canvas.
 */
export function renderScoreCardPngDataUrl(
  input: ScoreCardInput,
  accentPreset: InstrumentThemeId | string
): string {
  const width = 1080;
  const height = 640;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const theme = INSTRUMENT_THEMES[normalizeAccentPreset(accentPreset)];
  const accentPrimary = theme.swatchPrimary;
  const accentSecondary = theme.swatchSecondary;
  const bodyGlow = hexNumberToCss(theme.rosetteAccentHex);

  // Studio dark background with theme-matched radial glow
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#070b14');
  bg.addColorStop(1, '#101827');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const radial = ctx.createRadialGradient(width * 0.72, height * 0.34, 40, width * 0.72, height * 0.34, 520);
  radial.addColorStop(0, `${bodyGlow}44`);
  radial.addColorStop(0.55, `${accentPrimary}18`);
  radial.addColorStop(1, 'rgba(7, 11, 20, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  drawRoundedRect(ctx, 40, 36, width - 80, height - 72, 28);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = `${accentPrimary}88`;
  ctx.stroke();

  // Top accent bar
  ctx.save();
  drawRoundedRect(ctx, 40, 36, width - 80, height - 72, 28);
  ctx.clip();
  const topBar = ctx.createLinearGradient(40, 0, width - 40, 0);
  topBar.addColorStop(0, accentPrimary);
  topBar.addColorStop(0.6, bodyGlow);
  topBar.addColorStop(1, accentSecondary);
  ctx.fillStyle = topBar;
  ctx.fillRect(40, 36, width - 80, 10);
  ctx.restore();

  // Header brand + challenger pill
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 20px Saira, Inter, system-ui, sans-serif';
  ctx.fillText('MADDS', 84, 98);

  const modeLabel = input.mode === 'BLITZ'
    ? '60-SECOND BLITZ'
    : input.mode === 'BOSS_BAR'
      ? 'BOSS BAR CHALLENGE'
      : 'ARCADE RUN';
  ctx.fillStyle = accentPrimary;
  ctx.font = '700 15px Inter, system-ui, sans-serif';
  ctx.fillText(modeLabel, 84, 126);

  // Challenger pill on right
  const challengerText = input.challengerName.trim() || 'Player 1';
  ctx.font = '700 20px Inter, system-ui, sans-serif';
  const pillW = Math.min(340, ctx.measureText(challengerText).width + 64);
  const pillX = width - 84 - pillW;
  drawRoundedRect(ctx, pillX, 74, pillW, 46, 23);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = accentPrimary;
  ctx.beginPath();
  ctx.arc(pillX + 24, 97, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.fillText(truncateCanvasText(ctx, challengerText, pillW - 52), pillX + 42, 104);

  // Song title & badges
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 50px Saira, Inter, system-ui, sans-serif';
  ctx.fillText(truncateCanvasText(ctx, input.title, 620), 84, 212);

  // Badges row
  let badgeX = 84;
  const badges = [input.instrumentLabel];
  if (input.barRangeLabel) badges.push(input.barRangeLabel);
  if (input.subtitle) badges.push(input.subtitle);
  ctx.font = '600 18px Inter, system-ui, sans-serif';
  for (const label of badges) {
    const bw = ctx.measureText(label).width + 32;
    drawRoundedRect(ctx, badgeX, 238, bw, 36, 18);
    ctx.fillStyle = `${accentPrimary}26`;
    ctx.fill();
    ctx.strokeStyle = `${accentPrimary}66`;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(label, badgeX + 16, 262);
    badgeX += bw + 12;
  }

  // Hero metric on the right
  const heroValue = input.mode === 'BLITZ'
    ? String(input.blitzScore ?? 0)
    : `${Math.round(input.accuracyPercent)}%`;
  const heroCaption = input.mode === 'BLITZ' ? 'BLITZ POINTS' : 'ACCURACY';
  ctx.textAlign = 'right';
  ctx.fillStyle = accentPrimary;
  ctx.font = '700 112px Saira, Inter, system-ui, sans-serif';
  ctx.fillText(heroValue, width - 84, 290);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px Inter, system-ui, sans-serif';
  ctx.fillText(heroCaption, width - 84, 322);
  ctx.textAlign = 'left';

  // 3 stat tiles
  const stats = [
    { label: 'MAX COMBO', value: `x${Math.max(0, Math.round(input.maxCombo))}` },
    { label: input.mode === 'BLITZ' ? 'ACCURACY' : 'SPEED', value: input.mode === 'BLITZ' ? `${Math.round(input.accuracyPercent)}%` : `${input.speed.toFixed(1)}x` },
    { label: 'DATE', value: input.date },
  ];
  const tileGap = 24;
  const tileW = (width - 168 - tileGap * 2) / 3;
  const tileY = 390;
  const tileH = 128;

  stats.forEach((stat, idx) => {
    const tx = 84 + idx * (tileW + tileGap);
    drawRoundedRect(ctx, tx, tileY, tileW, tileH, 20);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px Inter, system-ui, sans-serif';
    ctx.fillText(stat.label, tx + 24, tileY + 40);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 40px Saira, Inter, system-ui, sans-serif';
    ctx.fillText(stat.value, tx + 24, tileY + 94);
  });

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '600 18px Inter, system-ui, sans-serif';
  ctx.fillText('Music Anywhere — Daily Drills & Songs • Challenge me on MADDS!', 84, 574);

  ctx.textAlign = 'right';
  ctx.fillStyle = accentSecondary;
  ctx.font = '600 18px Inter, system-ui, sans-serif';
  ctx.fillText(theme.label, width - 84, 574);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function dataUrlToPngFile(dataUrl: string, filename: string): File {
  const parts = dataUrl.split(',');
  const base64 = parts[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes as BlobPart], filename, { type: 'image/png' });
}

function triggerDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

export async function shareOrDownloadPngCard(
  input: ScoreCardInput,
  accentPreset: InstrumentThemeId | string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const dataUrl = renderScoreCardPngDataUrl(input, accentPreset);
  const filename = `score-card-${sanitizeFilenameSlug(input.title)}-${input.date}.png`;
  const file = dataUrlToPngFile(dataUrl, filename);

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] });

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [file],
        title: `${input.title} — MADDS Score Card`,
        text: input.mode === 'BLITZ'
          ? `${input.challengerName} scored ${input.blitzScore ?? 0} pts in 60-Second Blitz — Challenge me on MADDS!`
          : `${input.challengerName} hit ${Math.round(input.accuracyPercent)}% on ${input.title} — Challenge me on MADDS!`,
      });
      return 'shared';
    } catch (err) {
      if (isAbortError(err)) return 'cancelled';
    }
  }

  triggerDownload(dataUrl, filename);
  return 'downloaded';
}

export async function shareChallengeLink(
  payload: ChallengePayload
): Promise<'shared' | 'copied' | 'cancelled'> {
  const url = buildChallengeUrl(payload);
  const text = `${formatChallengeBannerText(payload)} Challenge me on MADDS!`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'MADDS Challenge',
        text,
        url,
      });
      return 'shared';
    } catch (err) {
      if (isAbortError(err)) return 'cancelled';
    }
  }

  const combined = `${text}\n${url}`;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(combined);
      return 'copied';
    } catch {
      // Fallback below
    }
  }

  const ta = document.createElement('textarea');
  ta.value = combined;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
  } finally {
    ta.remove();
  }
  return 'copied';
}

function guessMimeForScoreFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mid') || lower.endsWith('.midi')) return 'audio/midi';
  if (lower.endsWith('.musicxml') || lower.endsWith('.xml')) return 'application/xml';
  if (lower.endsWith('.atex') || lower.endsWith('.txt')) return 'text/plain';
  return 'application/octet-stream';
}

export function buildShareableScoreFile(score: StoredScore): File {
  const slug = sanitizeFilenameSlug(score.title);
  if (score.fileBytes) {
    const ext = score.fileFormat.toLowerCase().replace(/[^a-z0-9]/g, '') || 'gp';
    const filename = score.sourceFileName?.trim() || `${slug}.${ext}`;
    const mime = guessMimeForScoreFilename(filename);
    return new File([new Uint8Array(score.fileBytes) as BlobPart], filename, { type: mime });
  }
  const filename = `${slug}.atex`;
  return new File([score.alphaTex ?? ''], filename, { type: 'text/plain' });
}

export async function shareOrDownloadScoreFile(
  score: StoredScore
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = buildShareableScoreFile(score);
  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] });

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [file],
        title: score.title,
      });
      return 'shared';
    } catch (err) {
      if (isAbortError(err)) return 'cancelled';
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    triggerDownload(objectUrl, file.name);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
  return 'downloaded';
}
