const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * Returns local calendar date as 'YYYY-MM-DD' (avoids UTC offset shifts).
 */
export function toLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Safely parses 'YYYY-MM-DD' into a local Date object at midnight.
 */
export function parseLocalDate(dateStr) {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return isNaN(dateStr.getTime()) ? null : dateStr;
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) {
    const fallback = new Date(dateStr);
    return isNaN(fallback.getTime()) ? null : fallback;
  }
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

/**
 * Returns 'YYYY-MM' for a Date object in local time.
 */
export function getMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Returns a Date pointing to the 1st of the previous month.
 */
export function getPrevMonthDate(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth() - 1, 1);
}

/**
 * Formats 'YYYY-MM-DD' as '20 Dec'.
 */
export function formatShortDate(dateStr) {
  const d = parseLocalDate(dateStr);
  if (!d) return dateStr || '';
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}

/**
 * Formats 'YYYY-MM-DD' as '20 Dec 2026'.
 */
export function formatMediumDate(dateStr) {
  const d = parseLocalDate(dateStr);
  if (!d) return dateStr || '';
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Formats 'YYYY-MM' as 'December 2026'.
 */
export function formatMonthLabel(monthKey) {
  if (!monthKey) return '';
  const [y, m] = String(monthKey).split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${FULL_MONTHS[m - 1]} ${y}`;
}

/**
 * Formats 'YYYY-MM' as 'Dec 2026'.
 */
export function formatShortMonthLabel(monthKey) {
  if (!monthKey) return '';
  const [y, m] = String(monthKey).split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${SHORT_MONTHS[m - 1]} ${y}`;
}

/**
 * Returns human-readable relative time for a Unix ms timestamp.
 */
export function formatRelativeTime(timestamp) {
  if (!timestamp) return 'Never';
  const diffSec = Math.floor((Date.now() - Number(timestamp)) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatMediumDate(toLocalDateStr(new Date(Number(timestamp))));
}
