// Pure Story & Tactical Mission system for Dead Signal (no DOM, no Three.js).

export const RADIO_CAST = {
  vera:   { id: 'vera',   name: 'DR. VERA KLINE',   role: 'WHISTLEBLOWER', color: '#3dff9a' },
  mercer: { id: 'mercer', name: 'SGT. MERCER',      role: 'BRAVO ROOFTOP', color: '#ffb347' },
  hale:   { id: 'hale',   name: 'DIRECTOR HALE',    role: 'COMMAND LINE',  color: '#ff4d5e' },
};

export const STORY_ACTS = [
  {
    id: 'ch1',
    act: 1,
    waves: [1, 3],
    startWave: 1,
    endWave: 3,
    shortName: 'Blackout at Relay 09',
    bossName: 'Subject Zero (Gatekeeper)',
    accent: '#9dff4d',
    title: 'ACT I · BLACKOUT AT RELAY 09',
    summary: 'You thought you were guarding a rescue beacon. You are the bait.',
    briefing: 'Hold Relay 09, earn your sidearm, and drop Subject Zero at Wave 3.',
    victorySummary: 'Gatekeeper eliminated. Chapter 2 unlocked!',
  },
  {
    id: 'ch2',
    act: 2,
    waves: [4, 6],
    startWave: 4,
    endWave: 6,
    shortName: 'Signal in the Static',
    bossName: 'The Howler',
    accent: '#ffb347',
    title: 'ACT II · SIGNAL IN THE STATIC',
    summary: 'Project Pale Meridian goes live—and Command just noticed you are still breathing.',
    briefing: 'Survive Bravo District blackout, scavenge caches, and silence The Howler.',
    victorySummary: 'The Howler silenced. Chapter 3 unlocked!',
  },
  {
    id: 'ch3',
    act: 3,
    waves: [7, 9],
    startWave: 7,
    endWave: 9,
    shortName: 'Betrayal & Breach',
    bossName: 'The Butcher',
    accent: '#3dff9a',
    title: 'ACT III · BETRAYAL & BREACH',
    summary: 'Mercer blows his last flare for your airdrop as Hale pulls the city kill-switch.',
    briefing: 'Secure Mercer’s airdrop, survive toxic Bloaters, and put down The Butcher.',
    victorySummary: 'The Butcher down! Evac frequency hijacked — Chapter 4 unlocked!',
  },
  {
    id: 'ch4',
    act: 4,
    waves: [10, 12],
    startWave: 10,
    endWave: 12,
    shortName: 'Evac Protocol',
    bossName: 'Hale’s Purge Swarm',
    accent: '#ff4d5e',
    title: 'ACT IV · EVAC PROTOCOL',
    summary: 'Hijack the frequency, burn through Hale’s clean-up wave, and seize the chopper.',
    briefing: 'Defend the relay uplink through Wave 12 and board the extraction bird.',
    victorySummary: 'Relay uplink leaked worldwide! You survived Night Siege.',
  },
];

export function chapterForWave(wave = 1) {
  const w = Math.max(1, Math.round(Number(wave) || 1));
  return STORY_ACTS.find((a) => w >= a.startWave && w <= a.endWave) || STORY_ACTS[STORY_ACTS.length - 1];
}

export function chapterStarterLoadout(chapterNum = 1) {
  const ch = Math.max(1, Math.min(4, Math.round(Number(chapterNum) || 1)));
  if (ch === 1) return { chapter: 1, startWave: 1, unlockedWeapons: [], activeWeapon: 0, bonusCredits: 0, bonusArmor: 0, bonusFrags: 0 };
  if (ch === 2) return { chapter: 2, startWave: 4, unlockedWeapons: [0, 1], activeWeapon: 1, bonusCredits: 180, bonusArmor: 50, bonusFrags: 0 };
  if (ch === 3) return { chapter: 3, startWave: 7, unlockedWeapons: [0, 1, 2], activeWeapon: 2, bonusCredits: 320, bonusArmor: 75, bonusFrags: 1 };
  return { chapter: 4, startWave: 10, unlockedWeapons: [0, 1, 2, 3], activeWeapon: 3, bonusCredits: 480, bonusArmor: 100, bonusFrags: 2 };
}

