import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';
import {
  Droplet, PauseCircle, Share2, Plus, Trash2, Edit3, Check, Milk, CheckCircle2, Sparkles, Printer,
} from 'lucide-react';
import { db, getEffectiveMilkPrice, getEffectiveMilkQty } from '../db';
import { GlassCard, SwipeableItem, BottomSheet, StickyHeader } from '../components/UI';
import { toLocalDateStr, parseLocalDate, getMonthKey, getPrevMonthDate, formatShortDate } from '../utils/date';
import { showToast } from '../utils/toast';
import { triggerHaptic } from '../utils/haptics';

function MilkView({ filterDate, setFilterDate, settings, updateSettings }) {
  const [entries, setEntries] = useState([]);
  const [allEntries, setAllEntries] = useState([]);
  const [isLoggingToday, setIsLoggingToday] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);

  // Selection Mode for Pause
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedDates, setSelectedDates] = useState([]);

  // Form State
  const todayStr = toLocalDateStr();
  const [formData, setFormData] = useState({
    date: todayStr,
    qty: getEffectiveMilkQty(todayStr, settings),
    price: getEffectiveMilkPrice(todayStr, settings),
  });

  const loadEntries = useCallback(async () => {
    const all = await db.getAll('milk');
    setAllEntries(all || []);
    const targetMonth = getMonthKey(filterDate);
    const filtered = (all || []).filter((e) => e && e.date && e.date.startsWith(targetMonth));
    setEntries(filtered.sort((a, b) => (b.date || '').localeCompare(a.date || '')));
  }, [filterDate]);

  useEffect(() => { loadEntries(); }, [loadEntries]);

  useEffect(() => {
    const handleSync = () => loadEntries();
    window.addEventListener('db-synced', handleSync);
    return () => window.removeEventListener('db-synced', handleSync);
  }, [loadEntries]);

  /* ── Stats + MoM Comparison + Anomaly Check ─────────────────────────── */
  const stats = useMemo(() => {
    let qty = 0, amount = 0, active = 0, pause = 0;
    entries.forEach((e) => {
      if (e.isPaused) pause++;
      else { active++; qty += Number(e.qty); amount += Number(e.total); }
    });
    return { qty: Number(qty.toFixed(2)), amount: Number(amount.toFixed(2)), active, pause };
  }, [entries]);

  const momComparison = useMemo(() => {
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const prevDate = getPrevMonthDate(filterDate);
    const prevKey = getMonthKey(prevDate);
    const prevEntries = allEntries.filter((e) => e && e.date && e.date.startsWith(prevKey) && !e.isPaused);
    if (prevEntries.length === 0) return null;
    const prevQty = prevEntries.reduce((s, e) => s + Number(e.qty || 0), 0);
    const prevAmount = prevEntries.reduce((s, e) => s + Number(e.total || 0), 0);
    return {
      label: shortMonths[prevDate.getMonth()],
      qtyDelta: Number((stats.qty - prevQty).toFixed(2)),
      amountDelta: Number((stats.amount - prevAmount).toFixed(2)),
    };
  }, [allEntries, filterDate, stats.qty, stats.amount]);

  const isCustomEntry = useCallback((entry) => {
    if (!entry || entry.isPaused) return false;
    const stdQty = getEffectiveMilkQty(entry.date, settings);
    const stdPrice = getEffectiveMilkPrice(entry.date, settings);
    return Math.abs(Number(entry.qty) - stdQty) > 0.001 || Math.abs(Number(entry.price) - stdPrice) > 0.001;
  }, [settings]);

  const hasCustomEntriesThisMonth = useMemo(
    () => entries.some((e) => isCustomEntry(e)),
    [entries, isCustomEntry]
  );

  /* ── Compute missing dates up to today for "Log Today" backfill ── */
  const currentMonthKey = getMonthKey(new Date());
  const activeMonthKey = getMonthKey(filterDate);
  const activePaidEntry = settings.paidMonths?.[activeMonthKey];
  const isMonthPaid = Boolean(activePaidEntry?.paid);

  const missingBackfillDates = useMemo(() => {
    const now = new Date();
    const localToday = toLocalDateStr(now);
    const monthKey = getMonthKey(now);
    const monthEntriesUpToToday = allEntries.filter(
      (e) => e && e.date && e.date.startsWith(monthKey) && e.date <= localToday
    );
    const existingSet = new Set(monthEntriesUpToToday.map((e) => e.date));
    if (existingSet.has(localToday)) return [];

    let startDay = 1;
    if (monthEntriesUpToToday.length > 0) {
      const latestStr = monthEntriesUpToToday.reduce((max, e) => (e.date > max ? e.date : max), '');
      const latestDate = parseLocalDate(latestStr);
      if (latestDate) startDay = latestDate.getDate() + 1;
    }

    const endDay = now.getDate();
    const missing = [];
    for (let d = startDay; d <= endDay; d++) {
      const dateStr = `${monthKey}-${String(d).padStart(2, '0')}`;
      if (!existingSet.has(dateStr)) missing.push(dateStr);
    }
    return missing;
  }, [allEntries]);

  /* ── Handlers ──────────────────────── */
  const handleLogToday = async () => {
    if (isLoggingToday) return;
    if (missingBackfillDates.length === 0) {
      showToast("Today's milk is already logged.", 'info');
      return;
    }

    triggerHaptic(12);
    setIsLoggingToday(true);
    try {
      const nowMs = Date.now();
      const newItems = missingBackfillDates.map((dateStr, idx) => {
        const qty = getEffectiveMilkQty(dateStr, settings);
        const price = getEffectiveMilkPrice(dateStr, settings);
        const total = Number((qty * price).toFixed(2));
        return {
          id: String(nowMs + idx),
          date: dateStr,
          qty,
          price,
          total,
          isPaused: false,
          updatedAt: nowMs,
        };
      });

      await db.putMany('milk', newItems);

      if (newItems.length === 1) {
        showToast(`Logged today's milk (${newItems[0].qty}L).`, 'success');
      } else {
        const first = formatShortDate(newItems[0].date);
        const last = formatShortDate(newItems[newItems.length - 1].date);
        showToast(`Logged ${newItems.length} days (${first} – ${last}).`, 'success');
      }

      if (activeMonthKey !== currentMonthKey) {
        setFilterDate(new Date());
      } else {
        loadEntries();
      }
    } catch (err) {
      console.error('Log Today error', err);
      showToast('Failed to log milk entries.', 'error');
    } finally {
      setIsLoggingToday(false);
    }
  };

  const handleToggleMonthPaid = async () => {
    if (!updateSettings) return;
    triggerHaptic(10);
    const prevPaid = settings.paidMonths && typeof settings.paidMonths === 'object' ? settings.paidMonths : {};
    const now = Date.now();
    const nextEntry = isMonthPaid
      ? { paid: false, updatedAt: now }
      : { paid: true, paidOn: toLocalDateStr(), updatedAt: now };

    await updateSettings({
      paidMonths: {
        ...prevPaid,
        [activeMonthKey]: nextEntry,
      },
    });
    showToast(
      isMonthPaid
        ? `${monthNames[filterDate.getMonth()]} marked as unpaid.`
        : `${monthNames[filterDate.getMonth()]} bill marked as paid!`,
      isMonthPaid ? 'info' : 'success'
    );
  };

  const handleSave = async () => {
    const qtyNum = Number(formData.qty);
    const priceNum = Number(formData.price);
    if (isNaN(qtyNum) || qtyNum <= 0) {
      showToast('Please enter a valid quantity.', 'warning');
      return;
    }
    if (isNaN(priceNum) || priceNum <= 0) {
      showToast('Please enter a valid price per liter.', 'warning');
      return;
    }
    const total = Number((qtyNum * priceNum).toFixed(2));
    const item = {
      id: editingEntry?.id || Date.now().toString(),
      date: formData.date,
      qty: qtyNum,
      price: priceNum,
      total,
      isPaused: false,
      updatedAt: Date.now(),
    };
    await db.put('milk', item);
    triggerHaptic(12);
    setIsModalOpen(false);
    showToast(editingEntry ? 'Milk entry updated.' : 'Milk entry saved.', 'success');
    loadEntries();
  };

  const handleDelete = async (id) => {
    await db.delete('milk', id);
    triggerHaptic(10);
    setIsModalOpen(false);
    showToast('Milk entry deleted.', 'info');
    loadEntries();
  };

  const togglePauseStatus = async (dateStr) => {
    triggerHaptic(10);
    const existing = entries.find((e) => e.date === dateStr);
    if (existing) {
      if (!existing.isPaused) {
        await db.put('milk', { ...existing, isPaused: true, qty: 0, total: 0, updatedAt: Date.now() });
      } else {
        const effQty = getEffectiveMilkQty(dateStr, settings);
        const effPrice = getEffectiveMilkPrice(dateStr, settings);
        await db.put('milk', {
          ...existing,
          isPaused: false,
          qty: effQty,
          price: effPrice,
          total: Number((effQty * effPrice).toFixed(2)),
          updatedAt: Date.now(),
        });
      }
    } else {
      await db.put('milk', { id: Date.now().toString(), date: dateStr, isPaused: true, qty: 0, price: 0, total: 0, updatedAt: Date.now() });
    }
    loadEntries();
  };

  const handleBulkPause = async () => {
    const now = Date.now();
    const updates = selectedDates.map((dateStr, idx) => {
      const existing = entries.find((e) => e.date === dateStr);
      if (existing) {
        if (!existing.isPaused) {
          return { ...existing, isPaused: true, qty: 0, total: 0, updatedAt: now };
        }
        const effQty = getEffectiveMilkQty(dateStr, settings);
        const effPrice = getEffectiveMilkPrice(dateStr, settings);
        return {
          ...existing,
          isPaused: false,
          qty: effQty,
          price: effPrice,
          total: Number((effQty * effPrice).toFixed(2)),
          updatedAt: now,
        };
      }
      return {
        id: String(now + idx),
        date: dateStr,
        isPaused: true,
        qty: 0,
        price: 0,
        total: 0,
        updatedAt: now,
      };
    });
    await db.putMany('milk', updates);
    triggerHaptic(15);
    showToast(`Updated ${updates.length} ${updates.length === 1 ? 'day' : 'days'}.`, 'success');
    setIsSelectMode(false);
    setSelectedDates([]);
    loadEntries();
  };

  const openEdit = (entry) => {
    setEditingEntry(entry);
    setFormData({ date: entry.date, qty: entry.qty, price: entry.price });
    setIsModalOpen(true);
  };

  const openAdd = (dateStr = toLocalDateStr()) => {
    setEditingEntry(null);
    setFormData({
      date: dateStr,
      qty: getEffectiveMilkQty(dateStr, settings),
      price: getEffectiveMilkPrice(dateStr, settings),
    });
    setIsModalOpen(true);
  };

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const generateReportText = () => {
    const monthYear = `${monthNames[filterDate.getMonth()]} ${filterDate.getFullYear()}`;
    const reportTitle = (settings.reportTitle || '').trim() || 'Lotus Residency CHS Milk Bill Report';
    const reportAddress = (settings.reportAddress || '').trim() || '1904 / A-WING';
    const sorted = [...entries]
      .filter((e) => !e.isPaused)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const pausedDays = entries
      .filter((e) => e.isPaused)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const lines = [
      `🏠 *${reportTitle} — ${monthYear}*`,
      `📍 Address: ${reportAddress}`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `📦 Total Quantity : *${stats.qty} L*`,
      `💰 Total Amount   : *${settings.currency}${stats.amount.toFixed(2)}*`,
      `✅ Active Days    : ${stats.active}`,
      `⏸️ Paused Days   : ${stats.pause}`,
      ...(isMonthPaid && activePaidEntry?.paidOn
        ? [`🧾 Status         : *PAID* (${formatShortDate(activePaidEntry.paidOn)})`]
        : []),
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `📋 *Daily Breakdown:*`,
      ``,
      ...sorted.map((e) => {
        const d = parseLocalDate(e.date);
        const day = d ? String(d.getDate()).padStart(2, '0') : '';
        const mon = d ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] : '';
        return `  ${day} ${mon}  —  ${e.qty}L  ×  ${settings.currency}${e.price}  =  ${settings.currency}${Number(e.total).toFixed(2)}`;
      }),
      ...(pausedDays.length > 0
        ? [
            ``,
            `⏸️ *Paused Dates:*`,
            ...pausedDays.map((e) => {
              const d = parseLocalDate(e.date);
              const day = d ? String(d.getDate()).padStart(2, '0') : '';
              const mon = d ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] : '';
              return `  ${day} ${mon}  —  No Delivery`;
            }),
          ]
        : []),
      ``,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      isMonthPaid
        ? `✅ *Bill Paid: ${settings.currency}${stats.amount.toFixed(2)}*`
        : `💳 *Please pay: ${settings.currency}${stats.amount.toFixed(2)}*`,
      ...((settings.upiId || '').trim()
        ? [`📲 UPI / Payment: *${settings.upiId.trim()}*`]
        : []),
      ``,
      `Shared via Trackit App 📱`,
    ];

    return lines.join('\n');
  };

  /* ── Share Report ──────────────────── */
  const handleShareReport = async () => {
    triggerHaptic(8);
    const reportText = generateReportText();
    const monthYear = `${monthNames[filterDate.getMonth()]} ${filterDate.getFullYear()}`;
    const reportTitle = (settings.reportTitle || '').trim() || 'Lotus Residency CHS Milk Bill Report';
    try {
      if (navigator.share) {
        await navigator.share({ title: `${reportTitle} – ${monthYear}`, text: reportText });
      } else {
        await navigator.clipboard.writeText(reportText);
        showToast('Report copied to clipboard!', 'success');
      }
    } catch (err) {
      // User cancelled share
    }
  };

  const handleWhatsAppShare = () => {
    triggerHaptic(8);
    const reportText = generateReportText();
    const rawPhone = String(settings.vendorPhone || '').replace(/\D/g, '');
    const phoneParam = rawPhone.length >= 10 ? `phone=${rawPhone}&` : '';
    window.open(`https://api.whatsapp.com/send?${phoneParam}text=${encodeURIComponent(reportText)}`, '_blank');
  };

  const handlePrintReceipt = () => {
    triggerHaptic(8);
    setIsReceiptOpen(true);
  };

  /* ── Calendar days ─────────────────── */
  const daysInMonth = new Date(filterDate.getFullYear(), filterDate.getMonth() + 1, 0).getDate();
  const calYearStr = String(filterDate.getFullYear());
  const calMonthStr = String(filterDate.getMonth() + 1).padStart(2, '0');
  const calendarDays = Array.from({ length: daysInMonth }, (_, i) =>
    `${calYearStr}-${calMonthStr}-${String(i + 1).padStart(2, '0')}`
  );
  const firstDayOffset = new Date(filterDate.getFullYear(), filterDate.getMonth(), 1).getDay();

  const monthProgressPercent = Math.min(100, Math.round((stats.active / daysInMonth) * 100));

  return (
    <div>
      <StickyHeader title="Milk Tracker" date={filterDate} setDate={setFilterDate} />

      {/* ── Summary Hero Card ───────────────── */}
      <GlassCard className="p-4 mb-4">
        {/* Top Tier: Amount & Quantity on left, WhatsApp & Share icons on right */}
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center flex-wrap gap-1.5 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                Milk Delivery
              </span>
              <span className="text-[11px]" style={{ color: 'var(--label-tertiary)' }}>•</span>
              <span className="text-[11px] font-medium" style={{ color: 'var(--label-secondary)' }}>
                {monthNames[filterDate.getMonth()]}
              </span>
              {stats.amount > 0 || isMonthPaid ? (
                <button
                  onClick={handleToggleMonthPaid}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold transition-opacity active:opacity-70"
                  style={{
                    background: isMonthPaid ? 'var(--green-light)' : 'var(--fill-tertiary)',
                    color: isMonthPaid ? 'var(--green)' : 'var(--label-secondary)',
                    border: isMonthPaid ? '0.5px solid rgba(52, 199, 89, 0.35)' : '0.5px solid transparent',
                  }}
                  title={isMonthPaid ? 'Tap to mark unpaid' : 'Tap to mark bill paid'}
                >
                  {isMonthPaid ? (
                    <>
                      <CheckCircle2 size={10} />
                      Paid{activePaidEntry?.paidOn ? ` • ${formatShortDate(activePaidEntry.paidOn)}` : ''}
                    </>
                  ) : (
                    'Mark Paid'
                  )}
                </button>
              ) : null}
            </div>
            <p className="text-[32px] font-bold tracking-tight leading-none" style={{ color: 'var(--label-primary)' }}>
              {settings.currency}{Number(stats.amount).toFixed(2)}
            </p>
            <p className="text-[13px] font-medium mt-1.5" style={{ color: 'var(--label-secondary)' }}>
              {stats.qty} <span style={{ color: 'var(--label-tertiary)' }}>Liters delivered this month</span>
            </p>
            {momComparison && (
              <div className="mt-1.5 flex items-center flex-wrap gap-1.5">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums"
                  style={{
                    background:
                      momComparison.amountDelta > 0
                        ? 'var(--red-light)'
                        : momComparison.amountDelta < 0
                          ? 'var(--green-light)'
                          : 'var(--fill-tertiary)',
                    color:
                      momComparison.amountDelta > 0
                        ? 'var(--red)'
                        : momComparison.amountDelta < 0
                          ? 'var(--green)'
                          : 'var(--label-secondary)',
                  }}
                >
                  {momComparison.qtyDelta === 0 && momComparison.amountDelta === 0
                    ? `Same as ${momComparison.label}`
                    : `${momComparison.qtyDelta >= 0 ? '+' : ''}${momComparison.qtyDelta}L (${momComparison.amountDelta >= 0 ? '+' : '-'}${settings.currency}${Math.abs(momComparison.amountDelta).toFixed(0)}) vs ${momComparison.label}`}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              onClick={handleWhatsAppShare}
              className="w-9 h-9 rounded-xl flex items-center justify-center transition-opacity active:opacity-70"
              style={{ 
                background: 'rgba(37, 211, 102, 0.15)', 
                border: '0.5px solid rgba(37, 211, 102, 0.3)' 
              }}
              title="Share on WhatsApp"
              aria-label="Share on WhatsApp"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path
                  d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.414-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.885-9.888 9.885m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.456 5.711 1.457h.005c6.554 0 11.89-5.335 11.893-11.893a11.82 11.82 0 00-3.48-8.413z"
                  fill="#25D366"
                />
              </svg>
            </button>

            <button
              onClick={handlePrintReceipt}
              className="w-9 h-9 rounded-xl flex items-center justify-center transition-opacity active:opacity-70"
              style={{ background: 'var(--fill-tertiary)' }}
              title="Printable Receipt / PDF"
              aria-label="Printable Receipt / PDF"
            >
              <Printer size={16} style={{ color: 'var(--label-primary)' }} />
            </button>

            <button
              onClick={handleShareReport}
              className="w-9 h-9 rounded-xl flex items-center justify-center transition-opacity active:opacity-70"
              style={{ background: 'var(--accent-light)' }}
              title="Share Bill Report"
              aria-label="Share Bill Report"
            >
              <Share2 size={16} style={{ color: 'var(--accent)' }} />
            </button>
          </div>
        </div>

        {/* Subtle Separator */}
        <div className="my-3.5" style={{ borderTop: '0.5px solid var(--separator)' }} />

        {/* Bottom Tier: 2 values shifted down into visual status pills */}
        <div className="grid grid-cols-2 gap-2.5">
          <div 
            className="flex items-center gap-2.5 p-2.5 rounded-xl"
            style={{ background: 'var(--green-light)' }}
          >
            <div 
              className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: 'var(--green)', color: '#fff' }}
            >
              <Check size={14} strokeWidth={3} />
            </div>
            <div>
              <p className="text-[10px] uppercase font-semibold tracking-wider" style={{ color: 'var(--green)' }}>
                Active Days
              </p>
              <p className="text-[16px] font-bold tabular-nums" style={{ color: 'var(--label-primary)' }}>
                {stats.active} <span className="text-[11px] font-normal" style={{ color: 'var(--label-secondary)' }}>days</span>
              </p>
            </div>
          </div>

          <div 
            className="flex items-center gap-2.5 p-2.5 rounded-xl"
            style={{ background: 'var(--orange-light)' }}
          >
            <div 
              className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: 'var(--orange)', color: '#fff' }}
            >
              <PauseCircle size={15} />
            </div>
            <div>
              <p className="text-[10px] uppercase font-semibold tracking-wider" style={{ color: 'var(--orange)' }}>
                Paused Days
              </p>
              <p className="text-[16px] font-bold tabular-nums" style={{ color: 'var(--label-primary)' }}>
                {stats.pause} <span className="text-[11px] font-normal" style={{ color: 'var(--label-secondary)' }}>days</span>
              </p>
            </div>
          </div>
        </div>

        {/* Monthly Delivered Days Progress Bar (Blue) */}
        <div className="mt-3 pt-2.5" style={{ borderTop: '0.5px solid var(--separator)' }}>
          <div className="flex justify-between items-center text-[11px] mb-1.5">
            <span style={{ color: 'var(--label-secondary)' }}>Delivered</span>
            <span className="font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
              {stats.active} of {daysInMonth} days ({monthProgressPercent}%)
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--fill-tertiary)' }}>
            <div 
              className="h-full rounded-full transition-all duration-500" 
              style={{ 
                width: `${monthProgressPercent}%`, 
                background: 'var(--accent)' 
              }} 
            />
          </div>
        </div>

        {/* One-Tap Log Today (with Backfill) */}
        {missingBackfillDates.length > 0 && (
          <button
            onClick={handleLogToday}
            disabled={isLoggingToday}
            className="mt-3 w-full py-2.5 px-3.5 rounded-xl flex items-center justify-center gap-2 text-[13px] font-semibold text-white transition-opacity active:opacity-80"
            style={{ background: 'var(--accent)', opacity: isLoggingToday ? 0.65 : 1 }}
          >
            <Sparkles size={14} />
            {missingBackfillDates.length === 1
              ? `Log Today (${getEffectiveMilkQty(missingBackfillDates[0], settings)}L)`
              : `Log Today & Backfill ${missingBackfillDates.length} Days (${formatShortDate(missingBackfillDates[0])} – ${formatShortDate(missingBackfillDates[missingBackfillDates.length - 1])})`}
          </button>
        )}
      </GlassCard>

      {/* ── Calendar Header ───────────────── */}
      <div className="flex justify-between items-center mb-3">
        <p className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: 'var(--label-tertiary)' }}>
          Daily Tracking
        </p>
        <button
          onClick={() => { setIsSelectMode(!isSelectMode); setSelectedDates([]); }}
          className="text-[13px] font-medium px-3 py-1 rounded-full"
          style={{
            background: isSelectMode ? 'var(--green-light)' : 'var(--fill-quaternary)',
            color: isSelectMode ? 'var(--green)' : 'var(--label-secondary)',
          }}
        >
          {isSelectMode ? 'Cancel' : 'Bulk Pause'}
        </button>
      </div>

      {/* ── Calendar Grid ─────────────────── */}
      <GlassCard className="p-3 mb-4">
        <div className="grid grid-cols-7 gap-1.5 mb-1">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <div key={i} className="text-center text-[11px] font-medium py-1" style={{ color: 'var(--label-tertiary)' }}>
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {/* Empty offset cells */}
          {Array.from({ length: firstDayOffset }).map((_, i) => (
            <div key={`empty-${i}`} />
          ))}

          {calendarDays.map((dateStr) => {
            const entry = entries.find((e) => e.date === dateStr);
            const isSelected = selectedDates.includes(dateStr);
            const dayNum = parseInt(dateStr.split('-')[2], 10);
            const isToday = dateStr === toLocalDateStr();

            let bg = 'transparent';
            let textColor = 'var(--label-primary)';
            let border = 'none';

            if (isSelected) {
              bg = 'var(--accent)';
              textColor = '#FFFFFF';
            } else if (entry?.isPaused) {
              bg = 'var(--orange-light)';
              textColor = 'var(--orange)';
            } else if (entry) {
              bg = 'var(--green-light)';
              textColor = 'var(--label-primary)';
            } else {
              bg = 'var(--fill-quaternary)';
              textColor = 'var(--label-secondary)';
            }

            if (isToday && !isSelected) {
              border = '2px solid var(--accent)';
            }

            return (
              <button
                key={dateStr}
                onClick={() => {
                  if (isSelectMode) {
                    setSelectedDates((prev) =>
                      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr]
                    );
                  } else {
                    if (entry && entry.isPaused) togglePauseStatus(dateStr);
                    else if (entry) openEdit(entry);
                    else openAdd(dateStr);
                  }
                }}
                onContextMenu={(e) => { e.preventDefault(); togglePauseStatus(dateStr); }}
                className="aspect-square rounded-lg flex flex-col items-center justify-center relative"
                style={{ background: bg, border, minHeight: 40 }}
              >
                {entry && isCustomEntry(entry) && !isSelected && (
                  <span
                    className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
                    style={{ background: 'var(--orange)' }}
                    title="Custom quantity or rate"
                  />
                )}
                <span className="text-[13px] font-medium" style={{ color: textColor }}>{dayNum}</span>
                {entry && !entry.isPaused && (
                  <span className="text-[9px] font-semibold" style={{ color: 'var(--green)' }}>
                    {entry.qty}L
                  </span>
                )}
                {entry?.isPaused && (
                  <PauseCircle size={10} className="absolute bottom-0.5" style={{ color: 'var(--orange)' }} />
                )}
              </button>
            );
          })}
        </div>
        {hasCustomEntriesThisMonth && (
          <div
            className="mt-2.5 pt-2 flex items-center gap-1.5 text-[11px]"
            style={{ borderTop: '0.5px solid var(--separator)', color: 'var(--label-secondary)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background: 'var(--orange)' }} />
            Custom quantity or rate (differs from schedule)
          </div>
        )}
      </GlassCard>

      {/* ── Bulk Action Bar ───────────────── */}
      <AnimatePresence>
        {isSelectMode && selectedDates.length > 0 && (
          <motion.div
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 50, opacity: 0 }}
            className="fixed bottom-24 left-4 right-4 z-40 max-w-md mx-auto"
          >
            <button
              onClick={handleBulkPause}
              className="w-full font-semibold py-3.5 rounded-xl flex items-center justify-center gap-2 text-[15px] text-white"
              style={{ background: 'var(--orange)' }}
            >
              <PauseCircle size={18} />
              Mark {selectedDates.length} {selectedDates.length === 1 ? 'Day' : 'Days'} as Paused
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Entries List ──────────────────── */}
      <div className="mt-2">
        <div className="flex justify-between items-center mb-3">
          <p className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: 'var(--label-tertiary)' }}>
            Entries
          </p>
          <button
            onClick={() => openAdd()}
            className="text-[13px] font-medium px-3 py-1 rounded-full flex items-center gap-1"
            style={{ background: 'var(--accent)', color: '#fff' }}
          >
            <Plus size={14} /> Add
          </button>
        </div>

        {entries.length === 0 && (
          <p className="text-center py-6 text-[13px]" style={{ color: 'var(--label-secondary)' }}>
            No entries this month.
          </p>
        )}

        {entries.map((entry) => (
          <SwipeableItem key={entry.id} onDelete={() => setDeleteConfirmId(entry.id)} onEdit={() => openEdit(entry)}>
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center"
                  style={{
                    background: entry.isPaused ? 'var(--orange-light)' : 'var(--accent-light)',
                    color: entry.isPaused ? 'var(--orange)' : 'var(--accent)',
                  }}
                >
                  {entry.isPaused ? <PauseCircle size={18} /> : <Droplet size={18} />}
                </div>
                <div>
                  <p className="text-[15px] font-medium" style={{ color: 'var(--label-primary)' }}>
                    {formatShortDate(entry.date)}
                  </p>
                  <p className="text-[12px]" style={{ color: 'var(--label-secondary)' }}>
                    {entry.isPaused ? 'Paused' : `${entry.qty}L @ ${settings.currency}${entry.price}`}
                  </p>
                </div>
              </div>
              <p className="text-[15px] font-semibold tabular-nums" style={{ color: entry.isPaused ? 'var(--label-tertiary)' : 'var(--label-primary)' }}>
                {entry.isPaused ? '—' : `${settings.currency}${Number(entry.total).toFixed(2)}`}
              </p>
            </div>
          </SwipeableItem>
        ))}
      </div>

      {/* ── Add/Edit Modal ────────────────── */}
      <BottomSheet
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingEntry ? 'Edit Milk Entry' : 'Add Milk Entry'}
        isCentered={true}
      >
        <div className="space-y-4">
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider pl-0.5" style={{ color: 'var(--accent)' }}>
              Date
            </label>
            <input
              type="date"
              value={formData.date}
              onChange={(e) => {
                const newDate = e.target.value;
                if (!editingEntry) {
                  setFormData({
                    date: newDate,
                    qty: getEffectiveMilkQty(newDate, settings),
                    price: getEffectiveMilkPrice(newDate, settings),
                  });
                } else {
                  setFormData({ ...formData, date: newDate });
                }
              }}
              className="m3-input mt-1 text-[15px]"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider pl-0.5" style={{ color: 'var(--accent)' }}>
              Quantity (L)
            </label>
            <input
              type="number"
              step="0.5"
              value={formData.qty}
              onChange={(e) => setFormData({ ...formData, qty: e.target.value })}
              className="m3-input mt-1 text-xl font-semibold"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider pl-0.5" style={{ color: 'var(--accent)' }}>
              Price / L
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px]" style={{ color: 'var(--label-secondary)' }}>
                {settings.currency}
              </span>
              <input
                type="number"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                className="m3-input mt-1 pl-7 text-xl font-semibold"
              />
            </div>
          </div>
          <div className="pt-3 flex gap-2.5">
            {editingEntry && (
              <button
                onClick={() => handleDelete(editingEntry.id)}
                className="flex-1 font-semibold py-3 rounded-xl text-[15px]"
                style={{ background: 'var(--red-light)', color: 'var(--red)' }}
              >
                Delete
              </button>
            )}
            <button
              onClick={handleSave}
              className="flex-[2] font-semibold py-3 rounded-xl text-[15px] text-white"
              style={{ background: 'var(--accent)' }}
            >
              Save Entry
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* ── Delete Confirmation ────────────── */}
      <BottomSheet
        isOpen={deleteConfirmId !== null}
        onClose={() => setDeleteConfirmId(null)}
        title="Delete Record?"
        isCentered={true}
      >
        <div className="space-y-4">
          <p className="text-[15px]" style={{ color: 'var(--label-secondary)' }}>
            Are you sure you want to delete this milk entry? This action cannot be undone.
          </p>
          <div className="flex gap-2.5 mt-4">
            <button
              onClick={() => setDeleteConfirmId(null)}
              className="flex-1 font-semibold py-3 rounded-xl text-[15px]"
              style={{ background: 'var(--fill-tertiary)', color: 'var(--label-primary)' }}
            >
              Cancel
            </button>
            <button
              onClick={() => { handleDelete(deleteConfirmId); setDeleteConfirmId(null); }}
              className="flex-1 font-semibold py-3 rounded-xl text-[15px] text-white"
              style={{ background: 'var(--red)' }}
            >
              Delete
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* ── Printable / PDF Monthly Bill Receipt Portal ── */}
      {isReceiptOpen && typeof document !== 'undefined' && createPortal(
        <div className="printable-receipt-backdrop fixed inset-0 z-[120] overflow-y-auto p-4 sm:p-6" style={{ background: 'rgba(0,0,0,0.45)' }}>
          <div className="printable-receipt-card max-w-md mx-auto rounded-2xl bg-white text-black shadow-2xl p-6">
            {/* Screen-only actions */}
            <div className="no-print flex items-center justify-between gap-2 pb-4 mb-4 border-b border-gray-200">
              <button
                onClick={() => setIsReceiptOpen(false)}
                className="px-3 py-1.5 rounded-lg text-[13px] font-semibold bg-gray-100 text-gray-800"
              >
                Close
              </button>
              <button
                onClick={() => window.print()}
                className="px-3.5 py-1.5 rounded-lg text-[13px] font-semibold inline-flex items-center gap-1.5 bg-[#007AFF] text-white"
              >
                <Printer size={14} />
                Print / Save PDF
              </button>
            </div>

            {/* Receipt header */}
            <div className="text-center mb-4">
              <h2 className="text-[18px] font-bold leading-snug">
                {(settings.reportTitle || '').trim() || 'Lotus Residency CHS Milk Bill Report'}
              </h2>
              <p className="text-[12px] text-gray-600 mt-0.5">
                {(settings.reportAddress || '').trim() || '1904 / A-WING'}
              </p>
              <p className="text-[13px] font-semibold mt-2 text-gray-800">
                {monthNames[filterDate.getMonth()]} {filterDate.getFullYear()}
              </p>
              {isMonthPaid && (
                <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-green-100 text-green-700">
                  PAID{activePaidEntry?.paidOn ? ` on ${formatShortDate(activePaidEntry.paidOn)}` : ''}
                </span>
              )}
            </div>

            {/* Summary grid */}
            <div className="grid grid-cols-3 gap-2 py-3 px-3 rounded-xl bg-gray-50 border border-gray-200 text-center mb-4">
              <div>
                <p className="text-[10px] uppercase text-gray-500 font-semibold">Quantity</p>
                <p className="text-[14px] font-bold tabular-nums">{stats.qty} L</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-gray-500 font-semibold">Active</p>
                <p className="text-[14px] font-bold tabular-nums">{stats.active}d</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-gray-500 font-semibold">Paused</p>
                <p className="text-[14px] font-bold tabular-nums">{stats.pause}d</p>
              </div>
            </div>

            {/* Itemized table */}
            <table className="w-full text-[12px] mb-4 border-collapse">
              <thead>
                <tr className="border-b border-gray-300 text-gray-500 text-left">
                  <th className="py-1.5 font-semibold">Date</th>
                  <th className="py-1.5 font-semibold text-right">Qty</th>
                  <th className="py-1.5 font-semibold text-right">Rate</th>
                  <th className="py-1.5 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {[...entries]
                  .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
                  .map((e) => (
                    <tr key={e.id} className="border-b border-gray-100">
                      <td className="py-1.5">{formatShortDate(e.date)}</td>
                      <td className="py-1.5 text-right tabular-nums">{e.isPaused ? 'Paused' : `${e.qty}L`}</td>
                      <td className="py-1.5 text-right tabular-nums">{e.isPaused ? '—' : `${settings.currency}${e.price}`}</td>
                      <td className="py-1.5 text-right font-medium tabular-nums">
                        {e.isPaused ? '—' : `${settings.currency}${Number(e.total).toFixed(2)}`}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>

            {/* Total */}
            <div className="flex items-center justify-between pt-3 border-t-2 border-gray-900">
              <span className="text-[14px] font-bold">{isMonthPaid ? 'Total Paid' : 'Total Due'}</span>
              <span className="text-[18px] font-bold tabular-nums">
                {settings.currency}{stats.amount.toFixed(2)}
              </span>
            </div>

            {(settings.upiId || '').trim() && (
              <p className="mt-3 text-[12px] text-gray-700 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-center">
                UPI / Payment: <strong>{settings.upiId.trim()}</strong>
              </p>
            )}

            <p className="text-[10px] text-gray-400 text-center mt-4">
              Generated with Trackit Pro
            </p>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default MilkView;