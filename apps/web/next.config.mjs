import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const edgeOrigin = (process.env.EDGE_API_ORIGIN || "http://127.0.0.1:8787").replace(/\/+$/, "");

/** @type {import("next").NextConfig} */
const nextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  transpilePackages: ["@modtunnel/shared"],
  turbopack: {
    root: path.join(__dirname, "../.."),
  },
  async rewrites() {
    return [
      {
        source: "/edge/:path*",
        destination: `${edgeOrigin}/:path*`,
      },
    ];
  },
};

export default nextConfig;
