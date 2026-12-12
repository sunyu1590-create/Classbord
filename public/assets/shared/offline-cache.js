/**
 * ClassNote Offline Cache & Weak-Network Resilience (IndexedDB + Online Recovery)
 * Shared by Display OS and Classic OS.
 */

const DB_NAME = 'classnote_display_offline_v1';
const STORE_NAME = 'snapshots';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { resolve(null); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineSnapshot(key, data) {
  try {
    const db = await openDb();
    if (!db) return false;
    return await new Promise(resolve => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ data, savedAt: Date.now() }, String(key));
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); resolve(false); };
    });
  } catch {
    return false;
  }
}

export async function loadOfflineSnapshot(key) {
  try {
    const db = await openDb();
    if (!db) return null;
    return await new Promise(resolve => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(String(key));
      req.onsuccess = () => { db.close(); resolve(req.result || null); };
      req.onerror = () => { db.close(); resolve(null); };
    });
  } catch {
    return null;
  }
}

export function installOfflineIndicator({ onReconnect } = {}) {
  if (typeof document === 'undefined') return { isOffline: () => false, setOffline() {} };
  let pill = document.getElementById('cn-offline-indicator');
  if (!pill) {
    pill = document.createElement('div');
    pill.id = 'cn-offline-indicator';
    pill.setAttribute('role', 'status');
    pill.setAttribute('aria-live', 'polite');
    pill.hidden = true;
    pill.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483640;display:none;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(28,28,30,0.88);color:#ffd60a;border:1px solid rgba(255,214,10,0.35);font:600 12.5px/1.2 system-ui,sans-serif;backdrop-filter:blur(10px);pointer-events:none;';
    pill.innerHTML = '<span style="width:8px;height:8px;border-radius:50%;background:#ffd60a;display:inline-block"></span><span>离线缓存运行中 · 断网自动保底</span>';
    document.body.appendChild(pill);
  }
  let offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const update = state => {
    offline = Boolean(state);
    pill.hidden = !offline; pill.style.display = offline ? 'inline-flex' : 'none';
    document.documentElement.dataset.cnOffline = offline ? 'true' : 'false';
  };
  update(offline);
  window.addEventListener('offline', () => update(true));
  window.addEventListener('online', () => {
    update(false);
    if (typeof onReconnect === 'function') onReconnect();
  });
  return {
    isOffline: () => offline,
    setOffline: update
  };
}
