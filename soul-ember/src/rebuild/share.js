// Viral sharing & seeded challenge link helpers for Soul Ember — The Last Light.
// Pure URL helpers work in Node tests without DOM; canvas rendering runs in browser.

export const PUBLIC_GAME_URL = "https://games.valixis.tech/soul-ember/";

const HERO_IDS = new Set([
  "cinder",
  "grave",
  "thorn",
  "frost",
  "bone",
  "storm",
  "plague",
  "bell",
]);

const MODIFIER_IDS = new Set([
  "balanced",
  "swarm",
  "glassEmber",
  "colosseumOfBone",
  "turboDescent",
  "darknessDescends",
]);

export function buildChallengeUrl(
  { hero = "cinder", seed = 1, modifier = "balanced", targetWave = 1, targetScore = 0 } = {},
  baseUrl = PUBLIC_GAME_URL,
) {
  const safeHero = HERO_IDS.has(hero) ? hero : "cinder";
  const safeMod = MODIFIER_IDS.has(modifier) ? modifier : "balanced";
  const safeSeed = Math.max(1, (Number(seed) >>> 0) || 1);
  const url = new URL(baseUrl);
  url.searchParams.set("seed", String(safeSeed));
  url.searchParams.set("hero", safeHero);
  if (safeMod !== "balanced") url.searchParams.set("mod", safeMod);
  if (targetWave > 1) url.searchParams.set("wave", String(Math.floor(targetWave)));
  if (targetScore > 0) url.searchParams.set("beat", String(Math.floor(targetScore)));
  return url.toString();
}

export function parseChallengeParams(search = "") {
  const raw = typeof search === "string" ? search : "";
  if (!raw) return null;
  const params = new URLSearchParams(raw.startsWith("?") ? raw : `?${raw}`);
  const seedRaw = params.get("seed");
  if (!seedRaw) return null;
  const parsedSeed = Number(seedRaw);
  if (!Number.isFinite(parsedSeed) || parsedSeed <= 0) return null;
  const seed = Math.max(1, parsedSeed >>> 0);
  const heroParam = params.get("hero") || "cinder";
  const hero = HERO_IDS.has(heroParam) ? heroParam : "cinder";
  const modParam = params.get("mod") || "balanced";
  const modifier = MODIFIER_IDS.has(modParam) ? modParam : "balanced";
  const waveRaw = Number(params.get("wave") || 0);
  const targetWave = Number.isFinite(waveRaw) && waveRaw > 1 ? Math.floor(waveRaw) : 0;
  const beatRaw = Number(params.get("beat") || 0);
  const targetScore = Number.isFinite(beatRaw) && beatRaw > 0 ? Math.floor(beatRaw) : 0;
  return { seed, hero, modifier, targetWave, targetScore };
}

export function buildShareText(stats = {}) {
  const heroName = stats.heroName || "Cinder Witch";
  const world = stats.worldNumber || 1;
  const wave = stats.globalWave || 1;
  const score = Math.round(Number(stats.score) || 0).toLocaleString();
  const kills = Math.round(Number(stats.kills) || 0);
  const url = buildChallengeUrl({
    hero: stats.hero || "cinder",
    seed: stats.seed || 1,
    modifier: stats.modifier || "balanced",
    targetWave: wave,
    targetScore: Math.round(Number(stats.score) || 0),
  });
  return {
    title: "Soul Ember — The Last Light",
    text: `I reached World ${world} (Wave ${wave}) with ${heroName} in Soul Ember — ${kills} slain, ${score} score. Beat my seed!`,
    url,
  };
}

