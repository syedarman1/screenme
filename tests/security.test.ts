import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { ESLint } from "eslint";
import nextConfig from "../next.config";

const require = createRequire(import.meta.url);
const { getPathMatch } = require("next/dist/shared/lib/router/utils/path-match") as {
  getPathMatch: (
    source: string,
    options: {
      strict?: boolean;
      removeUnnamedParams?: boolean;
      sensitive?: boolean;
      regexModifier?: (regex: string) => string;
    },
  ) => (pathname: string) => false | Record<string, string | string[]>;
};
const { modifyRouteRegex } = require("next/dist/lib/redirect-status") as {
  modifyRouteRegex: (regex: string) => string;
};

const root = path.resolve(import.meta.dirname, "..");

async function routeFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return routeFiles(full);
      return entry.name === "route.ts" ? [full] : [];
    }),
  );
  return files.flat();
}

function matches(source: string, pathname: string) {
  const match = getPathMatch(source, {
    strict: true,
    removeUnnamedParams: true,
    sensitive: false,
    regexModifier: (regex) => modifyRouteRegex(regex),
  });
  return Boolean(match(pathname));
}

type HeaderRule = {
  source: string;
  headers: { key: string; value: string }[];
};

async function headerRules(nodeEnv: "production" | "development") {
  const env = process.env as { NODE_ENV?: string };
  const previous = env.NODE_ENV;
  env.NODE_ENV = nodeEnv;
  try {
    const headers = nextConfig.headers;
    if (!headers) throw new Error("next.config headers() is missing");
    return (await headers()) as HeaderRule[];
  } finally {
    env.NODE_ENV = previous;
  }
}

function effective(rules: HeaderRule[], pathname: string) {
  const headers = new Map<string, string>();
  for (const rule of rules) {
    if (!matches(rule.source, pathname)) continue;
    for (const header of rule.headers) headers.set(header.key.toLowerCase(), header.value);
  }
  return headers;
}

function directive(policy: string, name: string) {
  const part = policy
    .split(";")
    .map((item) => item.trim())
    .find((item) => item === name || item.startsWith(`${name} `));
  assert.ok(part, `${name} missing from ${policy}`);
  return part;
}

const pages = ["/", "/contact", "/login", "/dashboard", "/resume", "/api/contact", "/api/resumes"];

