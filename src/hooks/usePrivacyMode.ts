import { useCallback, useState } from 'react'
import { triggerHaptic } from '../utils/haptics'

const PRIVACY_STORAGE_KEY = 'am_privacy_mode'

export function usePrivacyMode() {
  const [privacyMode, setPrivacyMode] = useState(() => {
    if (typeof window === 'undefined') return false
    try {
      return window.localStorage.getItem(PRIVACY_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })

  const togglePrivacyMode = useCallback(() => {
    triggerHaptic('tap')
    setPrivacyMode((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(PRIVACY_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }, [])

  const setPrivacyModeValue = useCallback((next: boolean) => {
    setPrivacyMode(next)
    try {
      window.localStorage.setItem(PRIVACY_STORAGE_KEY, next ? '1' : '0')
    } catch {
      // Ignore storage errors
    }
  }, [])

  return { privacyMode, togglePrivacyMode, setPrivacyModeValue }
}
