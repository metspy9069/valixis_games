// Pure Story & Tactical Mission system for Dead Signal (no DOM, no Three.js).

export const STORY_ACTS = [
  {
    act: 1,
    waves: [1, 3],
    title: 'ACT I · BLACKOUT AT RELAY 09',
    summary: 'Hold the collapsed intersection with minimal gear and survive the Gatekeeper breach.',
  },
  {
    act: 2,
    waves: [4, 6],
    title: 'ACT II · SIGNAL IN THE STATIC',
    summary: 'Scavenge Bravo Squad caches, survive the Wave 5 surge, and outrun The Howler.',
  },
  {
    act: 3,
    waves: [7, 9],
    title: 'ACT III · AIRDROP & BREACH',
    summary: 'Secure perimeter airdrops against acid Spitters, Bloaters, and The Butcher.',
  },
  {
    act: 4,
    waves: [10, 12],
    title: 'ACT IV · EVAC PROTOCOL',
    summary: 'Power the relay uplink through the final elite surge and reach the extraction chopper.',
  },
];

const WAVE_STORY_BEATS = {
  1: 'RELAY 09: Grid fell 4h ago. Hold the street with your blade until you scavenge firepower.',
  2: 'RECON DRONE: Fast runners spotted on the cross streets. Watch your flanks.',
  3: 'SEISMIC ALERT: The Gatekeeper is breaching the perimeter! Aim for its spine.',
  4: 'STATIC INTERCEPT: Bravo Squad left locked lockers & car trunks along the sidewalk.',
  5: 'SURGE WARNING: Multiple packs converging on Relay 09! Survive for Perk Shrine uplink.',
  6: 'AUDIO SPIKE: The Howler hunts by sound — sidestep its straight-line charge.',
  7: 'DISPATCH: Supply Airdrops inbound at the perimeter. Watch for toxic Bloaters.',
  8: 'SWARM ALERT: Sprinter pack inbound — slow them with barbed wire and traps.',
  9: 'CRITICAL THREAT: The Butcher is closing in to sever the relay. Keep your distance.',
  10: 'UPLINK AT 80%: Elite infected inbound. Survive the surge to power Evac!',
  11: 'EVAC CHARGING: Hold the intersection one more wave while the chopper locks signal.',
  12: 'CHOPPER INBOUND: Clear the final wave to signal Evac and escape Relay 09!',
};

export function storyBeatForWave(wave = 1) {
  const w = Math.max(1, Math.round(Number(wave) || 1));
  const act = STORY_ACTS.find((a) => w >= a.waves[0] && w <= a.waves[1]) || {
    act: 5,
    waves: [13, Infinity],
    title: 'OVERTIME · ENDLESS QUARANTINE',
    summary: 'Relay uplink secured. Hold the quarantine line as long as you can.',
  };
  const radio = WAVE_STORY_BEATS[w] || (
    w % 3 === 0
      ? `OVERTIME WAVE ${w}: Apex infected breach detected. Expect heavy resistance.`
      : `OVERTIME WAVE ${w}: Hold Relay 09. Every wave cleared feeds the bunker tech tree.`
  );
  return { wave: w, act: act.act, actTitle: act.title, summary: act.summary, radio };
}

export function rollWaveMission(wave = 1, { hasGun = false, hasBoss = false } = {}, rng = Math.random) {
  const w = Math.max(1, Math.round(Number(wave) || 1));
  const isBossWave = hasBoss || w % 3 === 0;

  if (isBossWave) {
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
      id: 'untouchable',
      title: 'UNTOUCHABLE',
      desc: 'Clear Wave With Zero HP Lost',
      kind: 'no_damage_clear',
      target: 1,
      reward: { credits: 95, xp: 75, cores: 0, salvage: 0 },
    },
  ];

  if (hasGun) {
    pool.push({
      id: 'sharpshooter',
      title: 'SHARPSHOOTER',
      desc: 'Land 4 Headshot Kills',
      kind: 'headshot_kill',
      target: 4,
      reward: { credits: 75, xp: 60, cores: 0, salvage: 0 },
    });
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
    if (kind === 'boss_kill' && event.boss) nextProgress += 1;
    else if (kind === 'melee_kill' && event.melee) nextProgress += 1;
    else if (kind === 'headshot_kill' && event.head) nextProgress += 1;
    else if (kind === 'explosive_kill' && event.explosive) nextProgress += 1;
  } else if (event.type === 'cache' && kind === 'cache_search') {
    nextProgress += 1;
  } else if (event.type === 'waveClear' && kind === 'no_damage_clear' && !event.tookDamage) {
    nextProgress = mission.target;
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
