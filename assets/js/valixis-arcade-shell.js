(() => {
  if (window.ValixisShell) return;

  const AD_CLIENT = 'ca-pub-6059224677913709';
  const KEY_SFX = 'valixis_sfx_enabled';
  const KEY_BGM = 'valixis_bgm_enabled';

  let ctx = null;
  let sfxOn = true;
  let bgmOn = true;
  let bgmTimer = null;
  let bgmStep = 0;
  let activeTheme = 'board';

  try {
    const s = localStorage.getItem(KEY_SFX);
    const b = localStorage.getItem(KEY_BGM);
    if (s !== null) sfxOn = s === '1';
    if (b !== null) bgmOn = b === '1';
  } catch (e) {}

  // Distinct per-genre musical tracks (frequencies in Hz, tempo in ms, waveform, gain)
  const THEMES = {
    arcade: {
      bpmMs: 210, wave: 'square', gain: 0.018, bassWave: 'sawtooth', bassGain: 0.014,
      lead: [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 698.46, 523.25, 659.25, 1046.5, 987.77, 880.0, 783.99, 659.25, 587.33],
      bass: [130.81, 0, 130.81, 0, 146.83, 0, 146.83, 0, 164.81, 0, 164.81, 0, 196.0, 0, 146.83, 0]
    },
    board: {
      bpmMs: 420, wave: 'triangle', gain: 0.028, bassWave: 'sine', bassGain: 0.022,
      lead: [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 329.63, 293.66, 261.63],
      bass: [130.81, 0, 196.0, 0, 174.61, 0, 130.81, 0, 174.61, 0, 220.0, 0, 196.0, 0, 130.81, 0]
    },
    puzzle: {
      bpmMs: 520, wave: 'sine', gain: 0.026, bassWave: 'triangle', bassGain: 0.014,
      lead: [392.0, 493.88, 587.33, 493.88, 329.63, 392.0, 493.88, 392.0, 293.66, 369.99, 440.0, 369.99, 329.63, 440.0, 493.88, 587.33],
      bass: [196.0, 0, 0, 0, 164.81, 0, 0, 0, 146.83, 0, 0, 0, 164.81, 0, 196.0, 0]
    },
    tension: {
      bpmMs: 320, wave: 'triangle', gain: 0.022, bassWave: 'sawtooth', bassGain: 0.014,
      lead: [220.0, 261.63, 329.63, 261.63, 246.94, 293.66, 349.23, 293.66, 220.0, 261.63, 392.0, 349.23, 329.63, 293.66, 246.94, 220.0],
      bass: [110.0, 110.0, 0, 110.0, 123.47, 0, 123.47, 0, 98.0, 98.0, 0, 98.0, 110.0, 0, 82.41, 0]
    },
    chill: {
      bpmMs: 600, wave: 'sine', gain: 0.025, bassWave: 'sine', bassGain: 0.018,
      lead: [293.66, 369.99, 440.0, 587.33, 554.37, 440.0, 369.99, 329.63, 246.94, 329.63, 392.0, 493.88, 440.0, 369.99, 329.63, 293.66],
      bass: [146.83, 0, 0, 0, 110.0, 0, 0, 0, 123.47, 0, 0, 0, 110.0, 0, 0, 0]
    }
  };

  const GAME_THEMES = {
    'pulse-breaker': 'arcade', 'signal-dash': 'arcade', 'neon-snake': 'arcade',
    'skyline-baron': 'board', 'ladders-of-fate': 'board', 'crown-cross': 'board',
    'pebble-pit': 'board', 'dice-poker': 'board', 'nim-arena': 'board',
    'valixis-chess': 'tension', 'valixis-checkers': 'tension', 'reversi-flip': 'tension',
    'fleet-grid': 'tension', 'neon-mines': 'tension', 'master-code': 'tension',
    'quad-connect': 'board', 'five-stone': 'chill', 'tic-tac-arena': 'chill',
    'valixis-sudoku': 'puzzle', 'tile-merge': 'puzzle', 'word-quest': 'puzzle',
    'disc-spire': 'puzzle', 'peg-solitaire': 'puzzle', 'hex-slide': 'puzzle',
    'signal-toggle': 'puzzle', 'memory-vault': 'chill', 'simon-echo': 'arcade',
    'color-flood': 'chill'
  };

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur = 0.08, type = 'triangle', vol = 0.08, delay = 0, slideTo = null) {
    if (!sfxOn) return;
    const c = ensureCtx();
    if (!c) return;
    try {
      const t0 = c.currentTime + delay;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    } catch (e) {}
  }

  function playNote(freq, dur, wave, gain) {
    const c = ensureCtx();
    if (!c || c.state !== 'running' || !freq) return;
    try {
      const t0 = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    } catch (e) {}
  }

  function startBgm() {
    if (!bgmOn || bgmTimer) return;
    const th = THEMES[activeTheme] || THEMES.board;
    bgmTimer = setInterval(() => {
      if (!bgmOn || document.hidden) return;
      const i = bgmStep % th.lead.length;
      bgmStep++;
      playNote(th.lead[i], th.bpmMs / 1000 * 0.88, th.wave, th.gain);
      if (th.bass[i]) playNote(th.bass[i], th.bpmMs / 1000 * 1.4, th.bassWave, th.bassGain);
    }, th.bpmMs);
  }

  function stopBgm() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  const ValixisAudio = {
    unlock() {
      ensureCtx();
      if (bgmOn) startBgm();
    },
    setTheme(name) {
      if (THEMES[name]) {
        activeTheme = name;
        if (bgmTimer) { stopBgm(); startBgm(); }
      }
    },
    isSfxOn: () => sfxOn,
    isBgmOn: () => bgmOn,
    toggleSfx() {
      sfxOn = !sfxOn;
      try { localStorage.setItem(KEY_SFX, sfxOn ? '1' : '0'); } catch (e) {}
      if (sfxOn) this.play('click');
      return sfxOn;
    },
    toggleBgm() {
      bgmOn = !bgmOn;
      try { localStorage.setItem(KEY_BGM, bgmOn ? '1' : '0'); } catch (e) {}
      if (bgmOn) { ensureCtx(); startBgm(); } else stopBgm();
      return bgmOn;
    },
    play(kind) {
      switch (kind) {
        case 'click': tone(560, 0.045, 'triangle', 0.065); break;
        case 'move': tone(320, 0.07, 'sine', 0.085, 0, 440); break;
        case 'car': tone(120, 0.14, 'sawtooth', 0.06, 0, 210); tone(190, 0.1, 'triangle', 0.05, 0.06, 150); break;
        case 'drop': tone(260, 0.11, 'triangle', 0.095, 0, 130); break;
        case 'flip': tone(420, 0.08, 'sine', 0.08, 0, 660); break;
        case 'merge': tone(440, 0.08, 'triangle', 0.09); tone(660, 0.12, 'triangle', 0.085, 0.05); break;
        case 'capture': tone(240, 0.15, 'sawtooth', 0.085, 0, 95); break;
        case 'splash': tone(220, 0.14, 'sine', 0.08, 0, 110); tone(540, 0.06, 'sine', 0.04, 0.04, 240); break;
        case 'sink':
          tone(180, 0.28, 'sawtooth', 0.1, 0, 55);
          tone(110, 0.32, 'triangle', 0.09, 0.08, 45);
          break;
        case 'dice': tone(360 + Math.random() * 240, 0.04, 'square', 0.045); break;
        case 'step': tone(500, 0.05, 'sine', 0.06); break;
        case 'ladder':
          [440, 554, 659, 880].forEach((f, i) => tone(f, 0.11, 'triangle', 0.085, i * 0.07));
          break;
        case 'viper':
          tone(520, 0.36, 'sawtooth', 0.075, 0, 130);
          break;
        case 'jump': tone(300, 0.12, 'triangle', 0.09, 0, 640); break;
        case 'collect': tone(740, 0.07, 'sine', 0.085); tone(980, 0.11, 'sine', 0.075, 0.05); break;
        case 'hit': tone(150, 0.22, 'sawtooth', 0.11, 0, 58); break;
        case 'error': tone(190, 0.14, 'sawtooth', 0.07, 0, 130); break;
        case 'levelup':
          [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.14, 'triangle', 0.095, i * 0.07));
          break;
        case 'win':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.2, 'triangle', 0.1, i * 0.09));
          break;
        case 'lose':
          [340, 280, 220, 155].forEach((f, i) => tone(f, 0.18, 'sawtooth', 0.08, i * 0.1));
          break;
        default: tone(440, 0.06, 'triangle', 0.065);
      }
    }
  };
  window.ValixisAudio = ValixisAudio;

  function injectStyles() {
    if (document.getElementById('valixis-shell-css')) return;
    const st = document.createElement('style');
    st.id = 'valixis-shell-css';
    st.textContent = `
      body.vx-has-fixed-ads { padding-bottom: 72px !important; }
      body.vx-fullscreen.vx-has-fixed-ads { padding-bottom: 0 !important; }
      .vx-shell-controls { display: inline-flex; align-items: center; gap: 6px; pointer-events: auto; }
      .vx-icon-btn { cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 32px; min-width: 32px; padding: 0 9px; border-radius: 8px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.18); color: #e2e8f0; font: 800 11px/1 ui-monospace, Consolas, monospace; touch-action: manipulation; transition: border-color .15s, background .15s; }
      .vx-icon-btn:hover { border-color: #38bdf8; background: rgba(56,189,248,0.16); color: #fff; }
      .vx-icon-btn.off { opacity: 0.52; }
      @media (max-width: 600px) { .vx-btn-label { display: none; } .vx-icon-btn { padding: 0 8px; } }
      .vx-info-backdrop { position: fixed; inset: 0; background: rgba(4,8,18,0.84); backdrop-filter: blur(8px); z-index: 95; display: flex; align-items: center; justify-content: center; padding: 16px; }
      .vx-info-backdrop.hidden { display: none; }
      .vx-info-card { width: min(460px, 95vw); max-height: 84dvh; overflow-y: auto; background: #0d1628; border: 1px solid rgba(56,189,248,0.45); border-radius: 16px; padding: 22px 20px; color: #f1f5f9; box-shadow: 0 24px 64px rgba(0,0,0,0.75); text-align: left; }
      .vx-info-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; gap: 10px; }
      .vx-info-head h2 { font: 900 20px/1.2 system-ui, sans-serif; color: #38bdf8; letter-spacing: 0.5px; }
      .vx-info-close { cursor: pointer; width: 34px; height: 34px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.08); color: #f8fafc; font: 800 15px/1 sans-serif; flex-shrink: 0; }
      .vx-info-sec { margin-bottom: 12px; }
      .vx-info-sec h3 { font: 800 10px/1 ui-monospace, monospace; letter-spacing: 1.6px; color: #fbbf24; margin-bottom: 6px; text-transform: uppercase; }
      .vx-info-sec p, .vx-info-sec li { font-size: 13px; line-height: 1.5; color: #cbd5e1; }
      .vx-info-sec ol, .vx-info-sec ul { padding-left: 20px; display: grid; gap: 5px; }
      .vx-info-play { cursor: pointer; width: 100%; margin-top: 8px; border: none; border-radius: 10px; padding: 13px 18px; font: 800 12px/1 ui-monospace, monospace; letter-spacing: 1.4px; background: linear-gradient(90deg, #38bdf8, #4ade80); color: #05101b; }

      .vx-guide-card { max-width: 760px; width: calc(100% - 24px); margin: 18px auto 14px; background: rgba(13, 22, 40, 0.9); border: 1px solid rgba(56, 189, 248, 0.22); border-radius: 14px; padding: 16px 18px; text-align: left; color: #e2e8f0; }
      .vx-guide-card h3 { font: 800 11px/1 ui-monospace, monospace; letter-spacing: 1.8px; color: #fbbf24; margin-bottom: 8px; }
      .vx-guide-card p { font-size: 13px; color: #cbd5e1; line-height: 1.5; margin-bottom: 8px; }
      .vx-guide-card ol { padding-left: 18px; font-size: 13px; color: #cbd5e1; line-height: 1.55; display: grid; gap: 4px; margin-bottom: 10px; }
      .vx-guide-meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; color: #94a3b8; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 8px; }
      .vx-guide-meta b { color: #38bdf8; }

      .vx-ad-fixed-bottom { position: fixed !important; left: 0 !important; right: 0 !important; bottom: 0 !important; height: 60px !important; max-height: 60px !important; min-height: 60px !important; overflow: hidden !important; z-index: 25; background: rgba(7, 11, 20, 0.94); border-top: 1px solid rgba(255,255,255,0.12); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2px 10px; backdrop-filter: blur(8px); }
      .vx-ad-tag { font: 700 8px/1 ui-monospace, Consolas, monospace; letter-spacing: 2px; color: #64748b; margin-bottom: 2px; }
      .vx-ad-fixed-side { display: none; }
      @media (min-width: 1200px) {
        .vx-ad-fixed-bottom { height: 66px !important; max-height: 66px !important; min-height: 66px !important; }
        body.vx-has-fixed-ads:not(.vx-fullscreen) { padding-left: 196px !important; padding-right: 196px !important; }
        .vx-ad-fixed-side { position: fixed !important; top: 50% !important; transform: translateY(-50%); width: 176px !important; height: 240px !important; max-height: 240px !important; overflow: hidden !important; z-index: 24; background: rgba(7, 11, 20, 0.9); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 8px; backdrop-filter: blur(8px); }
        .vx-ad-fixed-side.left { left: 10px; }
        .vx-ad-fixed-side.right { right: 10px; }
        body.vx-fullscreen .vx-ad-fixed-side { display: none; }
      }
    `;
    document.head.appendChild(st);
  }

  function createAdIns(styleText, fmt = 'auto') {
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.cssText = styleText;
    ins.setAttribute('data-ad-client', AD_CLIENT);
    ins.setAttribute('data-ad-format', fmt);
    ins.setAttribute('data-full-width-responsive', 'false');
    return ins;
  }

  function pushAds() {
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
  }

  function mountFixedAds(isFullscreen) {
    document.querySelectorAll('.valixis-game-ad-slot').forEach((el) => el.remove());
    document.body.classList.add('vx-has-fixed-ads');
    if (isFullscreen) document.body.classList.add('vx-fullscreen');

    if (!document.getElementById('vxAdBottom')) {
      const bot = document.createElement('div');
      bot.id = 'vxAdBottom';
      bot.className = 'vx-ad-fixed-bottom';
      bot.setAttribute('aria-label', 'Advertisement');
      const tag = document.createElement('span');
      tag.className = 'vx-ad-tag';
      tag.textContent = 'SPONSORED';
      bot.appendChild(tag);
      bot.appendChild(createAdIns('display:block;width:min(728px,100%);height:44px;max-height:44px;overflow:hidden;', 'horizontal'));
      document.body.appendChild(bot);
      pushAds();
    }

    if (!isFullscreen && !document.getElementById('vxAdLeft')) {
      ['left', 'right'].forEach((side) => {
        const box = document.createElement('div');
        box.id = side === 'left' ? 'vxAdLeft' : 'vxAdRight';
        box.className = `vx-ad-fixed-side ${side}`;
        box.setAttribute('aria-label', 'Advertisement');
        const tag = document.createElement('span');
        tag.className = 'vx-ad-tag';
        tag.textContent = 'SPONSORED';
        box.appendChild(tag);
        box.appendChild(createAdIns('display:block;width:160px;height:200px;max-height:200px;overflow:hidden;', 'rectangle'));
        document.body.appendChild(box);
        pushAds();
      });
    }
  }

  function mountKidGuide(cfg) {
    if (cfg.fullscreen || document.getElementById('vxGuideCard')) return;
    const guide = document.createElement('section');
    guide.id = 'vxGuideCard';
    guide.className = 'vx-guide-card';
    const steps = (cfg.rules || []).map((r) => `<li>${r}</li>`).join('');
    guide.innerHTML = `
      <h3>HOW TO PLAY — ${cfg.title || 'GAME GUIDE'}</h3>
      <p>${cfg.about || ''}</p>
      ${steps ? `<ol>${steps}</ol>` : ''}
      <div class="vx-guide-meta">
        ${cfg.controls ? `<span><b>Controls:</b> ${cfg.controls}</span>` : ''}
        ${cfg.tips ? `<span><b>Pro Tip:</b> ${cfg.tips}</span>` : ''}
      </div>
    `;
    const main = document.querySelector('main') || document.querySelector('.layout');
    if (main && main.parentNode) main.parentNode.insertBefore(guide, main.nextSibling);
    else document.body.appendChild(guide);
  }

  function mountControlsAndModal(cfg) {
    const infoBtn = document.createElement('button');
    infoBtn.type = 'button';
    infoBtn.className = 'vx-icon-btn';
    infoBtn.id = 'vxInfoBtn';
    infoBtn.title = 'Tutorial & Rules';
    infoBtn.innerHTML = '<span>ⓘ</span><span class="vx-btn-label">INFO</span>';

    const sfxBtn = document.createElement('button');
    sfxBtn.type = 'button';
    sfxBtn.className = 'vx-icon-btn' + (sfxOn ? '' : ' off');
    sfxBtn.title = 'Toggle Sound Effects';
    sfxBtn.innerHTML = `<span>${sfxOn ? '🔊' : '🔇'}</span><span class="vx-btn-label">SFX</span>`;

    const bgmBtn = document.createElement('button');
    bgmBtn.type = 'button';
    bgmBtn.className = 'vx-icon-btn' + (bgmOn ? '' : ' off');
    bgmBtn.title = 'Toggle Background Music';
    bgmBtn.innerHTML = `<span>♪</span><span class="vx-btn-label">${bgmOn ? 'MUSIC' : 'MUTE'}</span>`;

    sfxBtn.onclick = () => {
      const on = ValixisAudio.toggleSfx();
      sfxBtn.classList.toggle('off', !on);
      sfxBtn.innerHTML = `<span>${on ? '🔊' : '🔇'}</span><span class="vx-btn-label">SFX</span>`;
    };
    bgmBtn.onclick = () => {
      const on = ValixisAudio.toggleBgm();
      bgmBtn.classList.toggle('off', !on);
      bgmBtn.innerHTML = `<span>♪</span><span class="vx-btn-label">${on ? 'MUSIC' : 'MUTE'}</span>`;
    };

    const wrap = document.createElement('div');
    wrap.className = 'vx-shell-controls';
    wrap.appendChild(infoBtn);
    wrap.appendChild(sfxBtn);
    wrap.appendChild(bgmBtn);

    const topbar = document.querySelector('.topbar');
    const hud = document.querySelector('.hud');
    if (topbar) topbar.appendChild(wrap);
    else if (hud) hud.appendChild(wrap);
    else {
      wrap.style.cssText = 'position:fixed;top:10px;right:10px;z-index:50;';
      document.body.appendChild(wrap);
    }

    const modal = document.createElement('div');
    modal.className = 'vx-info-backdrop hidden';
    modal.id = 'vxInfoModal';
    const rulesHtml = (cfg.rules || []).map((r) => `<li>${r}</li>`).join('');
    modal.innerHTML = `
      <div class="vx-info-card" role="dialog" aria-modal="true" aria-label="${cfg.title || 'How to Play'}">
        <div class="vx-info-head">
          <h2>${cfg.title || 'How to Play'}</h2>
          <button type="button" class="vx-info-close" id="vxInfoClose" aria-label="Close">✕</button>
        </div>
        <div class="vx-info-sec">
          <h3>HOW THIS GAME WORKS</h3>
          <p>${cfg.about || ''}</p>
        </div>
        ${rulesHtml ? `<div class="vx-info-sec"><h3>STEP-BY-STEP RULES</h3><ol>${rulesHtml}</ol></div>` : ''}
        ${cfg.controls ? `<div class="vx-info-sec"><h3>CONTROLS</h3><p>${cfg.controls}</p></div>` : ''}
        ${cfg.tips ? `<div class="vx-info-sec"><h3>PRO TIP</h3><p>${cfg.tips}</p></div>` : ''}
        <button type="button" class="vx-info-play" id="vxInfoPlay">GOT IT — PLAY!</button>
      </div>
    `;
    document.body.appendChild(modal);

    const openModal = () => { modal.classList.remove('hidden'); ValixisAudio.play('click'); };
    const closeModal = () => {
      modal.classList.add('hidden');
      ValixisAudio.unlock();
      ValixisAudio.play('click');
    };
    infoBtn.onclick = openModal;
    modal.querySelector('#vxInfoClose').onclick = closeModal;
    modal.querySelector('#vxInfoPlay').onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };

    // Auto-display tutorial popup on game open (unless explicitly disabled)
    if (cfg.autoShowRules !== false) {
      modal.classList.remove('hidden');
    }
  }

  window.ValixisShell = {
    init(cfg = {}) {
      activeTheme = cfg.musicTheme || GAME_THEMES[cfg.gameId] || 'board';
      injectStyles();
      mountFixedAds(!!cfg.fullscreen);
      mountKidGuide(cfg);
      mountControlsAndModal(cfg);
      const unlockOnce = () => {
        ValixisAudio.unlock();
        window.removeEventListener('pointerdown', unlockOnce);
        window.removeEventListener('keydown', unlockOnce);
      };
      window.addEventListener('pointerdown', unlockOnce, { passive: true });
      window.addEventListener('keydown', unlockOnce, { passive: true });
    }
  };
})();
