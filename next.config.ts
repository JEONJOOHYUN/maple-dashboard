import type { NextConfig } from "next";

// Plain safety headers on every answer. No Content-Security-Policy: the theme script, Clarity and the pinball
// engine (wasm) would each need their own allowances, and a wrong one breaks a page without a sign. Vercel adds HSTS.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    // box2d-wasm (pinball) has Emscripten code that requires fs / path only when it runs in Node.
    resolveAlias: {
      fs: { browser: "./lib/empty-module.ts" },
      path: { browser: "./lib/empty-module.ts" },
    },
  },
};

export default nextConfig;
