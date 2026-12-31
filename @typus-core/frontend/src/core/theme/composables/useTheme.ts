import { ref, computed, watch } from 'vue'
import { useDynamicConfig } from '@/shared/composables/useDynamicConfig'
import themesManifest from '@/auto-themes.json'

const isDebugMode = import.meta.env.DEV

type ThemeManifestEntry = (typeof themesManifest)[number]
type ThemeNames = ThemeManifestEntry['name']
const THEME_KEY = 'app-theme'

const themeEntries: ThemeManifestEntry[] = themesManifest

if (!themeEntries.length) {
  throw new Error('[useTheme] No theme manifest entries found. Ensure src/auto-themes.json is generated (run: npm run build:themes)')
}

const findFallbackTheme = (): ThemeNames => {
  if (typeof document !== 'undefined') {
    const domTheme = document.documentElement.getAttribute('data-theme') as ThemeNames | null
    if (domTheme && themeEntries.some(entry => entry.name === domTheme)) {
      return domTheme
    }
  }

  // Use theme with default: true, or first available theme
  const defaultTheme = themeEntries.find(entry => (entry as any).default === true)
  return defaultTheme?.name || themeEntries[0]?.name || 'default'
}

const fallbackThemeName: ThemeNames = findFallbackTheme()
const themeMap = new Map<ThemeNames, ThemeManifestEntry>(
  themeEntries.map(entry => [entry.name, entry])
)

/**
 * Is this a theme this build actually has?
 *
 * The manifest is the whole truth here, and it is checked against the ORIGINAL entries rather than
 * against themeMap, which used to be written to at runtime. index.html links every theme's
 * stylesheets at build time from the same step that writes auto-themes.json, so a name outside the
 * manifest has no CSS on the page at all: adopting one cannot produce anything but an unstyled
 * application.
 */
const isKnownTheme = (name: string | null | undefined): name is ThemeNames =>
  !!name && themeEntries.some(entry => entry.name === name)

/**
 * Forget the stored preference, leaving resolution to fall through to the deployment's own default.
 *
 * WHY THIS EXISTS: logging out used to call setTheme('light-theme') - the engine's stock name,
 * hardcoded in authStore - which wrote a theme this product may not ship into localStorage as
 * though the person had chosen it. From then on every visit lost to that value and the
 * deployment's ui.theme was never consulted again, so the app stayed unstyled until somebody
 * cleared their site data. The engine cannot know what a product ships; it can only stop having an
 * opinion.
 */
export const clearStoredTheme = (): void => {
  try {
    localStorage.removeItem(THEME_KEY)
  } catch {
    // A browser refusing localStorage is not a reason to fail a logout.
  }
}

// Function to get theme with proper priority order
async function getInitialTheme(): Promise<ThemeNames> {
  // 🎯 PRIORITY 1: Check window.__ACTIVE_THEME__ (set by backend in HTML)
  if (typeof window !== 'undefined' && (window as any).__ACTIVE_THEME__) {
    const backendTheme = (window as any).__ACTIVE_THEME__ as ThemeNames

    if (isKnownTheme(backendTheme)) {
      logger.info('[useTheme] Using theme from backend (window.__ACTIVE_THEME__)', { theme: backendTheme })
      return backendTheme
    }

    // NOT registered dynamically any more. This used to invent a manifest entry for whatever the
    // backend named, and the invented theme has no stylesheets in this build - so the page rendered
    // with no tokens at all and nothing said why.
    logger.error('[useTheme] The backend named a theme this build does not have; falling through', {
      theme: backendTheme,
      available: themeEntries.map(entry => entry.name)
    })
  }

  // 2. Check localStorage (user preference)
  const storedTheme = localStorage.getItem(THEME_KEY)
  if (isKnownTheme(storedTheme)) {
    return storedTheme
  }
  if (storedTheme) {
    // THIS IS THE LINE THAT HEALS A BROWSER THAT ALREADY HOLDS A BAD VALUE. Without removing it,
    // the same check would reject the same value on every future visit and the person would keep
    // a preference they never expressed, for a theme that does not exist.
    logger.warn('[useTheme] Stored theme is not in this build; forgetting it', { theme: storedTheme })
    clearStoredTheme()
  }

  // 3. Check database config (skip for cached pages)
  if (!window.__IS_CACHED_PAGE__) {
    try {
      const { fetchConfig, uiTheme } = useDynamicConfig()
      await fetchConfig()
      const dbTheme = uiTheme.value as ThemeNames
      if (dbTheme && themeMap.has(dbTheme)) {
        return dbTheme
      }
    } catch (error) {
      logger.warn('[useTheme] Failed to load theme from config, using fallback', error)
    }
  }

  // 4. Finally use fallback
  return fallbackThemeName
}

