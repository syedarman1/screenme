// Fail on file-path header comments such as "// src/app/..." or
// "// next.config.js". Those restate the filename and rot when a file moves.
// Comments that explain a constraint are unaffected.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const skipDirs = new Set(["node_modules", ".git", ".next", "coverage", "out", ".vercel"]);
const sourceExt = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);
const pattern = /^\s*\/\/\s*(?:src\/|next\.config\.(?:js|mjs|ts)\b)/;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (entry.isFile() && sourceExt.has(entry.name.slice(entry.name.lastIndexOf(".")))) out.push(path);
  }
  return out;
}

const problems = [];
for (const path of walk(root)) {
  const lines = readFileSync(path, "utf8").split("\n");
  lines.forEach((line, index) => {
    if (pattern.test(line)) problems.push(`${relative(root, path)}:${index + 1}: ${line.trim()}`);
  });
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} path-header comment${problems.length === 1 ? "" : "s"}`);
  process.exit(1);
}

console.log("OK: no path-header comments");
