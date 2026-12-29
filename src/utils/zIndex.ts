/**
 * Single source of truth for stacking layers across the app.
 * Modals and sheets always sit above navigation, popovers, and toasts.
 */
export const Z_INDEX = {
  stickyHeader: 10,
  popover: 30,
  nav: 40,
  toast: 50,
  modal: 60,
} as const
