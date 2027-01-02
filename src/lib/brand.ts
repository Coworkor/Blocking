/**
 * Canonical BLOCKING Brand Identity Geometry — Plan A: "The Signal Gate Monolith"
 *
 * Built strictly on a 64x64 master grid with 4px modulus so every edge lands
 * on exact integer pixels at 16x16, 32x32, 48x48, 64x64, 180x180, and 512x512.
 *
 * - Structural Monolith `B` (evenodd): outer asymmetric stepped block + 2 horizontal redaction apertures
 * - Signal Keystone Block: 12x12 detached square at (44, 8) completing the 48x48 Swiss square (8..56)
 */

export const SIGNAL_GATE_VIEWBOX = '0 0 64 64';

export const SIGNAL_GATE_MONOLITH_PATH =
  'M8 8H40V32H56V56H8V8ZM20 16V24H32V16H20ZM20 40V48H44V40H20Z';

export const SIGNAL_GATE_KEYSTONE = {
  x: 44,
  y: 8,
  width: 12,
  height: 12,
} as const;

export const BRAND_COLORS = {
  obsidian: '#09090b',
  obsidianElevated: '#111114',
  obsidianGrid: '#18181b',
  obsidianBorder: '#27272a',
  swissWhite: '#ffffff',
  lightBorder: '#e4e4e7',
  inkDark: '#fafafa',
  inkLight: '#09090b',
  mutedDark: '#a1a1aa',
  mutedLight: '#52525b',
  vermilion: '#ff4d00',
  indigo: '#7c3aed',
  telemetryCyan: '#38bdf8',
  archivalMat: '#f4f1ea',
} as const;

export interface SignalGateSvgOptions {
  size?: number;
  ink?: string;
  accent?: string;
  tileBg?: string;
  tileBorder?: string;
}

/**
 * Deterministic pure-string SVG generator for SSR routes (/api/og, /api/media fallback, RSS/HTML).
 */
export function renderSignalGateSvg({
  size = 64,
  ink = BRAND_COLORS.inkDark,
  accent = BRAND_COLORS.vermilion,
  tileBg,
  tileBorder,
}: SignalGateSvgOptions = {}): string {
  const tileMarkup = tileBg
    ? tileBorder
      ? `<rect width="64" height="64" fill="${tileBg}"/><rect x="0.5" y="0.5" width="63" height="63" fill="none" stroke="${tileBorder}" stroke-width="1"/>`
      : `<rect width="64" height="64" fill="${tileBg}"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${SIGNAL_GATE_VIEWBOX}" fill="none">${tileMarkup}<path fill-rule="evenodd" clip-rule="evenodd" d="${SIGNAL_GATE_MONOLITH_PATH}" fill="${ink}"/><rect x="${SIGNAL_GATE_KEYSTONE.x}" y="${SIGNAL_GATE_KEYSTONE.y}" width="${SIGNAL_GATE_KEYSTONE.width}" height="${SIGNAL_GATE_KEYSTONE.height}" fill="${accent}"/></svg>`;
}
