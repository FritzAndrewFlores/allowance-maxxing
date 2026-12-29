export type HapticPattern = 'success' | 'delete' | 'tap'

/**
 * Triggers lightweight haptic feedback on supported mobile browsers.
 * Safely no-ops on desktop / unsupported devices.
 */
export function triggerHaptic(pattern: HapticPattern = 'tap'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return
  }
  try {
    if (pattern === 'success') {
      navigator.vibrate([12, 30, 14])
    } else if (pattern === 'delete') {
      navigator.vibrate(24)
    } else {
      navigator.vibrate(8)
    }
  } catch {
    // Ignore vibration errors
  }
}
