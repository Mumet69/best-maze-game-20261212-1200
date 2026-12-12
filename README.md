# Kitsunebi — The Foxfire Shrine

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Mumet69/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Mumet69/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Entry for the make.fun bounty: https://make.fun/bounty/best-maze-game-20261212-1200

You are a fox spirit in a moonlit shrine garden. Five depths of procedurally
generated maze stand between you and the heart of the shrine. On every depth
the vermilion torii gate — the way out — is sealed by three golden suzu
bells. Ring them all, follow the foxfire beacon, and run through the gate
while gloom wisps patrol the paths and hunt by scent.

The shrine map on the right fills in as you explore: explored paths glow
slate-blue, remembered walls moss-green, and the unknown stays night-dark.
Bells ring through the dark so they are always marked, and the torii beacon
shows where the exit waits. Every run is timed and every step is counted,
with a par time to beat on each depth.

## How to play

- **WASD / arrow keys** — run
- **SHIFT / SPACE** — foxfire dash (briefly untouchable; watch the dash meter)
- **Mouse click** — click any path tile and the fox runs there by the shortest route
- **P / Esc** — pause · **R** — restart depth · **M** — mute · **Enter** — advance screens

Ring the 3 suzu bells (+500 each) to break the torii seal, grab teal
magatama gems in dead ends (+150), and finish under par for a time bonus.
Gloom wisps patrol distant rooms and hunt when you come close — a touch
costs one of your three hearts, but dashing straight through a wisp is
safe. Clear all five depths for a shrine grade (S/A/B/C). Stone lanterns
keep permanent pools of light on the map.

Every shrine is generated from a seed (default `foxfire-7`). Add
`?seed=yourword` to the address for a different shrine — the same seed
always grows the same maze.

## Run it

Open `game/index.html` in desktop Chrome. No build step, no server, no
network: the game is plain HTML, CSS and JavaScript under `game/` (classic
scripts in dependency order, so it works straight from `file://`),
and every sound is synthesised with WebAudio.

To rebuild the submission output (copies `game/` and `screenshots/` and
writes `dossier.json`):

```sh
MAKEFUN_OUTPUT_DIR=/tmp/kitsunebi-out node main.ts
```

## Layout

- `game/index.html` — the page; loads `game/src/main.js`
- `game/src/maze.js` — seeded maze carving, BFS pathfinding, objective placement
- `game/src/render.js` — all canvas drawing: maze, fog of war, HUD, shrine map, screens
- `game/src/main.js` — game state, input, wisp AI, screen flow
- `game/src/audio.js` — WebAudio synth for bells, gems, dashes and ambience
- `game/src/particles.js` — foxfire sparks, bell bursts, cherry petals, fireflies
- `game/src/rng.js` — deterministic seeded randomness
- `screenshots/` — four 1280×720 renders of the real game
- `main.ts` — deterministic entry builder (see above)
