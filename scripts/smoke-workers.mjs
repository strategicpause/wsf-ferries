// Ad hoc smoke test: runs the library inside workerd (Cloudflare Workers' runtime) via Miniflare.
// Usage: pnpm test:workers. Not part of `pnpm verify` or CI. Never calls WSDOT: Miniflare
// intercepts the worker's outgoing fetch and answers from a recorded fixture.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

const fixture = readFileSync(
  new URL("../test/fixtures/wsdot/schedule-2026-12-20-route-14.json", import.meta.url),
  "utf8",
);

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../test/workers/smoke-worker.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "neutral",
  write: false,
});

const outbound = [];
const mf = new Miniflare({
  modules: true,
  script: bundle.outputFiles[0].text,
  compatibilityDate: "2026-08-06",
  outboundService: (request) => {
    outbound.push(new URL(request.url).pathname);
    return new Response(fixture, { headers: { "Content-Type": "application/json" } });
  },
});

try {
  const response = await mf.dispatchFetch("http://localhost/");
  const body = await response.json();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(
    new Date(),
  );

  const failures = [];
  if (response.status !== 200)
    failures.push(`status ${String(response.status)}: ${JSON.stringify(body)}`);
  if (body.sailingDay !== today) failures.push(`sailingDay ${body.sailingDay}, expected ${today}`);
  if (body.count !== 32) failures.push(`${String(body.count)} sailings, expected 32`);
  if (body.first?.departs !== "2026-12-20T05:10:00-08:00")
    failures.push(`first departs ${body.first?.departs}`);
  if (body.reverseCount !== 33)
    failures.push(`${String(body.reverseCount)} reverse sailings, expected 33`);
  if (outbound.length !== 1)
    failures.push(`${String(outbound.length)} outgoing requests, expected 1`);

  if (failures.length > 0) {
    console.error(`Workers smoke test FAILED:\n  ${failures.join("\n  ")}`);
    process.exitCode = 1;
  } else {
    console.log(
      `Workers smoke test passed in workerd: ${String(body.count)} sailings, 1 request (${outbound[0]}).`,
    );
  }
} finally {
  await mf.dispose();
}
