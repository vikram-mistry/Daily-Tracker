import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Milk, Flame, Settings, Home, LogIn, LogOut, RefreshCw, User, WifiOff, CheckCircle2, AlertCircle,
} from 'lucide-react';
import { db, DEFAULT_SETTINGS, getLastSyncedAt } from './db';
import { BottomSheet, ToastContainer } from './components/UI';
import HomeView from './views/HomeView';
import MilkView from './views/MilkView';
import GasView from './views/GasView';
import SettingsView from './views/SettingsView';
import { auth, provider, signInWithPopup, signOut, updateProfile } from './firebase';
import { showToast } from './utils/toast';
import { formatRelativeTime } from './utils/date';
import { triggerHaptic } from './utils/haptics';

export default function App() {
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const action = new URLSearchParams(window.location.search).get('action');
      if (action === 'log-milk') return 'milk';
      if (action === 'gas') return 'gas';
    } catch {
      // Ignore malformed URLs
    }
    return 'home';
  });
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [isReady, setIsReady] = useState(false);

  // Firebase Auth & Sync
  const [user, setUser] = useState(auth.currentUser);
  const [syncing, setSyncing] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [syncState, setSyncState] = useState(() => ({
    status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle',
    lastSyncedAt: getLastSyncedAt(),
    error: null,
  }));

  // Global Month/Year filter
  const [filterDate, setFilterDate] = useState(new Date());

  // Pull-to-refresh state
  const scrollRef = useRef(null);
  const pullStartYRef = useRef(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  // Clean up PWA quick-shortcut query params after initial tab selection
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('action')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // Ignore malformed URLs
    }
  }, []);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (u) => {
      setUser(u);
      if (u) {
        try {
          await db.syncUpAndDown();
          const fresh = await db.get('settings', 'main');
          if (fresh) setSettings(fresh);
        } catch (e) {
          console.error('Auth sync error', e);
        }
        const googlePhoto = u.providerData?.[0]?.photoURL;
        if (googlePhoto && googlePhoto !== u.photoURL) {
          updateProfile(u, { photoURL: googlePhoto })
            .then(() => setUser((prev) => (prev ? { ...prev, photoURL: googlePhoto } : null)))
            .catch((e) => console.log('Google photo cache synced', e));
        }
      }
    });

    const handleOpenProfile = () => setIsProfileOpen(true);
    window.addEventListener('open-profile', handleOpenProfile);

    const handleDbSynced = async () => {
      try {
        const fresh = await db.get('settings', 'main');
        if (fresh) setSettings(fresh);
      } catch (err) {
        console.error('Failed to refresh settings on db-synced', err);
      }
    };
    window.addEventListener('db-synced', handleDbSynced);

    const handleSyncStatus = (e) => {
      if (e.detail) {
        setSyncState((prev) => ({
          ...prev,
          status: e.detail.status || prev.status,
          lastSyncedAt: e.detail.lastSyncedAt ?? prev.lastSyncedAt,
          error: e.detail.error || null,
        }));
      }
    };
    const handleOnline = async () => {
      setSyncState((prev) => ({ ...prev, status: 'idle', error: null }));
      if (auth.currentUser) {
        try {
          await db.syncUpAndDown();
          showToast('Back online — synced!', 'success');
        } catch {
          // Handled via sync-status event
        }
      }
    };
    const handleOffline = () => {
      setSyncState((prev) => ({ ...prev, status: 'offline' }));
      showToast('You are offline. Changes save locally.', 'warning');
    };
    window.addEventListener('sync-status', handleSyncStatus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubscribe();
      window.removeEventListener('open-profile', handleOpenProfile);
      window.removeEventListener('db-synced', handleDbSynced);
      window.removeEventListener('sync-status', handleSyncStatus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleGoogleLogin = async () => {
    try {
      await signInWithPopup(auth, provider);
      await db.syncUpAndDown();
      const fresh = await db.get('settings', 'main');
      if (fresh) setSettings(fresh);
      showToast('Signed in and synced!', 'success');
      setIsProfileOpen(false);
    } catch (e) {
      showToast('Login failed: ' + e.message, 'error', 4000);
    }
  };

  const handleSignOut = async () => {
    if (window.confirm('Are you sure you want to sign out? Your offline data remains safe.')) {
      try {
        await signOut(auth);
        setUser(null);
        showToast('Signed out. Offline data kept safe.', 'info');
        setIsProfileOpen(false);
      } catch (e) {
        showToast('Sign out failed.', 'error');
      }
    }
  };

  const handleSync = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('No internet connection. Changes stay saved locally.', 'warning');
      return;
    }
    setSyncing(true);
    try {
      const result = await db.syncUpAndDown();
      const fresh = await db.get('settings', 'main');
      if (fresh) setSettings(fresh);
      if (result && result.ok === false) {
        if (result.offline) {
          showToast('No internet connection. Changes stay saved locally.', 'warning');
        } else {
          showToast('Sync completed with errors.', 'error', 4000);
        }
      } else {
        showToast('Data synced!', 'success');
      }
    } catch (e) {
      showToast('Sync failed: ' + e.message, 'error', 4000);
    } finally {
      setSyncing(false);
    }
  };

  // Load Initial Data
  useEffect(() => {
    const loadData = async () => {
      try {
        const stored = await db.get('settings', 'main');
        if (stored) setSettings(stored);
        else await db.put('settings', DEFAULT_SETTINGS);
        // Create rolling monthly local snapshot silently (IndexedDB only)
        db.maybeCreateMonthlySnapshot();
      } catch (err) {
        console.error('Failed to load DB', err);
      } finally {
        setIsReady(true);
      }
    };
    loadData();
  }, []);

  const updateSettings = async (newSettings) => {
    const current = (await db.get('settings', 'main')) || DEFAULT_SETTINGS;
    const updated = { ...current, ...newSettings, updatedAt: Date.now() };
    setSettings(updated);
    await db.put('settings', updated);
    return updated;
  };

  useEffect(() => {
    document.body.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const handleTouchStart = (e) => {
    if (activeTab !== 'home' && activeTab !== 'settings') return;
    if (!scrollRef.current || scrollRef.current.scrollTop > 0) return;
    if (e.touches && e.touches.length === 1) {
      pullStartYRef.current = e.touches[0].clientY;
    }
  };

  const handleTouchMove = (e) => {
    if (pullStartYRef.current == null || isPullRefreshing) return;
    if (!scrollRef.current || scrollRef.current.scrollTop > 0) {
      pullStartYRef.current = null;
      setPullDistance(0);
      return;
    }
    const delta = e.touches[0].clientY - pullStartYRef.current;
    if (delta > 0) {
      setPullDistance(Math.min(84, delta * 0.5));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = async () => {
    if (pullStartYRef.current == null) return;
    pullStartYRef.current = null;
    if (pullDistance >= 52 && !isPullRefreshing) {
      triggerHaptic(10);
      setIsPullRefreshing(true);
      setPullDistance(48);
      try {
        if (!auth.currentUser) {
          showToast('Sign in to sync with cloud.', 'info');
        } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
          showToast('Offline — changes stay saved locally.', 'warning');
        } else {
          const result = await db.syncUpAndDown();
          const fresh = await db.get('settings', 'main');
          if (fresh) setSettings(fresh);
          if (result && result.ok === false) {
            showToast('Sync completed with errors.', 'error');
          } else {
            showToast('Synced with cloud!', 'success');
          }
        }
      } catch {
        showToast('Sync failed.', 'error');
      } finally {
        setIsPullRefreshing(false);
        setPullDistance(0);
      }
    } else {
      setPullDistance(0);
    }
  };

  /* ── Loading ─────────────────────────── */
  if (!isReady)
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <div className="ios-spinner" />
          <p style={{ color: 'var(--label-secondary)', fontWeight: 500, fontSize: 13 }}>
            Loading…
          </p>
        </div>
      </div>
    );

  /* ── Render ──────────────────────────── */
  return (
    <div
      className="min-h-screen w-full"
      data-theme={settings.theme}
      style={{ background: 'var(--bg)', color: 'var(--label-primary)' }}
    >
      <div
        className="max-w-md mx-auto h-screen flex flex-col relative overflow-hidden"
        style={{ background: 'var(--bg)' }}
      >
        {/* Scrollable Content */}
        <div
          ref={scrollRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="flex-1 overflow-y-auto pb-20 scroll-smooth relative"
        >
          {(pullDistance > 6 || isPullRefreshing) && (
            <div
              className="pointer-events-none flex items-center justify-center overflow-hidden transition-all"
              style={{
                height: isPullRefreshing ? 44 : Math.max(0, pullDistance * 0.7),
                opacity: isPullRefreshing ? 1 : Math.min(1, pullDistance / 48),
              }}
            >
              <div
                className="flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-medium"
                style={{ background: 'var(--fill-tertiary)', color: 'var(--label-secondary)' }}
              >
                <RefreshCw
                  size={12}
                  className={isPullRefreshing ? 'animate-spin' : ''}
                  style={{ color: 'var(--accent)' }}
                />
                {isPullRefreshing ? 'Syncing…' : pullDistance >= 52 ? 'Release to sync' : 'Pull to sync'}
              </div>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="px-4 pb-4"
            >
              {activeTab === 'home' && (
                <HomeView
                  filterDate={filterDate}
                  setFilterDate={setFilterDate}
                  settings={settings}
                  onNavigateTab={setActiveTab}
                />
              )}
              {activeTab === 'milk' && (
                <MilkView
                  filterDate={filterDate}
                  setFilterDate={setFilterDate}
                  settings={settings}
                  updateSettings={updateSettings}
                />
              )}
              {activeTab === 'gas' && (
                <GasView filterDate={filterDate} setFilterDate={setFilterDate} settings={settings} />
              )}
              {activeTab === 'settings' && (
                <SettingsView settings={settings} updateSettings={updateSettings} db={db} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ── iOS Tab Bar ──────────────────── */}
        <div
          className="absolute bottom-0 w-full z-40"
          style={{
            background: 'var(--nav-bg)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            borderTop: '0.5px solid var(--nav-border)',
          }}
        >
          <div
            className="flex items-stretch justify-around"
            style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
          >
            <TabItem icon={Home} label="Home" active={activeTab === 'home'} onClick={() => setActiveTab('home')} />
            <TabItem icon={Milk} label="Milk" active={activeTab === 'milk'} onClick={() => setActiveTab('milk')} />
            <TabItem icon={Flame} label="Gas" active={activeTab === 'gas'} onClick={() => setActiveTab('gas')} />
            <TabItem icon={Settings} label="Settings" active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} />
          </div>
        </div>

        {/* ── Profile / Sync Sheet ─────────── */}
        <BottomSheet
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          title="Account & Sync"
          isCentered={true}
        >
          {user ? (
            <div className="space-y-5 text-center py-1">
              <div className="flex flex-col items-center gap-2">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt="Avatar"
                    className="w-16 h-16 rounded-full shadow-sm"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className="w-16 h-16 rounded-full flex items-center justify-center font-bold text-2xl"
                    style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}
                  >
                    {user.displayName ? user.displayName[0] : 'U'}
                  </div>
                )}
                <div>
                  <h3 className="font-semibold text-[17px]" style={{ color: 'var(--label-primary)' }}>
                    {user.displayName || 'Google User'}
                  </h3>
                  <p className="text-[13px]" style={{ color: 'var(--label-secondary)' }}>
                    {user.email}
                  </p>
                </div>
              </div>

              <div
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[12px]"
                style={{ background: 'var(--fill-quaternary)' }}
              >
                <span className="flex items-center gap-1.5 font-medium" style={{
                  color: syncState.status === 'offline'
                    ? 'var(--orange)'
                    : syncState.status === 'error'
                      ? 'var(--red)'
                      : syncState.status === 'syncing'
                        ? 'var(--accent)'
                        : 'var(--green)',
                }}>
                  {syncState.status === 'offline' ? (
                    <><WifiOff size={13} /> Offline</>
                  ) : syncState.status === 'error' ? (
                    <><AlertCircle size={13} /> Sync issue</>
                  ) : syncState.status === 'syncing' ? (
                    <><RefreshCw size={13} className="animate-spin" /> Syncing…</>
                  ) : (
                    <><CheckCircle2 size={13} /> Connected</>
                  )}
                </span>
                <span style={{ color: 'var(--label-secondary)' }}>
                  Last synced: {formatRelativeTime(syncState.lastSyncedAt)}
                </span>
              </div>

              <div className="space-y-2.5">
                <button
                  onClick={handleSync}
                  disabled={syncing}
                  className="w-full flex items-center justify-center gap-2 font-semibold py-3 rounded-xl text-[15px] text-white"
                  style={{ background: 'var(--accent)', opacity: syncing ? 0.6 : 1 }}
                >
                  <RefreshCw size={17} className={syncing ? 'animate-spin' : ''} />
                  {syncing ? 'Syncing…' : 'Sync Data Now'}
                </button>

                <button
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 font-semibold py-3 rounded-xl text-[15px]"
                  style={{ color: 'var(--red)' }}
                >
                  <LogOut size={17} />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <div className="text-center py-3">
              <div
                className="w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4"
                style={{ background: 'var(--accent-light)' }}
              >
                <User size={28} style={{ color: 'var(--accent)' }} />
              </div>
              <h3 className="font-semibold text-[17px] mb-1" style={{ color: 'var(--label-primary)' }}>
                Cloud Backup & Sync
              </h3>
              <p className="text-[13px] mb-5 px-2" style={{ color: 'var(--label-secondary)' }}>
                Sync your data securely with your Google account and access it across all your devices.
              </p>

              <button
                onClick={handleGoogleLogin}
                className="w-full flex items-center justify-center gap-2.5 font-semibold py-3.5 rounded-xl text-[15px] text-white"
                style={{ background: 'var(--accent)' }}
              >
                <LogIn size={18} />
                Sign in with Google
              </button>
            </div>
          )}
        </BottomSheet>

        <ToastContainer />
      </div>
    </div>
  );
}

/* ── Tab Bar Item ──────────────────────── */
function TabItem({ icon: Icon, label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-[44px] pt-1.5 pb-1 flex-1"
    >
      <Icon
        size={22}
        strokeWidth={active ? 2.2 : 1.5}
        style={{ color: active ? 'var(--nav-active)' : 'var(--nav-inactive)' }}
      />
      <span
        className="text-[10px] leading-tight"
        style={{
          color: active ? 'var(--nav-active)' : 'var(--nav-inactive)',
          fontWeight: active ? 500 : 400,
        }}
      >
        {label}
      </span>
    </button>
  );
}
