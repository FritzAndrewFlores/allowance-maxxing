import { updateUserProfile } from '../services/firestore'

export interface ThemeTokens {
  '--color-zinc-950': string
  '--color-zinc-900': string
  '--color-zinc-800': string
  '--color-zinc-700': string
  '--color-zinc-600': string
  '--color-zinc-500': string
  '--color-zinc-400': string
  '--color-zinc-300': string
  '--color-zinc-200': string
  '--color-zinc-100': string
  '--color-zinc-50': string
  '--color-emerald-500': string
  '--color-emerald-400': string
  '--color-emerald-300': string
  '--color-emerald-200': string
  '--color-rose-500': string
  '--color-rose-400': string
  '--color-rose-300': string
  '--color-rose-200': string
  '--color-amber-500': string
  '--color-amber-400': string
  '--color-amber-300': string
  '--color-amber-200': string
  '--color-sky-500': string
  '--color-sky-400': string
  '--color-sky-300': string
  '--color-sky-200': string
  '--badge-fg': string
  '--chart-cat-1': string
  '--chart-cat-2': string
  '--chart-cat-3': string
  '--chart-cat-4': string
  '--chart-cat-5': string
  '--chart-cat-6': string
  '--chart-cat-7': string
  '--chart-cat-8': string
  '--chart-cat-9': string
}

export interface AutoThemeEntry {
  readonly id: 'auto'
  readonly name: string
  readonly group: 'auto'
}

export interface ConcreteThemeEntry {
  readonly id: string
  readonly name: string
  readonly group: 'dark' | 'light'
  readonly tokens: Readonly<ThemeTokens>
}

/**
 * Curated Neobank theme suite — 3 high-contrast dark themes + 3 crisp WCAG AA+
 * light themes designed specifically for the minimalist Neobank UI.
 */
