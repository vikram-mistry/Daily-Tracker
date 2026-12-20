import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, X, User, Edit3, Trash2, CheckCircle2, AlertCircle, CloudOff, Info, RefreshCw } from 'lucide-react';
import { auth } from '../firebase';
import { getLastSyncedAt } from '../db';

/* ── Card ───────────────────────────────── */
const GlassCard = ({ children, className = '', onClick, style = {} }) => (
  <div
    onClick={onClick}
    style={style}
    className={`m3-card ${onClick ? 'cursor-pointer active:opacity-80' : ''} ${className}`}
  >
    {children}
  </div>
);

/* ── Swipeable List Item ────────────────── */
const SwipeableItem = ({ children, onDelete, onEdit }) => (
  <div className="relative w-full rounded-xl overflow-hidden mb-2 m3-swipe-outer">
    <div className="absolute inset-0 flex items-center justify-between px-5">
      <div className="flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--accent)' }}>
        <Edit3 size={15} /> Edit
      </div>
      <div className="flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--red)' }}>
        Delete <Trash2 size={15} />
      </div>
    </div>
    <motion.div
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.8}
      onDragEnd={(e, info) => {
        if (info.offset.x < -80 && onDelete) onDelete();
        if (info.offset.x > 80 && onEdit) onEdit();
      }}
      className="relative rounded-xl p-4 z-10 m3-swipe-inner"
    >
      {children}
    </motion.div>
  </div>
);

