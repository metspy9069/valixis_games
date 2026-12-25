// Road Riot 3D - High-Octane Audio & Procedural Synthesizer Engine
// Features authentic sample playback + multi-oscillator V8 transmission, turbo spool,
// blow-off valves, tire screech, stunt jumps, and 80s synthwave sequencer.

class RoadAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.masterCompressor = null;
    this.masterAnalyser = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.musicDuckFactor = 1.0;
    this.activeDuckReasons = new Set();
    this._empDuckTimer = null;
    this.engineGain = null;

    // Volume Settings (0.0 to 1.0)
    const getStorage = (k, def) => (typeof localStorage !== 'undefined' ? (localStorage.getItem(k) ?? def) : def);
    this.masterVolume = parseFloat(getStorage('roadriot_vol_master', '0.85'));
    this.engineVolume = parseFloat(getStorage('roadriot_vol_engine', '0.75'));
    this.sfxVolume = parseFloat(getStorage('roadriot_vol_sfx', '0.85'));
    this.musicVolume = parseFloat(getStorage('roadriot_vol_music', '0.50'));
    this.isMuted = getStorage('roadriot_mute', 'false') === 'true';

    // Natural Audio Buffer Cache & High-Fidelity Racing SFX
    this.buffers = {};
    this.clipUrls = {
      boost: './assets/audio/boost.mp3',
      collision: './assets/audio/crash.mp3',
      pickup: './assets/audio/pickup.mp3',
      engine: './assets/audio/engine-natural.mp3',
      engine_ogg: './assets/audio/engine.ogg',
      boost_pad: './assets/audio/boost_pad.mp3',
      booster: './assets/audio/boost_pad.mp3',
      ramp_launch: './assets/audio/ramp_launch.mp3',
      jump: './assets/audio/ramp_launch.mp3',
      ramp_land: './assets/audio/ramp_land.mp3',
      land: './assets/audio/ramp_land.mp3',
      blowoff: './assets/audio/blowoff.mp3',
      gear_shift: './assets/audio/gear_shift.mp3',
      near_miss: './assets/audio/near_miss.mp3',
      nearmiss: './assets/audio/near_miss.mp3'
    };

    // Engine Synthesizer State (6-Speed Dual-Clutch Supercar Model)
    this.engineProfile = 'v8'; // 'v8', 'v10', 'v12', 'turbo_i4', 'electric', 'heavy'
    this.gear = 1;
    this.rpm = 1200; // 1000 to 7800 RPM
    this.targetRpm = 1200;
    this.lastSpeed = 0;
    this.isShifting = false;
    this.shiftTimer = 0;
    this.shiftCooldown = 0;
    this.revMatchTimer = 0;
    this.lastBoosting = false;
    this.lastBraking = false;
    this.isEngineRunning = false;
    this.proceduralEngine = null;
    this.engineSampleNode = null;
    this.engineSampleGain = null;
    this.windNode = null;
    this.windGain = null;

    // Day 15: Acoustic Modeling & Engine Telemetry State
    this.engineLoad = 0.5; // 0.0 (overrun / braking) to 1.0 (full throttle acceleration)
    this.lastEngineLoad = 0.5;
    this.turboSpool = 0.0; // 0.0 to 1.0 (boost pressure)
    this.currentFundamentalFreq = 38;
    this.activeHarmonicsCount = 4;
    this.engineAnalyser = null;

    // Day 16: Environmental Spatial Acoustics & Reverb Pipeline
    this.tunnelConvolver = null;
    this.tunnelReverbGain = null;
    this.tunnelReverbFilter = null;
    this.reverbWet = 0.0;
    this.inTunnel = false;
    this.tunnelTransition = 0.0;

    // Atmospheric Acoustic Layers
    this.rainPatterNode = null;
    this.rainPatterGain = null;
    this.rainPatterFilter = null;
    this.rainPatterLevel = 0.0;

    this.wetRoadNode = null;
    this.wetRoadGain = null;
    this.wetRoadFilter = null;
    this.wetRoadHissLevel = 0.0;

    this.supersonicWindNode = null;
    this.supersonicWindGain = null;
    this.supersonicWindFilter = null;
    this.supersonicRoarLevel = 0.0;

    // Spatial Audio Emitter Pool (up to 4 dynamic voices for overtaking traffic & sirens)
    this.spatialEmitterPool = [];
    this.activeSpatialEmittersCount = 0;
    this.spatialTelemetryData = [];

    // Realistic SFX State: Police Siren, Slipstream Vortex, Backfire Pops
    this.policeSiren = null;
    this.draftVortex = null;

    // Tire Screech Generator
    this.tireScreech = null;

    // Music Sequencer State
    this.musicPlaying = false;
    this.musicStep = 0;
    this.musicTimer = null;
    this.bpm = 132;
  }

  init() {
    if (this.ctx) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Day 21: Master Mixdown Limiter (Prevents clipping & balances LUFS output)
      this.masterCompressor = this.ctx.createDynamicsCompressor();
      this.masterCompressor.threshold.value = -2.0;
      this.masterCompressor.knee.value = 6.0;
      this.masterCompressor.ratio.value = 12.0;
      this.masterCompressor.attack.value = 0.002;
      this.masterCompressor.release.value = 0.15;
      this.masterCompressor.connect(this.ctx.destination);

      // Master Bus
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : this.masterVolume;
      this.masterGain.connect(this.masterCompressor);

      // Master Peak Analyser for Mixdown Clipping Verification
      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 64;
      this.masterCompressor.connect(this.masterAnalyser);

      // SFX Bus (Calibrated LUFS trim)
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume * 0.95;
      this.sfxGain.connect(this.masterGain);

      // Music Bus (Calibrated LUFS trim + dynamic -6 dB ducking)
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume * 0.80 * this.musicDuckFactor;
      this.musicGain.connect(this.masterGain);

      // Engine Bus with low-pass & warmth (Calibrated LUFS trim)
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = this.engineVolume * 0.88;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 2400;
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      // Acoustic Spectrum Analyser (Day 15)
      this.engineAnalyser = this.ctx.createAnalyser();
      this.engineAnalyser.fftSize = 64;
      this.engineGain.connect(this.engineAnalyser);

      // Day 16: Environmental Reverb & Spatial Acoustics Initialization
      this.initTunnelReverb();
      this.initAtmosphericLayers();
      this.initSpatialEmitterPool(4);

      this.preloadSamples();
    } catch (e) {
      console.warn('AudioContext init error:', e);
    }
  }

  async resume() {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }
  }

  async preloadSamples() {
    // Deduplicate by URL and fetch/decode in parallel (eliminates 4 duplicate decodes & sequential stall!)
    const urlToKeys = new Map();
    for (const [key, url] of Object.entries(this.clipUrls)) {
      if (!urlToKeys.has(url)) urlToKeys.set(url, []);
      urlToKeys.get(url).push(key);
    }
    const jobs = Array.from(urlToKeys.entries()).map(async ([url, keys]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const ab = await res.arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(ab);
        for (const k of keys) {
          this.buffers[k] = decoded;
          if ((k === 'engine' || k === 'engine_ogg') && this.isEngineRunning && !this.engineSampleNode) {
            this.startEngineSample();
          }
        }
      } catch (err) {
        // Procedural fallbacks seamlessly handle missing audio
      }
    });
    await Promise.allSettled(jobs);
  }

  startEngineSample() {
    if (!this.ctx || this.engineSampleNode) return;
    const buf = this.buffers['engine'] || this.buffers['engine_ogg'];
    if (!buf) return;

    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = 0.75;

      this.engineSampleGain = this.ctx.createGain();
      this.engineSampleGain.gain.setValueAtTime(1.15, this.ctx.currentTime);

      src.connect(this.engineSampleGain);
      this.engineSampleGain.connect(this.engineFilter);

      src.start(0);
      this.engineSampleNode = src;
    } catch (err) {
      console.warn('Engine sample playback error:', err);
    }
  }

  makeDistortionCurve(k = 8) {
    const n = 44100;
    const curve = new Float32Array(n);
    const deg = Math.PI / 180;
    for (let i = 0; i < n; ++i) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  // --- VOLUME & MIXER CONTROLS ---
  setMasterVolume(val) {
    this.masterVolume = Math.max(0, Math.min(1, val));
    if (typeof localStorage !== 'undefined') localStorage.setItem('roadriot_vol_master', this.masterVolume.toString());
    if (this.masterGain && this.ctx && !this.isMuted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.05);
    }
  }

  setEngineVolume(val) {
    this.engineVolume = Math.max(0, Math.min(1, val));
    if (typeof localStorage !== 'undefined') localStorage.setItem('roadriot_vol_engine', this.engineVolume.toString());
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(this.engineVolume * 0.45, this.ctx.currentTime, 0.05);
    }
  }

  setSfxVolume(val) {
    this.sfxVolume = Math.max(0, Math.min(1, val));
    if (typeof localStorage !== 'undefined') localStorage.setItem('roadriot_vol_sfx', this.sfxVolume.toString());
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume * 0.95, this.ctx.currentTime, 0.05);
    }
  }

  setMusicVolume(val) {
    this.musicVolume = Math.max(0, Math.min(1, val));
    if (typeof localStorage !== 'undefined') localStorage.setItem('roadriot_vol_music', this.musicVolume.toString());
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.80 * this.musicDuckFactor, this.ctx.currentTime, 0.05);
    }
  }

  /**
   * Day 21: Trigger -6 dB background music ducking when sirens or EMP blasts activate.
   * -6 dB in linear amplitude = 10^(-6/20) ≈ 0.501187.
   */
  triggerMusicDucking(reason = 'siren', durationSec = null) {
    this.activeDuckReasons.add(reason);
    this.musicDuckFactor = 0.501187; // -6.0 dB
    this.updateMusicDuckingGain(0.08);

    if (durationSec && durationSec > 0) {
      if (reason === 'emp' && this._empDuckTimer) {
        clearTimeout(this._empDuckTimer);
      }
      const timer = setTimeout(() => {
        this.releaseMusicDucking(reason);
      }, durationSec * 1000);
      if (reason === 'emp') this._empDuckTimer = timer;
    }
  }

  releaseMusicDucking(reason = 'siren') {
    this.activeDuckReasons.delete(reason);
    if (this.activeDuckReasons.size === 0) {
      this.musicDuckFactor = 1.0;
      this.updateMusicDuckingGain(0.20);
    }
  }

  updateMusicDuckingGain(timeConstant = 0.08) {
    if (this.musicGain && this.ctx) {
      const target = this.musicVolume * 0.80 * this.musicDuckFactor;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
    }
  }

  getMixdownTelemetry() {
    let peakLevel = 0;
    if (this.masterAnalyser) {
      const data = new Uint8Array(this.masterAnalyser.frequencyBinCount);
      this.masterAnalyser.getByteTimeDomainData(data);
      for (let i = 0; i < data.length; i++) {
        const norm = Math.abs((data[i] - 128) / 128);
        if (norm > peakLevel) peakLevel = norm;
      }
    }
    const duckDb = this.musicDuckFactor < 0.99
      ? Number((20 * Math.log10(this.musicDuckFactor)).toFixed(2))
      : 0.0;

    return {
      masterLimiterActive: Boolean(this.masterCompressor),
      limiterThresholdDb: this.masterCompressor ? this.masterCompressor.threshold.value : -2.0,
      limiterRatio: this.masterCompressor ? this.masterCompressor.ratio.value : 12.0,
      musicDuckFactor: Number(this.musicDuckFactor.toFixed(4)),
      musicDuckDb: duckDb,
      activeDuckReasons: Array.from(this.activeDuckReasons),
      busGains: {
        master: this.isMuted ? 0 : this.masterVolume,
        engine: Number((this.engineVolume * 0.88).toFixed(3)),
        sfx: Number((this.sfxVolume * 0.95).toFixed(3)),
        music: Number((this.musicVolume * 0.80 * this.musicDuckFactor).toFixed(3))
      },
      peakLevel: Number(peakLevel.toFixed(4)),
      clippingDetected: peakLevel >= 0.99
    };
  }

  setMute(muted) {
    this.isMuted = muted;
    if (typeof localStorage !== 'undefined') localStorage.setItem('roadriot_mute', muted ? 'true' : 'false');
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.05);
    }
  }

  toggleMute() {
    this.setMute(!this.isMuted);
    return this.isMuted;
  }

  resetTransmission() {
    this.gear = 1;
    this.rpm = 1200;
    this.targetRpm = 1200;
    this.isShifting = false;
    this.shiftTimer = 0;
    this.shiftCooldown = 0;
    this.revMatchTimer = 0;
    this.lastSpeed = 0;
    this.lastBoosting = false;
  }

  getTransmissionTelemetry() {
    return {
      gear: this.gear,
      rpm: Math.round(this.rpm),
      isShifting: this.isShifting,
      shiftTimer: Math.max(0, this.shiftTimer),
      revMatchTimer: Math.max(0, this.revMatchTimer)
    };
  }

  // --- AUTHENTIC SUPERCAR ENGINE & 6-SPEED DUAL-CLUTCH TRANSMISSION ---
  startEngine() {
    if (!this.ctx) this.init();
    this.resume();
    this.isEngineRunning = true;
    this.resetTransmission();

    // 1. Natural Recorded Supercar Sample Playback (Looping Engine Core)
    this.startEngineSample();

    // 2. Warm Sub-Bass Rumble & Harmonics (Soft acoustic support, NO harsh buzzing)
    if (!this.proceduralEngine && this.ctx) {
      this.initProceduralEngine();
    }

    // 3. High-Speed Aerodynamic Wind Shearing Generator
    if (!this.windNode && this.ctx) {
      this.initWindShear();
    }

    // 4. Tire Screech for Drifts and Hard Braking
    if (!this.tireScreech && this.ctx) {
      this.initTireScreech();
    }

    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(this.engineVolume * 0.95, this.ctx.currentTime, 0.05);
    }
  }

  setEngineProfile(profile = 'v8') {
    this.engineProfile = profile;
  }

  initProceduralEngine() {
    const t = this.ctx.currentTime;

    // 1. Soft Deep Sub-Bass Exhaust Purr (Triangle wave at 38 Hz - warm and punchy)
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(38, t);

    // 2. Warm Low-Mid Harmonic (Gentle triangle wave for smooth automotive rumble, no harsh buzzer)
    const midOsc = this.ctx.createOscillator();
    midOsc.type = 'triangle';
    midOsc.frequency.setValueAtTime(76, t);

    // 3. High-RPM Mechanical Growl & Intake Rasp
    const highOsc = this.ctx.createOscillator();
    highOsc.type = 'sawtooth';
    highOsc.frequency.setValueAtTime(114, t);

    const highFilter = this.ctx.createBiquadFilter();
    highFilter.type = 'bandpass';
    highFilter.frequency.setValueAtTime(450, t);
    highFilter.Q.setValueAtTime(2.2, t);

    const highGain = this.ctx.createGain();
    highGain.gain.setValueAtTime(0.06, t);

    highOsc.connect(highFilter);
    highFilter.connect(highGain);
    highGain.connect(this.engineFilter);

    // 4. High-RPM V12 Screaming Metallic Howl (Italian GT3 / Valkyrie Profile)
    const screamOsc = this.ctx.createOscillator();
    screamOsc.type = 'sawtooth';
    screamOsc.frequency.setValueAtTime(228, t);

    const screamFilter = this.ctx.createBiquadFilter();
    screamFilter.type = 'bandpass';
    screamFilter.frequency.setValueAtTime(3200, t);
    screamFilter.Q.setValueAtTime(3.6, t);

    const screamGain = this.ctx.createGain();
    screamGain.gain.setValueAtTime(0.0, t);

    screamOsc.connect(screamFilter);
    screamFilter.connect(screamGain);
    screamGain.connect(this.engineFilter);

    // 4b. Atmospheric V10 Screaming Overtones (Day 15: Odd-firing 5-cylinder bank resonance)
    const v10Osc = this.ctx.createOscillator();
    v10Osc.type = 'sawtooth';
    v10Osc.frequency.setValueAtTime(190, t);

    const v10Filter = this.ctx.createBiquadFilter();
    v10Filter.type = 'bandpass';
    v10Filter.frequency.setValueAtTime(2100, t);
    v10Filter.Q.setValueAtTime(4.2, t);

    const v10Gain = this.ctx.createGain();
    v10Gain.gain.setValueAtTime(0.0, t);

    v10Osc.connect(v10Filter);
    v10Filter.connect(v10Gain);
    v10Gain.connect(this.engineFilter);

    // 4c. Turbocharger Spool Whistle (Day 15: High-frequency compressor whine 2.2k - 4.8k Hz)
    const turboOsc = this.ctx.createOscillator();
    turboOsc.type = 'sine';
    turboOsc.frequency.setValueAtTime(2400, t);

    const turboFilter = this.ctx.createBiquadFilter();
    turboFilter.type = 'bandpass';
    turboFilter.frequency.setValueAtTime(3100, t);
    turboFilter.Q.setValueAtTime(5.5, t);

    const turboGain = this.ctx.createGain();
    turboGain.gain.setValueAtTime(0.0, t);

    turboOsc.connect(turboFilter);
    turboFilter.connect(turboGain);
    turboGain.connect(this.engineFilter);

    // 5. Electric Jet Turbine & High-Frequency Inverter Whine (Cyber EV / Spectre Profile)
    const evOsc = this.ctx.createOscillator();
    evOsc.type = 'sine';
    evOsc.frequency.setValueAtTime(1800, t);

    const evFilter = this.ctx.createBiquadFilter();
    evFilter.type = 'bandpass';
    evFilter.frequency.setValueAtTime(2400, t);
    evFilter.Q.setValueAtTime(5.0, t);

    const evGain = this.ctx.createGain();
    evGain.gain.setValueAtTime(0.0, t);

    evOsc.connect(evFilter);
    evFilter.connect(evGain);
    evGain.connect(this.engineFilter);

    // Subtle Analog Warmth Saturation (oversample 'none' saves 2x CPU on Potato/Mid PCs)
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.makeDistortionCurve(1.5);
    shaper.oversample = 'none';

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.24, t);

    // Resonant Lowpass Filter (velvety automotive rumble)
    const subFilter = this.ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(180, t);
    subFilter.Q.setValueAtTime(1.4, t);

    subOsc.connect(subFilter);
    midOsc.connect(subFilter);
    subFilter.connect(shaper);
    shaper.connect(subGain);
    subGain.connect(this.engineFilter);

    subOsc.start(t);
    midOsc.start(t);
    highOsc.start(t);
    v10Osc.start(t);
    screamOsc.start(t);
    turboOsc.start(t);
    evOsc.start(t);

    this.proceduralEngine = {
      subOsc,
      midOsc,
      highOsc,
      highGain,
      v10Osc,
      v10Filter,
      v10Gain,
      screamOsc,
      screamFilter,
      screamGain,
      turboOsc,
      turboFilter,
      turboGain,
      evOsc,
      evFilter,
      evGain,
      subGain,
      subFilter
    };
  }

  initWindShear() {
    const t = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    // High-speed air rush bandpass
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(550, t);
    filter.Q.setValueAtTime(1.8, t);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    noise.start(t);
    this.windNode = noise;
    this.windGain = gain;
    this.windFilter = filter;
  }

  initTireScreech() {
    const t = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, t);
    filter.Q.setValueAtTime(4.0, t);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    noise.start(t);
    this.tireScreech = { noise, filter, gain };
  }

  stopEngine() {
    this.isEngineRunning = false;
    this.resetTransmission();
    if (this.engineSampleNode) {
      try {
        this.engineSampleNode.stop();
        this.engineSampleNode.disconnect();
      } catch (e) {}
      this.engineSampleNode = null;
    }
    if (this.proceduralEngine) {
      try {
        this.proceduralEngine.subOsc.stop();
        this.proceduralEngine.midOsc.stop();
        if (this.proceduralEngine.highOsc) this.proceduralEngine.highOsc.stop();
        if (this.proceduralEngine.v10Osc) this.proceduralEngine.v10Osc.stop();
        if (this.proceduralEngine.screamOsc) this.proceduralEngine.screamOsc.stop();
        if (this.proceduralEngine.turboOsc) this.proceduralEngine.turboOsc.stop();
        if (this.proceduralEngine.evOsc) this.proceduralEngine.evOsc.stop();
        this.proceduralEngine.subGain.disconnect();
      } catch (e) {}
      this.proceduralEngine = null;
    }
    this.stopPoliceSiren();
    if (this.windNode) {
      try {
        this.windNode.stop();
        this.windGain.disconnect();
      } catch (e) {}
      this.windNode = null;
    }
    if (this.tireScreech) {
      try {
        this.tireScreech.noise.stop();
        this.tireScreech.gain.disconnect();
      } catch (e) {}
      this.tireScreech = null;
    }
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    this.silenceSpatialAcoustics();
  }

  updateEngine(speedKmh, isBoosting, isDrifting = false, isBraking = false, throttleLoad = undefined) {
    // Load-dependent acoustic state (0.0 overrun/braking to 1.0 full-throttle acceleration)
    const isAccel = speedKmh > (this.lastSpeed || 0) + 0.05 || isBoosting;
    const targetLoad = throttleLoad !== undefined
      ? Math.max(0, Math.min(1, throttleLoad))
      : (isBraking ? 0.05 : (isAccel ? (isBoosting ? 1.0 : 0.85) : (speedKmh > 10 ? 0.38 : 0.12)));
    this.engineLoad += (targetLoad - this.engineLoad) * 0.22;
    this.lastSpeed = speedKmh;

    // Turbocharger Spool Pressure Dynamics (V8, Turbo-I4 & Heavy Diesel)
    const hasTurbo = this.engineProfile === 'v8' || this.engineProfile === 'turbo_i4' || this.engineProfile === 'heavy';
    const targetSpool = hasTurbo ? (this.engineLoad * 0.78 + (isBoosting ? 0.22 : 0)) : 0.0;
    const spoolRate = targetSpool > this.turboSpool ? 0.18 : 0.35;
    this.turboSpool += (targetSpool - this.turboSpool) * spoolRate;

    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Lazily mount supercar audio sample if decoding completed during run
    if (!this.engineSampleNode && (this.buffers['engine'] || this.buffers['engine_ogg']) && this.isEngineRunning) {
      this.startEngineSample();
    }

    // 6-Speed Dual-Clutch Supercar Transmission Ratios with Shift Hysteresis & Anti-Flutter
    let targetGear = this.gear;
    const currentGear = this.gear;
    if (currentGear === 1 && speedKmh > 68) targetGear = 2;
    else if (currentGear === 2) {
      if (speedKmh > 125) targetGear = 3;
      else if (speedKmh < 52) targetGear = 1;
    } else if (currentGear === 3) {
      if (speedKmh > 180) targetGear = 4;
      else if (speedKmh < 110) targetGear = 2;
    } else if (currentGear === 4) {
      if (speedKmh > 235) targetGear = 5;
      else if (speedKmh < 165) targetGear = 3;
    } else if (currentGear === 5) {
      if (speedKmh > 290) targetGear = 6;
      else if (speedKmh < 218) targetGear = 4;
    } else if (currentGear === 6) {
      if (speedKmh < 272) targetGear = 5;
    }
    if (speedKmh <= 4) targetGear = 1;

    let gearMinSpeed = 0;
    let gearMaxSpeed = 65;
    if (this.gear === 1) { gearMinSpeed = 0; gearMaxSpeed = 68; }
    else if (this.gear === 2) { gearMinSpeed = 52; gearMaxSpeed = 125; }
    else if (this.gear === 3) { gearMinSpeed = 110; gearMaxSpeed = 180; }
    else if (this.gear === 4) { gearMinSpeed = 165; gearMaxSpeed = 235; }
    else if (this.gear === 5) { gearMinSpeed = 218; gearMaxSpeed = 290; }
    else if (this.gear === 6) { gearMinSpeed = 272; gearMaxSpeed = 380; }

    if (this.shiftCooldown > 0) {
      this.shiftCooldown -= 0.016;
    }

    // Upshift Detection: 45ms Dual-Clutch Shift Cut, Pop & Pneumatic Flutter
    if (targetGear > this.gear && !this.isShifting && this.shiftCooldown <= 0) {
      this.gear = targetGear;
      this.isShifting = true;
      this.shiftTimer = 0.045; // 45ms dual-clutch shift dip
      this.shiftCooldown = 0.12;
      this.play('gear_shift');
      this.synthBackfire(now, 1);
      if (hasTurbo && this.turboSpool > 0.4) {
        this.playWastegateFlutter(now + 0.02);
      }
    } else if (targetGear < this.gear && this.shiftCooldown <= 0) {
      // Downshift: Automated Throttle Blip Rev-Matching & Crackles!
      this.gear = targetGear;
      this.shiftCooldown = 0.12;
      this.revMatchTimer = 0.12; // 120ms throttle blip
      this.synthBackfire(now, Math.floor(Math.random() * 2) + 2);
    }

    // Deceleration lift-off backfire & turbo wastegate flutter
    const wasHeavyLoad = (this.lastEngineLoad || 0.5) > 0.65;
    const isThrottleDrop = wasHeavyLoad && this.engineLoad < 0.25 && this.rpm > 4200;
    if (isThrottleDrop) {
      this.synthBackfire(now, Math.floor(Math.random() * 2) + 1);
      if (hasTurbo) this.playWastegateFlutter(now);
    }

    if (isBraking && !this.lastBraking && this.rpm > 4600) {
      this.synthBackfire(now, Math.floor(Math.random() * 2) + 2);
    }
    this.lastBraking = isBraking;

    // Handle shift transition dip
    if (this.isShifting) {
      this.shiftTimer -= 0.016;
      if (this.shiftTimer <= 0) this.isShifting = false;
    }

    if (this.revMatchTimer > 0) {
      this.revMatchTimer -= 0.016;
    }

    // Turbo blow-off valve detection on boost release
    if (this.lastBoosting && !isBoosting) {
      this.play('blowoff');
      this.playWastegateFlutter(now);
    }
    this.lastBoosting = isBoosting;
    this.lastEngineLoad = this.engineLoad;

    // Calculate RPM inside current gear (1200 idle to 7800 redline)
    const gearSpan = Math.max(20, gearMaxSpeed - gearMinSpeed);
    const gearProgress = Math.max(0, Math.min(1, (speedKmh - gearMinSpeed) / gearSpan));
    let baseRpm = 1400 + gearProgress * 5800; // 1400 to 7200 RPM
    if (this.isShifting) {
      baseRpm *= 0.65; // 45ms shift torque dip
    }
    if (this.revMatchTimer > 0) {
      baseRpm = Math.min(7800, baseRpm + 1800 * (this.revMatchTimer / 0.12)); // downshift rev blip
    }
    if (isBoosting) {
      baseRpm = Math.min(8400, baseRpm + 1050);
    }
    if (isBraking && this.revMatchTimer <= 0) {
      baseRpm = Math.max(1200, baseRpm * 0.72); // deceleration drop
    }

    this.rpm += (baseRpm - this.rpm) * (isBraking ? 0.35 : 0.22);

    // Modulate Natural Sample Pitch (playbackRate: 0.70 idle -> 2.10 redline)
    if (this.engineSampleNode && this.engineSampleNode.playbackRate) {
      const targetRate = 0.70 + (this.rpm / 7800) * 1.40;
      this.engineSampleNode.playbackRate.setTargetAtTime(targetRate, now, 0.04);
    }

    // Multi-Harmonic Supercar Synthesizer (V8, V10, V12, Turbo-I4, EV)
    if (this.proceduralEngine) {
      const isV8 = this.engineProfile === 'v8';
      const isV10 = this.engineProfile === 'v10';
      const isV12 = this.engineProfile === 'v12';
      const isTurbo4 = this.engineProfile === 'turbo_i4';
      const isEV = this.engineProfile === 'electric';
      const isHeavy = this.engineProfile === 'heavy';

      let pulseFreq;
      let activeHarmonics = 4;

      if (isEV) {
        pulseFreq = 24 + (speedKmh / 360) * 20;
        activeHarmonics = 2;
      } else if (isV12) {
        pulseFreq = 55 + (this.rpm / 9200) * 112;
        activeHarmonics = 6;
      } else if (isV10) {
        pulseFreq = 48 + (this.rpm / 8800) * 96;
        activeHarmonics = 5;
      } else if (isTurbo4) {
        pulseFreq = 34 + (this.rpm / 7800) * 70;
        activeHarmonics = 4;
      } else if (isHeavy) {
        pulseFreq = 30 + (this.rpm / 7800) * 65;
        activeHarmonics = 4;
      } else {
        // v8 default: 42 Hz base crossplane rumble
        pulseFreq = 38 + (this.rpm / 7800) * 78;
        activeHarmonics = 4;
      }

      this.currentFundamentalFreq = pulseFreq;
      this.activeHarmonicsCount = activeHarmonics;

      // 1. Fundamental sub-bass rumble
      this.proceduralEngine.subOsc.frequency.setTargetAtTime(pulseFreq, now, 0.04);
      // 2. 2nd order harmonic (firing body resonance)
      this.proceduralEngine.midOsc.frequency.setTargetAtTime(pulseFreq * 2.0, now, 0.04);

      // 3. High-RPM mechanical intake rasp
      if (this.proceduralEngine.highOsc) {
        const mult = isV12 ? 4.5 : (isV10 ? 3.8 : (isTurbo4 ? 3.0 : 3.5));
        this.proceduralEngine.highOsc.frequency.setTargetAtTime(pulseFreq * mult, now, 0.04);
        const raspGain = isEV ? 0.01 : (0.04 + (this.rpm / 7800) * (isV12 ? 0.18 : 0.14) + this.engineLoad * 0.08);
        this.proceduralEngine.highGain.gain.setTargetAtTime(raspGain, now, 0.04);
      }

      // 4. Atmospheric V10 Odd-Firing Overtones
      if (this.proceduralEngine.v10Osc && this.proceduralEngine.v10Gain) {
        const v10GainTarget = isV10 ? (0.05 + (this.rpm / 8800) * 0.24 + this.engineLoad * 0.10) : 0.0;
        this.proceduralEngine.v10Gain.gain.setTargetAtTime(v10GainTarget, now, 0.04);
        this.proceduralEngine.v10Osc.frequency.setTargetAtTime(pulseFreq * 5.0, now, 0.04);
        this.proceduralEngine.v10Filter.frequency.setTargetAtTime(2000 + (this.rpm / 8800) * 1800, now, 0.04);
      }

      // 5. Naturally Aspirated V12 Screaming Metallic Howl
      if (this.proceduralEngine.screamOsc && this.proceduralEngine.screamGain) {
        const screamGainTarget = isV12 ? (0.06 + (this.rpm / 9200) * 0.28 + this.engineLoad * 0.12) : 0.0;
        this.proceduralEngine.screamGain.gain.setTargetAtTime(screamGainTarget, now, 0.04);
        this.proceduralEngine.screamOsc.frequency.setTargetAtTime(220 + (this.rpm / 9200) * 480, now, 0.04);
        this.proceduralEngine.screamFilter.frequency.setTargetAtTime(2400 + (this.rpm / 9200) * 3600, now, 0.04);
      }

      // 6. Turbocharger Spool Whistle (V8 & Turbo-I4)
      if (this.proceduralEngine.turboOsc && this.proceduralEngine.turboGain) {
        const turboGainTarget = hasTurbo ? (this.turboSpool * (isTurbo4 ? 0.24 : 0.18)) : 0.0;
        this.proceduralEngine.turboGain.gain.setTargetAtTime(turboGainTarget, now, 0.04);
        const baseTurboFreq = isTurbo4 ? 2600 : 2200;
        this.proceduralEngine.turboOsc.frequency.setTargetAtTime(baseTurboFreq + this.turboSpool * 2400, now, 0.04);
        this.proceduralEngine.turboFilter.frequency.setTargetAtTime(baseTurboFreq + 800 + this.turboSpool * 2000, now, 0.04);
      }

      // 7. Cyber EV Inverter Whine
      if (this.proceduralEngine.evOsc && this.proceduralEngine.evGain) {
        const evGainTarget = isEV ? (0.08 + (speedKmh / 350) * 0.28 + this.engineLoad * 0.08) : 0.0;
        this.proceduralEngine.evGain.gain.setTargetAtTime(evGainTarget, now, 0.04);
        this.proceduralEngine.evOsc.frequency.setTargetAtTime(1400 + (speedKmh / 350) * 5200, now, 0.04);
      }

      // Sub-bass & Mid rumble
      const subGainTarget = isEV ? 0.02 : (isHeavy ? 0.38 : (0.20 + this.engineLoad * 0.08));
      this.proceduralEngine.subGain.gain.setTargetAtTime(subGainTarget, now, 0.04);
      this.proceduralEngine.subFilter.frequency.setTargetAtTime(180 + (this.rpm / 7800) * (isV12 ? 450 : 320), now, 0.04);
    }

    // Dynamic Engine Low-Pass Master Filter (opens up as RPM and engine load climb)
    if (this.engineFilter) {
      const filterFreq = 1400 + (this.rpm / 7800) * 4600 + this.engineLoad * 2200;
      this.engineFilter.frequency.setTargetAtTime(filterFreq, now, 0.05);
    }

    // Aerodynamic High-Speed Wind Shearing Noise (rises above 130 km/h)
    if (this.windGain && this.windFilter) {
      const windFactor = Math.max(0, (speedKmh - 130) / 220); // 0 at 130 km/h to 1.0 at 350 km/h
      const windVol = Math.pow(windFactor, 1.6) * 0.32;
      this.windGain.gain.setTargetAtTime(windVol, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(450 + windFactor * 850, now, 0.08);
    }

    // Tire Screech Volume during Drifts and Hard Braking
    if (this.tireScreech) {
      const isHardBraking = isBraking && speedKmh > 35;
      const targetScreechGain = isDrifting ? 0.40 : (isHardBraking ? 0.28 : 0);
      this.tireScreech.gain.gain.setTargetAtTime(targetScreechGain, now, 0.05);
      this.tireScreech.filter.frequency.setTargetAtTime(850 + Math.random() * 250, now, 0.04);
    }
  }

  playWastegateFlutter(now = this.ctx ? this.ctx.currentTime : 0) {
    if (!this.ctx) return;
    const numPuffs = 4;
    for (let i = 0; i < numPuffs; i++) {
      const puffTime = now + i * 0.048;
      try {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1600 - i * 180, puffTime);
        osc.frequency.exponentialRampToValueAtTime(420, puffTime + 0.04);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1800 - i * 140, puffTime);
        filter.Q.setValueAtTime(4.5, puffTime);

        const peakVol = (0.24 * Math.pow(0.72, i)) * (this.sfxVolume || 0.85);
        gain.gain.setValueAtTime(peakVol, puffTime);
        gain.gain.exponentialRampToValueAtTime(0.001, puffTime + 0.045);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(puffTime);
        osc.stop(puffTime + 0.05);
      } catch (e) {}
    }
  }

  getFrequencySpectrum(sampleCount = 16) {
    if (!this.engineAnalyser) return new Array(sampleCount).fill(0);
    try {
      const data = new Uint8Array(this.engineAnalyser.frequencyBinCount);
      this.engineAnalyser.getByteFrequencyData(data);
      const step = Math.max(1, Math.floor(data.length / sampleCount));
      const res = [];
      for (let i = 0; i < sampleCount; i++) {
        res.push(data[i * step] || 0);
      }
      return res;
    } catch (e) {
      return new Array(sampleCount).fill(0);
    }
  }

  getAudioAcousticTelemetry() {
    return {
      engineProfile: this.engineProfile,
      gear: this.gear,
      rpm: Math.round(this.rpm),
      engineLoad: parseFloat((this.engineLoad || 0).toFixed(2)),
      turboSpool: parseFloat((this.turboSpool || 0).toFixed(2)),
      fundamentalFreq: parseFloat((this.currentFundamentalFreq || 38).toFixed(1)),
      activeHarmonicsCount: this.activeHarmonicsCount || 4,
      isShifting: !!this.isShifting,
      isBraking: !!this.lastBraking,
      isBoosting: !!this.lastBoosting,
      spectrumSamples: this.getFrequencySpectrum(16)
    };
  }

  // Day 16: Environmental Spatial Acoustics & Reverb Pipeline
  generateTunnelImpulseResponse(durationSec = 2.0, decayRate = 2.8) {
    if (!this.ctx) return null;
    try {
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * durationSec);
      const buffer = this.ctx.createBuffer(2, length, rate);
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);

      // Discrete early reflections (seconds) simulating concrete tunnel walls & arched roof
      const earlyReflections = [
        { t: 0.014, amp: 0.65 },
        { t: 0.028, amp: 0.52 },
        { t: 0.048, amp: 0.42 },
        { t: 0.082, amp: 0.35 },
        { t: 0.125, amp: 0.28 }
      ];

      for (let i = 0; i < length; i++) {
        const t = i / rate;
        const decay = Math.exp(-t * decayRate);
        const hfDamp = Math.exp(-t * 1.6);
        let noiseL = (Math.random() * 2 - 1) * decay * hfDamp;
        let noiseR = (Math.random() * 2 - 1) * decay * hfDamp;

        for (let r = 0; r < earlyReflections.length; r++) {
          const er = earlyReflections[r];
          const erSample = Math.floor(er.t * rate);
          if (Math.abs(i - erSample) <= 2) {
            noiseL += er.amp * 0.45;
            noiseR += er.amp * 0.42;
          }
        }

        left[i] = noiseL;
        right[i] = noiseR;
      }
      return buffer;
    } catch (e) {
      return null;
    }
  }

  initTunnelReverb() {
    if (!this.ctx || this.tunnelConvolver || this.liteAudio) return;
    try {
      const impulse = this.generateTunnelImpulseResponse(0.8, 2.2);
      if (!impulse) return;

      this.tunnelConvolver = this.ctx.createConvolver();
      this.tunnelConvolver.buffer = impulse;

      this.tunnelReverbFilter = this.ctx.createBiquadFilter();
      this.tunnelReverbFilter.type = 'lowpass';
      this.tunnelReverbFilter.frequency.value = 3600;

      this.tunnelReverbGain = this.ctx.createGain();
      this.tunnelReverbGain.gain.value = 0.0;

      this.tunnelReverbFilter.connect(this.tunnelConvolver);
      this.tunnelConvolver.connect(this.tunnelReverbGain);
      this.tunnelReverbGain.connect(this.masterGain);

      if (this.engineGain) {
        this.engineGain.connect(this.tunnelReverbFilter);
      }
      if (this.sfxGain) {
        this.sfxGain.connect(this.tunnelReverbFilter);
      }
    } catch (e) {}
  }

  initAtmosphericLayers() {
    if (!this.ctx || this.liteAudio) return;
    const now = this.ctx.currentTime;
    const sampleRate = this.ctx.sampleRate;
    const bufferSize = sampleRate * 2;

    // 1. Rain Patter Layer (droplet ping impacts on vehicle roof)
    try {
      const rainBuf = this.ctx.createBuffer(1, bufferSize, sampleRate);
      const rainData = rainBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const isDrop = Math.random() < 0.04;
        rainData[i] = isDrop ? (Math.random() * 2 - 1) * 0.8 : (Math.random() * 2 - 1) * 0.12;
      }
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = rainBuf;
      rainSrc.loop = true;

      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.setValueAtTime(2800, now);
      rainFilter.Q.setValueAtTime(1.8, now);

      const rainGain = this.ctx.createGain();
      rainGain.gain.setValueAtTime(0, now);

      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(this.masterGain);

      rainSrc.start(now);
      this.rainPatterNode = rainSrc;
      this.rainPatterFilter = rainFilter;
      this.rainPatterGain = rainGain;
    } catch (e) {}

    // 2. Wet Asphalt Tire Spray Hiss Layer
    try {
      const wetBuf = this.ctx.createBuffer(1, bufferSize, sampleRate);
      const wetData = wetBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        wetData[i] = Math.random() * 2 - 1;
      }
      const wetSrc = this.ctx.createBufferSource();
      wetSrc.buffer = wetBuf;
      wetSrc.loop = true;

      const wetFilter = this.ctx.createBiquadFilter();
      wetFilter.type = 'bandpass';
      wetFilter.frequency.setValueAtTime(3200, now);
      wetFilter.Q.setValueAtTime(2.2, now);

      const wetGain = this.ctx.createGain();
      wetGain.gain.setValueAtTime(0, now);

      wetSrc.connect(wetFilter);
      wetFilter.connect(wetGain);
      wetGain.connect(this.masterGain);

      wetSrc.start(now);
      this.wetRoadNode = wetSrc;
      this.wetRoadFilter = wetFilter;
      this.wetRoadGain = wetGain;
    } catch (e) {}

    // 3. Supersonic Aerodynamic Roar (Activates > 300 km/h)
    try {
      const roarBuf = this.ctx.createBuffer(1, bufferSize, sampleRate);
      const roarData = roarBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        roarData[i] = Math.random() * 2 - 1;
      }
      const roarSrc = this.ctx.createBufferSource();
      roarSrc.buffer = roarBuf;
      roarSrc.loop = true;

      const roarFilter = this.ctx.createBiquadFilter();
      roarFilter.type = 'lowpass';
      roarFilter.frequency.setValueAtTime(1200, now);

      const roarGain = this.ctx.createGain();
      roarGain.gain.setValueAtTime(0, now);

      roarSrc.connect(roarFilter);
      roarFilter.connect(roarGain);
      roarGain.connect(this.masterGain);

      roarSrc.start(now);
      this.supersonicWindNode = roarSrc;
      this.supersonicWindFilter = roarFilter;
      this.supersonicWindGain = roarGain;
    } catch (e) {}
  }

  initSpatialEmitterPool(maxVoices = 4) {
    if (!this.ctx || this.spatialEmitterPool.length > 0) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < maxVoices; i++) {
      try {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(60, now);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2200, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);

        let panner = null;
        if (this.ctx.createStereoPanner) {
          panner = this.ctx.createStereoPanner();
          panner.pan.setValueAtTime(0, now);
        }

        osc.connect(filter);
        filter.connect(gain);
        if (panner) {
          gain.connect(panner);
          panner.connect(this.sfxGain);
          if (this.tunnelReverbFilter) panner.connect(this.tunnelReverbFilter);
        } else {
          gain.connect(this.sfxGain);
          if (this.tunnelReverbFilter) gain.connect(this.tunnelReverbFilter);
        }

        osc.start(now);
        this.spatialEmitterPool.push({
          osc,
          filter,
          gain,
          panner,
          active: false
        });
      } catch (e) {}
    }
  }

  silenceSpatialAcoustics() {
    const now = this.ctx ? this.ctx.currentTime : 0;
    this.reverbWet = 0.0;
    this.inTunnel = false;
    this.tunnelTransition = 0.0;
    this.rainPatterLevel = 0.0;
    this.wetRoadHissLevel = 0.0;
    this.supersonicRoarLevel = 0.0;
    this.activeSpatialEmittersCount = 0;
    this.spatialTelemetryData = [];

    if (!this.ctx) return;
    if (this.tunnelReverbGain) this.tunnelReverbGain.gain.setTargetAtTime(0, now, 0.05);
    if (this.rainPatterGain) this.rainPatterGain.gain.setTargetAtTime(0, now, 0.05);
    if (this.wetRoadGain) this.wetRoadGain.gain.setTargetAtTime(0, now, 0.05);
    if (this.supersonicWindGain) this.supersonicWindGain.gain.setTargetAtTime(0, now, 0.05);

    for (let i = 0; i < this.spatialEmitterPool.length; i++) {
      const emitter = this.spatialEmitterPool[i];
      if (emitter && emitter.gain) {
        emitter.active = false;
        emitter.gain.gain.setTargetAtTime(0, now, 0.05);
      }
    }
  }

  calculateDopplerShift(relativeRadialVelocity) {
    const speedOfSound = 343.0; // m/s
    return Math.max(0.55, Math.min(1.85, speedOfSound / Math.max(1.0, speedOfSound - relativeRadialVelocity)));
  }

  updateSpatialAcoustics(environment = {}) {
    const now = this.ctx ? this.ctx.currentTime : 0;

    // 1. Environmental Tunnel Reverb
    this.inTunnel = Boolean(environment.inTunnel);
    this.tunnelTransition = environment.tunnelTransition !== undefined
      ? environment.tunnelTransition
      : (this.inTunnel ? 1.0 : 0.0);
    this.reverbWet = Math.max(0, Math.min(0.65, this.tunnelTransition * 0.65));

    if (this.tunnelReverbGain && this.ctx) {
      this.tunnelReverbGain.gain.setTargetAtTime(this.reverbWet, now, 0.08);
    }

    // 2. Atmospheric Acoustic Layer: Rain Patter on Roof
    const isRaining = environment.biome === 'rain' ||
      environment.weatherType === 'rain' ||
      ((environment.roadWetness || 0) > 0.4 && environment.biome === 'neotokyo');
    const targetRain = isRaining ? Math.min(0.24, 0.08 + (environment.roadWetness || 0.5) * 0.16) : 0.0;
    this.rainPatterLevel = targetRain;
    if (this.rainPatterGain && this.ctx) {
      this.rainPatterGain.gain.setTargetAtTime(targetRain, now, 0.1);
    }

    // 3. Atmospheric Acoustic Layer: Wet Asphalt Tire Spray Hiss
    const speed = environment.speedKmh || 0;
    const wetSpeedFactor = Math.max(0, (speed - 40) / 220);
    const targetWetHiss = (environment.roadWetness || 0) * wetSpeedFactor * 0.28;
    this.wetRoadHissLevel = targetWetHiss;
    if (this.wetRoadGain && this.ctx) {
      this.wetRoadGain.gain.setTargetAtTime(targetWetHiss, now, 0.08);
    }

    // 4. Atmospheric Acoustic Layer: Supersonic Aerodynamic Roar (> 300 km/h)
    const supersonicFactor = Math.max(0, (speed - 300) / 80);
    const targetRoar = Math.pow(supersonicFactor, 1.3) * 0.38;
    this.supersonicRoarLevel = targetRoar;
    if (this.supersonicWindGain && this.ctx) {
      this.supersonicWindGain.gain.setTargetAtTime(targetRoar, now, 0.08);
      if (this.supersonicWindFilter) {
        this.supersonicWindFilter.frequency.setTargetAtTime(1200 + supersonicFactor * 4300, now, 0.08);
      }
    }

    // 5. 3D Positional Audio & Doppler Pitch Shift for Traffic & Police
    const playerX = environment.playerX || 0;
    const playerZ = environment.playerZ || -8;
    const playerSpeedMs = (speed || 0) / 3.6;
    const vehicles = Array.isArray(environment.nearbyVehicles) ? environment.nearbyVehicles : [];

    // Filter to vehicles within 80m and sort by Euclidean distance
    const candidateVehicles = vehicles
      .map((v, idx) => {
        const vx = v.x !== undefined ? v.x : (v.mesh?.position?.x || 0);
        const vz = v.z !== undefined ? v.z : (v.mesh?.position?.z || 0);
        const dx = vx - playerX;
        const dz = vz - playerZ;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const vSpeedMs = ((v.speed !== undefined ? v.speed : 50) / 3.6);
        return {
          id: v.id || `veh_${idx}`,
          x: vx,
          z: vz,
          dx,
          dz,
          distance: dist,
          speedMs: vSpeedMs,
          type: v.type || (v.isPolice ? 'police' : (v.isTruck ? 'truck' : 'car'))
        };
      })
      .filter(v => v.distance < 80.0)
      .sort((a, b) => a.distance - b.distance);

    const maxVoices = Math.max(4, this.spatialEmitterPool.length || 4);
    const activeVehicles = candidateVehicles.slice(0, maxVoices);
    this.activeSpatialEmittersCount = activeVehicles.length;

    const telemList = [];

    for (let i = 0; i < maxVoices; i++) {
      const emitter = this.spatialEmitterPool[i];
      if (i < activeVehicles.length) {
        const v = activeVehicles[i];
        // Stereo Pan: -1.0 (left) to +1.0 (right)
        const pan = Math.max(-1.0, Math.min(1.0, v.dx / 7.5));

        // Distance Attenuation
        const distAtten = Math.max(0, 1.0 / (1.0 + Math.pow(v.distance / 14.0, 1.4)));
        const targetVol = distAtten * (v.type === 'police' ? 0.38 : 0.28);

        // Doppler Shift Calculation
        const zSign = v.dz < 0 ? 1 : -1;
        const relativeSpeed = (playerSpeedMs - v.speedMs);
        const cosTheta = Math.abs(v.dz) / Math.max(0.1, v.distance);
        const vRadial = zSign * relativeSpeed * cosTheta;
        const dopplerShift = this.calculateDopplerShift(vRadial);

        // Base Frequency per Vehicle Type
        let baseFreq = 62;
        if (v.type === 'truck') baseFreq = 44;
        else if (v.type === 'police') {
          const sirenCycle = Math.sin(now * 5.2);
          baseFreq = 850 + sirenCycle * 220;
        }

        const shiftedFreq = baseFreq * dopplerShift;
        const filterCutoff = v.dz > 0 ? 1800 : (v.type === 'police' ? 4200 : 3200);

        telemList.push({
          id: v.id,
          type: v.type,
          x: parseFloat(v.x.toFixed(2)),
          z: parseFloat(v.z.toFixed(2)),
          pan: parseFloat(pan.toFixed(2)),
          distance: parseFloat(v.distance.toFixed(2)),
          dopplerShift: parseFloat(dopplerShift.toFixed(2)),
          volume: parseFloat(targetVol.toFixed(2))
        });

        if (emitter && this.ctx) {
          emitter.active = true;
          emitter.osc.frequency.setTargetAtTime(shiftedFreq, now, 0.04);
          emitter.filter.frequency.setTargetAtTime(filterCutoff, now, 0.05);
          emitter.gain.gain.setTargetAtTime(targetVol, now, 0.05);
          if (emitter.panner && emitter.panner.pan) {
            emitter.panner.pan.setTargetAtTime(pan, now, 0.04);
          }
        }
      } else {
        if (emitter && this.ctx) {
          emitter.active = false;
          emitter.gain.gain.setTargetAtTime(0, now, 0.08);
        }
      }
    }

    this.spatialTelemetryData = telemList;
  }

  getSpatialAcousticsTelemetry() {
    return {
      reverbWet: parseFloat((this.reverbWet || 0).toFixed(2)),
      inTunnel: !!this.inTunnel,
      tunnelTransition: parseFloat((this.tunnelTransition || 0).toFixed(2)),
      activeSpatialEmittersCount: this.activeSpatialEmittersCount || 0,
      spatialEmitters: this.spatialTelemetryData || [],
      rainPatterLevel: parseFloat((this.rainPatterLevel || 0).toFixed(2)),
      wetRoadHissLevel: parseFloat((this.wetRoadHissLevel || 0).toFixed(2)),
      supersonicRoarLevel: parseFloat((this.supersonicRoarLevel || 0).toFixed(2))
    };
  }

  getGear() {
    return this.gear;
  }

  getRpm() {
    return Math.round(this.rpm);
  }

  synthBlowOffValve(t) {
    // Turbo flutter / blow-off release ("stututu")
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1400, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.22);

      filter.type = 'highpass';
      filter.frequency.setValueAtTime(800, t);

      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(t);
      osc.stop(t + 0.26);
    } catch (e) {}
  }

  // --- SOUND EFFECTS ---
  play(type) {
    if (!this.ctx) return;
    this.resume();

    // Natural Audio Buffer Playback
    if (this.buffers[type]) {
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers[type];
        src.connect(this.sfxGain);
        src.start(0);
        return;
      } catch (e) {}
    }

    // Procedural Synthesizer SFX
    const now = this.ctx.currentTime;
    switch (type) {
      case 'nearmiss':
      case 'near_miss':
        this.synthNearMiss(now);
        break;
      case 'boost':
        this.synthBoost(now);
        break;
      case 'collision':
        this.synthCrash(now);
        break;
      case 'pickup':
      case 'coin':
        this.synthCoin(now);
        break;
      case 'missile':
        this.synthMissile(now);
        break;
      case 'emp':
        this.synthEmp(now);
        break;
      case 'emp_blast':
        this.synthEmpBlast(now);
        break;
      case 'shield':
        this.synthShield(now);
        break;
      case 'backfire':
        this.synthBackfire(now, 3);
        break;
      case 'slingshot':
        this.synthSlingshotRelease(now);
        break;
      case 'speed_trap':
        this.synthSpeedTrap(now);
        break;
      case 'bullet_time':
        this.synthBulletTime(now);
        break;
      case 'fever':
        this.synthFever(now);
        break;
      case 'repair':
      case 'life_pack':
        this.synthRepair(now);
        break;
      case 'drift':
        // Handled dynamically in updateEngine()
        break;
      case 'jump':
      case 'ramp_launch':
        this.synthJumpLaunch(now);
        break;
      case 'land':
      case 'ramp_land':
        this.synthJumpLand(now);
        break;
      case 'booster':
      case 'boost_pad':
        this.synthBoosterSurge(now);
        break;
      case 'nitro_pickup':
      case 'nitro':
        this.synthNitroPickup(now);
        break;
      case 'countdown_tick':
        this.synthCountdownTick(now);
        break;
      case 'countdown_go':
        this.synthCountdownGo(now);
        break;
      case 'achievement':
        this.synthAchievement(now);
        break;
      case 'red_alert':
        this.synthRedAlert(now);
        break;
      default:
        break;
    }
  }

  synthNearMiss(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.26);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, t);
    filter.frequency.exponentialRampToValueAtTime(350, t + 0.26);

    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(t);
    osc.stop(t + 0.3);
  }

  synthBoost(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(580, t + 0.42);

    gain.gain.setValueAtTime(0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.55);
  }

  synthCrash(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(24, t + 0.36);

    gain.gain.setValueAtTime(0.6, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.45);
  }

  synthCoin(t) {
    [920, 1380].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.05);

      gain.gain.setValueAtTime(0.32, t + idx * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.05 + 0.24);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t + idx * 0.05);
      osc.stop(t + idx * 0.05 + 0.26);
    });
  }

  synthJumpLaunch(t) {
    // Sonic whoosh taking off
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(840, t + 0.35);

    gain.gain.setValueAtTime(0.38, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  synthJumpLand(t) {
    // Heavy suspension clunk & thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.28);

    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.35);
  }

  synthBoosterSurge(t) {
    // Highway dash panel pulse
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.linearRampToValueAtTime(920, t + 0.2);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.45);

    gain.gain.setValueAtTime(0.42, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.52);
  }

  synthNitroPickup(t) {
    // Supersonic high-octane pneumatic rush
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.exponentialRampToValueAtTime(1400, t + 0.28);
    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.38);

    // Chime harmonic
    const chime = this.ctx.createOscillator();
    const chimeGain = this.ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(880, t + 0.05);
    chime.frequency.setValueAtTime(1760, t + 0.15);
    chimeGain.gain.setValueAtTime(0.35, t + 0.05);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    chime.connect(chimeGain);
    chimeGain.connect(this.sfxGain);
    chime.start(t + 0.05);
    chime.stop(t + 0.48);
  }

  synthMissile(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(950, t + 0.32);

    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  synthEmp(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.linearRampToValueAtTime(750, t + 0.16);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.55);

    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.65);
  }

  synthShield(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.exponentialRampToValueAtTime(960, t + 0.28);

    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.35);
  }

  synthFever(t) {
    [440, 554, 659, 880].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.08);

      gain.gain.setValueAtTime(0.38, t + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.08 + 0.32);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t + idx * 0.08);
      osc.stop(t + idx * 0.08 + 0.35);
    });
  }

  synthRepair(t) {
    // 4-step cybernetic crystalline repair arpeggio (C5 -> E5 -> G5 -> C6)
    [523.25, 659.25, 783.99, 1046.50].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.06);

      gain.gain.setValueAtTime(0, t + idx * 0.06);
      gain.gain.linearRampToValueAtTime(0.32, t + idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.06 + 0.28);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t + idx * 0.06);
      osc.stop(t + idx * 0.06 + 0.32);
    });
  }

  synthRedAlert(t) {
    // Dual-tone high-urgency cockpit emergency warning pulse (880Hz -> 660Hz)
    [880, 660].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'sawtooth';
      const startTime = t + idx * 0.08;
      osc.frequency.setValueAtTime(freq, startTime);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, startTime);

      gain.gain.setValueAtTime(0.32, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.16);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(startTime);
      osc.stop(startTime + 0.18);
    });
  }

  synthCountdownTick(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, t);

    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  synthCountdownGo(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, t);

    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.48);
  }

  synthAchievement(t) {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.09);

      gain.gain.setValueAtTime(0.4, t + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.09 + 0.35);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t + idx * 0.09);
      osc.stop(t + idx * 0.09 + 0.38);
    });
  }

  // --- REALISTIC AUTOMOTIVE & TACTICAL RACING SYNTHESIS ---

  synthBackfire(t, count = 3) {
    if (!this.ctx) return;
    for (let i = 0; i < count; i++) {
      const popTime = t + i * (0.055 + Math.random() * 0.045);
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.04);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let j = 0; j < bufferSize; j++) {
        data[j] = (Math.random() * 2 - 1) * Math.exp(-j / (bufferSize * 0.22));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const popFilter = this.ctx.createBiquadFilter();
      popFilter.type = 'bandpass';
      popFilter.frequency.setValueAtTime(1400 + Math.random() * 850, popTime);
      popFilter.Q.setValueAtTime(2.8, popTime);

      const popGain = this.ctx.createGain();
      popGain.gain.setValueAtTime(0.38, popTime);
      popGain.gain.exponentialRampToValueAtTime(0.001, popTime + 0.06);

      noise.connect(popFilter);
      popFilter.connect(popGain);
      popGain.connect(this.sfxGain);
      noise.start(popTime);

      // Low exhaust pipe resonance thump
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(95, popTime);
      subOsc.frequency.exponentialRampToValueAtTime(35, popTime + 0.08);

      subGain.gain.setValueAtTime(0.42, popTime);
      subGain.gain.exponentialRampToValueAtTime(0.001, popTime + 0.09);

      subOsc.connect(subGain);
      subGain.connect(this.engineFilter || this.sfxGain);
      subOsc.start(popTime);
      subOsc.stop(popTime + 0.1);
    }
  }

  startPoliceSiren(intensity = 0.8) {
    if (!this.ctx || this.policeSiren) return;
    const now = this.ctx.currentTime;
    try {
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const sirenGain = this.ctx.createGain();

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(0.75, now);
      lfoGain.gain.setValueAtTime(220, now);

      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(780, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1120, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950, now);
      filter.Q.setValueAtTime(2.2, now);

      sirenGain.gain.setValueAtTime(0, now);
      sirenGain.gain.linearRampToValueAtTime(Math.min(0.38, intensity * 0.38), now + 0.25);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(sirenGain);
      sirenGain.connect(this.sfxGain);

      lfo.start(now);
      osc1.start(now);
      osc2.start(now);

      this.policeSiren = { osc1, osc2, lfo, sirenGain, filter };
      this.triggerMusicDucking('siren');
    } catch (e) {}
  }

  stopPoliceSiren() {
    this.releaseMusicDucking('siren');
    if (!this.policeSiren) return;
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      this.policeSiren.sirenGain.gain.linearRampToValueAtTime(0.001, now + 0.35);
      setTimeout(() => {
        try {
          this.policeSiren?.osc1?.stop();
          this.policeSiren?.osc2?.stop();
          this.policeSiren?.lfo?.stop();
          this.policeSiren?.sirenGain?.disconnect();
        } catch (e) {}
        this.policeSiren = null;
      }, 380);
    } catch (e) {
      this.policeSiren = null;
    }
  }

  // Day 18: Tactical Police Radio Chatter & Squawk Sound Generator
  playPoliceRadio(eventType = 'contact') {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // 1. Initial radio squawk burst (filtered noise burst)
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.08);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const squawkFilter = this.ctx.createBiquadFilter();
      squawkFilter.type = 'bandpass';
      squawkFilter.frequency.setValueAtTime(1400, now);
      squawkFilter.Q.setValueAtTime(3.5, now);
      const squawkGain = this.ctx.createGain();
      squawkGain.gain.setValueAtTime(0.18, now);
      noise.connect(squawkFilter);
      squawkFilter.connect(squawkGain);
      squawkGain.connect(this.sfxGain);
      noise.start(now);

      // 2. Dispatch / Confirmation dual-tone beep
      const osc = this.ctx.createOscillator();
      const beepGain = this.ctx.createGain();
      osc.type = 'sine';
      const freq = eventType === 'takedown' ? 880 : (eventType === 'spikes' ? 620 : 740);
      osc.frequency.setValueAtTime(freq, now + 0.06);
      osc.frequency.setValueAtTime(freq * 1.35, now + 0.14);
      beepGain.gain.setValueAtTime(0.12, now + 0.06);
      beepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(beepGain);
      beepGain.connect(this.sfxGain);
      osc.start(now + 0.06);
      osc.stop(now + 0.30);
    } catch (e) {}
  }

  // Day 19: Elimination Survival Sound Synthesis (Countdown, Fireball Explosion, EMP, Power-ups)
  playEliminationCountdown(urgency = 0) {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = urgency > 0.5 ? 'triangle' : 'sine';
      const baseFreq = 520 + Math.min(1, urgency) * 440; // 520Hz up to 960Hz in danger zone
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.08);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch (e) {}
  }

  playEliminationExplosion() {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // 1. Heavy Sub-Bass Detonation Shockwave
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(150, now);
      subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.65);

      subGain.gain.setValueAtTime(0.45, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.70);

      subOsc.connect(subGain);
      subGain.connect(this.sfxGain);
      subOsc.start(now);
      subOsc.stop(now + 0.72);

      // 2. Fiery Noise Crackle & Shockwave Blast
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.75);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(120, now + 0.65);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.35, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.75);
    } catch (e) {}
  }

  playEmpBlast() {
    this.triggerMusicDucking('emp', 2.4);
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Electromagnetic Shockwave sweep
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.38);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 5.0;
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(200, now + 0.38);

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.40);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.42);
    } catch (e) {}
  }

  playPowerupPickup(kind = 'booster') {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const notes = kind === 'shield'
        ? [523.25, 659.25, 1046.50] // C5, E5, C6 (crystal bell)
        : (kind === 'emp'
            ? [349.23, 698.46, 1396.91] // F4, F5, F6 (electric chord)
            : [440.00, 554.37, 659.25, 880.00]); // A4, C#5, E5, A5 (turbo rise)

      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = kind === 'emp' ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.05);

        gain.gain.setValueAtTime(0.14, now + idx * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.18);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now + idx * 0.05);
        osc.stop(now + idx * 0.05 + 0.20);
      });
    } catch (e) {}
  }

  updateDraftingVortex(chargePct) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (chargePct <= 0) {
      if (this.draftVortex) {
        this.draftVortex.gain.gain.setTargetAtTime(0, now, 0.1);
      }
      return;
    }
    if (!this.draftVortex) {
      const bufferSize = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(350, now);
      filter.Q.setValueAtTime(4.2, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, now);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      this.draftVortex = { src, filter, gain };
    }
    const vol = Math.min(0.35, chargePct * 0.35);
    this.draftVortex.gain.gain.setTargetAtTime(vol, now, 0.05);
    this.draftVortex.filter.frequency.setTargetAtTime(320 + chargePct * 580, now, 0.05);
  }

  synthSlingshotRelease(t) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1400, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.28);

    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.38);

    this.synthBoosterSurge(t + 0.04);
  }

  synthSpeedTrap(t) {
    if (!this.ctx) return;
    [0, 0.04].forEach(dt => {
      const snapOsc = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snapOsc.type = 'triangle';
      snapOsc.frequency.setValueAtTime(2600, t + dt);
      snapOsc.frequency.exponentialRampToValueAtTime(450, t + dt + 0.03);

      snapGain.gain.setValueAtTime(0.42, t + dt);
      snapGain.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.035);

      snapOsc.connect(snapGain);
      snapGain.connect(this.sfxGain);
      snapOsc.start(t + dt);
      snapOsc.stop(t + dt + 0.04);
    });

    const chirpOsc = this.ctx.createOscillator();
    const chirpGain = this.ctx.createGain();
    chirpOsc.type = 'sine';
    chirpOsc.frequency.setValueAtTime(1800, t + 0.08);
    chirpOsc.frequency.exponentialRampToValueAtTime(3200, t + 0.22);

    chirpGain.gain.setValueAtTime(0.3, t + 0.08);
    chirpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);

    chirpOsc.connect(chirpGain);
    chirpGain.connect(this.sfxGain);
    chirpOsc.start(t + 0.08);
    chirpOsc.stop(t + 0.28);
  }

  synthEmpBlast(t) {
    if (!this.ctx) return;
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(140, t);
    subOsc.frequency.exponentialRampToValueAtTime(32, t + 0.6);

    subGain.gain.setValueAtTime(0.75, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);

    subOsc.connect(subGain);
    subGain.connect(this.sfxGain);
    subOsc.start(t);
    subOsc.stop(t + 0.7);

    const bufferSize = Math.floor(this.ctx.sampleRate * 0.45);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + 0.4);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.5, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.sfxGain);
    noise.start(t);
  }

  synthBulletTime(t) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.4);

    gain.gain.setValueAtTime(0.6, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.5);
  }

  // --- PROCEDURAL 80s CYBERPUNK SYNTHWAVE MUSIC SEQUENCER ---
  startMusic() {
    if (this.musicPlaying) return;
    this.musicPlaying = true;
    this.resume();
    this.musicStep = 0;
    this.scheduleNextBeat();
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  scheduleNextBeat() {
    if (!this.musicPlaying || !this.ctx) return;
    const stepDuration = 60 / this.bpm / 4; // 16th note
    const now = this.ctx.currentTime;

    if (!this.isMuted && this.musicVolume > 0) {
      this.playSequencerStep(this.musicStep, now);
    }

    this.musicStep = (this.musicStep + 1) % 64;
    this.musicTimer = setTimeout(() => this.scheduleNextBeat(), stepDuration * 1000);
  }

  playSequencerStep(step, t) {
    // 16-step bass progression in D minor [D, F, G, Bb]
    const rootNotes = [73.42, 73.42, 87.31, 87.31, 98.0, 98.0, 116.54, 116.54];
    const currentChordIndex = Math.floor(step / 8) % rootNotes.length;
    const root = rootNotes[currentChordIndex];

    // Driving Bassline (plays on 16th notes with rhythmic accent)
    if (step % 2 === 0) {
      const bassOsc = this.ctx.createOscillator();
      const bassGain = this.ctx.createGain();
      const bassFilter = this.ctx.createBiquadFilter();

      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(step % 4 === 2 ? root * 2 : root, t);

      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(650, t);
      bassFilter.frequency.exponentialRampToValueAtTime(180, t + 0.12);

      bassGain.gain.setValueAtTime(0.24, t);
      bassGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      bassOsc.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(this.musicGain);

      bassOsc.start(t);
      bassOsc.stop(t + 0.15);
    }

    // 4-on-the-floor Kick Drum (beats 0, 4, 8, 12)
    if (step % 4 === 0) {
      const kickOsc = this.ctx.createOscillator();
      const kickGain = this.ctx.createGain();
      kickOsc.type = 'sine';
      kickOsc.frequency.setValueAtTime(140, t);
      kickOsc.frequency.exponentialRampToValueAtTime(42, t + 0.08);

      kickGain.gain.setValueAtTime(0.48, t);
      kickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      kickOsc.connect(kickGain);
      kickGain.connect(this.musicGain);
      kickOsc.start(t);
      kickOsc.stop(t + 0.18);
    }

    // Snare / Clap on beats 4 and 12
    if (step % 8 === 4) {
      const snareNoise = this.ctx.createOscillator();
      const snareGain = this.ctx.createGain();
      snareNoise.type = 'triangle';
      snareNoise.frequency.setValueAtTime(220, t);
      snareGain.gain.setValueAtTime(0.22, t);
      snareGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      snareNoise.connect(snareGain);
      snareGain.connect(this.musicGain);
      snareNoise.start(t);
      snareNoise.stop(t + 0.14);
    }

    // Lush 80s Synth Pad Chords (every 8 steps / 2 beats)
    if (step % 8 === 0) {
      const chordFreqs = [
        [146.83, 220.0, 293.66], // Dm (D3, A3, D4)
        [174.61, 261.63, 349.23], // F (F3, C4, F4)
        [196.0, 293.66, 392.0],   // G (G3, D4, G4)
        [233.08, 349.23, 466.16]  // Bb (Bb3, F4, Bb4)
      ];
      const chord = chordFreqs[Math.floor(step / 16) % chordFreqs.length];
      chord.forEach(f => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(800, t);
        filter.frequency.linearRampToValueAtTime(1400, t + 0.3);
        filter.frequency.exponentialRampToValueAtTime(600, t + 0.85);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.08, t + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicGain);
        osc.start(t);
        osc.stop(t + 0.88);
      });
    }

    // Crisp Hi-Hat tick on offbeats
    if (step % 4 === 2) {
      const hhOsc = this.ctx.createOscillator();
      const hhGain = this.ctx.createGain();
      hhOsc.type = 'square';
      hhOsc.frequency.setValueAtTime(4500, t);
      hhGain.gain.setValueAtTime(0.06, t);
      hhGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      hhOsc.connect(hhGain);
      hhGain.connect(this.musicGain);
      hhOsc.start(t);
      hhOsc.stop(t + 0.05);
    }

    // Synth Arpeggios (in upper register)
    if (step % 4 === 2 || step % 4 === 3) {
      const arpNotes = [293.66, 349.23, 440.0, 523.25, 587.33];
      const note = arpNotes[(step * 3) % arpNotes.length];
      const arpOsc = this.ctx.createOscillator();
      const arpGain = this.ctx.createGain();
      arpOsc.type = 'sine';
      arpOsc.frequency.setValueAtTime(note, t);

      arpGain.gain.setValueAtTime(0.08, t);
      arpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

      arpOsc.connect(arpGain);
      arpGain.connect(this.musicGain);
      arpOsc.start(t);
      arpOsc.stop(t + 0.14);
    }
  }
}

export const audio = new RoadAudioEngine();
