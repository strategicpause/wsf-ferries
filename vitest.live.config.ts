import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile(".env");

// Live tests call the real WSDOT API. Run only by hand: `pnpm test:live`.
// They read WSDOT_ACCESS_CODE from the environment (a local .env, never committed).
export default defineConfig({
  test: {
    include: ["test/live/**/*.test.ts"],
  },
});
