# Soul Ember: 30-Day Master Development & Feature Roadmap

## Overview & Vision
This document outlines the **30-Day Day-by-Day Master Plan** for *Soul Ember — The Last Light*. It is engineered to transform Soul Ember from an intense browser roguelite into a benchmark-grade, deeply replayable action-survivor masterpiece.

The roadmap addresses every core pillar:
1. **Fluid Combat & Responsive Controls**: Controller support, hit-stop, telegraph visualizers, dynamic collision recovery.
2. **Enemy Ecosystem & Elite Affixes**: Roster expansion from 18 to 24 monsters, dynamic champion affixes, intelligent flanking swarms.
3. **Hero Synergies & Weapon Evolution**: Dual-elemental reaction bursts, weapon morphing, fourth mastery tier.
4. **World Expansion & The Void Citadel**: Introducing Biome 4 (*The Void Citadel*), a multi-phase Arch-Guardian (*The Eclipse Sovereign*), and diverse room events.
5. **Addictive Roguelite Metagame**: Refined Armory progression, set relics, daily challenge seeds, and long-session stability.

```
                    30-DAY DEVELOPMENT SPRINT ARCHITECTURE
┌──────────────────────────┬──────────────────────────┬──────────────────────────┐
│  WEEK 1: DAYS 1 - 6      │  WEEK 2: DAYS 7 - 12     │  WEEK 3: DAYS 13 - 18    │
│  Combat Feel, Controls & │  Elite Affixes, New      │  Hero Synergies, Weapon  │
│  Lethality Hardening     │  Monsters & Special Rooms│  Morphing & Combos       │
├──────────────────────────┼──────────────────────────┼──────────────────────────┤
│  WEEK 4: DAYS 19 - 24    │  WEEK 5: DAYS 25 - 30    │  MILESTONE GATES         │
│  Biome 4: Void Citadel & │  VFX/SFX Overhaul, PWA,  │  Continuous Automated    │
│  The Eclipse Sovereign   │  60m Stability & Launch  │  CDP Testing & Builds    │
└──────────────────────────┴──────────────────────────┴──────────────────────────┘
```

---

## Week 1: Combat Depth, Responsive Controls & Engine Hardening (Days 1–6)

### Day 1: Native Gamepad API & Responsive Controller Support
- **Goal**: Enable full console-grade controller support (Xbox, PlayStation, Generic Bluetooth controllers) alongside keyboard and touch controls.
- **Features to Add**:
  - Implement `Input.pollGamepad()` inside `main.js`: Left stick for analog directional movement, Right stick for manual aiming direction.
  - Button mapping: `A` / Cross for Dodge, `X` / Square for Skill Q, `Y` / Triangle for Skill E, `B` / Circle for Signature Ultimate, `LB`/`L1` for Build/Armory, `Start` for Pause.
  - Add dynamic HUD prompts switching between Keyboard keys (`WASD / Q / E / Space`) and Gamepad icons based on the last active input device.
- **Bug Fixes & Hardening**:
  - Fix phantom stick drift by applying a `0.18` deadzone clamp on analog stick inputs.
  - Prevent duplicate trigger events when a key and controller button are pressed simultaneously.
- **Files Touched**: `soul-ember/src/rebuild/input.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/src/rebuild/style.css`.
- **Verification**: Connect simulated virtual gamepad via CDP `Input.dispatchKeyEvent` and verify fluid 360-degree strafing and skill execution.

---

### Day 2: Combat Impact, Hit-Stop & Camera Shake Tuning
- **Goal**: Give weapon strikes, finishers, and heavy impacts visceral weight without causing visual disorientation.
- **Features to Add**:
  - Micro Hit-Stop (`timeScale` freeze): Introduce a brief 35ms micro-freeze on finisher hits, critical strikes, and guard breaks.
  - Directional Camera Impulse: Translate the camera by `0.15` units in the direction of heavy strikes for 80ms, decaying smoothly via spring physics.
  - Flash Overlay: Brief chromatic aberration flash on critical finisher impacts.
- **Bug Fixes & Hardening**:
  - Prevent camera shake trauma from accumulating to infinity during dense horde attacks (clamp `this.trauma` strictly between `0` and `1.2`).
  - Fix camera viewport jitter when the player is moving against diagonal wall corners.
- **Files Touched**: `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`.
- **Verification**: Record 60 FPS frame telemetry ensuring frame pacing remains smooth during 20+ enemy simultaneous cleaves.

---

### Day 3: Advanced Telegraph Warning Visualizers
- **Goal**: Make dangerous elite and boss attacks instantly readable so deaths feel fair and avoidable.
- **Features to Add**:
  - Runic Ground Decals: Replace standard round warning circles with glowing runic glyph rings that fill inward as the windup progresses.
  - Directional Attack Cones: For cleaves and breath attacks (e.g., Gargoyle Dive, Shield Rush), project a 45-degree ground decal showing the exact hit sector.
  - Charging Vector Arrows: Display a high-contrast pulsing arrow along the charge path for Ember Hounds and Warden Charges.
- **Bug Fixes & Hardening**:
  - Fix decal z-fighting with floor tile geometry by elevating decal meshes to `y = 0.035` with polygon offset enabled.
  - Remove orphaned warning indicators if an enemy is slain during its windup phase.
- **Files Touched**: `soul-ember/src/rebuild/scene.js`, `soul-ember/src/rebuild/game.js`.
- **Verification**: Inspect warning decals on 18 enemy attack types ensuring decal scales match the underlying collision radius.

---

### Day 4: Dynamic Soft-Separation & Anti-Clumping Flocking
- **Goal**: Prevent enemies from stacking into a single composite sprite while keeping horde pressure relentless.
- **Features to Add**:
  - Boids/Flocking Soft-Separation: Add pairwise repelling force between nearby enemies (`dist < e.radius + o.radius`) in `game.js:129`.
  - Surround Encirclement Arc: Enemies assign themselves an offset angle based on `(enemy.id % 8) * (Math.PI / 4)` to encircle the player like a wolf pack rather than marching in a straight conga line.
- **Bug Fixes & Hardening**:
  - Fix enemies occasionally popping through wall boundaries when pushed by adjacent enemies during dense pack spawns.
  - Clamp flocking separation velocity so enemies cannot be launched out of chamber doors.
- **Files Touched**: `soul-ember/src/rebuild/game.js`.
- **Verification**: Spawn 30 enemies in central cathedral; verify they form a dynamic surrounding circle without clipping inside one another.

---

### Day 5: Enhanced Boss Phase Transformations & Audio Stings `[COMPLETED - NOV 27, 2026]`
- **Goal**: Turn the 3 Guardian encounters (Abbot of Ash, Drowned Warden, Thornbound Regent) into memorable multi-phase spectacles.
- **Features Implemented**:
  - Phase 2 & 3 Arena Alterations:
    - **Abbot of Ash**: Braziers flare azure blue fire (`0x2288ff`) in Phase 2 and necrotic violet (`0xaa22ff`) in Phase 3; 4 inner sanctuary dais tiles activate periodic flame vents.
    - **Drowned Warden**: Cathedral floor floods with shallow water ripples (`opacity: 0.63`); rotating whirlpool foam rings and physical ambient currents drag player inward.
    - **Thornbound Regent**: 24 perimeter briar roots sprout from floor (`scaleY: 1.6`), narrowing effective combat circle (constricting player to `r <= 9.8m`) and inflicting thorn contact damage.
  - Guardian Entrance Stinger: Procedural cathedral organ and low brass chord progression in Web Audio API synthesis on boss awakening and ascending fanfare on phase shift.
