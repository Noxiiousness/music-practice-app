export type InstrumentThemeId =
  | 'sunburst'
  | 'fiesta-red'
  | 'lake-placid-blue'
  | 'butterscotch'
  | 'olympic-white'
  | 'midnight-obsidian';

export interface InstrumentThemeSpec {
  id: InstrumentThemeId;
  label: string;
  swatchPrimary: string;
  swatchSecondary: string;
  bodyColorHex: number;
  bodyRoughness: number;
  bodyMetalness: number;
  useSunburstTexture?: boolean;
  pickguardColorHex: number;
  pickguardUsePearloid?: boolean;
  pickguardRoughness: number;
  bindingColorHex: number;
  rosetteAccentHex: number;
}

export const INSTRUMENT_THEMES: Record<InstrumentThemeId, InstrumentThemeSpec> = {
  sunburst: {
    id: 'sunburst',
    label: 'Classic Sunburst',
    swatchPrimary: '#d97706',
    swatchSecondary: '#4a1d0b',
    bodyColorHex: 0x9a4b16,
    bodyRoughness: 0.24,
    bodyMetalness: 0.14,
    useSunburstTexture: true,
    pickguardColorHex: 0x451a08,
    pickguardRoughness: 0.28,
    bindingColorHex: 0xf5e6c8,
    rosetteAccentHex: 0xd97706,
  },
  'fiesta-red': {
    id: 'fiesta-red',
    label: 'Fiesta Red',
    swatchPrimary: '#e14d3c',
    swatchSecondary: '#d9f0e1',
    bodyColorHex: 0xde4638,
    bodyRoughness: 0.22,
    bodyMetalness: 0.22,
    pickguardColorHex: 0xdef0e4,
    pickguardUsePearloid: false,
    pickguardRoughness: 0.28,
    bindingColorHex: 0xf8f3e6,
    rosetteAccentHex: 0xe14d3c,
  },
  'lake-placid-blue': {
    id: 'lake-placid-blue',
    label: 'Lake Placid Blue',
    swatchPrimary: '#1e5fa8',
    swatchSecondary: '#dce4ee',
    bodyColorHex: 0x1b599e,
    bodyRoughness: 0.2,
    bodyMetalness: 0.56,
    pickguardColorHex: 0xeaf0f6,
    pickguardUsePearloid: true,
    pickguardRoughness: 0.24,
    bindingColorHex: 0xe2e8f0,
    rosetteAccentHex: 0x3b82f6,
  },
  butterscotch: {
    id: 'butterscotch',
    label: 'Butterscotch',
    swatchPrimary: '#e3a73b',
    swatchSecondary: '#18181b',
    bodyColorHex: 0xe2a83d,
    bodyRoughness: 0.28,
    bodyMetalness: 0.08,
    pickguardColorHex: 0x141418,
    pickguardRoughness: 0.52,
    bindingColorHex: 0x27272a,
    rosetteAccentHex: 0xd99b26,
  },
  'olympic-white': {
    id: 'olympic-white',
    label: 'Olympic White',
    swatchPrimary: '#f2ece0',
    swatchSecondary: '#c89b3c',
    bodyColorHex: 0xf1eadb,
    bodyRoughness: 0.22,
    bodyMetalness: 0.1,
    pickguardColorHex: 0x1a1715,
    pickguardRoughness: 0.34,
    bindingColorHex: 0xe5c98a,
    rosetteAccentHex: 0xc89b3c,
  },
  'midnight-obsidian': {
    id: 'midnight-obsidian',
    label: 'Midnight Obsidian',
    swatchPrimary: '#1e293b',
    swatchSecondary: '#14b8a6',
    bodyColorHex: 0x141a24,
    bodyRoughness: 0.24,
    bodyMetalness: 0.42,
    pickguardColorHex: 0x0b1018,
    pickguardRoughness: 0.36,
    bindingColorHex: 0x14b8a6,
    rosetteAccentHex: 0x14b8a6,
  },
};

export const INSTRUMENT_THEME_LIST: InstrumentThemeSpec[] = [
  INSTRUMENT_THEMES.sunburst,
  INSTRUMENT_THEMES['fiesta-red'],
  INSTRUMENT_THEMES['lake-placid-blue'],
  INSTRUMENT_THEMES.butterscotch,
  INSTRUMENT_THEMES['olympic-white'],
  INSTRUMENT_THEMES['midnight-obsidian'],
];

const LEGACY_ACCENT_MAP: Record<string, InstrumentThemeId> = {
  cobalt: 'lake-placid-blue',
  emerald: 'midnight-obsidian',
  amber: 'sunburst',
  crimson: 'fiesta-red',
  violet: 'lake-placid-blue',
};

export function normalizeAccentPreset(raw: unknown): InstrumentThemeId {
  if (typeof raw === 'string') {
    if (raw in INSTRUMENT_THEMES) return raw as InstrumentThemeId;
    if (raw in LEGACY_ACCENT_MAP) return LEGACY_ACCENT_MAP[raw];
  }
  return 'lake-placid-blue';
}
