// maze.js — procedural shrine-maze generation and pathfinding for Kitsunebi.
//
// A depth is a grid of tiles: 1 = mossy stone wall, 0 = walkable path.
// The maze is carved with a recursive-backtracker over "rooms" (odd tiles),
// then a few extra walls are knocked through so the shrine has loops to
// escape through when a gloom wisp corners you. Objectives (the torii gate,
// suzu bells, magatama gems, wisp patrols) are placed by breadth-first
// distance from the start, so every depth is guaranteed solvable and the
// bells always demand real exploration.


(function () {
"use strict";
const { makeSeededRng, randomInt, shuffled, tileHash } = window.Kitsunebi;
const TILE = 44; // pixels per maze tile in the world
const WALL = 1;
const FLOOR = 0;

const DIRECTIONS = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];

/** Key string for a tile, used in explored/visited sets. */
function tileKey(x, y) {
  return x + "," + y;
}

/** True when (x, y) is inside the tile grid. */
function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.width && y < maze.height;
}

/** True when a tile can be walked on. */
function isFloor(maze, x, y) {
  return inBounds(maze, x, y) && maze.tiles[y][x] === FLOOR;
}

/**
 * Carve a maze of cols x rows rooms. Returns the tile grid plus the list of
 * room coordinates. Extra loop walls are removed with probability loopChance.
 */
function carveMazeTiles(rng, cols, rows, loopChance) {
  const width = cols * 2 + 1;
  const height = rows * 2 + 1;
  const tiles = [];
  for (let y = 0; y < height; y++) tiles.push(new Array(width).fill(WALL));

  const visited = new Set();
  const stack = [{ cx: 0, cy: rows - 1 }]; // start room: bottom-left
  visited.add("0," + (rows - 1));
  tiles[(rows - 1) * 2 + 1][1] = FLOOR;

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const neighbours = [];
    for (const dir of DIRECTIONS) {
      const nx = current.cx + dir.dx;
      const ny = current.cy + dir.dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited.has(nx + "," + ny)) {
        neighbours.push({ cx: nx, cy: ny, dx: dir.dx, dy: dir.dy });
      }
    }
    if (neighbours.length === 0) {
      stack.pop();
      continue;
    }
    const next = neighbours[Math.floor(rng() * neighbours.length)];
    // Knock through the wall between the two rooms, then open the room.
    tiles[current.cy * 2 + 1 + next.dy][current.cx * 2 + 1 + next.dx] = FLOOR;
    tiles[next.cy * 2 + 1][next.cx * 2 + 1] = FLOOR;
    visited.add(next.cx + "," + next.cy);
    stack.push({ cx: next.cx, cy: next.cy });
  }

  // Braid in a few loops so chases have escape routes and routes can differ.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (tiles[y][x] !== WALL) continue;
      const horizontal = tiles[y][x - 1] === FLOOR && tiles[y][x + 1] === FLOOR;
      const vertical = tiles[y - 1][x] === FLOOR && tiles[y + 1][x] === FLOOR;
      if ((horizontal || vertical) && rng() < loopChance) tiles[y][x] = FLOOR;
    }
  }

  return { tiles, width, height, cols, rows };
}

/** Breadth-first distances (in tiles) from a floor tile; -1 = unreachable. */
function bfsDistances(maze, startX, startY) {
  const dist = [];
  for (let y = 0; y < maze.height; y++) dist.push(new Array(maze.width).fill(-1));
  const queue = [{ x: startX, y: startY }];
  dist[startY][startX] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    for (const dir of DIRECTIONS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (isFloor(maze, nx, ny) && dist[ny][nx] === -1) {
        dist[ny][nx] = dist[y][x] + 1;
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return dist;
}

/** Shortest tile path from A to B (inclusive), or null when unreachable. */
function bfsPath(maze, fromX, fromY, toX, toY) {
  if (!isFloor(maze, toX, toY)) return null;
  const parent = new Map();
  const seen = new Set([tileKey(fromX, fromY)]);
  const queue = [{ x: fromX, y: fromY }];
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    if (x === toX && y === toY) break;
    for (const dir of DIRECTIONS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      const key = tileKey(nx, ny);
      if (isFloor(maze, nx, ny) && !seen.has(key)) {
        seen.add(key);
        parent.set(key, { x, y });
        queue.push({ x: nx, y: ny });
      }
    }
  }
  if (!seen.has(tileKey(toX, toY))) return null;
  const path = [];
  let cursor = { x: toX, y: toY };
  while (cursor) {
    path.push(cursor);
    if (cursor.x === fromX && cursor.y === fromY) break;
    cursor = parent.get(tileKey(cursor.x, cursor.y));
  }
  return path.reverse();
}

/** The reachable floor tile farthest (by BFS) from a start tile. */
function farthestFloorTile(maze, dist) {
  let best = { x: 1, y: maze.height - 2, d: -1 };
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      if (dist[y][x] > best.d) best = { x, y, d: dist[y][x] };
    }
  }
  return best;
}

