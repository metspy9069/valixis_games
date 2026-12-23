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

  try {
    const s = localStorage.getItem(KEY_SFX);
    const b = localStorage.getItem(KEY_BGM);
    if (s !== null) sfxOn = s === '1';
    if (b !== null) bgmOn = b === '1';
  } catch (e) {}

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

  const BGM_NOTES = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 349.23, 440.0, 349.23, 261.63, 329.63];
  function startBgm() {
    if (!bgmOn || bgmTimer) return;
    const c = ensureCtx();
    if (!c) return;
    bgmTimer = setInterval(() => {
      if (!bgmOn || document.hidden) return;
      const c2 = ensureCtx();
      if (!c2 || c2.state !== 'running') return;
      try {
        const f = BGM_NOTES[bgmStep % BGM_NOTES.length];
        bgmStep++;
        const o = c2.createOscillator();
        const g = c2.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * 0.5, c2.currentTime);
        g.gain.setValueAtTime(0.0001, c2.currentTime);
        g.gain.linearRampToValueAtTime(0.022, c2.currentTime + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, c2.currentTime + 0.42);
        o.connect(g);
        g.connect(c2.destination);
        o.start();
        o.stop(c2.currentTime + 0.44);
      } catch (e) {}
    }, 460);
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
        case 'click': tone(540, 0.05, 'triangle', 0.06); break;
        case 'move': tone(320, 0.06, 'sine', 0.08, 0, 420); break;
        case 'drop': tone(240, 0.11, 'triangle', 0.09, 0, 140); break;
        case 'flip': tone(420, 0.08, 'sine', 0.07, 0, 620); break;
        case 'merge': tone(440, 0.08, 'triangle', 0.09); tone(660, 0.11, 'triangle', 0.08, 0.05); break;
        case 'capture': tone(210, 0.14, 'sawtooth', 0.08, 0, 110); break;
        case 'dice': tone(380 + Math.random() * 180, 0.04, 'square', 0.04); break;
        case 'step': tone(480, 0.045, 'sine', 0.055); break;
        case 'ladder':
          [440, 554, 659, 880].forEach((f, i) => tone(f, 0.11, 'triangle', 0.08, i * 0.07));
          break;
        case 'viper':
          tone(520, 0.35, 'sawtooth', 0.07, 0, 140);
          break;
        case 'jump': tone(300, 0.12, 'triangle', 0.09, 0, 620); break;
        case 'collect': tone(740, 0.07, 'sine', 0.08); tone(980, 0.1, 'sine', 0.07, 0.05); break;
        case 'hit': tone(140, 0.22, 'sawtooth', 0.11, 0, 60); break;
        case 'win':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.18, 'triangle', 0.1, i * 0.09));
          break;
        case 'lose':
          [340, 280, 220, 160].forEach((f, i) => tone(f, 0.18, 'sawtooth', 0.08, i * 0.1));
          break;
        default: tone(440, 0.06, 'triangle', 0.06);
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
      .vx-icon-btn.off { opacity: 0.55; }
      @media (max-width: 600px) { .vx-btn-label { display: none; } .vx-icon-btn { padding: 0 8px; } }
      .vx-info-backdrop { position: fixed; inset: 0; background: rgba(4,8,18,0.82); backdrop-filter: blur(8px); z-index: 90; display: flex; align-items: center; justify-content: center; padding: 16px; }
      .vx-info-backdrop.hidden { display: none; }
      .vx-info-card { width: min(460px, 95vw); max-height: 84dvh; overflow-y: auto; background: #0d1628; border: 1px solid rgba(56,189,248,0.4); border-radius: 16px; padding: 22px 20px; color: #f1f5f9; box-shadow: 0 24px 64px rgba(0,0,0,0.7); text-align: left; }
      .vx-info-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; gap: 10px; }
      .vx-info-head h2 { font: 900 20px/1.2 system-ui, sans-serif; color: #38bdf8; letter-spacing: 0.5px; }
      .vx-info-close { cursor: pointer; width: 32px; height: 32px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.18); background: rgba(255,255,255,0.06); color: #f8fafc; font: 800 14px/1 sans-serif; }
      .vx-info-sec { margin-bottom: 12px; }
      .vx-info-sec h3 { font: 800 10px/1 ui-monospace, monospace; letter-spacing: 1.6px; color: #fbbf24; margin-bottom: 6px; text-transform: uppercase; }
      .vx-info-sec p, .vx-info-sec li { font-size: 13px; line-height: 1.5; color: #cbd5e1; }
      .vx-info-sec ul { padding-left: 18px; display: grid; gap: 4px; }
      .vx-info-play { cursor: pointer; width: 100%; margin-top: 8px; border: none; border-radius: 10px; padding: 12px 18px; font: 800 12px/1 ui-monospace, monospace; letter-spacing: 1.4px; background: linear-gradient(90deg, #38bdf8, #4ade80); color: #05101b; }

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
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) {}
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

  function mountControlsAndModal(cfg) {
    const infoBtn = document.createElement('button');
    infoBtn.type = 'button';
    infoBtn.className = 'vx-icon-btn';
    infoBtn.id = 'vxInfoBtn';
    infoBtn.title = 'Game Rules & Info';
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
    if (topbar) {
      topbar.appendChild(wrap);
    } else if (hud) {
      hud.appendChild(wrap);
    } else {
      wrap.style.cssText = 'position:fixed;top:10px;right:10px;z-index:50;';
      document.body.appendChild(wrap);
    }

    const modal = document.createElement('div');
    modal.className = 'vx-info-backdrop hidden';
    modal.id = 'vxInfoModal';
    const rulesHtml = (cfg.rules || []).map((r) => `<li>${r}</li>`).join('');
    modal.innerHTML = `
      <div class="vx-info-card" role="dialog" aria-modal="true" aria-label="${cfg.title || 'Game Info'}">
        <div class="vx-info-head">
          <h2>${cfg.title || 'Game Info'}</h2>
          <button type="button" class="vx-info-close" id="vxInfoClose" aria-label="Close">✕</button>
        </div>
        <div class="vx-info-sec">
          <h3>ABOUT</h3>
          <p>${cfg.about || ''}</p>
        </div>
        ${rulesHtml ? `<div class="vx-info-sec"><h3>RULES</h3><ul>${rulesHtml}</ul></div>` : ''}
        ${cfg.controls ? `<div class="vx-info-sec"><h3>CONTROLS</h3><p>${cfg.controls}</p></div>` : ''}
        ${cfg.tips ? `<div class="vx-info-sec"><h3>PRO TIP</h3><p>${cfg.tips}</p></div>` : ''}
        <button type="button" class="vx-info-play" id="vxInfoPlay">GOT IT — PLAY!</button>
      </div>
    `;
    document.body.appendChild(modal);

    const openModal = () => { modal.classList.remove('hidden'); ValixisAudio.play('click'); };
    const closeModal = () => { modal.classList.add('hidden'); ValixisAudio.play('click'); };
    infoBtn.onclick = openModal;
    modal.querySelector('#vxInfoClose').onclick = closeModal;
    modal.querySelector('#vxInfoPlay').onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };

    if (cfg.autoShowRules) {
      try {
        const seenKey = 'vx_seen_rules_' + (cfg.gameId || 'game');
        if (!sessionStorage.getItem(seenKey)) {
          modal.classList.remove('hidden');
          sessionStorage.setItem(seenKey, '1');
        }
      } catch (e) {}
    }
  }

  window.ValixisShell = {
    init(cfg = {}) {
      injectStyles();
      mountFixedAds(!!cfg.fullscreen);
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
