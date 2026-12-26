// Road Riot 3D - Zero-Dependency Viral Share Card Generator (PNG + Web Share API)

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildSocialShareCopy({
  distance = 0,
  score = 0,
  topSpeed = 0,
  carName = 'Valixis Apex GT',
  mode = 'ENDLESS',
  shareUrl = 'https://games.valixis.tech/road-riot/'
} = {}) {
  const dist = Math.max(0, Math.floor(Number(distance) || 0)).toLocaleString();
  const spd = Math.max(0, Math.round(Number(topSpeed) || 0));
  const scr = Math.max(0, Math.floor(Number(score) || 0)).toLocaleString();
  return `I just hit ${spd} KM/H and ${dist}m (Score: ${scr}) in Road Riot 3D driving the ${carName} [${mode}]! Think you can beat my run? Free in your browser, zero download: ${shareUrl}`;
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || !src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function generateRaceCardBlob({
  distance = 0,
  score = 0,
  topSpeed = 0,
  nearMisses = 0,
  rankTitle = 'HIGHWAY OUTLAW',
  rankColor = '#00d9ff',
  driverName = 'RIVAL',
  carName = 'VALIXIS APEX GT',
  biome = 'MIDNIGHT',
  mode = 'ENDLESS',
  previewSrc = ''
} = {}) {
  if (typeof document === 'undefined') return null;

  const W = 1080;
  const H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Dark Cyberpunk Gradient Backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#04070f');
  bg.addColorStop(0.55, '#0b1428');
  bg.addColorStop(1, '#1a0a24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle Perspective Grid Lines
  ctx.strokeStyle = 'rgba(0, 217, 255, 0.08)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= W; x += 90) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 90) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Neon Top & Bottom Accent Bars
  const accent = ctx.createLinearGradient(0, 0, W, 0);
  accent.addColorStop(0, '#00f0ff');
  accent.addColorStop(0.5, '#00ff88');
  accent.addColorStop(1, '#ff2a85');
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 10);
  ctx.fillRect(0, H - 10, W, 10);

  // Radial Glow Behind Car
  const glow = ctx.createRadialGradient(W / 2, 430, 30, W / 2, 430, 340);
  glow.addColorStop(0, 'rgba(0, 217, 255, 0.28)');
  glow.addColorStop(1, 'rgba(0, 217, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 120, W, 620);

  // Brand Header
  ctx.fillStyle = '#00f0ff';
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('VALIXIS GAMES', 72, 92);

  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'right';
  ctx.fillText(`${String(mode).toUpperCase()} • ${String(biome).toUpperCase()}`, W - 72, 92);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px "Barlow Semi Condensed", "Arial Black", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ROAD RIOT 3D', 72, 178);

  // Car Preview Render
  const carImg = await loadImage(previewSrc);
  if (carImg) {
    const scale = Math.min(680 / carImg.width, 300 / carImg.height);
    const dw = carImg.width * scale;
    const dh = carImg.height * scale;
    ctx.drawImage(carImg, (W - dw) / 2, 245 + (300 - dh) / 2, dw, dh);
  }

  // Driver + Vehicle Nameplate
  ctx.textAlign = 'center';
  ctx.fillStyle = rankColor || '#00f0ff';
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.fillText(`${String(driverName).toUpperCase()}  •  ${String(rankTitle).toUpperCase()}`, W / 2, 578);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 38px "Barlow Semi Condensed", sans-serif';
  ctx.fillText(String(carName).toUpperCase(), W / 2, 628);

  // Stats Grid (4 cards)
  const stats = [
    { label: 'DISTANCE', value: `${Math.floor(Number(distance) || 0).toLocaleString()}m`, color: '#00f0ff' },
    { label: 'TOP SPEED', value: `${Math.round(Number(topSpeed) || 0)} KM/H`, color: '#00ff88' },
    { label: 'SCORE', value: `${Math.floor(Number(score) || 0).toLocaleString()}`, color: '#ffb800' },
    { label: 'NEAR MISSES', value: `${Math.floor(Number(nearMisses) || 0)}`, color: '#ff2a85' }
  ];
  const cardW = 446;
  const cardH = 128;
  const gap = 36;
  const startX = (W - (cardW * 2 + gap)) / 2;
  const startY = 668;

  stats.forEach((st, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = startX + col * (cardW + gap);
    const y = startY + row * (cardH + 24);
    drawRoundedRect(ctx, x, y, cardW, cardH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.fillText(st.label, x + 28, y + 44);

    ctx.fillStyle = st.color;
    ctx.font = '900 50px "Barlow Semi Condensed", "Arial Black", sans-serif';
    ctx.fillText(st.value, x + 28, y + 100);
  });

  // Footer CTA
  drawRoundedRect(ctx, startX, 964, cardW * 2 + gap, 70, 16);
  ctx.fillStyle = 'rgba(0, 217, 255, 0.14)';
  ctx.fill();
  ctx.strokeStyle = '#00d9ff';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.fillText('BEAT MY RUN FREE  →  GAMES.VALIXIS.TECH/ROAD-RIOT', W / 2, 1009);

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export async function shareOrDownloadRaceCard(data, shareUrl) {
  const blob = await generateRaceCardBlob(data);
  if (!blob) return { method: 'failed' };

  const text = buildSocialShareCopy({
    distance: data.distance,
    score: data.score,
    topSpeed: data.topSpeed,
    carName: data.carName,
    mode: data.mode,
    shareUrl
  });

  const file = typeof File !== 'undefined'
    ? new File([blob], 'road-riot-score.png', { type: 'image/png' })
    : null;

  if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({
        title: 'Road Riot 3D — Beat My Run!',
        text,
        url: shareUrl,
        files: [file]
      });
      return { method: 'native_share' };
    } catch (e) {
      if (e && e.name === 'AbortError') return { method: 'cancelled' };
    }
  }

  // Fallback: download PNG + copy challenge link
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = 'road-riot-score.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(shareUrl);
    }
  } catch (e) {}
  return { method: 'download' };
}
