// render.js — all canvas drawing for Kitsunebi, the foxfire shrine maze.
//
// The frame is 1280x720: a HUD strip across the top, the maze view on the
// left, and a shrine-map panel on the right whose explored tiles fill in as
// you run. Everything is drawn with canvas paths — no images, no fonts to
// load, no network. The look: a moonlit indigo shrine garden, mossy stone
// walls, vermilion torii gate, gold suzu bells and cyan foxfire.


(function () {
"use strict";
const { TILE, WALL, tileKey, clamp, formatRunTime, smoothstep, tileHash, drawDriftingPetals, drawFireflies } = window.Kitsunebi;
const VIEW_WIDTH = 1280;
const VIEW_HEIGHT = 720;
const HUD_HEIGHT = 66;
const PANEL_X = 1004; // right-hand shrine-map panel starts here
const PLAY_WIDTH = PANEL_X;
const PLAY_HEIGHT = VIEW_HEIGHT - HUD_HEIGHT;

const DEPTH_NAMES = [
  "The Moss Gate",
  "Bamboo Court",
  "Lantern Hollow",
  "The Drowned Steps",
  "Heart of the Shrine",
];

const INK = "#f3e9d2";
const INK_DIM = "#b9c2e0";
const GOLD = "#ffd76a";
const VERMILION = "#e64533";
const FOXFIRE = "#7fe3ff";

/** Rounded-rectangle path helper (older canvas implementations lack one). */
function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

/** Filled rounded panel with a soft border. */
function drawPanel(ctx, x, y, w, h, fill, border = "rgba(243,233,210,0.16)") {
  roundedRectPath(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Draw text with a font shorthand and alignment in one call. */
function drawText(ctx, text, x, y, { font, color = INK, align = "left", baseline = "middle" } = {}) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(text, x, y);
}

/** A small gold suzu bell icon, used in the HUD, map legend and world. */
function drawBellIcon(ctx, x, y, size, { dim = false, glow = false } = {}) {
  ctx.save();
  ctx.translate(x, y);
  if (glow) {
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2.4);
    halo.addColorStop(0, "rgba(255,215,106,0.55)");
    halo.addColorStop(1, "rgba(255,215,106,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, size * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = dim ? 0.28 : 1;
  // Red cord and ribbon.
  ctx.strokeStyle = VERMILION;
  ctx.lineWidth = Math.max(1.6, size * 0.16);
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.25);
  ctx.lineTo(0, -size * 0.55);
  ctx.stroke();
  ctx.fillStyle = VERMILION;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.95);
  ctx.lineTo(-size * 0.55, -size * 1.3);
  ctx.lineTo(-size * 0.42, -size * 0.72);
  ctx.closePath();
  ctx.moveTo(0, -size * 0.95);
  ctx.lineTo(size * 0.55, -size * 1.3);
  ctx.lineTo(size * 0.42, -size * 0.72);
  ctx.closePath();
  ctx.fill();
  // Bell body.
  const body = ctx.createRadialGradient(-size * 0.3, -size * 0.35, size * 0.1, 0, 0, size);
  body.addColorStop(0, "#fff3c4");
  body.addColorStop(0.55, GOLD);
  body.addColorStop(1, "#c98f1d");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(120,72,0,0.55)";
  ctx.lineWidth = 1;
  ctx.stroke();
  // Slit and clapper.
  ctx.strokeStyle = "rgba(90,52,0,0.8)";
  ctx.lineWidth = Math.max(1.2, size * 0.13);
  ctx.beginPath();
  ctx.moveTo(-size * 0.45, size * 0.34);
  ctx.lineTo(size * 0.45, size * 0.34);
  ctx.stroke();
  ctx.fillStyle = "#8a5a00";
  ctx.beginPath();
  ctx.arc(0, size * 0.62, size * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A teal magatama (comma jewel) icon. */
function drawMagatamaIcon(ctx, x, y, size, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const jewel = ctx.createRadialGradient(-size * 0.3, -size * 0.3, size * 0.1, 0, 0, size * 1.1);
  jewel.addColorStop(0, "#c9fff2");
  jewel.addColorStop(0.5, "#2fd4b6");
  jewel.addColorStop(1, "#0e7d6c");
  ctx.fillStyle = jewel;
  ctx.beginPath();
  ctx.arc(0, 0, size, Math.PI * 0.15, Math.PI * 1.55);
  ctx.arc(size * 0.42, size * 0.55, size * 0.52, Math.PI * 1.5, Math.PI * 0.4, true);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(6,40,36,0.85)";
  ctx.beginPath();
  ctx.arc(-size * 0.28, -size * 0.34, size * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A heart icon for the fox's remaining spirit. */
function drawHeartIcon(ctx, x, y, size, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 10, size / 10);
  ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.bezierCurveTo(-11, -2, -7, -10, 0, -4.5);
  ctx.bezierCurveTo(7, -10, 11, -2, 0, 7);
  ctx.closePath();
  ctx.fillStyle = filled ? "#ff5d73" : "rgba(255,93,115,0.18)";
  ctx.fill();
  if (filled) {
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.ellipse(-3.4, -4.4, 2.2, 1.4, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Mini torii icon for the minimap and legend. */
function drawToriiIcon(ctx, x, y, size, color = VERMILION) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.fillRect(-size, -size * 0.95, size * 2, size * 0.34); // top lintel
  ctx.fillRect(-size * 0.78, -size * 0.34, size * 1.56, size * 0.24); // second lintel
  ctx.fillRect(-size * 0.72, -size * 0.7, size * 0.3, size * 1.7); // left pillar
  ctx.fillRect(size * 0.42, -size * 0.7, size * 0.3, size * 1.7); // right pillar
  ctx.restore();
}

/** One mossy stone wall tile with a lit top face and seeded decoration. */
function drawWallTile(ctx, sx, sy, tileX, tileY, depth) {
  const hash = tileHash(tileX, tileY, depth * 7);
  const hashB = tileHash(tileX, tileY, depth * 13 + 3);
  // Stone body.
  const body = ctx.createLinearGradient(sx, sy, sx, sy + TILE);
  body.addColorStop(0, "#2e6b5e");
  body.addColorStop(0.35, "#24584e");
  body.addColorStop(1, "#173d38");
  ctx.fillStyle = body;
  ctx.fillRect(sx, sy, TILE, TILE);
  // Lit top face.
  ctx.fillStyle = hash > 0.5 ? "#3f8a72" : "#37806a";
  ctx.fillRect(sx + 1, sy + 1, TILE - 2, 9);
  ctx.fillStyle = "rgba(190,255,220,0.20)";
  ctx.fillRect(sx + 1, sy + 1, TILE - 2, 2.5);
  // Shadowed foot.
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  ctx.fillRect(sx, sy + TILE - 6, TILE, 6);
  // Stone seams.
  ctx.strokeStyle = "rgba(8,30,28,0.45)";
  ctx.lineWidth = 1;
  ctx.strokeRect(sx + 0.5, sy + 0.5, TILE - 1, TILE - 1);
  ctx.beginPath();
  ctx.moveTo(sx + TILE * (0.3 + hashB * 0.4), sy + 10);
  ctx.lineTo(sx + TILE * (0.3 + hashB * 0.4), sy + TILE - 6);
  ctx.stroke();
  // Moss speckles.
  ctx.fillStyle = "rgba(140,230,170,0.35)";
  for (let i = 0; i < 3; i++) {
    const mx = sx + 6 + tileHash(tileX, tileY, 40 + i) * (TILE - 12);
    const my = sy + 4 + tileHash(tileX, tileY, 60 + i) * 10;
    ctx.beginPath();
    ctx.ellipse(mx, my, 4.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Occasional bamboo shoots rising behind the wall.
  if (hashB > 0.89) {
    for (let i = 0; i < 3; i++) {
      const bx = sx + 9 + i * 12 + hash * 5;
      const tall = 18 + tileHash(tileX, tileY, 80 + i) * 15;
      ctx.strokeStyle = "#4fae7d";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(bx, sy + 8);
      ctx.lineTo(bx + (i - 1) * 3, sy + 8 - tall);
      ctx.stroke();
      ctx.strokeStyle = "rgba(20,70,45,0.8)";
      ctx.lineWidth = 1.4;
      for (let joint = 1; joint <= 2; joint++) {
        const jy = sy + 8 - (tall * joint) / 3;
        ctx.beginPath();
        ctx.moveTo(bx - 2.4, jy);
        ctx.lineTo(bx + 2.4, jy);
        ctx.stroke();
      }
      ctx.fillStyle = "#67c98f";
      ctx.beginPath();
      ctx.ellipse(bx + (i - 1) * 6, sy + 4 - tall, 8, 3, (i - 1) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** One moonlit garden-path floor tile. */
function drawFloorTile(ctx, sx, sy, tileX, tileY, depth) {
  const hash = tileHash(tileX, tileY, depth * 3 + 1);
  const checker = (tileX + tileY) % 2 === 0;
  ctx.fillStyle = checker ? "#232c52" : "#202849";
  ctx.fillRect(sx, sy, TILE, TILE);
  // Flagstone inset.
  ctx.fillStyle = hash > 0.5 ? "rgba(150,170,230,0.10)" : "rgba(120,140,210,0.07)";
  roundedRectPath(ctx, sx + 3, sy + 3, TILE - 6, TILE - 6, 7);
  ctx.fill();
  ctx.strokeStyle = "rgba(10,14,36,0.55)";
  ctx.lineWidth = 1;
  ctx.stroke();
  // Moonlit puddle on some stones.
  if (hash > 0.86) {
    ctx.fillStyle = "rgba(140,200,255,0.20)";
    ctx.beginPath();
    ctx.ellipse(sx + TILE / 2, sy + TILE / 2 + 3, 13, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(220,245,255,0.35)";
    ctx.beginPath();
    ctx.ellipse(sx + TILE / 2 - 4, sy + TILE / 2 + 1.5, 5, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Scattered fallen petals resting on the path.
  if (hash < 0.22) {
    ctx.fillStyle = "rgba(247,184,208,0.5)";
    for (let i = 0; i < 2; i++) {
      const px = sx + 8 + tileHash(tileX, tileY, 90 + i) * (TILE - 16);
      const py = sy + 8 + tileHash(tileX, tileY, 110 + i) * (TILE - 16);
      ctx.beginPath();
      ctx.ellipse(px, py, 3.6, 2.1, hash * 6 + i, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** A stone lantern (tōrō) glowing at the corner of a junction tile. */
function drawStoneLantern(ctx, sx, sy, time, seedPhase) {
  const flicker = 0.85 + 0.15 * Math.sin(time * 7 + seedPhase * 9);
  ctx.save();
  ctx.translate(sx, sy);
  const halo = ctx.createRadialGradient(0, -8, 0, 0, -8, 52);
  halo.addColorStop(0, "rgba(255,190,92," + 0.42 * flicker + ")");
  halo.addColorStop(1, "rgba(255,190,92,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -8, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#5a6480";
  ctx.fillRect(-3, -2, 6, 13); // post
  ctx.fillRect(-8, 10, 16, 4); // base
  ctx.fillStyle = "#6d7898";
  ctx.fillRect(-8, -17, 16, 13); // fire box
  ctx.fillStyle = "rgba(255,205,110," + flicker + ")";
  ctx.fillRect(-4.5, -14, 9, 7); // lit window
  ctx.fillStyle = "#7c87a8";
  ctx.beginPath(); // roof
  ctx.moveTo(-12, -17);
  ctx.lineTo(0, -27);
  ctx.lineTo(12, -17);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -29, 3, 0, Math.PI * 2); // jewel finial
  ctx.fill();
  ctx.restore();
}

/**
 * The vermilion torii gate that is the way out. Sealed gates show a shimmering
 * barrier with three bell slots; open gates swirl with foxfire and throw a
 * pillar of light into the sky so the exit is always worth finding.
 */
function drawToriiGate(ctx, cx, cy, time, bellsCollected, gateOpen) {
  ctx.save();
  ctx.translate(cx, cy);
  // Beacon of light, visible above the walls from far away.
  const beam = ctx.createLinearGradient(0, -340, 0, 10);
  beam.addColorStop(0, "rgba(127,227,255,0)");
  beam.addColorStop(1, gateOpen ? "rgba(127,227,255,0.34)" : "rgba(255,140,110,0.20)");
  ctx.fillStyle = beam;
  const beamWidth = gateOpen ? 34 + Math.sin(time * 2.4) * 5 : 20;
  ctx.fillRect(-beamWidth / 2, -340, beamWidth, 350);
  // Ground glow.
  const glow = ctx.createRadialGradient(0, 6, 0, 0, 6, 86);
  glow.addColorStop(0, gateOpen ? "rgba(127,227,255,0.40)" : "rgba(230,69,51,0.26)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 8, 86, 40, 0, 0, Math.PI * 2);
  ctx.fill();

  if (gateOpen) {
    // Swirling foxfire portal between the pillars.
    ctx.save();
    ctx.beginPath();
    ctx.rect(-26, -64, 52, 82);
    ctx.clip();
    const portal = ctx.createRadialGradient(0, -22, 2, 0, -22, 58);
    portal.addColorStop(0, "rgba(230,255,255,0.95)");
    portal.addColorStop(0.45, "rgba(127,227,255,0.75)");
    portal.addColorStop(1, "rgba(40,90,220,0.25)");
    ctx.fillStyle = portal;
    ctx.fillRect(-26, -64, 52, 82);
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 3; i++) {
      ctx.lineWidth = 2.4 - i * 0.5;
      ctx.beginPath();
      ctx.arc(0, -22, 10 + i * 11, time * (1.6 + i * 0.5), time * (1.6 + i * 0.5) + Math.PI * 1.25);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // Sealed: translucent barrier with a slow shimmer.
    ctx.fillStyle = "rgba(150,90,255," + (0.20 + 0.07 * Math.sin(time * 2.2)) + ")";
    ctx.fillRect(-26, -64, 52, 82);
    ctx.strokeStyle = "rgba(200,160,255,0.65)";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-26, -64, 52, 82);
    ctx.strokeStyle = "rgba(220,190,255,0.35)";
    ctx.beginPath();
    ctx.moveTo(-26, -64);
    ctx.lineTo(26, 18);
    ctx.moveTo(26, -64);
    ctx.lineTo(-26, 18);
    ctx.stroke();
  }

  // Pillars with stone feet.
  for (const side of [-1, 1]) {
    const px = side * 33;
    const pillar = ctx.createLinearGradient(px - 7, 0, px + 7, 0);
    pillar.addColorStop(0, "#a82c1e");
    pillar.addColorStop(0.45, "#f0563f");
    pillar.addColorStop(1, "#8f2418");
    ctx.fillStyle = pillar;
    ctx.fillRect(px - 7, -66, 14, 86);
    ctx.fillStyle = "#4a5470";
    ctx.fillRect(px - 10, 16, 20, 8);
  }
  // Curved top lintel (kasagi) and second lintel (nuki).
  ctx.fillStyle = "#c93a28";
  ctx.beginPath();
  ctx.moveTo(-58, -82);
  ctx.quadraticCurveTo(0, -94, 58, -82);
  ctx.lineTo(54, -68);
  ctx.quadraticCurveTo(0, -79, -54, -68);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,190,160,0.35)";
  ctx.beginPath();
  ctx.moveTo(-58, -82);
  ctx.quadraticCurveTo(0, -94, 58, -82);
  ctx.lineTo(57, -78);
  ctx.quadraticCurveTo(0, -89, -57, -78);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#d8452f";
  ctx.fillRect(-46, -52, 92, 9);
  ctx.fillRect(-4, -68, 8, 16); // centre plaque post
  // Shimenawa rope with paper streamers.
  ctx.strokeStyle = "#e8d9ae";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-33, -44);
  ctx.quadraticCurveTo(0, -30, 33, -44);
  ctx.stroke();
  ctx.fillStyle = "#fdf6e0";
  for (const rx of [-18, 0, 18]) {
    const ry = -38 + Math.abs(rx) * 0.18;
    ctx.beginPath();
    ctx.moveTo(rx - 4, ry);
    ctx.lineTo(rx + 4, ry);
    ctx.lineTo(rx + 2, ry + 11);
    ctx.lineTo(rx - 2, ry + 11);
    ctx.closePath();
    ctx.fill();
  }
  // Bell slots above the gate show the seal's progress.
  for (let i = 0; i < 3; i++) {
    drawBellIcon(ctx, (i - 1) * 30, -108, 10, { dim: i >= bellsCollected, glow: i < bellsCollected });
  }
  ctx.restore();
}

/** The little fox spirit the player guides, tail wagging, scarf flying. */
function drawFoxSpirit(ctx, x, y, time, player) {
  const facing = player.facing >= 0 ? 1 : -1;
  const bob = player.moving ? Math.abs(Math.sin(time * 13)) * 3.2 : Math.sin(time * 2.4) * 1.1;
  const wag = Math.sin(time * (player.moving ? 11 : 4.5)) * 0.35;
  ctx.save();
  ctx.translate(x, y);
  // Foxfire aura.
  const aura = ctx.createRadialGradient(0, -8, 0, 0, -8, 58);
  aura.addColorStop(0, "rgba(127,227,255,0.34)");
  aura.addColorStop(1, "rgba(127,227,255,0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -8, 58, 0, Math.PI * 2);
  ctx.fill();
  // Ground shadow.
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.beginPath();
  ctx.ellipse(0, 15, 17, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, -bob);
  ctx.scale(facing, 1);
  if (player.invulnerable > 0 && Math.floor(time * 14) % 2 === 0) ctx.globalAlpha = 0.45;
  // Great tail with a white tip, wagging behind.
  ctx.save();
  ctx.translate(-13, 2);
  ctx.rotate(-0.5 + wag);
  const tail = ctx.createLinearGradient(0, 0, -34, -16);
  tail.addColorStop(0, "#e8762c");
  tail.addColorStop(1, "#f49a4a");
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.ellipse(-17, -7, 21, 10.5, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff4e2";
  ctx.beginPath();
  ctx.ellipse(-33, -15, 10, 6.4, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Legs trotting.
  ctx.fillStyle = "#c75d1f";
  const trot = player.moving ? Math.sin(time * 16) * 5 : 0;
  ctx.fillRect(-11 + trot * 0.6, 8, 5, 9);
  ctx.fillRect(6 - trot * 0.6, 8, 5, 9);
  // Body.
  const bodyGrad = ctx.createRadialGradient(-4, -8, 4, 0, 0, 24);
  bodyGrad.addColorStop(0, "#ffa257");
  bodyGrad.addColorStop(1, "#e8762c");
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 12.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff0da"; // cream belly
  ctx.beginPath();
  ctx.ellipse(3, 6, 11, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Teal scarf.
  ctx.fillStyle = "#1fb6a6";
  ctx.beginPath();
  ctx.ellipse(11, -6, 7.5, 5, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(7, -3);
  ctx.quadraticCurveTo(-6, 2 + Math.sin(time * 6) * 2.4, -15, 8);
  ctx.lineTo(-6, 10);
  ctx.quadraticCurveTo(2, 5, 9, 2);
  ctx.closePath();
  ctx.fill();
  // Head, ears, muzzle.
  ctx.fillStyle = "#f58a3c";
  for (const earX of [9, 20]) {
    ctx.beginPath();
    ctx.moveTo(earX - 5, -16);
    ctx.lineTo(earX, -30);
    ctx.lineTo(earX + 6, -15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#7a3a14";
    ctx.beginPath();
    ctx.moveTo(earX - 2.4, -18);
    ctx.lineTo(earX + 0.4, -26);
    ctx.lineTo(earX + 3.6, -17);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f58a3c";
  }
  ctx.beginPath();
  ctx.arc(15, -11, 12.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff0da";
  ctx.beginPath();
  ctx.ellipse(22, -6, 8, 5.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#33241c"; // nose
  ctx.beginPath();
  ctx.arc(29, -8, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#241a2e"; // eye with a foxfire glint
  ctx.beginPath();
  ctx.arc(17, -13, 2.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = FOXFIRE;
  ctx.beginPath();
  ctx.arc(17.9, -14, 1.05, 0, Math.PI * 2);
  ctx.fill();
  // Cheek blush.
  ctx.fillStyle = "rgba(255,140,140,0.45)";
  ctx.beginPath();
  ctx.ellipse(13, -6.5, 3.4, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A gloom wisp: a violet flame with hungry eyes that patrols the shrine. */
function drawGloomWisp(ctx, x, y, time, wisp) {
  const wobble = Math.sin(time * 5.2 + wisp.phase) * 3;
  const hunting = wisp.state === "hunt";
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 3.1 + wisp.phase) * 3.4);
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 52);
  halo.addColorStop(0, hunting ? "rgba(255,80,120,0.42)" : "rgba(150,90,255,0.36)");
  halo.addColorStop(1, "rgba(90,40,200,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, 19, 13, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Flame body with a licking tip.
  const flame = ctx.createRadialGradient(0, 4, 3, 0, 0, 26);
  flame.addColorStop(0, hunting ? "#ff9db4" : "#c9a6ff");
  flame.addColorStop(0.55, hunting ? "#e6457a" : "#8a55e8");
  flame.addColorStop(1, "rgba(60,25,140,0.15)");
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(-14, 14);
  ctx.quadraticCurveTo(-19, -6, -7, -16);
  ctx.quadraticCurveTo(-3 + wobble, -30, 3 + wobble * 1.6, -36);
  ctx.quadraticCurveTo(6, -22, 12, -14);
  ctx.quadraticCurveTo(19, -4, 14, 14);
  ctx.quadraticCurveTo(7, 8, 2, 15);
  ctx.quadraticCurveTo(-3, 8, -8, 15);
  ctx.quadraticCurveTo(-11, 9, -14, 14);
  ctx.closePath();
  ctx.fill();
  // Eyes: pale slits, angled when hunting.
  ctx.fillStyle = "#fff6d8";
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 6.4, -4);
    ctx.rotate(side * (hunting ? 0.5 : 0.16));
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.6, 1.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = "rgba(40,10,70,0.8)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 7, 4.6, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  if (hunting) {
    drawText(ctx, "!", 0, -46, { font: "bold 22px Georgia, serif", color: "#ff8fa8", align: "center" });
  }
  ctx.restore();
}

/** Small floating nameplate pill, e.g. over the torii gate or a bell. */
function drawNameplate(ctx, x, y, text, accent) {
  ctx.font = "bold 12.5px Georgia, serif";
  const width = ctx.measureText(text).width + 20;
  drawPanel(ctx, x - width / 2, y - 11, width, 22, "rgba(9,13,34,0.82)", accent);
  drawText(ctx, text, x, y + 0.5, { font: "bold 12.5px Georgia, serif", color: INK, align: "center" });
}

/**
 * Fog of war: tiles near the fox are clear, explored tiles stay dimly
 * remembered, and the unexplored shrine is deep night. Stone lanterns keep
 * their own pools of light. This is what makes the map "fill as you go".
 */
function drawFogOfWar(ctx, game, cameraX, cameraY, time) {
  const { maze } = game.level;
  const playerTileX = game.player.x / TILE;
  const playerTileY = game.player.y / TILE;
  const startTileX = Math.max(0, Math.floor(cameraX / TILE));
  const startTileY = Math.max(0, Math.floor(cameraY / TILE));
  const endTileX = Math.min(maze.width - 1, Math.ceil((cameraX + PLAY_WIDTH) / TILE));
  const endTileY = Math.min(maze.height - 1, Math.ceil((cameraY + PLAY_HEIGHT) / TILE));
  const breathe = 0.25 * Math.sin(time * 1.7);
  for (let ty = startTileY; ty <= endTileY; ty++) {
    for (let tx = startTileX; tx <= endTileX; tx++) {
      const distance = Math.hypot(tx + 0.5 - playerTileX, ty + 0.5 - playerTileY);
      let alpha = smoothstep(5.2 + breathe, 9.5, distance);
      const explored = game.explored.has(tileKey(tx, ty));
      alpha *= explored ? 0.58 : 0.96;
      if (!explored && distance > 10.5) alpha = 0.97;
      // Lantern light punches through the fog.
      for (const lantern of game.level.lanterns) {
        const lanternDistance = Math.hypot(tx - lantern.x, ty - lantern.y);
        if (lanternDistance < 3.4) alpha = Math.min(alpha, smoothstep(1.2, 3.4, lanternDistance) * 0.72);
      }
      if (alpha < 0.015) continue;
      ctx.fillStyle = "rgba(5,8,26," + alpha.toFixed(3) + ")";
      ctx.fillRect(tx * TILE - cameraX - 0.5, ty * TILE - cameraY - 0.5, TILE + 1, TILE + 1);
    }
  }
  // Warm lantern glow centred on the fox.
  const px = game.player.x - cameraX;
  const py = game.player.y - cameraY;
  const glow = ctx.createRadialGradient(px, py, 0, px, py, TILE * 6.4);
  glow.addColorStop(0, "rgba(255,196,110,0.16)");
  glow.addColorStop(0.6, "rgba(255,170,90,0.06)");
  glow.addColorStop(1, "rgba(255,170,90,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, PLAY_WIDTH, PLAY_HEIGHT);
}

/** The maze view: tiles, objectives, wisps, fox, particles and fog. */
function drawMazeView(ctx, game, time) {
  const { maze } = game.level;
  const shakeX = game.shake > 0 ? (Math.random() - 0.5) * game.shake * 14 : 0;
  const shakeY = game.shake > 0 ? (Math.random() - 0.5) * game.shake * 14 : 0;
  const cameraX = clamp(game.player.x - PLAY_WIDTH / 2 + shakeX, 0, Math.max(0, maze.width * TILE - PLAY_WIDTH));
  const cameraY = clamp(game.player.y - PLAY_HEIGHT / 2 + shakeY, 0, Math.max(0, maze.height * TILE - PLAY_HEIGHT));
  game.cameraX = cameraX;
  game.cameraY = cameraY;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, HUD_HEIGHT, PLAY_WIDTH, PLAY_HEIGHT);
  ctx.clip();
  ctx.translate(0, HUD_HEIGHT);
  // Night garden backdrop beyond the maze edges.
  const backdrop = ctx.createLinearGradient(0, 0, 0, PLAY_HEIGHT);
  backdrop.addColorStop(0, "#101736");
  backdrop.addColorStop(1, "#0a0f2a");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, PLAY_WIDTH, PLAY_HEIGHT);
  // Moon.
  const moonX = PLAY_WIDTH - 120 - cameraX * 0.04;
  const moonY = 74 - cameraY * 0.03;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, 90);
  moonGlow.addColorStop(0, "rgba(240,246,255,0.5)");
  moonGlow.addColorStop(1, "rgba(240,246,255,0)");
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4f7ff";
  ctx.beginPath();
  ctx.arc(moonX, moonY, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(190,205,235,0.55)";
  for (const [cx, cy, r] of [[-8, -5, 5], [7, 6, 4], [11, -9, 3]]) {
    ctx.beginPath();
    ctx.arc(moonX + cx, moonY + cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const startTileX = Math.max(0, Math.floor(cameraX / TILE));
  const startTileY = Math.max(0, Math.floor(cameraY / TILE));
  const endTileX = Math.min(maze.width - 1, Math.ceil((cameraX + PLAY_WIDTH) / TILE));
  const endTileY = Math.min(maze.height - 1, Math.ceil((cameraY + PLAY_HEIGHT) / TILE));

  for (let ty = startTileY; ty <= endTileY; ty++) {
    for (let tx = startTileX; tx <= endTileX; tx++) {
      if (maze.tiles[ty][tx] !== WALL) {
        drawFloorTile(ctx, tx * TILE - cameraX, ty * TILE - cameraY, tx, ty, game.depth);
      }
    }
  }
  // Click-to-run path ribbon.
  if (game.clickPath && game.clickPath.length > 1) {
    ctx.save();
    ctx.strokeStyle = "rgba(127,227,255,0.55)";
    ctx.lineWidth = 4;
    ctx.setLineDash([2, 10]);
    ctx.lineCap = "round";
    ctx.beginPath();
    game.clickPath.forEach((tile, i) => {
      const px = tile.x * TILE + TILE / 2 - cameraX;
      const py = tile.y * TILE + TILE / 2 - cameraY;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }
  // Walls after floor objects so bamboo and stone overlap the path edge.
  for (let ty = startTileY; ty <= endTileY; ty++) {
    for (let tx = startTileX; tx <= endTileX; tx++) {
      if (maze.tiles[ty][tx] === WALL) {
        drawWallTile(ctx, tx * TILE - cameraX, ty * TILE - cameraY, tx, ty, game.depth);
      }
    }
  }
  for (const lantern of game.level.lanterns) {
    const lx = lantern.x * TILE + TILE - 9 - cameraX;
    const ly = lantern.y * TILE + TILE - 12 - cameraY;
    if (lx > -60 && lx < PLAY_WIDTH + 60 && ly > -60 && ly < PLAY_HEIGHT + 60) {
      drawStoneLantern(ctx, lx, ly, time, lantern.x * 3 + lantern.y);
    }
  }
  // Gems and bells on the path.
  for (const gem of game.level.gems) {
    if (gem.taken) continue;
    const gx = gem.x * TILE + TILE / 2 - cameraX;
    const gy = gem.y * TILE + TILE / 2 - cameraY + Math.sin(time * 2.6 + gem.x) * 3;
    const halo = ctx.createRadialGradient(gx, gy, 0, gx, gy, 30);
    halo.addColorStop(0, "rgba(47,212,182,0.4)");
    halo.addColorStop(1, "rgba(47,212,182,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(gx, gy, 30, 0, Math.PI * 2);
    ctx.fill();
    drawMagatamaIcon(ctx, gx, gy, 10.5, Math.sin(time * 1.8 + gem.y) * 0.4);
  }
  for (const bell of game.level.bells) {
    if (bell.taken) continue;
    const bx = bell.x * TILE + TILE / 2 - cameraX;
    const by = bell.y * TILE + TILE / 2 - cameraY;
    // Expanding chime rings so a bell reads at thumbnail size.
    for (let ring = 0; ring < 2; ring++) {
      const phase = (time * 0.55 + ring * 0.5 + bell.x * 0.13) % 1;
      ctx.strokeStyle = "rgba(255,215,106," + (0.55 * (1 - phase)).toFixed(3) + ")";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(bx, by - 4, 14 + phase * 30, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawBellIcon(ctx, bx, by - 4 + Math.sin(time * 2.2 + bell.x * 2) * 2.6, 15, { glow: true });
    drawNameplate(ctx, bx, by + 30, "SUZU BELL", "rgba(255,215,106,0.65)");
  }
  // The torii gate — the way out.
  const exitX = game.level.exit.x * TILE + TILE / 2 - cameraX;
  const exitY = game.level.exit.y * TILE + TILE / 2 - cameraY;
  drawToriiGate(ctx, exitX, exitY + 8, time, game.bellsCollected, game.gateOpen);
  drawNameplate(
    ctx, exitX, exitY + 46,
    game.gateOpen ? "EXIT — TORII GATE OPEN" : "EXIT — TORII GATE SEALED",
    game.gateOpen ? "rgba(127,227,255,0.8)" : "rgba(230,69,51,0.75)",
  );
  // Start shrine marker.
  const startX = game.level.start.x * TILE + TILE / 2 - cameraX;
  const startY = game.level.start.y * TILE + TILE / 2 - cameraY;
  ctx.strokeStyle = "rgba(243,233,210,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(startX, startY, 15 + Math.sin(time * 2) * 2, 0, Math.PI * 2);
  ctx.stroke();

  for (const wisp of game.wisps) {
    drawGloomWisp(ctx, wisp.x - cameraX, wisp.y - cameraY, time, wisp);
  }
  drawFoxSpirit(ctx, game.player.x - cameraX, game.player.y - cameraY, time, game.player);
  game.particles.draw(ctx, cameraX, cameraY);

  if (!game.revealAll) drawFogOfWar(ctx, game, cameraX, cameraY, time);
  drawFireflies(ctx, time, cameraX, cameraY, PLAY_WIDTH, PLAY_HEIGHT);
  drawDriftingPetals(ctx, time, PLAY_WIDTH, PLAY_HEIGHT);

  // Objective compass: a foxfire arrow orbiting the fox toward the goal.
  if (game.screen === "playing" && game.objective) {
    const angle = Math.atan2(game.objective.y - game.player.y, game.objective.x - game.player.x);
    const ax = game.player.x - cameraX + Math.cos(angle) * 52;
    const ay = game.player.y - cameraY - 16 + Math.sin(angle) * 52;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = game.gateOpen ? FOXFIRE : GOLD;
    ctx.shadowColor = game.gateOpen ? FOXFIRE : GOLD;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-7, -6.5);
    ctx.lineTo(-3.4, 0);
    ctx.lineTo(-7, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** Top HUD strip: depth, timer, steps, score, bells, hearts and dash meter. */
function drawHud(ctx, game) {
  const bar = ctx.createLinearGradient(0, 0, 0, HUD_HEIGHT);
  bar.addColorStop(0, "#1b2450");
  bar.addColorStop(1, "#121a3e");
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, VIEW_WIDTH, HUD_HEIGHT);
  ctx.fillStyle = "rgba(255,215,106,0.55)";
  ctx.fillRect(0, HUD_HEIGHT - 2, VIEW_WIDTH, 2);

  drawText(ctx, "KITSUNEBI", 22, 24, { font: "bold 25px Georgia, serif", color: GOLD });
  drawText(ctx, "the foxfire shrine", 23, 48, { font: "italic 14px Georgia, serif", color: INK_DIM });
  drawText(ctx, "DEPTH " + game.depth + " / 5", 232, 24, { font: "bold 17px Georgia, serif" });
  drawText(ctx, DEPTH_NAMES[game.depth - 1], 232, 47, { font: "14px Georgia, serif", color: INK_DIM });

  // Timer, big and counted, with the depth's par beside it.
  drawPanel(ctx, 446, 8, 214, 50, "rgba(7,11,29,0.72)", "rgba(127,227,255,0.4)");
  drawText(ctx, "TIME", 458, 20, { font: "bold 10.5px Georgia, serif", color: FOXFIRE });
  drawText(ctx, formatRunTime(game.time), 528, 41, {
    font: "bold 30px 'Courier New', monospace", align: "center",
  });
  drawText(ctx, "PAR", 648, 20, { font: "bold 10.5px Georgia, serif", color: INK_DIM, align: "right" });
  drawText(ctx, formatRunTime(game.level.parSeconds), 648, 42, {
    font: "bold 14px 'Courier New', monospace", color: INK_DIM, align: "right",
  });

  // Steps and score.
  drawText(ctx, "STEPS", 678, 20, { font: "bold 11.5px Georgia, serif", color: INK_DIM });
  drawText(ctx, String(game.steps), 678, 45, { font: "bold 24px 'Courier New', monospace" });
  drawText(ctx, "SCORE", 770, 20, { font: "bold 11.5px Georgia, serif", color: INK_DIM });
  drawText(ctx, String(game.score), 770, 45, { font: "bold 24px 'Courier New', monospace", color: GOLD });

  // Bells collected of three.
  drawText(ctx, "BELLS", 876, 20, { font: "bold 11.5px Georgia, serif", color: INK_DIM });
  for (let i = 0; i < 3; i++) {
    drawBellIcon(ctx, 890 + i * 34, 44, 11, { dim: i >= game.bellsCollected, glow: i < game.bellsCollected });
  }
  // Hearts.
  for (let i = 0; i < 3; i++) {
    drawHeartIcon(ctx, 1032 + i * 32, 26, 13, i < game.player.hearts);
  }
  // Dash meter.
  drawText(ctx, "DASH", 1018, 50, { font: "bold 11px Georgia, serif", color: INK_DIM });
  drawPanel(ctx, 1058, 44, 96, 11, "rgba(7,11,29,0.8)", "rgba(243,233,210,0.2)");
  const dashFill = clamp(game.player.dashCharge, 0, 1);
  if (dashFill > 0.02) {
    roundedRectPath(ctx, 1060, 46, 92 * dashFill, 7, 3.5);
    ctx.fillStyle = dashFill >= 1 ? FOXFIRE : "#3d7ea6";
    ctx.fill();
  }
  drawText(ctx, game.muted ? "M · sound off" : "M · sound on", 1258, 26, {
    font: "12.5px Georgia, serif", color: INK_DIM, align: "right",
  });
}

/**
 * Right panel: the shrine map that fills in as you explore, the current
 * objective, a legend and the controls. Explored floor glows slate-blue,
 * explored walls moss-green, the unknown stays night-dark.
 */
function drawShrineMapPanel(ctx, game, time) {
  const panel = ctx.createLinearGradient(PANEL_X, 0, VIEW_WIDTH, 0);
  panel.addColorStop(0, "#141c44");
  panel.addColorStop(1, "#0e1434");
  ctx.fillStyle = panel;
  ctx.fillRect(PANEL_X, HUD_HEIGHT, VIEW_WIDTH - PANEL_X, PLAY_HEIGHT);
  ctx.fillStyle = "rgba(255,215,106,0.4)";
  ctx.fillRect(PANEL_X, HUD_HEIGHT, 2, PLAY_HEIGHT);

  const x = PANEL_X + 18;
  const width = VIEW_WIDTH - PANEL_X - 36;
  drawText(ctx, "SHRINE MAP", x, HUD_HEIGHT + 26, { font: "bold 19px Georgia, serif", color: GOLD });
  const exploredPercent = Math.round((game.explored.size / game.totalFloorTiles) * 100);
  drawText(ctx, "explored " + exploredPercent + "%", x + width, HUD_HEIGHT + 26, {
    font: "13.5px Georgia, serif", color: INK_DIM, align: "right",
  });

  const { maze } = game.level;
  const mapTop = HUD_HEIGHT + 44;
  const mapMaxHeight = 330;
  const cell = Math.min(width / maze.width, mapMaxHeight / maze.height);
  const mapWidth = cell * maze.width;
  const mapHeight = cell * maze.height;
  const mapX = x + (width - mapWidth) / 2;
  drawPanel(ctx, mapX - 7, mapTop - 7, mapWidth + 14, mapHeight + 14, "rgba(6,9,26,0.9)", "rgba(243,233,210,0.22)");
  for (let ty = 0; ty < maze.height; ty++) {
    for (let tx = 0; tx < maze.width; tx++) {
      const explored = game.revealAll || game.explored.has(tileKey(tx, ty));
      if (!explored) {
        ctx.fillStyle = "#0a0f2c";
      } else if (maze.tiles[ty][tx] === WALL) {
        ctx.fillStyle = "#2c6656";
      } else {
        ctx.fillStyle = "#7d92d8";
      }
      ctx.fillRect(mapX + tx * cell, mapTop + ty * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  const mapPoint = (tileX, tileY) => ({
    x: mapX + (tileX + 0.5) * cell,
    y: mapTop + (tileY + 0.5) * cell,
  });
  // Bells ring through the dark: always marked. The torii beacon too.
  for (const bell of game.level.bells) {
    if (bell.taken) continue;
    const point = mapPoint(bell.x, bell.y);
    drawBellIcon(ctx, point.x, point.y, 7.5, { glow: true });
  }
  const exitPoint = mapPoint(game.level.exit.x, game.level.exit.y);
  const pulse = 1 + Math.sin(time * 3.4) * 0.16;
  ctx.strokeStyle = game.gateOpen ? FOXFIRE : VERMILION;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(exitPoint.x, exitPoint.y, 11 * pulse, 0, Math.PI * 2);
  ctx.stroke();
  drawToriiIcon(ctx, exitPoint.x, exitPoint.y, 8.5, game.gateOpen ? "#bdf1ff" : "#ff6a55");
  // Wisps only appear on ground you have already walked.
  for (const wisp of game.wisps) {
    const tileX = Math.floor(wisp.x / TILE);
    const tileY = Math.floor(wisp.y / TILE);
    if (!game.revealAll && !game.explored.has(tileKey(tileX, tileY))) continue;
    const point = mapPoint(tileX, tileY);
    ctx.fillStyle = wisp.state === "hunt" ? "#ff5d8a" : "#b78cff";
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // The fox, a bright pulsing dot with a white core.
  const foxPoint = mapPoint(Math.floor(game.player.x / TILE), Math.floor(game.player.y / TILE));
  ctx.fillStyle = "rgba(255,150,60,0.4)";
  ctx.beginPath();
  ctx.arc(foxPoint.x, foxPoint.y, 9 + Math.sin(time * 4) * 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff9a3c";
  ctx.beginPath();
  ctx.arc(foxPoint.x, foxPoint.y, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(foxPoint.x, foxPoint.y, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Objective box.
  let cursorY = mapTop + mapHeight + 34;
  drawPanel(ctx, x, cursorY, width, 98, "rgba(7,11,29,0.66)", "rgba(255,215,106,0.35)");
  drawText(ctx, "OBJECTIVE", x + 14, cursorY + 19, { font: "bold 12px Georgia, serif", color: GOLD });
  const objectiveLines = game.gateOpen
    ? ["The torii gate stands open!", "Run through it to descend."]
    : [
        "Ring the 3 suzu bells to",
        "break the torii seal.",
        "Bells rung: " + game.bellsCollected + " / 3",
      ];
  objectiveLines.forEach((line, i) => {
    drawText(ctx, line, x + 14, cursorY + 42 + i * 19, { font: "15.5px Georgia, serif" });
  });
  if (game.objective) {
    const tilesAway = Math.max(0, Math.round(game.objective.distanceTiles));
    drawText(ctx, tilesAway + " tiles", x + width - 14, cursorY + 19, {
      font: "bold 13px Georgia, serif", color: FOXFIRE, align: "right",
    });
  }
  cursorY += 114;

  // Legend.
  const legend = [
    ["fox", "You, the fox spirit"],
    ["bell", "Suzu bell — ring all 3"],
    ["torii", "Torii gate — the way out"],
    ["wisp", "Gloom wisp — avoid!"],
    ["gem", "Magatama — bonus score"],
  ];
  for (const [kind, label] of legend) {
    const iconX = x + 13;
    if (kind === "fox") {
      ctx.fillStyle = "#ff9a3c";
      ctx.beginPath();
      ctx.arc(iconX, cursorY, 5.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "bell") drawBellIcon(ctx, iconX, cursorY, 8);
    else if (kind === "torii") drawToriiIcon(ctx, iconX, cursorY, 8);
    else if (kind === "wisp") {
      ctx.fillStyle = "#b78cff";
      ctx.beginPath();
      ctx.arc(iconX, cursorY, 5.4, 0, Math.PI * 2);
      ctx.fill();
    } else drawMagatamaIcon(ctx, iconX, cursorY, 7.5, 0.5);
    drawText(ctx, label, x + 32, cursorY, { font: "14px Georgia, serif", color: INK_DIM });
    cursorY += 24;
  }
  cursorY += 8;
  drawText(ctx, "WASD / arrows — run", x, cursorY, { font: "13.5px Georgia, serif", color: INK_DIM });
  drawText(ctx, "SHIFT / SPACE — foxfire dash", x, cursorY + 21, { font: "13.5px Georgia, serif", color: INK_DIM });
  drawText(ctx, "Click a path — run there · P — pause", x, cursorY + 42, { font: "13.5px Georgia, serif", color: INK_DIM });
  drawText(ctx, "Seed " + game.seedText + " · depth " + game.depth, x, VIEW_HEIGHT - 16, {
    font: "12px Georgia, serif", color: "rgba(185,194,224,0.65)",
  });
}

/** Transient centre toast ("Bell rung! 2 of 3") over the maze view. */
function drawToast(ctx, game, time) {
  if (!game.message || time > game.messageUntil) return;
  const remaining = game.messageUntil - time;
  const alpha = clamp(Math.min(remaining / 0.4, (game.messageUntil - game.messageFrom) / 0.3), 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = "bold 21px Georgia, serif";
  const width = ctx.measureText(game.message).width + 44;
  drawPanel(ctx, (PLAY_WIDTH - width) / 2, VIEW_HEIGHT - 64, width, 42, "rgba(9,13,34,0.88)", "rgba(255,215,106,0.6)");
  drawText(ctx, game.message, PLAY_WIDTH / 2, VIEW_HEIGHT - 42, {
    font: "bold 21px Georgia, serif", color: GOLD, align: "center",
  });
  ctx.restore();
}

/** Dimmed full-frame backdrop for title / pause / result overlays. */
function drawOverlayBackdrop(ctx, alpha = 0.62) {
  ctx.fillStyle = "rgba(5,8,24," + alpha + ")";
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
}

/** Title screen over a revealed, moonlit maze. */
function drawTitleScreen(ctx, game, time) {
  drawOverlayBackdrop(ctx, 0.52);
  const cx = PLAY_WIDTH / 2; // centred over the maze, clear of the map panel
  drawToriiIcon(ctx, cx, 118, 34);
  drawText(ctx, "KITSUNEBI", cx, 196, {
    font: "bold 84px Georgia, serif", color: GOLD, align: "center",
  });
  drawText(ctx, "— the foxfire shrine —", cx, 246, {
    font: "italic 27px Georgia, serif", color: FOXFIRE, align: "center",
  });
  drawText(
    ctx,
    "Five depths of moonlit maze. Ring the three suzu bells on each depth,",
    cx, 296, { font: "19px Georgia, serif", align: "center" },
  );
  drawText(
    ctx,
    "break the torii seal, and outrun the gloom wisps before your spirit fades.",
    cx, 324, { font: "19px Georgia, serif", align: "center" },
  );
  // Feature cards.
  const cards = [
    ["bell", "3 suzu bells", "unseal the gate"],
    ["torii", "Torii exit", "follow the beacon"],
    ["map", "Shrine map", "fills as you explore"],
    ["clock", "Timed run", "steps counted too"],
  ];
  cards.forEach(([kind, title, sub], i) => {
    const cardX = cx - 432 + i * 220;
    drawPanel(ctx, cardX, 356, 204, 104, "rgba(10,15,40,0.86)", "rgba(255,215,106,0.35)");
    if (kind === "bell") drawBellIcon(ctx, cardX + 102, 392, 17, { glow: true });
    else if (kind === "torii") drawToriiIcon(ctx, cardX + 102, 392, 17);
    else if (kind === "map") {
      ctx.fillStyle = "#7d92d8";
      ctx.fillRect(cardX + 78, 376, 48, 32);
      ctx.fillStyle = "#2c6656";
      ctx.fillRect(cardX + 78, 376, 48, 8);
      ctx.fillRect(cardX + 94, 384, 8, 24);
      ctx.fillStyle = "#ff9a3c";
      ctx.beginPath();
      ctx.arc(cardX + 88, 398, 4.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = FOXFIRE;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(cardX + 102, 392, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cardX + 102, 392);
      ctx.lineTo(cardX + 102, 380);
      ctx.moveTo(cardX + 102, 392);
      ctx.lineTo(cardX + 111, 397);
      ctx.stroke();
    }
    drawText(ctx, title, cardX + 102, 428, { font: "bold 17px Georgia, serif", align: "center" });
    drawText(ctx, sub, cardX + 102, 449, { font: "13.5px Georgia, serif", color: INK_DIM, align: "center" });
  });
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  drawText(ctx, "Press ENTER or click to enter the shrine", cx, 512, {
    font: "bold 25px Georgia, serif", color: "#ffffff", align: "center",
  });
  ctx.restore();
  drawText(
    ctx,
    "WASD / arrows run · SHIFT or SPACE foxfire dash · click a path to run there · P pause · R restart · M mute",
    cx, 556, { font: "15.5px Georgia, serif", color: INK_DIM, align: "center" },
  );
  drawText(ctx, "Seed " + game.seedText + " — add ?seed=yourword to the address for a different shrine", cx, 588, {
    font: "13.5px Georgia, serif", color: "rgba(185,194,224,0.75)", align: "center",
  });
  if (game.bestScore > 0) {
    drawText(ctx, "Best score this visit: " + game.bestScore, cx, 620, {
      font: "15px Georgia, serif", color: GOLD, align: "center",
    });
  }
}

/** Pause overlay. */
function drawPauseScreen(ctx, game) {
  drawOverlayBackdrop(ctx, 0.66);
  const cx = VIEW_WIDTH / 2;
  drawText(ctx, "PAUSED", cx, 300, { font: "bold 56px Georgia, serif", color: GOLD, align: "center" });
  drawText(ctx, "The shrine holds its breath.", cx, 348, {
    font: "italic 20px Georgia, serif", color: INK_DIM, align: "center",
  });
  drawText(ctx, "P or ENTER — resume · R — restart depth · M — mute", cx, 404, {
    font: "17px Georgia, serif", align: "center",
  });
  drawText(ctx, "Time " + formatRunTime(game.time) + " · Steps " + game.steps + " · Score " + game.score, cx, 442, {
    font: "17px Georgia, serif", color: FOXFIRE, align: "center",
  });
}

/** Shared stat rows for the result overlays. */
function drawResultStats(ctx, game, cx, topY) {
  const rows = [
    ["Time", formatRunTime(game.time) + "  (par " + formatRunTime(game.level.parSeconds) + ")"],
    ["Steps", String(game.steps)],
    ["Suzu bells", game.bellsCollected + " / 3"],
    ["Magatama", String(game.gemsCollected)],
    ["Score", String(game.score)],
  ];
  rows.forEach(([label, value], i) => {
    const y = topY + i * 34;
    drawText(ctx, label, cx - 150, y, { font: "18px Georgia, serif", color: INK_DIM });
    drawText(ctx, value, cx + 150, y, { font: "bold 19px Georgia, serif", align: "right" });
  });
}

/** Depth-cleared overlay. */
function drawDepthClearScreen(ctx, game, time) {
  drawOverlayBackdrop(ctx, 0.58);
  const cx = VIEW_WIDTH / 2;
  drawToriiIcon(ctx, cx, 128, 30, "#bdf1ff");
  drawText(ctx, "DEPTH " + game.depth + " CLEARED", cx, 202, {
    font: "bold 52px Georgia, serif", color: GOLD, align: "center",
  });
  drawText(ctx, "The torii light carries you deeper into the shrine…", cx, 244, {
    font: "italic 19px Georgia, serif", color: FOXFIRE, align: "center",
  });
  drawPanel(ctx, cx - 210, 272, 420, 196, "rgba(10,15,40,0.88)", "rgba(255,215,106,0.4)");
  drawResultStats(ctx, game, cx, 306);
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  drawText(ctx, "Press ENTER to descend to depth " + (game.depth + 1), cx, 522, {
    font: "bold 23px Georgia, serif", color: "#ffffff", align: "center",
  });
  ctx.restore();
}

/** Game-over overlay: the gloom caught the fox. */
function drawGameOverScreen(ctx, game, time) {
  drawOverlayBackdrop(ctx, 0.72);
  const cx = VIEW_WIDTH / 2;
  drawText(ctx, "THE GLOOM PREVAILS", cx, 210, {
    font: "bold 50px Georgia, serif", color: "#c9a6ff", align: "center",
  });
  drawText(ctx, "Your foxfire gutters out on depth " + game.depth + " of the shrine.", cx, 256, {
    font: "italic 19px Georgia, serif", color: INK_DIM, align: "center",
  });
  drawPanel(ctx, cx - 210, 288, 420, 196, "rgba(10,15,40,0.88)", "rgba(185,140,255,0.45)");
  drawResultStats(ctx, game, cx, 322);
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  drawText(ctx, "Press ENTER to try the shrine again", cx, 538, {
    font: "bold 23px Georgia, serif", color: "#ffffff", align: "center",
  });
  ctx.restore();
}

/** Victory overlay after the fifth depth, with a shrine grade. */
function drawVictoryScreen(ctx, game, time) {
  drawOverlayBackdrop(ctx, 0.55);
  const cx = VIEW_WIDTH / 2;
  drawBellIcon(ctx, cx - 190, 140, 20, { glow: true });
  drawBellIcon(ctx, cx + 190, 140, 20, { glow: true });
  drawText(ctx, "SHRINE RESTORED", cx, 150, {
    font: "bold 58px Georgia, serif", color: GOLD, align: "center",
  });
  drawText(ctx, "All five depths ring with suzu bells. The foxfire burns bright again.", cx, 196, {
    font: "italic 19px Georgia, serif", color: FOXFIRE, align: "center",
  });
  drawPanel(ctx, cx - 230, 228, 460, 252, "rgba(10,15,40,0.9)", "rgba(255,215,106,0.5)");
  const rows = [
    ["Total time", formatRunTime(game.totalTime)],
    ["Total steps", String(game.totalSteps)],
    ["Magatama gathered", String(game.totalGems)],
    ["Final score", String(game.score)],
  ];
  rows.forEach(([label, value], i) => {
    const y = 268 + i * 36;
    drawText(ctx, label, cx - 180, y, { font: "18px Georgia, serif", color: INK_DIM });
    drawText(ctx, value, cx + 110, y, { font: "bold 20px Georgia, serif", align: "right" });
  });
  drawText(ctx, "GRADE", cx + 168, 292, { font: "bold 13px Georgia, serif", color: INK_DIM, align: "center" });
  drawText(ctx, game.grade, cx + 168, 352, {
    font: "bold 84px Georgia, serif", color: GOLD, align: "center",
  });
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  drawText(ctx, "Press ENTER to run the shrine again", cx, 536, {
    font: "bold 23px Georgia, serif", color: "#ffffff", align: "center",
  });
  ctx.restore();
}

/** Draw one complete frame for whichever screen the game is on. */
function drawFrame(ctx, game, time) {
  ctx.fillStyle = "#070b1d";
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  drawMazeView(ctx, game, time);
  drawHud(ctx, game);
  drawShrineMapPanel(ctx, game, time);
  drawToast(ctx, game, time);
  if (game.screen === "title") drawTitleScreen(ctx, game, time);
  else if (game.screen === "paused") drawPauseScreen(ctx, game);
  else if (game.screen === "clear") drawDepthClearScreen(ctx, game, time);
  else if (game.screen === "over") drawGameOverScreen(ctx, game, time);
  else if (game.screen === "victory") drawVictoryScreen(ctx, game, time);
}

Object.assign(window.Kitsunebi, { VIEW_WIDTH, VIEW_HEIGHT, HUD_HEIGHT, PANEL_X, PLAY_WIDTH, PLAY_HEIGHT, DEPTH_NAMES, roundedRectPath, drawBellIcon, drawMagatamaIcon, drawFrame });
})();
