// Career profile.
//
// The run economy stays exactly as it was: credits and upgrades die with the
// operator. This is the layer that survives a run — totals, the best wave in
// each mode, the last ten runs, the daily contract streak, and (Day 22) the
// Relay Signal Cores and tech levels bought with them — kept in localStorage
// beside the best-run record, so it needs no backend.
import { dayKey } from './challenges.js';
import { TECH_TREE, techById, techCost, techLevel } from './shop.js';

import { readPersistent, writePersistent } from './storage.js';

const KEY = 'deadSignalCareer';
const HISTORY_MAX = 10;
export const CAREER_MODES = ['survival', 'daily', 'weekly'];

function blankCareer() {
  return {
    version: 2,
    runs: 0,
    kills: 0,
    headshots: 0,
    bosses: 0,
    bestWave: { survival: 0, daily: 0, weekly: 0 },
    history: [],
    streak: { count: 0, best: 0, lastDay: '' },
    cores: 0,
    tech: {},
    weaponKills: {},
  };
}

function wholeNumber(value, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.round(n));
}

/**
 * Bug fix (Day 22): a stored best wave could come back negative — an older
 * build wrote `-1` as "no run yet" — and the game-over line printed "-1".
 * Every counter is clamped on the way in, so a corrupt or legacy save can only
 * ever read as zero.
 */
function normaliseBestWave(source) {
  const out = { survival: 0, daily: 0, weekly: 0 };
  if (!source || typeof source !== 'object') return out;
  for (const mode of CAREER_MODES) out[mode] = wholeNumber(source[mode], 0);
  return out;
}

function normaliseTech(source) {
  const out = {};
  if (!source || typeof source !== 'object') return out;
  for (const tech of TECH_TREE) {
    const level = techLevel(source, tech.id);
    if (level > 0) out[tech.id] = level;
  }
  return out;
}

function normalise(parsed) {
  const base = blankCareer();
  if (!parsed || typeof parsed !== 'object') return base;
  return {
    ...base,
    version: 2,
    runs: wholeNumber(parsed.runs, 0),
    kills: wholeNumber(parsed.kills, 0),
    headshots: wholeNumber(parsed.headshots, 0),
    bosses: wholeNumber(parsed.bosses, 0),
    bestWave: normaliseBestWave(parsed.bestWave),
    history: Array.isArray(parsed.history) ? parsed.history.slice(0, HISTORY_MAX) : [],
    streak: { ...base.streak, ...(parsed.streak || {}) },
    cores: wholeNumber(parsed.cores, 0),
    tech: normaliseTech(parsed.tech),
    weaponKills: (parsed.weaponKills && typeof parsed.weaponKills === 'object') ? { ...parsed.weaponKills } : {},
  };
}

/** Day 28: Explicit v1 -> v2 schema migration preserving all legacy stats. */
export function migrateCareer(parsed) {
  return normalise(parsed);
}

// Private browsing, a blocked third-party context, a full quota or a file://
// origin all make localStorage throw. The profile used to vanish on every read
// in that case, so the career panel sat at zero all session and cores could
// never be banked. `memory` keeps the profile alive for the session instead,
// and `storageBlocked` lets the UI say so rather than silently lying.
let memory = null;
let storageBlocked = false;

export function careerStorageBlocked() {
  return storageBlocked;
}

function readCareer() {
  if (storageBlocked && memory) return normalise(memory);
  try {
    const raw = readPersistent(KEY);
    storageBlocked = typeof localStorage === 'undefined';
    return normalise(raw ? JSON.parse(raw) : null);
  } catch (err) {
    storageBlocked = true;
    return normalise(memory);
  }
}

function saveCareer(career) {
  memory = career;
  try {
    const ok = writePersistent(KEY, JSON.stringify(career));
    storageBlocked = !ok;
  } catch (err) {
    storageBlocked = true;
  }
}

export function loadCareer() {
  return readCareer();
}

function yesterdayKey(date) {
  return dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1));
}

/**
 * Logs a finished run and returns whether it set a new best wave for its mode.
 * @param {{mode?:string,wave:number,kills:number,headshots:number,accuracy:number,credits:number,cleared:boolean,bosses:number,cores?:number}} run
 */
