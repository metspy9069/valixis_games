// Pure wave escalation, story beats, and mandatory Forge upgrade definitions.
// Kept DOM-free and Three.js-free so it can be unit tested directly in Node.

export const WAVES_PER_WORLD = 3;
export const WORLD_COUNT = 8;

export const STORY_BEATS = [
  {
    world: 'Ashen Cathedral',
    intro: 'The nave burns in silence. Rekindle the hearth and break the first seal.',
    afterWave1: 'Ash drifts from the rafters. The Abbot’s bell tolls deeper in the nave.',
    afterWave2: 'The choir stalls splinter. Only the guardian’s inner sanctum remains.',
    preBoss: {
      eyebrow: 'CHAPTER I · ASHEN CATHEDRAL',
      title: 'Cinder Abbot Awakens',
      body: 'Keeper of the first ember seal, the Abbot swore no pilgrim would leave the nave alive. Forge your edge and prepare to read his pyre rings.',
      button: 'Enter the Sanctum'
    },
    postBoss: {
      eyebrow: 'SEAL I BROKEN',
      title: 'The Hearth Yields',
      body: 'Cinder fades into cold mist below the cathedral steps. A flooded passage opens into the Drowned Catacombs.',
      button: 'Forge & Descend'
    }
  },
  {
    world: 'Drowned Catacombs',
    intro: 'Brackish water laps the burial stones. Something massive drags chains in the dark.',
    afterWave1: 'Tide marks climb the pillars. Bone archers keep the lower vaults.',
    afterWave2: 'The drain grates rattle shut. The Warden rises from the cistern.',
    preBoss: {
      eyebrow: 'CHAPTER II · DROWNED CATACOMBS',
      title: 'The Drowned Warden',
      body: 'Bound in anchor iron to guard the cistern lock, the Warden pulls wanderers into spinning black water. Step out of his anchor slam.',
      button: 'Face the Warden'
    },
    postBoss: {
      eyebrow: 'SEAL II BROKEN',
      title: 'The Cistern Stills',
      body: 'Rust settles beneath the tide. Behind the sluice gate, roots pry apart the brickwork of the Thornbound Ossuary.',
      button: 'Forge & Descend'
    }
  },
  {
    world: 'Thornbound Ossuary',
    intro: 'Green marrow creeps across marble ribs. Every step draws the thicket closer.',
    afterWave1: 'Briars answer your footsteps. Stay light on your feet between the pillars.',
    afterWave2: 'Pollen thickens the air. The Regent’s canopy closes overhead.',
    preBoss: {
      eyebrow: 'CHAPTER III · THORNBOUND OSSUARY',
      title: 'Thorn Regent',
      body: 'Once a warden of graves, now a crown of living briar. Escape the gap in his snare ring before the thorns close.',
      button: 'Face the Regent'
    },
    postBoss: {
      eyebrow: 'SEAL III BROKEN',
      title: 'The Canopy Parts',
      body: 'The briars wither to dust, exposing a rift of violet starlight leading to The Void Citadel.',
      button: 'Forge & Ascend'
    }
  },
  {
    world: 'The Void Citadel',
    intro: 'Gravity softens over obsidian glass. The sovereign watches from between stars.',
    afterWave1: 'Null currents tug at your stride. Keep your weapon sharp for the sovereign’s court.',
    afterWave2: 'Rift bells chime in reverse. Malakor descends from the eclipse.',
    preBoss: {
      eyebrow: 'CHAPTER IV · THE VOID CITADEL',
      title: 'Malakor, The Eclipse Sovereign',
      body: 'Master of eclipse and singularity, Malakor shifts between sky and floor across four escalating phases.',
      button: 'Challenge Malakor'
    },
    postBoss: {
      eyebrow: 'SEAL IV BROKEN',
      title: 'Beyond the Eclipse',
      body: 'A crack splits the zenith — revealing buried empires older than the cathedral itself. The ember march continues.',
      button: 'Forge & March On'
    }
  },
  {
    world: 'Sunscorched Necropolis',
    intro: 'Golden dunes swallow carved obelisks. Heat shimmers off ancient funerary brass.',
    afterWave1: 'Wrapped dead march in silent ranks beneath the sunken sun.',
    afterWave2: 'Solar braziers ignite across the tomb. The Pharaoh stirs.',
    preBoss: {
      eyebrow: 'CHAPTER V · SUNSCORCHED NECROPOLIS',
      title: 'Ramesk, The Ember Pharaoh',
      body: 'Crowned by a dying sun, Ramesk sweeps burning rays across the tomb floor. Strike between his cross-pyres.',
      button: 'Face the Pharaoh'
    },
    postBoss: {
      eyebrow: 'SEAL V BROKEN',
      title: 'The Sun Tomb Sleeps',
      body: 'Warm ash cools into blowing sleet. Far beyond the obelisks tolls the glacial spire of the Rimebound Belfry.',
      button: 'Forge & March On'
    }
  },
  {
    world: 'Rimebound Belfry',
    intro: 'Rime crusts every archway. Each chime shakes needles of frost from the vault.',
    afterWave1: 'Frozen hounds circle the cloister. Keep moving to outpace the frost.',
    afterWave2: 'The great bell vibrates low. The Pale Cantor claims the nave.',
    preBoss: {
      eyebrow: 'CHAPTER VI · RIMEBOUND BELFRY',
      title: 'Vaelis, The Pale Cantor',
      body: 'A choir master sculpted from clear ice, Vaelis rains frost rings and glacier charges down the hall.',
      button: 'Face the Cantor'
    },
    postBoss: {
      eyebrow: 'SEAL VI BROKEN',
      title: 'The Belfry Silences',
      body: 'Thawed meltwater pours toward roaring chimneys below. Ahead lies the heat of the Sanguine Foundry.',
      button: 'Forge & March On'
    }
  },
  {
    world: 'Sanguine Foundry',
    intro: 'Iron walkways hum over buried fire. Slag hammers beat an endless cadence.',
    afterWave1: 'The furnaces climb hotter. Armored brutes guard the bellows.',
    afterWave2: 'Molten channels flood the floor seams. The Tyrant lifts his anvil.',
    preBoss: {
      eyebrow: 'CHAPTER VII · SANGUINE FOUNDRY',
      title: 'Korrath, The Forge Tyrant',
      body: 'Architect of every blade locked in the crypt, Korrath shatters stone with molten shockwaves and relentless charges.',
      button: 'Face the Tyrant'
    },
    postBoss: {
      eyebrow: 'SEAL VII BROKEN',
      title: 'The Furnaces Cool',
      body: 'Silence settles over cooled iron. Only a bridge of gilded glass leads upward to The Shattered Crown.',
      button: 'Forge & Ascend'
    }
  },
  {
    world: 'The Shattered Crown',
    intro: 'Broken spires float in gilded starlight. Every wave here tests all you have forged.',
    afterWave1: 'Astral echoes mimic fallen heroes. Keep tempering steel and armor.',
    afterWave2: 'Starlight converges on the center dais. Vespera opens her eyes.',
    preBoss: {
      eyebrow: 'CHAPTER VIII · THE SHATTERED CROWN',
      title: 'Vespera, The Star-Eater',
      body: 'Sovereign of the final shard, Vespera commands sweeping crown beams and astral rings. Beyond her awaits the Endless Rift.',
      button: 'Face Vespera'
    },
    postBoss: {
      eyebrow: 'CROWN SHATTERED',
      title: 'The Endless Rift Opens',
      body: 'All eight worlds bend before your ember. Claim your legend — or plunge deeper into infinite Rift Loops.',
      button: 'Choose Your Fate'
    }
  }
];

