// Fail when a Markdown file links to a missing file in this repo, or to a
// heading that is not in the target. External URLs are ignored so the check
// stays offline.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const root = join(import.meta.dirname, "..");
const skipDirs = new Set(["node_modules", ".git", ".next", "coverage", "out", ".vercel"]);

function walkMarkdown(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walkMarkdown(path, out);
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(path);
  }
  return out;
}

function maskPreservingLines(text, pattern) {
  return text.replace(pattern, (match) => match.replace(/[^\n]/g, " "));
}

function visibleMarkdown(text) {
  const withoutComments = maskPreservingLines(text, /<!--[\s\S]*?-->/g);
  const lines = withoutComments.split("\n");
  let fence = null;
  return lines
    .map((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (!fence && marker) {
        fence = marker[1][0];
        return "";
      }
      if (fence && line.trim().startsWith(fence.repeat(3))) {
        fence = null;
        return "";
      }
      return fence ? "" : line;
    })
    .join("\n")
    .replace(/`[^`\n]*`/g, (match) => " ".repeat(match.length));
}

function githubSlug(heading) {
  return heading
    .replace(/<[^>]+>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .toLowerCase()
    .replace(/[\u2000-\u206F\u2E00-\u2E7F\\'!"#$%&()*+,./:;<=>?@[\]^`{|}~]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function headingSlugs(text) {
  const slugs = new Set();
  const seen = new Map();
  for (const line of visibleMarkdown(text).split("\n")) {
    const match = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const base = githubSlug(match[2]);
    if (!base) continue;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    slugs.add(count === 0 ? base : `${base}-${count}`);
  }
  return slugs;
}

function lineNumber(text, index) {
  return text.slice(0, index).split("\n").length;
}

function parseDestination(raw) {
  let value = raw.trim();
  if (value.startsWith("<") && value.includes(">")) {
    value = value.slice(1, value.indexOf(">"));
  } else {
    value = value.split(/\s+/)[0] ?? "";
  }
  if (!value || value.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(value)) {
    return null;
  }
  const hashAt = value.indexOf("#");
  const queryAt = value.indexOf("?");
  let end = value.length;
  if (hashAt >= 0) end = Math.min(end, hashAt);
  if (queryAt >= 0) end = Math.min(end, queryAt);
  let hash = "";
  if (hashAt >= 0) {
    const hashEnd = queryAt > hashAt ? queryAt : value.length;
    hash = value.slice(hashAt + 1, hashEnd);
  }
  try {
    return {
      path: decodeURIComponent(value.slice(0, end)),
      hash: hash ? decodeURIComponent(hash).toLowerCase() : "",
    };
  } catch {
    return { path: value.slice(0, end), hash, brokenEncoding: true };
  }
}

function destinationsIn(text) {
  const visible = visibleMarkdown(text);
  const found = [];
  const patterns = [
    /!?\[[^\]]*\]\(([^)]+)\)/g,
    /\b(?:href|src)\s*=\s*["']([^"']+)["']/gi,
    /^\s{0,3}\[[^\]]+\]:\s+(\S+)/gm,
  ];
  for (const pattern of patterns) {
    for (const match of visible.matchAll(pattern)) {
      const destination = parseDestination(match[1]);
      if (!destination) continue;
      found.push({ ...destination, line: lineNumber(visible, match.index) });
    }
  }
  return found;
}

function insideRepo(path) {
  const rel = relative(root, path);
  return rel !== "" && !rel.startsWith("..") && !rel.split(sep).includes("..");
}

const files = walkMarkdown(root);
const slugCache = new Map();
const problems = [];
let checked = 0;

for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const link of destinationsIn(text)) {
    checked += 1;
    const where = `${relative(root, file)}:${link.line}`;
    if (link.brokenEncoding) {
      problems.push(`${where}: link target is not valid percent-encoding`);
      continue;
    }
    const target = link.path
      ? link.path.startsWith("/")
        ? resolve(root, `.${link.path}`)
        : resolve(dirname(file), link.path)
      : file;
    if (!insideRepo(target) && link.path) {
      problems.push(`${where}: ${link.path} points outside the repository`);
      continue;
    }
    let stat;
    try {
      stat = statSync(target);
    } catch {
      problems.push(`${where}: missing ${relative(root, target) || link.path}`);
      continue;
    }
    if (!link.hash) continue;
    if (stat.isDirectory()) {
      problems.push(`${where}: #${link.hash} is on a directory`);
      continue;
    }
    if (!slugCache.has(target)) slugCache.set(target, headingSlugs(readFileSync(target, "utf8")));
    if (!slugCache.get(target).has(link.hash)) {
      problems.push(`${where}: missing heading #${link.hash} in ${relative(root, target)}`);
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} broken internal Markdown link${problems.length === 1 ? "" : "s"}`);
  process.exit(1);
}

console.log(`OK: ${checked} internal Markdown links`);