export function recordRun(run) {
  const career = readCareer();
  const mode = CAREER_MODES.includes(run.mode) ? run.mode : 'survival';
  const wave = wholeNumber(run.wave, 0);
  const previousBest = career.bestWave[mode] || 0;

  career.runs += 1;
  career.kills += wholeNumber(run.kills, 0);
  career.headshots += wholeNumber(run.headshots, 0);
  career.bosses += wholeNumber(run.bosses, 0);
  // Cores banked mid-run are already stored; a run never pays twice for the
  // same wave, so anything passed here is a deliberate bonus only.
  if (run.cores) career.cores += wholeNumber(run.cores, 0);
  if (wave > previousBest) career.bestWave[mode] = wave;

  career.history.unshift({
    date: dayKey(),
    mode,
    wave,
    kills: wholeNumber(run.kills, 0),
    accuracy: Math.max(0, Math.min(100, wholeNumber(run.accuracy, 0))),
    credits: wholeNumber(run.credits, 0),
    cleared: !!run.cleared,
  });
  career.history.length = Math.min(career.history.length, HISTORY_MAX);
  saveCareer(career);
  return { isBestWave: wave > previousBest, career };
}

/**
 * Daily contracts build the streak: clearing one on consecutive days extends
 * it, a missed day starts it over. Weekly clears deliberately do not count, so
 * the badge means "showed up today".
 */
export function noteContractClear(kind, date = new Date()) {
  const career = readCareer();
  if (kind !== 'daily') return career.streak;
  const today = dayKey(date);
  if (career.streak.lastDay === today) return career.streak;
  career.streak.count = career.streak.lastDay === yesterdayKey(date) ? career.streak.count + 1 : 1;
  career.streak.lastDay = today;
  career.streak.best = Math.max(career.streak.best, career.streak.count);
  saveCareer(career);
  return career.streak;
}

/**
 * The streak as it should read today: a streak that was not extended today or
 * yesterday is already broken, even though the stored count is stale.
 */
export function activeStreak(date = new Date()) {
  const { streak } = readCareer();
  if (!streak.lastDay) return 0;
  const today = dayKey(date);
  return streak.lastDay === today || streak.lastDay === yesterdayKey(date) ? streak.count : 0;
}

// ------------------------------------------------------------------ cores

/** Banks Relay Signal Cores and returns the new balance. */
export function awardCores(amount) {
  const gained = wholeNumber(amount, 0);
  const career = readCareer();
  if (gained <= 0) return career.cores;
  career.cores += gained;
  saveCareer(career);
  return career.cores;
}

export function coreBalance() {
  return readCareer().cores;
}

export function techLevels() {
  return { ...readCareer().tech };
}

/**
 * Spends cores on the next level of a tech. Returns the fresh balance and the
 * new level, plus a reason when the purchase was refused, so the UI can say
 * why instead of just doing nothing.
 */
export function buyTech(id) {
  const tech = techById(id);
  const career = readCareer();
  if (!tech) return { ok: false, reason: 'unknown', cores: career.cores, level: 0 };

  const level = techLevel(career.tech, id);
  if (level >= tech.max) return { ok: false, reason: 'maxed', cores: career.cores, level };

  const cost = techCost(tech, level);
  if (career.cores < cost) {
    return { ok: false, reason: 'cores', cores: career.cores, level, cost };
  }

  career.cores -= cost;
  career.tech[id] = level + 1;
  saveCareer(career);
  return { ok: true, reason: 'bought', cores: career.cores, level: level + 1, cost };
}

/**
 * The best-run record (`deadSignalBest`) is a separate key, but it draws the
 * same numbers on screen, so it is clamped the same way.
 */
export function normaliseBest(parsed) {
  if (!parsed || typeof parsed !== 'object') return { wave: 0, kills: 0, score: 0 };
  return {
    wave: wholeNumber(parsed.wave, 0),
    kills: wholeNumber(parsed.kills, 0),
    score: wholeNumber(parsed.score, 0),
  };
}

// ------------------------------------------------------------------ Day 23: Weapon Mastery Kills
export function recordWeaponKill(weaponId, count = 1) {
  if (!weaponId) return 0;
  const gained = wholeNumber(count, 0);
  if (gained <= 0) return weaponKillsFor(weaponId);
  const career = readCareer();
  if (!career.weaponKills || typeof career.weaponKills !== 'object') career.weaponKills = {};
  career.weaponKills[weaponId] = wholeNumber(career.weaponKills[weaponId], 0) + gained;
  saveCareer(career);
  return career.weaponKills[weaponId];
}

export function weaponKillsFor(weaponId) {
  if (!weaponId) return 0;
  const career = readCareer();
  if (!career.weaponKills || typeof career.weaponKills !== 'object') return 0;
  return wholeNumber(career.weaponKills[weaponId], 0);
}
