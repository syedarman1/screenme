// Fail when a file under public/ is not mentioned from the rest of the repo.
// The generated PDF worker is ignored by Git and is referenced from src, so it
// passes once npm ci has copied it. References inside public/ do not count.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = join(import.meta.dirname, "..");
const publicDir = join(root, "public");
const skipDirs = new Set(["node_modules", ".git", ".next", "coverage", "out", ".vercel", "public"]);
const maxBytes = 2_000_000;

function walk(dir, { files = true, skip = new Set() }, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === "ENOENT") return out;
    throw error;
  }
  for (const entry of entries) {
    if (skip.has(entry.name) || entry.name === ".DS_Store") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, { files, skip }, out);
    else if (files && entry.isFile()) out.push(path);
  }
  return out;
}

function referenced(haystacks, relPath) {
  const escaped = relPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:^|[^A-Za-z0-9_.-])${escaped}(?:$|[^A-Za-z0-9_.-])`);
  return haystacks.some((text) => pattern.test(text));
}

const assets = walk(publicDir, { files: true }).map((path) => relative(publicDir, path).split(sep).join("/"));
const haystacks = [];
for (const path of walk(root, { files: true, skip: skipDirs })) {
  const bytes = readFileSync(path);
  if (bytes.length > maxBytes || bytes.includes(0)) continue;
  haystacks.push(bytes.toString("utf8"));
}

const unused = assets.filter((asset) => !referenced(haystacks, asset)).sort();
if (unused.length > 0) {
  console.error(unused.map((asset) => `public/${asset} is not referenced`).join("\n"));
  console.error(`\n${unused.length} unreferenced public file${unused.length === 1 ? "" : "s"}`);
  process.exit(1);
}

console.log(`OK: ${assets.length} public file${assets.length === 1 ? "" : "s"} referenced`);