export const THEME_REGISTRY = [
  {
    id: 'auto',
    name: 'Auto',
    group: 'auto',
  },
  {
    id: 'neobank-obsidian',
    name: 'Neobank Obsidian',
    group: 'dark',
    tokens: {
      '--color-zinc-950': '#040706',
      '--color-zinc-900': '#0c1311',
      '--color-zinc-800': '#1c2b27',
      '--color-zinc-700': '#2a403a',
      '--color-zinc-600': '#46615a',
      '--color-zinc-500': '#8ba69f',
      '--color-zinc-400': '#a8bfb9',
      '--color-zinc-300': '#cadad5',
      '--color-zinc-200': '#e2ece9',
      '--color-zinc-100': '#f1f7f5',
      '--color-zinc-50': '#ffffff',
      '--color-emerald-500': '#10b981',
      '--color-emerald-400': '#34d399',
      '--color-emerald-300': '#6ee7b7',
      '--color-emerald-200': '#a7f3d0',
      '--color-rose-500': '#f43f5e',
      '--color-rose-400': '#fb7185',
      '--color-rose-300': '#fda4af',
      '--color-rose-200': '#fecdd3',
      '--color-amber-500': '#f59e0b',
      '--color-amber-400': '#fbbf24',
      '--color-amber-300': '#fcd34d',
      '--color-amber-200': '#fde68a',
      '--color-sky-500': '#0ea5e9',
      '--color-sky-400': '#38bdf8',
      '--color-sky-300': '#7dd3fc',
      '--color-sky-200': '#bae6fd',
      '--badge-fg': '#040706',
      '--chart-cat-1': '#34d399',
      '--chart-cat-2': '#38bdf8',
      '--chart-cat-3': '#fb923c',
      '--chart-cat-4': '#a78bfa',
      '--chart-cat-5': '#fbbf24',
      '--chart-cat-6': '#2dd4bf',
      '--chart-cat-7': '#fb7185',
      '--chart-cat-8': '#818cf8',
      '--chart-cat-9': '#94a3b8',
    },
  },
  {
    id: 'midnight-cobalt',
    name: 'Midnight Cobalt',
    group: 'dark',
    tokens: {
      '--color-zinc-950': '#050812',
      '--color-zinc-900': '#0d1424',
      '--color-zinc-800': '#1e2c48',
      '--color-zinc-700': '#2c4068',
      '--color-zinc-600': '#496394',
      '--color-zinc-500': '#8ea6d1',
      '--color-zinc-400': '#aec2e4',
      '--color-zinc-300': '#cddaf2',
      '--color-zinc-200': '#e3ebfa',
      '--color-zinc-100': '#f1f5ff',
      '--color-zinc-50': '#ffffff',
      '--color-emerald-500': '#3b82f6',
      '--color-emerald-400': '#60a5fa',
      '--color-emerald-300': '#93c5fd',
      '--color-emerald-200': '#bfdbfe',
      '--color-rose-500': '#f43f5e',
      '--color-rose-400': '#fb7185',
      '--color-rose-300': '#fda4af',
      '--color-rose-200': '#fecdd3',
      '--color-amber-500': '#f59e0b',
      '--color-amber-400': '#fbbf24',
      '--color-amber-300': '#fcd34d',
      '--color-amber-200': '#fde68a',
      '--color-sky-500': '#06b6d4',
      '--color-sky-400': '#22d3ee',
      '--color-sky-300': '#67e8f9',
      '--color-sky-200': '#a5f3fc',
      '--badge-fg': '#050812',
      '--chart-cat-1': '#60a5fa',
      '--chart-cat-2': '#22d3ee',
      '--chart-cat-3': '#fb923c',
      '--chart-cat-4': '#c084fc',
      '--chart-cat-5': '#fbbf24',
      '--chart-cat-6': '#34d399',
      '--chart-cat-7': '#fb7185',
      '--chart-cat-8': '#818cf8',
      '--chart-cat-9': '#94a3b8',
    },
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian Gold',
    group: 'dark',
    tokens: {
      '--color-zinc-950': '#080705',
      '--color-zinc-900': '#14120e',
      '--color-zinc-800': '#2c261d',
      '--color-zinc-700': '#42392b',
      '--color-zinc-600': '#6b5d47',
      '--color-zinc-500': '#b0a28c',
      '--color-zinc-400': '#c7bba7',
      '--color-zinc-300': '#ded4c4',
      '--color-zinc-200': '#ede6da',
      '--color-zinc-100': '#f7f3eb',
      '--color-zinc-50': '#ffffff',
      '--color-emerald-500': '#d97706',
      '--color-emerald-400': '#f59e0b',
      '--color-emerald-300': '#fbbf24',
      '--color-emerald-200': '#fde68a',
      '--color-rose-500': '#f43f5e',
      '--color-rose-400': '#fb7185',
      '--color-rose-300': '#fda4af',
      '--color-rose-200': '#fecdd3',
      '--color-amber-500': '#eab308',
      '--color-amber-400': '#facc15',
      '--color-amber-300': '#fde047',
      '--color-amber-200': '#fef08a',
      '--color-sky-500': '#38bdf8',
      '--color-sky-400': '#7dd3fc',
      '--color-sky-300': '#bae6fd',
      '--color-sky-200': '#e0f2fe',
      '--badge-fg': '#080705',
      '--chart-cat-1': '#fbbf24',
      '--chart-cat-2': '#34d399',
      '--chart-cat-3': '#38bdf8',
      '--chart-cat-4': '#fb7185',
      '--chart-cat-5': '#c084fc',
      '--chart-cat-6': '#fb923c',
      '--chart-cat-7': '#2dd4bf',
      '--chart-cat-8': '#f472b6',
      '--chart-cat-9': '#b0a28c',
    },
  },
  {
    id: 'neobank-mint',
    name: 'Neobank Mint',
    group: 'light',
    tokens: {
      '--color-zinc-950': '#eef5f3',
      '--color-zinc-900': '#ffffff',
      '--color-zinc-800': '#c5d6d1',
      '--color-zinc-700': '#a5bdb7',
      '--color-zinc-600': '#6f8783',
      '--color-zinc-500': '#465e5b',
      '--color-zinc-400': '#2f4745',
      '--color-zinc-300': '#1d3433',
      '--color-zinc-200': '#112626',
      '--color-zinc-100': '#0b1e1e',
      '--color-zinc-50': '#051414',
      '--color-emerald-500': '#0b2929',
      '--color-emerald-400': '#047857',
      '--color-emerald-300': '#065f46',
      '--color-emerald-200': '#064e3b',
      '--color-rose-500': '#be123c',
      '--color-rose-400': '#b91c3c',
      '--color-rose-300': '#9f1239',
      '--color-rose-200': '#881337',
      '--color-amber-500': '#b45309',
      '--color-amber-400': '#a14807',
      '--color-amber-300': '#8a3d06',
      '--color-amber-200': '#713205',
      '--color-sky-500': '#0369a1',
      '--color-sky-400': '#0369a1',
      '--color-sky-300': '#075985',
      '--color-sky-200': '#0c4a6e',
      '--badge-fg': '#ffffff',
      '--chart-cat-1': '#059669',
      '--chart-cat-2': '#0284c7',
      '--chart-cat-3': '#ea580c',
      '--chart-cat-4': '#7c3aed',
      '--chart-cat-5': '#d97706',
      '--chart-cat-6': '#0d9488',
      '--chart-cat-7': '#db2777',
      '--chart-cat-8': '#4f46e5',
      '--chart-cat-9': '#475569',
    },
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Slate',
    group: 'light',
    tokens: {
      '--color-zinc-950': '#edf1f7',
      '--color-zinc-900': '#ffffff',
      '--color-zinc-800': '#c8d3e3',
      '--color-zinc-700': '#a8b8cf',
      '--color-zinc-600': '#6f8099',
      '--color-zinc-500': '#475569',
      '--color-zinc-400': '#334155',
      '--color-zinc-300': '#1e293b',
      '--color-zinc-200': '#131d2e',
      '--color-zinc-100': '#0d1524',
      '--color-zinc-50': '#070d18',
      '--color-emerald-500': '#0f2952',
      '--color-emerald-400': '#1d4ed8',
      '--color-emerald-300': '#1e40af',
      '--color-emerald-200': '#1e3a8a',
      '--color-rose-500': '#be123c',
      '--color-rose-400': '#be123c',
      '--color-rose-300': '#9f1239',
      '--color-rose-200': '#881337',
      '--color-amber-500': '#b45309',
      '--color-amber-400': '#a14807',
      '--color-amber-300': '#8a3d06',
      '--color-amber-200': '#713205',
      '--color-sky-500': '#0284c7',
      '--color-sky-400': '#0369a1',
      '--color-sky-300': '#075985',
      '--color-sky-200': '#0c4a6e',
      '--badge-fg': '#ffffff',
      '--chart-cat-1': '#2563eb',
      '--chart-cat-2': '#0d9488',
      '--chart-cat-3': '#ea580c',
      '--chart-cat-4': '#7c3aed',
      '--chart-cat-5': '#d97706',
      '--chart-cat-6': '#0284c7',
      '--chart-cat-7': '#db2777',
      '--chart-cat-8': '#059669',
      '--chart-cat-9': '#475569',
    },
  },
  {
    id: 'warm-sand',
    name: 'Warm Sand',
    group: 'light',
    tokens: {
      '--color-zinc-950': '#f3eee6',
      '--color-zinc-900': '#ffffff',
      '--color-zinc-800': '#d7cebe',
      '--color-zinc-700': '#bdb09c',
      '--color-zinc-600': '#847664',
      '--color-zinc-500': '#574a3b',
      '--color-zinc-400': '#40362a',
      '--color-zinc-300': '#2b231b',
      '--color-zinc-200': '#1e1812',
      '--color-zinc-100': '#17120c',
      '--color-zinc-50': '#0e0a06',
      '--color-emerald-500': '#1b2e28',
      '--color-emerald-400': '#0f766e',
      '--color-emerald-300': '#115e59',
      '--color-emerald-200': '#134e4a',
      '--color-rose-500': '#be2937',
      '--color-rose-400': '#b22230',
      '--color-rose-300': '#961c28',
      '--color-rose-200': '#7a151f',
      '--color-amber-500': '#a8550a',
      '--color-amber-400': '#964b08',
      '--color-amber-300': '#7f3e06',
      '--color-amber-200': '#663105',
      '--color-sky-500': '#1d6182',
      '--color-sky-400': '#185471',
      '--color-sky-300': '#13455e',
      '--color-sky-200': '#0e364a',
      '--badge-fg': '#ffffff',
      '--chart-cat-1': '#0f766e',
      '--chart-cat-2': '#c2410c',
      '--chart-cat-3': '#1d6182',
      '--chart-cat-4': '#be2937',
      '--chart-cat-5': '#7c3aed',
      '--chart-cat-6': '#a8550a',
      '--chart-cat-7': '#059669',
      '--chart-cat-8': '#9d174d',
      '--chart-cat-9': '#574a3b',
    },
  },
] as const satisfies ReadonlyArray<AutoThemeEntry | ConcreteThemeEntry>

