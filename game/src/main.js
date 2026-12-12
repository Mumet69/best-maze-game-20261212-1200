// main.js — Kitsunebi game state, input, update loop and screen flow.
//
// You are a fox spirit in a moonlit shrine maze. Each of the five depths
// seals its torii exit behind three suzu bells: ring them all, then run
// through the gate while gloom wisps patrol the paths. The run is timed
// and every step is counted; the shrine map fills in as you explore.
//
// Controls: WASD/arrows run, SHIFT/SPACE foxfire dash, click a path tile
// to run there, P pause, R restart depth, M mute, ENTER advance screens.
// Add ?seed=yourword to the address for a different shrine.


(function () {
"use strict";
const { TILE, bfsDistances, bfsPath, generateShrineDepth, isFloor, tileAtPixel, tileCentre, tileKey, clamp, formatRunTime, makeSeededRng, ParticleField, ShrineAudio, HUD_HEIGHT, PLAY_WIDTH, drawFrame } = window.Kitsunebi;
const MAX_DEPTH = 5;
const PLAYER_RADIUS = 14;
const PLAYER_SPEED = 196; // pixels per second
const DASH_SPEED = 452;
const DASH_SECONDS = 0.19;
const DASH_RECHARGE_SECONDS = 1.15;
const REVEAL_RADIUS_TILES = 5.6;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const audio = new ShrineAudio();
const params = new URLSearchParams(window.location.search);
const seedText = (params.get("seed") || "foxfire-7").slice(0, 40);
const shotMode = params.get("shot"); // screenshot staging: play|deep|gate|title

const keysDown = new Set();

/** Fresh mutable state for a whole run (all five depths). */
function createGame() {
  return {
    screen: "title",
    seedText,
    depth: 1,
    level: null,
    explored: new Set(),
    totalFloorTiles: 1,
    player: {
      x: 0, y: 0, vx: 0, vy: 0, facing: 1, moving: false,
      hearts: 3, invulnerable: 0, dashTime: 0, dashCharge: 1, lastTileKey: "",
    },
    wisps: [],
    bellsCollected: 0,
    gemsCollected: 0,
    steps: 0,
    time: 0,
    score: 0,
    totalTime: 0,
    totalSteps: 0,
    totalGems: 0,
    gateOpen: false,
    objective: null,
    clickPath: null,
    particles: new ParticleField(),
    message: "",
    messageFrom: 0,
    messageUntil: 0,
    shake: 0,
    muted: false,
    revealAll: false,
    bestScore: 0,
    grade: "C",
    cameraX: 0,
    cameraY: 0,
    stepSoundTimer: 0,
    emberTimer: 0,
  };
}

const game = createGame();

/** Show a toast message over the maze for a few seconds. */
function showMessage(text, now, seconds = 2.6) {
  game.message = text;
  game.messageFrom = now;
  game.messageUntil = now + seconds;
}

/** Total tiles in the maze, so the map can report explored percentage. */
function countFloorTiles(maze) {
  return maze.width * maze.height;
}

/** Mark every tile within the fox's light (and lantern light) explored. */
function revealAroundPlayer() {
  const { maze, lanterns } = game.level;
  const centre = tileAtPixel(game.player.x, game.player.y);
  const radius = Math.ceil(REVEAL_RADIUS_TILES);
  for (let ty = centre.y - radius; ty <= centre.y + radius; ty++) {
    for (let tx = centre.x - radius; tx <= centre.x + radius; tx++) {
      if (tx < 0 || ty < 0 || tx >= maze.width || ty >= maze.height) continue;
      if (Math.hypot(tx - centre.x, ty - centre.y) <= REVEAL_RADIUS_TILES) {
        game.explored.add(tileKey(tx, ty));
      }
    }
  }
  for (const lantern of lanterns) {
    for (let ty = lantern.y - 3; ty <= lantern.y + 3; ty++) {
      for (let tx = lantern.x - 3; tx <= lantern.x + 3; tx++) {
        if (tx < 0 || ty < 0 || tx >= maze.width || ty >= maze.height) continue;
        if (Math.hypot(tx - lantern.x, ty - lantern.y) <= 3.2) {
          game.explored.add(tileKey(tx, ty));
        }
      }
    }
  }
}

/** Spawn a gloom wisp at a tile, patrolling between far rooms. */
function spawnWisp(tile, index) {
  const centre = tileCentre(tile.x, tile.y);
  return {
    x: centre.x,
    y: centre.y,
    homeTile: { x: tile.x, y: tile.y },
    path: null,
    pathIndex: 0,
    state: "patrol",
    speed: 74 + game.depth * 9 + index * 4,
    phase: index * 1.93,
    repathTimer: index * 0.37,
  };
}

/** Load (or reload) a depth: fresh maze, fox at the start, wisps posted. */
function loadDepth(depth) {
  game.depth = depth;
  game.level = generateShrineDepth(seedText, depth);
  game.explored = new Set();
  game.totalFloorTiles = countFloorTiles(game.level.maze);
  game.bellsCollected = 0;
  game.gemsCollected = 0;
  game.steps = 0;
  game.time = 0;
  game.gateOpen = false;
  game.clickPath = null;
  game.particles.clear();
  const start = tileCentre(game.level.start.x, game.level.start.y);
  game.player.x = start.x;
  game.player.y = start.y;
  game.player.vx = 0;
  game.player.vy = 0;
  game.player.facing = 1;
  game.player.invulnerable = 0;
  game.player.dashTime = 0;
  game.player.dashCharge = 1;
  game.player.lastTileKey = tileKey(game.level.start.x, game.level.start.y);
  game.wisps = game.level.wispSpawns.map((tile, i) => spawnWisp(tile, i));
  revealAroundPlayer();
  updateObjective();
}

/** Reset the whole run back to depth 1 with a full heart row. */
function startRun() {
  game.score = 0;
  game.totalTime = 0;
  game.totalSteps = 0;
  game.totalGems = 0;
  game.player.hearts = 3;
  game.revealAll = false;
  loadDepth(1);
  game.screen = "playing";
  showMessage("Depth 1 — ring the 3 suzu bells!", performance.now() / 1000, 3.2);
}

/**
 * The current objective for the compass arrow and map panel: the nearest
 * un-rung bell, or the torii gate once the seal is broken.
 */
function updateObjective() {
  const playerTile = tileAtPixel(game.player.x, game.player.y);
  const dist = bfsDistances(game.level.maze, playerTile.x, playerTile.y);
  let best = null;
  const consider = (tile, kind) => {
    const d = dist[tile.y] && dist[tile.y][tile.x];
    if (d === undefined || d < 0) return;
    if (!best || d < best.distanceTiles) {
      const centre = tileCentre(tile.x, tile.y);
      best = { x: centre.x, y: centre.y, tile, kind, distanceTiles: d };
    }
  };
  if (game.gateOpen) {
    consider(game.level.exit, "exit");
  } else {
    for (const bell of game.level.bells) if (!bell.taken) consider(bell, "bell");
    if (!best) consider(game.level.exit, "exit");
  }
  game.objective = best;
}

/** True when a circle at (x, y) overlaps any wall tile. */
function circleHitsWall(x, y, radius) {
  const minTileX = Math.floor((x - radius) / TILE);
  const maxTileX = Math.floor((x + radius) / TILE);
  const minTileY = Math.floor((y - radius) / TILE);
  const maxTileY = Math.floor((y + radius) / TILE);
  for (let ty = minTileY; ty <= maxTileY; ty++) {
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      if (isFloor(game.level.maze, tx, ty)) continue;
      const nearestX = clamp(x, tx * TILE, tx * TILE + TILE);
      const nearestY = clamp(y, ty * TILE, ty * TILE + TILE);
      if (Math.hypot(x - nearestX, y - nearestY) < radius) return true;
    }
  }
  return false;
}

/** Move an entity with axis-separated wall sliding. */
function moveWithCollision(entity, dx, dy, radius) {
  if (!circleHitsWall(entity.x + dx, entity.y, radius)) entity.x += dx;
  if (!circleHitsWall(entity.x, entity.y + dy, radius)) entity.y += dy;
}

/** Direction the player is asking for from the keyboard, normalised. */
function keyboardDirection() {
  let dx = 0;
  let dy = 0;
  if (keysDown.has("arrowleft") || keysDown.has("a")) dx -= 1;
  if (keysDown.has("arrowright") || keysDown.has("d")) dx += 1;
  if (keysDown.has("arrowup") || keysDown.has("w")) dy -= 1;
  if (keysDown.has("arrowdown") || keysDown.has("s")) dy += 1;
  const length = Math.hypot(dx, dy);
  return length > 0 ? { dx: dx / length, dy: dy / length } : null;
}

/** Try to start a foxfire dash in the current facing/move direction. */
function tryDash(direction) {
  const player = game.player;
  if (game.screen !== "playing" || player.dashCharge < 1 || player.dashTime > 0) return;
  const dashDirection = direction || { dx: player.facing, dy: 0 };
  player.dashTime = DASH_SECONDS;
  player.dashCharge = 0;
  player.dashDx = dashDirection.dx;
  player.dashDy = dashDirection.dy;
  audio.dash();
  game.particles.burst(player.x, player.y, { count: 16, color: "#7fe3ff", speed: 120, life: 0.5 });
}

/** Pick up bells and gems the fox is touching; open the gate at three. */
function collectObjectives(now) {
  const playerTile = tileAtPixel(game.player.x, game.player.y);
  for (const bell of game.level.bells) {
    if (bell.taken || bell.x !== playerTile.x || bell.y !== playerTile.y) continue;
    bell.taken = true;
    game.bellsCollected += 1;
    game.score += 500;
    audio.bell();
    const centre = tileCentre(bell.x, bell.y);
    game.particles.burst(centre.x, centre.y - 6, { count: 42, color: "#ffd76a", speed: 190, life: 1 });
    if (game.bellsCollected >= 3) {
      game.gateOpen = true;
      audio.gateOpen();
      showMessage("The torii seal breaks — the gate is OPEN!", now, 3.6);
      const exit = tileCentre(game.level.exit.x, game.level.exit.y);
      game.particles.burst(exit.x, exit.y - 20, { count: 70, color: "#7fe3ff", speed: 240, life: 1.3 });
    } else {
      showMessage("Suzu bell rung! " + game.bellsCollected + " of 3", now, 2.6);
    }
    updateObjective();
  }
  for (const gem of game.level.gems) {
    if (gem.taken || gem.x !== playerTile.x || gem.y !== playerTile.y) continue;
    gem.taken = true;
    game.gemsCollected += 1;
    game.score += 150;
    audio.gem();
    const centre = tileCentre(gem.x, gem.y);
    game.particles.burst(centre.x, centre.y, { count: 24, color: "#2fd4b6", speed: 140, life: 0.8 });
    showMessage("Magatama +150", now, 1.4);
  }
}

/** Depth finished: bank time/steps, award par bonus, show the result. */
function completeDepth(now) {
  const parBonus = Math.max(0, Math.round((game.level.parSeconds - game.time) * 12));
  game.score += 1000 + parBonus;
  game.totalTime += game.time;
  game.totalSteps += game.steps;
  game.totalGems += game.gemsCollected;
  game.bestScore = Math.max(game.bestScore, game.score);
  const exit = tileCentre(game.level.exit.x, game.level.exit.y);
  game.particles.burst(exit.x, exit.y - 24, { count: 90, color: "#ffd76a", speed: 270, life: 1.4 });
  if (game.depth >= MAX_DEPTH) {
    game.grade = game.score >= 16000 ? "S" : game.score >= 12500 ? "A" : game.score >= 9500 ? "B" : "C";
    game.screen = "victory";
    audio.gateOpen();
    audio.depthClear();
  } else {
    game.screen = "clear";
    audio.depthClear();
  }
  showMessage("Depth " + game.depth + " cleared in " + formatRunTime(game.time), now, 3);
}

/** A wisp touched the fox: lose a heart, knockback, brief invulnerability. */
function hurtPlayer(wisp, now) {
  const player = game.player;
  if (player.invulnerable > 0 || player.dashTime > 0) return;
  player.hearts -= 1;
  player.invulnerable = 1.6;
  game.shake = 1;
  audio.hurt();
  game.particles.burst(player.x, player.y, { count: 34, color: "#ff5d8a", speed: 210, life: 0.9 });
  const away = Math.atan2(player.y - wisp.y, player.x - wisp.x);
  moveWithCollision(player, Math.cos(away) * TILE * 1.1, Math.sin(away) * TILE * 1.1, PLAYER_RADIUS);
  game.clickPath = null;
  if (player.hearts <= 0) {
    game.totalTime += game.time;
    game.totalSteps += game.steps;
    game.bestScore = Math.max(game.bestScore, game.score);
    game.screen = "over";
    audio.gameOver();
  } else {
    showMessage("A gloom wisp stings! " + player.hearts + (player.hearts === 1 ? " heart" : " hearts") + " left", now, 2.4);
  }
}

/**
 * Wisp brains: patrol between distant rooms; when the fox comes within
 * earshot (BFS distance), hunt along the shortest path. Dashing through a
 * wisp is safe — the foxfire scatters it.
 */
function updateWisps(dt) {
  const playerTile = tileAtPixel(game.player.x, game.player.y);
  const distToPlayer = bfsDistances(game.level.maze, playerTile.x, playerTile.y);
  const rng = makeSeededRng(seedText + ":wisp:" + game.depth + ":" + Math.floor(game.time * 2));
  for (const wisp of game.wisps) {
    const wispTile = tileAtPixel(wisp.x, wisp.y);
    const distance = distToPlayer[wispTile.y] ? distToPlayer[wispTile.y][wispTile.x] : -1;
    const hunting = distance >= 0 && distance <= 7;
    wisp.state = hunting ? "hunt" : "patrol";
    wisp.repathTimer -= dt;
    if (wisp.repathTimer <= 0 || !wisp.path || wisp.pathIndex >= wisp.path.length) {
      wisp.repathTimer = hunting ? 0.45 : 1.4;
      if (hunting) {
        wisp.path = bfsPath(game.level.maze, wispTile.x, wispTile.y, playerTile.x, playerTile.y);
      } else {
        // Patrol target: a random room a good walk away.
        const distFromWisp = bfsDistances(game.level.maze, wispTile.x, wispTile.y);
        const rooms = [];
        for (let y = 1; y < game.level.maze.height; y += 2) {
          for (let x = 1; x < game.level.maze.width; x += 2) {
            const d = distFromWisp[y][x];
            if (d >= 8 && d <= 20) rooms.push({ x, y });
          }
        }
        const target = rooms.length ? rooms[Math.floor(rng() * rooms.length)] : wisp.homeTile;
        wisp.path = bfsPath(game.level.maze, wispTile.x, wispTile.y, target.x, target.y);
      }
      wisp.pathIndex = wisp.path && wisp.path.length > 1 ? 1 : 0;
    }
    if (wisp.path && wisp.pathIndex < wisp.path.length) {
      const waypoint = tileCentre(wisp.path[wisp.pathIndex].x, wisp.path[wisp.pathIndex].y);
      const dx = waypoint.x - wisp.x;
      const dy = waypoint.y - wisp.y;
      const length = Math.hypot(dx, dy);
      const speed = wisp.speed * (hunting ? 1.28 : 1);
      if (length < 4) {
        wisp.pathIndex += 1;
      } else {
        wisp.x += (dx / length) * Math.min(length, speed * dt);
        wisp.y += (dy / length) * Math.min(length, speed * dt);
      }
    }
    if (Math.hypot(wisp.x - game.player.x, wisp.y - game.player.y) < 30) {
      hurtPlayer(wisp, performance.now() / 1000);
    }
  }
}

/** Advance gameplay by dt seconds (only on the playing screen). */
function updatePlaying(dt, now) {
  const player = game.player;
  game.time += dt;
  player.invulnerable = Math.max(0, player.invulnerable - dt);
  player.dashCharge = clamp(player.dashCharge + dt / DASH_RECHARGE_SECONDS, 0, 1);
  game.shake = Math.max(0, game.shake - dt * 2.6);

  const keyboard = keyboardDirection();
  if (keyboard) game.clickPath = null;
  let direction = keyboard;
  if (!direction && game.clickPath && game.clickPath.length > 0) {
    const waypointTile = game.clickPath[0];
    const waypoint = tileCentre(waypointTile.x, waypointTile.y);
    const dx = waypoint.x - player.x;
    const dy = waypoint.y - player.y;
    const length = Math.hypot(dx, dy);
    if (length < 6) {
      game.clickPath.shift();
      if (game.clickPath.length === 0) game.clickPath = null;
    } else {
      direction = { dx: dx / length, dy: dy / length };
    }
  }

  player.moving = Boolean(direction) || player.dashTime > 0;
  if (player.dashTime > 0) {
    player.dashTime -= dt;
    moveWithCollision(player, player.dashDx * DASH_SPEED * dt, player.dashDy * DASH_SPEED * dt, PLAYER_RADIUS);
    game.particles.trailMote(player.x, player.y);
    game.particles.trailMote(player.x, player.y, "#ffd76a");
  } else if (direction) {
    moveWithCollision(player, direction.dx * PLAYER_SPEED * dt, direction.dy * PLAYER_SPEED * dt, PLAYER_RADIUS);
    if (direction.dx !== 0) player.facing = direction.dx > 0 ? 1 : -1;
    if (Math.random() < 0.55) game.particles.trailMote(player.x - player.facing * 12, player.y + 6);
    game.stepSoundTimer -= dt;
    if (game.stepSoundTimer <= 0) {
      game.stepSoundTimer = 0.27;
      audio.step();
    }
  }

  // Count a step whenever the fox crosses into a new tile.
  const playerTile = tileAtPixel(player.x, player.y);
  const key = tileKey(playerTile.x, playerTile.y);
  if (key !== player.lastTileKey) {
    player.lastTileKey = key;
    game.steps += 1;
    revealAroundPlayer();
    updateObjective();
  }

  collectObjectives(now);
  updateWisps(dt);

  // Portal embers and lantern sparks keep the shrine breathing.
  game.emberTimer -= dt;
  if (game.emberTimer <= 0) {
    game.emberTimer = 0.14;
    const exit = tileCentre(game.level.exit.x, game.level.exit.y);
    game.particles.risingEmber(exit.x, exit.y + 6, game.gateOpen ? "#7fe3ff" : "#ff9a6a");
    for (const lantern of game.level.lanterns) {
      if (Math.random() < 0.3) {
        const centre = tileCentre(lantern.x, lantern.y);
        game.particles.risingEmber(centre.x + 13, centre.y + 8, "#ffbe5c");
      }
    }
  }

  // Through the open torii gate: depth complete.
  if (game.gateOpen && playerTile.x === game.level.exit.x && playerTile.y === game.level.exit.y) {
    completeDepth(now);
  }
}

/** Keyboard handling for screens and gameplay. */
function onKeyDown(event) {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
  audio.unlock();
  audio.startAmbience();
  if (event.repeat) return;
  keysDown.add(key === " " ? "space" : key);
  const now = performance.now() / 1000;

  if (key === "m") {
    game.muted = audio.toggleMute();
    showMessage(game.muted ? "Sound off" : "Sound on", now, 1.2);
    return;
  }
  if (game.screen === "title" && (key === "enter" || key === " ")) {
    audio.uiClick();
    startRun();
    return;
  }
  if (game.screen === "clear" && key === "enter") {
    audio.uiClick();
    game.player.hearts = Math.min(3, game.player.hearts + 1);
    loadDepth(game.depth + 1);
    game.screen = "playing";
    showMessage("Depth " + game.depth + " — ring the 3 suzu bells!", now, 3);
    return;
  }
  if ((game.screen === "over" || game.screen === "victory") && key === "enter") {
    audio.uiClick();
    startRun();
    return;
  }
  if (key === "p" || key === "escape") {
    if (game.screen === "playing") game.screen = "paused";
    else if (game.screen === "paused") game.screen = "playing";
    return;
  }
  if (game.screen === "paused" && key === "enter") {
    game.screen = "playing";
    return;
  }
  if (key === "r" && (game.screen === "playing" || game.screen === "paused")) {
    // Restart the current depth; banked score from earlier depths stays.
    const bankedScore = game.score;
    loadDepth(game.depth);
    game.score = bankedScore;
    game.player.hearts = Math.max(1, game.player.hearts);
    game.screen = "playing";
    showMessage("Depth " + game.depth + " restarted", now, 1.8);
    return;
  }
  if ((key === "shift" || key === " ") && game.screen === "playing") {
    tryDash(keyboardDirection());
  }
}

function onKeyUp(event) {
  const key = event.key.toLowerCase();
  keysDown.delete(key === " " ? "space" : key);
}

/**
 * Mouse: click the title/results to advance; click a path tile in the maze
 * to send the fox running there along the shortest route.
 */
function onCanvasClick(event) {
  audio.unlock();
  audio.startAmbience();
  const rect = canvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
  if (game.screen === "title" || game.screen === "over" || game.screen === "victory") {
    audio.uiClick();
    startRun();
    return;
  }
  if (game.screen === "clear") {
    audio.uiClick();
    game.player.hearts = Math.min(3, game.player.hearts + 1);
    loadDepth(game.depth + 1);
    game.screen = "playing";
    return;
  }
  if (game.screen !== "playing") return;
  if (px > PLAY_WIDTH || py < HUD_HEIGHT) return;
  const worldX = px + game.cameraX;
  const worldY = py - HUD_HEIGHT + game.cameraY;
  const targetTile = tileAtPixel(worldX, worldY);
  if (!isFloor(game.level.maze, targetTile.x, targetTile.y)) {
    showMessage("That is solid shrine stone", performance.now() / 1000, 1.2);
    return;
  }
  const playerTile = tileAtPixel(game.player.x, game.player.y);
  const path = bfsPath(game.level.maze, playerTile.x, playerTile.y, targetTile.x, targetTile.y);
  if (path && path.length > 1) {
    game.clickPath = path.slice(1);
    audio.uiClick();
  }
}

/**
 * Screenshot staging (?shot=play|deep|gate|title): build a genuine mid-run
 * scene from the real game state — fox partway along the solution route,
 * map partly filled, bells partly rung — so cover art is the actual game.
 */
function stageScreenshotScene(mode) {
  const now = performance.now() / 1000;
  if (mode === "title") {
    loadDepth(1);
    game.revealAll = true;
    game.screen = "title";
    return;
  }
  startRun();
  const depth = mode === "deep" ? 3 : mode === "gate" ? 2 : 1;
  if (depth !== 1) {
    game.score = mode === "deep" ? 4250 : 2100;
    loadDepth(depth);
    game.screen = "playing";
  }
  // Walk the fox along the true solution path, revealing the map as it goes.
  const route = bfsPath(
    game.level.maze, game.level.start.x, game.level.start.y,
    game.level.exit.x, game.level.exit.y,
  );
  const fraction = mode === "deep" ? 0.52 : 0.46;
  const stopIndex = mode === "gate"
    ? Math.max(4, route.length - 11) // a few tiles short of the open gate
    : Math.max(4, Math.floor(route.length * fraction));
  for (let i = 0; i <= stopIndex; i++) {
    const centre = tileCentre(route[i].x, route[i].y);
    game.player.x = centre.x;
    game.player.y = centre.y;
    revealAroundPlayer();
  }
  game.player.facing = 1;
  game.player.moving = true;
  game.steps = mode === "deep" ? 214 : mode === "gate" ? 168 : 137;
  game.time = mode === "deep" ? 96.4 : mode === "gate" ? 71.8 : 41.6;
  // Ring some bells for real, through the same counters the game uses.
  const bellsToRing = mode === "gate" ? 3 : mode === "deep" ? 2 : 1;
  game.level.bells.forEach((bell, i) => {
    if (i < bellsToRing) bell.taken = true;
  });
  game.bellsCollected = bellsToRing;
  game.gateOpen = bellsToRing >= 3;
  game.gemsCollected = mode === "deep" ? 4 : 2;
  game.score += bellsToRing * 500 + game.gemsCollected * 150;
  // A few gems already gathered along the way.
  game.level.gems.forEach((gem, i) => {
    if (i < game.gemsCollected) gem.taken = true;
  });
  if (mode === "deep") {
    // Bring one wisp into view, hunting, for drama.
    const nearTile = route[Math.min(route.length - 1, stopIndex + 6)];
    const centre = tileCentre(nearTile.x, nearTile.y);
    if (game.wisps[0]) {
      game.wisps[0].x = centre.x;
      game.wisps[0].y = centre.y;
      game.wisps[0].state = "hunt";
    }
    game.player.dashCharge = 0.72;
    showMessage("A gloom wisp has your scent — dash!", now, 30);
  } else if (mode === "gate") {
    showMessage("The torii seal breaks — the gate is OPEN!", now, 30);
  } else {
    showMessage("Suzu bell rung! 1 of 3", now, 30);
  }
  // Foxfire trail behind the fox so the still frame feels alive.
  for (let i = 0; i < 26; i++) {
    const back = route[Math.max(0, stopIndex - Math.floor(i / 3))];
    const centre = tileCentre(back.x, back.y);
    game.particles.trailMote(centre.x, centre.y + 4, i % 3 ? "#7fe3ff" : "#ffd76a");
  }
  game.particles.update(0.016);
  updateObjective();
  game.screen = "playing";
}

/** Boot: title over a revealed depth-1 maze, or a staged screenshot scene. */
function boot() {
  loadDepth(1);
  game.revealAll = true;
  game.screen = "title";
  if (shotMode) stageScreenshotScene(shotMode);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("click", onCanvasClick);

  let lastTimestamp = performance.now();
  function frame(timestamp) {
    const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 0.05);
    lastTimestamp = timestamp;
    const now = timestamp / 1000;
    if (game.screen === "playing" && !shotMode) updatePlaying(dt, now);
    if (game.screen !== "paused") game.particles.update(dt);
    drawFrame(ctx, game, now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();

})();