test("API routes do not return Access-Control-Allow-Origin: *", async () => {
  const files = await routeFiles(path.join(root, "src/app/api"));
  assert.ok(files.length > 10);
  for (const file of files) {
    const source = await readFile(file, "utf8");
    assert.doesNotMatch(
      source,
      /['"]Access-Control-Allow-Origin['"]\s*:\s*['"]\*['"]/,
      `${path.relative(root, file)} returns a wildcard CORS origin`,
    );
  }
});

test("resume route uses the shared Supabase client and does not log raw errors", async () => {
  const source = await readFile(path.join(root, "src/app/api/resumes/route.ts"), "utf8");
  assert.match(source, /supabaseAdmin/);
  assert.match(source, /getAuthenticatedUser/);
  assert.doesNotMatch(source, /@supabase\/supabase-js/);
  assert.doesNotMatch(source, /export async function OPTIONS/);
  const logs = source.match(/console\.error\([^;]*\)/g) ?? [];
  assert.ok(logs.length > 0);
  for (const log of logs) {
    const argument = log.slice("console.error(".length, -1);
    assert.equal(argument.includes(","), false, log);
    assert.doesNotMatch(argument, /\berror\b/);
  }
});

test("createClient from @supabase/supabase-js is rejected outside the supabase libs", async () => {
  const eslint = new ESLint({ cwd: root });
  const violation = await eslint.lintText(
    'import { createClient } from "@supabase/supabase-js";\nexport const client = createClient("https://example.supabase.co", "key");\n',
    { filePath: path.join(root, "src/app/api/direct-supabase-client.ts") },
  );
  assert.ok(
    violation[0]?.messages.some((message) => message.ruleId === "no-restricted-imports"),
    JSON.stringify(violation[0]?.messages),
  );

  const typeOnly = await eslint.lintText(
    'import type { User } from "@supabase/supabase-js";\nexport type Account = User;\n',
    { filePath: path.join(root, "src/app/api/supabase-type-only.ts") },
  );
  assert.equal(
    typeOnly[0]?.messages.some((message) => message.ruleId === "no-restricted-imports"),
    false,
    JSON.stringify(typeOnly[0]?.messages),
  );

  const allowed = await eslint.lintFiles([
    "src/app/lib/supabaseAdmin.ts",
    "src/app/lib/supabaseClient.ts",
    "src/app/lib/auth.ts",
  ]);
  for (const result of allowed) {
    assert.deepEqual(
      result.messages.filter((message) => message.ruleId === "no-restricted-imports"),
      [],
      result.filePath,
    );
  }
});

test("baseline security headers cover ordinary routes and checkout", async () => {
  for (const nodeEnv of ["production", "development"] as const) {
    const rules = await headerRules(nodeEnv);
    assert.deepEqual(
      rules.map((rule) => rule.source),
      ["/(.*)", "/checkout"],
    );
    for (const pathname of pages) {
      const headers = effective(rules, pathname);
      assert.equal(headers.get("x-content-type-options"), "nosniff", pathname);
      assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin", pathname);
      assert.equal(headers.get("x-frame-options"), "SAMEORIGIN", pathname);
      assert.match(headers.get("permissions-policy") ?? "", /microphone=\(self\)/);
      assert.match(headers.get("permissions-policy") ?? "", /camera=\(\)/);
      const policy = headers.get("content-security-policy") ?? "";
      assert.match(directive(policy, "default-src"), /'self'/);
      assert.match(directive(policy, "script-src"), /'self'/);
      assert.match(directive(policy, "script-src"), /'unsafe-inline'/);
      assert.match(directive(policy, "style-src"), /fonts\.googleapis\.com/);
      assert.match(directive(policy, "font-src"), /fonts\.gstatic\.com/);
      assert.match(directive(policy, "connect-src"), /https:\/\/\*\.supabase\.co/);
      assert.match(directive(policy, "connect-src"), /wss:\/\/\*\.supabase\.co/);
      assert.match(directive(policy, "frame-ancestors"), /'self'/);
      assert.match(directive(policy, "object-src"), /'none'/);
      assert.match(directive(policy, "form-action"), /'self'/);
      assert.doesNotMatch(policy, /maps\.googleapis\.com/);
      assert.equal(policy.includes("'unsafe-eval'"), nodeEnv === "development", pathname);
      assert.equal(
        directive(policy, "script-src").includes("https://va.vercel-scripts.com"),
        nodeEnv === "development",
        pathname,
      );
      if (nodeEnv === "development") {
        assert.match(directive(policy, "connect-src"), /ws:\/\/localhost:\*/);
      }
    }

    const home = effective(rules, "/").get("content-security-policy") ?? "";
    assert.doesNotMatch(directive(home, "script-src"), /stripe\.com/);
    assert.match(directive(home, "frame-src"), /'self'/);
    assert.doesNotMatch(directive(home, "frame-src"), /stripe\.com/);

    const checkout = effective(rules, "/checkout").get("content-security-policy") ?? "";
    for (const source of [
      "https://*.stripe.com",
      "https://*.stripecdn.com",
      "https://link.com",
      "https://*.link.com",
    ]) {
      assert.ok(checkout.includes(source), source);
    }
    assert.match(directive(checkout, "script-src"), /https:\/\/\*\.stripe\.com/);
    assert.match(directive(checkout, "frame-src"), /https:\/\/\*\.stripe\.com/);
    assert.match(directive(checkout, "connect-src"), /https:\/\/\*\.supabase\.co/);
    assert.doesNotMatch(checkout, /maps\.googleapis\.com/);
    assert.equal(matches("/checkout", "/"), false);
    assert.equal(matches("/(.*)", "/checkout"), true);
    assert.equal(matches("/checkout", "/checkout/"), true);
  }
});
