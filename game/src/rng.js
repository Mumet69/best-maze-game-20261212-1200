// rng.js — deterministic seeded randomness for Kitsunebi.
// Every shrine depth is generated from a seed, so a run can be replayed,
// shared, and screenshotted exactly. No Math.random anywhere in the game.

(function () {
"use strict";
/** Hash a string seed ("foxfire-7") into a 32-bit integer. */
function hashSeedString(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Mulberry32: a tiny, fast, well-distributed seeded generator. */
function makeSeededRng(seed) {
  let state = (typeof seed === "string" ? hashSeedString(seed) : seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] inclusive, drawn from a seeded rng. */
function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Pick one element of a non-empty array with a seeded rng. */
function randomPick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}

/** Fisher–Yates shuffle driven by a seeded rng; returns a new array. */
function shuffled(rng, items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * A stable 0..1 hash of a tile coordinate, used for decoration placement
 * (bamboo shoots, moss, lanterns) so the scenery never flickers or moves.
 */
function tileHash(x, y, salt = 0) {
  let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(salt + 1, 3266489917);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Clamp a number into [min, max]. */
function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Linear interpolation between a and b. */
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Smoothstep easing for fog falloff and UI fades. */
function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Format seconds as m:ss.t for the shrine timer. */
function formatRunTime(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return minutes + ":" + String(seconds).padStart(2, "0") + "." + tenths;
}

window.Kitsunebi = { hashSeedString, makeSeededRng, randomInt, randomPick, shuffled, tileHash, clamp, lerp, smoothstep, formatRunTime };
})();
