import { useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Milk, Flame, HelpCircle, AlertTriangle, TrendingUp, TrendingDown, Minus,
  Check, PauseCircle, Edit3,
} from 'lucide-react';
import { db, getEffectiveMilkPrice, getEffectiveMilkQty } from '../db';
import { GlassCard, StickyHeader } from '../components/UI';
import SpendTrendChart from '../components/SpendTrendChart';
import { auth } from '../firebase';
import {
  toLocalDateStr,
  parseLocalDate,
  getMonthKey,
  getPrevMonthDate,
  formatShortDate,
} from '../utils/date';
import { showToast } from '../utils/toast';
import { triggerHaptic } from '../utils/haptics';

export default function HomeView({ filterDate, setFilterDate, settings, onNavigateTab }) {
  const [user, setUser] = useState(auth.currentUser);
  const [milkEntries, setMilkEntries] = useState([]);
  const [gasEntries, setGasEntries] = useState([]);
  const [cockpitBusy, setCockpitBusy] = useState(false);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((u) => setUser(u));
    return unsubscribe;
  }, []);

  const headerTitle = useMemo(() => {
    if (user?.displayName) {
      return `Hello ${user.displayName.split(' ')[0]}`;
    }
    return 'Hello Vikram';
  }, [user]);

  const loadAllData = useCallback(async () => {
    try {
      const [milk, gas] = await Promise.all([db.getAll('milk'), db.getAll('gas')]);
      setMilkEntries(milk || []);
      setGasEntries(gas || []);
    } catch (err) {
      console.error('Failed to load data for dashboard', err);
    }
  }, []);

  useEffect(() => {
    loadAllData();
    const handleSync = () => loadAllData();
    window.addEventListener('db-synced', handleSync);
    return () => window.removeEventListener('db-synced', handleSync);
  }, [filterDate, loadAllData]);

  /* ── Today's Action Cockpit state ─────────── */
  const todayStr = toLocalDateStr();
  const todayMilkEntry = useMemo(
    () => milkEntries.find((e) => e && e.date === todayStr) || null,
    [milkEntries, todayStr]
  );
  const todayDefaultQty = getEffectiveMilkQty(todayStr, settings);
  const todayDefaultPrice = getEffectiveMilkPrice(todayStr, settings);

  const missingEarlierDaysCount = useMemo(() => {
    if (todayMilkEntry) return 0;
    const now = new Date();
    const monthKey = getMonthKey(now);
    const monthEntries = milkEntries.filter(
      (e) => e && e.date && e.date.startsWith(monthKey) && e.date < todayStr
    );
    const existingSet = new Set(monthEntries.map((e) => e.date));
    let startDay = 1;
    if (monthEntries.length > 0) {
      const latestStr = monthEntries.reduce((max, e) => (e.date > max ? e.date : max), '');
      const latestDate = parseLocalDate(latestStr);
      if (latestDate) startDay = latestDate.getDate() + 1;
    }
    let count = 0;
    for (let d = startDay; d < now.getDate(); d++) {
      const dateStr = `${monthKey}-${String(d).padStart(2, '0')}`;
      if (!existingSet.has(dateStr)) count++;
    }
    return count;
  }, [milkEntries, todayMilkEntry, todayStr]);

  const handleQuickDeliverToday = async () => {
    if (cockpitBusy) return;
    triggerHaptic(12);
    setCockpitBusy(true);
    try {
      const total = Number((todayDefaultQty * todayDefaultPrice).toFixed(2));
      await db.put('milk', {
        id: todayMilkEntry?.id || Date.now().toString(),
        date: todayStr,
        qty: todayDefaultQty,
        price: todayDefaultPrice,
        total,
        isPaused: false,
        updatedAt: Date.now(),
      });
      showToast(`Logged today's milk (${todayDefaultQty}L).`, 'success');
      await loadAllData();
    } catch {
      showToast('Failed to log milk.', 'error');
    } finally {
      setCockpitBusy(false);
    }
  };

  const handleQuickPauseToday = async () => {
    if (cockpitBusy) return;
    triggerHaptic(12);
    setCockpitBusy(true);
    try {
      await db.put('milk', {
        id: todayMilkEntry?.id || Date.now().toString(),
        date: todayStr,
        qty: 0,
        price: 0,
        total: 0,
        isPaused: true,
        updatedAt: Date.now(),
      });
      showToast("Marked today's milk as paused.", 'info');
      await loadAllData();
    } catch {
      showToast('Failed to pause today.', 'error');
    } finally {
      setCockpitBusy(false);
    }
  };

  const handleQuickBackfillToToday = async () => {
    if (cockpitBusy) return;
    triggerHaptic(15);
    setCockpitBusy(true);
    try {
      const now = new Date();
      const monthKey = getMonthKey(now);
      const monthEntries = milkEntries.filter(
        (e) => e && e.date && e.date.startsWith(monthKey) && e.date <= todayStr
      );
      const existingSet = new Set(monthEntries.map((e) => e.date));
      let startDay = 1;
      if (monthEntries.length > 0) {
        const latestStr = monthEntries.reduce((max, e) => (e.date > max ? e.date : max), '');
        const latestDate = parseLocalDate(latestStr);
        if (latestDate) startDay = latestDate.getDate() + 1;
      }
      const nowMs = Date.now();
      const items = [];
      for (let d = startDay; d <= now.getDate(); d++) {
        const dateStr = `${monthKey}-${String(d).padStart(2, '0')}`;
        if (!existingSet.has(dateStr)) {
          const qty = getEffectiveMilkQty(dateStr, settings);
          const price = getEffectiveMilkPrice(dateStr, settings);
          items.push({
            id: String(nowMs + items.length),
            date: dateStr,
            qty,
            price,
            total: Number((qty * price).toFixed(2)),
            isPaused: false,
            updatedAt: nowMs,
          });
        }
      }
      if (items.length > 0) {
        await db.putMany('milk', items);
        showToast(
          `Logged ${items.length} days (${formatShortDate(items[0].date)} – ${formatShortDate(items[items.length - 1].date)}).`,
          'success'
        );
        await loadAllData();
      }
    } catch {
      showToast('Failed to backfill entries.', 'error');
    } finally {
      setCockpitBusy(false);
    }
  };

  /* ── Aggregate calculations + MoM + Milk projection ─────────── */
  const calculations = useMemo(() => {
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const targetMonth = getMonthKey(filterDate);
    const prevDate = getPrevMonthDate(filterDate);
    const prevMonth = getMonthKey(prevDate);
    const prevMonthLabel = shortMonths[prevDate.getMonth()];

    const milkThisMonth = milkEntries.filter((e) => e && e.date && e.date.startsWith(targetMonth));
    const milkSpend = milkThisMonth.reduce((sum, e) => sum + (e.isPaused ? 0 : Number(e.total || 0)), 0);
    const milkLiters = Number(
      milkThisMonth.reduce((sum, e) => sum + (e.isPaused ? 0 : Number(e.qty || 0)), 0).toFixed(2)
    );

    const gasSpend = gasEntries
      .filter((e) => e && e.installDate && e.installDate.startsWith(targetMonth))
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const totalSpend = milkSpend + gasSpend;

    // Previous month totals for MoM comparison
    const prevMilkSpend = milkEntries
      .filter((e) => e && e.date && e.date.startsWith(prevMonth))
      .reduce((sum, e) => sum + (e.isPaused ? 0 : Number(e.total || 0)), 0);
    const prevGasSpend = gasEntries
      .filter((e) => e && e.installDate && e.installDate.startsWith(prevMonth))
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const prevTotalSpend = prevMilkSpend + prevGasSpend;
    const totalDelta = totalSpend - prevTotalSpend;
    const milkDelta = milkSpend - prevMilkSpend;

    // Projected end-of-month milk bill (only for current or future months)
    const today = new Date();
    const todayMonthKey = getMonthKey(today);
    const daysInMonth = new Date(filterDate.getFullYear(), filterDate.getMonth() + 1, 0).getDate();
    let projectedMilkSpend = null;
    let remainingDaysToProject = 0;

    if (targetMonth >= todayMonthKey) {
      const existingSet = new Set(milkThisMonth.map((e) => e.date));
      const startDay = targetMonth === todayMonthKey ? today.getDate() : 1;
      let extraSpend = 0;
      for (let d = startDay; d <= daysInMonth; d++) {
        const dateStr = `${targetMonth}-${String(d).padStart(2, '0')}`;
        if (!existingSet.has(dateStr)) {
          const effQty = getEffectiveMilkQty(dateStr, settings);
          const effPrice = getEffectiveMilkPrice(dateStr, settings);
          extraSpend += effQty * effPrice;
          remainingDaysToProject++;
        }
      }
      if (remainingDaysToProject > 0) {
        projectedMilkSpend = milkSpend + extraSpend;
      }
    }

    return {
      totalSpend,
      milkSpend,
      milkLiters,
      gasSpend,
      prevTotalSpend,
      prevMilkSpend,
      prevMonthLabel,
      totalDelta,
      milkDelta,
      projectedMilkSpend,
      remainingDaysToProject,
    };
  }, [milkEntries, gasEntries, filterDate, settings]);

  /* ── Gas cylinder prediction ────────── */
  const gasPrediction = useMemo(() => {
    const sortedGas = [...gasEntries]
      .filter((e) => e && e.installDate)
      .sort((a, b) => (b.installDate || '').localeCompare(a.installDate || ''));
    const activeCylinder = sortedGas.find((e) => !e.uninstallDate);
    const completedCylinders = sortedGas.filter((e) => e.uninstallDate && e.installDate);

    let avgLifespan = 45;
    if (completedCylinders.length > 0) {
      const validDurations = completedCylinders
        .map((e) => {
          const start = parseLocalDate(e.installDate);
          const end = parseLocalDate(e.uninstallDate);
          if (!start || !end || end < start) return null;
          return Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
        })
        .filter((d) => d != null);
      if (validDurations.length > 0) {
        avgLifespan = Math.max(1, Math.round(validDurations.reduce((s, d) => s + d, 0) / validDurations.length));
      }
    }

    if (activeCylinder) {
      const start = parseLocalDate(activeCylinder.installDate);
      const today = parseLocalDate(toLocalDateStr());
      const daysActive = start && today ? Math.max(0, Math.round((today - start) / (1000 * 60 * 60 * 24))) : 0;
      const remainingDays = Math.max(0, avgLifespan - daysActive);
      const percentLeft = Math.round(Math.max(0, Math.min(100, (remainingDays / avgLifespan) * 100)));
      const estUninstall = start ? new Date(start.getTime() + avgLifespan * 24 * 60 * 60 * 1000) : null;
      const activeAmount = Number(activeCylinder.amount);
      // Use max(avgLifespan, daysActive) so day-0 cylinder never shows full price as per-day cost!
      const estCostPerDay = activeAmount > 0 ? activeAmount / Math.max(avgLifespan, daysActive) : null;

      return {
        hasActive: true,
        daysActive,
        remainingDays,
        percentLeft,
        estUninstallDate: estUninstall ? formatShortDate(toLocalDateStr(estUninstall)) : '—',
        avgLifespan,
        estCostPerDay,
        isLowGas: remainingDays <= 5,
      };
    }

    return { hasActive: false, avgLifespan, isLowGas: false };
  }, [gasEntries]);

  return (
    <div className="space-y-4 pb-8">
      <StickyHeader title={headerTitle} date={filterDate} setDate={setFilterDate} />

      {/* ── Low Gas Alert Banner ───────────── */}
      {gasPrediction.isLowGas && (
        <div
          className="px-3.5 py-3 rounded-xl flex items-center gap-2.5"
          style={{
            background: 'var(--orange-light)',
            border: '0.5px solid rgba(255, 149, 0, 0.35)',
          }}
        >
          <AlertTriangle size={18} style={{ color: 'var(--orange)', flexShrink: 0 }} />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold leading-tight" style={{ color: 'var(--orange)' }}>
              {gasPrediction.remainingDays === 0
                ? 'Active gas cylinder may be empty soon'
                : `Low Gas — ~${gasPrediction.remainingDays} ${gasPrediction.remainingDays === 1 ? 'day' : 'days'} left`}
            </p>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--label-secondary)' }}>
              Est. empty: {gasPrediction.estUninstallDate} (based on {gasPrediction.avgLifespan}d avg)
            </p>
          </div>
        </div>
      )}

      {/* ── Today's Action Cockpit (Milk Quick Card) ── */}
      <GlassCard className="p-4">
        {!todayMilkEntry ? (
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--accent-light)' }}>
                  <Milk size={18} style={{ color: 'var(--accent)' }} />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                    Today&apos;s Milk
                  </p>
                  <p className="text-[14px] font-semibold truncate" style={{ color: 'var(--label-primary)' }}>
                    {todayDefaultQty}L @ {settings.currency}{todayDefaultPrice}/L
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-medium flex-shrink-0" style={{ color: 'var(--label-tertiary)' }}>
                {formatShortDate(todayStr)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={handleQuickDeliverToday}
                disabled={cockpitBusy}
                className="py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-semibold text-white active:opacity-80"
                style={{ background: 'var(--green)', opacity: cockpitBusy ? 0.6 : 1 }}
              >
                <Check size={15} strokeWidth={2.5} />
                Delivered
              </button>
              <button
                onClick={handleQuickPauseToday}
                disabled={cockpitBusy}
                className="py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-semibold active:opacity-80"
                style={{ background: 'var(--orange-light)', color: 'var(--orange)', opacity: cockpitBusy ? 0.6 : 1 }}
              >
                <PauseCircle size={15} />
                Pause
              </button>
            </div>

            {missingEarlierDaysCount > 0 && (
              <button
                onClick={handleQuickBackfillToToday}
                disabled={cockpitBusy}
                className="mt-2.5 w-full py-1.5 text-[12px] font-semibold text-center rounded-lg active:opacity-70"
                style={{ color: 'var(--accent)', background: 'var(--accent-light)' }}
              >
                Fill {missingEarlierDaysCount} earlier unmarked {missingEarlierDaysCount === 1 ? 'day' : 'days'} + today
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{
                  background: todayMilkEntry.isPaused ? 'var(--orange-light)' : 'var(--green-light)',
                  color: todayMilkEntry.isPaused ? 'var(--orange)' : 'var(--green)',
                }}
              >
                {todayMilkEntry.isPaused ? <PauseCircle size={18} /> : <Check size={18} strokeWidth={2.5} />}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--label-tertiary)' }}>
                  Today · {formatShortDate(todayStr)}
                </p>
                <p className="text-[14px] font-semibold truncate" style={{ color: 'var(--label-primary)' }}>
                  {todayMilkEntry.isPaused
                    ? 'Milk Paused'
                    : `Delivered (${todayMilkEntry.qty}L · ${settings.currency}${Number(todayMilkEntry.total).toFixed(0)})`}
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                triggerHaptic(8);
                if (onNavigateTab) onNavigateTab('milk');
              }}
              className="px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 text-[12px] font-semibold active:opacity-70 flex-shrink-0"
              style={{ background: 'var(--fill-tertiary)', color: 'var(--accent)' }}
            >
              <Edit3 size={13} />
              Edit
            </button>
          </div>
        )}
      </GlassCard>

      {/* ── Monthly Overview ──────────────── */}
      <GlassCard className="p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--label-tertiary)' }}>
          Monthly Overview
        </p>

        {calculations.totalSpend > 0 ? (
          <>
            <div className="flex items-baseline flex-wrap gap-2.5 mb-4">
              <p className="text-[34px] font-bold tracking-tight leading-none" style={{ color: 'var(--label-primary)' }}>
                {settings.currency}{calculations.totalSpend.toFixed(0)}
              </p>
              {calculations.prevTotalSpend > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums"
                  style={{
                    background:
                      calculations.totalDelta > 0
                        ? 'var(--red-light)'
                        : calculations.totalDelta < 0
                          ? 'var(--green-light)'
                          : 'var(--fill-tertiary)',
                    color:
                      calculations.totalDelta > 0
                        ? 'var(--red)'
                        : calculations.totalDelta < 0
                          ? 'var(--green)'
                          : 'var(--label-secondary)',
                  }}
                >
                  {calculations.totalDelta > 0 ? (
                    <><TrendingUp size={11} /> +{settings.currency}{Math.abs(calculations.totalDelta).toFixed(0)} vs {calculations.prevMonthLabel}</>
                  ) : calculations.totalDelta < 0 ? (
                    <><TrendingDown size={11} /> -{settings.currency}{Math.abs(calculations.totalDelta).toFixed(0)} vs {calculations.prevMonthLabel}</>
                  ) : (
                    <><Minus size={11} /> Same as {calculations.prevMonthLabel}</>
                  )}
                </span>
              )}
            </div>

            <div style={{ borderTop: '0.5px solid var(--separator)' }}>
              {/* Milk row */}
              <div className="flex items-center justify-between py-3" style={{ borderBottom: '0.5px solid var(--separator)' }}>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'var(--accent-light)' }}>
                    <Milk size={16} style={{ color: 'var(--accent)' }} />
                  </div>
                  <span className="text-[15px] font-medium" style={{ color: 'var(--label-primary)' }}>Milk</span>
                </div>
                <span className="text-[15px] font-semibold tabular-nums" style={{ color: 'var(--label-primary)' }}>
                  {settings.currency}{calculations.milkSpend.toFixed(0)}
                </span>
              </div>

              {/* Gas row */}
              <div className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'var(--orange-light)' }}>
                    <Flame size={16} style={{ color: 'var(--orange)' }} />
                  </div>
                  <span className="text-[15px] font-medium" style={{ color: 'var(--label-primary)' }}>Gas</span>
                </div>
                <span className="text-[15px] font-semibold tabular-nums" style={{ color: 'var(--label-primary)' }}>
                  {settings.currency}{calculations.gasSpend.toFixed(0)}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="py-10 flex flex-col items-center justify-center text-center gap-2">
            <HelpCircle size={32} style={{ color: 'var(--label-tertiary)' }} />
            <p className="text-[13px]" style={{ color: 'var(--label-secondary)' }}>
              No expenses logged this month.
            </p>
          </div>
        )}
      </GlassCard>

      {/* ── Gas Cylinder Status ────────────── */}
      <GlassCard className="p-5">
        <div className="flex justify-between items-start">
          <div className="flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--orange)' }}>
              Gas Cylinder
            </p>
            {gasPrediction.hasActive ? (
              <>
                <p className="text-[28px] font-bold tracking-tight leading-tight" style={{ color: 'var(--label-primary)' }}>
                  {gasPrediction.remainingDays}
                  <span className="text-[17px] font-medium ml-1" style={{ color: 'var(--label-secondary)' }}>days left</span>
                </p>
                <p className="text-[13px] mt-1" style={{ color: 'var(--label-secondary)' }}>
                  Est. empty: {gasPrediction.estUninstallDate} · {gasPrediction.percentLeft}% remaining
                  {gasPrediction.estCostPerDay != null ? ` · Est. ${settings.currency}${gasPrediction.estCostPerDay.toFixed(2)}/day` : ''}
                </p>
              </>
            ) : (
              <>
                <p className="text-[17px] font-semibold" style={{ color: 'var(--label-primary)' }}>
                  No Active Cylinder
                </p>
                <p className="text-[13px] mt-0.5" style={{ color: 'var(--label-secondary)' }}>
                  Go to Gas tab to start a new cylinder log.
                </p>
              </>
            )}
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center ml-3" style={{ background: 'var(--orange-light)' }}>
            <Flame size={20} style={{ color: 'var(--orange)' }} />
          </div>
        </div>
        {gasPrediction.hasActive && (
          <div className="w-full h-1.5 rounded-full mt-4 overflow-hidden" style={{ background: 'var(--fill-tertiary)' }}>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${gasPrediction.percentLeft}%` }}
              className="h-full rounded-full"
              style={{ background: 'var(--orange)' }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
            />
          </div>
        )}
      </GlassCard>

      {/* ── Milk Summary ──────────────────── */}
      <GlassCard className="p-5">
        <div className="flex justify-between items-start">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
              Milk Delivery
            </p>
            <p className="text-[28px] font-bold tracking-tight leading-tight" style={{ color: 'var(--label-primary)' }}>
              {calculations.milkLiters}
              <span className="text-[17px] font-medium ml-1" style={{ color: 'var(--label-secondary)' }}>liters</span>
            </p>
            <p className="text-[13px] mt-1" style={{ color: 'var(--label-secondary)' }}>
              {settings.currency}{calculations.milkSpend.toFixed(0)} spent this month
              {calculations.prevMilkSpend > 0 && calculations.milkDelta !== 0 ? (
                <span className="ml-1.5" style={{ color: 'var(--label-tertiary)' }}>
                  ({calculations.milkDelta > 0 ? '+' : '-'}{settings.currency}{Math.abs(calculations.milkDelta).toFixed(0)} vs {calculations.prevMonthLabel})
                </span>
              ) : null}
            </p>
            {calculations.projectedMilkSpend != null && (
              <p className="text-[12px] font-medium mt-1.5 tabular-nums" style={{ color: 'var(--accent)' }}>
                On track for ~{settings.currency}{calculations.projectedMilkSpend.toFixed(0)} milk bill ({calculations.remainingDaysToProject} {calculations.remainingDaysToProject === 1 ? 'day' : 'days'} left)
              </p>
            )}
          </div>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center ml-3" style={{ background: 'var(--accent-light)' }}>
            <Milk size={20} style={{ color: 'var(--accent)' }} />
          </div>
        </div>
      </GlassCard>

      {/* ── 6M / 12M Spend Trend Archive ─── */}
      <SpendTrendChart
        milkEntries={milkEntries}
        gasEntries={gasEntries}
        anchorDate={filterDate}
        currency={settings.currency}
      />
    </div>
  );
}