export type ThemeEntry = (typeof THEME_REGISTRY)[number]
export type ThemeId = ThemeEntry['id']
export type ResolvedThemeId = Exclude<ThemeId, 'auto'>

export const DEFAULT_THEME: ThemeId = 'neobank-obsidian'
export const THEME_STORAGE_KEY = 'am_theme'
const LAST_DARK_THEME_KEY = 'am_last_dark_theme'
const LAST_LIGHT_THEME_KEY = 'am_last_light_theme'

export const AUTO_LIGHT_TARGET: ResolvedThemeId = 'neobank-mint'
export const AUTO_DARK_TARGET: ResolvedThemeId = 'neobank-obsidian'

type ResolvedThemeEntry = Extract<ThemeEntry, { group: 'dark' | 'light' }>

const CONCRETE_BY_ID = new Map<ResolvedThemeId, ResolvedThemeEntry>(
  THEME_REGISTRY.filter(
    (entry): entry is ResolvedThemeEntry => entry.group !== 'auto',
  ).map((entry) => [entry.id, entry]),
)

export function isValidThemeId(val: unknown): val is ThemeId {
  return typeof val === 'string' && THEME_REGISTRY.some((t) => t.id === val)
}

/**
 * Single migration path for any removed or unknown saved theme ID.
 * Safely falls back to DEFAULT_THEME ('neobank-obsidian') without throwing.
 */
