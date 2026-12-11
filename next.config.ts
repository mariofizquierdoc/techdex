import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // react-pdf ships its own font and layout engines; load it from node_modules instead of bundling it.
  serverExternalPackages: ["@react-pdf/renderer"],
  experimental: {
    // Signed actas are uploaded through server actions: allow scans up to 10 MB plus form overhead.
    serverActions: { bodySizeLimit: "12mb" },
    // The middleware (login check) also buffers request bodies, 10 MB by default; keep it in step.
    middlewareClientMaxBodySize: "12mb",
  },
};

export default nextConfig;