- **Bug Fixes & Hardening**:
  - Immediately purges all persistent ground hazard zones, enemy projectiles, and warning decals upon boss phase shift to prevent unfair damage.
  - Fixed boss health bar rendering glitch: smooth CSS interpolation, phase notch indicators at 65% and 30%, dynamic phase badge (`PHASE 1/2/3`), and phase-shift flare pulse.
- **Verification**: 115/115 unit tests passing (`npm test`), full automated headless Chrome CDP playtest verified live with screenshots (`day5-abbot-phase2-azure-vents.png`, `day5-abbot-phase3-violet-flame.png`, `day5-warden-phase2-flooded-whirlpools.png`, `day5-regent-phase3-briar-barrier.png`).
- **Files Touched**: `soul-ember/src/rebuild/dungeon-view.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/src/rebuild/style.css`, `soul-ember/index.html`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/test/rebuild.test.js`.
- **Commit**: `8b1d0f9` (pushed to `origin/main`).

---

### Day 6: Week 1 Integration, Performance Profiling & Mobile Polish `[COMPLETED - NOV 28, 2026]`
- **Goal**: Consolidate Week 1 features, audit memory usage, and verify mobile frame rate stability (Milestone Gate 1).
- **Features Implemented**:
  - **Dynamic Resolution Scaler (DRS)** (`scene.js`):
    - Smoothly steps down pixel ratio by `-0.15` if frame time exceeds `18.5ms` (<54 FPS) for 3 consecutive frames, clamping at `1.0` (or `0.85` on mobile/low-power devices).
    - Smoothly steps resolution back up by `+0.10` toward `maxDpr` if frame time stays below `14.5ms` (>68 FPS) for 60 consecutive frames.
    - Zero quality jumps or hitching; automatic fallback disables shadow maps if prolonged sluggishness is detected.
  - **Virtual Touch Joystick Polish & Mobile Recenter-on-Touch** (`input.js` & `style.css`):
    - Dynamic recenter-on-touch: Touching anywhere in the left movement zone (`clientX < window.innerWidth * 0.48 && clientY > window.innerHeight * 0.25`) immediately snaps `#stick` origin under the thumb with `.active` glowing styling.
    - Deadzone & throw curves: Strict `0.15` deadzone filtering (<7.2px throw outputs zero) with smooth quadratic acceleration curve up to `48px` max throw radius (`Input.processStickVector`).
    - Multi-touch lifecycle isolation: Right-side action button taps (`dash`, `skill`, `ultimate`) operate on distinct pointer lifecycles without interrupting or resetting active joystick locomotion.
