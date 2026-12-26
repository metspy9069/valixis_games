(() => {
  if (window.ValixisShell) return;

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
      .vx-shell-controls { display: inline-flex; align-items: center; gap: 6px; pointer-events: auto; }
      .vx-icon-btn { cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 32px; min-width: 32px; padding: 0 9px; border-radius: 8px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.18); color: #e2e8f0; font: 800 11px/1 ui-monospace, Consolas, monospace; touch-action: manipulation; transition: border-color .15s, background .15s; }
      .vx-icon-btn:hover { border-color: #38bdf8; background: rgba(56,189,248,0.16); color: #fff; }
      .vx-icon-btn.off { opacity: 0.52; }
      @media (max-width: 600px) { .vx-btn-label { display: none; } .vx-icon-btn { padding: 0 8px; } }
      .vx-info-backdrop { position: fixed; inset: 0; background: rgba(4,8,18,0.84); backdrop-filter: blur(8px); z-index: 95; display: flex; align-items: center; justify-content: center; padding: 16px; }
      .vx-info-backdrop.hidden { display: none; }
      .vx-info-card { width: min(460px, 95vw); max-height: 84dvh; overflow-y: auto; background: #0d1628; border: 1px solid rgba(56,189,248,0.45); border-radius: 16px; padding: 24px 22px; color: #f1f5f9; box-shadow: 0 24px 64px rgba(0,0,0,0.75); text-align: left; }
      .vx-info-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; gap: 10px; }
      .vx-info-head h2 { font: 900 22px/1.2 system-ui, sans-serif; color: #38bdf8; letter-spacing: 0.4px; }
      .vx-info-close { cursor: pointer; width: 34px; height: 34px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.08); color: #f8fafc; font: 800 15px/1 sans-serif; flex-shrink: 0; }
      .vx-info-sec { margin-bottom: 14px; }
      .vx-info-sec h3 { font: 800 11px/1 ui-monospace, monospace; letter-spacing: 1.4px; color: #fbbf24; margin-bottom: 7px; text-transform: uppercase; }
      .vx-info-sec p, .vx-info-sec li { font-size: 14.5px; line-height: 1.6; color: #e2e8f0; }
      .vx-info-sec ol, .vx-info-sec ul { padding-left: 20px; display: grid; gap: 6px; }
      .vx-info-play { cursor: pointer; width: 100%; margin-top: 8px; border: none; border-radius: 10px; padding: 14px 18px; font: 800 13px/1 ui-monospace, monospace; letter-spacing: 1.4px; background: linear-gradient(90deg, #38bdf8, #4ade80); color: #05101b; }

      .vx-res-backdrop { position: fixed; inset: 0; background: rgba(4,8,18,0.86); backdrop-filter: blur(8px); z-index: 98; display: flex; align-items: center; justify-content: center; padding: 16px; }
      .vx-res-backdrop.hidden { display: none; }
      .vx-res-card { width: min(420px, 94vw); background: #0d1628; border: 2px solid rgba(74,222,128,0.55); border-radius: 18px; padding: 26px 22px 22px; color: #f8fafc; text-align: center; box-shadow: 0 24px 64px rgba(0,0,0,0.8); animation: vxPop .2s ease-out; }
      .vx-res-card.lose { border-color: rgba(251,113,133,0.6); }
      @keyframes vxPop { from { opacity: 0; transform: scale(0.92) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }
      .vx-res-badge { width: 54px; height: 54px; border-radius: 14px; margin: 0 auto 12px; display: grid; place-items: center; background: rgba(74,222,128,0.14); border: 1px solid rgba(74,222,128,0.45); color: #4ade80; }
      .vx-res-card.lose .vx-res-badge { background: rgba(251,113,133,0.14); border-color: rgba(251,113,133,0.45); color: #fb7185; }
      .vx-res-title { font: 900 22px/1.2 system-ui, sans-serif; letter-spacing: 0.5px; color: #4ade80; margin-bottom: 6px; }
      .vx-res-card.lose .vx-res-title { color: #fb7185; }
      .vx-res-sub { font-size: 14px; line-height: 1.5; color: #cbd5e1; margin-bottom: 16px; }
      .vx-res-stats { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-bottom: 18px; }
      .vx-res-stat { padding: 8px 12px; border-radius: 10px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); font: 800 11px/1.2 ui-monospace, monospace; color: #94a3b8; }
      .vx-res-stat b { display: block; font-size: 15px; color: #f8fafc; margin-top: 3px; }
      .vx-res-actions { display: grid; gap: 8px; }
      .vx-res-btn { cursor: pointer; width: 100%; border: none; border-radius: 10px; padding: 13px 16px; font: 800 12px/1 ui-monospace, monospace; letter-spacing: 1.3px; background: linear-gradient(90deg, #4ade80, #38bdf8); color: #05101b; }
      .vx-res-card.lose .vx-res-btn { background: linear-gradient(90deg, #fb7185, #f59e0b); color: #0c060c; }
      .vx-res-sec-btn { cursor: pointer; width: 100%; border: 1px solid rgba(255,255,255,0.18); border-radius: 10px; padding: 11px 16px; font: 800 11px/1 ui-monospace, monospace; letter-spacing: 1.1px; background: rgba(255,255,255,0.06); color: #e2e8f0; }

      .vx-setup-sec { margin-bottom: 14px; text-align: left; }
      .vx-setup-sec h3 { font: 800 10px/1 ui-monospace, monospace; letter-spacing: 1.5px; color: #fbbf24; margin-bottom: 8px; text-transform: uppercase; }
      .vx-setup-row { display: flex; gap: 6px; flex-wrap: wrap; }
      .vx-opt-btn { flex: 1; min-width: 72px; cursor: pointer; border: 1px solid rgba(255,255,255,0.18); border-radius: 10px; padding: 10px 8px; font: 800 11px/1.2 ui-monospace, monospace; background: rgba(255,255,255,0.05); color: #cbd5e1; transition: all .15s; text-align: center; }
      .vx-opt-btn.active { border-color: #38bdf8; background: rgba(56,189,248,0.18); color: #fff; box-shadow: 0 0 14px rgba(56,189,248,0.22); }
      .vx-die { display: inline-grid; place-items: center; border-radius: 14px; background: linear-gradient(145deg, #ffffff, #e2e8f0); box-shadow: 0 6px 16px rgba(0,0,0,0.45), inset 0 -3px 0 rgba(15,23,42,0.18); border: 2px solid rgba(255,255,255,0.9); transition: transform .15s; user-select: none; }
      .vx-die.rolling { animation: vxDieRoll .38s ease-in-out infinite; }
      @keyframes vxDieRoll { 0% { transform: rotate(0deg) scale(1); } 25% { transform: rotate(-12deg) scale(1.08); } 50% { transform: rotate(10deg) scale(0.95); } 75% { transform: rotate(-6deg) scale(1.05); } 100% { transform: rotate(0deg) scale(1); } }

      .vx-guide-card { max-width: 760px; width: calc(100% - 24px); margin: 18px auto 14px; background: rgba(13, 22, 40, 0.9); border: 1px solid rgba(56, 189, 248, 0.22); border-radius: 14px; padding: 16px 18px; text-align: left; color: #e2e8f0; }
      .vx-guide-card h3 { font: 800 11px/1 ui-monospace, monospace; letter-spacing: 1.8px; color: #fbbf24; margin-bottom: 8px; }
      .vx-guide-card p { font-size: 13px; color: #cbd5e1; line-height: 1.5; margin-bottom: 8px; }
      .vx-guide-card ol { padding-left: 18px; font-size: 13px; color: #cbd5e1; line-height: 1.55; display: grid; gap: 4px; margin-bottom: 10px; }
      .vx-guide-meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; color: #94a3b8; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 8px; }
      .vx-guide-meta b { color: #38bdf8; }
    `;
    document.head.appendChild(st);
  }

  function mountKidGuide(cfg) {
    return;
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
          <h3>WHAT YOU DO</h3>
          <p>${cfg.about || ''}</p>
        </div>
        ${rulesHtml ? `<div class="vx-info-sec"><h3>HOW TO PLAY</h3><ol>${rulesHtml}</ol></div>` : ''}
        ${cfg.controls ? `<div class="vx-info-sec"><h3>CONTROLS</h3><p>${cfg.controls}</p></div>` : ''}
        ${cfg.tips ? `<div class="vx-info-sec"><h3>QUICK TIP</h3><p>${cfg.tips}</p></div>` : ''}
        <button type="button" class="vx-info-play" id="vxInfoPlay">START PLAYING</button>
      </div>
    `;
    document.body.appendChild(modal);

    let firstInfoDismiss = true;
    const openModal = () => { modal.classList.remove('hidden'); ValixisAudio.play('click'); };
    const closeModal = () => {
      modal.classList.add('hidden');
      ValixisAudio.unlock();
      ValixisAudio.play('click');
      if (firstInfoDismiss && cfg.setup) {
        firstInfoDismiss = false;
        openSetupModal(cfg.setup);
      } else {
        firstInfoDismiss = false;
      }
    };
    infoBtn.onclick = openModal;
    modal.querySelector('#vxInfoClose').onclick = closeModal;
    modal.querySelector('#vxInfoPlay').onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };

    if (cfg.setup) {
      const setupBtn = document.createElement('button');
      setupBtn.type = 'button';
      setupBtn.className = 'vx-icon-btn';
      setupBtn.id = 'vxSetupBtn';
      setupBtn.title = 'Players & AI Mode';
      setupBtn.innerHTML = '<span>👥</span><span class="vx-btn-label">SETUP</span>';
      setupBtn.onclick = () => { ValixisAudio.play('click'); openSetupModal(cfg.setup); };
      wrap.insertBefore(setupBtn, infoBtn);
    }

    // Auto-display tutorial popup on game open (unless explicitly disabled)
    if (cfg.autoShowRules !== false) {
      modal.classList.remove('hidden');
    } else if (cfg.setup) {
      openSetupModal(cfg.setup);
    }
  }

  function openSetupModal(setupCfg) {
    injectStyles();
    let modal = document.getElementById('vxSetupModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'vxSetupModal';
      modal.className = 'vx-info-backdrop hidden';
      modal.innerHTML = `
        <div class="vx-info-card" role="dialog" aria-modal="true" aria-label="Match Setup">
          <div class="vx-info-head">
            <h2>MATCH SETUP</h2>
            <button type="button" class="vx-info-close" id="vxSetupClose" aria-label="Close">✕</button>
          </div>
          <div id="vxSetupBody"></div>
          <button type="button" class="vx-info-play" id="vxSetupGo">START MATCH</button>
        </div>
      `;
      document.body.appendChild(modal);
    }
    const minP = setupCfg.minPlayers || 2;
    const maxP = setupCfg.maxPlayers || 2;
    let players = setupCfg.players || setupCfg.defaultPlayers || minP;
    let aiCount = setupCfg.aiCount !== undefined ? setupCfg.aiCount : (setupCfg.defaultAI !== undefined ? setupCfg.defaultAI : 1);
    let aiDiff = setupCfg.aiDiff || 'medium';

    const body = modal.querySelector('#vxSetupBody');
    function drawSetup() {
      if (aiCount >= players) aiCount = Math.max(0, players - 1);
      let html = '';
      if (maxP > minP) {
        html += `<div class="vx-setup-sec"><h3>NUMBER OF PLAYERS</h3><div class="vx-setup-row">`;
        for (let p = minP; p <= maxP; p++) {
          html += `<button type="button" class="vx-opt-btn${players === p ? ' active' : ''}" data-p="${p}">${p} PLAYERS</button>`;
        }
        html += `</div></div>`;
      }
      if (setupCfg.allowAI !== false) {
        html += `<div class="vx-setup-sec"><h3>AI OPPONENTS</h3><div class="vx-setup-row">`;
        for (let a = 0; a < players; a++) {
          const label = a === 0 ? `0 AI (ALL HUMAN)` : `${a} AI`;
          html += `<button type="button" class="vx-opt-btn${aiCount === a ? ' active' : ''}" data-a="${a}">${label}</button>`;
        }
        html += `</div></div>`;
      }
      if (setupCfg.allowAI !== false && aiCount > 0) {
        html += `<div class="vx-setup-sec"><h3>AI DIFFICULTY</h3><div class="vx-setup-row">`;
        [['basic', 'BASIC'], ['medium', 'MEDIUM'], ['hard', 'HARD']].forEach(([k, lbl]) => {
          html += `<button type="button" class="vx-opt-btn${aiDiff === k ? ' active' : ''}" data-d="${k}">${lbl}</button>`;
        });
        html += `</div></div>`;
      }
      body.innerHTML = html;
      body.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => {
        players = Number(b.dataset.p);
        if (aiCount >= players) aiCount = players - 1;
        ValixisAudio.play('click');
        drawSetup();
      });
      body.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => {
        aiCount = Number(b.dataset.a);
        ValixisAudio.play('click');
        drawSetup();
      });
      body.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => {
        aiDiff = b.dataset.d;
        ValixisAudio.play('click');
        drawSetup();
      });
    }
    drawSetup();
    modal.querySelector('#vxSetupClose').onclick = () => modal.classList.add('hidden');
    modal.querySelector('#vxSetupGo').onclick = () => {
      modal.classList.add('hidden');
      ValixisAudio.unlock();
      ValixisAudio.play('click');
      setupCfg.players = players;
      setupCfg.aiCount = aiCount;
      setupCfg.aiDiff = aiDiff;
      if (setupCfg.onStart) setupCfg.onStart({ players, aiCount, aiDiff });
    };
    modal.classList.remove('hidden');
  }

  function ensureResultModal() {
    let modal = document.getElementById('vxResultModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'vxResultModal';
    modal.className = 'vx-res-backdrop hidden';
    modal.innerHTML = `
      <div class="vx-res-card" role="dialog" aria-modal="true" aria-labelledby="vxResTitle">
        <div class="vx-res-badge" id="vxResBadge"></div>
        <h2 class="vx-res-title" id="vxResTitle"></h2>
        <p class="vx-res-sub" id="vxResSub"></p>
        <div class="vx-res-stats" id="vxResStats"></div>
        <div class="vx-res-actions" id="vxResActions"></div>
      </div>
    `;
    document.body.appendChild(modal);
    return modal;
  }

  window.ValixisShell = {
    init(cfg = {}) {
      try { sessionStorage.setItem('valixis_portal_booted', '1'); } catch (e) {}
      activeTheme = cfg.musicTheme || GAME_THEMES[cfg.gameId] || 'board';
      injectStyles();
      mountKidGuide(cfg);
      mountControlsAndModal(cfg);
      const unlockOnce = () => {
        ValixisAudio.unlock();
        window.removeEventListener('pointerdown', unlockOnce);
        window.removeEventListener('keydown', unlockOnce);
      };
      window.addEventListener('pointerdown', unlockOnce, { passive: true });
      window.addEventListener('keydown', unlockOnce, { passive: true });
    },
    showResult(opts = {}) {
      injectStyles();
      const modal = ensureResultModal();
      const card = modal.querySelector('.vx-res-card');
      const won = opts.won !== false;
      card.classList.toggle('lose', !won);
      modal.querySelector('#vxResBadge').innerHTML = won
        ? '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>'
        : '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
      modal.querySelector('#vxResTitle').textContent = opts.title || (won ? 'LEVEL COMPLETE!' : 'GAME OVER');
      modal.querySelector('#vxResSub').textContent = opts.subtitle || '';
      const statsEl = modal.querySelector('#vxResStats');
      statsEl.innerHTML = (opts.stats || []).map((s) => `<div class="vx-res-stat">${s.label}<b>${s.value}</b></div>`).join('');
      const actEl = modal.querySelector('#vxResActions');
      actEl.innerHTML = '';
      if (opts.primaryLabel) {
        const b1 = document.createElement('button');
        b1.type = 'button';
        b1.className = 'vx-res-btn';
        b1.textContent = opts.primaryLabel;
        b1.onclick = () => {
          modal.classList.add('hidden');
          ValixisAudio.play('click');
          if (opts.onPrimary) opts.onPrimary();
        };
        actEl.appendChild(b1);
      }
      if (opts.secondaryLabel) {
        const b2 = document.createElement('button');
        b2.type = 'button';
        b2.className = 'vx-res-sec-btn';
        b2.textContent = opts.secondaryLabel;
        b2.onclick = () => {
          modal.classList.add('hidden');
          ValixisAudio.play('click');
          if (opts.onSecondary) opts.onSecondary();
        };
        actEl.appendChild(b2);
      }
      modal.classList.remove('hidden');
      ValixisAudio.play(won ? 'levelup' : 'lose');
    },
    hideResult() {
      const modal = document.getElementById('vxResultModal');
      if (modal) modal.classList.add('hidden');
    },
    openSetup(setupCfg) {
      openSetupModal(setupCfg);
    },
    dieSVG(val, size = 48, dotColor = '#0f172a') {
      const v = Math.max(1, Math.min(6, Number(val) || 1));
      const coords = {
        1: [[50, 50]],
        2: [[28, 28], [72, 72]],
        3: [[28, 28], [50, 50], [72, 72]],
        4: [[28, 28], [72, 28], [28, 72], [72, 72]],
        5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
        6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]]
      }[v];
      const dots = coords.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="10.5" fill="${dotColor}"/>`).join('');
      return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-label="Die ${v}">${dots}</svg>`;
    }
  };
})();
