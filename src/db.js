import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useAnimation } from 'framer-motion';
import { 
  Milk, Flame, Plus, Settings, Calendar, ChevronLeft, ChevronRight, 
  Trash2, Edit3, X, Check, Droplet, Zap, Wifi, ShoppingCart, 
  Wrench, Package, PauseCircle, PlayCircle, Download, Upload, Info, Share2, LayoutGrid, Train
} from 'lucide-react';
import { firestore, auth } from './firebase';
import { collection, doc, setDoc, getDocs, deleteDoc, writeBatch } from 'firebase/firestore';

const DB_NAME = 'TrackitProDB';
const DB_VERSION = 4;
const MAX_SNAPSHOTS = 3;
const LAST_SYNC_KEY = 'trackit_last_synced_at';

export function getLastSyncedAt() {
  try {
    const val = localStorage.getItem(LAST_SYNC_KEY);
    return val ? Number(val) : null;
  } catch {
    return null;
  }
}

function setLastSyncedAt(ts) {
  try {
    localStorage.setItem(LAST_SYNC_KEY, String(ts));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function emitSyncStatus(status, extra = {}) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('sync-status', {
      detail: {
        status,
        lastSyncedAt: getLastSyncedAt(),
        ...extra,
      },
    })
  );
}

function mergePaidMonths(localPaid = {}, cloudPaid = {}) {
  const merged = {};
  const keys = new Set([
    ...(cloudPaid && typeof cloudPaid === 'object' ? Object.keys(cloudPaid) : []),
    ...(localPaid && typeof localPaid === 'object' ? Object.keys(localPaid) : []),
  ]);

  keys.forEach((key) => {
    const c = cloudPaid?.[key];
    const l = localPaid?.[key];
    if (c && !l) merged[key] = c;
    else if (l && !c) merged[key] = l;
    else if (c && l) {
      const cTime = Number(c.updatedAt) || 0;
      const lTime = Number(l.updatedAt) || 0;
      merged[key] = lTime >= cTime ? l : c;
    }
  });

  return merged;
}

function mergeRuleHistories(localRules = [], cloudRules = []) {
  const map = new Map();
  
  if (Array.isArray(cloudRules)) {
    cloudRules.forEach(r => {
      if (r && r.fromDate) {
        const key = r.id || `${r.fromDate}-${r.price ?? r.qty}`;
        map.set(key, r);
      }
    });
  }
  
  if (Array.isArray(localRules)) {
    localRules.forEach(r => {
      if (r && r.fromDate) {
        const key = r.id || `${r.fromDate}-${r.price ?? r.qty}`;
        map.set(key, r);
      }
    });
  }
  
  return Array.from(map.values()).sort((a, b) => String(b.fromDate).localeCompare(String(a.fromDate)));
}

class LocalDB {
  constructor() {
    this.db = null;
    this.isFallback = false;
    this.memoryStore = { 
      settings: [], milk: [], gas: [], snapshots: []
    };
  }

  async init() {
    if (this.db || this.isFallback) return;
    return new Promise((resolve) => {
      let idb;
      try {
        idb = window.indexedDB;
      } catch (err) {
        console.warn('IndexedDB access blocked. Using memory fallback.');
        this.isFallback = true;
        return resolve();
      }

      if (!idb) {
        this.isFallback = true;
        return resolve();
      }

      try {
        const request = idb.open(DB_NAME, DB_VERSION);
        request.onerror = (e) => {
          this.isFallback = true;
          resolve();
        };
        request.onsuccess = (e) => { this.db = e.target.result; resolve(); };
        request.onupgradeneeded = (e) => {
          const db = e.target.result;
          const stores = [
            'settings', 'milk', 'gas', 'water', 
            'grocery', 'electricity_lotus', 'electricity_sadri', 
            'water_bill', 'other_expenses', 'categories', 'custom',
            'maintenance', 'snapshots'
          ];
          stores.forEach(store => {
            if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
          });
        };
      } catch (e) {
         this.isFallback = true;
         resolve();
      }
    });
  }

