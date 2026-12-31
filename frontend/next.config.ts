import path from "node:path";
import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

// Load environment variables from workspace root `.env`
loadEnvConfig(path.resolve(__dirname, ".."));

/**
 * What a page may load. Scripts from anywhere else are refused; the outside services are the database
 * and the Razorpay payment window. Inline scripts stay allowed, as Next.js needs them without a nonce.
 */
function contentSecurityPolicy(): string {
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const own = configured ? [new URL(configured).origin] : [];
  const database = ["https://*.supabase.co", ...own].join(" ");
  const live = ["wss://*.supabase.co", ...own.map((origin) => origin.replace(/^http/, "ws"))].join(" ");
  // The checkout may load parts from more than one of its own addresses.
  const razorpay = "https://*.razorpay.com";
  const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${razorpay}${dev}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    `connect-src 'self' data: blob: ${database} ${live} ${razorpay}`,
    `frame-src 'self' blob: ${database} ${razorpay}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    `form-action 'self' ${razorpay}`,
  ].join("; ");
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy() },
        ],
      },
    ];
  },
  experimental: {
    cpus: 1,
    externalDir: true,
    turbopackFileSystemCacheForDev: false,
  },
};

export default nextConfig;
