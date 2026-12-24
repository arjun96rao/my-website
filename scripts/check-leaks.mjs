#!/usr/bin/env node
/**
 * Leak guard for the private story notes (`docs/story-canon/`). Runs after every build
 * (`postbuild`) and exits non-zero when:
 *  1. any file under `src/` imports or references `docs/` (the notes must never be bundled);
 *  2. `public/` or `dist/` holds a copy of a story-canon file;
 *  3. any built file in `dist/` contains a denylisted name (customer companies that must
 *     never appear on the site). Names are stored only as SHA-256 hashes of their
 *     lower-cased form, so this script never spells them out; it compares the hashes of
 *     every 1–3 word phrase in the built text.
 *
 * To add a name: node -e "console.log(require('crypto').createHash('sha256').update('<name lower-case>').digest('hex'))"
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, extname, basename } from "node:path";

const ROOT = process.cwd();
const DENYLIST = new Set([
  "2278cef0659ba39f93f9288516d6f6e242f0b71ac454b5cad74570528b1f9d7d",
  "c759dec327d93651be69c4afbb77a10abcd4a8eaf08937765d32e9d48f363e70",
  "f0c154d2a698a5ee2ded6b78479326f02483cd886702ca2114c8ae13eedf68b4",
]);
const MAX_WORDS = 3;
const TEXT_EXT = new Set([".html", ".js", ".mjs", ".css", ".json", ".txt", ".xml", ".svg", ".md", ".ts", ".astro"]);

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const problems = [];
const rel = (path) => relative(ROOT, path).replaceAll("\\", "/");

// 1. Nothing under src/ may reach into docs/.
for (const file of walk(join(ROOT, "src"))) {
  if (!TEXT_EXT.has(extname(file))) continue;
  const text = readFileSync(file, "utf8");
  if (/(?:from\s+|import\s*\(\s*|require\s*\(\s*|\?raw|\?url)["'][^"']*docs\//.test(text) || /["'][^"']*story-canon[^"']*\.md["']/.test(text)) {
    problems.push(`${rel(file)} references docs/`);
  }
}

// 2. No copy of a story-canon file in public/ or dist/.
// README.md is too generic a name to flag; every other note has a distinctive name.
const canonNames = new Set(
  walk(join(ROOT, "docs", "story-canon"))
    .map((file) => basename(file))
    .filter((name) => name.toLowerCase() !== "readme.md"),
);
for (const dir of ["public", "dist"]) {
  for (const file of walk(join(ROOT, dir))) {
    if (canonNames.has(basename(file))) problems.push(`${rel(file)} is a copy of a story-canon file`);
  }
}

// 3. No denylisted name in the built site.
const hash = (s) => createHash("sha256").update(s).digest("hex");
let scanned = 0;
for (const file of walk(join(ROOT, "dist"))) {
  if (!TEXT_EXT.has(extname(file))) continue;
  scanned++;
  const words = readFileSync(file, "utf8").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const hits = new Set();
  for (let i = 0; i < words.length; i++) {
    let phrase = "";
    for (let n = 0; n < MAX_WORDS && i + n < words.length; n++) {
      phrase = n === 0 ? words[i] : `${phrase} ${words[i + n]}`;
      if (DENYLIST.has(hash(phrase))) hits.add(hash(phrase).slice(0, 8));
    }
  }
  for (const h of hits) problems.push(`${rel(file)} contains a denylisted name (hash ${h}…)`);
}

if (!existsSync(join(ROOT, "dist"))) {
  problems.push("dist/ not found: run the build first");
}

if (problems.length) {
  console.error("[check-leaks] FAILED:");
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`[check-leaks] ok: src/ never imports docs/, no story-canon copies, ${scanned} built files free of denylisted names.`);
