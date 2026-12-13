// Fails unless the published package depends on zod and nothing else (CLAUDE.md rule 3).
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const runtime = [
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
  ...Object.keys(pkg.optionalDependencies ?? {}),
];

if (runtime.length !== 1 || runtime[0] !== "zod") {
  console.error(`Runtime dependencies must be exactly [zod]. Found: [${runtime.join(", ")}]`);
  process.exit(1);
}
console.log("Dependencies OK: zod only.");