export function renderShareCardCanvas(stats = {}) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Deep obsidian-emerald dark fantasy backdrop
  const bg = ctx.createLinearGradient(0, 0, 1200, 630);
  bg.addColorStop(0, "#0b110e");
  bg.addColorStop(0.55, "#151f19");
  bg.addColorStop(1, "#0d0a12");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 630);

  // Subtle amber ember glow on the right
  const glow = ctx.createRadialGradient(930, 315, 24, 930, 315, 360);
  glow.addColorStop(0, "rgba(212, 175, 55, 0.24)");
  glow.addColorStop(0.5, "rgba(203, 112, 75, 0.10)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 630);

  // Gilded double border frame
  ctx.strokeStyle = "#b39869";
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, 1136, 566);
  ctx.strokeStyle = "rgba(212, 175, 55, 0.28)";
  ctx.lineWidth = 1;
  ctx.strokeRect(46, 46, 1108, 538);

  // Eyebrow & title
  ctx.fillStyle = "#b9aa7f";
  ctx.font = '600 18px "Cinzel", Georgia, serif';
  ctx.fillText("VALIXIS GAMES  /  EXPEDITION RECORD", 84, 112);

  ctx.fillStyle = "#f2ead4";
  ctx.font = '700 58px "Cinzel", Georgia, serif';
  ctx.fillText("SOUL EMBER", 84, 184);

  ctx.fillStyle = "#d4af37";
  ctx.font = '600 22px "Cinzel", Georgia, serif';
  ctx.fillText("THE LAST LIGHT  ·  BEAT MY SEED", 84, 224);

  // Divider
  ctx.fillStyle = "#b39869";
  ctx.fillRect(84, 250, 140, 2);

  // Hero & Outcome line
  const status = stats.victory ? "SANCTUARY CONQUERED" : "EXPEDITION COMPLETE";
  ctx.fillStyle = stats.victory ? "#86efac" : "#f5c842";
  ctx.font = '700 20px "Inter", system-ui, sans-serif';
  ctx.fillText(status, 84, 298);

  ctx.fillStyle = "#ede5cf";
  ctx.font = '700 38px "Cinzel", Georgia, serif';
  ctx.fillText(`${stats.heroName || "Cinder Witch"}`, 84, 348);

  ctx.fillStyle = "#b4b9a6";
  ctx.font = '500 22px "Inter", system-ui, sans-serif';
  ctx.fillText(
    `${stats.worldName || "Ashen Cathedral"}  ·  World ${stats.worldNumber || 1}  ·  Wave ${stats.globalWave || 1}`,
    84,
    386,
  );

  // Stat blocks
  const blocks = [
    ["SCORE", Math.round(Number(stats.score) || 0).toLocaleString()],
    ["SLAIN", String(Math.round(Number(stats.kills) || 0))],
    ["GUARDIANS", String(Math.round(Number(stats.bossKills) || 0))],
    ["SEED", `#${Math.max(1, (Number(stats.seed) >>> 0) || 1)}`],
  ];
  let bx = 84;
  for (const [label, value] of blocks) {
    ctx.fillStyle = "rgba(18, 28, 23, 0.92)";
    ctx.fillRect(bx, 430, 240, 100);
    ctx.strokeStyle = "rgba(212, 175, 55, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, 430, 240, 100);

    ctx.fillStyle = "#b3a57c";
    ctx.font = '600 13px "Cinzel", Georgia, serif';
    ctx.fillText(label, bx + 20, 464);

    ctx.fillStyle = "#f8e8b8";
    ctx.font = '700 30px "Cinzel", Georgia, serif';
    ctx.fillText(value, bx + 20, 506);
    bx += 260;
  }

  // Right decorative sigil circle
  ctx.save();
  ctx.translate(990, 225);
  ctx.strokeStyle = "rgba(212, 175, 55, 0.42)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 112, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(203, 112, 75, 0.35)";
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = "rgba(212, 175, 55, 0.32)";
  ctx.strokeRect(-56, -56, 112, 112);
  ctx.restore();

  ctx.fillStyle = "#d4af37";
  ctx.font = '600 18px "Inter", system-ui, sans-serif';
  ctx.fillText("games.valixis.tech/soul-ember/", 84, 572);
  return canvas;
}

export async function downloadShareCard(stats) {
  const canvas = renderShareCardCanvas(stats);
  if (!canvas) return false;
  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.download = `soul-ember-wave-${stats.globalWave || 1}.png`;
  link.href = dataUrl;
  link.click();
  return true;
}

export async function shareRun(stats) {
  const payload = buildShareText(stats);
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      await navigator.share(payload);
      return { ok: true, method: "native", url: payload.url };
    }
  } catch (err) {
    if (err?.name === "AbortError") return { ok: false, method: "cancelled", url: payload.url };
  }
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${payload.text} ${payload.url}`);
      return { ok: true, method: "clipboard", url: payload.url };
    }
  } catch {}
  return { ok: false, method: "fallback", url: payload.url, text: `${payload.text} ${payload.url}` };
}

export async function copyChallengeLink(stats) {
  const url = buildChallengeUrl({
    hero: stats.hero || "cinder",
    seed: stats.seed || 1,
    modifier: stats.modifier || "balanced",
    targetWave: stats.globalWave || 1,
    targetScore: Math.round(Number(stats.score) || 0),
  });
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return { ok: true, url };
    }
  } catch {}
  return { ok: false, url };
}
