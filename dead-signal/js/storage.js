// Resilient browser persistence for Dead Signal:
// 1. Primary: localStorage
// 2. Fallback / Mirror: document.cookie (SameSite=Lax, 1-year expiry, <= 3600B safe cap)
// 3. Async durable backup: IndexedDB (survives partial cookie/localStorage clears)
// Also provides pure checkpoint serialization for mid-run Continue Run support.

const COOKIE_PREFIX = 'ds_';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year
const COOKIE_SAFE_BYTES = 3600;
const IDB_NAME = 'deadSignalStore';
const IDB_STORE = 'kv';

function readCookieValue(name) {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const target = `${COOKIE_PREFIX}${name}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      try {
        return decodeURIComponent(trimmed.slice(target.length));
      } catch (err) {
        return null;
      }
    }
  }
  return null;
}

function writeCookieValue(name, value) {
  if (typeof document === 'undefined') return;
  try {
    const encoded = encodeURIComponent(value);
    if (encoded.length > COOKIE_SAFE_BYTES) return;
    const sec = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${COOKIE_PREFIX}${name}=${encoded}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax${sec}`;
  } catch (err) { /* ignore cookie restrictions */ }
}

function deleteCookieValue(name) {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${COOKIE_PREFIX}${name}=; path=/; max-age=0; SameSite=Lax`;
  } catch (err) { /* ignore */ }
}

let idbPromise = null;
function openIdb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (err) {
      resolve(null);
    }
  });
  return idbPromise;
}

function idbPut(key, value) {
  openIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
    } catch (err) { /* ignore */ }
  });
}

function idbDelete(key) {
  openIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
    } catch (err) { /* ignore */ }
  });
}

export function readPersistent(key, { cookieMirror = true } = {}) {
  try {
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(key);
      if (v !== null && v !== undefined) return v;
    }
  } catch (err) { /* localStorage blocked */ }

  if (cookieMirror) {
    const cv = readCookieValue(key);
    if (cv !== null) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(key, cv);
      } catch (err) { /* ignore */ }
      return cv;
    }
  }
  return null;
}

export function writePersistent(key, value, { cookieMirror = true } = {}) {
  const str = String(value);
  let wroteLocal = false;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, str);
      wroteLocal = true;
    }
  } catch (err) { /* storage quota or blocked */ }

  if (cookieMirror) writeCookieValue(key, str);
  idbPut(key, str);
  return wroteLocal;
}

export const STORY_STORAGE_KEY = 'deadSignalStory';

export function loadStoryProgress() {
  const fallback = { unlockedChapter: 1, clearedChapters: [] };
  try {
    const raw = readPersistent(STORY_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const unlocked = Math.max(1, Math.min(4, Number(parsed?.unlockedChapter) || 1));
    const cleared = Array.isArray(parsed?.clearedChapters)
      ? Array.from(new Set(parsed.clearedChapters.map(Number).filter((n) => n >= 1 && n <= 4)))
      : [];
    return { unlockedChapter: unlocked, clearedChapters: cleared };
  } catch (err) {
    return fallback;
  }
}

export function saveStoryProgress(progress) {
  const clean = {
    unlockedChapter: Math.max(1, Math.min(4, Number(progress?.unlockedChapter) || 1)),
    clearedChapters: Array.isArray(progress?.clearedChapters)
      ? Array.from(new Set(progress.clearedChapters.map(Number).filter((n) => n >= 1 && n <= 4)))
      : [],
  };
  writePersistent(STORY_STORAGE_KEY, JSON.stringify(clean));
  return clean;
}

export function unlockStoryChapter(clearedChapter) {
  const cur = loadStoryProgress();
  const ch = Math.max(1, Math.min(4, Number(clearedChapter) || 1));
  if (!cur.clearedChapters.includes(ch)) cur.clearedChapters.push(ch);
  cur.unlockedChapter = Math.max(cur.unlockedChapter, Math.min(4, ch + 1));
  return saveStoryProgress(cur);
}

export function removePersistent(key) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch (err) { /* ignore */ }
  deleteCookieValue(key);
  idbDelete(key);
}

export async function hydrateFromIndexedDB(keys = []) {
  const db = await openIdb();
  if (!db || !Array.isArray(keys) || keys.length === 0) return [];
  const restored = [];
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      let pending = keys.length;
      for (const key of keys) {
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result;
          if (typeof val === 'string') {
            let hasLocal = false;
            try {
              hasLocal = typeof localStorage !== 'undefined' && localStorage.getItem(key) !== null;
            } catch (err) { hasLocal = false; }
            if (!hasLocal) {
              try {
                if (typeof localStorage !== 'undefined') localStorage.setItem(key, val);
              } catch (err) { /* ignore */ }
              writeCookieValue(key, val);
              restored.push(key);
            }
          }
          if (--pending === 0) resolve();
        };
        req.onerror = () => { if (--pending === 0) resolve(); };
      }
    } catch (err) {
      resolve();
    }
  });
  return restored;
}

export const RUN_CHECKPOINT_KEY = 'deadSignalRunSave';

export function serializeRunCheckpoint(state) {
  if (!state || !Number.isFinite(state.wave) || state.wave < 1) return null;
  const payload = {
    v: 1,
    savedAt: Date.now(),
    wave: Math.max(1, Math.min(999, Math.round(state.wave))),
    endlessMode: !!state.endlessMode,
    selectedClass: String(state.selectedClass || 'enforcer'),
    health: Math.max(1, Math.round(state.health || 100)),
    maxHealth: Math.max(1, Math.round(state.maxHealth || 100)),
    armor: Math.max(0, Math.round(state.armor || 0)),
    score: Math.max(0, Math.round(state.score || 0)),
    credits: Math.max(0, Math.round(state.credits || 0)),
    creditsEarned: Math.max(0, Math.round(state.creditsEarned || 0)),
    salvage: Math.max(0, Math.round(state.salvage || 0)),
    kills: Math.max(0, Math.round(state.kills || 0)),
    headshots: Math.max(0, Math.round(state.headshots || 0)),
    bossesKilled: Math.max(0, Math.round(state.bossesKilled || 0)),
    opLevel: Math.max(1, Math.round(state.opLevel || 1)),
    opXp: Math.max(0, Math.round(state.opXp || 0)),
    opDamageMul: Number.isFinite(state.opDamageMul) ? state.opDamageMul : 1,
    meleeOnly: !!state.meleeOnly,
    meleeTier: Math.max(0, Math.round(state.meleeTier || 0)),
    weapon: Math.max(0, Math.round(state.weapon || 0)),
    unlocked: Array.isArray(state.unlocked) ? state.unlocked.map(Boolean) : [true],
    mag: Array.isArray(state.mag) ? state.mag.map((n) => Math.max(0, Math.round(n || 0))) : [],
    reserve: Array.isArray(state.reserve) ? state.reserve.map((n) => (n === Infinity || n === null ? -1 : Math.max(0, Math.round(n || 0)))) : [],
    attachment: Array.isArray(state.attachment) ? state.attachment.slice() : [],
    upgrades: state.upgrades && typeof state.upgrades === 'object' ? Object.assign({}, state.upgrades) : {},
    perks: Array.isArray(state.perks) ? state.perks.slice() : [],
    throwables: state.throwables && typeof state.throwables === 'object' ? Object.assign({}, state.throwables) : null,
    traps: state.traps && typeof state.traps === 'object' ? Object.assign({}, state.traps) : null,
  };
  return JSON.stringify(payload);
}

export function parseRunCheckpoint(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object' || p.v !== 1) return null;
    if (!Number.isFinite(p.wave) || p.wave < 1) return null;
    const maxHealth = Math.max(1, Math.min(500, Math.round(Number(p.maxHealth) || 100)));
    return {
      ...p,
      wave: Math.max(1, Math.min(999, Math.round(p.wave))),
      maxHealth,
      health: Math.max(1, Math.min(maxHealth, Math.round(Number(p.health) || maxHealth))),
      armor: Math.max(0, Math.min(500, Math.round(Number(p.armor) || 0))),
      credits: Math.max(0, Math.min(999999, Math.round(Number(p.credits) || 0))),
      salvage: Math.max(0, Math.min(99999, Math.round(Number(p.salvage) || 0))),
      opLevel: Math.max(1, Math.min(99, Math.round(Number(p.opLevel) || 1))),
      meleeTier: Math.max(0, Math.min(2, Math.round(Number(p.meleeTier) || 0))),
      reserve: Array.isArray(p.reserve) ? p.reserve.map((n) => (n === -1 || n === null ? Infinity : Math.max(0, Math.min(9999, Number(n) || 0)))) : [],
    };
  } catch (err) {
    return null;
  }
}
