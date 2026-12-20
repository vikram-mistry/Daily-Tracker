/**
 * Subtle tactile feedback on supported devices (safe no-op on iOS Safari / desktop).
 * @param {number | number[]} pattern - Vibration duration in ms or pattern array.
 */
export function triggerHaptic(pattern = 10) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or blocked vibration calls
  }
}