const currentThemeName = ref<ThemeNames>(fallbackThemeName)

// Initialize theme asynchronously
// Started a microtask later, not while this module is being evaluated: the logger imports useApi, which
// leads back here, so in the built bundle this line runs before the logger exists. The very first page
// of a browser without a stored theme then ended in "Cannot access '_' before initialization".
Promise.resolve().then(getInitialTheme).then(themeName => {
  currentThemeName.value = themeName
})

export function useTheme() {
  if (isDebugMode) {
    setTimeout(() => {
      logger.debug('[useTheme] Theme manifest loaded:', themeEntries.map(entry => entry.name))
    }, 0)
  }

  watch(currentThemeName, (newName) => {
    localStorage.setItem(THEME_KEY, newName)
    document.documentElement.setAttribute('data-theme', newName)
    document.documentElement.setAttribute('data-reference-theme', newName)

    if (isDebugMode) {
      console.group('[THEME-DEBUG] Theme activated: ' + newName)
      console.log('[THEME-DEBUG] data-theme:', document.documentElement.getAttribute('data-theme'))

      setTimeout(() => {
        const root = document.documentElement
        const computed = getComputedStyle(root)

        console.log('[THEME-DEBUG] --glass-blur:', computed.getPropertyValue('--glass-blur'))
        console.log('[THEME-DEBUG] --glass-apply-to-cards:', computed.getPropertyValue('--glass-apply-to-cards'))
        console.log('[THEME-DEBUG] --glass-card-overlay:', computed.getPropertyValue('--glass-card-overlay'))
        console.log('[THEME-DEBUG] --card-backdrop:', computed.getPropertyValue('--card-backdrop'))

        const card = document.querySelector('.theme-components-card-base')
        if (card) {
          const cardComputed = getComputedStyle(card)
          console.log('[THEME-DEBUG] Card backdrop-filter:', cardComputed.backdropFilter)
          console.log('[THEME-DEBUG] Card background:', cardComputed.background?.substring(0, 100))
        } else {
          console.log('[THEME-DEBUG] No .theme-components-card-base found yet')
        }

        console.groupEnd()
      }, 100)
    }
  }, { immediate: true })

  const setTheme = (name: ThemeNames | string) => {
    if (!isKnownTheme(name)) {
      // REFUSED, NOT REGISTERED. This used to invent a manifest entry - a title from the name, a
      // brush icon, type 'dark' - and adopt it. The invented theme has no stylesheets, because
      // index.html links them at build time from the same manifest, so every token resolved to
      // nothing and the application rendered as unstyled text. Worse, the entry made the bogus name
      // look legitimate to every later reader, including the guard that is supposed to reject it on
      // the next load. Refusing here is what keeps a bad name from ever reaching storage.
      logger.error(`[Theme] Refusing to switch to "${name}": this build has no such theme`, {
        available: themeEntries.map(entry => entry.name)
      })
      return
    }

    currentThemeName.value = name
  }

  const getThemeIcon = (name: ThemeNames): string => {
    return themeMap.get(name)?.icon || 'ri:palette-line'
  }

  const getThemeTitle = (name: ThemeNames): string => {
    const entry = themeMap.get(name)
    return entry?.title || name.charAt(0).toUpperCase() + name.slice(1)
  }

  const availableThemes = computed(() => themeEntries)

  return {
    currentTheme: currentThemeName,
    setTheme,
    isDebugMode,
    availableThemes,

    getThemeIcon,
    getThemeTitle,
  }
}
