// PRD rule A10 / Phase 1 check: no window.confirm, alert() or prompt() anywhere in app code.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const DIRS = ["app", "components", "lib"];
const PATTERN = /(^|[^\w/.])(window\.)?(confirm|alert|prompt)\s*\(/;
let hits = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx?|jsx?|mjs)$/.test(name)) {
      readFileSync(path, "utf8").split("\n").forEach((line, i) => {
        const code = line.trim();
        if (code.startsWith("//") || code.startsWith("*")) return;
        if (PATTERN.test(line)) {
          console.error(`${path}:${i + 1}: ${line.trim()}`);
          hits++;
        }
      });
    }
  }
}
DIRS.forEach(walk);
if (hits) process.exit(1);
console.log("OK: no browser dialogs.");