export const FORGE_DEFS = [
  {
    id: 'weapon',
    name: 'Weapon Temper',
    desc: '+14% weapon damage · +4% attack cadence',
    baseCost: 28,
    stepCost: 22
  },
  {
    id: 'armor',
    name: 'Ironclad Plating',
    desc: '+18 Max HP · heal 25% HP · +4% damage reduction (max 60%)',
    baseCost: 26,
    stepCost: 20
  },
  {
    id: 'arcane',
    name: 'Arcane Tuning',
    desc: '+8% skill recovery · +10% signature charge rate',
    baseCost: 24,
    stepCost: 18
  }
];

export function forgeCost(def, currentTier = 0) {
  return Math.round(def.baseCost + currentTier * def.stepCost + Math.pow(currentTier, 1.3) * 8);
}

export function buildForgeOffers(game, isBossForge = false) {
  const offers = FORGE_DEFS.map(def => {
    const tier = game.forgeTiers?.[def.id] || 0;
    const cost = forgeCost(def, tier);
    return {
      id: def.id,
      name: def.name,
      tier,
      cost,
      free: false,
      affordable: game.gold >= cost,
      desc: def.desc,
      tag: isBossForge ? 'SANCTUARY FORGE' : `TIER ${tier} → ${tier + 1}`
    };
  });
  // Always include a mandatory free Temper fallback so players at 0 gold can never soft-lock.
  const anyPaidAffordable = offers.some(o => o.affordable);
  if (!anyPaidAffordable || isBossForge) {
    offers.push({
      id: 'temper-free',
      name: 'Ember Field Temper',
      tier: game.forgeTiers?.free || 0,
      cost: 0,
      free: true,
      affordable: true,
      desc: '+6% weapon damage and restore 20 Vitality (free fallback)',
      tag: 'FREE BLESSING'
    });
  }
  return offers;
}