/** Count walkable neighbours of a tile (1 = dead end, 3+ = junction). */
function floorNeighbourCount(maze, x, y) {
  let count = 0;
  for (const dir of DIRECTIONS) if (isFloor(maze, x + dir.dx, y + dir.dy)) count++;
  return count;
}

/**
 * Choose spread-out objective tiles: candidates are shuffled, then greedily
 * accepted only when far enough (Manhattan) from everything already chosen,
 * relaxing the spacing if the shrine is too small to satisfy it.
 */
function pickSpreadTiles(rng, candidates, count, minSpacing) {
  const pool = shuffled(rng, candidates);
  const chosen = [];
  for (let spacing = minSpacing; spacing >= 2 && chosen.length < count; spacing -= 2) {
    for (const tile of pool) {
      if (chosen.length >= count) break;
      if (chosen.some((c) => c.x === tile.x && c.y === tile.y)) continue;
      if (chosen.every((c) => Math.abs(c.x - tile.x) + Math.abs(c.y - tile.y) >= spacing)) {
        chosen.push(tile);
      }
    }
  }
  return chosen;
}

/**
 * Build one complete shrine depth: maze, start, torii exit, suzu bells,
 * magatama gems, stone-lantern tiles and gloom-wisp spawn points.
 * depth is 1-based; deeper depths are larger, darker and better patrolled.
 */
function generateShrineDepth(seedText, depth) {
  const rng = makeSeededRng(seedText + ":depth:" + depth);
  const cols = 14 + depth * 2; // depth 1: 16 rooms wide
  const rows = 10 + depth; //     depth 1: 11 rooms tall
  const maze = carveMazeTiles(rng, cols, rows, 0.10);

  const start = { x: 1, y: maze.height - 2 };
  const distFromStart = bfsDistances(maze, start.x, start.y);

  // The torii gate stands at the far end of the shrine.
  const exit = farthestFloorTile(maze, distFromStart);
  const distFromExit = bfsDistances(maze, exit.x, exit.y);
  const solutionLength = distFromStart[exit.y][exit.x];

  // Room-centre floor tiles (odd, odd) are the natural homes for objectives.
  const roomTiles = [];
  for (let y = 1; y < maze.height; y += 2) {
    for (let x = 1; x < maze.width; x += 2) {
      roomTiles.push({ x, y, dStart: distFromStart[y][x], dExit: distFromExit[y][x] });
    }
  }
  const farRooms = roomTiles.filter(
    (t) => t.dStart > solutionLength * 0.35 &&
      !(t.x === exit.x && t.y === exit.y) &&
      !(t.x === start.x && t.y === start.y),
  );

  // Three suzu bells seal the gate; they sit in far, spread-out rooms.
  const bells = pickSpreadTiles(rng, farRooms, 3, 14).map((t) => ({ x: t.x, y: t.y, taken: false }));

  // Magatama gems reward detours into dead ends.
  const deadEnds = roomTiles.filter(
    (t) => floorNeighbourCount(maze, t.x, t.y) === 1 && t.dStart > 6 &&
      !(t.x === exit.x && t.y === exit.y) &&
      !bells.some((b) => b.x === t.x && b.y === t.y),
  );
  const gemCount = 5 + depth;
  const gems = pickSpreadTiles(rng, deadEnds.length >= gemCount ? deadEnds : farRooms, gemCount, 6)
    .filter((t) => !bells.some((b) => b.x === t.x && b.y === t.y))
    .map((t) => ({ x: t.x, y: t.y, taken: false }));

  // Stone lanterns at some junctions: permanent pools of light on the map.
  const lanterns = [];
  for (const t of roomTiles) {
    if (floorNeighbourCount(maze, t.x, t.y) >= 3 && tileHash(t.x, t.y, depth) < 0.13) {
      lanterns.push({ x: t.x, y: t.y });
    }
  }

  // Gloom wisps spawn far from the start so the opening is always safe.
  const wispCount = 1 + depth; // depth 1: two wisps
  const wispSpawns = pickSpreadTiles(
    rng,
    farRooms.filter((t) => !bells.some((b) => b.x === t.x && b.y === t.y)),
    wispCount,
    10,
  );

  return {
    depth,
    maze,
    start,
    exit: { x: exit.x, y: exit.y },
    bells,
    gems,
    lanterns,
    wispSpawns,
    solutionLength,
    parSeconds: Math.round(solutionLength * 0.62 + depth * 18),
    seedText,
    rngStateHint: randomInt(rng, 1, 999999),
  };
}

/** World-pixel centre of a tile. */
function tileCentre(tileX, tileY) {
  return { x: tileX * TILE + TILE / 2, y: tileY * TILE + TILE / 2 };
}

/** Tile coordinates containing a world-pixel point. */
function tileAtPixel(px, py) {
  return { x: Math.floor(px / TILE), y: Math.floor(py / TILE) };
}

Object.assign(window.Kitsunebi, { TILE, WALL, FLOOR, tileKey, inBounds, isFloor, carveMazeTiles, bfsDistances, bfsPath, farthestFloorTile, floorNeighbourCount, pickSpreadTiles, generateShrineDepth, tileCentre, tileAtPixel });
})();
