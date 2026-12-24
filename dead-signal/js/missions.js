// Pure Story & Tactical Mission system for Dead Signal (no DOM, no Three.js).

export const RADIO_CAST = {
  vera:   { id: 'vera',   name: 'DR. VERA KLINE',   role: 'WHISTLEBLOWER', color: '#3dff9a' },
  mercer: { id: 'mercer', name: 'SGT. MERCER',      role: 'BRAVO ROOFTOP', color: '#ffb347' },
  hale:   { id: 'hale',   name: 'DIRECTOR HALE',    role: 'COMMAND LINE',  color: '#ff4d5e' },
};

export const STORY_ACTS = [
  {
    act: 1,
    waves: [1, 3],
    title: 'ACT I · BLACKOUT AT RELAY 09',
    summary: 'You thought you were guarding a rescue beacon. You are the bait.',
  },
  {
    act: 2,
    waves: [4, 6],
    title: 'ACT II · SIGNAL IN THE STATIC',
    summary: 'Project Pale Meridian goes live—and Command just noticed you are still breathing.',
  },
  {
    act: 3,
    waves: [7, 9],
    title: 'ACT III · BETRAYAL & BREACH',
    summary: 'Mercer blows his last flare for your airdrop as Hale pulls the city kill-switch.',
  },
  {
    act: 4,
    waves: [10, 12],
    title: 'ACT IV · EVAC PROTOCOL',
    summary: 'Hijack the frequency, burn through Hale’s clean-up wave, and seize the chopper.',
  },
];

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