export function getWaveConfig(globalWave = 1, riftTier = 0, highVisuals = false) {
  const safeWave = Math.max(1, Math.floor(globalWave));
  const worldIndex = Math.floor((safeWave - 1) / WAVES_PER_WORLD);
  const biome = worldIndex % WORLD_COUNT;
  const waveInWorld = ((safeWave - 1) % WAVES_PER_WORLD) + 1;
  const effectiveCycle = Math.max(riftTier, Math.floor(worldIndex / WORLD_COUNT));

  // Hard cap concurrent enemies for potato / mid-end PC smoothness.
  const maxAliveCap = highVisuals ? 12 : 10;
  const baseAlive = safeWave === 1 ? 4 : safeWave === 2 ? 6 : safeWave === 3 ? 8 : Math.min(maxAliveCap, 5 + waveInWorld + Math.floor(worldIndex / 2));
  const maxAlive = Math.min(maxAliveCap, baseAlive);

  // Total enemies per wave escalates steadily; difficulty scales via HP/damage/mixes, not screen swarms.
  const baseTotal = safeWave === 1 ? 10 : safeWave === 2 ? 15 : safeWave === 3 ? 20 : 14 + waveInWorld * 5 + Math.min(20, worldIndex * 2 + effectiveCycle * 4);
  const total = Math.round(baseTotal * (1 + effectiveCycle * 0.1));

  // Gentle opening speed so Level 1 is welcoming, ramping smoothly across waves and worlds.
  const speedMult = safeWave === 1 ? 0.85 : safeWave === 2 ? 0.96 : safeWave === 3 ? 1.06 : Math.min(1.42, 1.0 + waveInWorld * 0.06 + worldIndex * 0.03 + effectiveCycle * 0.05);
  const hpMult = 1 + (safeWave - 1) * 0.18 + worldIndex * 0.25 + effectiveCycle * 0.45;
  const dmgMult = 1 + (waveInWorld - 1) * 0.08 + worldIndex * 0.18 + effectiveCycle * 0.22;
  const spawnInterval = safeWave === 1 ? 1.85 : Math.max(0.85, 1.6 - waveInWorld * 0.12 - Math.min(0.35, worldIndex * 0.05));
  const eliteCap = safeWave === 1 && effectiveCycle === 0 ? 0 : Math.min(4, Math.floor((safeWave + 1) / 2));
  const bossAddCap = highVisuals ? 4 : 3;

  return {
    globalWave: safeWave,
    worldIndex,
    biome,
    waveInWorld,
    cycle: effectiveCycle,
    total,
    maxAlive,
    spawnInterval,
    speedMult,
    hpMult,
    dmgMult,
    eliteCap,
    bossAddCap
  };
}

export function getStoryBeat(biome = 0) {
  return STORY_BEATS[((biome % WORLD_COUNT) + WORLD_COUNT) % WORLD_COUNT];
}