export function normalizeThemeId(val: unknown): ThemeId {
  return isValidThemeId(val) ? val : DEFAULT_THEME
}

export function getThemeEntry(themeId: ThemeId): ThemeEntry {
  return (
    THEME_REGISTRY.find((t) => t.id === themeId) ?? THEME_REGISTRY[0]
  )
}

export function getSystemPreferredTheme(): ResolvedThemeId {
  if (typeof window === 'undefined') return AUTO_DARK_TARGET
  return window.matchMedia('(prefers-color-scheme: light)').matches
    ? AUTO_LIGHT_TARGET
    : AUTO_DARK_TARGET
}

export function resolveThemeId(themeId: ThemeId): ResolvedThemeId {
  return themeId === 'auto' ? getSystemPreferredTheme() : themeId
}

export function isDarkThemeId(themeId: ThemeId): boolean {
  const resolved = resolveThemeId(normalizeThemeId(themeId))
  const entry = CONCRETE_BY_ID.get(resolved)
  return entry ? entry.group === 'dark' : true
}

/**
 * Picks the opposite-polarity theme for the 1-tap Light/Dark switch,
 * remembering the user's most recently selected dark & light themes.
 */
export function getToggleTargetTheme(currentTheme: ThemeId): ResolvedThemeId {
  const currentlyDark = isDarkThemeId(currentTheme)
  const targetGroup = currentlyDark ? 'light' : 'dark'
  const fallback = currentlyDark ? AUTO_LIGHT_TARGET : AUTO_DARK_TARGET
  const key = currentlyDark ? LAST_LIGHT_THEME_KEY : LAST_DARK_THEME_KEY

  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(key)
      if (stored && isValidThemeId(stored) && stored !== 'auto') {
        const entry = CONCRETE_BY_ID.get(stored)
        if (entry?.group === targetGroup) return stored
      }
    } catch {
      // ignore storage errors
    }
  }
  return fallback
}

