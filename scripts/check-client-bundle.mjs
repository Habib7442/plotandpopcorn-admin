// Phase 0 check: server-only secrets never appear in the browser bundle.
// Run after `npm run build`:   npm run check:bundle   (reads .env.local)

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SECRETS = ["SANITY_API_WRITE_TOKEN", "SUPABASE_SERVICE_ROLE_KEY", "REVALIDATE_SECRET", "PREVIEW_TOKEN_PEPPER"];
const root = join(process.cwd(), ".next", "static");

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else yield path;
  }
}

let checked = 0;
let leaks = 0;
const values = SECRETS.map((name) => [name, process.env[name]]).filter(([, v]) => v && v.length >= 8 && !v.startsWith("change-me") && !v.startsWith("your-"));

for (const path of files(root)) {
  const text = readFileSync(path, "utf8");
  checked++;
  for (const [name, value] of values) {
    if (text.includes(value)) {
      console.error(`LEAK: ${name} found in ${path}`);
      leaks++;
    }
  }
}

console.log(`Checked ${checked} files in .next/static for ${values.length} secret value(s).`);
if (values.length === 0) console.warn("No real secret values in the environment, so nothing was compared. Fill in .env.local first.");
if (leaks) process.exit(1);
console.log("OK: no server secrets in the client bundle.");
