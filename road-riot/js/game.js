// Road Riot 3D - Flagship Game Engine & State Controller
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { audio } from './audio.js';
import { WorldManager } from './world.js';
import {
  detectDefaultQualityTier,
  getTierConfig,
  normalizeQualityTier
} from './perfConfig.js';
import {
  PlayerCar,
  VEHICLE_ROSTER,
  calculateDynoCurveData,
  SHOWROOM_CAMERA_PRESETS,
  buildShowroomTurntableMesh
} from './player.js';
import {
  TrafficManager,
  updateEvasionTracking,
  calculateVehicleLod,
  buildLowPolyVehicleMesh
} from './traffic.js';
import { progression, ACHIEVEMENTS } from './progression.js';
import { escapeHtml, buildSocialShareCopy, shareOrDownloadRaceCard } from './shareCard.js';
import { NPCCar } from './npcCar.js';
import { PedestrianManager } from './pedestrians.js';
import { loadJSON } from './utils/loadJSON.js';
import { TouchInputTracker, normalizeGamepadState, HapticController } from './input.js';

export {
  SHOWROOM_CAMERA_PRESETS,
  buildShowroomTurntableMesh,
  calculateVehicleLod,
  buildLowPolyVehicleMesh,
  audio
};

class RoadRiotGame {
  constructor() {
    this.canvas = document.querySelector('#game-canvas');
    this.audio = audio;
    this.mobileDevice = matchMedia('(max-width: 768px), (pointer: coarse)').matches;

    this.isMobileDevice = typeof window !== 'undefined' && (
      window.matchMedia('(max-width: 768px)').matches ||
      window.matchMedia('(pointer: coarse)').matches ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
    );

    // Hardware-aware initial tier: Potato on mobile/weak iGPU/low cores, Mid on desktop
    let savedManualTier = null;
    try {
      if (typeof localStorage !== 'undefined') savedManualTier = localStorage.getItem('rr_quality_manual');
    } catch (e) {}
    const initialQuality = savedManualTier ? normalizeQualityTier(savedManualTier) : detectDefaultQualityTier(null);
    this.tierConfig = getTierConfig(initialQuality);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: Boolean(this.tierConfig.antialias),
      powerPreference: 'high-performance',
      precision: this.tierConfig.precision || 'mediump'
    });

    // Re-check GPU renderer string when user hasn't picked a manual tier
    if (!savedManualTier) {
      const detected = detectDefaultQualityTier(this.renderer);
      if (detected !== this.tierConfig.id) {
        this.tierConfig = getTierConfig(detected);
      }
    }
    this.currentDpr = Math.max(this.tierConfig.minDpr || 0.65, Math.min(window.devicePixelRatio || 1, this.tierConfig.maxDpr || 1.0));
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = Boolean(this.tierConfig.shadowMap);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = this.tierConfig.toneMapping ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.25;

    // Audio lite mode on Potato PC
    audio.liteAudio = (this.tierConfig.audioProfile === 'lite');

    // Graceful WebGL Context Lost recovery
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      console.warn('[Road Riot] WebGL context lost. Pausing to prevent tab crash.');
    }, false);
    this.canvas.addEventListener('webglcontextrestored', () => {
      console.info('[Road Riot] WebGL context restored.');
    }, false);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x0c1322, this.tierConfig.fogNear || 95, this.tierConfig.fogFar || 280);

    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, this.tierConfig.cameraFar || 300);
    this.defaultCamPos = new THREE.Vector3(0, 3.8, 1.2);
    this.introCamPos = new THREE.Vector3(-4.2, 2.8, -13);
    this.scratchVec = new THREE.Vector3();
    this.camera.position.set(-0.5, 1.85, -3.2);
    this.camera.lookAt(-0.5, 0.75, -8);

    // State Machine: 'MENU', 'COUNTDOWN', 'RUNNING', 'PAUSED', 'GAMEOVER', 'GARAGE'
    this.state = 'MENU';
    this.distance = 0;
    this.score = 0;
    this.multiplier = 1;
    this.multiplierTimer = 0;
    this.isFever = false;
    this.camShake = 0;
    this.keys = new Set();
    this.mouseTargetX = 0;
    this.countdownStep = 3;
    this.countdownTimer = 0;

    // Game Mode & Biome
    this.gameMode = 'ENDLESS'; // 'ENDLESS' | 'SPRINT' | 'TIME_ATTACK'
    this.sprintTargetDistance = 3000;
    this.rivalCars = [];
    this.racePosition = 1;
    this.currentBiome = 'midnight';

    // Day 17: Time Attack & Ghost Telemetry State
    this.timeAttackCourseLength = 2000; // 2000m Sprint or 5000m Grand Course
    this.timeAttackElapsed = 0.0;
    this.ghostRecordTimer = 0.0;
    this.recordedGhostSamples = [];
    this.activeGhostData = null;
    this.ghostCarMesh = null;
    this.currentRunSectorSplits = {};
    this.nextSectorMarker = 500;
    this.liveDeltaVsGhost = 0.0;

    // Day 18: Highway Patrol Interceptor Mode State
    this.interceptorTimer = 180.0; // 3-minute mission time limit
    this.interceptorTakedowns = 0;
    this.interceptorSuspects = [];
    this.spikeStrips = [];
    this.spikeStripsAvailable = 2;
    this.spikeCooldown = 0.0;
    this.sirenActive = true;
    this.policeLightbarGroup = null;
    this.timeDilation = 1.0;
    this.slowMoTimer = 0.0;

    // Day 19: Elimination Survival Mode State
    this.eliminationTimer = 30.0;
    this.eliminationRound = 1;
    this.eliminationRivals = [];
    this.eliminationPowerups = [];
    this.eliminationNextPowerupDist = 120;
    this.eliminationLastTickSecond = 30;
    this.activeShield = false;
    this.shieldMesh = null;
    this.empActiveTimer = 0.0;
    this.playerEliminated = false;

    // 3D Turntable Drag Rotation (Default hero 3/4 pose facing player)
    this.turntableAngle = 2.45;
    this.isDraggingTurntable = false;
    this.lastDragX = 0;

    // Day 13: 3D Showroom Camera Presets State
    this.activeCameraPreset = 'front_three_quarter';
    this.cameraTargetPos = new THREE.Vector3(-1.4 + 2.4, 0.19 + 1.6, -8 + 4.8);
    this.cameraTargetLook = new THREE.Vector3(-1.4, 0.19 + 0.65, -8);
    this.cameraCurrentLook = new THREE.Vector3(-1.4, 0.19 + 0.65, -8);

    // Asset Preloader & Telemetry State (Day 14: Draco & KTX2 Texture Streaming)
    this.preloaderTelemetry = {
      loaded: 0,
      total: 25,
      progressPct: 0,
      complete: false,
      activeUrl: ''
    };

    // Centralized THREE.LoadingManager driving the Asset Preloader UI
    this.loadingManager = new THREE.LoadingManager();
    this.loadingManager.onProgress = (url, itemsLoaded, itemsTotal) => {
      const pct = Math.min(100, Math.round((itemsLoaded / itemsTotal) * 100));
      this.preloaderTelemetry.loaded = itemsLoaded;
      this.preloaderTelemetry.total = itemsTotal;
      this.preloaderTelemetry.progressPct = pct;
      this.preloaderTelemetry.activeUrl = url;

      if (this.ui?.preloaderBar) {
        this.ui.preloaderBar.style.width = `${pct}%`;
      }
      if (this.ui?.preloaderPct) {
        this.ui.preloaderPct.textContent = `${pct}%`;
      }
      if (this.ui?.preloaderStatus) {
        const name = (url.split('/').pop() || 'asset').replace('.glb', '');
        this.ui.preloaderStatus.textContent = `STREAMING: ${name.toUpperCase()} (${itemsLoaded}/${itemsTotal})`;
      }
    };

    this.loadingManager.onLoad = () => {
      this._dismissPreloader('STREAMING COMPLETE • ASSETS MOUNTED');
    };
    this.loadingManager.onError = (url) => {
      console.warn('[Road Riot] Asset failed to load (using procedural fallback):', url);
    };

    // Assets Prototypes & Local Draco Loader (cross-version unpkg KTX2 transcoder REMOVED!)
    this.assetPrototypes = {};
    this._loadedUrls = new Map();
    this._inFlightUrls = new Map();
    this.gltfLoader = new GLTFLoader(this.loadingManager);
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('./assets/draco/');
    this.gltfLoader.setDRACOLoader(dracoLoader);
    this.ktx2Loader = null;

    // Subsystems initialized with active performance tier
    this.world = new WorldManager(this.scene, this.renderer, this.tierConfig.id);
    this.traffic = new TrafficManager(this.scene, this.assetPrototypes, this.tierConfig.id);
    this.player = new PlayerCar(this.scene, this.assetPrototypes, this.tierConfig.id);
    this.initPostProcessing();

    // Wandering Pedestrian Manager (0 on Potato, shared/zero-light/zero-shadow on Mid/High)
    this.pedestrianManager = new PedestrianManager(this.scene, this.tierConfig);
    this.pedestrianManager.setVisible(false); // Hidden in Menu/Garage Showroom

    // Lightweight NPC Traffic Loop Cars (disabled on Potato, hidden in Menu/Garage Showroom)
    this.npcCars = [];
    if (this.tierConfig.id !== 'potato') {
      const npcLoopPoints = [
        new THREE.Vector3(-6, 0, -15),
        new THREE.Vector3(-6, 0, -180),
        new THREE.Vector3(0, 0, -250),
        new THREE.Vector3(6, 0, -180),
        new THREE.Vector3(6, 0, -15),
        new THREE.Vector3(0, 0, 0)
      ];
      const npc1 = new NPCCar(this.scene, npcLoopPoints, 0x00d9ff, 19, this.tierConfig);
      const npc2 = new NPCCar(this.scene, npcLoopPoints, 0xff2a85, 23, this.tierConfig);
      npc1.setVisible(false);
      npc2.setVisible(false);
      this.npcCars.push(npc1, npc2);
    }

    // HUD throttling & FPS governor state
    this._hudAccum = 0;
    this._hudCache = {};
    this._radarBlipPools = { left: [], center: [], right: [] };
    this._fpsAccumTime = 0;
    this._fpsFrameCount = 0;
    this._fpsSlowStreak = 0;
    this._speedLinesWasActive = false;

    // Pure Racing Speed Checkpoint Milestones
    this.checkpointDistance = 380;
    this.checkpointInterval = 850;
    this.isDynoTesting = false;

    // 3D Turntable Showcase Platform
    this.turntableMesh = this.buildTurntableMesh();
    this.scene.add(this.turntableMesh);
    this.turntableMesh.visible = true;
    this.turntableMesh.position.set(-0.5, 0, -8);
    this.player.mesh.position.set(-0.5, 0.19, -8);
    this.player.x = -0.5;

    // Supercar roster & menu 3D interactive controls
    this.garageVehicleList = Object.keys(VEHICLE_ROSTER);
    const selCar = progression.data.selectedVehicle || 'apex';
    this.garageIndex = Math.max(0, this.garageVehicleList.indexOf(selCar));
    this.menuVehicleIndex = this.garageIndex;
    this.mouseMenuX = 0;
    this.mouseMenuY = 0;
    this.isDraggingMenuTurntable = false;
    this.lastGear = 1;
    this.keyboardDownKeys = new Set();
    this.touchTracker = new TouchInputTracker();
    this.haptics = new HapticController();
    this.gamepadPrevButtons = { pause: false, emp: false };
    this._wasDrifting = false;
    this._lastGamepadState = null;

    // New Mechanisms State: Heat Level, Slipstream Drafting, Apex Flow, Speed Trap
    this.heatLevel = 0;
    this.heatTimer = 0;
    this.draftCharge = 0;
    this.isDrafting = false;
    this.apexFlowTimer = 0;
    this.nearMissChain = 0;
    this.nearMissChainTimer = 0;
    this.nextSpeedTrapDistance = 450;
    this.policeActive = false;
    this.evasionTimer = 0;
    this.minPoliceDist = 999;
    this.empCooldown = 0;

    // Bind UI & Inputs
    this.cacheDomElements();
    this.bindShopEvents();
    this.bindEvents();
    this.applySavedSettings();
    this.updateMenuVehicleDisplay();
    this.loadAssets();
    this.checkUrlChallenge();
    this.initSpeedLines();
    this.initGhostCar();

    // Start render loop
    this.lastTime = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  cacheDomElements() {
    this.ui = {
      hud: document.querySelector('#hud'),
      distance: document.querySelector('#hud-distance'),
      score: document.querySelector('#hud-score'),
      multiplier: document.querySelector('#hud-multiplier'),
      coins: document.querySelector('#hud-coins'),
      hullBar: document.querySelector('#hud-hull-fill'),
      hullBox: document.querySelector('#hud-hull-box'),
      speedNum: document.querySelector('#hud-speed'),
      speedMph: document.querySelector('#hud-mph'),
      speedBar: document.querySelector('#hud-speed-fill'),
      gearBadge: document.querySelector('#hud-gear'),
      shiftLeds: document.querySelectorAll('#hud-shift-lights .shift-led'),
      rpmNum: document.querySelector('#hud-rpm'),
      rpmBar: document.querySelector('#hud-rpm-fill'),
      nitroBar: document.querySelector('#hud-nitro-fill'),
      nitroTrack: document.querySelector('#hud-nitro-track'),
      nitroTag: document.querySelector('#nitro-status-tag'),
      announcer: document.querySelector('#announcer-zone'),
      floatingScores: document.querySelector('#floating-scores-layer'),
      countdownOverlay: document.querySelector('#countdown-overlay'),
      countdownText: document.querySelector('#countdown-text'),

      // Radar & Checkpoint Progress
      radarProgress: document.querySelector('#radar-progress'),
      radarPinPlayer: document.querySelector('#radar-pin-player'),
      radarPinBeacon: document.querySelector('#radar-pin-beacon'),
      checkpointFill: document.querySelector('#hud-checkpoint-fill'),
      checkpointRem: document.querySelector('#hud-checkpoint-rem'),
      spatialRadar: document.querySelector('#highway-spatial-radar'),
      blipsLeft: document.querySelector('#blips-lane-left'),
      blipsCenter: document.querySelector('#blips-lane-center'),
      blipsRight: document.querySelector('#blips-lane-right'),
      spatialPlayerMarker: document.querySelector('#spatial-player-marker'),
      proximityAlert: document.querySelector('#hud-proximity-alert'),
      proximityText: document.querySelector('#hud-proximity-text'),
      rampCue: document.querySelector('#hud-ramp-cue'),

      // New Gameplay Telemetry & Mechanisms
      heatStars: document.querySelectorAll('.heat-star'),
      evasionBar: document.querySelector('#hud-evasion-bar'),
      evasionFill: document.querySelector('#hud-evasion-fill'),
      evasionText: document.querySelector('#hud-evasion-text'),
      draftingContainer: document.querySelector('#hud-drafting-container'),
      draftingFill: document.querySelector('#hud-drafting-fill'),
      draftingPct: document.querySelector('#hud-drafting-pct'),
      draftingHint: document.querySelector('#hud-drafting-slingshot-hint'),
      speedTrapFlash: document.querySelector('#hud-speed-trap-flash'),
      apexFlowOverlay: document.querySelector('#hud-apex-flow-overlay'),
      empBtn: document.querySelector('#hud-emp-btn'),
      hudGamepadBadge: document.querySelector('#hud-gamepad-badge'),
      mobileControls: document.querySelector('#mobile-controls'),
      touchJoystickZone: document.querySelector('#touch-joystick-zone'),
      virtualJoystickBase: document.querySelector('#virtual-joystick-base'),
      virtualJoystickKnob: document.querySelector('#virtual-joystick-knob'),

      // Screen Overlays
      overlayDamage: document.querySelector('#overlay-damage'),
      overlayWarp: document.querySelector('#overlay-warp'),
      overlayShield: document.querySelector('#overlay-shield'),
      overlayRedAlert: document.querySelector('#overlay-red-alert'),

      // Modals & Navigation
      menuModal: document.querySelector('#menu-modal'),
      menuEquippedCar: document.querySelector('#menu-equipped-car'),
      menuCoins: document.querySelector('#menu-coins'),
      startBtn: document.querySelector('#start-btn'),
      garageBtn: document.querySelector('#garage-btn'),
      shopBtn: document.querySelector('#shop-btn'),
      menuSettingsBtn: document.querySelector('#menu-settings-btn'),
      menuView3dBtn: document.querySelector('#menu-view-3d-btn'),
      menuPrevCarBtn: document.querySelector('#menu-prev-car-btn'),
      menuNextCarBtn: document.querySelector('#menu-next-car-btn'),
      menuCarTierBadge: document.querySelector('#menu-car-tier-badge'),
      menuCarThumb: document.querySelector('#menu-car-thumb'),
      menuStatSpeed: document.querySelector('#menu-stat-speed'),
      menuStatAccel: document.querySelector('#menu-stat-accel'),
      menuStatHandling: document.querySelector('#menu-stat-handling'),
      menuStatNitro: document.querySelector('#menu-stat-nitro'),
      menuStatArmor: document.querySelector('#menu-stat-armor'),
      menuValSpeed: document.querySelector('#menu-val-speed'),
      menuValAccel: document.querySelector('#menu-val-accel'),
      menuValHandling: document.querySelector('#menu-val-handling'),
      menuValNitro: document.querySelector('#menu-val-nitro'),
      menuValArmor: document.querySelector('#menu-val-armor'),
      pauseBtn: document.querySelector('#pause-btn'),
      settingsBtn: document.querySelector('#settings-btn'),
      audioBtn: document.querySelector('#audio-btn'),
      networkBtn: document.querySelector('#network-btn'),

      // Garage
      garageModal: document.querySelector('#garage-modal'),
      garageCloseBtn: document.querySelector('#garage-close-btn'),
      garageRaceNowBtn: document.querySelector('#garage-race-now-btn'),
      garageCarChips: document.querySelector('#garage-car-chips'),
      garageCarPrice: document.querySelector('#garage-car-price'),
      garageCarTitle: document.querySelector('#garage-car-title'),
      garageCarTier: document.querySelector('#garage-car-tier'),
      garageCarDesc: document.querySelector('#garage-car-desc'),
      garagePrevBtn: document.querySelector('#garage-prev-btn'),
      garageNextBtn: document.querySelector('#garage-next-btn'),
      garageBuyBtn: document.querySelector('#garage-buy-btn'),
      garageCoins: document.querySelector('#garage-coins'),
      garageStatsList: document.querySelector('#garage-stats-list'),
      tabCarsBtn: document.querySelector('#tab-cars-btn'),
      tabAchievementsBtn: document.querySelector('#tab-achievements-btn'),
      tabViewCarBtn: document.querySelector('#tab-view-car-btn'),
      garageTuningPanel: document.querySelector('#garage-tuning-panel'),
      garageViewCars: document.querySelector('#garage-view-cars'),
      garageViewAchievements: document.querySelector('#garage-view-achievements'),
      achievementsContainer: document.querySelector('#achievements-container'),
      paintSwatches: document.querySelectorAll('.paint-swatch'),
      paintFinishBtns: document.querySelectorAll('.paint-finish-btn'),
      liveryDecalBtns: document.querySelectorAll('.livery-decal-btn'),
      glowSwatches: document.querySelectorAll('.glow-swatch'),
      glowModeBtns: document.querySelectorAll('.glow-mode-btn'),
      garageSubtabBtns: document.querySelectorAll('.garage-subtab-btn'),
      garageSubtabTuning: document.querySelector('#garage-subtab-tuning'),
      garageSubtabCustomize: document.querySelector('#garage-subtab-customize'),
      garageSubtabCareer: document.querySelector('#garage-subtab-career'),
      garageCareerList: document.querySelector('#garage-career-list'),

      // Settings Modal
      settingsModal: document.querySelector('#settings-modal'),
      settingsCloseBtn: document.querySelector('#settings-close-btn'),
      sliderVolMaster: document.querySelector('#slider-vol-master'),
      sliderVolEngine: document.querySelector('#slider-vol-engine'),
      sliderVolSfx: document.querySelector('#slider-vol-sfx'),
      sliderVolMusic: document.querySelector('#slider-vol-music'),
      sliderSensitivity: document.querySelector('#slider-sensitivity'),
      toggleTouchMode: document.querySelector('#toggle-touch-mode'),
      toggleHaptics: document.querySelector('#toggle-haptics'),
      toggleMouseSteer: document.querySelector('#toggle-mouse-steer'),
      toggleGamepadRumble: document.querySelector('#toggle-gamepad-rumble'),
      qualityBtns: document.querySelectorAll('.quality-btn'),
      toggleSpeedUnit: document.querySelector('#toggle-speed-unit'),
      selectRadarPos: document.querySelector('#select-radar-pos'),
      toggleCockpitHud: document.querySelector('#toggle-cockpit-hud'),
      selectColorblindMode: document.querySelector('#select-colorblind-mode'),
      sliderScreenShake: document.querySelector('#slider-screen-shake'),
      toggleMotionBlur: document.querySelector('#toggle-motion-blur'),
      btnCloudSyncNow: document.querySelector('#btn-cloud-sync-now'),

      // Pause Modal
      pauseModal: document.querySelector('#pause-modal'),
      pauseResumeBtn: document.querySelector('#pause-resume-btn'),
      pauseRestartBtn: document.querySelector('#pause-restart-btn'),
      pauseSettingsBtn: document.querySelector('#pause-settings-btn'),

      // Game Over Screen
      gameoverModal: document.querySelector('#gameover-modal'),
      gameoverStatusEyebrow: document.querySelector('#gameover-status-eyebrow'),
      gameoverStatusTitle: document.querySelector('#gameover-status-title'),
      restartBtn: document.querySelector('#restart-btn'),
      gameoverGarageBtn: document.querySelector('#gameover-garage-btn'),
      runDist: document.querySelector('#run-distance'),
      runScore: document.querySelector('#run-score'),
      runSpeed: document.querySelector('#run-speed'),
      runNearMiss: document.querySelector('#run-nearmiss'),
      runRank: document.querySelector('#run-rank'),
      runCoinsAwarded: document.querySelector('#run-coins-awarded'),
      gameoverCareerBreakdown: document.querySelector('#gameover-career-breakdown'),
      hudGarageBtn: document.querySelector('#hud-garage-btn'),
      racePosBox: document.querySelector('#hud-race-pos-box'),
      racePosNum: document.querySelector('#hud-race-pos'),
      modeEndlessBtn: document.querySelector('#mode-endless-btn'),
      modeSprintBtn: document.querySelector('#mode-sprint-btn'),
      modeTimeAttackBtn: document.querySelector('#mode-timeattack-btn'),
      cardTimeAttack: document.querySelector('#mode-card-timeattack'),
      timeattackCourse2000: document.querySelector('#timeattack-course-2000'),
      timeattackCourse5000: document.querySelector('#timeattack-course-5000'),
      timeattackPbDisplay: document.querySelector('#timeattack-pb-display'),
      timeattackBox: document.querySelector('#hud-timeattack-box'),
      timeattackTimer: document.querySelector('#hud-timeattack-timer'),
      deltaSplitBox: document.querySelector('#hud-delta-split-box'),
      deltaSplit: document.querySelector('#hud-delta-split'),
      interceptorBox: document.querySelector('#hud-interceptor-box'),
      interceptorTimer: document.querySelector('#hud-interceptor-timer'),
      suspectTrackerBox: document.querySelector('#hud-suspect-tracker-box'),
      suspectsCount: document.querySelector('#hud-suspects-count'),
      suspectTracker: document.querySelector('#hud-suspect-tracker'),
      suspectHpBar: document.querySelector('#hud-suspect-hp-bar'),
      policeTacticalBox: document.querySelector('#hud-police-tactical-box'),
      spikesBtn: document.querySelector('#hud-spikes-btn'),
      sirenBtn: document.querySelector('#hud-siren-btn'),
      cardInterceptor: document.querySelector('#mode-card-interceptor'),
      modeInterceptorBtn: document.querySelector('#mode-interceptor-btn'),

      // Day 19: Elimination Survival HUD & Mode Card
      cardElimination: document.querySelector('#mode-card-elimination'),
      modeEliminationBtn: document.querySelector('#mode-elimination-btn'),
      eliminationBox: document.querySelector('#hud-elimination-box'),
      eliminationTimer: document.querySelector('#hud-elimination-timer'),
      eliminationSurvivors: document.querySelector('#hud-elimination-survivors'),
      eliminationRank: document.querySelector('#hud-elimination-rank'),
      eliminationDanger: document.querySelector('#hud-elimination-danger'),
      eliminationPowerupBox: document.querySelector('#hud-elimination-powerup-box'),
      buffShield: document.querySelector('#hud-buff-shield'),
      buffEmp: document.querySelector('#hud-buff-emp'),
      biomeBtns: document.querySelectorAll('.biome-btn'),
      runDriftPts: document.querySelector('#run-drift-pts'),
      runRampsJumped: document.querySelector('#run-ramps-jumped'),
      runDamageTaken: document.querySelector('#run-damage-taken'),

      // Checkpoint HUD
      checkpointBanner: document.querySelector('#hud-checkpoint-banner'),
      garageDynoBtn: document.querySelector('#garage-dyno-btn'),

      // Day 13: 3D Showroom & Interactive Garage UI Elements
      camPresetBtns: document.querySelectorAll('.cam-preset-btn'),
      garageDoorsBtn: document.querySelector('#garage-doors-btn'),
      garageBonnetBtn: document.querySelector('#garage-bonnet-btn'),
      garageDynoCanvas: document.querySelector('#garage-dyno-canvas'),
      dynoLiveRpm: document.querySelector('#dyno-live-rpm'),
      dynoValHp: document.querySelector('#dyno-val-hp'),
      dynoRpmHp: document.querySelector('#dyno-rpm-hp'),
      dynoValTorque: document.querySelector('#dyno-val-torque'),
      dynoRpmTorque: document.querySelector('#dyno-rpm-torque'),

      // Day 14: Asset Preloader Screen UI Elements
      preloaderOverlay: document.querySelector('#asset-preloader'),
      preloaderBar: document.querySelector('#preloader-progress-bar'),
      preloaderPct: document.querySelector('#preloader-pct-text'),
      preloaderStatus: document.querySelector('#preloader-status-text'),

      // Network Modal
      networkModal: document.querySelector('#network-modal'),
      networkCloseBtn: document.querySelector('#network-close-btn'),

      // Public Launch: Onboarding, Rival Challenge, PWA & Viral Share UI
      firstRunHint: document.querySelector('#first-run-hint'),
      mobileInterceptorCluster: document.querySelector('#mobile-interceptor-cluster'),
      challengeBanner: document.querySelector('#challenge-banner'),
      challengeBannerText: document.querySelector('#challenge-banner-text'),
      challengeAcceptBtn: document.querySelector('#challenge-accept-btn'),
      installPwaBtn: document.querySelector('#install-pwa-btn'),
      menuCustomizeToggle: document.querySelector('#menu-customize-toggle'),
      runPbDelta: document.querySelector('#run-pb-delta'),
      driverHandleInput: document.querySelector('#driver-handle-input'),
      shareCardBtn: document.querySelector('#share-card-btn'),
      challengeFriendBtn: document.querySelector('#challenge-friend-btn'),
      shareWhatsappBtn: document.querySelector('#share-whatsapp-btn'),
      shareXBtn: document.querySelector('#share-x-btn')
    };
  }

  getPreloaderTelemetry() {
    return { ...this.preloaderTelemetry };
  }

  getTrafficLodTelemetry() {
    return this.traffic ? this.traffic.getLodTelemetry() : null;
  }

  getAudioAcousticTelemetry() {
    return audio.getAudioAcousticTelemetry ? audio.getAudioAcousticTelemetry() : null;
  }

  getSpatialAcousticsTelemetry() {
    return audio.getSpatialAcousticsTelemetry ? audio.getSpatialAcousticsTelemetry() : null;
  }

  // Day 17: Time Attack & Ghost Car Holographic Visualization
  initGhostCar() {
    if (this.ghostCarMesh || !this.scene) return;
    try {
      const ghostGroup = new THREE.Group();
      ghostGroup.name = 'GhostCar';

      const ghostMat = new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });

      const ghostChassis = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.65, 4.4),
        ghostMat
      );
      ghostChassis.position.y = 0.35;
      ghostGroup.add(ghostChassis);

      const ghostCabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.52, 2.2),
        ghostMat
      );
      ghostCabin.position.set(0, 0.82, -0.2);
      ghostGroup.add(ghostCabin);

      const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.35, 16);
      wheelGeo.rotateZ(Math.PI / 2);
      const wheelPositions = [
        [-1.05, 0.38, 1.3],
        [1.05, 0.38, 1.3],
        [-1.05, 0.38, -1.3],
        [1.05, 0.38, -1.3]
      ];
      wheelPositions.forEach(pos => {
        const w = new THREE.Mesh(wheelGeo, ghostMat);
        w.position.set(...pos);
        ghostGroup.add(w);
      });

      ghostGroup.userData.ghostMaterial = ghostMat;
      ghostGroup.visible = false;
      this.scene.add(ghostGroup);
      this.ghostCarMesh = ghostGroup;
    } catch (e) {}
  }

  selectTimeAttack(courseLength = 2000) {
    this.gameMode = 'TIME_ATTACK';
    this.timeAttackCourseLength = courseLength;
    if (this.ui.modeTimeAttackBtn) {
      this.ui.modeTimeAttackBtn.classList.add('active');
      this.ui.modeTimeAttackBtn.textContent = 'SELECTED • TIME ATTACK';
    }
    if (this.ui.modeEndlessBtn) {
      this.ui.modeEndlessBtn.classList.remove('active');
      this.ui.modeEndlessBtn.textContent = 'SELECT ENDLESS';
    }
    if (this.ui.modeSprintBtn) {
      this.ui.modeSprintBtn.classList.remove('active');
      this.ui.modeSprintBtn.textContent = 'SELECT SPRINT';
    }
    if (this.ui.cardTimeAttack) {
      this.ui.cardTimeAttack.style.borderColor = '#00f0ff';
    }
    if (this.ui.cardSprint) {
      this.ui.cardSprint.style.borderColor = 'rgba(0, 217, 255, 0.25)';
    }
    const cardEndless = document.querySelector('#mode-card-endless');
    if (cardEndless) cardEndless.style.borderColor = 'rgba(0, 217, 255, 0.25)';

    if (courseLength === 2000) {
      this.ui.timeattackCourse2000?.classList.add('active');
      this.ui.timeattackCourse5000?.classList.remove('active');
      if (this.ui.timeattackCourse2000) {
        this.ui.timeattackCourse2000.style.background = '#00f0ff';
        this.ui.timeattackCourse2000.style.color = '#000';
      }
      if (this.ui.timeattackCourse5000) {
        this.ui.timeattackCourse5000.style.background = 'rgba(255, 255, 255, 0.08)';
        this.ui.timeattackCourse5000.style.color = '#8fa0b5';
      }
    } else {
      this.ui.timeattackCourse5000?.classList.add('active');
      this.ui.timeattackCourse2000?.classList.remove('active');
      if (this.ui.timeattackCourse5000) {
        this.ui.timeattackCourse5000.style.background = '#00f0ff';
        this.ui.timeattackCourse5000.style.color = '#000';
      }
      if (this.ui.timeattackCourse2000) {
        this.ui.timeattackCourse2000.style.background = 'rgba(255, 255, 255, 0.08)';
        this.ui.timeattackCourse2000.style.color = '#8fa0b5';
      }
    }
    const best = progression.getTimeAttackBest ? progression.getTimeAttackBest(this.timeAttackCourseLength) : null;
    if (this.ui.timeattackPbDisplay) {
      if (best && best.bestTime) {
        this.ui.timeattackPbDisplay.textContent = `PB: ${best.bestTime.toFixed(2)}s`;
        this.ui.timeattackPbDisplay.style.color = '#00ff88';
      } else {
        this.ui.timeattackPbDisplay.textContent = 'PB: --.--';
        this.ui.timeattackPbDisplay.style.color = '#8fa0b5';
      }
    }
  }

  getTimeAttackTelemetry() {
    const elapsed = this.timeAttackElapsed || 0;
    const mins = Math.floor(elapsed / 60);
    const secs = Math.floor(elapsed % 60);
    const ms = Math.floor((elapsed * 100) % 100);
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
    return {
      gameMode: this.gameMode,
      courseLength: this.timeAttackCourseLength || 2000,
      elapsedTime: parseFloat(elapsed.toFixed(3)),
      formattedTime: formatted,
      hasGhost: Boolean(this.activeGhostData && this.activeGhostData.samples?.length > 0),
      ghostPosition: this.ghostCarMesh ? {
        x: parseFloat(this.ghostCarMesh.position.x.toFixed(2)),
        z: parseFloat(this.ghostCarMesh.position.z.toFixed(2)),
        visible: this.ghostCarMesh.visible
      } : null,
      liveDeltaVsGhost: this.liveDeltaVsGhost || 0,
      currentSector: Math.floor((this.distance || 0) / 500),
      sectorSplits: { ...(this.currentRunSectorSplits || {}) },
      personalBest: progression.getTimeAttackBest(this.timeAttackCourseLength || 2000),
      recordedSamplesCount: this.recordedGhostSamples ? this.recordedGhostSamples.length : 0
    };
  }

  // --- DAY 18: HIGHWAY PATROL INTERCEPTOR METHODS ---
  selectInterceptor() {
    this.gameMode = 'INTERCEPTOR';
    if (this.ui.modeInterceptorBtn) {
      this.ui.modeInterceptorBtn.classList.add('active');
      this.ui.modeInterceptorBtn.textContent = 'SELECTED • INTERCEPTOR';
    }
    if (this.ui.modeEndlessBtn) {
      this.ui.modeEndlessBtn.classList.remove('active');
      this.ui.modeEndlessBtn.textContent = 'SELECT ENDLESS';
    }
    if (this.ui.modeSprintBtn) {
      this.ui.modeSprintBtn.classList.remove('active');
      this.ui.modeSprintBtn.textContent = 'SELECT SPRINT';
    }
    if (this.ui.modeTimeAttackBtn) {
      this.ui.modeTimeAttackBtn.classList.remove('active');
      this.ui.modeTimeAttackBtn.textContent = 'SELECT TIME ATTACK';
    }
    const cardInterceptor = document.querySelector('#mode-card-interceptor');
    const cardEndless = document.querySelector('#mode-card-endless');
    const cardSprint = document.querySelector('#mode-card-sprint');
    const cardTimeAttack = document.querySelector('#mode-card-timeattack');
    cardInterceptor?.style.setProperty('border-color', '#ff2a44');
    cardEndless?.style.setProperty('border-color', 'rgba(0, 217, 255, 0.25)');
    cardSprint?.style.setProperty('border-color', 'rgba(255, 42, 133, 0.25)');
    cardTimeAttack?.style.setProperty('border-color', 'rgba(0, 217, 255, 0.25)');
    this.toast('MODE: HIGHWAY PATROL INTERCEPTOR (3-MIN OUTLAW HUNT)', 'red');
  }

  initPoliceLightbar() {
    if (this.policeLightbarGroup) return;
    try {
      const group = new THREE.Group();
      group.name = 'PoliceInterceptorGear';

      // 1. Roof Siren Bar
      const sirenBar = new THREE.Mesh(
        new THREE.BoxGeometry(1.25, 0.14, 0.28),
        new THREE.MeshStandardMaterial({ color: 0x111622, metalness: 0.8, roughness: 0.2 })
      );
      sirenBar.position.set(0, 1.48, 0.1);
      group.add(sirenBar);

      // Red Strobe Beacon
      const redBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.12, 0.22),
        new THREE.MeshBasicMaterial({ color: 0xff0044 })
      );
      redBeacon.position.set(-0.35, 1.48, 0.1);
      group.add(redBeacon);

      // Blue Strobe Beacon
      const blueBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.12, 0.22),
        new THREE.MeshBasicMaterial({ color: 0x0088ff })
      );
      blueBeacon.position.set(0.35, 1.48, 0.1);
      group.add(blueBeacon);

      // Dynamic PointLight removed for performance; beacons use emissive MeshBasicMaterial
      const sirenLight = null;

      // Heavy Front Bullbar / Push-Bar
      const bullMat = new THREE.MeshStandardMaterial({ color: 0x0d121c, metalness: 0.9, roughness: 0.2 });
      [-0.52, 0.52].forEach(bx => {
        const upright = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.15), bullMat);
        upright.position.set(bx, 0.45, -2.25);
        group.add(upright);
      });
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.09, 0.14), bullMat);
      crossbar.position.set(0, 0.58, -2.25);
      group.add(crossbar);

      group.userData = {
        sirenRedMesh: redBeacon,
        sirenBlueMesh: blueBeacon,
        sirenLight: sirenLight
      };

      if (this.player && this.player.mesh) {
        this.player.mesh.add(group);
      }
      this.policeLightbarGroup = group;
    } catch (e) {}
  }

  removePoliceLightbar() {
    if (this.policeLightbarGroup && this.player && this.player.mesh) {
      try {
        this.player.mesh.remove(this.policeLightbarGroup);
      } catch (e) {}
      this.policeLightbarGroup = null;
    }
  }

  buildSuspectVehicleMesh(model, color) {
    const group = new THREE.Group();
    group.name = `SuspectCar_${model}`;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: color,
      metalness: 0.85,
      roughness: 0.22
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f141c, roughness: 0.8 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0a1420, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.75 });

    // Chassis / lower body
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.58, 4.5), bodyMat);
    chassis.position.y = 0.38;
    group.add(chassis);

    // Aerodynamic cockpit cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.48, 2.3), glassMat);
    cabin.position.set(0, 0.85, -0.2);
    group.add(cabin);

    // Rear Outlaw GT Wing
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x111622, roughness: 0.35, metalness: 0.85 });
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.48), wingMat);
    wing.position.set(0, 1.15, 1.95);
    group.add(wing);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.35, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelPositions = [
      [-1.08, 0.38, 1.35],
      [1.08, 0.38, 1.35],
      [-1.08, 0.38, -1.35],
      [1.08, 0.38, -1.35]
    ];
    wheelPositions.forEach(pos => {
      const w = new THREE.Mesh(wheelGeo, darkMat);
      w.position.set(...pos);
      group.add(w);
    });

    // Glowing taillights
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff0033 });
    [-0.75, 0.75].forEach(tx => {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 0.1), tailMat);
      tail.position.set(tx, 0.45, 2.26);
      group.add(tail);
    });

    return group;
  }

  buildSpikeStripMesh() {
    const group = new THREE.Group();
    group.name = 'SpikeStrip';

    const baseMat = new THREE.MeshStandardMaterial({ color: 0x222a36, metalness: 0.9, roughness: 0.3 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 0.65), baseMat);
    base.position.y = 0.04;
    group.add(base);

    const spikeGeo = new THREE.ConeGeometry(0.04, 0.22, 6);
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xdde4ec, metalness: 0.95, roughness: 0.1 });
    for (let i = -1.9; i <= 1.9; i += 0.3) {
      const spike = new THREE.Mesh(spikeGeo, spikeMat);
      spike.position.set(i, 0.18, (Math.random() - 0.5) * 0.15);
      group.add(spike);
    }

    return group;
  }

  initInterceptorSuspects() {
    this.clearInterceptorSuspects();

    const suspectDefs = [
      { id: 1, name: 'VIPER GT', model: 'viper', color: 0xd91438, dist: 140, speed: 235, x: -2.0, hp: 100, maxHp: 100 },
      { id: 2, name: 'VENOM GT', model: 'venom', color: 0x00cc66, dist: 350, speed: 255, x: 2.0, hp: 120, maxHp: 120 },
      { id: 3, name: 'NEMESIS GTR', model: 'nemesis', color: 0x8a2be2, dist: 600, speed: 270, x: 0.0, hp: 150, maxHp: 150 }
    ];

    this.interceptorSuspects = suspectDefs.map(def => {
      const mesh = this.buildSuspectVehicleMesh(def.model, def.color);
      mesh.position.set(def.x, 0.19, -8 - def.dist);
      if (this.scene) this.scene.add(mesh);
      return {
        ...def,
        busted: false,
        mesh,
        yaw: 0.0,
        spinSpeed: 0.0,
        targetX: def.x,
        steerTimer: 0.0,
        shredded: false
      };
    });
  }

  clearInterceptorSuspects() {
    if (this.interceptorSuspects && this.interceptorSuspects.length > 0) {
      this.interceptorSuspects.forEach(s => {
        if (s.mesh && this.scene) {
          this.scene.remove(s.mesh);
        }
      });
      this.interceptorSuspects = [];
    }
  }

  clearSpikeStrips() {
    if (this.spikeStrips && this.spikeStrips.length > 0) {
      this.spikeStrips.forEach(sp => {
        if (sp.mesh && this.scene) {
          this.scene.remove(sp.mesh);
        }
      });
      this.spikeStrips = [];
    }
  }

  deploySpikeStrip() {
    if (this.gameMode !== 'INTERCEPTOR' || this.state !== 'RUNNING') return;
    if (this.spikeStripsAvailable <= 0 || this.spikeCooldown > 0) {
      this.toast('SPIKE STRIPS DEPLETED OR COOLING DOWN!', 'gold');
      return;
    }
    this.spikeStripsAvailable--;
    this.spikeCooldown = 3.5;
    const mesh = this.buildSpikeStripMesh();
    mesh.position.set(this.player.x, 0.04, -8);
    if (this.scene) this.scene.add(mesh);
    this.spikeStrips.push({
      mesh,
      x: this.player.x,
      dist: this.distance
    });

    if (this.ui.spikesBtn) {
      this.ui.spikesBtn.textContent = `[Q] SPIKES (${this.spikeStripsAvailable})`;
    }
    audio.playPoliceRadio('spikes');
    this.toast('TACTICAL SPIKE STRIP DEPLOYED!', 'red');
    this.vibrate(80);
  }

  toggleSiren() {
    this.sirenActive = !this.sirenActive;
    if (this.sirenActive) {
      audio.startPoliceSiren(0.85);
      this.toast('POLICE SIREN & STROBES: ACTIVATED', 'cyan');
    } else {
      audio.stopPoliceSiren();
      this.toast('POLICE SIREN: MUTED', 'gold');
    }
    if (this.ui.sirenBtn) {
      this.ui.sirenBtn.textContent = this.sirenActive ? '[E] SIREN: ON' : '[E] SIREN: OFF';
      this.ui.sirenBtn.style.color = this.sirenActive ? '#00f0ff' : '#8fa0b5';
    }
  }

  takedownSuspect(suspect) {
    if (suspect.busted) return;
    suspect.busted = true;
    suspect.hp = 0;
    this.interceptorTakedowns++;
    this.slowMoTimer = 0.85;
    this.timeDilation = 0.35;
    this.camShake = 0.75;
    audio.play('fever');
    audio.playPoliceRadio('takedown');
    this.vibrate([150, 100, 350]);

    if (this.ui.suspectsCount) {
      this.ui.suspectsCount.textContent = `${this.interceptorTakedowns}/3 BUSTED`;
    }

    progression.data.coins += 1000;
    progression.save();
    this.toast(`TAKEDOWN CONFIRMED! ${suspect.name} NEUTRALIZED! (${this.interceptorTakedowns}/3) +1,000 CR`, 'gold');

    if (this.interceptorTakedowns >= 3) {
      progression.data.coins += 2500;
      progression.save();
      this.toast('MISSION ACCOMPLISHED! ALL OUTLAWS APPREHENDED! +2,500 CREDITS', 'green');
      setTimeout(() => {
        this.gameOver(true, true);
      }, 700);
    }
  }

  getInterceptorTelemetry() {
    const activeSuspect = this.interceptorSuspects.find(s => !s.busted) || null;
    return {
      gameMode: this.gameMode,
      missionTimeRemaining: parseFloat(Math.max(0, this.interceptorTimer || 0).toFixed(2)),
      suspectsTotal: this.interceptorSuspects ? this.interceptorSuspects.length : 3,
      suspectsNeutralized: this.interceptorTakedowns || 0,
      currentSuspect: activeSuspect ? {
        id: activeSuspect.id,
        name: activeSuspect.name,
        distanceAhead: parseFloat(Math.max(0, activeSuspect.dist - this.distance).toFixed(1)),
        health: activeSuspect.hp,
        maxHealth: activeSuspect.maxHp,
        speed: activeSuspect.speed,
        isShredded: Boolean(activeSuspect.shredded)
      } : null,
      spikeStripsAvailable: this.spikeStripsAvailable || 0,
      spikeStripsActiveOnTrack: this.spikeStrips ? this.spikeStrips.length : 0,
      sirenActive: Boolean(this.sirenActive),
      hasPoliceGear: Boolean(this.policeLightbarGroup)
    };
  }

  // --- DAY 19: ELIMINATION SURVIVAL METHODS ---
  selectElimination() {
    this.gameMode = 'ELIMINATION';
    if (this.ui.modeEliminationBtn) {
      this.ui.modeEliminationBtn.classList.add('active');
      this.ui.modeEliminationBtn.textContent = 'SELECTED • ELIMINATION';
    }
    if (this.ui.modeEndlessBtn) {
      this.ui.modeEndlessBtn.classList.remove('active');
      this.ui.modeEndlessBtn.textContent = 'SELECT ENDLESS';
    }
    if (this.ui.modeSprintBtn) {
      this.ui.modeSprintBtn.classList.remove('active');
      this.ui.modeSprintBtn.textContent = 'SELECT SPRINT';
    }
    if (this.ui.modeTimeAttackBtn) {
      this.ui.modeTimeAttackBtn.classList.remove('active');
      this.ui.modeTimeAttackBtn.textContent = 'SELECT TIME ATTACK';
    }
    if (this.ui.modeInterceptorBtn) {
      this.ui.modeInterceptorBtn.classList.remove('active');
      this.ui.modeInterceptorBtn.textContent = 'SELECT INTERCEPTOR';
    }
    const cardElimination = document.querySelector('#mode-card-elimination');
    const cardInterceptor = document.querySelector('#mode-card-interceptor');
    const cardEndless = document.querySelector('#mode-card-endless');
    const cardSprint = document.querySelector('#mode-card-sprint');
    const cardTimeAttack = document.querySelector('#mode-card-timeattack');
    cardElimination?.style.setProperty('border-color', '#ff9100');
    cardInterceptor?.style.setProperty('border-color', 'rgba(255, 42, 68, 0.25)');
    cardEndless?.style.setProperty('border-color', 'rgba(0, 217, 255, 0.25)');
    cardSprint?.style.setProperty('border-color', 'rgba(255, 42, 133, 0.25)');
    cardTimeAttack?.style.setProperty('border-color', 'rgba(0, 217, 255, 0.25)');
    this.toast('MODE: ELIMINATION SURVIVAL (8-CAR BATTLE ROYALE)', 'gold');
  }

  buildRivalVehicleMesh(colorHex = 0xff2a44) {
    const group = new THREE.Group();
    // 1. Aerodynamic Rival Supercar Chassis Body
    const bodyGeo = new THREE.BoxGeometry(1.72, 0.52, 3.8);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      metalness: 0.85,
      roughness: 0.18
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.42;
    group.add(body);

    // 2. Cabin / Glass Canopy
    const cabinGeo = new THREE.BoxGeometry(1.36, 0.40, 1.9);
    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0x050810,
      metalness: 0.95,
      roughness: 0.05
    });
    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(0, 0.76, -0.2);
    group.add(cabin);

    // 3. Rear GT Racing Wing
    const wingGeo = new THREE.BoxGeometry(1.64, 0.06, 0.36);
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.5, roughness: 0.5 });
    const wing = new THREE.Mesh(wingGeo, wingMat);
    wing.position.set(0, 0.82, 1.55);
    group.add(wing);

    // 4. Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 });
    const wheelPositions = [
      [-0.88, 0.32, 1.15],
      [0.88, 0.32, 1.15],
      [-0.88, 0.32, -1.15],
      [0.88, 0.32, -1.15]
    ];
    wheelPositions.forEach(p => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(p[0], p[1], p[2]);
      group.add(w);
    });

    // 5. Rival Indicator Glow Tag (Floating marker)
    const tagGeo = new THREE.ConeGeometry(0.18, 0.35, 4);
    tagGeo.rotateX(Math.PI);
    const tagMat = new THREE.MeshBasicMaterial({ color: colorHex });
    const tag = new THREE.Mesh(tagGeo, tagMat);
    tag.position.set(0, 1.35, 0);
    group.add(tag);

    return group;
  }

  initEliminationGrid() {
    this.clearEliminationGrid();
    this.eliminationTimer = 30.0;
    this.eliminationRound = 1;
    this.eliminationLastTickSecond = 30;
    this.activeShield = false;
    this.empActiveTimer = 0.0;
    this.playerEliminated = false;
    this.eliminationNextPowerupDist = this.distance + 120;

    const RIVAL_CONFIGS = [
      { id: 'rival-1', name: 'Apex GTR', color: 0xff2a44, lane: 1.0, baseSpeed: 236 },
      { id: 'rival-2', name: 'Spectre V8', color: 0xff8800, lane: -1.0, baseSpeed: 232 },
      { id: 'rival-3', name: 'Venom GT', color: 0x00ff66, lane: 0.0, baseSpeed: 228 },
      { id: 'rival-4', name: 'Hyperion EV', color: 0x00d9ff, lane: 1.8, baseSpeed: 240 },
      { id: 'rival-5', name: 'Viper GTS', color: 0xaa00ff, lane: -1.8, baseSpeed: 224 },
      { id: 'rival-6', name: 'Phantom RS', color: 0xdddddd, lane: 0.8, baseSpeed: 220 },
      { id: 'rival-7', name: 'Valkyrie GT', color: 0xffd700, lane: -0.8, baseSpeed: 244 }
    ];

    this.eliminationRivals = RIVAL_CONFIGS.map((cfg, idx) => {
      const mesh = this.buildRivalVehicleMesh(cfg.color);
      mesh.name = `EliminationRival_${cfg.name}`;
      const startDist = this.distance + 15 + idx * 16;
      mesh.position.set(cfg.lane * 2.8, 0.19, -(startDist - this.distance) - 8);
      this.scene.add(mesh);

      return {
        id: cfg.id,
        name: cfg.name,
        color: cfg.color,
        lane: cfg.lane,
        targetLane: cfg.lane,
        x: cfg.lane * 2.8,
        dist: startDist,
        speed: cfg.baseSpeed,
        baseSpeed: cfg.baseSpeed,
        eliminated: false,
        isEmpDisabled: 0.0,
        mesh
      };
    });
  }

  clearEliminationGrid() {
    if (this.eliminationRivals) {
      this.eliminationRivals.forEach(r => {
        if (r.mesh) {
          this.scene.remove(r.mesh);
          r.mesh.traverse(child => {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
              if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
              else child.material.dispose();
            }
          });
        }
      });
      this.eliminationRivals = [];
    }
    this.removeShieldMesh();
    this.clearEliminationPowerups();
  }

  initShieldMesh() {
    if (this.shieldMesh) return;
    const geo = new THREE.SphereGeometry(2.35, 20, 20);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      wireframe: true,
      transparent: true,
      opacity: 0.75
    });
    this.shieldMesh = new THREE.Mesh(geo, mat);
    this.shieldMesh.position.set(0, 0.55, 0);
    if (this.player && this.player.mesh) {
      this.player.mesh.add(this.shieldMesh);
    }
    if (this.ui.buffShield) {
      this.ui.buffShield.className = 'buff-icon active';
      this.ui.buffShield.style.borderColor = '#00f0ff';
      this.ui.buffShield.style.color = '#00f0ff';
    }
  }

  removeShieldMesh() {
    if (this.shieldMesh) {
      if (this.player && this.player.mesh) {
        this.player.mesh.remove(this.shieldMesh);
      }
      this.shieldMesh.geometry.dispose();
      this.shieldMesh.material.dispose();
      this.shieldMesh = null;
    }
    if (this.ui.buffShield) {
      this.ui.buffShield.className = 'buff-icon inactive';
      this.ui.buffShield.style.borderColor = 'rgba(0, 240, 255, 0.3)';
      this.ui.buffShield.style.color = '#8fa0b5';
    }
  }

  buildPowerupMesh(kind = 'booster') {
    const group = new THREE.Group();
    if (kind === 'booster') {
      const geo = new THREE.OctahedronGeometry(0.85);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffd700,
        emissive: 0xffaa00,
        emissiveIntensity: 0.8,
        metalness: 0.9,
        roughness: 0.1
      });
      group.add(new THREE.Mesh(geo, mat));
    } else if (kind === 'shield') {
      const geo = new THREE.SphereGeometry(0.8, 16, 16);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: 0x0088ff,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.85
      });
      group.add(new THREE.Mesh(geo, mat));
      const ringGeo = new THREE.TorusGeometry(1.15, 0.08, 8, 24);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.name = 'ring';
      group.add(ring);
    } else {
      // emp canister
      const geo = new THREE.CylinderGeometry(0.45, 0.45, 1.3, 16);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xaa00ff,
        emissive: 0x8800ff,
        emissiveIntensity: 0.85,
        metalness: 0.7
      });
      group.add(new THREE.Mesh(geo, mat));
    }
    return group;
  }

  spawnEliminationPowerup(kind, distAhead = 140) {
    const lanes = [-1.5, -0.75, 0.0, 0.75, 1.5];
    const lane = lanes[Math.floor(Math.random() * lanes.length)];
    const mesh = this.buildPowerupMesh(kind);
    mesh.position.set(lane * 2.8, 0.85, -(distAhead) - 8);
    this.scene.add(mesh);

    const powerup = {
      id: `pwr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      kind,
      lane,
      x: lane * 2.8,
      dist: this.distance + distAhead,
      collected: false,
      mesh
    };
    this.eliminationPowerups.push(powerup);
    return powerup;
  }

  clearEliminationPowerups() {
    if (this.eliminationPowerups) {
      this.eliminationPowerups.forEach(p => {
        if (p.mesh) {
          this.scene.remove(p.mesh);
          p.mesh.traverse(child => {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
              if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
              else child.material.dispose();
            }
          });
        }
      });
      this.eliminationPowerups = [];
    }
  }

  collectPowerup(p) {
    if (p.collected) return;
    p.collected = true;
    p.mesh.visible = false;
    audio.playPowerupPickup(p.kind);

    if (p.kind === 'booster') {
      this.player.nitro = 100;
      this.player.speed = Math.max(this.player.speed, 320);
      this.player.isBoosting = true;
      this.toast('⚡ SPEED BOOSTER COLLECTED! MAX NITRO ENGAGED', 'gold');
      this.vibrate([60, 40, 100]);
    } else if (p.kind === 'shield') {
      this.activeShield = true;
      this.initShieldMesh();
      this.toast('🛡️ KINETIC SHIELD ACTIVATED! 1-HIT DEFLECTION', 'cyan');
      this.vibrate(80);
    } else if (p.kind === 'emp') {
      this.triggerEliminationEmp();
    }
  }

  triggerEliminationEmp() {
    audio.playEmpBlast();
    this.camShake = 0.65;
    this.vibrate([120, 60, 200]);
    this.empActiveTimer = 2.8;

    // Pulse EMP indicator in HUD
    if (this.ui.buffEmp) {
      this.ui.buffEmp.className = 'buff-icon active';
      this.ui.buffEmp.style.borderColor = '#b400ff';
      this.ui.buffEmp.style.color = '#ff00ff';
    }

    // Disable all active rival vehicles within 90m
    let disabledCount = 0;
    if (this.eliminationRivals) {
      this.eliminationRivals.forEach(r => {
        if (!r.eliminated && Math.abs(r.dist - this.distance) <= 90) {
          r.isEmpDisabled = 2.8;
          r.speed = Math.min(r.speed, 65); // drastically choke engine
          disabledCount++;
        }
      });
    }
    this.toast(`⚡ KINETIC EMP FIRED! ${disabledCount} RIVALS DISABLED`, 'magenta');
  }

  eliminateLastPlaceVehicle() {
    // 1. Compile active participants: Player + non-eliminated rivals
    const activeRivals = this.eliminationRivals.filter(r => !r.eliminated);
    const allActive = [
      { isPlayer: true, name: 'Player', dist: this.distance },
      ...activeRivals.map(r => ({ isPlayer: false, rival: r, name: r.name, dist: r.dist }))
    ];

    // Sort descending by highway distance
    allActive.sort((a, b) => b.dist - a.dist);
    const lastRacer = allActive[allActive.length - 1];

    if (lastRacer.isPlayer) {
      // Player is in last place -> Player eliminated!
      this.playerEliminated = true;
      this.spawnFireballExplosion(this.player.x, 0.5, this.player.mesh.position.z);
      audio.playEliminationExplosion();
      this.camShake = 1.0;
      this.vibrate([200, 100, 400]);
      this.toast('💥 ELIMINATED! YOU WERE IN LAST PLACE!', 'red');
      this.gameOver(false, false);
      return;
    }

    // A rival is eliminated!
    const elimRival = lastRacer.rival;
    elimRival.eliminated = true;
    const screenZ = -(elimRival.dist - this.distance) - 8;
    this.spawnFireballExplosion(elimRival.x, 0.5, screenZ);
    if (elimRival.mesh) elimRival.mesh.visible = false;

    audio.playEliminationExplosion();
    this.camShake = 0.65;
    this.vibrate([100, 60, 220]);

    const remainingCount = this.eliminationRivals.filter(r => !r.eliminated).length + 1; // +1 for player
    this.toast(`🔥 ELIMINATED: ${elimRival.name} DETONATED! (${remainingCount} LEFT)`, 'red');

    // Check Victory Condition: If remaining rivals is 0, player wins!
    const activeAfter = this.eliminationRivals.filter(r => !r.eliminated);
    if (activeAfter.length === 0) {
      this.toast('🏆 CHAMPION! SOLE SURVIVOR OF THE 8-CAR BATTLE!', 'gold');
      progression.addCoins(5000);
      this.score += 10000;
      this.gameOver(true, true);
      return;
    }

    // Reset clock for next round (20 seconds)
    this.eliminationRound++;
    this.eliminationTimer = 20.0;
    this.eliminationLastTickSecond = 20;
  }

  spawnFireballExplosion(x, y, z) {
    // 3D Fireball blast animated via requestAnimationFrame-synced expiry (no setInterval)
    if (!this._fireballGeo) {
      this._fireballGeo = new THREE.SphereGeometry(2.4, 10, 8);
    }
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xff4400, wireframe: true, transparent: true, opacity: 0.9 });
    const fireball = new THREE.Mesh(this._fireballGeo, fireMat);
    fireball.position.set(x, y + 0.6, z);
    this.scene.add(fireball);
    if (!this._activeBlasts) this._activeBlasts = [];
    this._activeBlasts.push({ mesh: fireball, mat: fireMat, scale: 1.0, rate: 5.5, fade: 2.2 });

    if (this.traffic && this.traffic.spawnExplosion) {
      this.traffic.spawnExplosion(this.scratchVec.set(x, y, z), 0xff2200, 14);
    }
  }

  getEliminationTelemetry() {
    const activeRivals = this.eliminationRivals ? this.eliminationRivals.filter(r => !r.eliminated) : [];
    const allActive = [
      { isPlayer: true, name: 'Player', dist: this.distance || 0 },
      ...activeRivals.map(r => ({ isPlayer: false, name: r.name, dist: r.dist }))
    ];
    allActive.sort((a, b) => b.dist - a.dist);
    const playerRank = allActive.findIndex(a => a.isPlayer) + 1;
    const totalActive = allActive.length;

    return {
      gameMode: this.gameMode,
      eliminationTimer: parseFloat(Math.max(0, this.eliminationTimer || 0).toFixed(2)),
      eliminationRound: this.eliminationRound || 1,
      totalInitialRacers: 8,
      activeRacersCount: totalActive,
      playerRank,
      isDangerZone: playerRank === totalActive && totalActive > 1,
      activeShield: Boolean(this.activeShield),
      empActive: Boolean(this.empActiveTimer > 0),
      activePowerupsCount: this.eliminationPowerups ? this.eliminationPowerups.filter(p => !p.collected).length : 0,
      rivals: (this.eliminationRivals || []).map(r => ({
        id: r.id,
        name: r.name,
        distanceAhead: parseFloat((r.dist - (this.distance || 0)).toFixed(1)),
        speed: parseFloat(r.speed.toFixed(1)),
        eliminated: Boolean(r.eliminated),
        isEmpDisabled: r.isEmpDisabled > 0
      }))
    };
  }

  getMixdownTelemetry() {
    return audio.getMixdownTelemetry();
  }

  getTuningTreeTelemetry(carId = null) {
    const targetId = carId || (this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : 'apex') || 'apex';
    return progression.getVehicleTuningSummary(targetId);
  }

  getLiveryTelemetry(carId = null) {
    const targetId = carId || (this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : 'apex') || 'apex';
    return {
      ...progression.getVehicleLivery(targetId),
      vehicleId: targetId,
      playerPaintFinish: this.player.paintFinish,
      playerLiveryDecal: this.player.liveryDecal,
      playerUnderglowMode: this.player.underglowMode
    };
  }

  getEconomyTelemetry() {
    return {
      coins: progression.data.coins,
      dailyBounties: progression.data.dailyQuests,
      mileagePass: progression.getMileagePassStatus(),
      offlineBank: progression.calculateOfflineBank(),
      unlockedVehicles: progression.data.unlockedVehicles,
      unlockedCosmetics: progression.data.unlockedCosmetics || []
    };
  }

  getCloudSyncTelemetry() {
    return progression.getCloudSyncTelemetry();
  }

  getLeaderboardTelemetry() {
    return progression.getLeaderboardTelemetry();
  }

  getChallengeTelemetry() {
    return {
      activeChallenge: this.activeChallenge || null,
      challengeMarkerActive: Boolean(this.activeChallenge)
    };
  }

  applyHudAccessibilitySettings() {
    const s = progression.data.settings;
    if (this.ui.hud) {
      this.ui.hud.classList.toggle('hud-cockpit-minimal', Boolean(s.cockpitHudMode));
      this.ui.hud.classList.remove('cb-deuteranopia', 'cb-protanopia', 'cb-tritanopia');
      if (s.colorblindMode && s.colorblindMode !== 'none') {
        this.ui.hud.classList.add(`cb-${s.colorblindMode}`);
      }
      this.ui.hud.classList.remove('radar-pos-bottom-left', 'radar-pos-bottom-right', 'radar-pos-top-right');
      if (s.radarPosition) {
        this.ui.hud.classList.add(`radar-pos-${s.radarPosition}`);
      }
    }
    if (this.ui.toggleSpeedUnit) {
      this.ui.toggleSpeedUnit.textContent = s.speedUnit === 'mph' ? 'MPH' : 'KM/H';
    }
    if (this.ui.toggleCockpitHud) {
      this.ui.toggleCockpitHud.textContent = s.cockpitHudMode ? 'ON' : 'OFF';
      this.ui.toggleCockpitHud.classList.toggle('active', Boolean(s.cockpitHudMode));
    }
    if (this.ui.toggleMotionBlur) {
      this.ui.toggleMotionBlur.textContent = s.motionBlurEnabled !== false ? 'ON' : 'OFF';
      this.ui.toggleMotionBlur.classList.toggle('active', s.motionBlurEnabled !== false);
    }
  }

  getHudAccessibilityTelemetry() {
    const s = progression.data.settings;
    return {
      speedUnit: s.speedUnit || 'kmh',
      radarPosition: s.radarPosition || 'bottom-left',
      cockpitHudMode: Boolean(s.cockpitHudMode),
      colorblindMode: s.colorblindMode || 'none',
      screenShakeScale: s.screenShakeScale ?? 1.0,
      motionBlurEnabled: s.motionBlurEnabled !== false
    };
  }

  getPerformanceTelemetry() {
    const info = this.renderer ? this.renderer.info : { render: { calls: 0, triangles: 0 } };
    return {
      pixelRatio: this.renderer ? this.renderer.getPixelRatio() : 1,
      drawCalls: info.render ? info.render.calls : 0,
      triangles: info.render ? info.render.triangles : 0,
      domThrottleHz: 20,
      shadowMapEnabled: this.renderer ? this.renderer.shadowMap.enabled : false
    };
  }

  _dismissPreloader(msg = 'READY') {
    if (this.preloaderTelemetry.complete) return;
    this.preloaderTelemetry.complete = true;
    this.preloaderTelemetry.progressPct = 100;
    if (this._preloaderTimeout) {
      clearTimeout(this._preloaderTimeout);
      this._preloaderTimeout = null;
    }
    if (this.ui?.preloaderBar) this.ui.preloaderBar.style.width = '100%';
    if (this.ui?.preloaderPct) this.ui.preloaderPct.textContent = '100%';
    if (this.ui?.preloaderStatus) this.ui.preloaderStatus.textContent = msg;
    if (this.ui?.preloaderOverlay) {
      this.ui.preloaderOverlay.classList.add('fade-out');
      setTimeout(() => {
        this.ui.preloaderOverlay?.classList.add('hidden');
      }, 300);
    }
  }

  returnToMenu() {
    this.ui.pauseModal?.classList.add('hidden');
    this.ui.gameoverModal?.classList.add('hidden');
    this.ui.hud?.classList.add('hidden');
    this.ui.mobileInterceptorCluster?.classList.add('hidden');
    this.ui.firstRunHint?.classList.add('hidden');
    this.ui.checkpointBanner?.classList.add('hidden');
    this.ui.overlayRedAlert?.classList.add('hidden');
    this.ui.draftingContainer?.classList.add('hidden');
    this.ui.apexFlowOverlay?.classList.add('hidden');

    this.state = 'MENU';
    this.traffic?.clear();
    this.removePoliceLightbar?.();
    this.clearInterceptorSuspects?.();
    this.clearSpikeStrips?.();
    this.clearEliminationGrid?.();
    this.pedestrianManager?.setVisible(false);
    if (this.npcCars) this.npcCars.forEach(n => n.setVisible(false));

    if (this.turntableMesh) {
      this.turntableMesh.position.set(-0.5, 0, -8);
      this.turntableMesh.visible = true;
    }
    this.player.reset();
    this.player.mesh.position.set(-0.5, 0.19, -8);
    this.player.x = -0.5;
    this.turntableAngle = 2.45;
    if (this.player.chassis) {
      this.player.chassis.position.set(0, 0, 0);
      this.player.chassis.rotation.set(0, 2.45, 0);
    }

    audio.stopPoliceSiren();
    audio.updateDraftingVortex(0);
    audio.stopEngine();
    audio.stopMusic();

    this.ui.menuModal?.classList.remove('hidden');
    this.updateMenuVehicleDisplay();
  }

  ensureTrafficAssetsLoaded() {
    if (this.tierConfig && !this.tierConfig.useLowPolyTraffic && !this.assetPrototypes.sports) {
      [
        { url: './assets/sports.glb', keys: ['sports', 'sedan-sports', 'spectre'] },
        { url: './assets/police.glb', keys: ['police'] },
        { url: './assets/suv.glb', keys: ['suv'] },
        { url: './assets/van.glb', keys: ['van'] },
        { url: './assets/taxi.glb', keys: ['taxi'] },
        { url: './assets/ambulance.glb', keys: ['ambulance'] },
        { url: './assets/delivery.glb', keys: ['delivery'] },
        { url: './assets/sedan.glb', keys: ['sedan'] },
        { url: './assets/construction-barrier.glb', keys: ['barrier'] },
        { url: './assets/construction-cone.glb', keys: ['cone'] },
        { url: './assets/coin-gold.glb', keys: ['coin'] }
      ].forEach(entry => this._loadUniqueGltf(entry.url, entry.keys));
    }
  }

  _getPreviewPath(carId) {
    const alias = { valkyrie: 'hyperion', juggernaut: 'titan', lmp1: 'apex' };
    return `./assets/previews/${alias[carId] || carId}.png`;
  }

  ensureVehicleAssetLoaded(carId) {
    if (!carId || carId === 'juggernaut' || carId === 'lmp1') return;
    if (this.assetPrototypes[carId]) return;
    const car = VEHICLE_ROSTER[carId];
    if (!car || !car.modelAsset) return;
    this._loadUniqueGltf(car.modelAsset, [carId], () => {
      if (this.player && this.player.currentVehicleId === carId) {
        this.player.rebuildCarModel();
      }
    });
  }

  _loadUniqueGltf(url, keys, onReady = null) {
    if (this._loadedUrls.has(url)) {
      const scene = this._loadedUrls.get(url);
      keys.forEach(k => { this.assetPrototypes[k] = scene; });
      if (onReady) onReady(scene);
      return;
    }
    if (this._inFlightUrls.has(url)) {
      this._inFlightUrls.get(url).push({ keys, onReady });
      return;
    }
    this._inFlightUrls.set(url, [{ keys, onReady }]);
    this.gltfLoader.load(
      url,
      gltf => {
        this._loadedUrls.set(url, gltf.scene);
        const waiters = this._inFlightUrls.get(url) || [];
        this._inFlightUrls.delete(url);
        for (const w of waiters) {
          w.keys.forEach(k => { this.assetPrototypes[k] = gltf.scene; });
        }
        this.player.assetPrototypes = this.assetPrototypes;
        this.traffic.assetPrototypes = this.assetPrototypes;
        this.world.assetPrototypes = this.assetPrototypes;
        for (const w of waiters) {
          if (w.onReady) w.onReady(gltf.scene);
        }
      },
      undefined,
      () => {
        this._inFlightUrls.delete(url);
      }
    );
  }

  buildTurntableMesh() {
    return buildShowroomTurntableMesh(this.tierConfig.id === 'potato', this.tierConfig.id);
  }

  applySavedSettings() {
    const s = progression.data.settings;
    if (this.ui.sliderVolMaster) this.ui.sliderVolMaster.value = s.masterVolume;
    if (this.ui.sliderVolEngine) this.ui.sliderVolEngine.value = s.engineVolume;
    if (this.ui.sliderVolSfx) this.ui.sliderVolSfx.value = s.sfxVolume;
    if (this.ui.sliderVolMusic) this.ui.sliderVolMusic.value = s.musicVolume;
    if (this.ui.sliderSensitivity) this.ui.sliderSensitivity.value = s.steeringSensitivity;

    audio.setMasterVolume(s.masterVolume);
    audio.setEngineVolume(s.engineVolume);
    audio.setSfxVolume(s.sfxVolume);
    audio.setMusicVolume(s.musicVolume);

    if (this.ui.toggleTouchMode) {
      const mode = s.touchControlMode || 'buttons';
      this.ui.toggleTouchMode.textContent = mode.toUpperCase();
      this.ui.toggleTouchMode.classList.toggle('active', mode === 'joystick');
    }
    if (this.ui.mobileControls) {
      const mode = s.touchControlMode || 'buttons';
      this.ui.mobileControls.classList.toggle('joystick-mode', mode === 'joystick');
      this.ui.mobileControls.classList.toggle('buttons-mode', mode !== 'joystick');
    }
    if (this.ui.toggleHaptics) {
      const enabled = s.hapticFeedbackEnabled !== false;
      this.ui.toggleHaptics.textContent = enabled ? 'ON' : 'OFF';
      this.ui.toggleHaptics.classList.toggle('active', enabled);
    }
    if (this.ui.toggleMouseSteer) {
      this.ui.toggleMouseSteer.textContent = s.mouseSteerEnabled ? 'ON' : 'OFF';
      this.ui.toggleMouseSteer.classList.toggle('active', s.mouseSteerEnabled);
    }
    if (this.ui.toggleGamepadRumble) {
      this.ui.toggleGamepadRumble.textContent = s.gamepadRumbleEnabled ? 'ON' : 'OFF';
      this.ui.toggleGamepadRumble.classList.toggle('active', s.gamepadRumbleEnabled);
    }

    // Apply auto-detected tier (Potato or Mid) unless user explicitly chose a preset
    let manual = null;
    try {
      if (typeof localStorage !== 'undefined') manual = localStorage.getItem('rr_quality_manual');
    } catch (e) {}
    this.applyGraphicsQuality(manual || this.tierConfig.id, false);
  }

  initPostProcessing() {
    // EffectComposer & UnrealBloomPass disabled on Potato/Mid/default to save full-res FP16 FBO allocations
    this.bloomEnabled = false;
    this.composer = null;
    this.bloomPass = null;
    this.renderPass = null;
  }

  applyGraphicsQuality(quality, isManual = true) {
    const tierId = normalizeQualityTier(quality);
    this.tierConfig = getTierConfig(tierId);

    if (isManual) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem('rr_quality_manual', tierId);
      } catch (e) {}
    }
    progression.data.settings.graphicsQuality = tierId;
    if (isManual) progression.save();

    this.ui.qualityBtns?.forEach(b => {
      const bTier = normalizeQualityTier(b.dataset.quality);
      b.classList.toggle('active', bTier === tierId);
    });

    this.currentDpr = Math.max(this.tierConfig.minDpr || 0.65, Math.min(window.devicePixelRatio || 1, this.tierConfig.maxDpr || 1.0));
    if (this.renderer) {
      this.renderer.shadowMap.enabled = Boolean(this.tierConfig.shadowMap);
      this.renderer.setPixelRatio(this.currentDpr);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.toneMapping = this.tierConfig.toneMapping ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    }
    if (this.camera) {
      this.camera.far = this.tierConfig.cameraFar || 300;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene && this.scene.fog) {
      this.scene.fog.near = this.tierConfig.fogNear || 95;
      this.scene.fog.far = this.tierConfig.fogFar || 280;
    }
    this.bloomEnabled = false;
    audio.liteAudio = (this.tierConfig.audioProfile === 'lite');

    if (this.player && this.player.setQualityTier) this.player.setQualityTier(tierId);
    if (this.world && this.world.setQualityTier) this.world.setQualityTier(tierId);
    if (this.traffic && this.traffic.setQualityTier) this.traffic.setQualityTier(tierId);
    this.ensureTrafficAssetsLoaded();
    if (this.pedestrianManager && this.pedestrianManager.setQualityTier) {
      this.pedestrianManager.setQualityTier(this.tierConfig);
      this.pedestrianManager.setVisible(this.state === 'RUNNING');
    }
    if (this.npcCars) {
      this.npcCars.forEach(n => n.setVisible(this.state === 'RUNNING' && tierId !== 'potato'));
    }
    if (this.speedLinesCanvas) {
      this.speedLinesCanvas.style.display = this.tierConfig.speedLines ? 'block' : 'none';
    }
    if (this.turntableMesh && this.scene) {
      const pos = this.turntableMesh.position.clone();
      const vis = this.turntableMesh.visible;
      this.scene.remove(this.turntableMesh);
      this.turntableMesh = this.buildTurntableMesh();
      this.turntableMesh.position.copy(pos);
      this.turntableMesh.visible = vis;
      this.scene.add(this.turntableMesh);
    }
  }

  bindShopEvents() {
    this.ui.garageBtn?.addEventListener('click', () => this.openGarage());
    document.querySelector('#shop-btn')?.addEventListener('click', () => this.openGarage());
    this.ui.hudGarageBtn?.addEventListener('click', () => this.openGarage());
  }

  bindEvents() {
    // Keyboard
    window.addEventListener('keydown', e => {
      this.keys.add(e.key);
      this.keyboardDownKeys.add(e.key);
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === 'q' || e.key === 'Q') {
        this.deploySpikeStrip();
      }
      if (this.gameMode === 'INTERCEPTOR' && (e.key === 'e' || e.key === 'E')) {
        this.toggleSiren();
      } else if (e.key === 'e' || e.key === 'E' || e.key === 'f' || e.key === 'F') {
        this.triggerKineticEmp();
      }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        this.togglePause();
      }

      // Day 13: 3D Showroom Keyboard Controls (Doors, Bonnet, Camera Angle Presets)
      if (this.state === 'GARAGE') {
        if (e.code === 'KeyD' || e.key === 'd' || e.key === 'D') this.toggleGarageDoors();
        if (e.code === 'KeyB' || e.key === 'b' || e.key === 'B') this.toggleGarageBonnet();
        if (e.code === 'Digit1' || e.key === '1') this.setCameraPreset('front_three_quarter');
        if (e.code === 'Digit2' || e.key === '2') this.setCameraPreset('side_profile');
        if (e.code === 'Digit3' || e.key === '3') this.setCameraPreset('cockpit_interior');
        if (e.code === 'Digit4' || e.key === '4') this.setCameraPreset('rear_wing');
      }
    });

    window.addEventListener('keyup', e => {
      this.keyboardDownKeys.delete(e.key);
      if (!this.touchTracker.hasActiveKey(e.key)) {
        this.keys.delete(e.key);
      }
    });

    this.ui.empBtn?.addEventListener('click', () => this.triggerKineticEmp());

    // Mouse Pointer Steering
    window.addEventListener('mousemove', e => {
      if (this.state === 'RUNNING' && progression.data.settings.mouseSteerEnabled) {
        const norm = (e.clientX / window.innerWidth) * 2 - 1; // -1 to +1
        this.mouseTargetX = norm * 7.2;
      }
    });

    // Window Resize enforcing active tier DPR cap (fixes jump back to 2.0 DPR!)
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      const maxDpr = this.tierConfig ? this.tierConfig.maxDpr : 1.0;
      const minDpr = this.tierConfig ? this.tierConfig.minDpr : 0.65;
      this.currentDpr = Math.max(minDpr, Math.min(window.devicePixelRatio || 1, maxDpr));
      this.renderer.setPixelRatio(this.currentDpr);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Mobile Virtual Floating Steering Joystick
    const joyZone = this.ui.touchJoystickZone;
    const joyBase = this.ui.virtualJoystickBase;
    const joyKnob = this.ui.virtualJoystickKnob;
    const JOY_RADIUS = 56;
    const resetJoystickVisual = () => {
      if (joyBase) {
        joyBase.classList.remove('active');
        joyBase.classList.add('idle');
        joyBase.style.transform = 'translate3d(0, 0, 0)';
      }
      if (joyKnob) {
        joyKnob.style.transform = 'translate3d(0, 0, 0)';
      }
    };

    if (joyZone) {
      joyZone.addEventListener('pointerdown', ev => {
        ev.preventDefault();
        if (this.touchTracker.joystick.active) return;
        try { joyZone.setPointerCapture?.(ev.pointerId); } catch (e) {}
        this.touchTracker.startJoystick(ev.pointerId, ev.clientX, ev.clientY);
        if (joyBase) {
          joyBase.classList.remove('idle');
          joyBase.classList.add('active');
          // Dynamically center base smoothly within touch zone bounds
          const rect = joyZone.getBoundingClientRect();
          const localX = Math.max(54, Math.min(rect.width - 54, ev.clientX - rect.left));
          const localY = Math.max(54, Math.min(rect.height - 54, ev.clientY - rect.top));
          const restLeft = 68;
          const restTop = rect.height - 68;
          joyBase.style.transform = `translate3d(${localX - restLeft}px, ${localY - restTop}px, 0)`;
        }
        this.triggerHapticChannel('touch_tap', { vibratePattern: 10, durationMs: 12, cooldownMs: 80 });
      }, { passive: false });

      const onJoyMove = ev => {
        if (!this.touchTracker.joystick.active || ev.pointerId !== this.touchTracker.joystick.pointerId) return;
        ev.preventDefault();
        const out = this.touchTracker.moveJoystick(ev.pointerId, ev.clientX, ev.clientY, JOY_RADIUS, 0.14);
        if (out && joyKnob) {
          joyKnob.style.transform = `translate3d(${out.clampedDx}px, ${out.clampedDy}px, 0)`;
        }
      };

      const onJoyRelease = ev => {
        if (ev.pointerId !== this.touchTracker.joystick.pointerId) return;
        ev.preventDefault();
        try { joyZone.releasePointerCapture?.(ev.pointerId); } catch (e) {}
        this.touchTracker.releasePointer(ev.pointerId);
        resetJoystickVisual();
      };

      joyZone.addEventListener('pointermove', onJoyMove, { passive: false });
      joyZone.addEventListener('pointerup', onJoyRelease, { passive: false });
      joyZone.addEventListener('pointercancel', onJoyRelease, { passive: false });
      joyZone.addEventListener('lostpointercapture', onJoyRelease, { passive: false });
      joyZone.addEventListener('touchcancel', () => {
        this.touchTracker.joystick.active = false;
        this.touchTracker.joystick.pointerId = null;
        this.touchTracker.joystick.steer = 0;
        resetJoystickVisual();
      }, { passive: false });
    }

    // Mobile Touch Action & Steer Buttons with Per-Pointer Isolation (Zero Touch-Cancel Leaks)
    document.querySelectorAll('.touch-btn').forEach(btn => {
      const key = btn.dataset.key;
      const onDown = ev => {
        ev.preventDefault();
        try { btn.setPointerCapture?.(ev.pointerId); } catch (e) {}
        this.touchTracker.pressButton(ev.pointerId, key);
        this.triggerHapticChannel('touch_tap', { vibratePattern: 16, durationMs: 18, cooldownMs: 50 });
        if (key === 'KeyQ') {
          this.deploySpikeStrip();
          btn.classList.add('is-pressed');
          return;
        }
        if (key === 'KeyE' && this.gameMode === 'INTERCEPTOR') {
          this.toggleSiren();
          btn.classList.add('is-pressed');
          return;
        }
        if (key === 'KeyF') {
          this.triggerKineticEmp();
          btn.classList.add('is-pressed');
          return;
        }
        this.keys.add(key);
        btn.classList.add('is-pressed');
      };
      const onReleasePointer = ev => {
        ev.preventDefault();
        const { releasedKey } = this.touchTracker.releasePointer(ev.pointerId);
        const targetKey = releasedKey || key;
        if (!this.touchTracker.hasActiveKey(targetKey) && !this.keyboardDownKeys.has(targetKey)) {
          this.keys.delete(targetKey);
        }
        btn.classList.remove('is-pressed');
      };
      const onTouchCancel = ev => {
        ev.preventDefault();
        if (ev.changedTouches) {
          for (const t of ev.changedTouches) {
            this.touchTracker.releasePointer(t.identifier);
          }
        }
        if (!this.touchTracker.hasActiveKey(key) && !this.keyboardDownKeys.has(key)) {
          this.keys.delete(key);
        }
        btn.classList.remove('is-pressed');
      };
      btn.addEventListener('pointerdown', onDown, { passive: false });
      btn.addEventListener('pointerup', onReleasePointer, { passive: false });
      btn.addEventListener('pointercancel', onReleasePointer, { passive: false });
      btn.addEventListener('lostpointercapture', onReleasePointer, { passive: false });
      btn.addEventListener('touchcancel', onTouchCancel, { passive: false });
    });

    // Global safety cleanup ONLY for individual released pointerId, window blur, or backgrounding
    const releaseStalePointer = ev => {
      const { releasedKey, releasedJoystick } = this.touchTracker.releasePointer(ev.pointerId);
      if (releasedKey && !this.touchTracker.hasActiveKey(releasedKey) && !this.keyboardDownKeys.has(releasedKey)) {
        this.keys.delete(releasedKey);
      }
      if (releasedJoystick) resetJoystickVisual();
    };
    window.addEventListener('pointerup', releaseStalePointer);
    window.addEventListener('pointercancel', releaseStalePointer);

    const clearAllInputs = () => {
      this.touchTracker.resetAll();
      this.keys.clear();
      this.keyboardDownKeys.clear();
      resetJoystickVisual();
      document.querySelectorAll('.touch-btn.is-pressed').forEach(b => b.classList.remove('is-pressed'));
    };
    const pauseOnBackground = () => {
      clearAllInputs();
      if (this.state === 'RUNNING') {
        this.togglePause();
      }
    };
    window.addEventListener('blur', pauseOnBackground);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pauseOnBackground();
    });
    // iOS Safari / mobile WebAudio unlock on first user gesture
    document.addEventListener('pointerdown', () => {
      audio.resume();
    }, { once: true, passive: true });

    // Gamepad API Connection Listeners
    window.addEventListener('gamepadconnected', e => {
      this.ui.hudGamepadBadge?.classList.remove('hidden');
      this.toast(`GAMEPAD CONNECTED: ${(e.gamepad?.id || 'CONTROLLER').slice(0, 26).toUpperCase()}`, 'cyan');
    });
    window.addEventListener('gamepaddisconnected', () => {
      const hasAny = navigator.getGamepads && Array.from(navigator.getGamepads()).some(g => g && g.connected);
      if (!hasAny) this.ui.hudGamepadBadge?.classList.add('hidden');
      this.toast('GAMEPAD DISCONNECTED', 'gold');
    });

    // Modal Triggers
    this.ui.startBtn?.addEventListener('click', () => this.startCountdown());
    this.ui.restartBtn?.addEventListener('click', () => this.startCountdown());
    this.ui.pauseRestartBtn?.addEventListener('click', () => {
      this.ui.pauseModal.classList.add('hidden');
      this.startCountdown();
    });

    this.ui.garageBtn?.addEventListener('click', () => this.openGarage());
    this.ui.hudGarageBtn?.addEventListener('click', () => this.openGarage());
    this.ui.garageCloseBtn?.addEventListener('click', () => this.closeGarage());
    this.ui.garageRaceNowBtn?.addEventListener('click', () => {
      this.closeGarage();
      this.startCountdown();
    });
    this.ui.gameoverGarageBtn?.addEventListener('click', () => {
      this.ui.gameoverModal.classList.add('hidden');
      this.openGarage();
    });

    this.ui.pauseBtn?.addEventListener('click', () => this.togglePause());
    this.ui.pauseResumeBtn?.addEventListener('click', () => this.togglePause());

    this.ui.settingsBtn?.addEventListener('click', () => this.openSettings());
    this.ui.menuSettingsBtn?.addEventListener('click', () => this.openSettings());
    this.ui.pauseSettingsBtn?.addEventListener('click', () => this.openSettings());
    document.querySelector('#pause-menu-btn')?.addEventListener('click', () => this.returnToMenu());
    document.querySelector('#gameover-menu-btn')?.addEventListener('click', () => this.returnToMenu());
    this.ui.settingsCloseBtn?.addEventListener('click', () => this.closeSettings());

    // Menu Spatial 3D Showcase & Quick Switchers
    this.ui.menuView3dBtn?.addEventListener('click', () => {
      const is3dActive = this.ui.menuModal.classList.toggle('view-3d-active');
      this.ui.menuView3dBtn.classList.toggle('active', is3dActive);
      this.ui.menuView3dBtn.textContent = is3dActive ? '🗂 SHOW INTERFACE' : '👁 3D VIEW';
      this.toast(is3dActive ? 'IMMERSIVE 3D SHOWCASE MODE' : 'RACE HUD RESTORED', 'cyan');
    });

    this.ui.menuPrevCarBtn?.addEventListener('click', () => {
      this.menuVehicleIndex = (this.menuVehicleIndex - 1 + this.garageVehicleList.length) % this.garageVehicleList.length;
      this.updateMenuVehicleDisplay();
      audio.play('gear_shift');
    });

    this.ui.menuNextCarBtn?.addEventListener('click', () => {
      this.menuVehicleIndex = (this.menuVehicleIndex + 1) % this.garageVehicleList.length;
      this.updateMenuVehicleDisplay();
      audio.play('gear_shift');
    });

    this.ui.networkBtn?.addEventListener('click', () => this.ui.networkModal.classList.remove('hidden'));
    this.ui.networkCloseBtn?.addEventListener('click', () => this.ui.networkModal.classList.add('hidden'));

    this.ui.audioBtn?.addEventListener('click', () => {
      const isMuted = audio.toggleMute();
      this.ui.audioBtn.innerHTML = isMuted
        ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
        : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';
    });

    // Garage Tabs
    this.ui.tabCarsBtn?.addEventListener('click', () => {
      this.ui.garageTuningPanel?.classList.remove('minimized');
      if (this.ui.tabViewCarBtn) {
        this.ui.tabViewCarBtn.textContent = '👁 3D VIEW';
        this.ui.tabViewCarBtn.classList.remove('active');
      }
      this.ui.tabCarsBtn.classList.add('active');
      this.ui.tabAchievementsBtn.classList.remove('active');
      this.ui.garageViewCars.classList.remove('hidden');
      this.ui.garageViewAchievements.classList.add('hidden');
    });

    this.ui.tabAchievementsBtn?.addEventListener('click', () => {
      this.ui.garageTuningPanel?.classList.remove('minimized');
      if (this.ui.tabViewCarBtn) {
        this.ui.tabViewCarBtn.textContent = '👁 3D VIEW';
        this.ui.tabViewCarBtn.classList.remove('active');
      }
      this.ui.tabAchievementsBtn.classList.add('active');
      this.ui.tabCarsBtn.classList.remove('active');
      this.ui.garageViewAchievements.classList.remove('hidden');
      this.ui.garageViewCars.classList.add('hidden');
      this.renderAchievementsList();
    });

    this.ui.tabViewCarBtn?.addEventListener('click', () => {
      if (!this.ui.garageTuningPanel) return;
      const isMin = this.ui.garageTuningPanel.classList.toggle('minimized');
      this.ui.tabViewCarBtn.textContent = isMin ? '🗂 PANEL' : '👁 3D VIEW';
      this.ui.tabViewCarBtn.classList.toggle('active', isMin);
    });

    // Garage Carousel & Swatches
    this.ui.garagePrevBtn?.addEventListener('click', () => {
      this.garageIndex = (this.garageIndex - 1 + this.garageVehicleList.length) % this.garageVehicleList.length;
      this.renderGarageCarousel();
    });

    this.ui.garageNextBtn?.addEventListener('click', () => {
      this.garageIndex = (this.garageIndex + 1) % this.garageVehicleList.length;
      this.renderGarageCarousel();
    });

    this.ui.paintSwatches?.forEach(swatch => {
      swatch.addEventListener('click', () => {
        const hex = parseInt(swatch.dataset.color, 16);
        const targetId = this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : progression.data.selectedVehicle;
        progression.setVehicleLivery(targetId, { paint: hex });
        this.player.paintColor = hex;
        this.player.rebuildCarModel();
        this.ui.paintSwatches.forEach(s => s.classList.remove('active'));
        swatch.classList.add('active');
      });
    });

    this.ui.paintFinishBtns?.forEach(btn => {
      btn.addEventListener('click', () => {
        const finish = btn.dataset.finish;
        const targetId = this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : progression.data.selectedVehicle;
        progression.setVehicleLivery(targetId, { finish });
        this.player.paintFinish = finish;
        this.player.rebuildCarModel();
        this.ui.paintFinishBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.ui.liveryDecalBtns?.forEach(btn => {
      btn.addEventListener('click', () => {
        const decal = btn.dataset.decal;
        const targetId = this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : progression.data.selectedVehicle;
        progression.setVehicleLivery(targetId, { decal });
        this.player.liveryDecal = decal;
        this.player.rebuildCarModel();
        this.ui.liveryDecalBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.ui.glowSwatches?.forEach(swatch => {
      swatch.addEventListener('click', () => {
        const hex = parseInt(swatch.dataset.color, 16);
        const targetId = this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : progression.data.selectedVehicle;
        progression.setVehicleLivery(targetId, { glow: hex });
        this.player.underglowColor = hex;
        if (this.player.underglowLight) this.player.underglowLight.color.setHex(hex);
        if (this.player.underglowQuad && this.player.underglowQuad.material) {
          this.player.underglowQuad.material.color.setHex(hex);
        }
        this.ui.glowSwatches.forEach(s => s.classList.remove('active'));
        swatch.classList.add('active');
      });
    });

    this.ui.glowModeBtns?.forEach(btn => {
      btn.addEventListener('click', () => {
        const glowMode = btn.dataset.glowMode;
        const targetId = this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : progression.data.selectedVehicle;
        progression.setVehicleLivery(targetId, { glowMode });
        this.player.underglowMode = glowMode;
        this.ui.glowModeBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.ui.garageSubtabBtns?.forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.subtab;
        this.ui.garageSubtabBtns.forEach(b => b.classList.toggle('active', b === btn));
        this.ui.garageSubtabTuning?.classList.toggle('hidden', tab !== 'tuning');
        this.ui.garageSubtabCustomize?.classList.toggle('hidden', tab !== 'customize');
        this.ui.garageSubtabCareer?.classList.toggle('hidden', tab !== 'career');
      });
    });

    // Settings Sliders & Toggles
    this.ui.sliderVolMaster?.addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      progression.data.settings.masterVolume = v;
      audio.setMasterVolume(v);
      progression.save();
    });

    // Day 27: Modular HUD & Accessibility Controls
    this.ui.toggleSpeedUnit?.addEventListener('click', () => {
      progression.data.settings.speedUnit = progression.data.settings.speedUnit === 'mph' ? 'kmh' : 'mph';
      progression.save();
      this.applyHudAccessibilitySettings();
    });
    this.ui.selectRadarPos?.addEventListener('change', e => {
      progression.data.settings.radarPosition = e.target.value;
      progression.save();
      this.applyHudAccessibilitySettings();
    });
    this.ui.toggleCockpitHud?.addEventListener('click', () => {
      progression.data.settings.cockpitHudMode = !progression.data.settings.cockpitHudMode;
      progression.save();
      this.applyHudAccessibilitySettings();
    });
    this.ui.selectColorblindMode?.addEventListener('change', e => {
      progression.data.settings.colorblindMode = e.target.value;
      progression.save();
      this.applyHudAccessibilitySettings();
    });
    this.ui.sliderScreenShake?.addEventListener('input', e => {
      progression.data.settings.screenShakeScale = parseFloat(e.target.value);
      progression.save();
    });
    this.ui.toggleMotionBlur?.addEventListener('click', () => {
      progression.data.settings.motionBlurEnabled = progression.data.settings.motionBlurEnabled === false;
      progression.save();
      this.applyHudAccessibilitySettings();
    });
    this.ui.btnCloudSyncNow?.addEventListener('click', async () => {
      const res = await progression.syncToCloud('manual');
      this.toast(res.synced ? 'CLOUD PROFILE SYNCED!' : 'SAVED LOCALLY (OFFLINE QUEUED)', res.synced ? 'green' : 'cyan');
    });

    // Public Launch: Mobile Quick-Play toggle, Challenge Accept, PWA Install & Viral Share actions
    this.ui.menuCustomizeToggle?.addEventListener('click', () => {
      const expanded = this.ui.menuModal?.classList.toggle('mobile-quick-play') === false;
      this.ui.menuCustomizeToggle.textContent = expanded ? 'HIDE OPTIONS' : 'MODES & CARS';
    });

    this.ui.challengeAcceptBtn?.addEventListener('click', () => {
      this.gameMode = 'ENDLESS';
      this.startCountdown();
    });

    this._deferredInstallPrompt = null;
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        this._deferredInstallPrompt = e;
        this.ui.installPwaBtn?.classList.remove('hidden');
      });
    }
    this.ui.installPwaBtn?.addEventListener('click', async () => {
      if (!this._deferredInstallPrompt) return;
      this._deferredInstallPrompt.prompt();
      const choice = await this._deferredInstallPrompt.userChoice;
      this._deferredInstallPrompt = null;
      this.ui.installPwaBtn?.classList.add('hidden');
      if (choice?.outcome === 'accepted' && window.ValixisTelemetry) {
        window.ValixisTelemetry.trackEvent?.('pwa_installed', { gameId: 'road-riot' });
      }
    });

    this.ui.driverHandleInput?.addEventListener('change', (e) => {
      const saved = progression.setDriverHandle(e.target.value);
      e.target.value = saved;
    });

    const getLastRunSharePayload = () => {
      const s = progression.activeRunStats;
      const carId = this.player?.currentVehicleId || progression.data.selectedVehicle || 'apex';
      const car = VEHICLE_ROSTER[carId] || {};
      const handle = progression.setDriverHandle(this.ui.driverHandleInput?.value || progression.getDriverHandle());
      const rank = progression.getRank(this.distance);
      const shareUrl = progression.generateShareUrl(this.distance, this.score, handle, carId);
      const copy = buildSocialShareCopy({
        distance: this.distance,
        score: this.score,
        topSpeed: s.topSpeed,
        carName: car.name || 'Valixis Apex GT',
        mode: this.gameMode,
        shareUrl
      });
      return {
        shareUrl,
        copy,
        cardData: {
          distance: this.distance,
          score: this.score,
          topSpeed: s.topSpeed,
          nearMisses: s.nearMisses,
          rankTitle: rank.title,
          rankColor: rank.color,
          driverName: handle,
          carName: car.name || 'VALIXIS APEX GT',
          biome: this.world?.currentTheme || 'MIDNIGHT',
          mode: this.gameMode,
          previewSrc: this._getPreviewPath(carId)
        }
      };
    };

    this.ui.shareCardBtn?.addEventListener('click', async () => {
      const { shareUrl, cardData } = getLastRunSharePayload();
      const res = await shareOrDownloadRaceCard(cardData, shareUrl);
      if (res.method === 'native_share') this.toast('SCORE CARD SHARED!', 'green');
      else if (res.method === 'download') this.toast('CARD SAVED + LINK COPIED!', 'green');
      else if (res.method === 'failed') this.toast('COULD NOT GENERATE CARD', 'red');
      window.ValixisTelemetry?.trackEvent?.('share_click', { gameId: 'road-riot', channel: 'card_' + res.method });
    });

    this.ui.challengeFriendBtn?.addEventListener('click', async () => {
      const { shareUrl, copy } = getLastRunSharePayload();
      if (navigator.share) {
        try {
          await navigator.share({ title: 'Road Riot 3D Challenge', text: copy, url: shareUrl });
          this.toast('CHALLENGE SHARED!', 'green');
          window.ValixisTelemetry?.trackEvent?.('share_click', { gameId: 'road-riot', channel: 'challenge_native' });
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        this.toast('CHALLENGE LINK COPIED!', 'green');
      } catch (e) {
        this.toast('LINK READY: ' + shareUrl.slice(0, 40), 'gold');
      }
      window.ValixisTelemetry?.trackEvent?.('share_click', { gameId: 'road-riot', channel: 'challenge_copy' });
    });

    this.ui.shareWhatsappBtn?.addEventListener('click', () => {
      const { copy } = getLastRunSharePayload();
      window.open(`https://wa.me/?text=${encodeURIComponent(copy)}`, '_blank', 'noopener');
      window.ValixisTelemetry?.trackEvent?.('share_click', { gameId: 'road-riot', channel: 'whatsapp' });
    });

    this.ui.shareXBtn?.addEventListener('click', () => {
      const { copy } = getLastRunSharePayload();
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(copy)}`, '_blank', 'noopener');
      window.ValixisTelemetry?.trackEvent?.('share_click', { gameId: 'road-riot', channel: 'x' });
    });

    this.ui.sliderVolEngine?.addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      progression.data.settings.engineVolume = v;
      audio.setEngineVolume(v);
      progression.save();
    });

    this.ui.sliderVolSfx?.addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      progression.data.settings.sfxVolume = v;
      audio.setSfxVolume(v);
      progression.save();
    });

    this.ui.sliderVolMusic?.addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      progression.data.settings.musicVolume = v;
      audio.setMusicVolume(v);
      progression.save();
    });

    this.ui.sliderSensitivity?.addEventListener('input', e => {
      progression.data.settings.steeringSensitivity = parseFloat(e.target.value);
      progression.save();
    });

    this.ui.toggleTouchMode?.addEventListener('click', () => {
      const current = progression.data.settings.touchControlMode || 'buttons';
      const next = current === 'joystick' ? 'buttons' : 'joystick';
      progression.data.settings.touchControlMode = next;
      this.ui.toggleTouchMode.textContent = next.toUpperCase();
      this.ui.toggleTouchMode.classList.toggle('active', next === 'joystick');
      if (this.ui.mobileControls) {
        this.ui.mobileControls.classList.toggle('joystick-mode', next === 'joystick');
        this.ui.mobileControls.classList.toggle('buttons-mode', next !== 'joystick');
      }
      progression.save();
    });

    this.ui.toggleHaptics?.addEventListener('click', () => {
      const next = !(progression.data.settings.hapticFeedbackEnabled !== false);
      progression.data.settings.hapticFeedbackEnabled = next;
      this.ui.toggleHaptics.textContent = next ? 'ON' : 'OFF';
      this.ui.toggleHaptics.classList.toggle('active', next);
      progression.save();
    });

    this.ui.toggleMouseSteer?.addEventListener('click', () => {
      const next = !progression.data.settings.mouseSteerEnabled;
      progression.data.settings.mouseSteerEnabled = next;
      this.ui.toggleMouseSteer.textContent = next ? 'ON' : 'OFF';
      this.ui.toggleMouseSteer.classList.toggle('active', next);
      progression.save();
    });

    this.ui.toggleGamepadRumble?.addEventListener('click', () => {
      const next = !progression.data.settings.gamepadRumbleEnabled;
      progression.data.settings.gamepadRumbleEnabled = next;
      this.ui.toggleGamepadRumble.textContent = next ? 'ON' : 'OFF';
      this.ui.toggleGamepadRumble.classList.toggle('active', next);
      progression.save();
    });

    this.ui.qualityBtns?.forEach(b => {
      b.addEventListener('click', () => {
        this.applyGraphicsQuality(b.dataset.quality);
      });
    });

    // Game Mode & Biome Selectors
    const cardEndless = document.querySelector('#mode-card-endless');
    const cardSprint = document.querySelector('#mode-card-sprint');
    const cardTimeAttack = document.querySelector('#mode-card-timeattack');

    const updateTimeAttackPbDisplay = () => {
      const best = progression.getTimeAttackBest ? progression.getTimeAttackBest(this.timeAttackCourseLength) : null;
      if (this.ui.timeattackPbDisplay) {
        if (best) {
          const mins = Math.floor(best / 60);
          const secs = (best % 60).toFixed(2).padStart(5, '0');
          this.ui.timeattackPbDisplay.textContent = `PB: ${mins}:${secs}`;
        } else {
          this.ui.timeattackPbDisplay.textContent = 'PB: --:--.--';
        }
      }
    };

    const selectEndless = () => {
      this.gameMode = 'ENDLESS';
      this.ui.modeEndlessBtn?.classList.add('active');
      if (this.ui.modeEndlessBtn) this.ui.modeEndlessBtn.textContent = 'SELECTED • ENDLESS';
      this.ui.modeSprintBtn?.classList.remove('active');
      if (this.ui.modeSprintBtn) this.ui.modeSprintBtn.textContent = 'SELECT SPRINT';
      this.ui.modeTimeAttackBtn?.classList.remove('active');
      if (this.ui.modeTimeAttackBtn) this.ui.modeTimeAttackBtn.textContent = 'SELECT TIME ATTACK';
      this.ui.modeInterceptorBtn?.classList.remove('active');
      if (this.ui.modeInterceptorBtn) this.ui.modeInterceptorBtn.textContent = 'SELECT INTERCEPTOR';
      this.ui.modeEliminationBtn?.classList.remove('active');
      if (this.ui.modeEliminationBtn) this.ui.modeEliminationBtn.textContent = 'SELECT ELIMINATION';
      cardEndless?.style.setProperty('border-color', 'var(--neon-cyan)');
      cardSprint?.style.setProperty('border-color', 'rgba(255, 42, 133, 0.25)');
      cardTimeAttack?.style.setProperty('border-color', 'rgba(0, 217, 255, 0.25)');
      this.ui.cardInterceptor?.style.setProperty('border-color', 'rgba(255, 42, 68, 0.25)');
      this.ui.cardElimination?.style.setProperty('border-color', 'rgba(255, 145, 0, 0.25)');
      this.toast('MODE: ENDLESS HIGHWAY', 'cyan');
    };
    const selectSprint = () => {
      this.gameMode = 'SPRINT';
      this.ui.modeSprintBtn?.classList.add('active');
      if (this.ui.modeSprintBtn) this.ui.modeSprintBtn.textContent = 'SELECTED • SPRINT';
      this.ui.modeEndlessBtn?.classList.remove('active');
      if (this.ui.modeEndlessBtn) this.ui.modeEndlessBtn.textContent = 'SELECT ENDLESS';
      this.ui.modeTimeAttackBtn?.classList.remove('active');
      if (this.ui.modeTimeAttackBtn) this.ui.modeTimeAttackBtn.textContent = 'SELECT TIME ATTACK';
      this.ui.modeInterceptorBtn?.classList.remove('active');
      if (this.ui.modeInterceptorBtn) this.ui.modeInterceptorBtn.textContent = 'SELECT INTERCEPTOR';
      this.ui.modeEliminationBtn?.classList.remove('active');
      if (this.ui.modeEliminationBtn) this.ui.modeEliminationBtn.textContent = 'SELECT ELIMINATION';
      cardSprint?.style.setProperty('border-color', 'var(--neon-magenta)');
      cardEndless?.style.setProperty('border-color', 'rgba(0, 217, 255, 0.25)');
      cardTimeAttack?.style.setProperty('border-color', 'rgba(0, 217, 255, 0.25)');
      this.ui.cardInterceptor?.style.setProperty('border-color', 'rgba(255, 42, 68, 0.25)');
      this.ui.cardElimination?.style.setProperty('border-color', 'rgba(255, 145, 0, 0.25)');
      this.toast('MODE: 4-CAR RIVAL SPRINT (1,500M)', 'gold');
    };
    const selectTimeAttack = () => {
      this.gameMode = 'TIME_ATTACK';
      this.ui.modeTimeAttackBtn?.classList.add('active');
      if (this.ui.modeTimeAttackBtn) this.ui.modeTimeAttackBtn.textContent = 'SELECTED • TIME ATTACK';
      this.ui.modeEndlessBtn?.classList.remove('active');
      if (this.ui.modeEndlessBtn) this.ui.modeEndlessBtn.textContent = 'SELECT ENDLESS';
      this.ui.modeSprintBtn?.classList.remove('active');
      if (this.ui.modeSprintBtn) this.ui.modeSprintBtn.textContent = 'SELECT SPRINT';
      this.ui.modeInterceptorBtn?.classList.remove('active');
      if (this.ui.modeInterceptorBtn) this.ui.modeInterceptorBtn.textContent = 'SELECT INTERCEPTOR';
      this.ui.modeEliminationBtn?.classList.remove('active');
      if (this.ui.modeEliminationBtn) this.ui.modeEliminationBtn.textContent = 'SELECT ELIMINATION';
      cardTimeAttack?.style.setProperty('border-color', 'var(--neon-cyan)');
      cardEndless?.style.setProperty('border-color', 'rgba(0, 217, 255, 0.25)');
      cardSprint?.style.setProperty('border-color', 'rgba(255, 42, 133, 0.25)');
      this.ui.cardInterceptor?.style.setProperty('border-color', 'rgba(255, 42, 68, 0.25)');
      this.ui.cardElimination?.style.setProperty('border-color', 'rgba(255, 145, 0, 0.25)');
      updateTimeAttackPbDisplay();
      this.toast(`MODE: TIME ATTACK (${(this.timeAttackCourseLength || 2000).toLocaleString()}M GHOST)`, 'cyan');
    };

    this.ui.modeEndlessBtn?.addEventListener('click', (e) => { e.stopPropagation(); selectEndless(); });
    cardEndless?.addEventListener('click', selectEndless);
    this.ui.modeSprintBtn?.addEventListener('click', (e) => { e.stopPropagation(); selectSprint(); });
    cardSprint?.addEventListener('click', selectSprint);
    this.ui.modeTimeAttackBtn?.addEventListener('click', (e) => { e.stopPropagation(); selectTimeAttack(); });
    cardTimeAttack?.addEventListener('click', selectTimeAttack);
    this.ui.modeInterceptorBtn?.addEventListener('click', (e) => { e.stopPropagation(); this.selectInterceptor(); });
    this.ui.cardInterceptor?.addEventListener('click', () => this.selectInterceptor());
    this.ui.modeEliminationBtn?.addEventListener('click', (e) => { e.stopPropagation(); this.selectElimination(); });
    this.ui.cardElimination?.addEventListener('click', () => this.selectElimination());
    this.ui.spikesBtn?.addEventListener('click', (e) => { e.stopPropagation(); this.deploySpikeStrip(); });
    this.ui.sirenBtn?.addEventListener('click', (e) => { e.stopPropagation(); this.toggleSiren(); });

    this.ui.timeattackCourse2000?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.timeAttackCourseLength = 2000;
      this.ui.timeattackCourse2000.classList.add('active');
      this.ui.timeattackCourse5000?.classList.remove('active');
      this.ui.timeattackCourse2000.style.background = 'rgba(0,217,255,0.2)';
      this.ui.timeattackCourse2000.style.borderColor = 'var(--neon-cyan)';
      this.ui.timeattackCourse2000.style.color = '#fff';
      if (this.ui.timeattackCourse5000) {
        this.ui.timeattackCourse5000.style.background = 'rgba(255,255,255,0.06)';
        this.ui.timeattackCourse5000.style.borderColor = 'rgba(255,255,255,0.2)';
        this.ui.timeattackCourse5000.style.color = '#8fa0b5';
      }
      updateTimeAttackPbDisplay();
      selectTimeAttack();
    });

    this.ui.timeattackCourse5000?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.timeAttackCourseLength = 5000;
      this.ui.timeattackCourse5000.classList.add('active');
      this.ui.timeattackCourse2000?.classList.remove('active');
      this.ui.timeattackCourse5000.style.background = 'rgba(0,217,255,0.2)';
      this.ui.timeattackCourse5000.style.borderColor = 'var(--neon-cyan)';
      this.ui.timeattackCourse5000.style.color = '#fff';
      if (this.ui.timeattackCourse2000) {
        this.ui.timeattackCourse2000.style.background = 'rgba(255,255,255,0.06)';
        this.ui.timeattackCourse2000.style.borderColor = 'rgba(255,255,255,0.2)';
        this.ui.timeattackCourse2000.style.color = '#8fa0b5';
      }
      updateTimeAttackPbDisplay();
      selectTimeAttack();
    });

    updateTimeAttackPbDisplay();

    this.ui.biomeBtns?.forEach(b => {
      b.addEventListener('click', () => {
        this.currentBiome = b.dataset.biome;
        this.ui.biomeBtns.forEach(btn => btn.classList.remove('active'));
        b.classList.add('active');
        this.world.setBiome(this.currentBiome);
        this.toast(`BIOME: ${this.currentBiome.toUpperCase()}`, 'cyan');
      });
    });

    // 3D Turntable Drag Interaction & Spatial Parallax
    window.addEventListener('pointerdown', e => {
      if (this.state === 'MENU') {
        if (e.target.closest('#menu-left-card') || e.target.closest('#menu-right-card') || e.target.closest('#menu-bottom-dock') || e.target.closest('.menu-top-header')) {
          return;
        }
        this.isDraggingMenuTurntable = true;
        this.lastDragX = e.clientX;
      } else if (this.state === 'GARAGE') {
        if (e.target.closest('#garage-tuning-panel') || e.target.closest('#garage-car-dock') || e.target.closest('.garage-top-bar')) {
          return;
        }
        this.isDraggingTurntable = true;
        this.lastDragX = e.clientX;
      }
    });

    window.addEventListener('pointermove', e => {
      if (this.state === 'MENU') {
        if (this.isDraggingMenuTurntable && this.player.chassis) {
          const dx = e.clientX - this.lastDragX;
          this.lastDragX = e.clientX;
          this.turntableAngle += dx * 0.012;
          this.player.chassis.rotation.y = this.turntableAngle;
          if (this.turntableMesh) this.turntableMesh.rotation.y = this.turntableAngle;
        }
      } else if (this.state === 'GARAGE' && this.isDraggingTurntable && this.player.chassis) {
        const dx = e.clientX - this.lastDragX;
        this.lastDragX = e.clientX;
        this.turntableAngle += dx * 0.012;
        this.player.chassis.rotation.y = this.turntableAngle;
        if (this.turntableMesh) this.turntableMesh.rotation.y = this.turntableAngle;
      }
    });

    window.addEventListener('pointerup', () => {
      this.isDraggingMenuTurntable = false;
      this.isDraggingTurntable = false;
    });

    // Garage Dyno Test Benchmark & Day 13 Showroom Controls
    this.ui.garageDynoBtn?.addEventListener('click', () => this.runDynoBenchmark());
    this.ui.garageDoorsBtn?.addEventListener('click', () => this.toggleGarageDoors());
    this.ui.garageBonnetBtn?.addEventListener('click', () => this.toggleGarageBonnet());
    this.ui.camPresetBtns?.forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.preset) this.setCameraPreset(btn.dataset.preset);
      });
    });
  }

  setCameraPreset(presetKey) {
    if (!SHOWROOM_CAMERA_PRESETS[presetKey]) return;
    this.activeCameraPreset = presetKey;
    const preset = SHOWROOM_CAMERA_PRESETS[presetKey];

    const carPos = this.player && this.player.mesh ? this.player.mesh.position : new THREE.Vector3(-1.4, 0.19, -8);
    this.cameraTargetPos.copy(carPos).add(preset.pos);
    this.cameraTargetLook.copy(carPos).add(preset.look);

    if (this.ui.camPresetBtns) {
      this.ui.camPresetBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.preset === presetKey);
      });
    }
    audio.play('gear_shift');
    this.toast(`SHOWROOM VIEW: ${preset.name.toUpperCase()}`, 'cyan');
  }

  toggleGarageDoors() {
    if (!this.player) return;
    const isOpen = this.player.toggleDoors();
    if (this.ui.garageDoorsBtn) {
      this.ui.garageDoorsBtn.classList.toggle('active', isOpen);
    }
    audio.play('whoosh');
    this.toast(isOpen ? 'SCISSOR DOORS: OPEN' : 'SCISSOR DOORS: CLOSED', 'gold');
  }

  toggleGarageBonnet() {
    if (!this.player) return;
    const isOpen = this.player.toggleBonnet();
    if (this.ui.garageBonnetBtn) {
      this.ui.garageBonnetBtn.classList.toggle('active', isOpen);
    }
    audio.play('whoosh');
    this.toast(isOpen ? 'ENGINE BONNET: OPEN (EXPOSED MID-ENGINE)' : 'ENGINE BONNET: CLOSED', 'gold');
  }

  renderDynoCurve(canvas, carId, activeRpm = null) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    const selCarId = carId || (this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : 'apex');
    const currentUpgrade = progression.data.upgrades[selCarId] || {};
    const dyno = calculateDynoCurveData(selCarId, currentUpgrade.topSpeed || 0);

    // Update readout badges in tuning sidebar
    if (this.ui.dynoValHp) this.ui.dynoValHp.textContent = `${dyno.peakHp} BHP`;
    if (this.ui.dynoRpmHp) this.ui.dynoRpmHp.textContent = `@ ${dyno.peakHpRpm.toLocaleString()} RPM`;
    if (this.ui.dynoValTorque) this.ui.dynoValTorque.textContent = `${dyno.peakTorque} Nm`;
    if (this.ui.dynoRpmTorque) this.ui.dynoRpmTorque.textContent = `@ ${dyno.peakTorqueRpm.toLocaleString()} RPM`;

    // Margins for axes
    const padL = 36;
    const padR = 14;
    const padT = 16;
    const padB = 22;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const maxRpm = dyno.maxRpm;
    const maxVal = Math.max(dyno.peakHp, dyno.peakTorque) * 1.15;

    // Draw dark grid lines & labels
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '9px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    // 4 horizontal grid lines
    for (let i = 0; i <= 4; i++) {
      const val = Math.round((maxVal / 4) * i);
      const y = padT + plotH - (val / maxVal) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      if (i > 0) ctx.fillText(`${val}`, padL - 5, y);
    }

    // Vertical RPM grid lines
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const rpmStep = maxRpm > 10000 ? 4000 : 2000;
    for (let r = 2000; r <= maxRpm; r += rpmStep) {
      const x = padL + (r / maxRpm) * plotW;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.fillText(`${(r / 1000).toFixed(0)}k`, x, padT + plotH + 4);
    }

    const samples = dyno.samples;
    if (!samples || samples.length === 0) return;

    // 1. Draw Torque Curve (Cyan Glow)
    ctx.save();
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const x = padL + (pt.rpm / maxRpm) * plotW;
      const y = padT + plotH - (pt.torque / maxVal) * plotH;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#00d9ff';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = 'rgba(0, 217, 255, 0.6)';
    ctx.shadowBlur = 8;
    ctx.stroke();

    // Area gradient under torque
    ctx.lineTo(padL + (samples[samples.length - 1].rpm / maxRpm) * plotW, padT + plotH);
    ctx.lineTo(padL + (samples[0].rpm / maxRpm) * plotW, padT + plotH);
    ctx.closePath();
    const gradTorque = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    gradTorque.addColorStop(0, 'rgba(0, 217, 255, 0.16)');
    gradTorque.addColorStop(1, 'rgba(0, 217, 255, 0.0)');
    ctx.fillStyle = gradTorque;
    ctx.fill();
    ctx.restore();

    // 2. Draw Horsepower Curve (Flame Red / Orange Glow)
    ctx.save();
    ctx.beginPath();
    samples.forEach((pt, idx) => {
      const x = padL + (pt.rpm / maxRpm) * plotW;
      const y = padT + plotH - (pt.hp / maxVal) * plotH;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#ff3b30';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = 'rgba(255, 59, 48, 0.65)';
    ctx.shadowBlur = 8;
    ctx.stroke();

    // Area gradient under HP
    ctx.lineTo(padL + (samples[samples.length - 1].rpm / maxRpm) * plotW, padT + plotH);
    ctx.lineTo(padL + (samples[0].rpm / maxRpm) * plotW, padT + plotH);
    ctx.closePath();
    const gradHp = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    gradHp.addColorStop(0, 'rgba(255, 59, 48, 0.20)');
    gradHp.addColorStop(1, 'rgba(255, 59, 48, 0.0)');
    ctx.fillStyle = gradHp;
    ctx.fill();
    ctx.restore();

    // Peak markers
    const peakTorqueX = padL + (dyno.peakTorqueRpm / maxRpm) * plotW;
    const peakTorqueY = padT + plotH - (dyno.peakTorque / maxVal) * plotH;
    ctx.fillStyle = '#00d9ff';
    ctx.beginPath();
    ctx.arc(peakTorqueX, peakTorqueY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    const peakHpX = padL + (dyno.peakHpRpm / maxRpm) * plotW;
    const peakHpY = padT + plotH - (dyno.peakHp / maxVal) * plotH;
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(peakHpX, peakHpY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // 3. Live Active Scanner Line (During dyno testing)
    if (activeRpm !== null) {
      const scanX = padL + (Math.min(activeRpm, maxRpm) / maxRpm) * plotW;
      ctx.save();
      ctx.strokeStyle = '#ffb800';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([4, 2]);
      ctx.shadowColor = '#ffb800';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(scanX, padT);
      ctx.lineTo(scanX, padT + plotH);
      ctx.stroke();
      ctx.restore();
    }
  }

  runDynoBenchmark() {
    if (this.isDynoTesting) return;
    this.isDynoTesting = true;
    this.toast('DYNO BENCHMARK ENGAGED — REV TO REDLINE', 'gold');
    audio.resume();
    audio.startEngine();

    const carId = this.garageVehicleList[this.garageIndex] || 'apex';
    const currentUpgrade = progression.data.upgrades[carId] || {};
    const dynoData = calculateDynoCurveData(carId, currentUpgrade.topSpeed || 0);

    let timer = 0;
    const interval = setInterval(() => {
      timer += 0.06;
      const progress = Math.min(1, timer / 3.2);
      const simulatedKmh = Math.floor(progress * 340);
      const simulatedRpm = Math.floor(dynoData.idleRpm + progress * (dynoData.maxRpm - dynoData.idleRpm));
      audio.updateEngine(simulatedKmh, progress > 0.6);

      // Render live sweep line across dyno chart canvas
      this.renderDynoCurve(this.ui.garageDynoCanvas, carId, simulatedRpm);
      if (this.ui.dynoLiveRpm) {
        this.ui.dynoLiveRpm.textContent = `REV: ${simulatedRpm.toLocaleString()} RPM`;
        this.ui.dynoLiveRpm.style.color = progress > 0.85 ? '#ff2a44' : (progress > 0.6 ? '#ffb800' : '#00ff88');
      }

      if (this.player.chassis) this.player.chassis.rotation.y += 0.08;
      if (this.turntableMesh) this.turntableMesh.rotation.y += 0.08;

      if (timer >= 3.2) {
        clearInterval(interval);
        this.isDynoTesting = false;
        audio.stopEngine();
        audio.resetTransmission();
        this.lastGear = 1;

        if (this.ui.dynoLiveRpm) {
          this.ui.dynoLiveRpm.textContent = `IDLE • ${dynoData.idleRpm.toLocaleString()} RPM`;
          this.ui.dynoLiveRpm.style.color = '#00ff88';
        }
        this.renderDynoCurve(this.ui.garageDynoCanvas, carId, null);

        // New Mechanisms State Reset
        this.heatLevel = 0;
        this.heatTimer = 0;
        this.draftCharge = 0;
        this.isDrafting = false;
        this.apexFlowTimer = 0;
        this.nearMissChain = 0;
        this.nearMissChainTimer = 0;
        this.nextSpeedTrapDistance = 450;
        this.policeActive = false;
        this.evasionTimer = 0;
        this.minPoliceDist = 999;
        this.empCooldown = 0;
        const sel = progression.data.selectedVehicle || 'apex';
        const carDef = VEHICLE_ROSTER[sel] || VEHICLE_ROSTER.apex;
        audio.setEngineProfile(carDef.engineProfile || 'v8');
        this.updateHeatHud();
        if (this.ui.gearBadge) this.ui.gearBadge.textContent = 'GEAR 1';

        const zeroToHundred = (2.25 + (10 - (dynoData.peakHp / 120)) * 0.15).toFixed(2);
        this.toast(`DYNO BENCHMARK: 0-100 IN ${zeroToHundred}s | ${dynoData.peakHp} BHP | ${dynoData.peakTorque} Nm`, 'cyan');
        audio.play('fever');
      }
    }, 60);
  }

  loadAssets() {
    const sel = progression.data.selectedVehicle || 'apex';
    const upg = progression.data.upgrades[sel] || {};
    this.player.setVehicle(sel, upg, progression.data.selectedPaint, progression.data.selectedGlow);

    // 1. Always load ONLY the selected player car at startup (other cars lazy-load on selection!)
    const selData = VEHICLE_ROSTER[sel] || VEHICLE_ROSTER.apex;
    const bootAssets = [];
    if (sel !== 'juggernaut' && sel !== 'lmp1' && selData.modelAsset) {
      bootAssets.push({ url: selData.modelAsset, keys: sel === 'apex' ? ['apex', 'player'] : [sel] });
    }

    // 2. Load lean traffic/obstacle/pickup GLBs ONLY on Mid/High (Potato uses ultra-fast low-poly procedural!)
    if (this.tierConfig && !this.tierConfig.useLowPolyTraffic) {
      bootAssets.push(
        { url: './assets/sports.glb', keys: ['sports', 'sedan-sports', 'spectre'] },
        { url: './assets/police.glb', keys: ['police'] },
        { url: './assets/suv.glb', keys: ['suv'] },
        { url: './assets/van.glb', keys: ['van'] },
        { url: './assets/taxi.glb', keys: ['taxi'] },
        { url: './assets/ambulance.glb', keys: ['ambulance'] },
        { url: './assets/delivery.glb', keys: ['delivery'] },
        { url: './assets/sedan.glb', keys: ['sedan'] },
        { url: './assets/construction-barrier.glb', keys: ['barrier'] },
        { url: './assets/construction-cone.glb', keys: ['cone'] },
        { url: './assets/coin-gold.glb', keys: ['coin'] }
      );
    }

    if (bootAssets.length === 0) {
      this._dismissPreloader('PROCEDURAL ENGINE READY');
      return;
    }

    // 4-second failsafe so preloader can NEVER hang if an asset stalls
    this._preloaderTimeout = setTimeout(() => {
      this._dismissPreloader('READY (PROCEDURAL FALLBACK)');
    }, 4000);

    bootAssets.forEach(entry => {
      const hasSel = entry.keys.includes(sel) || entry.keys.includes('player');
      this._loadUniqueGltf(entry.url, entry.keys, hasSel ? () => {
        this.player.rebuildCarModel();
      } : null);
    });
  }

  checkUrlChallenge() {
    if (typeof window !== 'undefined' && (window.location.hash === '#garage' || window.location.hash === '#shop')) {
      setTimeout(() => this.openGarage(), 150);
    }
    const challenge = progression.getChallengeDataFromUrl();
    this.activeChallenge = challenge || null;
    if (challenge) {
      this.world.setChallengeTarget(challenge.distance, challenge.name);
      if (this.ui.challengeBanner && this.ui.challengeBannerText) {
        this.ui.challengeBannerText.textContent = `CHALLENGE: BEAT ${challenge.name.toUpperCase()}'S ${challenge.distance.toLocaleString()}M RUN (+1,000 CR BONUS)`;
        this.ui.challengeBanner.classList.remove('hidden');
      }
      setTimeout(() => {
        this.toast(`CHALLENGE: Beat ${challenge.name}'s mark at ${challenge.distance}m!`, 'gold');
      }, 1000);
    }
  }

  // --- 3-2-1-GO COUNTDOWN & RUN LIFECYCLE ---
  startCountdown() {
    audio.resume();
    audio.resetTransmission();
    audio.startEngine();

    this.state = 'COUNTDOWN';
    this.countdownStep = 3;
    this.countdownTimer = 0;
    this.distance = 0;
    this.score = 0;
    this.multiplier = 1;
    this.multiplierTimer = 0;
    this.isFever = false;
    this.camShake = 0;

    progression.resetRunStats();
    this.traffic.clear();
    this.world.reset();
    if (this.npcCars) this.npcCars.forEach((npc, i) => { npc.reset(i * 35); npc.setVisible(this.tierConfig.id !== 'potato'); });
    if (this.pedestrianManager) this.pedestrianManager.setVisible(true);
    this.turntableAngle = 0;
    if (this.turntableMesh) this.turntableMesh.visible = false;

    const sel = progression.data.selectedVehicle || 'apex';
    const upg = progression.data.upgrades[sel] || {};
    this.player.setVehicle(sel, upg, progression.data.selectedPaint, progression.data.selectedGlow);
    this.player.reset();
    this.player.mesh.position.set(0, 0, -8);
    this.player.x = 0;
    this.lastGear = 1;

    // New Mechanisms State: Heat Level, Slipstream Drafting, Apex Flow, Speed Trap
    this.heatLevel = 0;
    this.heatTimer = 0;
    this.draftCharge = 0;
    this.isDrafting = false;
    this.apexFlowTimer = 0;
    this.nearMissChain = 0;
    this.nearMissChainTimer = 0;
    this.nextSpeedTrapDistance = 450;
    this.policeActive = false;
    this.evasionTimer = 0;
    this.minPoliceDist = 999;
    this.empCooldown = 0;
    const carDef = VEHICLE_ROSTER[sel] || VEHICLE_ROSTER.apex;
    audio.setEngineProfile(carDef.engineProfile || 'v8');
    this.updateHeatHud();
    if (this.ui.gearBadge) this.ui.gearBadge.textContent = 'GEAR 1';

    if (this.gameMode === 'SPRINT') {
      if (this.ui.racePosBox) this.ui.racePosBox.classList.remove('hidden');
      if (this.ui.timeattackBox) this.ui.timeattackBox.classList.add('hidden');
      if (this.ui.deltaSplitBox) this.ui.deltaSplitBox.classList.add('hidden');
      this.racePosition = 1;
      this.rivalCars = [
        { name: 'Viper GT', dist: 0, speed: 25.0 + Math.random() * 2.0 },
        { name: 'Shadow Racer', dist: 0, speed: 24.5 + Math.random() * 2.0 },
        { name: 'Ghost Interceptor', dist: 0, speed: 24.0 + Math.random() * 2.0 }
      ];
    } else if (this.gameMode === 'TIME_ATTACK') {
      if (this.ui.racePosBox) this.ui.racePosBox.classList.add('hidden');
      if (this.ui.timeattackBox) this.ui.timeattackBox.classList.remove('hidden');
      if (this.ui.deltaSplitBox) this.ui.deltaSplitBox.classList.remove('hidden');
      if (this.ui.timeattackTimer) this.ui.timeattackTimer.textContent = '00:00.00';
      if (this.ui.deltaSplit) {
        this.ui.deltaSplit.textContent = '--.--';
        this.ui.deltaSplit.style.color = '#8fa0b5';
      }
      this.rivalCars = [];
      this.timeAttackElapsed = 0;
      this.ghostRecordTimer = 0;
      this.recordedGhostSamples = [];
      this.currentRunSectorSplits = {};
      this.nextSectorMarker = 500;
      this.liveDeltaVsGhost = 0.0;
      this.activeGhostData = progression.getTimeAttackGhost ? progression.getTimeAttackGhost(this.timeAttackCourseLength) : null;
      if (this.ghostCarMesh) {
        this.ghostCarMesh.visible = Boolean(this.activeGhostData && this.activeGhostData.samples?.length > 0);
        this.ghostCarMesh.position.set(0, 0.19, -8);
      }
    } else if (this.gameMode === 'INTERCEPTOR') {
      if (this.ui.racePosBox) this.ui.racePosBox.classList.add('hidden');
      if (this.ui.timeattackBox) this.ui.timeattackBox.classList.add('hidden');
      if (this.ui.deltaSplitBox) this.ui.deltaSplitBox.classList.add('hidden');
      if (this.ghostCarMesh) this.ghostCarMesh.visible = false;
      if (this.ui.interceptorBox) this.ui.interceptorBox.classList.remove('hidden');
      if (this.ui.suspectTrackerBox) this.ui.suspectTrackerBox.classList.remove('hidden');
      if (this.ui.policeTacticalBox) this.ui.policeTacticalBox.classList.remove('hidden');
      if (this.ui.interceptorTimer) this.ui.interceptorTimer.textContent = '03:00.00';
      if (this.ui.suspectsCount) this.ui.suspectsCount.textContent = '0/3 BUSTED';
      if (this.ui.spikesBtn) this.ui.spikesBtn.textContent = '[Q] SPIKES (2)';
      if (this.ui.sirenBtn) {
        this.ui.sirenBtn.textContent = '[E] SIREN: ON';
        this.ui.sirenBtn.style.color = '#00f0ff';
      }

      this.interceptorTimer = 180.0;
      this.interceptorTakedowns = 0;
      this.spikeStripsAvailable = 2;
      this.spikeCooldown = 0.0;
      this.sirenActive = true;
      this.slowMoTimer = 0.0;
      this.timeDilation = 1.0;
      this.rivalCars = [];
      this.clearSpikeStrips();
      this.initPoliceLightbar();
      this.initInterceptorSuspects();

      audio.startPoliceSiren(0.85);
      audio.playPoliceRadio('dispatch');
    } else if (this.gameMode === 'ELIMINATION') {
      if (this.ui.racePosBox) this.ui.racePosBox.classList.add('hidden');
      if (this.ui.timeattackBox) this.ui.timeattackBox.classList.add('hidden');
      if (this.ui.deltaSplitBox) this.ui.deltaSplitBox.classList.add('hidden');
      if (this.ui.interceptorBox) this.ui.interceptorBox.classList.add('hidden');
      if (this.ui.suspectTrackerBox) this.ui.suspectTrackerBox.classList.add('hidden');
      if (this.ui.policeTacticalBox) this.ui.policeTacticalBox.classList.add('hidden');
      if (this.ghostCarMesh) this.ghostCarMesh.visible = false;
      this.removePoliceLightbar();
      this.clearInterceptorSuspects();
      this.clearSpikeStrips();
      this.rivalCars = [];

      if (this.ui.eliminationBox) this.ui.eliminationBox.classList.remove('hidden');
      if (this.ui.eliminationPowerupBox) this.ui.eliminationPowerupBox.classList.remove('hidden');
      if (this.ui.eliminationTimer) this.ui.eliminationTimer.textContent = '30.0s';
      if (this.ui.eliminationSurvivors) this.ui.eliminationSurvivors.textContent = '8/8 LEFT';
      if (this.ui.eliminationRank) this.ui.eliminationRank.textContent = 'POS: 1ST';
      if (this.ui.eliminationDanger) this.ui.eliminationDanger.classList.add('hidden');

      this.initEliminationGrid();
    } else {
      if (this.ui.racePosBox) this.ui.racePosBox.classList.add('hidden');
      if (this.ui.timeattackBox) this.ui.timeattackBox.classList.add('hidden');
      if (this.ui.deltaSplitBox) this.ui.deltaSplitBox.classList.add('hidden');
      if (this.ui.interceptorBox) this.ui.interceptorBox.classList.add('hidden');
      if (this.ui.suspectTrackerBox) this.ui.suspectTrackerBox.classList.add('hidden');
      if (this.ui.policeTacticalBox) this.ui.policeTacticalBox.classList.add('hidden');
      if (this.ui.eliminationBox) this.ui.eliminationBox.classList.add('hidden');
      if (this.ui.eliminationPowerupBox) this.ui.eliminationPowerupBox.classList.add('hidden');
      if (this.ghostCarMesh) this.ghostCarMesh.visible = false;
      this.removePoliceLightbar();
      this.clearInterceptorSuspects();
      this.clearSpikeStrips();
      this.clearEliminationGrid();
      this.rivalCars = [];
    }

    this.ui.menuModal.classList.add('hidden');
    this.ui.gameoverModal.classList.add('hidden');
    this.ui.pauseModal.classList.add('hidden');
    this.ui.hud.classList.remove('hidden');
    if (this.ui.overlayRedAlert) this.ui.overlayRedAlert.classList.add('hidden');
    this.updateHud(0);

    this.ui.countdownOverlay.classList.add('show');
    this.ui.countdownText.textContent = '3';
    this.ui.countdownText.classList.remove('go');
    audio.play('countdown_tick');

    // Pre-race beauty camera position
    this.camera.position.set(-4.2, 2.8, -13);
    this.camera.lookAt(0, 0.8, -8);
  }

  startRun() {
    this.state = 'RUNNING';
    this.ui.menuModal?.classList.add('hidden');
    this.ui.gameoverModal?.classList.add('hidden');
    this.ui.pauseModal?.classList.add('hidden');
    this.ui.hud?.classList.remove('hidden');
    this.ui.mobileControls?.classList.remove('hidden');
    this.ui.mobileInterceptorCluster?.classList.toggle('hidden', this.gameMode !== 'INTERCEPTOR');
    this._runStartedAt = Date.now();
    if ((progression.data.totalRuns || 0) === 0 && this.ui.firstRunHint) {
      this.ui.firstRunHint.classList.remove('hidden');
      clearTimeout(this._firstRunHintTimer);
      this._firstRunHintTimer = setTimeout(() => {
        this.ui.firstRunHint?.classList.add('hidden');
      }, 3700);
    }
    window.ValixisTelemetry?.trackEvent?.('run_start', {
      gameId: 'road-riot',
      mode: this.gameMode,
      biome: this.world?.currentTheme || 'midnight',
      vehicle: this.player?.currentVehicleId || 'apex',
      tier: this.tierConfig?.id || 'mid',
      challenged: Boolean(this.activeChallenge)
    });
    if (this.turntableMesh) this.turntableMesh.visible = false;
    this.ui.countdownOverlay.classList.remove('show');
    this.distance = 0;
    this.score = 0;
    this.multiplier = 1;
    this.multiplierTimer = 0;
    this.isFever = false;
    this.camShake = 0;
    this.turntableAngle = 0;
    this.player.mesh.rotation.set(0, 0, 0);
    if (this.player.chassis) this.player.chassis.rotation.set(0, 0, 0);

    // Calibrate Checkpoint Distance:
    // Sprint Mode: Exactly halfway through the 1,500m race (750m)!
    // Time Attack Mode: Sector checkpoints every 500m!
    // Interceptor Mode: 1000m checkpoints
    // Elimination Mode: Survival battle, 1500m milestone markers
    // Endless Mode: Quick to reach (380m, ~12-15s), repeats every 850m!
    if (this.gameMode === 'SPRINT') {
      this.sprintTargetDistance = 1500;
      this.checkpointDistance = 750;
      this.checkpointInterval = 2000;
    } else if (this.gameMode === 'TIME_ATTACK') {
      this.checkpointDistance = 500;
      this.checkpointInterval = 500;
    } else if (this.gameMode === 'INTERCEPTOR') {
      this.checkpointDistance = 1000;
      this.checkpointInterval = 1000;
      if (!this.policeLightbarGroup) this.initPoliceLightbar();
      if (!this.interceptorSuspects || this.interceptorSuspects.length === 0) this.initInterceptorSuspects();
      if (this.ui.interceptorBox) this.ui.interceptorBox.classList.remove('hidden');
      if (this.ui.suspectTrackerBox) this.ui.suspectTrackerBox.classList.remove('hidden');
      if (this.ui.policeTacticalBox) this.ui.policeTacticalBox.classList.remove('hidden');
    } else if (this.gameMode === 'ELIMINATION') {
      this.checkpointDistance = 1500;
      this.checkpointInterval = 1500;
      if (!this.eliminationRivals || this.eliminationRivals.length === 0) this.initEliminationGrid();
      if (this.ui.eliminationBox) this.ui.eliminationBox.classList.remove('hidden');
      if (this.ui.eliminationPowerupBox) this.ui.eliminationPowerupBox.classList.remove('hidden');
    } else {
      this.checkpointDistance = 380;
      this.checkpointInterval = 850;
    }
    if (this.ui.checkpointBanner) this.ui.checkpointBanner.classList.add('hidden');

    audio.startMusic();
    audio.play('boost');
    this.toast('GREEN LIGHT! GO GO GO!', 'green');
    this.vibrate(100);
  }

  gameOver(isSprintFinish = false, isWinner = false) {
    this.state = 'GAMEOVER';
    if (this.ui.checkpointBanner) this.ui.checkpointBanner.classList.add('hidden');
    if (this.ui.overlayRedAlert) this.ui.overlayRedAlert.classList.add('hidden');
    if (this.ui.draftingContainer) this.ui.draftingContainer.classList.add('hidden');
    if (this.ui.apexFlowOverlay) this.ui.apexFlowOverlay.classList.add('hidden');
    if (this.ui.speedTrapFlash) this.ui.speedTrapFlash.classList.add('hidden');
    audio.stopPoliceSiren();
    audio.updateDraftingVortex(0);
    audio.stopEngine();
    audio.stopMusic();

    if (isSprintFinish) {
      audio.play('fever');
      this.vibrate([100, 100, 300]);
    } else {
      audio.play('collision');
      this.vibrate([100, 50, 200]);
    }

    if (this.ui.gameoverStatusEyebrow) {
      if (this.gameMode === 'INTERCEPTOR') {
        this.ui.gameoverStatusEyebrow.textContent = isWinner ? 'MISSION ACCOMPLISHED — ALL OUTLAWS APPREHENDED' : `PURSUIT TERMINATED — ${this.interceptorTakedowns}/3 SUSPECTS BUSTED`;
        this.ui.gameoverStatusEyebrow.style.color = isWinner ? '#00ff88' : '#ff2a44';
      } else if (this.gameMode === 'ELIMINATION') {
        const rank = this.getEliminationTelemetry ? this.getEliminationTelemetry().playerRank : 1;
        this.ui.gameoverStatusEyebrow.textContent = isWinner ? 'VICTORY — 8-CAR BATTLE CHAMPION' : `ELIMINATED — POSITION ${rank}/8`;
        this.ui.gameoverStatusEyebrow.style.color = isWinner ? '#00ff88' : '#ff2a44';
      } else if (this.gameMode === 'TIME_ATTACK' && isSprintFinish) {
        this.ui.gameoverStatusEyebrow.textContent = isWinner ? `TIME ATTACK — NEW RECORD! (${this.timeAttackCourseLength}M)` : `TIME ATTACK COMPLETE (${this.timeAttackCourseLength}M)`;
        this.ui.gameoverStatusEyebrow.style.color = isWinner ? '#00ff88' : '#00d9ff';
      } else if (isSprintFinish) {
        this.ui.gameoverStatusEyebrow.textContent = isWinner ? '1ST PLACE FINISH — SPRINT CHAMPION' : `SPRINT FINISHED — ${this.racePosition}TH PLACE`;
        this.ui.gameoverStatusEyebrow.style.color = isWinner ? '#00ff88' : '#ffb800';
      } else {
        this.ui.gameoverStatusEyebrow.textContent = 'RUN TERMINATED';
        this.ui.gameoverStatusEyebrow.style.color = '#ff2a85';
      }
    }
    if (this.ui.gameoverStatusTitle) {
      if (this.gameMode === 'INTERCEPTOR') {
        this.ui.gameoverStatusTitle.textContent = isWinner ? 'INTERCEPTOR HERO' : 'PURSUIT SUSPENDED';
      } else if (this.gameMode === 'ELIMINATION') {
        this.ui.gameoverStatusTitle.textContent = isWinner ? 'CHAMPION PODIUM' : 'ELIMINATED!';
      } else if (this.gameMode === 'TIME_ATTACK' && isSprintFinish) {
        this.ui.gameoverStatusTitle.textContent = isWinner ? 'NEW LAP RECORD!' : 'COURSE COMPLETE';
      } else {
        this.ui.gameoverStatusTitle.textContent = isSprintFinish ? (isWinner ? 'VICTORY PODIUM' : 'RACE COMPLETE') : 'DRIVER RECORD';
      }
    }

    const previousBestDist = progression.data.bestDistance || 0;
    const handle = progression.getDriverHandle();
    progression.activeRunStats.distance = this.distance;
    progression.activeRunStats.score = this.score;
    progression.recordRunEnd();
    if (this.gameMode === 'ENDLESS') {
      progression.recordEndlessLeaderboard(this.distance, this.score, handle, this.player.currentVehicleId);
    }
    if (this.ui.driverHandleInput) {
      this.ui.driverHandleInput.value = progression.data.driverHandle || '';
    }
    if (this.ui.runPbDelta) {
      this.ui.runPbDelta.classList.remove('hidden', 'behind');
      const delta = Math.floor(this.distance - previousBestDist);
      if (this.distance > previousBestDist && this.distance > 10) {
        this.ui.runPbDelta.textContent = previousBestDist > 0 ? `NEW PERSONAL BEST! +${delta.toLocaleString()}M` : 'FIRST RUN COMPLETE — SET A NEW RECORD!';
      } else {
        this.ui.runPbDelta.classList.add('behind');
        this.ui.runPbDelta.textContent = `${Math.max(1, Math.floor(previousBestDist - this.distance)).toLocaleString()}M TO BEAT PERSONAL BEST`;
      }
    }
    window.ValixisTelemetry?.trackEvent?.('run_end', {
      gameId: 'road-riot',
      mode: this.gameMode,
      distance: Math.floor(this.distance),
      score: Math.floor(this.score),
      topSpeed: Math.round(progression.activeRunStats.topSpeed),
      isWinner: Boolean(isWinner),
      durationSec: this._runStartedAt ? Math.round((Date.now() - this._runStartedAt) / 1000) : 0
    });

    this.ui.runDist.textContent = `${Math.floor(this.distance)}m`;
    this.ui.runScore.textContent = this.score.toLocaleString();
    this.ui.runSpeed.textContent = `${Math.round(progression.activeRunStats.topSpeed)} KM/H`;
    this.ui.runNearMiss.textContent = progression.activeRunStats.nearMisses;
    this.ui.runCoinsAwarded.textContent = `+${progression.activeRunStats.coinsEarned} COINS`;

    if (this.ui.runDriftPts) this.ui.runDriftPts.textContent = progression.activeRunStats.driftPoints.toLocaleString();
    if (this.ui.runRampsJumped) this.ui.runRampsJumped.textContent = progression.activeRunStats.rampsJumped;
    if (this.ui.runDamageTaken) this.ui.runDamageTaken.textContent = `${Math.round(progression.activeRunStats.damageTaken)} HP`;

    const rank = progression.getRank(this.distance);
    this.ui.runRank.textContent = rank.title;
    this.ui.runRank.style.color = rank.color;

    if (this.ui.gameoverCareerBreakdown) {
      const s = progression.activeRunStats;
      const mp = progression.getMileagePassStatus();
      const mileagePct = Math.min(100, Math.round((mp.totalMileageKm / 150) * 100));
      const readyBounties = progression.data.dailyQuests.filter(q => !q.claimed && q.current >= q.target).length;
      this.ui.gameoverCareerBreakdown.innerHTML = `
        <div style="display:flex; justify-content:space-between; margin-bottom:6px; color:#00ff88; font-weight:800;">
          <span>RUN ECONOMY &amp; SEASON PASS</span>
          <span>+${s.coinsEarned} CR EARNED</span>
        </div>
        <div style="display:flex; justify-content:space-between; color:#94a3b8; margin-bottom:6px;">
          <span>NEAR MISSES: ${s.nearMisses} &bull; SLINGSHOTS: ${s.slingshots || 0} &bull; TRAPS: ${s.speedTraps || 0}</span>
          <span>${readyBounties > 0 ? `${readyBounties} BOUNTY READY` : 'PASS TIER ' + mp.currentTier + '/30'}</span>
        </div>
        <div style="height:5px; background:rgba(255,255,255,0.08); border-radius:4px; overflow:hidden;">
          <div style="width:${mileagePct}%; height:100%; background:linear-gradient(90deg, #00d9ff, #00ff88);"></div>
        </div>
      `;
    }

    this.ui.hud.classList.add('hidden');
    this.ui.mobileInterceptorCluster?.classList.add('hidden');
    this.ui.firstRunHint?.classList.add('hidden');
    this.ui.gameoverModal.classList.remove('hidden');
  }

  togglePause() {
    if (this.state === 'RUNNING') {
      this.state = 'PAUSED';
      audio.stopEngine();
      audio.stopMusic();
      this.ui.pauseModal.classList.remove('hidden');
      this.ui.mobileControls?.classList.add('hidden');
    } else if (this.state === 'PAUSED') {
      this.state = 'RUNNING';
      audio.startEngine();
      audio.startMusic();
      this.ui.pauseModal.classList.add('hidden');
      this.ui.mobileControls?.classList.remove('hidden');
    }
  }

  openSettings() {
    this.ui.settingsModal.classList.remove('hidden');
  }

  closeSettings() {
    this.ui.settingsModal.classList.add('hidden');
  }

  toast(text, theme = 'cyan') {
    const el = document.createElement('div');
    el.className = `floating-toast ${theme}`;
    el.textContent = text;
    this.ui.announcer.appendChild(el);
    setTimeout(() => el.remove(), 1900);
  }

  spawnScorePopup(text, color = '#00ff88') {
    // Suppressed center-screen score popups to keep road and car visibility 100% clean & unobstructed
    return;
  }

  triggerHapticChannel(channel, options = {}) {
    return this.haptics.trigger(channel, options, {
      hapticEnabled: progression.data.settings.hapticFeedbackEnabled !== false,
      gamepadRumbleEnabled: Boolean(progression.data.settings.gamepadRumbleEnabled)
    });
  }

  vibrate(pattern) {
    const dur = Array.isArray(pattern) ? pattern[0] : (pattern || 60);
    this.triggerHapticChannel('impact', {
      vibratePattern: pattern,
      weakMagnitude: 0.6,
      strongMagnitude: 0.8,
      durationMs: dur
    });
  }

  openGarage() {
    this.state = 'GARAGE';
    this.ui.hud.classList.add('hidden');
    this.ui.menuModal.classList.add('hidden');
    this.ui.gameoverModal.classList.add('hidden');
    this.ui.garageCoins.textContent = progression.data.coins.toLocaleString();

    // Show Turntable Platform & Frame 3D Car in the open left viewport
    if (this.turntableMesh) {
      this.turntableMesh.position.set(-1.4, 0, -8);
      this.turntableMesh.visible = true;
    }
    if (this.pedestrianManager) this.pedestrianManager.setVisible(false);
    if (this.npcCars) this.npcCars.forEach(n => n.setVisible(false));
    this.player.mesh.position.set(-1.4, 0.19, -8);
    this.player.x = -1.4;
    this.turntableAngle = 2.45;
    if (this.player.chassis) {
      this.player.chassis.position.set(0, 0, 0);
      this.player.chassis.rotation.set(0, 2.45, 0);
    }

    // Set Showroom Beauty View Camera framed for unobstructed car view
    this.activeCameraPreset = 'front_three_quarter';
    const preset = SHOWROOM_CAMERA_PRESETS.front_three_quarter;
    this.cameraTargetPos.copy(this.player.mesh.position).add(preset.pos);
    this.cameraTargetLook.copy(this.player.mesh.position).add(preset.look);
    this.cameraCurrentLook.copy(this.cameraTargetLook);
    this.camera.position.copy(this.cameraTargetPos);
    this.camera.lookAt(this.cameraCurrentLook);

    if (this.ui.camPresetBtns) {
      this.ui.camPresetBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.preset === 'front_three_quarter');
      });
    }

    if (this.ui.garageDoorsBtn) {
      this.ui.garageDoorsBtn.classList.toggle('active', Boolean(this.player.doorsOpen));
    }
    if (this.ui.garageBonnetBtn) {
      this.ui.garageBonnetBtn.classList.toggle('active', Boolean(this.player.bonnetOpen));
    }

    this.garageIndex = this.garageVehicleList.indexOf(progression.data.selectedVehicle);
    if (this.garageIndex < 0) this.garageIndex = 0;

    this.ui.garageTuningPanel?.classList.remove('minimized');
    if (this.ui.tabViewCarBtn) {
      this.ui.tabViewCarBtn.textContent = '👁 3D VIEW';
      this.ui.tabViewCarBtn.classList.remove('active');
    }

    this.ui.garageModal.classList.remove('hidden');
    this.renderGarageCarousel();
  }

  closeGarage() {
    this.ui.garageModal.classList.add('hidden');

    if (this.state === 'GARAGE') {
      this.state = 'MENU';
      if (this.turntableMesh) {
        this.turntableMesh.position.set(-0.5, 0, -8);
        this.turntableMesh.visible = true;
      }
      this.player.mesh.position.set(-0.5, 0.19, -8);
      this.player.x = -0.5;
      this.turntableAngle = 2.45;
      if (this.player.chassis) {
        this.player.chassis.position.set(0, 0, 0);
        this.player.chassis.rotation.set(0, 2.45, 0);
      }

      this.camera.position.set(-0.5, 1.85, -3.2);
      this.camera.lookAt(-0.5, 0.75, -8);
      this.ui.menuModal.classList.remove('hidden');
      this.menuVehicleIndex = this.garageVehicleList.indexOf(progression.data.selectedVehicle);
      if (this.menuVehicleIndex < 0) this.menuVehicleIndex = 0;
      this.updateMenuVehicleDisplay();
    } else {
      if (this.turntableMesh) this.turntableMesh.visible = false;
      this.player.mesh.position.set(0, 0, -8);
      this.player.mesh.rotation.set(0, 0, 0);
      this.player.x = 0;
    }
  }

  updateMenuHeader() {
    if (this.ui.menuCoins) this.ui.menuCoins.textContent = progression.data.coins.toLocaleString();
    if (this.ui.menuEquippedCar) {
      const curCar = VEHICLE_ROSTER[progression.data.selectedVehicle] || VEHICLE_ROSTER.apex;
      this.ui.menuEquippedCar.textContent = curCar.name.toUpperCase();
    }
  }

  updateMenuVehicleDisplay() {
    this.updateMenuHeader();
    const carId = this.garageVehicleList[this.menuVehicleIndex] || progression.data.selectedVehicle || 'apex';
    const car = VEHICLE_ROSTER[carId] || VEHICLE_ROSTER.apex;
    const isUnlocked = progression.data.unlockedVehicles.includes(carId);

    if (isUnlocked && progression.data.selectedVehicle !== carId) {
      progression.data.selectedVehicle = carId;
      progression.save();
    }

    this.ensureVehicleAssetLoaded(carId);
    this.player.setVehicle(
      carId,
      progression.data.upgrades[carId] || {},
      progression.data.selectedPaint,
      progression.data.selectedGlow
    );

    if (this.ui.menuEquippedCar) {
      this.ui.menuEquippedCar.textContent = car.name.toUpperCase();
    }
    if (this.ui.menuCarTierBadge) {
      this.ui.menuCarTierBadge.textContent = car.tier.toUpperCase();
    }
    if (this.ui.menuCarThumb) {
      this.ui.menuCarThumb.src = this._getPreviewPath(carId);
      this.ui.menuCarThumb.alt = car.name;
    }

    const upg = progression.data.upgrades[carId] || { topSpeed: 0, accel: 0, handling: 0, nitro: 0, armor: 0 };
    const curSpeed = Math.round(car.baseStats.topSpeed * 9 + (upg.topSpeed || 0) * 15);
    const curAccel = Math.min(10, (car.baseStats.accel * 0.22 + (upg.accel || 0) * 0.4)).toFixed(1);
    const curHandling = (car.baseStats.handling * 0.24 + (upg.handling || 0) * 0.3);
    const curNitro = Math.round(car.baseStats.nitro + (upg.nitro || 0) * 12);
    const curArmor = Math.round(car.baseStats.armor + (upg.armor || 0) * 25);

    const speedPct = Math.min(100, Math.round((curSpeed / 390) * 100));
    const accelPct = Math.min(100, Math.round((curAccel / 10) * 100));
    const handlingPct = Math.min(100, Math.round((curHandling / 10) * 100));
    const nitroPct = Math.min(100, Math.round((curNitro / 120) * 100));
    const armorPct = Math.min(100, Math.round((curArmor / 280) * 100));

    if (this.ui.menuStatSpeed) this.ui.menuStatSpeed.style.width = `${speedPct}%`;
    if (this.ui.menuValSpeed) this.ui.menuValSpeed.textContent = `${curSpeed} KM/H`;

    if (this.ui.menuStatAccel) this.ui.menuStatAccel.style.width = `${accelPct}%`;
    if (this.ui.menuValAccel) this.ui.menuValAccel.textContent = `${(4.8 - (curAccel * 0.25)).toFixed(1)}s`;

    if (this.ui.menuStatHandling) this.ui.menuStatHandling.style.width = `${handlingPct}%`;
    if (this.ui.menuValHandling) this.ui.menuValHandling.textContent = curHandling > 8.0 ? 'PRECISION' : curHandling > 6.5 ? 'SPORT' : 'STANDARD';

    if (this.ui.menuStatNitro) this.ui.menuStatNitro.style.width = `${nitroPct}%`;
    if (this.ui.menuValNitro) this.ui.menuValNitro.textContent = `${curNitro} N2O`;

    if (this.ui.menuStatArmor) this.ui.menuStatArmor.style.width = `${armorPct}%`;
    if (this.ui.menuValArmor) this.ui.menuValArmor.textContent = `${curArmor} HP`;
  }

  renderGarageCarousel() {
    const carId = this.garageVehicleList[this.garageIndex] || 'apex';
    const car = VEHICLE_ROSTER[carId] || VEHICLE_ROSTER.apex;
    const isUnlocked = progression.data.unlockedVehicles.includes(carId);
    const isSelected = progression.data.selectedVehicle === carId;

    // Live 3D car preview on turntable with per-vehicle Day 23 livery
    const livery = progression.getVehicleLivery(carId);
    this.player.setVehicle(
      carId,
      progression.data.upgrades[carId] || {},
      livery.paint,
      livery.glow,
      livery
    );
    audio.setEngineProfile(car.engineProfile || 'v8');

    // Sync UI swatch & pill active states for this vehicle
    const paintHexStr = livery.paint.toString(16).padStart(6, '0');
    const glowHexStr = livery.glow.toString(16).padStart(6, '0');
    this.ui.paintSwatches?.forEach(s => s.classList.toggle('active', s.dataset.color === paintHexStr));
    this.ui.paintFinishBtns?.forEach(b => b.classList.toggle('active', b.dataset.finish === livery.finish));
    this.ui.liveryDecalBtns?.forEach(b => b.classList.toggle('active', b.dataset.decal === livery.decal));
    this.ui.glowSwatches?.forEach(s => s.classList.toggle('active', s.dataset.color === glowHexStr));
    this.ui.glowModeBtns?.forEach(b => b.classList.toggle('active', b.dataset.glowMode === livery.glowMode));

    this.ui.garageCoins.textContent = progression.data.coins.toLocaleString();
    this.ui.garageCarTitle.textContent = car.name;
    this.ui.garageCarTier.textContent = car.tier;
    this.ui.garageCarDesc.textContent = car.desc;

    if (this.ui.garageCarPrice) {
      if (isSelected) {
        this.ui.garageCarPrice.textContent = 'CURRENTLY EQUIPPED';
        this.ui.garageCarPrice.style.color = '#ffb800';
        this.ui.garageCarPrice.style.borderColor = 'rgba(255, 184, 0, 0.5)';
        this.ui.garageCarPrice.style.background = 'rgba(255, 184, 0, 0.18)';
      } else if (isUnlocked) {
        this.ui.garageCarPrice.textContent = 'OWNED IN GARAGE';
        this.ui.garageCarPrice.style.color = '#00ff88';
        this.ui.garageCarPrice.style.borderColor = 'rgba(0, 255, 136, 0.5)';
        this.ui.garageCarPrice.style.background = 'rgba(0, 255, 136, 0.18)';
      } else {
        this.ui.garageCarPrice.textContent = `${car.cost.toLocaleString()} CREDITS`;
        this.ui.garageCarPrice.style.color = '#cbd5e1';
        this.ui.garageCarPrice.style.borderColor = 'rgba(255, 255, 255, 0.2)';
        this.ui.garageCarPrice.style.background = 'rgba(255, 255, 255, 0.08)';
      }
    }

    // Render Supercar Showroom Forza-Style Visual Cards
    if (this.ui.garageCarChips) {
      this.ui.garageCarChips.innerHTML = this.garageVehicleList.map((cId, idx) => {
        const cData = VEHICLE_ROSTER[cId] || VEHICLE_ROSTER.apex;
        const isAct = idx === this.garageIndex;
        const isEq = progression.data.selectedVehicle === cId;
        const isOwn = progression.data.unlockedVehicles.includes(cId);

        let statusClass = 'locked';
        let statusText = `${cData.cost.toLocaleString()} CR`;
        if (isEq) {
          statusClass = 'equipped';
          statusText = 'EQUIPPED';
        } else if (isOwn) {
          statusClass = 'owned';
          statusText = 'OWNED';
        }

        const carUpg = progression.data.upgrades[cId] || {};
        const cardSpeed = Math.round(cData.baseStats.topSpeed * 9 + (carUpg.topSpeed || 0) * 15);

        return `
          <div class="garage-card ${isAct ? 'active' : ''}" data-index="${idx}">
            <div class="garage-card-top">
              <span class="garage-card-tier">${cData.tier}</span>
              <span class="garage-card-status ${statusClass}">${statusText}</span>
            </div>
            <div class="garage-card-img-zone">
              <img src="${this._getPreviewPath(cId)}" class="garage-card-thumb" alt="${cData.name}" loading="lazy" />
            </div>
            <div class="garage-card-bottom">
              <span class="garage-card-name" title="${cData.name}">${cData.name}</span>
              <span class="garage-card-spec">${cardSpeed} KM/H</span>
            </div>
          </div>
        `;
      }).join('');

      this.ui.garageCarChips.querySelectorAll('.garage-card').forEach(card => {
        card.addEventListener('click', () => {
          this.garageIndex = parseInt(card.dataset.index, 10);
          audio.play('gear_shift');
          this.renderGarageCarousel();
          card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        });
      });
    }

    // Visual Performance Upgrades (Day 22: 6 Component Tuning Trees, Stage 0 to 5)
    const upg = progression.data.upgrades[carId] || { topSpeed: 0, accel: 0, handling: 0, braking: 0, nitro: 0, armor: 0 };
    const statRows = [
      { key: 'topSpeed', icon: '🚀', label: 'POWERTRAIN & ECU', badge: 'ECU', base: car.baseStats.topSpeed, mult: 9, unit: 'KM/H', stepBonus: 15 },
      { key: 'accel', icon: '⚡', label: 'FORCED INDUCTION', badge: 'TURBO', base: car.baseStats.accel, mult: 0.22, unit: '/ 10', stepBonus: 0.4 },
      { key: 'handling', icon: '🎯', label: 'SUSPENSION & CAMBER', badge: 'COILOVER', base: car.baseStats.handling, mult: 0.24, unit: '/ 10', stepBonus: 0.3 },
      { key: 'braking', icon: '🛑', label: 'CERAMIC BRAKING & ABS', badge: 'CERAMIC', base: 100, mult: 1, unit: '%', stepBonus: 14 },
      { key: 'nitro', icon: '💨', label: 'NITROUS OXIDE (N2O)', badge: 'N2O', base: car.baseStats.nitro, mult: 1, unit: '%', stepBonus: 12 },
      { key: 'armor', icon: '🛡️', label: 'CARBON CHASSIS', badge: 'MONOCOQUE', base: car.baseStats.armor, mult: 1, unit: 'HP', stepBonus: 25 }
    ];

    let statsHtml = '';
    statRows.forEach(s => {
      const lvl = upg[s.key] || 0;
      const upgradeCost = (lvl + 1) * 200;
      const canUpgrade = isUnlocked && lvl < 5 && progression.data.coins >= upgradeCost;

      // 5-Segmented Level Pips
      const pipsHtml = [1, 2, 3, 4, 5].map(i => `<div class="stat-pip ${lvl >= i ? 'filled' : ''}"></div>`).join('');

      // Calculated stats
      const currentVal = Math.round(s.base * s.mult + lvl * s.stepBonus);
      const nextVal = Math.round(s.base * s.mult + (lvl + 1) * s.stepBonus);

      const upgradeBtnHtml = lvl >= 5
        ? `<div class="stat-max-badge">&#9733; MAXED OUT (STAGE 5)</div>`
        : `<button class="upgrade-stat-btn ${canUpgrade ? 'affordable' : 'unaffordable'}" data-car="${carId}" data-stat="${s.key}" data-cost="${upgradeCost}" ${canUpgrade ? '' : 'disabled'}>
            + UPGRADE STAGE ${lvl + 1} &bull; ${upgradeCost.toLocaleString()} CREDITS
          </button>`;

      statsHtml += `
        <div class="upgrade-stat-card">
          <div class="stat-header-row">
            <div class="stat-name-group">
              <span>${s.icon}</span>
              <span>${s.label}</span>
            </div>
            <div class="stat-level-text">STAGE ${lvl} / 5</div>
          </div>
          <div class="stat-pips-row">
            ${pipsHtml}
          </div>
          <div class="stat-value-row">
            <span class="stat-curr-val">Current: ${currentVal} ${s.unit}</span>
            ${lvl < 5 ? `<span class="stat-next-boost">+${s.stepBonus} ${s.unit} NEXT</span>` : `<span class="stat-next-boost" style="color:#ffb800;">TOP SPEC</span>`}
          </div>
          ${upgradeBtnHtml}
        </div>
      `;
    });

    // Daily Quests
    let questsHtml = `
      <div style="margin-top:16px; padding:12px; background:rgba(0,0,0,0.35); border-radius:10px; border:1px solid rgba(0,217,255,0.2);">
        <div style="font-family:var(--font-mono); font-size:10px; font-weight:800; color:#ffb800; letter-spacing:1.5px; margin-bottom:8px;">DAILY RACING BOUNTIES</div>
    `;
    progression.data.dailyQuests.forEach(q => {
      const readyToClaim = !q.claimed && q.current >= q.target;
      questsHtml += `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.06); font-family:var(--font-mono); font-size:10px;">
          <span style="color:${q.claimed ? '#7f8c80' : '#e2e8f0'}">${q.desc} (${Math.min(q.target, q.current)}/${q.target})</span>
          ${q.claimed ? '<span style="color:#00ff88;">CLAIMED</span>' : `<button class="claim-quest-btn" data-quest="${q.id}" style="cursor:pointer; background:${readyToClaim ? 'linear-gradient(135deg, #ffb800, #ff8800)' : 'rgba(255,255,255,0.08)'}; border:0; border-radius:4px; color:#000; font-weight:800; font-size:9px; padding:3px 8px;" ${readyToClaim ? '' : 'disabled'}>+${q.reward} CR</button>`}
        </div>
      `;
    });
    questsHtml += `</div>`;

    // Day 24: Season Mileage Pass & Offline Bank Card
    const mp = progression.getMileagePassStatus();
    const nextClaimableTier = mp.unlockedTiers.find(t => !mp.claimedTiers.includes(t)) || null;
    const offlineBank = progression.calculateOfflineBank();
    const mileagePct = Math.min(100, Math.round((mp.totalMileageKm / 150) * 100));
    const mileageHtml = `
      <div id="mileage-pass-panel" style="margin-top:12px; padding:12px; background:rgba(0,0,0,0.35); border-radius:10px; border:1px solid rgba(0,255,136,0.22);">
        <div style="display:flex; justify-content:space-between; align-items:center; font-family:var(--font-mono); font-size:10px; font-weight:800; color:#00ff88; letter-spacing:1.2px; margin-bottom:6px;">
          <span>SEASON MILEAGE PASS (TIER ${mp.currentTier}/30)</span>
          <span>${mp.totalMileageKm.toFixed(1)} / 150 KM</span>
        </div>
        <div style="height:6px; background:rgba(255,255,255,0.08); border-radius:4px; overflow:hidden; margin-bottom:8px;">
          <div style="width:${mileagePct}%; height:100%; background:linear-gradient(90deg, #00d9ff, #00ff88);"></div>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          ${nextClaimableTier ? `<button id="claim-mileage-tier-btn" data-tier="${nextClaimableTier}" style="cursor:pointer; background:linear-gradient(135deg, #00ff88, #00d9ff); border:0; border-radius:4px; color:#000; font-weight:800; font-size:9px; padding:4px 10px;">CLAIM TIER ${nextClaimableTier}</button>` : `<span style="font-family:var(--font-mono); font-size:9px; color:#94a3b8;">NEXT REWARD AT ${mp.nextTierRequiredKm} KM</span>`}
          ${offlineBank.bankedCredits > 0 ? `<button id="claim-offline-bank-btn" style="cursor:pointer; background:linear-gradient(135deg, #ffb800, #ff8800); border:0; border-radius:4px; color:#000; font-weight:800; font-size:9px; padding:4px 10px;">BANK +${offlineBank.bankedCredits} CR</button>` : ''}
        </div>
      </div>
    `;

    // Day 26: Local Records & Rival Benchmarks Panel (HTML-escaped driver names)
    const lb = progression.getLeaderboardTelemetry();
    const topNeon = (lb.speedTrap?.neon || []).slice(0, 3).map((e, i) => `<div style="display:flex; justify-content:space-between; padding:2px 0;"><span>#${i + 1} ${escapeHtml(e.driver)}</span><span style="color:#00d9ff;">${Math.round(Number(e.speedKmh) || 0)} KM/H</span></div>`).join('');
    const topEndless = (lb.endless || []).slice(0, 3).map((e, i) => `<div style="display:flex; justify-content:space-between; padding:2px 0;"><span>#${i + 1} ${escapeHtml(e.driver)}</span><span style="color:#ffb800;">${Math.floor(Number(e.distance) || 0).toLocaleString()}m</span></div>`).join('');
    const leaderboardHtml = `
      <div id="leaderboards-panel" style="margin-top:12px; padding:12px; background:rgba(0,0,0,0.35); border-radius:10px; border:1px solid rgba(0,217,255,0.2); font-family:var(--font-mono); font-size:10px; color:#e2e8f0;">
        <div style="font-weight:800; color:#00d9ff; letter-spacing:1.2px; margin-bottom:6px;">LOCAL RECORDS &amp; BENCHMARKS (NEON / ENDLESS)</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div>${topNeon}</div>
          <div>${topEndless}</div>
        </div>
      </div>
    `;

    this.ui.garageStatsList.innerHTML = statsHtml;
    const careerContainer = this.ui.garageCareerList || this.ui.garageStatsList;
    if (this.ui.garageCareerList) {
      this.ui.garageCareerList.innerHTML = questsHtml + mileageHtml + leaderboardHtml;
    } else {
      this.ui.garageStatsList.innerHTML = statsHtml + questsHtml + mileageHtml + leaderboardHtml;
    }

    // Equip / Unlock Button
    if (!isUnlocked) {
      this.ui.garageBuyBtn.textContent = `UNLOCK CAR (${car.cost.toLocaleString()} CREDITS)`;
      this.ui.garageBuyBtn.disabled = progression.data.coins < car.cost;
      this.ui.garageBuyBtn.onclick = () => {
        if (progression.unlockVehicle(carId, car.cost)) {
          audio.play('fever');
          this.toast(`${car.name} UNLOCKED!`, 'green');
          this.updateMenuHeader();
          this.renderGarageCarousel();
        }
      };
    } else if (!isSelected) {
      this.ui.garageBuyBtn.textContent = 'EQUIP THIS CAR';
      this.ui.garageBuyBtn.disabled = false;
      this.ui.garageBuyBtn.onclick = () => {
        progression.data.selectedVehicle = carId;
        progression.save();
        audio.play('boost');
        const liv = progression.getVehicleLivery(carId);
        this.player.setVehicle(carId, progression.data.upgrades[carId] || {}, liv.paint, liv.glow, liv);
        this.toast(`${car.name} EQUIPPED!`, 'cyan');
        this.updateMenuHeader();
        this.renderGarageCarousel();
      };
    } else {
      this.ui.garageBuyBtn.textContent = 'CURRENTLY EQUIPPED';
      this.ui.garageBuyBtn.disabled = true;
    }

    // Attach upgrade buttons
    this.ui.garageStatsList.querySelectorAll('.upgrade-stat-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const cId = btn.dataset.car;
        const stat = btn.dataset.stat;
        const cost = parseInt(btn.dataset.cost, 10);
        if (progression.upgradeStat(cId, stat, cost)) {
          audio.play('coin');
          this.toast(`${stat.toUpperCase()} UPGRADED!`, 'green');
          const selId = progression.data.selectedVehicle;
          const liv = progression.getVehicleLivery(selId);
          this.player.setVehicle(selId, progression.data.upgrades[selId] || {}, liv.paint, liv.glow, liv);
          this.renderGarageCarousel();
        }
      });
    });

    // Attach quest claims
    careerContainer.querySelectorAll('.claim-quest-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const qId = btn.dataset.quest;
        const reward = progression.claimQuest(qId);
        if (reward > 0) {
          audio.play('fever');
          this.toast(`CLAIMED +${reward} CREDITS!`, 'gold');
          this.renderGarageCarousel();
        }
      });
    });

    // Attach Mileage Pass & Offline Bank claims
    careerContainer.querySelector('#claim-mileage-tier-btn')?.addEventListener('click', e => {
      const tierNum = parseInt(e.currentTarget.dataset.tier, 10);
      const claimed = progression.claimMileageTier(tierNum);
      if (claimed) {
        audio.play('fever');
        this.toast(`MILEAGE TIER ${tierNum}: ${claimed.rewardLabel}!`, 'green');
        this.renderGarageCarousel();
      }
    });
    careerContainer.querySelector('#claim-offline-bank-btn')?.addEventListener('click', () => {
      const cr = progression.claimOfflineBank();
      if (cr > 0) {
        audio.play('coin');
        this.toast(`OFFLINE BANK: +${cr} CREDITS!`, 'gold');
        this.renderGarageCarousel();
      }
    });

    // Render Dynamometer Telemetry & Curve (Day 13)
    if (this.ui.garageDynoCanvas) {
      this.renderDynoCurve(this.ui.garageDynoCanvas, carId);
    }
  }

  renderAchievementsList() {
    let html = '';
    ACHIEVEMENTS.forEach(ach => {
      const isUnlocked = (progression.data.unlockedAchievements || []).includes(ach.id);
      html += `
        <div class="achievement-card ${isUnlocked ? 'unlocked' : ''}">
          <div class="achievement-icon">${ach.icon}</div>
          <div class="achievement-info">
            <div class="achievement-title">${ach.title} ${isUnlocked ? '[UNLOCKED]' : ''}</div>
            <div class="achievement-desc">${ach.desc}</div>
            <div class="achievement-reward">+${ach.reward} CR ${isUnlocked ? '(COMPLETED)' : ''}</div>
          </div>
        </div>
      `;
    });
    this.ui.achievementsContainer.innerHTML = html;
  }

  // --- GAMEPAD POLLING ---
  pollGamepad() {
    if (!navigator.getGamepads) {
      this._lastGamepadState = normalizeGamepadState(null, this.gamepadPrevButtons);
      return this._lastGamepadState;
    }
    const gamepads = navigator.getGamepads();
    for (const gp of gamepads) {
      if (!gp || !gp.connected) continue;
      const state = normalizeGamepadState(gp, this.gamepadPrevButtons);
      this.gamepadPrevButtons = state.nextPrevButtons;
      this.ui.hudGamepadBadge?.classList.remove('hidden');
      if (state.pausePressed) {
        this.togglePause();
      }
      this._lastGamepadState = state;
      return state;
    }
    this.ui.hudGamepadBadge?.classList.add('hidden');
    this._lastGamepadState = normalizeGamepadState(null, this.gamepadPrevButtons);
    return this._lastGamepadState;
  }

  update(dt) {
    // 1. Countdown Animation State
    if (this.state === 'COUNTDOWN') {
      this.countdownTimer += dt;
      // Camera sweeps from side to rear chase cam
      const progress = Math.min(1, this.countdownTimer / 3.0);
      this.camera.position.lerpVectors(this.introCamPos, this.defaultCamPos, progress);
      this.camera.lookAt(0, 1.0, -8);

      if (this.countdownTimer >= 1.0 && this.countdownStep === 3) {
        this.countdownStep = 2;
        this.ui.countdownText.textContent = '2';
        audio.play('countdown_tick');
      } else if (this.countdownTimer >= 2.0 && this.countdownStep === 2) {
        this.countdownStep = 1;
        this.ui.countdownText.textContent = '1';
        audio.play('countdown_tick');
      } else if (this.countdownTimer >= 3.0 && this.countdownStep === 1) {
        this.countdownStep = 0;
        this.ui.countdownText.textContent = 'GO!';
        this.ui.countdownText.classList.add('go');
        audio.play('countdown_go');
        setTimeout(() => this.startRun(), 350);
      }
      return;
    }

    // 3D Spatial Menu Turntable Showcase & Dynamic Atmosphere (Screen only moves when user clicks & drags)
    if (this.state === 'MENU') {
      if (this.player.chassis) {
        this.player.chassis.position.set(0, 0, 0);
        this.player.chassis.rotation.y = this.turntableAngle;
      }
      if (this.turntableMesh) {
        this.turntableMesh.rotation.y = this.turntableAngle;
      }
      // Rock-solid home screen camera (no screen drifting from mouse hover; only moves on click-and-drag)
      this.camera.position.set(-0.5, 1.85, -3.2);
      this.camera.lookAt(-0.5, 0.75, -8);

      // Animate background world with weather hidden in Showroom
      this.world.update(dt, 0, 0, { inShowroom: true });
      return;
    }

    // Garage Showcase (Rotates 360 only when user clicks and drags)
    if (this.state === 'GARAGE') {
      if (this.player.chassis) {
        this.player.chassis.position.set(0, 0, 0);
        this.player.chassis.rotation.y = this.turntableAngle;
      }
      if (this.turntableMesh) {
        this.turntableMesh.rotation.y = this.turntableAngle;
      }

      // Day 13: Smooth camera preset interpolation & articulation animation
      const carPos = this.player && this.player.mesh ? this.player.mesh.position : new THREE.Vector3(-1.4, 0.19, -8);
      const preset = SHOWROOM_CAMERA_PRESETS[this.activeCameraPreset] || SHOWROOM_CAMERA_PRESETS.front_three_quarter;
      this.cameraTargetPos.copy(carPos).add(preset.pos);
      this.cameraTargetLook.copy(carPos).add(preset.look);

      const lerpSpeed = Math.min(1.0, dt * 5.5);
      this.camera.position.lerp(this.cameraTargetPos, lerpSpeed);
      this.cameraCurrentLook.lerp(this.cameraTargetLook, lerpSpeed);
      this.camera.lookAt(this.cameraCurrentLook);

      if (this.player && this.player.updateDoorsAndBonnet) {
        this.player.updateDoorsAndBonnet(dt);
      }
      return;
    }

    if (this.state !== 'RUNNING') return;

    // Tactical EMP Cooldown & Triggers (E is reserved for Police Siren in INTERCEPTOR mode)
    if (this.empCooldown > 0) this.empCooldown -= dt;
    const empNonInterceptor = this.gameMode !== 'INTERCEPTOR' && (this.keys.has('KeyE') || this.keys.has('e') || this.keys.has('E'));
    if (this.keys.has('KeyF') || this.keys.has('f') || this.keys.has('F') || empNonInterceptor) {
      this.triggerKineticEmp();
    }

    // Apex Flow (Bullet-Time Near-Miss Time Dilation)
    if (this.apexFlowTimer > 0) {
      this.apexFlowTimer -= dt;
      dt *= 0.45; // 55% slow motion!
      if (this.apexFlowTimer <= 0 && this.ui.apexFlowOverlay) {
        this.ui.apexFlowOverlay.classList.add('hidden');
      }
    }

    // Day 18: Takedown Slow-Mo Time Dilation
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= dt;
      dt *= this.timeDilation;
      if (this.slowMoTimer <= 0) {
        this.timeDilation = 1.0;
      }
    }

    // Near-Miss Chain Combos Decay
    if (this.nearMissChainTimer > 0) {
      this.nearMissChainTimer -= dt;
      if (this.nearMissChainTimer <= 0) {
        this.nearMissChain = 0;
      }
    }

    // 2. Poll Inputs (Keyboard, Virtual Joystick, Gamepad, Mouse)
    const gp = this.pollGamepad();
    if (gp.empPressed) {
      this.triggerKineticEmp();
    }

    let steerDir = gp.steer + (this.touchTracker.joystick.active ? this.touchTracker.joystick.steer : 0);

    if (this.keys.has('ArrowLeft') || this.keys.has('a') || this.keys.has('A')) steerDir -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('d') || this.keys.has('D')) steerDir += 1;
    steerDir = Math.max(-1, Math.min(1, steerDir));

    // Mouse Steer Option
    if (progression.data.settings.mouseSteerEnabled && Math.abs(steerDir) === 0) {
      const dx = this.mouseTargetX - this.player.x;
      if (Math.abs(dx) > 0.2) steerDir = Math.sign(dx) * Math.min(1, Math.abs(dx) * 0.8);
    }

    const isBoosting = this.keys.has(' ') || this.keys.has('Shift') || gp.boost;
    const isDigitalBrake = this.keys.has('ArrowDown') || this.keys.has('s') || this.keys.has('S') || gp.drift;
    const brakeIntensity = isDigitalBrake ? 1.0 : gp.brakeIntensity;
    const isBrakingKey = brakeIntensity > 0.05;
    const isDrifting = (isBrakingKey && Math.abs(steerDir) > 0.08) || (gp.drift && Math.abs(steerDir) > 0.08);
    const isBraking = isBrakingKey && !isDrifting;
    const throttleVal = gp.hasAnalogThrottle ? gp.throttle : 1.0;

    // Drift initiation haptic pulse
    if (isDrifting && !this._wasDrifting) {
      this.triggerHapticChannel('drift_start', {
        vibratePattern: 20,
        weakMagnitude: 0.45,
        strongMagnitude: 0.2,
        durationMs: 45,
        cooldownMs: 220
      });
    }
    this._wasDrifting = isDrifting;

    const sens = progression.data.settings.steeringSensitivity || 1.0;
    const counterAssist = progression.data.settings.counterSteerAssist ?? 1.0;
    this.player.setThrottle(throttleVal);
    this.player.setBraking(isBrakingKey, brakeIntensity);
    this.player.setBoost(isBoosting);
    this.player.setDrift(isDrifting);
    this.player.steer(steerDir, dt, sens, counterAssist);

    // Outer Highway Armco / Concrete Guardrails with Physical Elastic Deflection & Throttled Curb Haptics
    const railBoundary = 7.95;
    const maxClamp = 8.25;
    if (Math.abs(this.player.x) >= railBoundary) {
      const side = Math.sign(this.player.x); // -1 left, +1 right
      const penetration = Math.abs(this.player.x) - railBoundary;
      this.player.x = side * Math.min(maxClamp, Math.abs(this.player.x));
      const bounceVelocity = -side * (3.2 + penetration * 7.5);
      this.player.vx = side < 0
        ? Math.max(this.player.vx || 0, bounceVelocity)
        : Math.min(this.player.vx || 0, bounceVelocity);
      const deflect = -side * 0.16;
      this.player.steerAngle = side < 0
        ? Math.min(0.25, Math.max(0.08, this.player.steerAngle + deflect))
        : Math.max(-0.25, Math.min(-0.08, this.player.steerAngle + deflect));
      const scrapeFriction = Math.max(0.82, 1.0 - dt * (2.2 + penetration * 3.5));
      this.player.speed = Math.max(4.0, this.player.speed * scrapeFriction);
      this.camShake = Math.max(this.camShake, 0.15 + penetration * 0.2);
      this.triggerHapticChannel('curb_scuff', {
        vibratePattern: 28,
        weakMagnitude: Math.min(1, 0.4 + penetration * 0.6),
        strongMagnitude: Math.min(1, 0.35 + penetration * 0.5),
        durationMs: 55,
        cooldownMs: 110
      });
      if (this.traffic.spawnSparks && Math.random() < 0.75) {
        this.traffic.spawnSparks(this.scratchVec.set(side * railBoundary, 0.42, this.player.mesh.position.z), 5, 0xffd900);
      }
    }
    this.player.update(dt, () => {
      // Landing callback from stunt jump
      audio.play('ramp_land');
      this.camShake = 0.55;
      this.vibrate(80);
      this.score += 350 * this.multiplier;
      progression.activeRunStats.rampsJumped++;
      this.spawnScorePopup('+350 STUNT AIRTIME', '#ffea00');
    });

    // DCT Upshift / Downshift Mechanical Haptic Detent
    if (this.player.lastShiftType) {
      const isUpshift = this.player.lastShiftType === 'up';
      this.triggerHapticChannel('gear_shift', {
        vibratePattern: isUpshift ? 14 : 18,
        weakMagnitude: isUpshift ? 0.3 : 0.4,
        strongMagnitude: isUpshift ? 0.55 : 0.25,
        durationMs: 35,
        cooldownMs: 90
      });
      this.player.lastShiftType = null;
    }

    if (isDrifting) {
      this.score += Math.floor(dt * 90);
      progression.activeRunStats.driftPoints += Math.floor(dt * 90);
      this.player.addNitro(dt * 12);
      if (Math.random() < 0.08) {
        this.spawnScorePopup('+50 DRIFT', '#9d4edd');
      }
    }

    // 3. Supercar Ground Speed & Km/h (Calibrated with Showroom & Gearing Specs: 1 physical unit = 9.0 km/h)
    const currentSpeed = this.player.speed;
    const kmh = currentSpeed * 9;
    if (kmh > progression.activeRunStats.topSpeed) {
      progression.activeRunStats.topSpeed = kmh;
    }

    this.distance += currentSpeed * dt;
    this.score += Math.floor(currentSpeed * dt * 1.5 * this.multiplier);

    // Update Wandering Pedestrians on Sidewalks (Natural Walking Cadence & Reactive AI)
    if (this.pedestrianManager) {
      this.pedestrianManager.update(dt, currentSpeed, this.player.x, this.player.mesh.position.z);
    }

    // Update NPC Traffic Loop Cars
    if (this.npcCars) {
      for (const npc of this.npcCars) {
        npc.update(dt, currentSpeed);
      }
    }

    // Pure Racing Speed Checkpoint Milestone & Nitro Surge
    if (this.distance >= this.checkpointDistance) {
      this.checkpointDistance += this.checkpointInterval;

      // Award massive speed checkpoint bonus
      const checkpointBonus = 1500 * this.multiplier;
      this.score += checkpointBonus;
      progression.activeRunStats.coinsEarned += 50;

      // Fully restore nitro tank & trigger hypersonic boost surge
      this.player.nitro = this.player.maxNitro;
      this.player.triggerSpeedBoost(1.65, 3.2);

      // Audio & Screen FX
      audio.play('boost');
      audio.play('fever');
      if (this.ui.overlayWarp) this.ui.overlayWarp.style.opacity = '0.85';
      this.camShake = 0.45;
      this.vibrate([100, 50, 150]);

      this.spawnScorePopup(`+${checkpointBonus.toLocaleString()} SPEED CHECKPOINT`, '#00ff88');
      this.toast('SPEED CHECKPOINT CLEARED — HYPERSONIC NITRO SURGE!', 'green');

      if (this.ui.checkpointBanner) {
        this.ui.checkpointBanner.classList.remove('hidden');
        setTimeout(() => {
          if (this.ui.checkpointBanner) this.ui.checkpointBanner.classList.add('hidden');
        }, 2200);
      }
    }

    // Multiplier Timer
    if (this.multiplierTimer > 0) {
      this.multiplierTimer -= dt;
      if (this.multiplierTimer <= 0 && this.multiplier > 1) {
        this.multiplier = 1;
        this.isFever = false;
        this.ui.multiplier.classList.remove('fever');
      }
    }

    // 4. Audio Engine Update (6-Speed Dual-Clutch Model)
    audio.updateEngine(kmh, this.player.isBoosting, isDrifting, isBrakingKey);

    // Day 16: Environmental Spatial Acoustics & Reverb Pipeline
    if (audio.updateSpatialAcoustics) {
      const nearbyVehicles = (this.traffic && this.traffic.vehicles ? this.traffic.vehicles : [])
        .map(v => ({
          x: v.mesh ? v.mesh.position.x : (v.x ?? 0),
          z: v.mesh ? v.mesh.position.z : (v.z ?? 0),
          speed: (v.speed || 15) * 3.6,
          type: v.isPolice ? 'police' : (v.isTruck ? 'truck' : 'car')
        }));
      audio.updateSpatialAcoustics({
        inTunnel: this.world ? this.world.isInsideTunnel : false,
        tunnelTransition: this.world ? this.world.tunnelTransition : 0,
        roadWetness: this.world ? this.world.roadWetness : 0,
        biome: this.currentBiome || (this.world ? this.world.currentTheme : 'highway'),
        weatherType: this.world ? this.world.weatherType : 'clear',
        speedKmh: kmh,
        playerX: this.player ? this.player.x : 0,
        playerZ: this.player && this.player.mesh ? this.player.mesh.position.z : -8,
        nearbyVehicles
      });
    }

    // 5. World Scrolling & Jump Ramps / Speed Panels Detection
    this.world.update(dt, currentSpeed, this.distance, {
      player: this.player,
      playerX: this.player ? this.player.x : 0,
      playerZ: this.player && this.player.mesh ? this.player.mesh.position.z : -8,
      speedKmh: kmh,
      onChallengeDefeated: () => {
        this.toast('RIVAL CHALLENGE OVERTAKEN! +1,000 CREDITS', 'gold');
        audio.play('fever');
        this.vibrate([100, 50, 200]);
        progression.activeRunStats.coinsEarned += 1000;
        progression.unlockAchievement('rival_vanquisher');
        this.spawnScorePopup('+1,000 RIVAL CONQUERED', '#ffb800');
      }
    });

    // 5.1 Headlight Projectors & Lead Traffic Illumination
    if (this.player && this.player.updateHeadlights) {
      this.player.updateHeadlights(
        dt,
        Boolean(this.world && this.world.headlightsRequired),
        Boolean(this.world && this.world.isInsideTunnel),
        this.traffic ? this.traffic.cars : []
      );
    }

    // 5.2 Dynamic Selective Bloom Modulation (Hypersonic boost flare & tunnel glow)
    if (this.bloomPass && this.bloomEnabled) {
      let targetBloom = 0.46;
      if (this.player && this.player.isBoosting) {
        targetBloom = 0.88;
      } else if (this.world && this.world.isInsideTunnel) {
        targetBloom = 0.65;
      } else if (this.world && this.world.currentLightingPhase === 'night') {
        targetBloom = 0.58;
      }
      this.bloomPass.strength += (targetBloom - this.bloomPass.strength) * Math.min(1, dt * 6.0);
    }

    // 100% Solid Stunt Jump Ramps Physics (Incline deck ride, solid rails, smooth launch)
    for (const ramp of this.world.jumpRamps) {
      const rampWorldZ = ramp.parent.position.z + ramp.mesh.position.z;
      const relZ = this.player.mesh.position.z - rampWorldZ;
      const relX = this.player.x - ramp.lane;
      const absX = Math.abs(relX);

      // Footprint: length is 4.8 (-2.4 to +2.4 relative to rampWorldZ), width is 2.8 (-1.4 to +1.4)
      if (relZ >= -2.4 && relZ <= 2.4) {
        if (absX < 1.45) {
          // DRIVING ON THE RAMP DECK: Solid physical incline elevation & smooth incline pitch
          const progress = Math.max(0, Math.min(1, (2.4 - relZ) / 4.8)); // 0 at entrance, 1 at takeoff lip
          const deckY = 0.03 + progress * 1.32;
          this.player.setRampElevation(deckY, -0.24);

          // Launch takeoff when reaching lip (-1.8 to -2.4)
          if (relZ <= -1.8 && !ramp.triggered) {
            ramp.triggered = true;
            this.player.triggerJump(18, deckY);
            audio.play('ramp_launch');
            this.toast('STUNT AIRTIME LAUNCH', 'gold');
            this.score += 500 * this.multiplier;
            progression.activeRunStats.rampsJumped++;
            this.spawnScorePopup('+500 STUNT JUMP', '#ffea00');
            this.vibrate([60, 40, 80]);
            this.camShake = 0.25;
          }
        } else if (absX >= 1.45 && absX <= 2.15 && !this.player.isAirborne) {
          // SOLID GUARDRAIL: Smooth deflection without stopping or damaging the car
          const side = Math.sign(relX) || 1;
          this.player.x = ramp.lane + side * 2.15;
          this.player.mesh.position.x = this.player.x;
          this.player.vx = side * 2.0;
          this.camShake = 0.15;
          audio.play('collision');
          this.traffic.spawnExplosion(this.scratchVec.set(this.player.x, 0.4, this.player.mesh.position.z), 0xffaa00, 8);
          this.toast('RAMP GUARDRAIL SCRAPE', 'magenta');
        }
      }
    }

    // Check Speed Booster Panels Collision (Highway Rocket Surge)
    for (const panel of this.world.speedPanels) {
      const panelWorldZ = panel.parent.position.z + panel.mesh.position.z;
      const dz = Math.abs(panelWorldZ - this.player.mesh.position.z);
      const dx = Math.abs(panel.lane - this.player.x);
      if (dz < 2.4 && dx < 1.4 && !panel.triggered) {
        panel.triggered = true;
        this.player.triggerSpeedBoost(1.65, 2.2);
        audio.play('boost_pad');
        this.score += 300 * this.multiplier;
        this.ui.overlayWarp.style.opacity = '0.85';
        this.spawnScorePopup('+300 HYPERSONIC BOOST', '#00f0ff');
        this.toast('HYPERSONIC BOOST ACTIVATED', 'cyan');
        this.vibrate(100);
      }
    }

    // Aerodynamic Slipstream Drafting & Slingshot Catapult
    let hasDraftTarget = false;
    for (const v of this.traffic.vehicles) {
      if (!v.hit && Math.abs(v.mesh.position.x - this.player.x) < 2.2) {
        const distAhead = this.player.mesh.position.z - v.mesh.position.z;
        if (distAhead > 2.0 && distAhead < 32.0) {
          hasDraftTarget = true;
          break;
        }
      }
    }

    if (hasDraftTarget && kmh > 75) {
      this.isDrafting = true;
      this.draftCharge = Math.min(1.0, this.draftCharge + dt * 1.05);
      this.player.addNitro(dt * 28);
      this.score += Math.floor(dt * 200);

      if (this.ui.draftingContainer) {
        this.ui.draftingContainer.classList.remove('hidden');
        const pct = Math.round(this.draftCharge * 100);
        if (this.ui.draftingPct) this.ui.draftingPct.textContent = `${pct}%`;
        if (this.ui.draftingFill) this.ui.draftingFill.style.width = `${pct}%`;
        if (this.ui.draftingHint) {
          this.ui.draftingHint.textContent = this.draftCharge >= 1.0 ? '⚡ SLINGSHOT READY! LAUNCHING...' : 'CHARGING SLINGSHOT CATAPULT...';
          this.ui.draftingHint.style.color = this.draftCharge >= 1.0 ? '#00ffcc' : '#a7f3d0';
        }
      }
      audio.updateDraftingVortex(this.draftCharge);

      // Slingshot Catapult Launch Trigger!
      if (this.draftCharge >= 1.0) {
        this.draftCharge = 0;
        this.player.triggerSpeedBoost(1.52, 2.8);
        this.player.nitro = Math.min(this.player.maxNitro, this.player.nitro + 40);
        progression.activeRunStats.slingshots = (progression.activeRunStats.slingshots || 0) + 1;
        progression.activeRunStats.coinsEarned += 40;
        audio.play('slingshot');
        this.vibrate([60, 40, 120]);
        this.camShake = 0.35;
        this.score += 500 * this.multiplier;
        this.spawnScorePopup('+500 SLIPSTREAM SLINGSHOT (+40 CR)', '#00ffcc');
        this.toast('SLIPSTREAM SLINGSHOT CATAPULT FIRED!', 'cyan');
      }
    } else {
      this.draftCharge = Math.max(0, this.draftCharge - dt * 2.2);
      if (this.draftCharge <= 0 && this.ui.draftingContainer) {
        this.ui.draftingContainer.classList.add('hidden');
      }
      audio.updateDraftingVortex(this.draftCharge);
    }

    // Stage Finish Line for ENDLESS (5,000m) so players bank credits & upgrade in Garage
    if (this.gameMode === 'ENDLESS' && this.distance >= 5000) {
      progression.awardPodiumBonus(1);
      this.toast('🏁 STAGE COMPLETE! +1,500 CR BONUS!', 'gold');
      this.gameOver(true, true);
      return;
    }

    // Radar Speed Trap Checks
    if (this.distance >= this.nextSpeedTrapDistance) {
      this.nextSpeedTrapDistance += 800;
      if (kmh >= 240) {
        if (this.ui.speedTrapFlash) {
          this.ui.speedTrapFlash.classList.remove('hidden');
          this.ui.speedTrapFlash.classList.add('flash-active');
          setTimeout(() => this.ui.speedTrapFlash?.classList.remove('flash-active'), 120);
          setTimeout(() => this.ui.speedTrapFlash?.classList.add('hidden'), 220);
        }
        audio.play('speed_trap');
        const trapCr = progression.recordEconomyEvent('speedTrap', 1);
        progression.recordSpeedTrapLeaderboard(this.world.currentBiome || 'neon', kmh, progression.getDriverHandle(), this.player.currentVehicleId);
        this.toast(`📸 RADAR SPEED TRAP: ${Math.round(kmh)} KM/H! +350 PTS (+${trapCr} CR)`, 'gold');
        this.score += 350 * this.multiplier;
        this.increaseHeat(1);
      }
    }

    // 5. Police Pursuit & Continuous Evasion Tracking
    const activePoliceList = this.traffic.vehicles.filter(v => v.isPolice && !v.hit && !v.evaded);
    let closestPoliceDist = 999;
    activePoliceList.forEach(pv => {
      const dist = Math.hypot(pv.mesh.position.x - this.player.x, pv.mesh.position.z - this.player.mesh.position.z);
      if (dist < closestPoliceDist) closestPoliceDist = dist;
    });
    this.minPoliceDist = closestPoliceDist;

    // Visual sight acquisition: engage pursuit when within 38m proximity
    if (!this.policeActive && activePoliceList.length > 0 && closestPoliceDist <= 38) {
      this.policeActive = true;
      audio.startPoliceSiren();
      const hasInterceptor = activePoliceList.some(v => v.isInterceptor);
      this.toast(hasInterceptor ? '🚨 TACTICAL INTERCEPTOR IN PURSUIT!' : '🚨 HIGHWAY PATROL CRUISER IN PURSUIT!', 'magenta');
    }

    if (this.policeActive) {
      const evasion = updateEvasionTracking({
        policeActive: this.policeActive,
        minPoliceDist: closestPoliceDist,
        evasionTimer: this.evasionTimer,
        dt,
        evasionThreshold: 35.0,
        requiredTime: 6.0
      });

      this.evasionTimer = evasion.evasionTimer;

      if (this.ui.evasionBar) {
        if (this.evasionTimer > 0) {
          this.ui.evasionBar.classList.remove('hidden');
          if (this.ui.evasionFill) this.ui.evasionFill.style.width = `${(evasion.progress * 100).toFixed(1)}%`;
          if (this.ui.evasionText) this.ui.evasionText.textContent = `EVADING ${(6.0 - this.evasionTimer).toFixed(1)}s`;
        } else {
          this.ui.evasionBar.classList.add('hidden');
        }
      }

      if (evasion.evaded) {
        this.policeActive = false;
        this.pursuitEvasions = (this.pursuitEvasions || 0) + 1;
        activePoliceList.forEach(pv => {
          pv.evaded = true;
          pv.speed = Math.max(14, pv.speed * 0.7);
        });
        audio.stopPoliceSiren();
        this.toast('🚓 PURSUIT EVADED! +750 BOUNTY CREDITS (HEAT -1)', 'gold');
        progression.activeRunStats.coinsEarned += evasion.bonusCredits;
        progression.data.coins += evasion.bonusCredits;
        progression.save();
        this.increaseHeat(-evasion.heatReduction);
        audio.play('fever');
        this.vibrate([80, 50, 120]);
        this.spawnScorePopup('+750 PURSUIT EVADED!', '#ffea00');
        if (this.ui.evasionBar) this.ui.evasionBar.classList.add('hidden');
      }
    } else if (this.ui.evasionBar && !this.ui.evasionBar.classList.contains('hidden')) {
      this.ui.evasionBar.classList.add('hidden');
    }

    // 6. Traffic & Obstacles System
    this.traffic.update(dt, currentSpeed, this.player.x, this.player.mesh.position.z, this.distance, {
      isMagnetActive: this.player.magnetActive,
      jumpRamps: this.world.jumpRamps,
      heatLevel: this.heatLevel,
      onPitManeuver: (v, pit) => {
        const pitDir = pit.pitDir || 1;
        this.player.x = THREE.MathUtils.clamp(this.player.x + pitDir * 0.45, -8.2, 8.2);
        this.player.mesh.position.x = this.player.x;
        this.player.driftAngle = (this.player.driftAngle || 0) + pitDir * 0.22;
        const dmg = this.player.takeDamage(6);
        progression.activeRunStats.damageTaken += dmg;
        this.camShake = Math.max(this.camShake, 0.42);
        audio.play('collision');
        this.vibrate([50, 40, 90]);
        if (this.traffic.spawnSparks) {
          this.traffic.spawnSparks(this.scratchVec.set(this.player.x, 0.4, this.player.mesh.position.z), 14, 0xff0044);
        }
        this.toast('🚨 INTERCEPTOR PIT MANEUVER IMPACT!', 'magenta');
        this.showDamageOverlay();
        if (this.player.hull <= 0) {
          this.gameOver(false, false);
        }
      },
      onNearMiss: (v) => {
        const crEarned = progression.recordEconomyEvent('nearMiss', 1);
        this.score += 250 * this.multiplier;
        this.player.addNitro(18);
        audio.play('nearmiss');
        this.vibrate(40);
        this.spawnScorePopup(`+${250 * this.multiplier} NEAR MISS (+${crEarned} CR)`, '#00d9ff');

        this.nearMissChain++;
        this.nearMissChainTimer = 4.0;
        this.increaseHeat(0.25);

        // Apex Flow (Bullet-Time Near-Miss Chain of 2+)
        if (this.nearMissChain >= 2 && this.apexFlowTimer <= 0) {
          this.apexFlowTimer = 3.0;
          if (this.ui.apexFlowOverlay) this.ui.apexFlowOverlay.classList.remove('hidden');
          audio.play('bullet_time');
          this.toast('APEX FLOW: BULLET-TIME REFLEXES ACTIVATED!', 'magenta');
        }

        this.multiplier = Math.min(5, this.multiplier + 1);
        this.multiplierTimer = 4.0;
        if (this.multiplier >= 4) {
          this.isFever = true;
          this.ui.multiplier.classList.add('fever');
          audio.play('fever');
          this.toast(`FEVER MULTIPLIER x${this.multiplier}`, 'magenta');
        } else {
          this.toast(`NEAR MISS x${this.multiplier}`, 'cyan');
        }
      },
      onDrafting: (delta, v) => {}
    });

    // 8. Continuous Solid Collisions: Traffic, Trucks, NPCs, Pedestrians, Obstacles
    // (Solid Physical Bounding Impasses — Objects are 100% Solid and Impenetrable)

    // A. Traffic Cars, SUVs, and Heavy Commercial Trucks with Continuous Swept AABB CCD & Dynamic Momentum Damage
    for (const v of this.traffic.vehicles) {
      const vLength = v.length || (v.isTruck ? 8.5 : (v.isTanker ? 11.0 : 4.5));
      const vWidth = v.width || (v.isTruck || v.isTanker ? 2.8 : 2.2);
      const vHeight = v.height || (v.isTruck || v.isTanker ? 3.8 : 1.5);
      const playerHalfW = 1.05;
      const playerHalfL = 2.2;
      const playerHalfH = 0.7;

      const halfW = vWidth * 0.5 + playerHalfW;
      const halfL = vLength * 0.5 + playerHalfL;
      const halfH = vHeight * 0.5 + playerHalfH;

      const dx = this.player.x - v.mesh.position.x;
      const dz = this.player.mesh.position.z - v.mesh.position.z;
      const dy = this.player.mesh.position.y - (v.mesh.position.y || 0);

      const absX = Math.abs(dx);
      const absZ = Math.abs(dz);
      const absY = Math.abs(dy);

      const isInstantOverlap = (absX < halfW && absZ < halfL && absY < halfH);

      // Swept AABB Continuous Collision Detection (CCD) to prevent supersonic tunneling
      let isSweptIntersect = false;
      const prevPlayerX = this.player.prevX ?? this.player.x;
      const prevPlayerZ = this.player.prevZ ?? this.player.mesh.position.z;
      const prevTargetX = v.prevX ?? v.mesh.position.x;
      const prevTargetZ = v.prevZ ?? (v.mesh.position.z - (currentSpeed - v.speed) * dt);

      const relDispX = (this.player.x - prevPlayerX) - (v.mesh.position.x - prevTargetX);
      const relDispZ = (this.player.mesh.position.z - prevPlayerZ) - (v.mesh.position.z - prevTargetZ);

      if (!isInstantOverlap && absY < halfH) {
        const startRelX = prevPlayerX - prevTargetX;
        const startRelZ = prevPlayerZ - prevTargetZ;

        let tminX = -Infinity, tmaxX = Infinity;
        if (Math.abs(relDispX) > 0.0001) {
          const tx1 = (-halfW - startRelX) / relDispX;
          const tx2 = (halfW - startRelX) / relDispX;
          tminX = Math.min(tx1, tx2);
          tmaxX = Math.max(tx1, tx2);
        } else if (Math.abs(startRelX) >= halfW) {
          tminX = Infinity;
        }

        let tminZ = -Infinity, tmaxZ = Infinity;
        if (Math.abs(relDispZ) > 0.0001) {
          const tz1 = (-halfL - startRelZ) / relDispZ;
          const tz2 = (halfL - startRelZ) / relDispZ;
          tminZ = Math.min(tz1, tz2);
          tmaxZ = Math.max(tz1, tz2);
        } else if (Math.abs(startRelZ) >= halfL) {
          tminZ = Infinity;
        }

        const tEnter = Math.max(tminX, tminZ);
        const tExit = Math.min(tmaxX, tmaxZ);
        if (tEnter <= tExit && tExit >= 0 && tEnter <= 1.0) {
          isSweptIntersect = true;
        }
      }

      if (isInstantOverlap || isSweptIntersect) {
        // OVERLAPPING OR TRAJECTORY INTERCEPT! SOLID COLLISION ENFORCEMENT
        const isOverdrive = this.player.isBoosting && this.multiplier >= 4;
        const isJuggernautRam = this.player.currentVehicleId === 'juggernaut' && this.player.isBoosting && !v.isTruck && !v.isTanker;

        if (isOverdrive || isJuggernautRam) {
          // Overdrive / Juggernaut Armored Ramming blasts vehicle away
          if (!v.hit) {
            v.hit = true;
            this.traffic.spawnExplosion(v.mesh.position, 0xffaa00, 24);
            audio.play('collision');
            this.vibrate(80);
            v.mesh.position.y += 6;
            v.mesh.rotation.x += 3;
            v.speed = -15; // launches away
            this.score += 1000;
            if (isJuggernautRam) {
              progression.activeRunStats.coinsEarned += 50;
            }
            this.camShake = 0.45;
            this.toast(isJuggernautRam ? 'JUGGERNAUT ARMORED RAM (+50 CR)!' : 'RAMMING OVERDRIVE!', 'gold');
            this.spawnScorePopup(isJuggernautRam ? '+1,000 RAM (+50 CR)' : '+1,000 RAM', '#ffb800');
          }
        } else {
          // PURE SOLID IMPASSE: YOU CANNOT PASS THROUGH!
          const bounceDir = dx >= 0 ? 1 : -1;
          const relSpeedUnits = Math.abs(currentSpeed - v.speed);

          const isRearEnd = (dz > 0 || isSweptIntersect) && absX < (vWidth * 0.5 + 0.65);
          if (isRearEnd) {
            // Rear-end Collision into vehicle ahead:
            // 1. Physically clamp relative motion: player cannot travel through target Z
            this.player.speed = Math.min(this.player.speed * 0.45, v.speed * 0.85);
            this.player.targetSpeed = Math.min(this.player.targetSpeed, v.speed);
            // 2. Separate in Z so vehicle stays strictly ahead of player bumper
            v.mesh.position.z = Math.min(v.mesh.position.z, this.player.mesh.position.z - (halfL + 0.15));
            // 3. Shunt the vehicle forward with transferred momentum
            v.speed = Math.max(v.speed + relSpeedUnits * 0.65 + 3.0, currentSpeed * 0.85);
            this.player.suspensionPitch = 0.22;
          } else {
            // Lateral / Side-Swipe Collision:
            // 1. Push player completely outside the vehicle's bounding box
            this.player.x = THREE.MathUtils.clamp(v.mesh.position.x + bounceDir * (halfW + 0.22), -8.2, 8.2);
            this.player.mesh.position.x = this.player.x;
            // 2. Lateral speed deflection & friction sparks
            this.player.vx = bounceDir * (3.8 + relSpeedUnits * 0.15);
            this.player.steerAngle += bounceDir * 0.22;
            v.mesh.position.x = THREE.MathUtils.clamp(v.mesh.position.x - bounceDir * 0.45, -7.5, 7.5);
            this.player.speed = Math.max(0, this.player.speed * 0.82);
            if (this.traffic.spawnSparks) {
              this.traffic.spawnSparks(this.scratchVec.set(this.player.x + bounceDir * 0.85, 0.45, this.player.mesh.position.z), 12, 0xffd900);
            }
          }

          // Dynamic Velocity-Scaled Impact Damage
          if (!v.isColliding) {
            v.isColliding = true;
            const relKmh = relSpeedUnits * 9.0;
            const massFactor = v.isTanker ? 1.6 : (v.isTruck ? 1.4 : (v.isPolice ? 1.15 : 1.0));

            let baseDamage = 6;
            let severityTag = 'LIGHT BUMPER SCRAPE';
            let toastColor = 'gold';
            let shakeIntensity = 0.35;

            if (relKmh < 35) {
              baseDamage = 4 + (relKmh / 35) * 4; // 4% to 8% damage
              severityTag = 'GLANCING BUMPER SCRAPE';
              toastColor = 'gold';
              shakeIntensity = 0.28;
            } else if (relKmh < 110) {
              baseDamage = 8 + ((relKmh - 35) / 75) * 11; // 8% to 19% damage
              severityTag = 'MODERATE HIGHWAY IMPACT';
              toastColor = 'cyan';
              shakeIntensity = 0.52;
            } else if (relKmh < 200) {
              baseDamage = 19 + ((relKmh - 110) / 90) * 14; // 19% to 33% damage
              severityTag = 'HIGH-SPEED CRASH';
              toastColor = 'magenta';
              shakeIntensity = 0.76;
            } else {
              baseDamage = 33 + Math.min(27, ((relKmh - 200) / 100) * 22); // 33% to 55% damage
              severityTag = 'SUPERSONIC IMPACT';
              toastColor = 'magenta';
              shakeIntensity = 0.98;
            }

            const rawDamage = Math.round(baseDamage * massFactor);
            const actualDmg = this.player.takeDamage(rawDamage);
            progression.activeRunStats.damageTaken += actualDmg;
            this.camShake = shakeIntensity;
            audio.play('collision');
            this.vibrate([Math.round(shakeIntensity * 120), 40, Math.round(shakeIntensity * 180)]);

            const impactLocation = this.scratchVec.set((this.player.x + v.mesh.position.x) * 0.5, 0.5, (this.player.mesh.position.z + v.mesh.position.z) * 0.5);
            this.traffic.spawnExplosion(impactLocation, 0xff2a44, Math.round(15 + shakeIntensity * 20));
            if (this.traffic.spawnSparks) {
              this.traffic.spawnSparks(impactLocation, Math.round(12 + shakeIntensity * 16), 0xffea00);
            }
            this.showDamageOverlay();
            const vehicleName = v.isTanker ? 'CHEMICAL TANKER' : (v.isTruck ? 'HEAVY TRUCK' : (v.isPolice ? 'POLICE INTERCEPTOR' : 'TRAFFIC CAR'));
            this.toast(`${severityTag} (${vehicleName} • ${Math.round(relKmh)} KM/H) • -${actualDmg}% HULL`, toastColor);

            if (this.player.hull <= 0) {
              this.gameOver(false, false);
              return;
            }
          }
        }
      } else if (absX >= halfW + 0.4 || absZ >= halfL + 0.4) {
        v.isColliding = false;
      }
    }

    // B. NPC Traffic Loop Supercars
    if (this.npcCars) {
      for (const npc of this.npcCars) {
        if (!npc.car) continue;
        const npcHalfW = 2.15;
        const npcHalfL = 4.2;
        const dx = this.player.x - npc.car.position.x;
        const dz = this.player.mesh.position.z - npc.car.position.z;
        const absX = Math.abs(dx);
        const absZ = Math.abs(dz);

        if (absX < npcHalfW && absZ < npcHalfL) {
          const bounceDir = dx >= 0 ? 1 : -1;
          const isRearEnd = dz > 0 && absX < (npcHalfW * 0.5 + 0.65);
          if (isRearEnd) {
            npc.car.position.z = Math.min(npc.car.position.z, this.player.mesh.position.z - (npcHalfL + 0.15));
            this.player.speed = Math.min(this.player.speed * 0.45, npc.speed * 0.85);
            this.player.targetSpeed = Math.min(this.player.targetSpeed, npc.speed);
            npc.speed += 5;
            this.player.suspensionPitch = 0.22;
          } else {
            this.player.x = THREE.MathUtils.clamp(npc.car.position.x + bounceDir * (npcHalfW + 0.18), -8.2, 8.2);
            this.player.mesh.position.x = this.player.x;
            npc.car.position.x = THREE.MathUtils.clamp(npc.car.position.x - bounceDir * 0.35, -7.5, 7.5);
            this.player.vx = bounceDir * 3.5;
            this.player.speed = Math.max(0, this.player.speed * 0.8);
          }

          if (!npc.isColliding) {
            npc.isColliding = true;
            const dmg = this.player.takeDamage(18);
            progression.activeRunStats.damageTaken += dmg;
            this.camShake = 0.55;
            audio.play('collision');
            this.vibrate([80, 40, 120]);
            this.traffic.spawnExplosion(this.scratchVec.set(this.player.x, 0.5, this.player.mesh.position.z), 0x00f0ff, 20);
            this.showDamageOverlay();
            this.toast('NPC TRAFFIC COLLISION!', 'magenta');
            if (this.player.hull <= 0) {
              this.gameOver(false, false);
              return;
            }
          }
        } else if (absX >= npcHalfW + 0.4 || absZ >= npcHalfL + 0.4) {
          npc.isColliding = false;
        }
      }

      // B2. Mutual Collisions: NPC Street Racers vs Traffic Vehicles & Each Other (No NPC Phasing!)
      if (this.traffic && this.traffic.vehicles) {
        for (const npc of this.npcCars) {
          if (!npc.car) continue;
          for (const v of this.traffic.vehicles) {
            if (v.hit) continue;
            const halfW = 2.15;
            const halfL = (v.length + 4.2) * 0.5;
            const dx = npc.car.position.x - v.mesh.position.x;
            const dz = npc.car.position.z - v.mesh.position.z;
            const absX = Math.abs(dx);
            const absZ = Math.abs(dz);

            // Headway check: if NPC is behind traffic in same lane, match speed or swerve!
            if (absX < 2.0 && dz > 0 && dz < 18.0) {
              npc.speed = Math.min(npc.speed, v.speed * 0.94);
              if (dz < 12.0 && npc.laneChangeTimer > 1.0) {
                npc.laneChangeTimer = 0.1;
              }
            }

            // Solid Physical Impasse
            if (absX < halfW && absZ < halfL) {
              const isNpcTrailing = dz > 0;
              if (isNpcTrailing) {
                npc.car.position.z = v.mesh.position.z + halfL + 0.15;
                npc.speed = Math.min(npc.speed, v.speed * 0.85);
                v.speed = Math.max(v.speed, npc.speed + 2.0);
              } else {
                const bounce = dx >= 0 ? 1 : -1;
                npc.car.position.x = THREE.MathUtils.clamp(npc.car.position.x + bounce * 0.6, -7.5, 7.5);
                v.mesh.position.x = THREE.MathUtils.clamp(v.mesh.position.x - bounce * 0.6, -7.5, 7.5);
                npc.speed *= 0.9;
                v.speed *= 0.9;
              }
            }
          }
        }

        // Mutual Collisions: NPC Street Racers vs Each Other
        for (let i = 0; i < this.npcCars.length; i++) {
          for (let j = i + 1; j < this.npcCars.length; j++) {
            const npc1 = this.npcCars[i];
            const npc2 = this.npcCars[j];
            if (!npc1.car || !npc2.car) continue;

            const halfW = 2.2;
            const halfL = 4.2;
            const dx = npc1.car.position.x - npc2.car.position.x;
            const dz = npc1.car.position.z - npc2.car.position.z;
            const absX = Math.abs(dx);
            const absZ = Math.abs(dz);

            if (absX < 2.0 && dz > 0 && dz < 16.0) {
              npc1.speed = Math.min(npc1.speed, npc2.speed * 0.95);
            } else if (absX < 2.0 && dz < 0 && -dz < 16.0) {
              npc2.speed = Math.min(npc2.speed, npc1.speed * 0.95);
            }

            if (absX < halfW && absZ < halfL) {
              const isNpc1Trailing = dz > 0;
              if (isNpc1Trailing) {
                npc1.car.position.z = npc2.car.position.z + halfL + 0.15;
                npc1.speed = Math.min(npc1.speed, npc2.speed * 0.85);
              } else {
                npc2.car.position.z = npc1.car.position.z + halfL + 0.15;
                npc2.speed = Math.min(npc2.speed, npc1.speed * 0.85);
              }
              const bounce = dx >= 0 ? 1 : -1;
              npc1.car.position.x = THREE.MathUtils.clamp(npc1.car.position.x + bounce * 0.5, -7.5, 7.5);
              npc2.car.position.x = THREE.MathUtils.clamp(npc2.car.position.x - bounce * 0.5, -7.5, 7.5);
            }
          }
        }
      }
    }

    // C. Sidewalk Wandering Pedestrians
    if (this.pedestrianManager && this.pedestrianManager.pedestrians) {
      for (const p of this.pedestrianManager.pedestrians) {
        if (!p.mesh) continue;
        const dx = this.player.x - p.mesh.position.x;
        const dz = this.player.mesh.position.z - p.mesh.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 1.9) {
          // Physical strike & ragdoll knockback
          p.mesh.position.x += Math.sign(dx || 1) * 3.2;
          p.mesh.position.y += 2.0;
          p.mesh.rotation.z += 1.6;
          p.mesh.rotation.x += 1.4;

          this.player.speed *= 0.75;
          this.camShake = 0.4;
          audio.play('collision');
          this.vibrate(60);
          this.traffic.spawnExplosion(p.mesh.position, 0xff2a85, 16);
          this.toast('PEDESTRIAN IMPACT!', 'magenta');
        }
      }
    }

    // D. Obstacles & Concrete Barriers
    for (const o of this.traffic.obstacles) {
      const obsHalfW = 1.35;
      const obsHalfL = 1.5;
      const dx = this.player.x - o.mesh.position.x;
      const dz = this.player.mesh.position.z - o.mesh.position.z;
      const absX = Math.abs(dx);
      const absZ = Math.abs(dz);

      if (absX < obsHalfW && absZ < obsHalfL) {
        const bounceDir = dx >= 0 ? 1 : -1;
        if (o.isSpike) {
          if (!o.isColliding) {
            o.isColliding = true;
            const dmg = this.player.takeDamage(12);
            progression.activeRunStats.damageTaken += dmg;
            this.player.speed *= 0.45;
            this.camShake = 0.45;
            audio.play('collision');
            this.vibrate(90);
            this.toast('TIRES PUNCTURED BY SPIKES', 'magenta');
          }
        } else if (o.isRoadblock) {
          // SWAT Armored Roadblock: Severe deflection & heavy structural damage
          this.player.x = THREE.MathUtils.clamp(o.mesh.position.x + bounceDir * (obsHalfW + 0.15), -8.2, 8.2);
          this.player.mesh.position.x = this.player.x;
          this.player.speed = Math.max(0, this.player.speed * 0.25);

          if (!o.isColliding) {
            o.isColliding = true;
            const dmg = this.player.takeDamage(24);
            progression.activeRunStats.damageTaken += dmg;
            this.camShake = 0.65;
            audio.play('collision');
            this.vibrate([100, 60, 150]);
            this.traffic.spawnExplosion(this.scratchVec.set(this.player.x, 0.6, this.player.mesh.position.z), 0xff0044, 22);
            if (this.traffic.spawnSparks) {
              this.traffic.spawnSparks(this.scratchVec.set(this.player.x, 0.5, this.player.mesh.position.z), 18, 0xff0044);
            }
            this.toast('💥 HEAVY SWAT ROADBLOCK IMPACT!', 'magenta');
            if (this.player.hull <= 0) {
              this.gameOver(false, false);
              return;
            }
          }
        } else {
          // Hard physical barrier / barrel: SOLID LATERAL SEPARATION & SPEED CLAMP
          this.player.x = THREE.MathUtils.clamp(o.mesh.position.x + bounceDir * (obsHalfW + 0.1), -8.2, 8.2);
          this.player.mesh.position.x = this.player.x;
          this.player.speed = Math.max(0, this.player.speed * 0.35);

          if (!o.isColliding) {
            o.isColliding = true;
            const dmg = this.player.takeDamage(18);
            progression.activeRunStats.damageTaken += dmg;
            this.camShake = 0.55;
            audio.play('collision');
            this.vibrate([60, 40, 100]);
            this.traffic.spawnExplosion(this.scratchVec.set(this.player.x, 0.5, this.player.mesh.position.z), 0xff6600, 18);
            if (this.traffic.spawnSparks) {
              this.traffic.spawnSparks(this.scratchVec.set(this.player.x, 0.45, this.player.mesh.position.z), 16, 0xffaa00);
            }
            this.toast('SOLID BARRIER COLLISION', 'magenta');
            if (this.player.hull <= 0) {
              this.gameOver(false, false);
              return;
            }
          }
        }
        this.showDamageOverlay();
      } else if (absX >= obsHalfW + 0.4 || absZ >= obsHalfL + 0.4) {
        o.isColliding = false;
      }
    }

    // Collectibles Pickup
    for (let i = this.traffic.collectibles.length - 1; i >= 0; i--) {
      const c = this.traffic.collectibles[i];
      if (c.mesh.position.distanceTo(this.player.mesh.position) < 2.4) {
        if (c.type === 'coin') {
          audio.play('pickup');
          this.traffic.spawnExplosion(c.mesh.position, 0xffea00, 12);
          progression.activeRunStats.coinsEarned += 10;
          this.score += 150;
          this.spawnScorePopup('+10 CREDITS', '#ffb800');
        } else if (c.type === 'nitro') {
          audio.play('nitro_pickup');
          this.traffic.spawnExplosion(c.mesh.position, 0x00d9ff, 18);
          this.player.addNitro(75);
          this.player.triggerSpeedBoost(1.5, 2.5); // Instant supersonic nitro boost surge!
          progression.activeRunStats.coinsEarned += 25;
          this.score += 350;
          this.spawnScorePopup('⚡ NITRO SURGE! +350 PTS', '#00d9ff');
          this.toast('SUPERCHARGED NITRO BOOST ACTIVATED!', 'cyan');
        } else if (c.type === 'repair') {
          audio.play('repair');
          this.traffic.spawnExplosion(c.mesh.position, 0x00ff88, 16);
          const healed = this.player.repairHull(35);
          progression.activeRunStats.coinsEarned += 20;
          this.score += 400;
          this.spawnScorePopup(`💚 LIFE PACK! +${healed} HP`, '#00ff88');
          this.toast(`LIFE PACK ACQUIRED! +${healed} HP REPAIRED`, 'green');
          if (this.player.hull > 25 && this.ui.overlayRedAlert) {
            this.ui.overlayRedAlert.classList.add('hidden');
          }
        }

        this.scene.remove(c.mesh);
        this.traffic.collectibles.splice(i, 1);
      }
    }

    // Sprint Mode Rivals Update & Position Tracking
    if (this.gameMode === 'SPRINT' && this.rivalCars.length > 0) {
      let playerPos = 1;
      for (const rival of this.rivalCars) {
        rival.dist += rival.speed * dt;
        if (rival.dist > this.distance) {
          playerPos++;
        }
      }
      this.racePosition = playerPos;
      if (this.ui.racePosNum) {
        const suffixes = ['ST', 'ND', 'RD', 'TH'];
        const sfx = suffixes[this.racePosition - 1] || 'TH';
        this.ui.racePosNum.textContent = `${this.racePosition}${sfx}`;
        this.ui.racePosNum.style.color = this.racePosition === 1 ? '#00ff88' : (this.racePosition === 2 ? '#00d9ff' : (this.racePosition === 3 ? '#ffb800' : '#ff4444'));
      }

      // Check Finish Line (3,000m)
      if (this.distance >= this.sprintTargetDistance) {
        const won = this.racePosition === 1;
        audio.play('fever');
        this.vibrate([100, 100, 300]);
        if (won) {
          progression.data.coins += 1500;
          progression.save();
          this.toast('1ST PLACE FINISH! SPRINT CHAMPION! +1,500 CREDITS', 'gold');
        } else {
          progression.data.coins += 400;
          progression.save();
          this.toast(`SPRINT FINISHED: ${this.racePosition}TH PLACE! +400 CREDITS`, 'cyan');
        }
        this.gameOver(true, won);
        return;
      }
    }

    // Time Attack Mode Ghost Telemetry & Sector Splits Tracking
    if (this.gameMode === 'TIME_ATTACK') {
      this.timeAttackElapsed += dt;
      if (this.ui.timeattackTimer) {
        const mins = Math.floor(this.timeAttackElapsed / 60);
        const secs = Math.floor(this.timeAttackElapsed % 60);
        const ms = Math.floor((this.timeAttackElapsed % 1) * 100);
        this.ui.timeattackTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
      }

      // 30 Hz Telemetry Recording (~0.0333s)
      this.ghostRecordTimer += dt;
      if (this.ghostRecordTimer >= 0.0333) {
        this.ghostRecordTimer = 0;
        this.recordedGhostSamples.push({
          t: Number(this.timeAttackElapsed.toFixed(3)),
          x: Number(this.player.x.toFixed(3)),
          z: Number(this.player.mesh.position.z.toFixed(3)),
          dist: Number(this.distance.toFixed(1)),
          speed: Number(this.player.speed.toFixed(2)),
          steer: Number((this.player.steerInput || 0).toFixed(2)),
          yaw: Number(this.player.mesh.rotation.y.toFixed(3)),
          boost: Boolean(this.player.isBoosting),
          drift: Boolean(this.player.isDrifting)
        });
      }

      // Ghost Car Playback & Interpolation
      if (this.activeGhostData && this.activeGhostData.samples && this.activeGhostData.samples.length > 0) {
        const samples = this.activeGhostData.samples;
        const curT = this.timeAttackElapsed;
        let ghostFrame = samples[0];

        if (curT <= samples[0].t) {
          ghostFrame = samples[0];
        } else if (curT >= samples[samples.length - 1].t) {
          ghostFrame = samples[samples.length - 1];
        } else {
          let low = 0;
          let high = samples.length - 1;
          while (low <= high) {
            const mid = Math.floor((low + high) / 2);
            if (samples[mid].t <= curT) {
              low = mid + 1;
            } else {
              high = mid - 1;
            }
          }
          const idx0 = Math.max(0, high);
          const idx1 = Math.min(samples.length - 1, idx0 + 1);
          const s0 = samples[idx0];
          const s1 = samples[idx1];
          const span = s1.t - s0.t;
          const ratio = span > 0.0001 ? (curT - s0.t) / span : 0;
          ghostFrame = {
            t: curT,
            x: s0.x + (s1.x - s0.x) * ratio,
            z: s0.z + (s1.z - s0.z) * ratio,
            dist: s0.dist + (s1.dist - s0.dist) * ratio,
            yaw: s0.yaw + (s1.yaw - s0.yaw) * ratio,
            speed: s0.speed + (s1.speed - s0.speed) * ratio
          };
        }

        if (this.ghostCarMesh) {
          const deltaDist = ghostFrame.dist - this.distance;
          const ghostScreenZ = -8 - deltaDist;
          this.ghostCarMesh.position.set(ghostFrame.x, 0.19, ghostScreenZ);
          this.ghostCarMesh.rotation.set(0, ghostFrame.yaw, 0);
          this.ghostCarMesh.visible = (ghostScreenZ >= -140 && ghostScreenZ <= 15);
        }

        // Live Delta Split Calculation at current distance:
        // Find ghost elapsed time when ghost was at this.distance
        let ghostTimeAtDist = null;
        if (this.distance <= samples[0].dist) {
          ghostTimeAtDist = samples[0].t;
        } else if (this.distance >= samples[samples.length - 1].dist) {
          ghostTimeAtDist = samples[samples.length - 1].t;
        } else {
          let low = 0;
          let high = samples.length - 1;
          while (low <= high) {
            const mid = Math.floor((low + high) / 2);
            if (samples[mid].dist <= this.distance) {
              low = mid + 1;
            } else {
              high = mid - 1;
            }
          }
          const d0 = Math.max(0, high);
          const d1 = Math.min(samples.length - 1, d0 + 1);
          const s0 = samples[d0];
          const s1 = samples[d1];
          const distSpan = s1.dist - s0.dist;
          const distRatio = distSpan > 0.01 ? (this.distance - s0.dist) / distSpan : 0;
          ghostTimeAtDist = s0.t + (s1.t - s0.t) * distRatio;
        }

        if (ghostTimeAtDist !== null) {
          const deltaT = this.timeAttackElapsed - ghostTimeAtDist;
          this.liveDeltaVsGhost = Number(deltaT.toFixed(2));
          if (this.ui.deltaSplit) {
            if (deltaT < 0) {
              this.ui.deltaSplit.textContent = `-${Math.abs(deltaT).toFixed(2)}s`;
              this.ui.deltaSplit.style.color = '#00ff88';
            } else if (deltaT > 0) {
              this.ui.deltaSplit.textContent = `+${deltaT.toFixed(2)}s`;
              this.ui.deltaSplit.style.color = '#ff2a85';
            } else {
              this.ui.deltaSplit.textContent = `+0.00s`;
              this.ui.deltaSplit.style.color = '#8fa0b5';
            }
          }
        }
      } else {
        if (this.ghostCarMesh) this.ghostCarMesh.visible = false;
        if (this.ui.deltaSplit) {
          this.ui.deltaSplit.textContent = '--.--';
          this.ui.deltaSplit.style.color = '#8fa0b5';
        }
      }

      // Check 500m Sector Markers
      if (this.distance >= this.nextSectorMarker && this.nextSectorMarker < this.timeAttackCourseLength) {
        const sector = this.nextSectorMarker;
        this.currentRunSectorSplits[sector] = Number(this.timeAttackElapsed.toFixed(2));
        const ghostSectorTime = this.activeGhostData?.sectorSplits?.[sector];
        if (ghostSectorTime !== undefined) {
          const splitDiff = this.timeAttackElapsed - ghostSectorTime;
          if (splitDiff < 0) {
            audio.play('fever');
            this.toast(`SECTOR ${sector}M: -${Math.abs(splitDiff).toFixed(2)}s (AHEAD)`, 'green');
          } else {
            audio.play('collision');
            this.toast(`SECTOR ${sector}M: +${splitDiff.toFixed(2)}s (BEHIND)`, 'gold');
          }
        } else {
          audio.play('gear_shift');
          this.toast(`SECTOR ${sector}M: ${this.timeAttackElapsed.toFixed(2)}s`, 'cyan');
        }
        this.nextSectorMarker += 500;
      }

      // Check Course Finish Line
      if (this.distance >= this.timeAttackCourseLength) {
        const finalTime = Number(this.timeAttackElapsed.toFixed(2));
        const course = this.timeAttackCourseLength;
        this.currentRunSectorSplits[course] = finalTime;
        let result = { isNewRecord: false, previousBest: null, difference: null };
        if (progression.saveTimeAttackLap) {
          result = progression.saveTimeAttackLap(course, finalTime, this.currentRunSectorSplits, this.recordedGhostSamples);
        }
        audio.play('fever');
        this.vibrate([100, 100, 300]);
        if (result.isNewRecord) {
          this.toast(`NEW RECORD! ${finalTime.toFixed(2)}s ON ${course}M! +2,000 CREDITS`, 'gold');
          progression.data.coins += 2000;
          progression.save();
        } else {
          this.toast(`FINISH! ${finalTime.toFixed(2)}s (+${result.difference ? result.difference.toFixed(2) : 0}s). +600 CREDITS`, 'cyan');
          progression.data.coins += 600;
          progression.save();
        }
        this.gameOver(true, result.isNewRecord);
        return;
      }
    }

    // Day 18: Highway Patrol Interceptor Mode Pursuit & Takedown Loop
    if (this.gameMode === 'INTERCEPTOR') {
      // 1. Mission Timer
      this.interceptorTimer = Math.max(0, this.interceptorTimer - dt);
      if (this.ui.interceptorTimer) {
        const mins = Math.floor(this.interceptorTimer / 60);
        const secs = Math.floor(this.interceptorTimer % 60);
        const ms = Math.floor((this.interceptorTimer % 1) * 100);
        this.ui.interceptorTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
      }

      if (this.interceptorTimer <= 0) {
        audio.play('collision');
        this.toast('MISSION FAILED — OUTLAWS EVADED PURSUIT!', 'red');
        this.gameOver(false, false);
        return;
      }

      // 2. Police Siren Strobe Lightbar & Bullbar Update
      if (this.policeLightbarGroup && this.policeLightbarGroup.userData) {
        const strobe = Math.sin(performance.now() * 0.02) > 0;
        const { sirenRedMesh, sirenBlueMesh, sirenLight } = this.policeLightbarGroup.userData;
        if (this.sirenActive) {
          if (sirenRedMesh) sirenRedMesh.visible = strobe;
          if (sirenBlueMesh) sirenBlueMesh.visible = !strobe;
          if (sirenLight) {
            sirenLight.visible = true;
            sirenLight.color.setHex(strobe ? 0xff0044 : 0x0088ff);
          }
        } else {
          if (sirenRedMesh) sirenRedMesh.visible = false;
          if (sirenBlueMesh) sirenBlueMesh.visible = false;
          if (sirenLight) sirenLight.visible = false;
        }
      }

      // 3. Spike Strip Cooldown & Active Strips Recycling
      if (this.spikeCooldown > 0) this.spikeCooldown -= dt;
      for (let i = this.spikeStrips.length - 1; i >= 0; i--) {
        const sp = this.spikeStrips[i];
        const screenZ = -8 + (sp.dist - this.distance);
        sp.mesh.position.set(sp.x, 0.04, screenZ);
        if (screenZ > 25) {
          if (this.scene) this.scene.remove(sp.mesh);
          this.spikeStrips.splice(i, 1);
        }
      }

      // 4. Update Suspect Outlaws
      let nearestSuspect = null;
      let minSuspectDist = 99999;

      for (const suspect of this.interceptorSuspects) {
        if (suspect.busted) {
          // Busted suspect spinning off to the shoulder
          if (suspect.mesh) {
            suspect.x += (suspect.x >= 0 ? 1 : -1) * dt * 2.8;
            suspect.yaw += dt * 4.5;
            suspect.mesh.rotation.y = suspect.yaw;
            const screenZ = -8 - (suspect.dist - this.distance);
            suspect.mesh.position.set(suspect.x, 0.19, screenZ);
          }
          continue;
        }

        // Active suspect movement
        suspect.dist += (suspect.speed / 3.6) * dt;
        const relDist = suspect.dist - this.distance;
        const screenZ = -8 - relDist;

        if (relDist < minSuspectDist) {
          minSuspectDist = relDist;
          nearestSuspect = suspect;
        }

        // Suspect evasion AI
        suspect.steerTimer -= dt;
        if (suspect.steerTimer <= 0) {
          suspect.steerTimer = 0.8 + Math.random() * 0.9;
          if (relDist < 55) {
            suspect.targetX = THREE.MathUtils.clamp((Math.random() - 0.5) * 11.0, -5.5, 5.5);
          }
        }
        suspect.x += (suspect.targetX - suspect.x) * Math.min(1, dt * 3.5);

        // Spinout recovery
        if (Math.abs(suspect.spinSpeed) > 0.01) {
          suspect.yaw += suspect.spinSpeed * dt;
          suspect.spinSpeed *= Math.exp(-dt * 4.0);
        } else {
          suspect.yaw *= Math.exp(-dt * 5.0);
        }

        if (suspect.mesh) {
          suspect.mesh.position.set(suspect.x, 0.19, screenZ);
          suspect.mesh.rotation.y = suspect.yaw;
          suspect.mesh.visible = (screenZ >= -145 && screenZ <= 25);
        }

        // Spike Strip Contact
        for (let si = this.spikeStrips.length - 1; si >= 0; si--) {
          const sp = this.spikeStrips[si];
          if (Math.abs(suspect.x - sp.x) < 2.2 && Math.abs(suspect.dist - sp.dist) < 3.5) {
            suspect.hp -= 50;
            suspect.speed = Math.max(80, suspect.speed * 0.4);
            suspect.shredded = true;
            audio.play('collision');
            audio.playPoliceRadio('spikes');
            this.toast(`CRITICAL HIT! ${suspect.name} TIRES SHREDDED BY SPIKES!`, 'cyan');
            if (this.scene) this.scene.remove(sp.mesh);
            this.spikeStrips.splice(si, 1);
            if (suspect.hp <= 0) {
              this.takedownSuspect(suspect);
            }
            break;
          }
        }

        // PIT Maneuver Ramming Contact
        const dx = Math.abs(this.player.x - suspect.x);
        const dz = Math.abs(screenZ - (-8));
        if (dx < 2.1 && dz < 3.4 && !suspect.busted) {
          const damage = 35 + Math.floor(Math.random() * 10);
          suspect.hp -= damage;
          suspect.spinSpeed = (this.player.x < suspect.x ? 1 : -1) * 8.5;
          suspect.speed = Math.max(90, suspect.speed - 25);
          this.camShake = 0.55;
          audio.play('collision');
          audio.playPoliceRadio('contact');
          this.vibrate([80, 50, 150]);
          this.toast(`PIT MANEUVER HIT! -${damage} HP ON ${suspect.name}`, 'gold');

          if (suspect.hp <= 0) {
            this.takedownSuspect(suspect);
          }
        }
      }

      // Update HUD Outlaw Target Tracker
      if (nearestSuspect && this.ui.suspectTracker) {
        const dM = Math.max(0, Math.round(minSuspectDist));
        this.ui.suspectTracker.textContent = `${nearestSuspect.name} • ${dM}M`;
        if (this.ui.suspectHpBar) {
          const pct = Math.max(0, (nearestSuspect.hp / nearestSuspect.maxHp) * 100);
          this.ui.suspectHpBar.style.width = `${pct}%`;
          this.ui.suspectHpBar.style.background = pct > 50 ? '#00ff88' : (pct > 25 ? '#ffb800' : '#ff2a44');
        }
      }
    }

    // Day 19: Elimination Survival Mode Loop
    if (this.gameMode === 'ELIMINATION') {
      // 1. Ticking Countdown Clock
      this.eliminationTimer = Math.max(0, this.eliminationTimer - dt);

      // Audio countdown urgency (beeps at each second for <= 5 seconds)
      const currentSec = Math.ceil(this.eliminationTimer);
      if (currentSec <= 5 && currentSec > 0 && currentSec !== this.eliminationLastTickSecond) {
        this.eliminationLastTickSecond = currentSec;
        const urgency = (6 - currentSec) / 5; // 0.2 to 1.0
        audio.playEliminationCountdown(urgency);
        this.vibrate(50);
      }

      // Update timer HUD
      if (this.ui.eliminationTimer) {
        this.ui.eliminationTimer.textContent = `${this.eliminationTimer.toFixed(1)}s`;
        if (this.eliminationTimer <= 5.0) {
          this.ui.eliminationTimer.style.color = '#ff0033';
          this.ui.eliminationTimer.style.textShadow = '0 0 10px #ff0033';
        } else {
          this.ui.eliminationTimer.style.color = '#ff3b30';
          this.ui.eliminationTimer.style.textShadow = 'none';
        }
      }

      // Timer Expiration: Eliminate the lowest vehicle!
      if (this.eliminationTimer <= 0) {
        this.eliminateLastPlaceVehicle();
      }

      // 2. EMP Active Timer Decays
      if (this.empActiveTimer > 0) {
        this.empActiveTimer -= dt;
        if (this.empActiveTimer <= 0 && this.ui.buffEmp) {
          this.ui.buffEmp.className = 'buff-icon inactive';
          this.ui.buffEmp.style.borderColor = 'rgba(180, 0, 255, 0.3)';
          this.ui.buffEmp.style.color = '#8fa0b5';
        }
      }

      // 3. Update Rivals: Physics, Overtaking AI, EMP Status
      if (!this.eliminationRivals || this.eliminationRivals.length === 0) {
        this.initEliminationGrid();
      }

      for (let i = 0; i < this.eliminationRivals.length; i++) {
        const rival = this.eliminationRivals[i];
        if (rival.eliminated) {
          if (rival.mesh) rival.mesh.visible = false;
          continue;
        }

        // Handle EMP Choke
        if (rival.isEmpDisabled > 0) {
          rival.isEmpDisabled -= dt;
          rival.speed = Math.max(55, rival.speed - dt * 120);
        } else {
          // Accelerate back to base speed + dynamic race variance
          const targetSpeed = rival.baseSpeed + Math.sin(this.distance * 0.01 + i) * 12;
          rival.speed += (targetSpeed - rival.speed) * Math.min(1, dt * 2.5);
        }

        // Advance rival distance
        rival.dist += (rival.speed * (1000 / 3600)) * dt;

        // Smooth lane change toward target lane
        rival.x += (rival.targetLane * 2.8 - rival.x) * Math.min(1, dt * 3.5);

        // Position rival mesh on screen relative to player
        const screenZ = -(rival.dist - this.distance) - 8;
        if (rival.mesh) {
          rival.mesh.position.set(rival.x, 0.19, screenZ);
          rival.mesh.visible = (screenZ < 25 && screenZ > -220);

          // Subtle steering tilt
          rival.mesh.rotation.y = (rival.targetLane * 2.8 - rival.x) * 0.08;
        }

        // Periodic lane switching AI
        if (Math.random() < 0.015) {
          const lanes = [-1.5, -0.75, 0.0, 0.75, 1.5];
          rival.targetLane = lanes[Math.floor(Math.random() * lanes.length)];
        }
      }

      // 4. Update Live Rankings & HUD
      const activeRivals = this.eliminationRivals.filter(r => !r.eliminated);
      const allActive = [
        { isPlayer: true, name: 'Player', dist: this.distance },
        ...activeRivals.map(r => ({ isPlayer: false, name: r.name, dist: r.dist }))
      ];
      allActive.sort((a, b) => b.dist - a.dist);
      const playerRank = allActive.findIndex(a => a.isPlayer) + 1;
      const totalActive = allActive.length;

      if (this.ui.eliminationRank) {
        const suffixes = ['ST', 'ND', 'RD', 'TH', 'TH', 'TH', 'TH', 'TH'];
        this.ui.eliminationRank.textContent = `POS: ${playerRank}${suffixes[playerRank - 1] || 'TH'}`;
        this.ui.eliminationRank.style.color = playerRank === 1 ? '#00ff88' : (playerRank === totalActive ? '#ff2a44' : '#ffb800');
      }
      if (this.ui.eliminationSurvivors) {
        this.ui.eliminationSurvivors.textContent = `${totalActive}/8 LEFT`;
      }
      if (this.ui.eliminationDanger) {
        if (playerRank === totalActive && totalActive > 1) {
          this.ui.eliminationDanger.classList.remove('hidden');
        } else {
          this.ui.eliminationDanger.classList.add('hidden');
        }
      }

      // 5. Spawn Dynamic Survival Power-Ups on Highway
      if (this.distance >= this.eliminationNextPowerupDist) {
        const kinds = ['booster', 'shield', 'emp'];
        const chosenKind = kinds[Math.floor(Math.random() * kinds.length)];
        this.spawnEliminationPowerup(chosenKind, 130);
        this.eliminationNextPowerupDist = this.distance + 140 + Math.random() * 40;
      }

      // 6. Update Power-Ups (Rotation, Bobbing, Collision Detection)
      for (let pi = this.eliminationPowerups.length - 1; pi >= 0; pi--) {
        const p = this.eliminationPowerups[pi];
        if (p.collected) {
          if (p.mesh) p.mesh.visible = false;
          continue;
        }

        const screenZ = -(p.dist - this.distance) - 8;
        if (p.mesh) {
          p.mesh.position.set(p.x, 0.85 + Math.sin(performance.now() * 0.005) * 0.25, screenZ);
          p.mesh.rotation.y += dt * 3.0;
          p.mesh.visible = (screenZ < 25 && screenZ > -220);
        }

        // Collection detection
        if (Math.abs(this.player.x - p.x) < 1.75 && Math.abs(screenZ - (-8)) < 2.5) {
          this.collectPowerup(p);
        }

        // Despawn passed power-ups
        if (screenZ > 30) {
          if (p.mesh) this.scene.remove(p.mesh);
          this.eliminationPowerups.splice(pi, 1);
        }
      }

      // 7. Shield Mesh Animation
      if (this.shieldMesh) {
        this.shieldMesh.rotation.y += dt * 2.5;
        this.shieldMesh.rotation.x += dt * 1.2;
      }
    }

    // 10. Dynamic Camera Motion & Wide-Angle Long Highway Sightline
    const dynamicFov = 64 + Math.min(18, (kmh / 360) * 16) + (this.player.isBoosting ? 8 : 0) + (this.player.isAirborne ? 4 : 0) - (this.player.isBraking ? 5 : 0);
    this.camera.fov += (dynamicFov - this.camera.fov) * Math.min(1, dt * 5.2);
    this.camera.updateProjectionMatrix();

    // High-speed asphalt micro-rumble (smooth & subtle)
    const speedRumble = (kmh > 240) ? Math.min(0.025, ((kmh - 240) / 140) * 0.02) : 0;
    this.camShake = Math.max(0, this.camShake - dt * 2.8);
    const totalShake = this.camShake + speedRumble;

    // Smooth Harmonic Camera Rumble & Impact Shake (eliminates single-frame jagged twitch)
    const timeNow = performance.now() * 0.035;
    const shakeNoiseX = Math.sin(timeNow * 1.1) * totalShake * 0.45;
    const shakeNoiseY = Math.cos(timeNow * 0.9) * totalShake * 0.35;

    // Cinematic GT Chase Cam: Elevated rear angle that reveals 150+ meters of open highway ahead
    const targetCamX = this.player.x * 0.48 + shakeNoiseX;
    const targetCamY = 3.8 + this.player.mesh.position.y * 0.48 + shakeNoiseY - (this.player.isBraking ? 0.16 : 0);
    const targetCamZ = 1.2 + (this.player.isBoosting ? 0.8 : 0) - (this.player.isBraking ? 0.45 : 0);

    this.camera.position.x += (targetCamX - this.camera.position.x) * Math.min(1, dt * 7.0);
    this.camera.position.y += (targetCamY - this.camera.position.y) * Math.min(1, dt * 6.0);
    this.camera.position.z += (targetCamZ - this.camera.position.z) * Math.min(1, dt * 5.2);

    // Look far down the highway (Z = -85m) towards the horizon so all 3 lanes, oncoming cars, ramps, and horizon are fully visible
    this.camera.lookAt(
      this.player.x * 0.22,
      1.80 + this.player.mesh.position.y * 0.32,
      -85
    );

    // Dynamic speed warp radial lines
    const warpOpacity = this.player.isBoosting ? '0.85' : (kmh > 260 ? String(Math.min(0.65, (kmh - 260) / 100)) : '0');
    this.ui.overlayWarp.style.opacity = warpOpacity;
    this.ui.overlayShield.style.opacity = this.player.shieldActive ? '0.75' : '0';

    this.updateHud(kmh);
  }

  updateHeatHud() {
    if (!this.ui.heatStars || !this.ui.heatStars.length) return;
    const roundedHeat = Math.round(this.heatLevel);
    this.ui.heatStars.forEach((star, idx) => {
      star.classList.toggle('active', idx < roundedHeat);
    });
  }

  increaseHeat(amt) {
    const oldLevel = Math.floor(this.heatLevel);
    this.heatLevel = Math.max(0, Math.min(5, this.heatLevel + amt));
    const newLevel = Math.floor(this.heatLevel);
    this.updateHeatHud();
    if (newLevel > oldLevel && newLevel >= 1) {
      this.toast(`🚨 HEAT LEVEL ${newLevel}! HIGHWAY PATROL ALERTED`, 'magenta');
      audio.play('fever');
    }
  }

  triggerEmpShockwave() {
    return this.triggerKineticEmp();
  }

  triggerKineticEmp() {
    if (this.state !== 'RUNNING') return;
    if (this.empCooldown > 0) return;
    if (this.player.nitro < 25) {
      this.toast('EMP REQUIRES 25% NITRO OVERDRIVE CHARGE', 'magenta');
      return;
    }

    this.player.nitro = Math.max(0, this.player.nitro - 25);
    this.empCooldown = 3.2;
    audio.play('emp_blast');
    this.camShake = 0.55;
    this.vibrate([100, 50, 150]);

    // Visual Expanding Shockwave Ring (reused in update loop — zero setInterval churn!)
    if (!this._empRingGeo) {
      this._empRingGeo = new THREE.RingGeometry(0.6, 2.4, 20);
      this._empRingGeo.rotateX(-Math.PI / 2);
    }
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9
    });
    const ringMesh = new THREE.Mesh(this._empRingGeo, ringMat);
    ringMesh.position.set(this.player.x, 0.45, this.player.mesh.position.z);
    this.scene.add(ringMesh);
    if (!this._activeBlasts) this._activeBlasts = [];
    this._activeBlasts.push({ mesh: ringMesh, mat: ringMat, scale: 1.0, rate: 16.0, fade: 2.6, isRing: true });

    // Deflect all traffic vehicles within 45m out of player lane into shoulders
    let clearedCount = 0;
    if (this.traffic && this.traffic.vehicles) {
      const pz = this.player.mesh.position.z;
      this.traffic.vehicles.forEach(v => {
        const rz = v.mesh.position.z - pz;
        if (rz < 0 && rz > -45) {
          clearedCount++;
          const side = Math.sign(v.mesh.position.x || 1) || 1;
          v.mesh.position.x = side * 8.5;
          v.speed *= 0.5;
          this.traffic.spawnExplosion(v.mesh.position, 0x00f0ff, 12);
        }
      });
    }

    this.toast(`⚡ KINETIC EMP SHOCKWAVE DISCHARGED! ${clearedCount} CARS CLEARED`, 'cyan');
    this.spawnScorePopup('+300 KINETIC EMP', '#00f0ff');
    this.score += 300;
  }

  showDamageOverlay() {
    this.ui.overlayDamage.style.opacity = '1';
    setTimeout(() => {
      this.ui.overlayDamage.style.opacity = '0';
    }, 240);
  }

  _renderRadarBlips(container, poolKey, items) {
    if (!container) return;
    const pool = this._radarBlipPools[poolKey];
    const maxBlips = 6;
    while (pool.length < maxBlips) {
      const el = document.createElement('div');
      el.className = 'radar-blip';
      el.style.display = 'none';
      container.appendChild(el);
      pool.push(el);
    }
    const n = Math.min(maxBlips, items.length);
    for (let i = 0; i < maxBlips; i++) {
      const el = pool[i];
      if (i < n) {
        const it = items[i];
        const cls = `radar-blip ${it.cls}`;
        if (el.className !== cls) el.className = cls;
        el.style.display = 'block';
        el.style.top = `${it.top.toFixed(1)}%`;
      } else if (el.style.display !== 'none') {
        el.style.display = 'none';
      }
    }
  }

  updateHud(kmh) {
    // Throttle HUD DOM updates to tier hudHz (12 Hz Potato / 15 Hz Mid / 20 Hz High)
    const now = performance.now();
    const minInterval = 1000 / ((this.tierConfig && this.tierConfig.hudHz) || 15);
    if (this._lastHudTime && (now - this._lastHudTime) < minInterval) {
      this.updateSpeedLines(kmh);
      return;
    }
    this._lastHudTime = now;

    const c = this._hudCache;
    const distStr = `${Math.floor(this.distance)}`;
    if (c.dist !== distStr) { c.dist = distStr; this.ui.distance.textContent = distStr; }
    const scoreStr = this.score.toLocaleString();
    if (c.score !== scoreStr) { c.score = scoreStr; this.ui.score.textContent = scoreStr; }
    const coinVal = progression.activeRunStats.coinsEarned;
    if (c.coins !== coinVal) { c.coins = coinVal; this.ui.coins.textContent = coinVal; }
    const multStr = `x${this.multiplier}`;
    if (c.mult !== multStr) { c.mult = multStr; this.ui.multiplier.textContent = multStr; }

    const hullPct = Math.max(0, Math.round((this.player.hull / this.player.maxHull) * 100));
    if (c.hull !== hullPct) {
      c.hull = hullPct;
      this.ui.hullBar.style.width = `${hullPct}%`;
      this.ui.hullBox.classList.toggle('hull-low', hullPct < 30);
    }

    // Full-Screen Emergency Red Alert Blinking Border on Low Health (Critical damage state)
    const isCriticalHealth = hullPct <= 35 && hullPct > 0;
    if (this.ui.overlayRedAlert && c.crit !== isCriticalHealth) {
      c.crit = isCriticalHealth;
      this.ui.overlayRedAlert.classList.toggle('hidden', !isCriticalHealth);
    }
    if (isCriticalHealth && (this.state === 'RUNNING' || this.state === 'PLAYING')) {
      this.redAlertAudioTimer = (this.redAlertAudioTimer || 0) + (minInterval / 1000);
      if (this.redAlertAudioTimer >= 0.85) {
        this.redAlertAudioTimer = 0;
        audio.play('red_alert');
      }
    } else {
      this.redAlertAudioTimer = 0.8;
    }

    const kmhRound = Math.round(kmh);
    if (c.kmh !== kmhRound) {
      c.kmh = kmhRound;
      this.ui.speedNum.textContent = kmhRound;
      if (this.ui.speedMph) this.ui.speedMph.textContent = Math.round(kmhRound * 0.621371);
      this.ui.speedNum.classList.toggle('speed-hypersonic', kmhRound >= 260);
      const speedRatio = Math.min(100, (kmhRound / 360) * 100);
      this.ui.speedBar.style.width = `${speedRatio}%`;
    }

    // Real-Time Gear & RPM (NO forced layout reflow offsetWidth!)
    const curGear = audio.getGear();
    if (this.ui.gearBadge && this.lastGear !== curGear) {
      this.lastGear = curGear;
      this.ui.gearBadge.textContent = `GEAR ${curGear}`;
    }

    const rpm = Math.round(audio.getRpm() / 50) * 50;
    if (this.ui.rpmNum && this.ui.rpmBar && c.rpm !== rpm) {
      c.rpm = rpm;
      this.ui.rpmNum.textContent = `${rpm.toLocaleString()} RPM`;
      const rpmPct = Math.min(100, Math.max(8, (rpm / 8000) * 100));
      this.ui.rpmBar.style.width = `${rpmPct}%`;
    }

    if (this.ui.shiftLeds && this.ui.shiftLeds.length > 0 && c.shiftRpm !== rpm) {
      c.shiftRpm = rpm;
      const thresholds = [3200, 4000, 4800, 5600, 6400, 7000, 7400, 7700];
      const isRedline = rpm >= 7700;
      this.ui.shiftLeds.forEach((led, idx) => {
        led.classList.toggle('active', rpm >= thresholds[idx]);
        led.classList.toggle('strobe', isRedline && idx === 7);
      });
    }

    const nitroPct = Math.round((this.player.nitro / this.player.maxNitro) * 100);
    if (c.nitro !== nitroPct || c.boosting !== this.player.isBoosting) {
      c.nitro = nitroPct;
      c.boosting = this.player.isBoosting;
      this.ui.nitroBar.style.width = `${nitroPct}%`;
      this.ui.nitroTrack.classList.toggle('nitro-ready', nitroPct >= 95);
      if (this.ui.nitroTag) {
        if (this.player.isBoosting) {
          this.ui.nitroTag.textContent = 'NITRO FIRING';
          this.ui.nitroTag.classList.add('active');
        } else if (nitroPct >= 95) {
          this.ui.nitroTag.textContent = 'MAX OVERDRIVE';
          this.ui.nitroTag.classList.remove('active');
        } else {
          this.ui.nitroTag.textContent = `${nitroPct}% CHARGE`;
          this.ui.nitroTag.classList.remove('active');
        }
      }
    }

    const targetMilestone = this.world.challengeDistance || 10000;
    const radarPct = Math.min(100, (this.distance / targetMilestone) * 100);
    if (this.ui.radarProgress) this.ui.radarProgress.style.width = `${radarPct.toFixed(1)}%`;
    if (this.ui.radarPinPlayer) this.ui.radarPinPlayer.style.left = `${radarPct.toFixed(1)}%`;

    const remainingCheckpoint = Math.max(0, this.checkpointDistance - this.distance);
    const interval = this.checkpointInterval || (this.gameMode === 'SPRINT' ? 2000 : 850);
    const checkpointPct = Math.max(0, Math.min(100, (1 - (remainingCheckpoint / interval)) * 100));
    if (this.ui.checkpointFill) this.ui.checkpointFill.style.width = `${checkpointPct.toFixed(1)}%`;
    if (this.ui.checkpointRem) this.ui.checkpointRem.textContent = `${Math.round(remainingCheckpoint)}m`;

    // Pooled 3-Lane Spatial Traffic Radar (ZERO innerHTML allocations!)
    if (this.ui.spatialRadar) {
      if (this.ui.spatialPlayerMarker) {
        const markerPct = THREE.MathUtils.clamp(((this.player.x + 8.2) / 16.4) * 100, 10, 90);
        this.ui.spatialPlayerMarker.style.left = `${markerPct.toFixed(1)}%`;
      }

      const playerZ = this.player.mesh.position.z;
      const blipsL = [];
      const blipsC = [];
      const blipsR = [];

      let hazardAhead = false;
      let hazardIsTruck = false;
      let hazardIsPolice = false;
      let hazardIsRoadblock = false;

      if (this.traffic && this.traffic.vehicles) {
        for (let i = 0; i < this.traffic.vehicles.length; i++) {
          const v = this.traffic.vehicles[i];
          const relZ = v.mesh.position.z - playerZ;
          if (relZ < 0 && relZ > -65) {
            const top = Math.min(95, Math.max(5, (-relZ / 65) * 100));
            const isTruck = v.isTruck || v.isTanker;
            let cls = isTruck ? 'blip-truck' : 'blip-car';
            if (v.isPolice) cls = v.isInterceptor ? 'blip-police blip-interceptor' : 'blip-police';
            const item = { cls, top };
            if (v.mesh.position.x < -2.5) blipsL.push(item);
            else if (v.mesh.position.x > 2.5) blipsR.push(item);
            else blipsC.push(item);

            if (relZ > -32 && Math.abs(v.mesh.position.x - this.player.x) < 2.0) {
              hazardAhead = true;
              if (isTruck) hazardIsTruck = true;
            }
            if (v.isPolice && relZ > -28) hazardIsPolice = true;
          }
        }
      }

      if (this.traffic && this.traffic.obstacles) {
        for (let i = 0; i < this.traffic.obstacles.length; i++) {
          const o = this.traffic.obstacles[i];
          const relZ = o.mesh.position.z - playerZ;
          if (relZ < 0 && relZ > -60) {
            const top = Math.min(95, Math.max(5, (-relZ / 60) * 100));
            const item = { cls: o.isRoadblock ? 'blip-roadblock' : 'blip-truck', top };
            if (o.mesh.position.x < -2.5) blipsL.push(item);
            else if (o.mesh.position.x > 2.5) blipsR.push(item);
            else blipsC.push(item);

            if (relZ > -28 && Math.abs(o.mesh.position.x - this.player.x) < 1.8) hazardAhead = true;
            if (o.isRoadblock && relZ > -38) hazardIsRoadblock = true;
          }
        }
      }

      if (this.traffic && this.traffic.jumpRamps) {
        for (let i = 0; i < this.traffic.jumpRamps.length; i++) {
          const r = this.traffic.jumpRamps[i];
          const rz = r.parent.position.z + r.mesh.position.z;
          const relZ = rz - playerZ;
          if (relZ < 0 && relZ > -65) {
            const top = Math.min(95, Math.max(5, (-relZ / 65) * 100));
            const item = { cls: 'blip-ramp', top };
            if (r.lane < -2.5) blipsL.push(item);
            else if (r.lane > 2.5) blipsR.push(item);
            else blipsC.push(item);
          }
        }
      }

      this._renderRadarBlips(this.ui.blipsLeft, 'left', blipsL);
      this._renderRadarBlips(this.ui.blipsCenter, 'center', blipsC);
      this._renderRadarBlips(this.ui.blipsRight, 'right', blipsR);

      if (hazardAhead || hazardIsRoadblock || hazardIsPolice) {
        this.ui.proximityAlert?.classList.remove('hidden');
        if (this.ui.proximityText) {
          this.ui.proximityText.textContent = hazardIsRoadblock
            ? 'SWAT ROADBLOCK AHEAD • FIND ESCAPE GAP'
            : (hazardIsPolice
                ? 'POLICE INTERCEPTOR CLOSING IN • EVADE PIT'
                : (hazardIsTruck ? 'HEAVY TRUCK AHEAD • SHIFT LANE' : 'HAZARD IN LANE • EVADE'));
        }
      } else {
        this.ui.proximityAlert?.classList.add('hidden');
      }

      let rampClose = false;
      if (this.traffic && this.traffic.jumpRamps) {
        rampClose = this.traffic.jumpRamps.some(r => {
          const rz = r.parent.position.z + r.mesh.position.z;
          const relZ = rz - playerZ;
          return relZ < 0 && relZ > -55 && Math.abs(r.lane - this.player.x) < 3.2;
        });
      }
      this.ui.rampCue?.classList.toggle('hidden', !(rampClose && !this.player.isAirborne));
    }

    this.updateSpeedLines(kmh);
  }

  initSpeedLines() {
    this.speedLinesCanvas = document.querySelector('#nitro-speed-lines');
    if (!this.speedLinesCanvas) return;
    this.speedLinesCtx = this.speedLinesCanvas.getContext('2d');
    this.speedLines = [];
    const count = 40;
    for (let i = 0; i < count; i++) {
      this.speedLines.push({
        angle: Math.random() * Math.PI * 2,
        dist: 0.15 + Math.random() * 0.85,
        speed: 0.8 + Math.random() * 1.6,
        len: 20 + Math.random() * 55
      });
    }

    const resize = () => {
      if (this.speedLinesCanvas) {
        // Half-resolution 2D canvas saves 4x fill-rate!
        this.speedLinesCanvas.width = Math.max(320, Math.floor(window.innerWidth * 0.5));
        this.speedLinesCanvas.height = Math.max(180, Math.floor(window.innerHeight * 0.5));
      }
    };
    window.addEventListener('resize', resize);
    resize();
    this.speedLinesCanvas.style.display = this.tierConfig.speedLines ? 'block' : 'none';
  }

  updateSpeedLines(kmh) {
    if (!this.speedLinesCanvas || !this.speedLinesCtx) return;
    if (!this.tierConfig || !this.tierConfig.speedLines) return;

    const targetOpacity = this.player.isBoosting ? 0.9 : (kmh >= 270 ? Math.min(0.6, (kmh - 270) / 90) : 0);
    if (targetOpacity <= 0) {
      if (this._speedLinesWasActive) {
        this.speedLinesCanvas.style.opacity = '0';
        this.speedLinesCtx.clearRect(0, 0, this.speedLinesCanvas.width, this.speedLinesCanvas.height);
        this._speedLinesWasActive = false;
      }
      return;
    }
    this._speedLinesWasActive = true;
    this.speedLinesCanvas.style.opacity = targetOpacity.toFixed(2);

    const ctx = this.speedLinesCtx;
    const w = this.speedLinesCanvas.width;
    const h = this.speedLinesCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.52;
    ctx.strokeStyle = this.player.isBoosting ? '#00f0ff' : '#ffffff';
    ctx.lineWidth = this.player.isBoosting ? 2.0 : 1.2;

    const drawCount = Math.min(this.speedLines.length, this.tierConfig.speedLinesCount || 24);
    for (let i = 0; i < drawCount; i++) {
      const line = this.speedLines[i];
      line.dist += line.speed * (this.player.isBoosting ? 0.045 : 0.025);
      if (line.dist > 1.0) {
        line.dist = 0.12;
        line.angle = Math.random() * Math.PI * 2;
      }
      const r1 = line.dist * Math.min(w, h) * 0.5;
      const r2 = r1 + line.len * (this.player.isBoosting ? 1.3 : 0.85);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(line.angle) * r1, cy + Math.sin(line.angle) * r1);
      ctx.lineTo(cx + Math.cos(line.angle) * r2, cy + Math.sin(line.angle) * r2);
      ctx.stroke();
    }
  }

  loop(now) {
    const rawDt = (now - this.lastTime) / 1000;
    let dt = rawDt;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0.001) dt = 0.001;
    this.lastTime = now;

    // Advance pooled blast/EMP animations inside main loop (replaces setInterval!)
    if (this._activeBlasts && this._activeBlasts.length > 0) {
      for (let i = this._activeBlasts.length - 1; i >= 0; i--) {
        const b = this._activeBlasts[i];
        b.scale += b.rate * dt;
        b.mat.opacity -= b.fade * dt;
        if (b.isRing) b.mesh.scale.set(b.scale, 1, b.scale);
        else b.mesh.scale.setScalar(b.scale);
        if (b.mat.opacity <= 0) {
          this.scene.remove(b.mesh);
          b.mat.dispose();
          this._activeBlasts.splice(i, 1);
        }
      }
    }

    const tUpdate0 = performance.now();
    this.update(dt);
    const updateMs = performance.now() - tUpdate0;

    const tRender0 = performance.now();
    this.renderer.render(this.scene, this.camera);
    const renderMs = performance.now() - tRender0;

    this.lastLogicUpdateMs = updateMs;
    this.lastRenderMs = renderMs;
    this.lastFrameComputeMs = updateMs + renderMs;

    // Dynamic FPS Governor: auto-steps DPR / tier down if sustained < 24 FPS during gameplay
    if (this.state === 'RUNNING' && rawDt < 0.5) {
      this._fpsAccumTime += rawDt;
      this._fpsFrameCount++;
      if (this._fpsAccumTime >= 2.0) {
        const avgFps = this._fpsFrameCount / this._fpsAccumTime;
        this._fpsAccumTime = 0;
        this._fpsFrameCount = 0;
        if (avgFps < 24) {
          if (this.tierConfig.id === 'high') {
            this.applyGraphicsQuality('mid', false);
            this.toast('AUTO-TUNED TO MID GRAPHICS FOR SMOOTHER FPS', 'cyan');
          } else if (this.tierConfig.id === 'mid') {
            this.applyGraphicsQuality('potato', false);
            this.toast('AUTO-TUNED TO POTATO MODE FOR SMOOTHER FPS', 'cyan');
          } else if (this.currentDpr > 0.65) {
            this.currentDpr = Math.max(0.65, parseFloat((this.currentDpr - 0.1).toFixed(2)));
            this.renderer.setPixelRatio(this.currentDpr);
            this.renderer.setSize(window.innerWidth, window.innerHeight);
          }
        }
      }
    }

    if (this.state === 'RUNNING') {
      if (!this.logicUpdateTimes) this.logicUpdateTimes = [];
      this.logicUpdateTimes.push(updateMs);
      if (this.logicUpdateTimes.length > 600) this.logicUpdateTimes.shift();

      if (!this.frameComputeTimes) this.frameComputeTimes = [];
      this.frameComputeTimes.push(updateMs + renderMs);
      if (this.frameComputeTimes.length > 600) this.frameComputeTimes.shift();
    }

    requestAnimationFrame(this.loop);
  }

  getPerformanceMetrics() {
    const logicTimes = this.logicUpdateTimes || [];
    const count = logicTimes.length;
    if (count === 0) return { avgLogicMs: 0, p95LogicMs: 0, p99LogicMs: 0, avgTotalMs: 0 };
    const sumLogic = logicTimes.reduce((a, b) => a + b, 0);
    const sortedLogic = [...logicTimes].sort((a, b) => a - b);

    const totalTimes = this.frameComputeTimes || [];
    const sumTotal = totalTimes.reduce((a, b) => a + b, 0);
    const sortedTotal = [...totalTimes].sort((a, b) => a - b);

    return {
      totalFramesSampled: count,
      lastLogicMs: parseFloat((this.lastLogicUpdateMs || 0).toFixed(3)),
      avgLogicMs: parseFloat((sumLogic / count).toFixed(3)),
      p95LogicMs: parseFloat((sortedLogic[Math.floor(sortedLogic.length * 0.95)] || 0).toFixed(3)),
      p99LogicMs: parseFloat((sortedLogic[Math.floor(sortedLogic.length * 0.99)] || 0).toFixed(3)),
      maxLogicMs: parseFloat((sortedLogic[sortedLogic.length - 1] || 0).toFixed(3)),
      lastRenderMs: parseFloat((this.lastRenderMs || 0).toFixed(3)),
      avgTotalMs: parseFloat((sumTotal / (totalTimes.length || 1)).toFixed(3))
    };
  }

  getInputTelemetry() {
    return {
      touchControlMode: progression.data.settings.touchControlMode || 'buttons',
      hapticFeedbackEnabled: progression.data.settings.hapticFeedbackEnabled !== false,
      gamepadRumbleEnabled: Boolean(progression.data.settings.gamepadRumbleEnabled),
      joystick: { ...this.touchTracker.joystick },
      activeTouchPointerCount: this.touchTracker.activePointers.size,
      heldTouchKeys: Array.from(this.touchTracker.activePointers.values()),
      heldKeys: Array.from(this.keys),
      gamepad: this._lastGamepadState,
      recentHaptics: this.haptics.history.slice(-10)
    };
  }

  getMaterialTelemetry() {
    return this.player ? this.player.getMaterialTelemetry() : null;
  }

  getWeatherTelemetry() {
    const worldTelemetry = this.world ? this.world.getWeatherTelemetry() : null;
    const playerVfx = this.player ? this.player.getVfxTelemetry() : null;
    return {
      world: worldTelemetry,
      playerVfx: playerVfx
    };
  }

  loopStep(dt = 0.016) {
    const tUpdate0 = performance.now();
    this.update(dt);
    const updateMs = performance.now() - tUpdate0;

    const tRender0 = performance.now();
    if (this.bloomEnabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    const renderMs = performance.now() - tRender0;

    this.lastLogicUpdateMs = updateMs;
    this.lastRenderMs = renderMs;
    this.lastFrameComputeMs = updateMs + renderMs;
  }

  getLightingTelemetry() {
    const worldTelem = this.world && this.world.getLightingTelemetry ? this.world.getLightingTelemetry() : null;
    const playerTelem = this.player && this.player.getHeadlightTelemetry ? this.player.getHeadlightTelemetry() : null;
    const bloomTelem = {
      bloomEnabled: Boolean(this.bloomEnabled),
      bloomStrength: this.bloomPass ? parseFloat(this.bloomPass.strength.toFixed(3)) : 0,
      bloomThreshold: this.bloomPass ? parseFloat(this.bloomPass.threshold.toFixed(3)) : 0,
      bloomRadius: this.bloomPass ? parseFloat(this.bloomPass.radius.toFixed(3)) : 0,
      hasComposer: Boolean(this.composer)
    };
    return {
      world: worldTelem,
      player: playerTelem,
      postProcessing: bloomTelem
    };
  }

  getBiomeTelemetry() {
    return this.world && this.world.getBiomeTelemetry ? this.world.getBiomeTelemetry() : null;
  }

  getShowroomTelemetry() {
    const carId = this.garageVehicleList ? this.garageVehicleList[this.garageIndex] : 'apex';
    const dyno = calculateDynoCurveData(carId, (progression.data.upgrades[carId] || {}).topSpeed || 0);
    return {
      state: this.state,
      turntableAngle: parseFloat(this.turntableAngle.toFixed(3)),
      activeCameraPreset: this.activeCameraPreset,
      cameraPosition: {
        x: parseFloat(this.camera.position.x.toFixed(2)),
        y: parseFloat(this.camera.position.y.toFixed(2)),
        z: parseFloat(this.camera.position.z.toFixed(2))
      },
      doorsOpen: Boolean(this.player ? this.player.doorsOpen : false),
      doorAngle: parseFloat((this.player && this.player.doorAngle ? this.player.doorAngle : 0).toFixed(2)),
      bonnetOpen: Boolean(this.player ? this.player.bonnetOpen : false),
      bonnetAngle: parseFloat((this.player && this.player.bonnetAngle ? this.player.bonnetAngle : 0).toFixed(2)),
      carId,
      peakHp: dyno.peakHp,
      peakTorque: dyno.peakTorque,
      samplesCount: dyno.samples ? dyno.samples.length : 0
    };
  }
}

export { RoadRiotGame };

// Boot application
function bootGame() {
  if (!window.game) {
    window.progression = progression;
    window.audio = audio;
    window.game = new RoadRiotGame();
  }
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootGame);
  } else {
    bootGame();
  }
}