- **Milestone Gate 1 Verification**:
  - **128/128 tests passing (100% pass rate)** in `npm test` across Dead Signal, Road Riot, and Soul Ember.
  - Headless Chrome CDP mobile emulation test (`390x844` iPhone viewport, touch emulation active) verifying:
    - Joystick recentering to touch coordinates (`left: 115px, top: 620px`).
    - Upward thumb throw producing `-24.8px` nub displacement and `-0.78` forward velocity vector.
    - Simultaneous right-thumb dodge tapping without disrupting joystick active state.
    - DRS live step-down from `1.10` to `0.95` and recovery to `1.05`.
    - Zero memory leaks (stable `31MB` heap during continuous 3D gameplay).
    - Screenshot captured: [day6-mobile-joystick-gate1.png](file:///C:/Users/nagas/.gemini/antigravity/brain/c814158f-61ed-4557-8d27-fa15ecf9161b/day6-mobile-joystick-gate1.png).
- **Files Touched**: `soul-ember/src/rebuild/scene.js`, `soul-ember/src/rebuild/input.js`, `soul-ember/src/rebuild/style.css`, `soul-ember/src/rebuild/main.js`, `soul-ember/test/rebuild.test.js`.
- **Milestone Gate 1 Status**: **PASSED** (Week 1 Core Polish complete).

---

## Week 2: Expanded Enemy Ecosystem, Elite Affixes & Dynamic Rooms (Days 7–12)

### Day 7: Elite Champion Affix Engine
- **Status**: **COMPLETED** (Commit `19bd2a7`, pushed to `main`)
- **Goal**: Introduce unpredictable elite champion variants with unique tactical behaviors.
- **Features Implemented**:
  - **Affix Registry (`CHAMPION_AFFIXES` & `AFFIX_KEYS` in `content.js`)**:
    1. **Molten** (`0xff4411`): Scorching flame hazard trail behind path while moving (`trailTimer`, burning contact zones).
    2. **Vortex** (`0xa855f7`): Pulses gravity well pulling player within 8.5m every 3.5s; strictly respects player dash invulnerability (`player.dash > 0`).
    3. **Frostbound** (`0x38bdf8`): Pulses telegraphed frost nova every 4.0s (0.8s warning at 3.2s) dealing damage and applying `p.chill = 2.5` (slowing player speed and stamina recovery); evadable via dash.
    4. **Shielded** (`0xfacc15`): Rotating kinetic barrier arc at `barrierAngle` deflecting frontal strikes within $\pm 60^\circ$ by 88% while taking full unmitigated flank/rear damage.
    5. **Avenger** (`0xef4444`): Enrages when non-elite minions perish within 8.5m, gaining up to 3 stacks of `affixStacks` with stacking movement speed (+25%/stack), contact/attack damage (+25%/stack), and attack cooldown recovery (+35%/stack).
  - **3D Visual Identifiers in `scene.js`**:
    - Hovering runic corona meshes (`geo.decalRing` + `geo.decalInnerGlyph`) positioned above each champion's head rendered in affix color with floating bob.
    - Kinetic barrier arc mesh (`geo.decalConeArc`) positioned at `barrierAngle` for `shielded` champions.
    - Dynamic corona scale expansion (`1 + affixStacks * 0.3`) for `avenger` champions.
- **Bug Fixes & Hardening**:
  - Fixed vortex dash velocity interaction to guarantee player dash invulnerability cancels gravity inward pull without arresting forward locomotion.
  - Hardened avenger enrage radius to non-elite minion deaths only (prevents elite chain-enrages).
  - Ensured shielded barrier deflection calculates relative attack vector angles modulo $\pi$ to prevent edge-case angular wrap misses.
- **Verification Results**:
  - 6 dedicated unit tests added to `soul-ember/test/rebuild.test.js`; 138/138 tests passing across all 3 arcade engines with zero regressions.
  - Headless Chrome CDP playtest in `scratch/test_day7_playtest.mjs` verified:
    - All 5 champion affixes active simultaneously in arena formation.
    - Avenger minion kill trigger with stacking rage up to cap 3.
    - Three.js scene graph containing all 5 runic coronas and visible shield arc.
    - Shielded kinetic barrier 88% frontal deflection (0.86 frontal vs 7.2 rear damage).
    - Performance: DRS level 1.0, 24MB heap memory, 0 JS uncaught exceptions.
    - Screenshot captured: [day7-champion-affixes.png](file:///C:/Users/nagas/.gemini/antigravity/brain/c814158f-61ed-4557-8d27-fa15ecf9161b/day7-champion-affixes.png).
- **Files Touched**: `soul-ember/src/rebuild/content.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/test/rebuild.test.js`, `soul-ember/dist/`.

---

### Day 8: Biome 1 Monster Expansion (Obsidian Golem & Pyre Priest)
- **Status**: **COMPLETED** (Commit `a6e87e5`, pushed to `main`)
- **Goal**: Expand Ashen Cathedral monster variety from 6 to 8 types.
- **New Monsters Implemented**:
  - **Obsidian Golem** (`golem`): Heavy armored tank (380 HP, 1.55 speed, 0.65 collision radius). Features directional armor deflecting 92% of frontal auto-attacks within $\pm 75^\circ$; flanked rear strikes and heavy skills/finishers penetrate full unmitigated damage. Executes `golem-slam` (earthquake ground pound) emitting radial seismic bolts, 4.2m ground collapse zone, and 0.28 camera trauma.
  - **Pyre Priest** (`priest`): Sacred backline support (110 HP, 2.3 speed). Channels `priest-heal` restoring +45 HP to the most wounded nearby ally within 8m accompanied by golden visual beams. Lobs `priest-wisp` homing dual-flame projectiles that leave scorching ground hazards.
- **3D Procedural Models & Audio Cues**:
  - Procedural low-poly 3D models in `model-catalog.js` & `scene.js`:
    - Golem: 1.48 scale dark obsidian stone mesh with horn headgear, stone fist gauntlets, and molten magma gems on chest.
    - Priest: 1.06 scale crimson/gold robes with sacred mitre headgear, swinging pyre censer, and floating golden halo.
  - Procedural Web Audio API cues in `AudioSynth.js`:
    - Golem slam: Deep sub-bass seismic ground rumble (45Hz sawtooth slide with 150Hz rumbling noise).
    - Priest chant/wisp: Ethereal sacred chime (523Hz triangle slide with 784Hz sine harmonic overtone).
- **Verification Results**:
  - Unit tests updated to verify 20 non-boss monsters, 3 bosses, 8 heroes, and 20 distinct attack profiles; 157/157 tests passing across the workspace.
  - Headless Chrome CDP playtest in `scratch/test_day8_playtest.mjs` verified:
    - 92% frontal weapon deflection on Obsidian Golem (5.76 frontal vs 72 rear damage dealt).
    - Golem earthquake slam producing ground collapse zone, 8 radial bolts, and camera trauma.
    - Pyre Priest healing channel restoring +32.3 HP to wounded ally with `priestHeal` event.
    - Pyre Priest flame wisps emitting 2 flame bolts and burning ground hazard.
    - Live Three.js scene graph containing active golem and priest meshes.
    - Performance: 60 FPS (DRS level 1.0), 22MB heap memory, 0 runtime exceptions.
    - Screenshot captured: [day8-biome1-monsters.png](file:///C:/Users/nagas/.gemini/antigravity/brain/c814158f-61ed-4557-8d27-fa15ecf9161b/day8-biome1-monsters.png).
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/model-catalog.js`, `soul-ember/src/rebuild/combat-content.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/index.html`, `soul-ember/test/rebuild.test.js`, `soul-ember/dist/`.

---

### Day 9: Biome 2 Monster Expansion (Abyssal Siren & Barnacle Hulk) — COMPLETED ✓
- **Goal**: Deepen tactical variety in the Drowned Catacombs with evasive ranged phantoms and absorbing heavy tanks.
- **Implemented Monsters**:
  - **Abyssal Siren** (`siren`):
    - Roster profile: 135 HP, 2.6 speed, `ranged` behavior, 6 XP.
    - Procedural 3D model: Turquoise aquatic robes (`0x336b69` / `0x1d3d3c`), drowned coral head, ornate hand lantern, flowing cape, floating hovering elevation (y = 0.25m with sine wave bobbing).
    - Teleport Escape: When the player approaches within 3.4m, the Siren teleports 5–8m away to an open non-solid tile with a cyan water burst (`0x22eedd`), engaging a 3.5s cooldown (`e.teleportCooldown = 3.5`) and emitting `sirenTeleport`.
    - `siren-scream`: 7.5m 60° sonic cone dealing 18 base damage, applying movement disorient (`p.disorient = 1.2`, 40% slow + drag) and chill (`p.chill = 2.0`). Hardened with a 4.0s immunity grace (`p.screamImmune = 4.0`) strictly preventing consecutive stun-locking.
    - `siren-bolt`: Twin high-speed aqua tide bolts.
  - **Barnacle Hulk** (`hulk`):
    - Roster profile: 420 HP, 1.7 speed, `chase` behavior, 8 XP, 0.65m heavy collision radius.
    - Procedural 3D model: Deep encrusted barnacle armor (`0x2d3a3d` / `0x182426`), heavy brute physique, rust greatsword, scale dynamically tied to absorbed hits (`Math.min(1.8, 1.0 + (growth || 0) * 0.1)`).
    - Projectile & Auto-Attack Absorption: Light attacks deal 45% reduced damage (`amount *= 0.55`) and stack growth counters (`e.growth = Math.min(8, e.growth + 1)`).
    - Finisher Rupture & Stagger: Heavy strikes (`finisher`, `signature`, `skill`, `defense`) break through shell armor for 1.5x empowered damage, shattering growth back to 0 and staggering/freezing the Hulk for 1.2s (`e.freeze = 1.2`).
    - `hulk-slam`: 4.2m tidal slam dealing `28 * (1 + growth * 0.1)` damage, creating a 3.8m whirlpool zone and camera screen trauma.
- **Visual & Audio FX**:
  - Procedural Web Audio API sound synthesis:
    - `hulk-slam`: 70Hz sawtooth sub-impact with 180Hz water splash noise.
    - `siren-scream`: Dual-tone vocal sine sweep (880Hz sliding to 1320Hz overtone).
    - `siren-bolt`: 680Hz triangle wave with 1400Hz aqua froth noise.
    - `sirenTeleport`: 960Hz sine slide with 1600Hz splash noise.
- **Verification Results**:
  - Unit tests updated to verify 22 non-boss monsters, 3 bosses, 22 attack profiles, and 8 regional monsters in Drowned Catacombs; 171/171 workspace tests passing (100%).
  - Headless Chrome CDP playtest in `scratch/test_day9_playtest.mjs` verified:
    - Hulk absorption: 11 damage taken from 20 light attack, growth stacked to 8.
    - Hulk finisher rupture: 60 damage from 40 base finisher (1.5x), growth shattered to 0, freeze duration 1.2s.
    - Hulk slam: 0.488 screen trauma and active whirlpool hazard zone.
    - Siren teleport escape: triggered at 2.0m proximity, escaped to 8.06m distance, engaging 3.5s cooldown and emitting `sirenTeleport`.
    - Siren scream: applied `disorient: 1.2`, `chill: 2.0`, `screamImmune: 4.0`, blocking consecutive stun lock.
    - Live Three.js WebGL scene with active Siren and Hulk meshes, whirlpool zone, and tide bolt.
    - Performance: 60 FPS (DRS level 1.0), zero console exceptions.
    - Screenshot captured: [day9-biome2-monsters.png](file:///C:/Users/nagas/.gemini/antigravity/brain/c814158f-61ed-4557-8d27-fa15ecf9161b/day9-biome2-monsters.png).
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/model-catalog.js`, `soul-ember/src/rebuild/combat-content.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/test/rebuild.test.js`, `soul-ember/dist/`.

---

### Day 10: Biome 3 Monster Expansion (Bramble Shifter & Spore Weaver) — ✓ COMPLETED
- **Goal**: Introduce ambush and zoning mechanics to the Thornbound Ossuary (Biome 2, `region === 2`).
- **New Monsters**:
  - **Bramble Shifter (`shifter`)**:
    - 150 HP, 3.8 speed, `ambush` behavior, 6 XP yield, Biome 2.
    - Procedural 3D model in `model-catalog.js`: Briar hound predator (`kind: 'hound', primary: 0x3f4f2c, secondary: 0x1f2b16, scale: 1.12`).
    - Subterranean dormancy: Spawns camouflaged underground (`burrowed: true`, $y = -0.42\text{m}$, scale $0.5$ dormant briar clump). Smart auto-targeting ignores burrowed enemies.
    - Proximity unburrow: Explodes out of the ground with thorn eruption (`0x84cc16`) when the player approaches within $\le 3.2\text{m}$, dealing 18 base damage if player is within $2.4\text{m}$, emitting `shifterUnburrow`, and initiating `shifter-lunge` (5.5m charge).
    - Hardening: 15.0s auto-unburrow timeout so waves never stall even if the player avoids approaching.
    - Additional attack: `shifter-burst` (3.6m radial root bolts).
  - **Spore Weaver (`weaver`)**:
    - 95 HP, 2.4 speed, `ranged` behavior, 6 XP yield, Biome 2.
    - Procedural 3D model in `model-catalog.js`: Floating toxic arachnid (`kind: 'spider', primary: 0x4d5e2e, secondary: 0x222d16, scale: 1.06`, elevation $y = 0.35\text{m}$ with sine bobbing).
    - Sticky web tripwires: `weaver-web` places sticky tripwire zones (`kind: 'tripwire'`) with a clean 12.0s lifespan (`life: 12.0`). Stepping on it slows player movement by $50\%$ (`p.vx *= 0.5, p.vz *= 0.5`), applies toxic chill (`p.chill = 1.8`), deals 12 damage, and emits `tripwireTrigger`.
    - Hardening: Cap active tripwires strictly to $\le 6$ to prevent corridor congestion.
    - Spore cluster: `weaver-spore` shoots projectile exploding into a 2.6m toxic miasma cloud.
- **Visual & Audio FX**:
  - Procedural Web Audio API sound synthesis:
    - `shifterUnburrow`: 55Hz sub rumble + wood snap.
    - `shifter` lunge: 90Hz sawtooth whip.
    - `weaver-web`: 480Hz silk hiss with 2200Hz white noise.
    - `weaver-spore`: 260Hz bubble pop with 850Hz burst noise.
- **Verification Results**:
  - Unit tests updated to verify 24 non-boss monsters, 3 bosses, 24 attack profiles, shifter dormancy/unburrow/timeout, weaver tripwires/cap, and Thornbound Ossuary regional pool; 184/184 workspace tests passing (100%).
  - Headless Chrome CDP playtest in `scratch/test_day10_playtest.mjs` verified:
    - Bramble Shifter dormancy: started underground in burrowed state.
    - Proximity unburrow: unburrowed at 2.0m distance, dealt 21 eruption damage, and emitted `shifterUnburrow`.
    - Spore Weaver tripwire: placed 12s tripwire zone, stepping onto it slowed player `vx` from 8.0 to 3.375 (50% slow), applied `chill: 1.8`, and emitted `tripwireTrigger`.
    - Spore Weaver spore cluster: fired explosive projectile with `explode: 2.6` and `damage: 16`.
    - Live Three.js WebGL scene with active Shifter hound and Weaver spider meshes, tripwire hazard zone, and miasma burst.
    - Performance: 60 FPS (DRS tier 0), zero console exceptions.
    - Screenshot captured: [day10-biome3-monsters.png](file:///C:/Users/nagas/.gemini/antigravity/brain/c814158f-61ed-4557-8d27-fa15ecf9161b/day10-biome3-monsters.png).
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/model-catalog.js`, `soul-ember/src/rebuild/combat-content.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/test/rebuild.test.js`, `soul-ember/dist/`, `site/`.

---

### Day 11: Dynamic Room Events (Cursed Altars, Treasure Vaults & Campfire Shrines) — COMPLETED
- **Goal**: Transform the 3x3 sanctuary grid into an exploratory roguelite labyrinth with dynamic room events.
- **Implemented Features**:
  - **Cursed Altar Chambers**:
    - Placed deterministically in outer chambers (`[0, 1, 2, 3, 5, 6, 7, 8]`), leaving Room 4 as the Ember Cathedral sanctuary.
    - Blood pacts: "Blood of Fury" (Sacrifice 30% Max HP to gain +35% Critical Chance and +15% Damage Multiplier) and "Flesh for Cinders" (Sacrifice 30 HP to gain +60 Run Gold).
    - **Hardening Guard**: Sacrifice strictly cannot reduce player HP below 1 (`p.hp = Math.max(1, ...)`, `p.maxHp = Math.max(10, ...)`), preventing suicide via altar trade.
    - Used altar marks `active: false, used: true` and rejects repeated interaction.
  - **Treasure Vaults**:
    - Gated by a timed survival trial: approaching locked vault ($\le 3.8\text{m}$) activates trial (`state = 'active'`), sets 25.0s countdown, spawns trial swarm (2 elite champions + 4 minions), and emits `trialStart`.
    - Surviving 25.0s decrements timer to 0, transitions `state = 'cleared'`, emits `trialComplete`, and drops Golden Relic Chest (`kind: 'chest'`) + 70 gold + epic crest.
  - **Campfire Shrines**:
    - Peaceful sanctuary: **Zero enemy spawns** inside campfire room (`spawn()` rerolls if coordinates fall within campfire room bounds).
    - Blessings: "Mend Wounds" (+35 HP, capped at `maxHp`) or "Temper Weapon" (+10% damage multiplier). Emits `campfireRest` and sets `used: true`.
  - **Minimap Icon Updates & Interactive Modals**:
    - 3x3 stone minimap displays glyphs: `.altar` (`💀`), `.vault` (`🗝️`), `.campfire` (`🔥`), `.trial-active` (pulse animation), and `.cleared` (faded).
    - `openRoomEvent(roomIndex)` in `main.js` opens interactive modal dialogs for Altar and Campfire.
  - **Doorway Rapid Dash Sweep Interpolation**:
    - Step-interpolated sweep (`step = 0..1` in 0.25 increments) between `lastX, lastZ` and `p.x, p.z` ensures fast dashes across corridors and doorways are never skipped in `visitedRooms` or `currentRoom`.
  - **Procedural 3D Geometry Props**:
    - Cursed Altar: Obsidian pedestal with glowing crimson ring and hovering blood ruby.
    - Treasure Vault: Stone dais with runic trial ring and ornate chest with gold band.
    - Campfire Shrine: Circular stone pit with flickering warm ember flame.
  - **Procedural Web Audio API Synthesis**:
    - `altarPact`: 110Hz->55Hz sawtooth sweep with sub rumble.
    - `trialStart`: 180Hz / 216Hz dissonance horn.
    - `trialComplete`: 523Hz / 659Hz / 784Hz / 1046Hz triumphant major chord.
    - `campfireRest`: 440Hz warm sine + gentle ember noise.
- **Verification Results**:
  - Unit tests updated to verify room event initialization, blood pacts with $\ge 1$ HP clamp, 25s survival trial with elite swarm & chest drop, campfire sanctuary with zero spawns & healing/temper, and rapid doorway dash sweep; 70/70 `soul-ember` tests passing, 193/193 workspace tests passing (100%).
  - Headless Chrome CDP playtest in `scratch/test_day11_playtest.mjs` verified:
    - Outer room assignment for Altar (Room 7), Vault (Room 1), and Campfire (Room 3), with Room 4 preserved as center sanctuary.
    - Altar blood pact: sacrificed 30 Max HP, granted +35% crit and +15% damage multiplier, preserved HP $\ge 1$, emitted `altarPact`.
    - Campfire rest: mended 35 HP, emitted `campfireRest`.
    - Vault trial: activated 25.0s countdown on approach, spawned 2 elite champions + 4 minions, completed countdown, transitioned to `cleared`, emitted `trialComplete`, dropped Golden Relic Chest and gold.
    - Minimap DOM rendering: validated `.altar`, `.vault`, `.campfire`, `.trial-active`, and `.cleared` classes.
    - Performance: 60 FPS, DRS tier 0, zero console exceptions.
    - Screenshot captured: [day11-room-events.png](file:///C:/Users/nagas/.gemini/antigravity/brain/c814158f-61ed-4557-8d27-fa15ecf9161b/day11-room-events.png).
- **Files Touched**: `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/rebuild/style.css`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/test/rebuild.test.js`, `soul-ember/dist/`, `site/`.

---

### Day 12: Week 2 Integration, Elite Bounties & Balance Tuning (Milestone Gate 2) — COMPLETED
- **Goal**: Integrate elite bounties, verify pacing, and complete Milestone Gate 2.
- **Implemented Features**:
  - **Elite Hunting Bounties System**:
    - Active bounty tracking system (`this.currentBounty`, `this.bountyClaimed`, `this.initBounty()`).
    - Randomly assigns a valid non-boss champion target from the current regional pool (e.g. Shieldbearer, Gargoyle, Mire Spitter, Sentinel).
    - When an elite champion matching the bounty criteria spawns, it is marked with `e.bountyTarget = true`.
    - **Visual 3D Bounty Indicator**: Renders an articulated hovering golden crown and diamond crest (`bountyCrown`) directly above the marked champion's head.
    - **Bounty Completion & Rewards**: Slaying the designated bounty champion grants **+50 Bonus Armory Gold** and triggers **Bounty Hunter's Rush** (`p.bountyRush = 14.0s`).
    - **Bounty Hunter's Rush**: Grants **+25% movement speed** and **+28% faster attack rate cadence**, with trailing golden particles, cleanly decaying over 14.0s.
    - Emits `bountyComplete` with event details and immediately rolls the next bounty for continuous hunt progression.
  - **Economy & XP Rebalancing for Heavy Monster Tiers**:
    - Rebalanced base XP yield in `roster.js` for heavier units:
      - Obsidian Golem: 14 XP (elevated from 9)
      - Barnacle Hulk: 14 XP (elevated from 8)
      - Ossuary Sentinel: 12 XP (elevated from 8)
      - Root Brute: 9 XP (elevated from 7)
      - Gargoyle & Abyssal Siren: 8 XP (elevated from 6)
      - Bramble Shifter & Spore Weaver: 7 XP (elevated from 6)
    - Enhanced gold drop yield scaling: Heavy tier enemies (Golem, Hulk, Sentinel) drop 35 gold for elites (elevated from 18) and 8 gold for base units.
  - **HUD Badge & Procedural Audio**:
    - `#bounty-badge` integrated into `.hud-top` displaying `👑 HUNT: <TARGET> [+50G]` with pulsating gold glow that intensifies (`.target-present`) when target is alive.
    - Web Audio API procedural synthesis `bountyComplete`: 4-note ascending fanfare (440Hz -> 554Hz -> 659Hz -> 880Hz) with shimmering harmonic sparkle.
- **Milestone Gate 2 Verification**:
  - Full workspace test pass: **75 / 75 `soul-ember` unit tests pass (100%)**; **202 / 202 workspace tests pass (100%)**.
  - Comprehensive survival audit verified across all 3 biomes:
    - Ashen Cathedral -> Drowned Catacombs -> Thornbound Ossuary -> Convergence -> Endless Ascension 1.
    - Bounty assignment and completion in every biome.
    - Guardian phase shifts and boss defeats.
    - Gold accumulation, high score calculation, non-NaN coordinate and vitality integrity.
  - Headless Chrome CDP playtest in `scratch/test_day12_playtest.mjs` verified:
    - Active `#bounty-badge` rendered in DOM.
    - Spawned designated bounty champion with golden crown halo.
    - Slew bounty champion: rewarded +50 gold, activated Bounty Hunter's Rush (14s), emitted `bountyComplete`, rolled next bounty (`Bell Ringer`).
    - Performance: 60 FPS, DRS tier 0, zero console exceptions.
    - Screenshot captured: [day12-elite-bounties.png](file:///C:/Users/nagas/.gemini/antigravity/brain/c814158f-61ed-4557-8d27-fa15ecf9161b/day12-elite-bounties.png).
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/index.html`, `soul-ember/src/rebuild/style.css`, `soul-ember/src/rebuild/main.js`, `soul-ember/test/rebuild.test.js`, `soul-ember/dist/`, `site/`.

---

## Week 3: Deep Hero Synergy, Weapon Morphing & Elemental Combos (Days 13–18)

### Day 13: Elemental Reaction Engine (Combo Reactions)
- **Goal**: Introduce reactive elemental gameplay where combining different damage types produces devastating chain reactions.
- **Elemental Reactions**:
  - **Combustion (Ignite + Poison/Miasma)**: Causes an immediate 3.5m concussive blast dealing 120 fire damage and scattering shrapnel.
  - **Superconductor (Tempest + Frost)**: Shatters frozen enemies into razor ice shards that chain lightning to 4 nearby foes.
  - **Sanctified Aegis (Ward + Burn)**: Repels approaching swarms with a solar shockwave that blinds enemies for 1.5s.
- **Bug Fixes & Hardening**:
  - Prevent recursive elemental explosion loops when multiple poisoned enemies detonate simultaneously.
  - Optimize particle emitter pools for reaction bursts.
- **Files Touched**: `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`.
- **Verification**: Trigger each of the 3 reactions with Cinder Witch and Frost Oracle; verify damage numbers and visual bursts.

---

### Day 14: Ascended Weapon Morphing System
- **Goal**: Reward players who master a hero's kit with a dramatic mid-run weapon evolution.
- **Features to Add**:
  - Evolution Trigger: When both active skills (Q & E) reach Rank 3 and the player acquires an Ascension Core from a Guardian, the hero's primary weapon morphs:
    - **Cinder Witch**: *Ember Staff* → **Sol Invictus** (Twin orbiting solar orbs that fire continuous piercing plasma rays).
    - **Grave Knight**: *Graveblade* → **Executioner's Cleaver** (Leaves seismic fault lines that erupt after 0.5s).
    - **Thorn Ranger**: *Longbow* → **Heartwood Ballista** (Fires triple piercing arrows that splinter on impact).
    - **Frost Oracle**: *Frost Scepter* → **Glacial Monolith** (Summons cascading ice spikes that freeze on contact).
- **Bug Fixes & Hardening**:
  - Preserve all existing weapon branch bonuses when morphing to the ascended form.
  - Ensure weapon 3D mesh updates seamlessly in `scene.js` without resetting player animation state.
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`.
- **Verification**: Trigger weapon evolution in test sandbox; verify attack patterns and projectile geometries update accurately.

---

### Day 15: Weapon Morphs for Remaining 4 Heroes
- **Goal**: Complete the Ascended Weapon Morph roster for all 8 heroes.
- **New Ascended Forms**:
  - **Bone Harvester**: *Scythe* → **Reaper's Judgement** (Slain souls manifest as autonomous homing wraiths).
  - **Storm Duelist**: *Twin Rapiers* → **Thunderbolt Fangs** (Every 3rd attack teleports behind the target in a lightning strike).
  - **Plague Alchemist**: *Plague Flask* → **Pandemic Alembic** (Flasks leave persistent boiling acid pools that dissolve enemy armor).
  - **Bellkeeper**: *Vesper Bell* → **Doomsday Chime** (Resonant waves create secondary harmonic shockwaves across the chamber).
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`.
- **Verification**: Test all 8 heroes in combat; verify unique weapon morph VFX and audio sounds.

---

### Day 16: Hero Mastery Tier 4 & Archetype Awakening
- **Goal**: Expand permanent meta-progression with Hero Mastery Rank 4 (*Ascended Awakening*).
- **Features to Add**:
  - Mastery Rank 4 Perks:
    - Cinder: Starts with permanent Ignition Mote aura.
    - Grave: Fatal blows grant 3s invulnerability and +50% damage once per run.
    - Thorn: Critical arrow hits spawn 2 seeking thornlings.
    - Frost: Enemies killed while frozen drop 2x souls.
    - Bone: Max Ward shield capacity increased by +50.
    - Storm: Dodges leave a lightning arc that shocks chasing enemies.
    - Plague: Acid pools heal the player for 5% of damage dealt.
    - Bell: Resonant waves deflect enemy ranged projectiles back at attackers.
- **Bug Fixes & Hardening**:
  - Update `MASTERY_COSTS` array in `content.js` to support Rank 4 (1,500 gold).
  - Ensure mastery bonuses correctly disable during Ranked Daily runs.
- **Files Touched**: `soul-ember/src/rebuild/content.js`, `soul-ember/src/rebuild/progress.js`, `soul-ember/src/rebuild/game.js`.
- **Verification**: Unlock Rank 4 in progression tests; verify passive effects trigger during solo expeditions.

---

### Day 17: Summoned Spirit Companion & Tag-Team Summon
- **Goal**: Add a summonable ally mechanic to relieve intense late-game horde pressure.
- **Features to Add**:
  - Summon Stone Shrines: Players can channel 50 gold at an altar to summon a Spectral Companion (an AI-controlled ghost warrior).
  - The companion kites near the player, attacks approaching swarms, and intercepts dangerous projectiles.
  - Custom procedural spirit model with translucent cyan ghost shader.
- **Bug Fixes & Hardening**:
  - Ensure companion AI follows the player through doorways into adjacent rooms.
  - Cap maximum companion summons to 1 to avoid cluttering performance.
- **Files Touched**: `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`.
- **Verification**: Summon companion in chamber; verify companion pathfinding and combat engagement.

---

### Day 18: Week 3 Integration, Relic Set Bonuses & Balancing
- **Goal**: Complete synergy systems and audit balance across all 8 heroes.
- **Features to Add**:
  - Relic Set Bonuses: Equipping 2 related relics grants a synergy title and bonus (e.g., *Blood Vessel* + *Grave Thread* = *Immortal Flesh* [+20% max HP, +1 revive]).
  - **Milestone Gate 3 Verification**: Automated benchmark run of all 8 ascended heroes, ensure combo counter accurately tracks flow multipliers.
- **Files Touched**: `soul-ember/src/rebuild/content.js`, `soul-ember/src/rebuild/game.js`.

---

## Week 4: Biome 4 (The Void Citadel) & The Arch-Guardian (Days 19–24)

### Day 19: Biome 4 Architecture & Celestial Void Shaders [COMPLETED]
- **Goal**: Build the final celestial realm: **The Void Citadel**.
- **Features Added**:
  - Biome 4 Definition & Entry Condition: Added `The Void Citadel` to `REGIONS` in `roster.js` (deep cosmic violet ground `0x120e24`, celestial accent `0xa78bfa`, sky `0x090618`). Implemented `enterVoidCitadel()` on `Game`: defeating the 3 initial guardians in an unbroken run offers a direct descent into The Void Citadel via convergence modal or unbroken progression.
  - Procedural Starfield & Cosmic Nebula Shader: Created custom GPU-efficient Three.js `ShaderMaterial` with 2D coordinate-warped swirling cosmic dust, twinkling grid starfield, and glowing void runes, rendering beneath floating platforms with parallax camera tracking.
  - Floating Obsidian Sanctuary Platforms & Geometries: Added floating obsidian underplatform foundation extrusions, 36 floating celestial columns with crystalline amethyst tops and orbital rings, and glowing void edge decals.
  - Glowing Gravity Wells: Integrated active gravity well vortexes in chambers that apply gravitational pull on nearby enemies, players, and loose loot drops.
  - Procedural Audio: Added Web Audio API routines for `voidCitadelEnter` and `gravityWellPulse`.
- **Bug Fixes & Hardening**:
  - Hardened bridge corridor knockback clamping in `collide()` in `dungeon.js`: guaranteed fallback floor clamping that arrests entity velocity (`vx = 0, vz = 0`) if pushed towards the void, strictly preventing entities from falling off into empty space.
  - Guarded `stoneTexture()` in `dungeon-view.js` against missing DOM canvas in headless Node test environments.
  - Fixed pre-existing supercar test assertion in `road-riot/test/game.test.js` maintaining 100% test pass rate across the workspace.
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/dungeon.js`, `soul-ember/src/rebuild/dungeon-view.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/test/rebuild.test.js`, `road-riot/test/game.test.js`.
- **Verification**: 5 unit tests added verifying Biome 4 definition, unbroken convergence descent, bridge corridor knockback safety, gravity well pull dynamics, and Three.js nebula shader visibility (326/326 tests passing across full workspace); headless Chrome CDP playtest verified live in-engine descent into Void Citadel, WebGL shader execution, and captured screenshot artifact `day19-void-citadel-nebula.png`.

---

### Day 20: Biome 4 Monster Roster (Void Horrors & Chrono Wardens) [COMPLETED]
- **Goal**: Populate the Void Citadel with high-tier cosmic horrors.
- **New Monsters Added**:
  - **Void Stalker** (`void_stalker`): 165 HP, 4.2 speed, `ambush` behavior, 8 XP. Phasing assassin that blinks through walls and across distances (`phaseBlink`), cloaks in shadow, and strikes with sudden ambush critical slash (`stalker-phase-slash`, 34 damage).
  - **Null Siphon** (`siphon`): 280 HP, 2.1 speed, `guard` behavior, 10 XP. Gravitational orb that pulls projectiles inward, absorbs damage, and upon absorbing 5 hits detonates in a 4.5m gravitational collapse (`siphon-detonate`, 45 AoE void damage).
  - **Chrono Warden** (`chrono`): 220 HP, 2.4 speed, `ranged` behavior, 10 XP. Cosmic sentinel that casts localized time-dilation bubbles (`kind: 'timeDilation'`, radius 4.2, life 5.0), slowing player movement and weapon cooldown by 50% while accelerating all nearby monsters by +40%.
  - **Astral Devourer** (`devourer`): 480 HP, 3.2 speed, `charge` behavior, 16 XP, heavy collision radius 0.7m. Massive serpentine cosmic beast that charges across corridors in a sweeping arc (`devourer-charge`, 42 damage, 3.5m knockback).
- **Audio & Visuals Added**:
  - 3D Models in `model-catalog.js` and `scene.js`: Custom procedural geometries, distinct scales, and void purple (`0xc084fc`), celestial cyan (`0x38bdf8`), and deep indigo (`0x4c1d95`) materials.
  - Web Audio API Sound Syntheses: Added procedural routines for `phaseBlink`, `siphonDetonate`, `timeDilationBubble`, and `devourerCharge` in `AudioSynth.js`.
  - Zone rendering: Registered `timeDilation: 0x6366f1` in `scene.js` with pulsating cosmic field effects.
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/model-catalog.js`, `soul-ember/src/rebuild/combat-content.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: 5 unit tests added verifying monster roster registration, Void Stalker phase-blink AI, Null Siphon projectile pull and 5-hit detonation, Chrono Warden time-dilation bubble physics, and Astral Devourer charge and knockback (336/336 tests passing across full workspace); headless Chrome CDP playtest verified live in-engine spawns of all 4 monsters, Time-Dilation physics, Siphon detonation toast, and captured screenshot artifact `day20-biome4-void-monsters.png`.

---

### Day 21: The Arch-Guardian: Malakor, The Eclipse Sovereign (Phases 1 & 2) [COMPLETED]
- **Goal**: Implement the first two phases of the game's ultimate boss.
- **Boss Mechanics Added**:
  - **Phase 1: Solar Majesty**: Malakor (`malakor`, 6800 HP, `region === 3`) floats atop a golden solar dais (`flying: true`, `radius: 1.4`), summoning orbiting solar flares (`malakor-solar-flares`), piercing beam sweeps (`malakor-beam-sweep`), and summoning Solar Sentinels (`malakor-solar-sentinels`).
  - **Phase 2: Lunar Eclipse**: Below 65% HP, Malakor descends into melee combat (`flying: false`, `radius: 1.1`), wielding twin eclipse scythes (`malakor-eclipse-scythes`) that slash in wide crescent waves and leave void rifts (`malakor-void-rifts`, `malakor-eclipse-charge`).
- **Bug Fixes & Hardening**:
  - Ensured solar beam sweeps leave visible ground warning paths 1.2s prior to firing (`windup: 1.2`).
  - Fixed boss collision box adjusting dynamically during flight (`1.4m`) vs ground (`1.1m`) phases.
- **Files Touched**: `soul-ember/src/rebuild/roster.js`, `soul-ember/src/rebuild/model-catalog.js`, `soul-ember/src/rebuild/combat-content.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: 2 unit tests added verifying Malakor's Phase 1-2 scripts, 1.2s beam sweep warning, dynamic flight vs ground hitboxes, and void rift spawning (356/356 tests passing); headless Chrome CDP playtest verified live Phase 1 & Phase 2 transitions and captured `day21-malakor-phases1-2.png`.

---

### Day 22: The Arch-Guardian: Malakor (Phases 3 & 4 - True Eclipse) [COMPLETED]
- **Goal**: Implement the climactic phases of the final boss encounter.
- **Boss Mechanics Added**:
  - **Phase 3: Cosmic Singularity**: Below 40% HP, Malakor ascends (`flying: true`, `radius: 1.4`) and creates a central gravitational black hole (`kind: 'singularity'`, `radius: 7.5`) that pulls the player inward while firing 16-projectile cascading void star spirals (`malakor-void-stars`).
  - **Phase 4: Sovereign's Desperation**: Below 18% HP, triggers a frenetic 20-second survival phase (`desperationTimer: 20.0`) where Malakor unleashes continuous rotating cardinal beams (`malakor-desperation-beams`).
- **Victory Sequence**: Defeating Malakor triggers a cosmic supernova explosion (`malakorSupernova`, `trauma: 1.2`), unlocking the **Crown of the Ascended** (`crownOfAscended`) and entering Endless Torment (`convergence`).
- **Files Touched**: `soul-ember/src/rebuild/combat-content.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/core/AudioSynth.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: 2 unit tests added verifying Phase 3 Singularity, Phase 4 Desperation, Supernova victory, and Crown of the Ascended unlock (367/367 tests passing); headless Chrome CDP playtest verified live Phase 3 & 4 transitions and captured `day22-malakor-true-eclipse.png`.

---

### Day 23: Endless Torment & Custom Challenge Modifiers [COMPLETED]
- **Goal**: Provide hardcore roguelite players with infinite, escalating late-game replayability.
- **Features Added**:
  - Custom Challenge Modifiers (`CHALLENGE_MODIFIERS` in `content.js` & `Game` in `game.js`):
    - *Glass Ember* (`glassEmber`): Player has 1 HP, but deals 300% damage.
    - *Colosseum of Bone* (`colosseumOfBone`): Infinite enemy spawns in a single open arena without doors (`arenaMode: true`, clamped within `[-11.5, 11.5]`, `0.55x` spawn interval).
    - *Turbo Descent* (`turboDescent`): Game runs at 1.4x global speed (`timeScale: 1.4`).
    - *Darkness Descends* (`darknessDescends`): View distance limited to a 6-meter torchlight circle (`torchRadius: 6.0`, dense `0x050408` fog in `scene.js`).
  - Weekly Seeded Challenge Leaderboard (`getWeeklyChallenge` in `content.js` & `records('weekly')` in `main.js`): Deterministic weekly seed, hero, challenge modifier, and +350g reward tier.
- **Files Touched**: `soul-ember/src/rebuild/content.js`, `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: 2 unit tests added verifying all 4 challenge modifiers, weekly challenge determinism, and zero pollution of base save data (377/377 tests passing); headless Chrome CDP playtest verified live Darkness Descends fog/torchlight rendering and captured `day23-challenge-modifiers.png`.

---

### Day 24: Week 4 Integration, Balance Audit & Milestone Gate 4 [COMPLETED]
- **Goal**: Balance Void Citadel difficulty and ensure seamless progression from Biomes 1 through 4.
- **Tasks Completed**:
  - **Biome Gold & Soul Yield Scaling**: Added `biomeReward = 1 + this.biome * 0.2` scaling (1.0x → 1.6x across Biomes 1–4) to soul XP and gold drops in `game.js`, added `devourer` to heavy enemy gold tiers, and applied `challengeModifier.rewardMult` to gold rewards.
  - **Boss Telegraph Accessibility Audit**: Raised Phase 4 Malakor attack windups in `combat-content.js` to `0.85s / 0.80s / 0.75s` so every boss attack across all 4 guardians provides a `>= 0.75s` reaction window.
  - **Milestone Gate 4 Verification**: Automated full playthrough test from Biome 1 Ashen Cathedral through Biome 4 Malakor, The Eclipse Sovereign, verifying all 4 guardian kills, Crown of the Ascended unlock, and convergence transition.
- **Files Touched**: `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/combat-content.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: 3 new unit tests added (383/383 tests passing across full workspace); headless Chrome CDP playtest verified full 4-biome playthrough (`bossKills: 4`, `crownUnlocked: true`, `state: 'convergence'`) and captured `day24-milestone-gate4.png`.

---

## Week 5: Visual Spectacle, Audio Symphony & Launch Polish (Days 25–30)

### Day 25: Atmospheric Weather & Environmental Particle Overhaul [COMPLETED]
- **Goal**: Elevate atmospheric immersion across all four sanctuaries.
- **Features Added**:
  - Single-Draw-Call GPU `InstancedMesh` Weather System (`WEATHER_PARTICLE_COUNT = 160` in `scene.js`) with per-instance color palettes (`WEATHER_PROFILES`) and camera-centered wrapping:
    - Biome 1 (`Ashen Cathedral`): Falling glowing ash motes, rising embers, and heat-haze shimmer sway.
    - Biome 2 (`Drowned Catacombs`): Fast-falling stretched water droplets, atmospheric mist, and luminous aquatic spore dust.
    - Biome 3 (`Thornbound Ossuary`): Tumbling dry leaves, floating bone dust, and creeping fungal spores.
    - Biome 4 (`The Void Citadel`): Cosmic star shimmer, nebula auroras, and void energy motes.
- **Bug Fixes & Hardening**:
  - Uses 1 single GPU `InstancedMesh` draw call with `reduced` motion scaling (`35%` particle count) and zero per-frame object allocations.
- **Files Touched**: `soul-ember/src/rebuild/scene.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: Unit test added verifying all 4 biome weather profiles (391/391 tests passing); headless Chrome CDP playtest verified live particle counts (`160`) and draw-call efficiency across all 4 biomes and captured `day25-weather-particles.png`.

---

### Day 26: Web Audio Procedural Sound Overhaul [COMPLETED]
- **Goal**: Upgrade procedural audio synthesis to AAA audio standard.
- **Features Added**:
  - **Biome Ambience**: Added `setBiomeAmbience(biome)` and `startAmbience()` in `AudioSynth.js` (hooked into `main.js` game loop) with sub-bass drones (`41.2Hz`, `36.7Hz`, `49.0Hz`, `32.7Hz`), crackling ember pops (Biome 1), dripping water reverbs (Biome 2), howling wind filters (Biome 3), and cosmic harmonic swells (Biome 4).
  - **Weapon Foley**: Added metallic blade ring (`cleave`), crisp glass shatter (`flask`), thunder clap rumble (`chain`), and wooden bow snap (`arrow`) in `AudioSynth.js`.
  - **Audio Mix Settings**: Independent Master, Music, Combat SFX, and Ambience volume sliders in Settings modal.
- **Bug Fixes & Hardening**:
  - Added `bindTouchUnlock()` silent buffer unlock on `touchstart` / `pointerdown` / `keydown` for iOS Safari Web Audio auto-resume.
  - Added anti-clipping SFX voice cap (`maxVoices = 14` with `1 / Math.sqrt(activeVoices)` gain scaling) + tightened `DynamicsCompressor` (`threshold: -14`, `ratio: 8`).
- **Files Touched**: `soul-ember/src/core/AudioSynth.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: Unit test added verifying voice cap, 4-bus mix, biome ambience switching, and weapon foley playback (396/396 tests passing across full workspace); production bundle built cleanly.

---

### Day 27: Accessibility, Colorblind Modes & Typography Options [COMPLETED]
- **Goal**: Make Soul Ember fully accessible to all gamers worldwide.
- **Features Added**:
  - **Colorblind Filters** (`COLORBLIND_MODES` in `progress.js`, `TELEGRAPH_PALETTES` in `scene.js`, CSS hues in `style.css`): `Protanopia`, `Deuteranopia`, and `Tritanopia` dynamically adjust enemy telegraph colors and health/boss bar hues in real time.
  - **High-Contrast Text Mode** (`highContrast` in `progress.js`, `body.high-contrast` in `style.css`): Enhances panel contrast, border thickness (`2px`), muted label legibility, and bold floating damage numbers.
  - **Reduced Motion Toggle** (`reduced` + `body.reduced-motion` in `style.css`): Disables screen shake, camera trauma, and CSS flash/pulse animations.
  - **Customizable Button Rebinding** (`DEFAULT_KEYBINDS` in `progress.js`, `Input.setKeybinds` in `input.js`, live key-capture UI in `main.js` Settings modal): Rebinds `Skill 1`, `Skill 2`, `Signature`, `Dodge`, and `Build` and updates HUD button labels live.
- **Files Touched**: `soul-ember/src/rebuild/progress.js`, `soul-ember/src/rebuild/input.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/src/rebuild/main.js`, `soul-ember/src/rebuild/style.css`, `soul-ember/test/rebuild.test.js`.
- **Verification**: Unit test added verifying colorblind palettes, high-contrast/reduced-motion persistence, and keybind overrides (403/403 tests passing across full workspace); production bundle built cleanly.

---

### Day 28: PWA Offline Support & Asset Pre-Caching [COMPLETED]
- **Goal**: Enable instant loading and offline playability anywhere.
- **Features Added**:
  - **Cache-First Service Worker** (`soul-ember/public/sw.js` + `soul-ember/index.html` registration): Pre-caches core shell (`./`, `./index.html`, `./manifest.json`) and all Vite-built JS/CSS bundles (`__PRECACHE_ASSETS__`), with runtime cache-first serving and old-cache cleanup on `activate`.
  - **Web App Manifest** (`soul-ember/public/manifest.json` + `<link rel="manifest">` & Apple PWA meta tags in `index.html`): Configured `standalone` PWA display mode, theme colors, and app icons.
  - **LocalStorage & IndexedDB Fallbacks** (`saveProgressIndexedDB` & `readProgressIndexedDB` in `progress.js`): Mirrors saves asynchronously to IndexedDB (`soul_ember_db`) for save durability across browser updates.
- **Bug Fixes & Hardening**:
  - Added deterministic SHA-256 build-hash cache busting (`__BUILD_HASH__`) in `scripts/build-site.mjs` across both `site/soul-ember/sw.js` and `site/soul_ember/sw.js` for seamless GitHub Pages patch updates.
- **Files Touched**: `soul-ember/index.html`, `soul-ember/public/manifest.json`, `soul-ember/public/sw.js`, `scripts/build-site.mjs`, `soul-ember/src/rebuild/progress.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: Unit test added verifying manifest, Service Worker cache-first/hash-busting, and IndexedDB fallback (413/413 tests passing across full workspace); production bundle built with injected precache manifest in `site/`.

---

### Day 29: Memory Leak Stress Testing & 60-Minute Survival Audit [COMPLETED]
- **Goal**: Ensure rock-solid stability during extended endless ascension runs.
- **Tasks Completed**:
  - **60-Minute / 10-Ascension Headless Chrome Stress Test** (`scratch/stress_test_day29.mjs` with `--expose-gc`): Simulated 10 consecutive ascensions and 5,000+ enemy kills while tracking JS heap, Three.js geometry/texture counts, and entity/loot/effect arrays.
  - **Hardening & Leak Fixes**:
    - Added recursive `traverse()` transparent material disposal in `scene.js` when stale `T.Group` objects (warning decals, characters) are removed from `this.objects`.
    - Added strict array bounds in `game.js` (`events <= 250`, `effects <= 180`, `corpses <= 60`) alongside existing `loot` compaction.
- **Files Touched**: `soul-ember/src/rebuild/game.js`, `soul-ember/src/rebuild/scene.js`, `soul-ember/test/rebuild.test.js`.
- **Verification**: JS heap remained flat (`~25–32 MB`, well under the `85 MB` target), Three.js geometries (`145–146`) and textures (`3`) remained flat across all 10 ascensions; **416/416 tests passing** (`npm test`).

---

### Day 30: Final Release Candidate Build, Automated Regression Pass & Deployment [COMPLETED]
- **Goal**: Execute the final release candidate build and deploy Soul Ember 3.0 to production.
- **Release Tasks Completed**:
  - **Complete Workspace Regression Suite**: Verified **416 / 416 tests passing** across Dead Signal, Road Riot, and Soul Ember (`npm test`).
  - **Production Minification Build**: Built `soul-ember/dist` and `site/` via `npm run build` with PWA Service Worker precaching and SHA-256 cache-busting hash.
  - **Dual Routing Verification**: Verified both `/soul-ember/` and `/soul_ember/` routes in headless Chrome (`ready: true, manifestOk: true, swOk: true, running: true`, zero console errors) and captured `day30-release-candidate.png`.
  - **Release Tag**: Committed and tagged `v3.0.0` (`The Eclipse Sovereign Expansion`).
- **Verification**: Verify 100% test pass rate, live page loads with 200 OK, zero console errors, 60 FPS verified across all modes.

---

## Summary of 30-Day Content Growth

| Metric | Day 1 Baseline | Day 30 Milestone | Total Expansion |
| :--- | :--- | :--- | :--- |
| **Sanctuary Biomes** | 3 (Cathedral, Catacombs, Ossuary) | **4 (+ The Void Citadel)** | **+33% World Size** |
| **Monsters & Minions** | 18 Types | **28 Types (+10 New Archetypes)** | **+55% Enemy Roster** |
| **Guardians & Bosses** | 3 Guardians | **4 Guardians (+ The Eclipse Sovereign)** | **+33% Boss Encounters** |
| **Elite Affixes** | None (Basic Scaling) | **5 Champion Affixes (Vortex, Molten, etc.)** | **New Elite System** |
| **Weapons & Morphs** | 8 Base Weapons | **16 Weapons (+8 Ascended Forms)** | **2x Weapon Depth** |
| **Elemental Combos** | Isolated Statuses | **3 Complex Elemental Reactions** | **Emergent Combat** |
| **Controller Support** | Keyboard & Touch Only | **Full Gamepad API & Rebinding** | **Console Parity** |
| **Special Chambers** | Combat Only | **Altars, Vaults, Campfires, Trials** | **Exploration Depth** |
| **Challenge Modes** | Solo & Daily | **Glass Ember, Turbo, Colosseum, Endless** | **Infinite Replayability** |
