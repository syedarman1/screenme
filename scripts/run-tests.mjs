// Local runs may skip the database tests. CI fails if any test is skipped.
import { spawn } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const tsxCli = fileURLToPath(
  new URL("../node_modules/tsx/dist/cli.mjs", import.meta.url),
);

export function isCi(env = process.env) {
  return env.CI === "true" || env.CI === "1";
}

export function readSkippedCount(tap) {
  if (typeof tap !== "string") return null;
  const matches = [...tap.matchAll(/^# skipped (\d+)\s*$/gm)];
  if (matches.length === 0) return null;
  return Number(matches[matches.length - 1][1]);
}

export function exitCodeForTestRun({ ci, tap, testCode }) {
  if (typeof testCode === "number" && testCode !== 0) return testCode;
  if (testCode == null) return 1;
  if (!ci) return 0;
  const skipped = readSkippedCount(tap ?? "");
  if (skipped === null || skipped > 0) return 1;
  return 0;
}

function listTests() {
  return readdirSync("tests")
    .filter((name) => name.endsWith(".test.ts"))
    .sort()
    .map((name) => `tests/${name}`);
}

function skipFailureMessage(tap) {
  const skipped = readSkippedCount(tap);
  if (skipped === null) {
    return "CI could not read the skipped-test count from the TAP report, so the run failed closed.";
  }
  return `CI failed because ${skipped} test(s) were skipped. Every test must run in CI.`;
}

function run() {
  const dir = mkdtempSync(join(tmpdir(), "screenme-test-"));
  const tapFile = join(dir, "report.tap");
  const child = spawn(
    process.execPath,
    [
      tsxCli,
      "--test",
      "--test-reporter=spec",
      "--test-reporter-destination=stdout",
      "--test-reporter=tap",
      `--test-reporter-destination=${tapFile}`,
      ...listTests(),
      ...process.argv.slice(2),
    ],
    { stdio: "inherit" },
  );

  child.on("error", (error) => {
    console.error(error);
    rmSync(dir, { recursive: true, force: true });
    process.exit(1);
  });

  child.on("exit", (code, signal) => {
    let tap = "";
    try {
      tap = readFileSync(tapFile, "utf8");
    } catch {
      tap = "";
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const testCode = signal ? null : code;
    const ci = isCi();
    const exitCode = exitCodeForTestRun({ ci, tap, testCode });
    if (ci && exitCode !== 0 && (testCode === 0 || testCode === null)) {
      console.error(skipFailureMessage(tap));
    }
    process.exit(exitCode);
  });
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return fileURLToPath(import.meta.url) === realpathSync(entry);
  } catch {
    return false;
  }
}

if (isDirectRun()) run();
