/** Inline SVG icons; each fills its box and takes currentColor. */
export const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  exit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>',
  paw: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><ellipse cx="6" cy="10" rx="2.1" ry="2.7"/><ellipse cx="10" cy="6.3" rx="2.1" ry="2.8"/><ellipse cx="14.5" cy="6.3" rx="2.1" ry="2.8"/><ellipse cx="18.4" cy="10" rx="2.1" ry="2.7"/><path d="M12.2 11c-3 0-6.2 4.1-6.2 6.6 0 1.9 1.6 2.6 3.2 2.6 1.3 0 2-.6 3-.6s1.7.6 3 .6c1.6 0 3.2-.7 3.2-2.6 0-2.5-3.2-6.6-6.2-6.6z"/></g></svg>',
  floor: '<svg viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="17" y="3" width="14" height="23" rx="3" transform="rotate(-20 24 14)"/><path d="M27 28l5 8" stroke-dasharray="2 4"/><ellipse cx="33" cy="40" rx="9" ry="3.2"/><path d="M4 44h40"/></g></svg>',
  turn: '<svg viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12.7 12.7A16 16 0 1 1 8 24"/><path d="M3 27l5-5 5 5"/></g><circle cx="24" cy="24" r="4" fill="currentColor"/></svg>',
  noAr: '<svg viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="4" width="20" height="36" rx="4"/><path d="M21 35h6"/><path d="M19 15l10 10M29 15L19 25" stroke-width="3"/></g></svg>',
  monitor: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/></g></svg>',
} as const;

export type IconName = keyof typeof ICONS;
