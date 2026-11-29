import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

// The repository is the root: its node_modules hold Next.js, and its dist the package under test.
const root = fileURLToPath(new URL("../..", import.meta.url));

const config: NextConfig = {
  // The same as base-path.ts, which the application reads: Next compiles this file alone, so it cannot import it.
  basePath: "/app",
  turbopack: { root },
  outputFileTracingRoot: root,
  // ioredis and undici are Node.js clients: loaded as they are, not bundled.
  serverExternalPackages: ["ioredis", "undici"],
};

export default config;
