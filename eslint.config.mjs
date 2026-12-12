import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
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