/* ── Bottom Sheet / Centered Modal ──────── */
const BottomSheet = ({ isOpen, onClose, title, children, isCentered = false }) => {
  const content = (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50"
            style={{ background: 'rgba(0,0,0,0.35)' }}
          />
          <div
            className={`fixed inset-0 z-50 flex ${isCentered ? 'items-center justify-center p-5' : 'items-end'}`}
            style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            <motion.div
              initial={isCentered ? { scale: 0.95, opacity: 0 } : { y: '100%' }}
              animate={isCentered ? { scale: 1, opacity: 1 } : { y: 0 }}
              exit={isCentered ? { scale: 0.95, opacity: 0 } : { y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className={`w-full max-w-md max-h-[85svh] overflow-y-auto m3-sheet`}
              style={{
                borderRadius: isCentered ? '14px' : '14px 14px 0 0',
                paddingBottom: isCentered ? 0 : 'max(16px, env(safe-area-inset-bottom))',
              }}
            >
              {!isCentered && (
                <div
                  className="w-9 h-[5px] rounded-full mx-auto mt-2.5 mb-1"
                  style={{ background: 'var(--sheet-handle)' }}
                />
              )}
              <div className="p-5">
                <div className="flex justify-between items-center mb-5">
                  <h2 className="text-[17px] font-semibold" style={{ color: 'var(--label-primary)' }}>
                    {title}
                  </h2>
                  <button
                    onClick={onClose}
                    className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full"
                    aria-label="Close"
                  >
                    <div 
                      className="w-[30px] h-[30px] rounded-full flex items-center justify-center"
                      style={{ background: 'var(--fill-tertiary)' }}
                    >
                      <X size={14} strokeWidth={2.5} style={{ color: 'var(--label-secondary)' }} />
                    </div>
                  </button>
                </div>
                {children}
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
};

/* ── iOS-style Navigation Bar ───────────── */
const StickyHeader = ({ title, date, setDate, hideMonthFilter = false }) => {
  const [user, setUser] = useState(auth.currentUser);
  const [syncState, setSyncState] = useState(() => ({
    status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle',
    lastSyncedAt: getLastSyncedAt(),
  }));

  useEffect(() => {
    const unsub = auth.onAuthStateChanged((u) => setUser(u));
    const handleSyncStatus = (e) => {
      if (e.detail) setSyncState((prev) => ({ ...prev, ...e.detail }));
    };
    const handleOnline = () => setSyncState((prev) => ({ ...prev, status: 'idle' }));
    const handleOffline = () => setSyncState((prev) => ({ ...prev, status: 'offline' }));

    window.addEventListener('sync-status', handleSyncStatus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      unsub();
      window.removeEventListener('sync-status', handleSyncStatus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const statusDotColor =
    syncState.status === 'offline'
      ? 'var(--orange)'
      : syncState.status === 'error'
        ? 'var(--red)'
        : syncState.status === 'syncing'
          ? 'var(--accent)'
          : user
            ? 'var(--green)'
            : null;

  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const handlePrev = () => setDate(new Date(date.getFullYear(), date.getMonth() - 1, 1));
  const handleNext = () => setDate(new Date(date.getFullYear(), date.getMonth() + 1, 1));

  return (
    <div
      className="sticky top-0 z-30 -mx-4 px-4"
      style={{
        paddingTop: 'max(calc(env(safe-area-inset-top, 0px) + 20px), 58px)',
        paddingBottom: '10px',
        marginBottom: '12px',
        background: 'var(--header-bg)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        borderBottom: '0.5px solid var(--separator)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h1
          className="text-[20px] font-bold tracking-tight truncate flex-shrink min-w-0"
          style={{ color: 'var(--label-primary)' }}
        >
          {title}
        </h1>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {!hideMonthFilter && (
            <div 
              className="flex items-center rounded-full px-1 py-0.5"
              style={{ background: 'var(--fill-quaternary)', border: '0.5px solid var(--separator)' }}
            >
              <button 
                onClick={handlePrev} 
                className="w-7 h-7 flex items-center justify-center rounded-full active:opacity-60"
                aria-label="Previous month"
              >
                <ChevronLeft size={16} style={{ color: 'var(--accent)' }} />
              </button>
              <span
                className="text-[12px] font-semibold px-1 text-center min-w-[62px] tabular-nums"
                style={{ color: 'var(--label-primary)' }}
              >
                {shortMonths[date.getMonth()]} '{String(date.getFullYear()).slice(-2)}
              </span>
              <button 
                onClick={handleNext} 
                className="w-7 h-7 flex items-center justify-center rounded-full active:opacity-60"
                aria-label="Next month"
              >
                <ChevronRight size={16} style={{ color: 'var(--accent)' }} />
              </button>
            </div>
          )}

          <button
            onClick={() => window.dispatchEvent(new Event('open-profile'))}
            className="w-9 h-9 -mr-1 flex items-center justify-center rounded-full relative"
            aria-label="Profile and Sync"
          >
            <div 
              className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0"
              style={{ background: 'var(--fill-tertiary)' }}
            >
              {user ? (
                user.photoURL ? (
                  <>
                    <img
                      src={user.photoURL}
                      alt=""
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.target.style.display = 'none';
                        if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                      }}
                    />
                    <span
                      className="text-xs font-semibold w-full h-full items-center justify-center hidden"
                      style={{ color: 'var(--accent)', background: 'var(--accent-light)' }}
                    >
                      {user.displayName?.[0] || 'U'}
                    </span>
                  </>
                ) : (
                  <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                    {user.displayName?.[0] || 'U'}
                  </span>
                )
              ) : (
                <User size={16} style={{ color: 'var(--label-tertiary)' }} />
              )}
            </div>
            {syncState.status === 'syncing' ? (
              <span
                className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full flex items-center justify-center"
                style={{ background: 'var(--accent)', border: '1.5px solid var(--bg)' }}
              >
                <RefreshCw size={8} className="animate-spin text-white" />
              </span>
            ) : statusDotColor ? (
              <span
                className="absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full"
                style={{
                  background: statusDotColor,
                  border: '1.5px solid var(--bg)',
                }}
              />
            ) : null}
          </button>
        </div>
      </div>

      {syncState.status === 'offline' && (
        <div
          className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium"
          style={{ background: 'var(--orange-light)', color: 'var(--orange)' }}
        >
          <CloudOff size={12} />
          Offline — changes saved on this device
        </div>
      )}
    </div>
  );
};

/* ── Toast Notifications ────────────────── */
const ToastContainer = () => {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const handleToast = (e) => {
      const toast = e.detail;
      if (!toast?.message) return;
      setToasts((prev) => [...prev.slice(-2), toast]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, toast.duration || 3000);
    };
    window.addEventListener('app-toast', handleToast);
    return () => window.removeEventListener('app-toast', handleToast);
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed left-4 right-4 z-[100] max-w-md mx-auto pointer-events-none flex flex-col gap-2"
      style={{ top: 'max(calc(env(safe-area-inset-top, 0px) + 12px), 16px)' }}
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const isSuccess = toast.type === 'success';
          const isError = toast.type === 'error';
          const isWarning = toast.type === 'warning';
          const iconColor = isSuccess
            ? 'var(--green)'
            : isError
              ? 'var(--red)'
              : isWarning
                ? 'var(--orange)'
                : 'var(--accent)';
          const Icon = isSuccess
            ? CheckCircle2
            : isError || isWarning
              ? AlertCircle
              : Info;

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ type: 'spring', damping: 24, stiffness: 320 }}
              className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl shadow-lg"
              style={{
                background: 'var(--sheet-bg)',
                border: '0.5px solid var(--sheet-border)',
                color: 'var(--label-primary)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
              }}
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
            >
              <Icon size={17} style={{ color: iconColor, flexShrink: 0 }} />
              <span className="text-[13px] font-medium leading-snug">{toast.message}</span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>,
    document.body
  );
};

export { GlassCard, SwipeableItem, BottomSheet, StickyHeader, ToastContainer };