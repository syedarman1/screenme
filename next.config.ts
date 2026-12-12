// next.config.js (or next.config.ts)
import type { NextConfig } from "next";

// Next applies every matching header rule and keeps the last value for a repeated
// key, so /(.*) is listed before /checkout and checkout only replaces the CSP.
function contentSecurityPolicy(development: boolean, checkout: boolean) {
  const script = [
    "'self'",
    // Next.js hydration bootstrap and the theme script in the root layout.
    "'unsafe-inline'",
    development ? "'unsafe-eval'" : "",
    // @vercel/analytics loads va.vercel-scripts.com in development. Production
    // uses the same-origin /_vercel/insights/script.js, which 'self' already allows.
    development ? "https://va.vercel-scripts.com" : "",
    checkout ? "https://*.stripe.com" : "",
  ];
  const connect = [
    "'self'",
    // Auth, confirmation resend, and Realtime. Resend itself is Supabase SMTP
    // and is never called from the browser.
    "https://*.supabase.co",
    "wss://*.supabase.co",
    development ? "ws://localhost:*" : "",
    development ? "ws://127.0.0.1:*" : "",
    ...(checkout
      ? ["https://*.stripe.com", "https://link.com", "https://*.link.com"]
      : []),
  ];
  const frame = checkout
    ? [
        "https://*.stripe.com",
        "https://*.stripecdn.com",
        "https://link.com",
        "https://*.link.com",
      ]
    : ["'self'"];
  const img = [
    "'self'",
    "data:",
    ...(checkout
      ? [
          "https://*.stripe.com",
          "https://*.stripecdn.com",
          "https://*.link.com",
        ]
      : []),
  ];
  return [
    "default-src 'self'",
    `script-src ${script.filter(Boolean).join(" ")}`,
    `frame-src ${frame.join(" ")}`,
    `connect-src ${connect.filter(Boolean).join(" ")}`,
    // Tailwind and style attributes, plus the IBM Plex stylesheet.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src ${img.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
    "form-action 'self'",
  ].join("; ");
}

const securityHeaders = (development: boolean, checkout: boolean) => [
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  // Interview practice records from this origin. Camera and location are unused.
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), microphone=(self)",
  },
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy(development, checkout),
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: process.cwd(),

  async headers() {
    const development = process.env.NODE_ENV === "development";
    return [
      { source: "/(.*)", headers: securityHeaders(development, false) },
      { source: "/checkout", headers: securityHeaders(development, true) },
    ];
  },

  webpack(config) {
    // 1. Stub out Node‑only modules so pdfjs-dist doesn't pull in `canvas`
    config.resolve.fallback = {
      ...(config.resolve.fallback ?? {}),
      canvas: false,
      fs: false,
      path: false,
    };

    // 2. Emit pdf.worker(.entry).js as a static asset
    config.module.rules.push({
      test: /pdf\.worker(\.entry)?\.(js|ts)$/,
      type: "asset/resource",
      generator: {
        filename: "static/chunks/[hash][ext]",
      },
    });

    return config;
  },
};

export default nextConfig;
