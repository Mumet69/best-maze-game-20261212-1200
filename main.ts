// main.ts — Kitsunebi entry builder for the make.fun best-maze-game bounty.
//
// Copies game/ and screenshots/ from this repository into the output
// directory (MAKEFUN_OUTPUT_DIR, default /output) and writes dossier.json
// with the vendored buildDossier. Paths resolve from this file's location,
// never the working directory, and the repository is only read, so the
// program works from any cwd against a read-only checkout. Output is
// deterministic: the same repository always produces identical bytes.

import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

mkdirSync(outputDir, { recursive: true });

// Replace any previous output wholesale so stale files can never leak in.
for (const name of ["game", "screenshots", "dossier.json"]) {
  rmSync(join(outputDir, name), { recursive: true, force: true });
}

cpSync(join(repoDir, "game"), join(outputDir, "game"), { recursive: true });
cpSync(join(repoDir, "screenshots"), join(outputDir, "screenshots"), { recursive: true });

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outputDir, "dossier.json"), dossier);

console.log("Kitsunebi entry written to " + outputDir + " (dossier " + dossier.length + " bytes)");
