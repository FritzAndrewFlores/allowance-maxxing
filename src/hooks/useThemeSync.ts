import { useCallback, useEffect, useState } from 'react'
import type { ThemeId } from '../types'
import {
  applyThemeToDocument,
  getToggleTargetTheme,
  isDarkThemeId,
  isValidThemeId,
  normalizeThemeId,
  readSavedTheme,
  saveThemePreference,
} from '../utils/themes'

export function useThemeSync(
  uid: string | undefined,
  profileTheme: ThemeId | undefined,
) {
  const [localTheme, setLocalTheme] = useState<ThemeId>(() => readSavedTheme())
  const [optimisticTheme, setOptimisticTheme] = useState<{
    base: ThemeId | undefined
    next: ThemeId
  } | null>(null)

  const activeTheme: ThemeId =
    optimisticTheme && optimisticTheme.base === profileTheme
      ? optimisticTheme.next
      : profileTheme
        ? normalizeThemeId(profileTheme)
        : localTheme

  const isDarkTheme = isDarkThemeId(activeTheme)

  // Sync saved theme to document + local cache + migrate any removed theme IDs
  useEffect(() => {
    applyThemeToDocument(activeTheme, { transition: false, updateMeta: true })
    if (profileTheme) {
      if (!isValidThemeId(profileTheme) && uid) {
        const migrated = normalizeThemeId(profileTheme)
        saveThemePreference(migrated, uid)
      } else if (readSavedTheme() !== activeTheme) {
        saveThemePreference(activeTheme)
      }
    }
  }, [activeTheme, uid, profileTheme])

  // Follow OS light/dark changes live when theme is set to Auto
  useEffect(() => {
    if (activeTheme !== 'auto' || typeof window === 'undefined') return
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const handleSystemChange = () => {
      applyThemeToDocument('auto', { transition: true, updateMeta: true })
    }
    mq.addEventListener('change', handleSystemChange)
    return () => mq.removeEventListener('change', handleSystemChange)
  }, [activeTheme])

  const handleSelectTheme = useCallback(
    (nextTheme: ThemeId) => {
      const normalized = normalizeThemeId(nextTheme)
      applyThemeToDocument(normalized, { transition: true, updateMeta: true })
      setLocalTheme(normalized)
      setOptimisticTheme({ base: profileTheme, next: normalized })
      saveThemePreference(normalized, uid)
    },
    [profileTheme, uid],
  )

  const handleToggleTheme = useCallback(() => {
    const next = getToggleTargetTheme(activeTheme)
    handleSelectTheme(next)
  }, [activeTheme, handleSelectTheme])

  return { activeTheme, isDarkTheme, handleSelectTheme, handleToggleTheme }
}
