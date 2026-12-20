/**
 * Dispatches a lightweight in-app toast notification.
 * @param {string} message - Toast message text.
 * @param {'info' | 'success' | 'warning' | 'error'} type - Visual style.
 * @param {number} duration - Auto-dismiss duration in ms.
 */
export function showToast(message, type = 'info', duration = 3000) {
  if (typeof window === 'undefined' || !message) return;
  window.dispatchEvent(
    new CustomEvent('app-toast', {
      detail: {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        message,
        type,
        duration,
      },
    })
  );
}