  async _localGet(storeName, key) {
    await this.init();
    if (this.isFallback) {
      if (!this.memoryStore[storeName]) this.memoryStore[storeName] = [];
      return this.memoryStore[storeName].find(item => item.id === key);
    }
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const request = tx.objectStore(storeName).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async _localGetAll(storeName) {
    await this.init();
    if (this.isFallback) {
      if (!this.memoryStore[storeName]) this.memoryStore[storeName] = [];
      return [...this.memoryStore[storeName]];
    }
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const request = tx.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async _localPut(storeName, item) {
    await this.init();
    if (this.isFallback) {
      if (!this.memoryStore[storeName]) this.memoryStore[storeName] = [];
      const index = this.memoryStore[storeName].findIndex(i => i.id === item.id);
      if (index > -1) this.memoryStore[storeName][index] = item;
      else this.memoryStore[storeName].push(item);
      return item;
    }
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const request = tx.objectStore(storeName).put(item);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async _localPutMany(storeName, items) {
    if (!items || items.length === 0) return;
    await this.init();
    if (this.isFallback) {
      items.forEach(item => {
        const index = this.memoryStore[storeName].findIndex(i => i.id === item.id);
        if (index > -1) this.memoryStore[storeName][index] = item;
        else this.memoryStore[storeName].push(item);
      });
      return;
    }
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      items.forEach(item => store.put(item));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async _localDelete(storeName, key) {
    await this.init();
    if (this.isFallback) {
      if (!this.memoryStore[storeName]) this.memoryStore[storeName] = [];
      this.memoryStore[storeName] = this.memoryStore[storeName].filter(item => item.id !== key);
      return;
    }
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const request = tx.objectStore(storeName).delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  // ==== SYNC WRAPPERS ====
  async get(storeName, key) {
    return this._localGet(storeName, key);
  }

  async getAll(storeName) {
    return this._localGetAll(storeName);
  }

  async put(storeName, item) {
    const stamped = {
      ...item,
      updatedAt: item.updatedAt || Date.now()
    };
    await this._localPut(storeName, stamped);
    const user = auth.currentUser;
    if (user) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        emitSyncStatus('offline');
      } else {
        try {
          await setDoc(doc(firestore, `users/${user.uid}/${storeName}`, String(stamped.id)), stamped);
          setLastSyncedAt(Date.now());
          emitSyncStatus('synced');
        } catch (e) {
          console.error("Firebase sync error on put", e);
          emitSyncStatus('error', { error: e?.message || 'Sync failed' });
        }
      }
    }
    return stamped;
  }

  async putMany(storeName, items) {
    if (!items || items.length === 0) return [];
    const now = Date.now();
    const stampedItems = items.map((item) => ({
      ...item,
      updatedAt: item.updatedAt || now
    }));
    await this._localPutMany(storeName, stampedItems);
    const user = auth.currentUser;
    if (user) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        emitSyncStatus('offline');
      } else {
        try {
          for (let i = 0; i < stampedItems.length; i += 400) {
            const batch = writeBatch(firestore);
            const chunk = stampedItems.slice(i, i + 400);
            chunk.forEach((item) => {
              const ref = doc(firestore, `users/${user.uid}/${storeName}`, String(item.id));
              batch.set(ref, item);
            });
            await batch.commit();
          }
          setLastSyncedAt(Date.now());
          emitSyncStatus('synced');
        } catch (e) {
          console.error("Firebase sync error on putMany", e);
          emitSyncStatus('error', { error: e?.message || 'Sync failed' });
        }
      }
    }
    return stampedItems;
  }

  async delete(storeName, key) {
    await this._localDelete(storeName, key);
    const user = auth.currentUser;
    if (user) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        emitSyncStatus('offline');
      } else {
        try {
          await deleteDoc(doc(firestore, `users/${user.uid}/${storeName}`, String(key)));
          setLastSyncedAt(Date.now());
          emitSyncStatus('synced');
        } catch (e) {
          console.error("Firebase sync error on delete", e);
          emitSyncStatus('error', { error: e?.message || 'Sync failed' });
        }
      }
    }
  }

  async syncUpAndDown() {
    const user = auth.currentUser;
    if (!user) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      emitSyncStatus('offline');
      return { ok: false, offline: true };
    }
    emitSyncStatus('syncing');
    const stores = ['settings', 'milk', 'gas'];
    let hadError = false;
    let lastError = null;
    
    for (const store of stores) {
      try {
        const snap = await getDocs(collection(firestore, `users/${user.uid}/${store}`));
        const cloudDocs = snap.docs.map(d => d.data());
        const cloudMap = new Map();
        cloudDocs.forEach(item => {
          if (item && item.id != null) cloudMap.set(String(item.id), item);
        });

        const localItems = await this._localGetAll(store);
        const localMap = new Map();
        localItems.forEach(item => {
          if (item && item.id != null) localMap.set(String(item.id), item);
        });

        // Special handling for 'settings': union-merge rule histories to guarantee zero data loss
        if (store === 'settings') {
          const cloudSettings = cloudDocs.find(d => d.id === 'main') || cloudDocs[0];
          const localSettings = localItems.find(d => d.id === 'main') || localItems[0];

          if (cloudSettings && localSettings) {
            const mergedPriceHistory = mergeRuleHistories(localSettings.milkPriceHistory, cloudSettings.milkPriceHistory);
            const mergedQtyHistory = mergeRuleHistories(localSettings.milkQtyHistory, cloudSettings.milkQtyHistory);
            const mergedPaidMonths = mergePaidMonths(localSettings.paidMonths, cloudSettings.paidMonths);

            const cloudTime = Number(cloudSettings.updatedAt) || 0;
            const localTime = Number(localSettings.updatedAt) || 0;
            const base = localTime >= cloudTime ? localSettings : cloudSettings;

            const merged = {
              ...DEFAULT_SETTINGS,
              ...cloudSettings,
              ...localSettings,
              ...base,
              milkPriceHistory: mergedPriceHistory,
              milkQtyHistory: mergedQtyHistory,
              paidMonths: mergedPaidMonths,
              updatedAt: Math.max(localTime, cloudTime, Date.now())
            };

            await this._localPut('settings', merged);
            await setDoc(doc(firestore, `users/${user.uid}/settings`, 'main'), merged);
            continue;
          } else if (localSettings && !cloudSettings) {
            await setDoc(doc(firestore, `users/${user.uid}/settings`, 'main'), localSettings);
            continue;
          } else if (cloudSettings && !localSettings) {
            await this._localPut('settings', cloudSettings);
            continue;
          }
        }

        // 1. Sync Down: update local in one high-speed transaction if cloud item is newer or local missing
        const toPutLocal = [];
        for (const [id, cloudItem] of cloudMap.entries()) {
          const localItem = localMap.get(id);
          if (!localItem) {
            toPutLocal.push(cloudItem);
            localMap.set(id, cloudItem);
          } else {
            const cloudTime = Number(cloudItem.updatedAt) || 0;
            const localTime = Number(localItem.updatedAt) || 0;
            if (cloudTime > localTime) {
              toPutLocal.push(cloudItem);
              localMap.set(id, cloudItem);
            }
          }
        }

        if (toPutLocal.length > 0) {
          await this._localPutMany(store, toPutLocal);
        }

        // 2. Sync Up: upload local items to cloud in batches if local is newer or cloud missing
        const toUpload = [];
        for (const [id, localItem] of localMap.entries()) {
          const cloudItem = cloudMap.get(id);
          if (!cloudItem) {
            toUpload.push(localItem);
          } else {
            const cloudTime = Number(cloudItem.updatedAt) || 0;
            const localTime = Number(localItem.updatedAt) || 0;
            if (localTime >= cloudTime) {
              toUpload.push(localItem);
            }
          }
        }

        if (toUpload.length > 0) {
          for (let i = 0; i < toUpload.length; i += 400) {
            const batch = writeBatch(firestore);
            const chunk = toUpload.slice(i, i + 400);
            chunk.forEach(item => {
              const ref = doc(firestore, `users/${user.uid}/${store}`, String(item.id));
              batch.set(ref, item);
            });
            await batch.commit();
          }
        }
      } catch (e) {
        hadError = true;
        lastError = e;
        console.error("Sync error for store:", store, e);
      }
    }

    if (hadError) {
      emitSyncStatus('error', { error: lastError?.message || 'Sync error' });
    } else {
      setLastSyncedAt(Date.now());
      emitSyncStatus('synced');
    }

    // Notify all active views that data sync completed
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('db-synced'));
    }
    return { ok: !hadError, error: lastError };
  }

  // ==== LOCAL ROLLING AUTO-SNAPSHOTS (IndexedDB only, never synced to Firestore) ====
  async listSnapshots() {
    await this.init();
    try {
      const list = await this._localGetAll('snapshots');
      return (list || []).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    } catch (e) {
      console.error('Failed to list snapshots', e);
      return [];
    }
  }

  async createSnapshot(label = null, monthKey = null) {
    await this.init();
    const [settings, milk, gas] = await Promise.all([
      this._localGetAll('settings'),
      this._localGetAll('milk'),
      this._localGetAll('gas'),
    ]);
    const now = Date.now();
    const d = new Date(now);
    const autoMonthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const snapshot = {
      id: `snap-${now}`,
      createdAt: now,
      monthKey: monthKey || autoMonthKey,
      label: label || `Snapshot (${d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })})`,
      counts: {
        milk: milk.length,
        gas: gas.length,
      },
      data: { settings, milk, gas },
    };

    await this._localPut('snapshots', snapshot);

    // Keep strictly the latest MAX_SNAPSHOTS snapshots
    const all = await this.listSnapshots();
    if (all.length > MAX_SNAPSHOTS) {
      const stale = all.slice(MAX_SNAPSHOTS);
      for (const s of stale) {
        await this._localDelete('snapshots', s.id);
      }
    }
    return snapshot;
  }

  async maybeCreateMonthlySnapshot() {
    await this.init();
    try {
      const [milk, gas, snaps] = await Promise.all([
        this._localGetAll('milk'),
        this._localGetAll('gas'),
        this.listSnapshots(),
      ]);
      if (milk.length === 0 && gas.length === 0) return null;
      const d = new Date();
      const currentMonthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const hasCurrentMonth = snaps.some((s) => s.monthKey === currentMonthKey && s.isAuto);
      if (hasCurrentMonth) return null;

      const label = `Auto • ${d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
      const now = Date.now();
      const settings = await this._localGetAll('settings');
      const snapshot = {
        id: `snap-auto-${currentMonthKey}-${now}`,
        createdAt: now,
        monthKey: currentMonthKey,
        isAuto: true,
        label,
        counts: { milk: milk.length, gas: gas.length },
        data: { settings, milk, gas },
      };
      await this._localPut('snapshots', snapshot);
      const all = await this.listSnapshots();
      if (all.length > MAX_SNAPSHOTS) {
        for (const s of all.slice(MAX_SNAPSHOTS)) {
          await this._localDelete('snapshots', s.id);
        }
      }
      return snapshot;
    } catch (e) {
      console.error('Auto snapshot error', e);
      return null;
    }
  }

  async restoreSnapshot(id) {
    const snap = await this._localGet('snapshots', id);
    if (!snap || !snap.data) throw new Error('Snapshot not found');
    await this.restoreBackup(snap.data);
    return snap;
  }

  async deleteSnapshot(id) {
    await this._localDelete('snapshots', id);
  }

  async clearAll(clearCloud = false) {
    await this.init();
    const stores = ['settings', 'milk', 'gas'];
    if (this.isFallback) {
      this.memoryStore = { 
        ...this.memoryStore,
        settings: [], milk: [], gas: []
      };
    } else {
      for (let store of stores) {
        await new Promise((resolve) => {
          const tx = this.db.transaction(store, 'readwrite');
          tx.objectStore(store).clear();
          tx.oncomplete = resolve;
        });
      }
    }

    if (clearCloud) {
      const user = auth.currentUser;
      if (user) {
        for (const store of stores) {
          try {
            const snap = await getDocs(collection(firestore, `users/${user.uid}/${store}`));
            const docs = snap.docs;
            for (let i = 0; i < docs.length; i += 400) {
              const batch = writeBatch(firestore);
              const chunk = docs.slice(i, i + 400);
              chunk.forEach(d => batch.delete(d.ref));
              await batch.commit();
            }
          } catch (e) {
            console.error("Error clearing cloud collection:", store, e);
          }
        }
      }
    }
  }

  async restoreBackup(data) {
    await this.init();
    const user = auth.currentUser;
    const stores = ['settings', 'milk', 'gas'];

    // 1. Clear local IndexedDB stores
    await this.clearAll();

    // 2. If logged in, clear cloud Firestore collections using batched deletes
    if (user) {
      for (const store of stores) {
        try {
          const snap = await getDocs(collection(firestore, `users/${user.uid}/${store}`));
          const docs = snap.docs;
          for (let i = 0; i < docs.length; i += 400) {
            const batch = writeBatch(firestore);
            const chunk = docs.slice(i, i + 400);
            chunk.forEach(d => batch.delete(d.ref));
            await batch.commit();
          }
        } catch (e) {
          console.error("Error clearing cloud collection for restore:", store, e);
        }
      }
    }

    // 3. Put all restored items into local IndexedDB and Cloud Firestore in batches
    const now = Date.now();
    for (const store of stores) {
      if (data[store] && Array.isArray(data[store])) {
        const items = data[store].map(item => ({
          ...item,
          updatedAt: item.updatedAt || now
        }));

        await this._localPutMany(store, items);

        if (user) {
          for (let i = 0; i < items.length; i += 400) {
            const batch = writeBatch(firestore);
            const chunk = items.slice(i, i + 400);
            chunk.forEach(item => {
              const ref = doc(firestore, `users/${user.uid}/${store}`, String(item.id));
              batch.set(ref, item);
            });
            await batch.commit();
          }
        }
      }
    }

    // Notify all active views that data restore completed
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('db-synced'));
    }
  }
}

export const db = new LocalDB();

export const DEFAULT_SETTINGS = {
  id: 'main', theme: 'light', currency: '₹', 
  milkPrice: 84, milkQty: 1, gasWeight: 14.2,
  milkPriceHistory: [],
  milkQtyHistory: [],
  reportTitle: 'Lotus Residency CHS Milk Bill Report',
  reportAddress: '1904 / A-WING',
  vendorPhone: '',
  upiId: '',
  paidMonths: {}
};

export function getEffectiveMilkPrice(dateStr, settings) {
  if (!settings) return 84;
  const history = settings.milkPriceHistory || [];
  if (!history.length) return Number(settings.milkPrice) || 84;
  
  const sorted = [...history]
    .filter(r => r && r.fromDate && r.price != null && !isNaN(Number(r.price)))
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate));
    
  if (!sorted.length) return Number(settings.milkPrice) || 84;

  const applicable = sorted.filter(r => r.fromDate <= dateStr);
  if (applicable.length > 0) {
    return Number(applicable[applicable.length - 1].price);
  }
  
  return Number(sorted[0].price) || Number(settings.milkPrice) || 84;
}

export function getEffectiveMilkQty(dateStr, settings) {
  if (!settings) return 1;
  const history = settings.milkQtyHistory || [];
  if (!history.length) return Number(settings.milkQty) || 1;
  
  const sorted = [...history]
    .filter(r => r && r.fromDate && r.qty != null && !isNaN(Number(r.qty)))
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate));
    
  if (!sorted.length) return Number(settings.milkQty) || 1;

  const applicable = sorted.filter(r => r.fromDate <= dateStr);
  if (applicable.length > 0) {
    return Number(applicable[applicable.length - 1].qty);
  }
  
  return Number(sorted[0].qty) || Number(settings.milkQty) || 1;
}

// Safeguarded: ONLY reconcile active entries on or after fromDate.
// Leaves custom quantity intact, only updates price and total for entries >= fromDate.
export async function reconcileMilkPriceFromDate(fromDate, newPrice, currentSettings) {
  if (!fromDate) return 0;
  const settings = currentSettings || (await db.get('settings', 'main')) || DEFAULT_SETTINGS;
  const allMilk = await db.getAll('milk');
  let updatedCount = 0;
  const now = Date.now();
  for (const entry of allMilk) {
    if (entry.isPaused) continue;
    if (entry.date >= fromDate) {
      const effectivePrice = getEffectiveMilkPrice(entry.date, settings);
      const currentQty = (entry.qty != null && !isNaN(Number(entry.qty)) && Number(entry.qty) > 0)
        ? Number(entry.qty)
        : getEffectiveMilkQty(entry.date, settings);
      const newTotal = Number((currentQty * effectivePrice).toFixed(2));
      if (Number(entry.price) !== effectivePrice || Number(entry.total) !== newTotal) {
        const updated = {
          ...entry,
          price: effectivePrice,
          qty: currentQty,
          total: newTotal,
          updatedAt: now
        };
        await db.put('milk', updated);
        updatedCount++;
      }
    }
  }
  return updatedCount;
}

// Safeguarded: ONLY reconcile active entries on or after fromDate.
// Leaves custom price intact, only updates quantity and total for entries >= fromDate.
export async function reconcileMilkQtyFromDate(fromDate, newQty, currentSettings) {
  if (!fromDate) return 0;
  const settings = currentSettings || (await db.get('settings', 'main')) || DEFAULT_SETTINGS;
  const allMilk = await db.getAll('milk');
  let updatedCount = 0;
  const now = Date.now();
  for (const entry of allMilk) {
    if (entry.isPaused) continue;
    if (entry.date >= fromDate) {
      const effectiveQty = getEffectiveMilkQty(entry.date, settings);
      const currentPrice = (entry.price != null && !isNaN(Number(entry.price)) && Number(entry.price) > 0)
        ? Number(entry.price)
        : getEffectiveMilkPrice(entry.date, settings);
      const newTotal = Number((effectiveQty * currentPrice).toFixed(2));
      if (Number(entry.qty) !== effectiveQty || Number(entry.total) !== newTotal) {
        const updated = {
          ...entry,
          qty: effectiveQty,
          price: currentPrice,
          total: newTotal,
          updatedAt: now
        };
        await db.put('milk', updated);
        updatedCount++;
      }
    }
  }
  return updatedCount;
}


