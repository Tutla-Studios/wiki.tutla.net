const isDev = process.env.NODE_ENV !== "production";

// Content-Security-Policy.
// - script-src needs 'unsafe-inline' (Next's inline bootstrap scripts, no nonce
//   setup) and 'unsafe-eval' (next-mdx-remote evaluates compiled MDX in the browser).
// - img-src allows any https image because pages embed images from GitHub
//   (raw.githubusercontent.com) and other hosts.
// - frame-src: only same-origin embeds (public/content/**/embed.html). Add hosts
//   here if pages start embedding e.g. YouTube.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'unsafe-eval'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // The wiki never uses next/image. Turning the optimizer off removes the
  // /_next/image endpoint and its sharp/libvips attack surface (several
  // unauthenticated-RCE advisories in 2026 were in that code path).
  images: { unoptimized: true },
  productionBrowserSourceMaps: false,
  // Next keeps next-mdx-remote outside its server bundle by default, which
  // gives it a second copy of React during server rendering ("reading
  // 'useState' of null"). Bundling it lets pages render on the server.
  transpilePackages: ["next-mdx-remote"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