/**
 * Derives the 3-dot accent pill colors directly from real THEME_REGISTRY tokens.
 */
export function getThemePillTokens(themeId: ResolvedThemeId): {
  surface: string
  border: string
  accentDot: string
  secondaryDot: string
  tertiaryDot: string
  textDot: string
} {
  const entry =
    CONCRETE_BY_ID.get(themeId) ?? CONCRETE_BY_ID.get(AUTO_DARK_TARGET)!
  const t = entry.tokens
  return {
    surface: t['--color-zinc-950'],
    border: t['--color-zinc-800'],
    accentDot: t['--color-emerald-400'],
    secondaryDot: t['--color-sky-400'],
    tertiaryDot: t['--color-amber-400'],
    textDot: t['--color-zinc-50'],
  }
}

let transitionTimer: number | null = null

/**
 * Single place where theme tokens are applied to the document.
 * Preview callers pass `{ transition: true, updateMeta: false }` so previews
 * never touch localStorage, Firestore, or the PWA theme-color meta tag.
 */
export function applyThemeToDocument(
  themeId: ThemeId,
  options: { transition?: boolean; updateMeta?: boolean } = {},
): ResolvedThemeId {
  const { transition = false, updateMeta = true } = options
  const normalized = normalizeThemeId(themeId)
  const resolved = resolveThemeId(normalized)

  if (typeof document === 'undefined') return resolved

  const entry =
    CONCRETE_BY_ID.get(resolved) ?? CONCRETE_BY_ID.get(AUTO_DARK_TARGET)!
  const root = document.documentElement

  if (transition) {
    root.classList.add('theme-transitioning')
    if (transitionTimer !== null) {
      window.clearTimeout(transitionTimer)
    }
    transitionTimer = window.setTimeout(() => {
      root.classList.remove('theme-transitioning')
      transitionTimer = null
    }, 220)
  }

  root.style.colorScheme = entry.group
  root.setAttribute('data-theme', entry.id)
  for (const [token, value] of Object.entries(entry.tokens)) {
    root.style.setProperty(token, value)
  }

  if (entry.group === 'light') {
    root.classList.remove('dark')
  } else {
    root.classList.add('dark')
  }

  if (updateMeta) {
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', entry.tokens['--color-zinc-950'])
    }
  }

  return resolved
}

/**
 * Single place where the saved theme is read from localStorage.
 * Migrates any removed theme ID in place.
 */
export function readSavedTheme(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (!raw) return DEFAULT_THEME
    const normalized = normalizeThemeId(raw)
    if (normalized !== raw) {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized)
    }
    return normalized
  } catch {
    return DEFAULT_THEME
  }
}

/**
 * Single place where a committed theme is persisted to localStorage and Firestore.
 */
export function saveThemePreference(
  themeId: ThemeId,
  uid?: string | null,
): void {
  const normalized = normalizeThemeId(themeId)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized)
      if (normalized !== 'auto') {
        const entry = CONCRETE_BY_ID.get(normalized)
        if (entry) {
          window.localStorage.setItem(
            entry.group === 'dark' ? LAST_DARK_THEME_KEY : LAST_LIGHT_THEME_KEY,
            entry.id,
          )
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  if (uid) {
    updateUserProfile(uid, { theme: normalized }).catch((err) => {
      console.error('Failed to sync theme:', err)
    })
  }
}