const WAVE_STORY_BEATS = {
  1:  { speaker: 'vera',   text: 'Don’t trust the siren! Relay 09 isn’t calling rescue—it’s drawing the dead to you. Grab a weapon!' },
  2:  { speaker: 'mercer', text: 'Fresh meat down there? Sweet. Runners just vaulted the east barrier—don’t die before I get my coffee.' },
  3:  { speaker: 'vera',   text: 'Seismic spike! That’s Subject Zero—the Gatekeeper. Aim for the glowing pustule on its spine!' },
  4:  { speaker: 'mercer', text: 'Bravo Squad didn’t make it, so their loot’s yours. Pry open lockers & trunks along the curb.' },
  5:  { speaker: 'hale',   text: 'Operator, you’ve exceeded your survival quota. Enjoy the blackout. Data collection begins now.' },
  6:  { speaker: 'vera',   text: 'The Howler hunts by microphone feedback! When it shrieks, sidestep its straight-line charge or you’re done.' },
  7:  { speaker: 'mercer', text: 'Roof hatch jammed—I’m blowing the bolts myself. Catch that airdrop! Watch the green Bloaters!' },
  8:  { speaker: 'vera',   text: 'Hale lied about the leak! Pale Meridian used this relay tower to test herd aggression on civilians.' },
  9:  { speaker: 'hale',   text: 'Mercer’s signal just flatlined. Deploying The Butcher to scrub Relay 09—and you with it.' },
  10: { speaker: 'vera',   text: 'I hacked Hale’s beacon! 80% upload—keep those monsters off the mast until the world hears this!' },
  11: { speaker: 'mercer', text: '*static* ...told you I’d save one last shell. Evac bird locked onto Vera’s ping—hold the line, kid!' },
  12: { speaker: 'vera',   text: 'CHOPPER INBOUND! Clear the final wave to signal Evac and escape Relay 09 with the truth!' },
};

const BOSS_KILL_LINES = {
  3: { speaker: 'hale',   text: 'Impressive. Subject Zero cost forty million. Your severance package is on the next wave.' },
  6: { speaker: 'vera',   text: 'You dropped The Howler! Grab its cores—I’m rerouting power to Mercer’s airdrop rail.' },
  9: { speaker: 'vera',   text: 'The Butcher is down! Hale’s screaming on the command line—he knows we just leaked the files.' },
};

export function bossKillRadio(wave = 3) {
  const entry = BOSS_KILL_LINES[wave] || {
    speaker: 'mercer',
    text: `Another apex down at Wave ${wave}. Hale’s running out of toys—keep firing!`,
  };
  const cast = RADIO_CAST[entry.speaker] || RADIO_CAST.vera;
  return { ...cast, text: entry.text };
}

export function storyBeatForWave(wave = 1) {
  const w = Math.max(1, Math.round(Number(wave) || 1));
  const act = STORY_ACTS.find((a) => w >= a.waves[0] && w <= a.waves[1]) || {
    act: 5,
    waves: [13, Infinity],
    title: 'OVERTIME · ENDLESS QUARANTINE',
    summary: 'Relay uplink leaked worldwide. Now Hale wants zero witnesses.',
  };
  const entry = WAVE_STORY_BEATS[w] || (
    w % 3 === 0
      ? { speaker: 'hale', text: `OVERTIME WAVE ${w}: Sending apex stock to erase this frequency. Die quietly.` }
      : { speaker: 'vera', text: `OVERTIME WAVE ${w}: Signal’s spreading across the globe—every minute you survive burns Hale!` }
  );
  const cast = RADIO_CAST[entry.speaker] || RADIO_CAST.vera;
  return {
    wave: w,
    act: act.act,
    actTitle: act.title,
    summary: act.summary,
    speaker: cast.id,
    callsign: cast.name,
    role: cast.role,
    accent: cast.color,
    radio: entry.text,
  };
}

