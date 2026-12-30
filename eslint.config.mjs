import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "out/**",
      "build/**",
      "coverage/**",
      ".vercel/**",
      "next-env.d.ts",
      "public/pdf.worker.min.mjs",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["tailwind.config.js"],
    rules: {
      // This config is loaded as CommonJS. require() is the import it actually uses.
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    files: ["src/**/*.{js,jsx,ts,tsx,mjs,cjs}"],
    ignores: [
      "src/app/lib/supabaseAdmin.ts",
      "src/app/lib/supabaseClient.ts",
      "src/app/lib/auth.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@supabase/supabase-js",
              importNames: ["createClient"],
              message:
                "Create Supabase clients only in src/app/lib/supabaseAdmin.ts, src/app/lib/supabaseClient.ts, or src/app/lib/auth.ts.",
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
