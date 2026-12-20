import { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from './UI';
import { getMonthKey } from '../utils/date';
import { triggerHaptic } from '../utils/haptics';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function SpendTrendChart({ milkEntries = [], gasEntries = [], anchorDate, currency = '₹' }) {
  const [range, setRange] = useState(6);
  const [selectedKey, setSelectedKey] = useState(null);

  const data = useMemo(() => {
    const base = anchorDate ? new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1) : new Date();
    const months = [];

    for (let i = range - 1; i >= 0; i--) {
      const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
      const key = getMonthKey(d);
      const milk = milkEntries
        .filter((e) => e && e.date && e.date.startsWith(key) && !e.isPaused)
        .reduce((sum, e) => sum + Number(e.total || 0), 0);
      const gas = gasEntries
        .filter((e) => e && e.installDate && e.installDate.startsWith(key))
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);

      months.push({
        key,
        shortLabel: SHORT_MONTHS[d.getMonth()],
        fullLabel: `${SHORT_MONTHS[d.getMonth()]} '${String(d.getFullYear()).slice(-2)}`,
        milk,
        gas,
        total: milk + gas,
      });
    }

    const maxTotal = Math.max(1, ...months.map((m) => m.total));
    const sumTotal = months.reduce((s, m) => s + m.total, 0);
    const hasAnyData = months.some((m) => m.total > 0);
    return { months, maxTotal, sumTotal, hasAnyData };
  }, [milkEntries, gasEntries, anchorDate, range]);

  const activeItem = useMemo(() => {
    if (selectedKey) {
      const found = data.months.find((m) => m.key === selectedKey);
      if (found) return found;
    }
    return data.months[data.months.length - 1];
  }, [data.months, selectedKey]);

  return (
    <GlassCard className="p-4">
      {/* Header + 6M / 12M Segmented Toggle */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--label-tertiary)' }}>
            Spend Trend
          </p>
          {data.hasAnyData && (
            <p className="text-[12px] font-medium tabular-nums mt-0.5" style={{ color: 'var(--label-secondary)' }}>
              {range}m total: <strong style={{ color: 'var(--label-primary)' }}>{currency}{data.sumTotal.toFixed(0)}</strong>
            </p>
          )}
        </div>

        <div
          className="inline-flex p-0.5 rounded-lg"
          style={{ background: 'var(--fill-tertiary)' }}
        >
          {[6, 12].map((r) => {
            const active = range === r;
            return (
              <button
                key={r}
                onClick={() => {
                  triggerHaptic(8);
                  setRange(r);
                  setSelectedKey(null);
                }}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all"
                style={{
                  background: active ? 'var(--surface)' : 'transparent',
                  color: active ? 'var(--label-primary)' : 'var(--label-secondary)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                {r}M
              </button>
            );
          })}
        </div>
      </div>

      {!data.hasAnyData ? (
        <div className="py-8 text-center">
          <p className="text-[13px]" style={{ color: 'var(--label-secondary)' }}>
            No milk or gas spending recorded in the last {range} months.
          </p>
        </div>
      ) : (
        <>
          {/* Selected Month Detail Strip */}
          {activeItem && (
            <div
              className="flex items-center justify-between flex-wrap gap-1.5 px-3 py-2 rounded-xl mb-3 text-[12px]"
              style={{ background: 'var(--fill-quaternary)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--label-primary)' }}>
                {activeItem.fullLabel}: <span className="tabular-nums">{currency}{activeItem.total.toFixed(0)}</span>
              </span>
              <span className="flex items-center gap-2.5 text-[11px] tabular-nums" style={{ color: 'var(--label-secondary)' }}>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full" style={{ background: 'var(--accent)' }} />
                  {currency}{activeItem.milk.toFixed(0)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full" style={{ background: 'var(--orange)' }} />
                  {currency}{activeItem.gas.toFixed(0)}
                </span>
              </span>
            </div>
          )}

          {/* Stacked Bar Chart */}
          <div
            className="flex items-end justify-between"
            style={{ height: 112, gap: range === 12 ? 4 : 8 }}
          >
            {data.months.map((m) => {
              const isSelected = activeItem?.key === m.key;
              const totalPct = m.total > 0 ? Math.max(6, Math.round((m.total / data.maxTotal) * 100)) : 0;
              const milkPct = m.total > 0 ? (m.milk / m.total) * 100 : 0;
              const gasPct = m.total > 0 ? (m.gas / m.total) * 100 : 0;

              return (
                <button
                  key={m.key}
                  onClick={() => {
                    triggerHaptic(6);
                    setSelectedKey(m.key);
                  }}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 min-w-0 group"
                  aria-label={`${m.fullLabel}: ${currency}${m.total.toFixed(0)}`}
                >
                  <div className="w-full flex-1 flex items-end justify-center">
                    {m.total > 0 ? (
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${totalPct}%` }}
                        transition={{ duration: 0.45, ease: 'easeOut' }}
                        className="w-full rounded-t-md overflow-hidden flex flex-col justify-end"
                        style={{
                          maxWidth: range === 12 ? 16 : 28,
                          opacity: isSelected ? 1 : 0.65,
                          boxShadow: isSelected ? '0 0 0 1.5px var(--label-primary)' : 'none',
                        }}
                      >
                        {gasPct > 0 && (
                          <div style={{ height: `${gasPct}%`, background: 'var(--orange)', minHeight: 3 }} />
                        )}
                        {milkPct > 0 && (
                          <div style={{ height: `${milkPct}%`, background: 'var(--accent)', minHeight: 3 }} />
                        )}
                      </motion.div>
                    ) : (
                      <div
                        className="w-full rounded-full"
                        style={{
                          maxWidth: range === 12 ? 16 : 28,
                          height: 3,
                          background: 'var(--fill-tertiary)',
                        }}
                      />
                    )}
                  </div>
                  <span
                    className="leading-none truncate"
                    style={{
                      fontSize: range === 12 ? 9 : 10,
                      fontWeight: isSelected ? 700 : 500,
                      color: isSelected ? 'var(--label-primary)' : 'var(--label-tertiary)',
                    }}
                  >
                    {range === 12 ? m.shortLabel[0] : m.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex items-center justify-center gap-4 mt-3 pt-2.5 text-[11px]" style={{ borderTop: '0.5px solid var(--separator)', color: 'var(--label-secondary)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--accent)' }} />
              Milk
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--orange)' }} />
              Gas
            </span>
            <span className="text-[10px]" style={{ color: 'var(--label-tertiary)' }}>
              Tap a bar for details
            </span>
          </div>
        </>
      )}
    </GlassCard>
  );
}