export function rollWaveMission(wave = 1, { hasGun = false, hasBoss = false } = {}, rng = Math.random) {
  const w = Math.max(1, Math.round(Number(wave) || 1));
  const isBossWave = hasBoss || w % 3 === 0;

  if (isBossWave) {
    if (w >= 9 && (w % 3 === 0) && rng() < 0.35) {
      return {
        id: 'spine_breaker',
        title: 'SPINE BREAKER',
        desc: 'Rupture Boss Weakpoint or Slay Boss',
        kind: 'weakpoint',
        progress: 0,
        target: 1,
        completed: false,
        reward: { credits: 140, xp: 90, cores: 1, salvage: 1 },
      };
    }
    return {
      id: 'boss_slayer',
      title: 'BOSS SLAYER',
      desc: 'Slay the Wave Boss',
      kind: 'boss_kill',
      progress: 0,
      target: 1,
      completed: false,
      reward: { credits: 120, xp: 80, cores: 1, salvage: 0 },
    };
  }

  if (w === 1) {
    return {
      id: 'blade_initiate',
      title: 'BLADE INITIATE',
      desc: 'Score 4 Melee Kills',
      kind: 'melee_kill',
      progress: 0,
      target: 4,
      completed: false,
      reward: { credits: 60, xp: 50, cores: 0, salvage: 0 },
    };
  }

  if (w >= 10 && w <= 12 && w !== 12 && rng() < 0.45) {
    return {
      id: 'truth_upload',
      title: 'TRUTH UPLOAD',
      desc: 'Hold Relay Uplink Through the Wave',
      kind: 'wave_survive',
      progress: 0,
      target: 1,
      completed: false,
      reward: { credits: 150, xp: 100, cores: 1, salvage: 0 },
    };
  }

  const pool = [
    {
      id: 'close_quarters',
      title: 'CLOSE QUARTERS',
      desc: 'Score 4 Melee Kills',
      kind: 'melee_kill',
      target: 4,
      reward: { credits: 65, xp: 50, cores: 0, salvage: 0 },
    },
    {
      id: 'blade_dancer',
      title: 'BLADE DANCER',
      desc: 'Land 4 Melee Hits or Cleaves',
      kind: 'melee_hit',
      target: 4,
      reward: { credits: 75, xp: 55, cores: 0, salvage: 0 },
    },
    {
      id: 'field_scavenger',
      title: 'FIELD SCAVENGER',
      desc: 'Search 1 Locker, Trunk, or Airdrop',
      kind: 'cache_search',
      target: 1,
      reward: { credits: 70, xp: 45, cores: 0, salvage: 2 },
    },
    {
      id: 'demolitionist_op',
      title: 'BLAST ZONE',
      desc: 'Score 3 Explosive or Trap Kills',
      kind: 'explosive_kill',
      target: 3,
      reward: { credits: 85, xp: 60, cores: 0, salvage: 0 },
    },
    {
      id: 'fortify_line',
      title: 'FORTIFY THE LINE',
      desc: 'Repair or Reinforce 2 Barricades',
      kind: 'barricade',
      target: 2,
      reward: { credits: 80, xp: 55, cores: 0, salvage: 2 },
    },
    {
      id: 'iron_guard',
      title: 'IRON GUARD',
      desc: 'Clear Wave With 50%+ HP',
      kind: 'hp_above_half_clear',
      target: 1,
      reward: { credits: 85, xp: 65, cores: 0, salvage: 0, armor: 15 },
    },
    {
      id: 'depot_prep',
      title: 'ARMED & READY',
      desc: 'Buy an Upgrade or Gear in Depot',
      kind: 'depot',
      target: 1,
      reward: { credits: 60, xp: 40, cores: 0, salvage: 1 },
    },
    {
      id: 'untouchable',
      title: 'UNTOUCHABLE',
      desc: 'Clear Wave With Zero HP Lost',
      kind: 'no_damage_clear',
      target: 1,
      reward: { credits: 95, xp: 75, cores: 0, salvage: 0 },
    },
  ];

  if (w >= 4) {
    pool.push({
      id: 'lights_out',
      title: 'LIGHTS OUT',
      desc: 'Eliminate 2 Lurkers or Blind 1',
      kind: 'lurker',
      target: 2,
      reward: { credits: 95, xp: 65, cores: 0, salvage: 1 },
    });
  }

  if (hasGun) {
    pool.push(
      {
        id: 'sharpshooter',
        title: 'SHARPSHOOTER',
        desc: 'Land 4 Headshot Kills',
        kind: 'headshot_kill',
        target: 4,
        reward: { credits: 75, xp: 60, cores: 0, salvage: 0 },
      },
      {
        id: 'headhunter',
        title: 'HEADHUNTER',
        desc: 'Land 5 Headshot Kills',
        kind: 'headshot_kill',
        target: 5,
        reward: { credits: 90, xp: 70, cores: 0, salvage: 0 },
      }
    );
  }

  const pick = pool[Math.floor(rng() * pool.length) % pool.length];
  return {
    ...pick,
    progress: 0,
    completed: false,
  };
}

export function advanceMission(mission, event = {}) {
  if (!mission || mission.completed) {
    return { mission, justCompleted: false, reward: null };
  }

  let nextProgress = mission.progress;
  const kind = mission.kind;

  if (event.type === 'kill') {
    if ((kind === 'boss_kill' || kind === 'weakpoint') && event.boss) nextProgress += 1;
    else if (kind === 'melee_kill' && event.melee) nextProgress += 1;
    else if (kind === 'headshot_kill' && event.head) nextProgress += 1;
    else if (kind === 'explosive_kill' && event.explosive) nextProgress += 1;
    else if (kind === 'lurker' && event.lurker) nextProgress += 1;
  } else if (event.type === 'meleeHit' && kind === 'melee_hit') {
    nextProgress += Math.max(1, event.count || 1);
  } else if (event.type === 'barricade' && kind === 'barricade') {
    nextProgress += 1;
  } else if (event.type === 'lurkerBlind' && kind === 'lurker') {
    nextProgress += 1;
  } else if (event.type === 'depot' && kind === 'depot') {
    nextProgress += 1;
  } else if (event.type === 'weakpoint' && kind === 'weakpoint') {
    nextProgress += 1;
  } else if (event.type === 'cache' && kind === 'cache_search') {
    nextProgress += 1;
  } else if (event.type === 'waveClear') {
    if (kind === 'no_damage_clear' && !event.tookDamage) nextProgress = mission.target;
    else if (kind === 'hp_above_half_clear' && (event.hpRatio === undefined || event.hpRatio >= 0.5)) nextProgress = mission.target;
    else if (kind === 'wave_survive') nextProgress = mission.target;
  }

  const clamped = Math.min(mission.target, nextProgress);
  const justCompleted = clamped >= mission.target;
  const updated = {
    ...mission,
    progress: clamped,
    completed: justCompleted,
  };

  return {
    mission: updated,
    justCompleted,
    reward: justCompleted ? mission.reward : null,
  };
}
