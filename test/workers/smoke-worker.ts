// Runs inside workerd (Cloudflare's runtime) via `pnpm test:workers`. Not part of CI.
// createFerries is called at module top level, where Workers forbid I/O and timers,
// and the default global fetch is used (the smoke script intercepts it).
import { createFerries } from "../../src/index.js";

const ferries = createFerries({
  accessCode: "smoke-test-code",
  routes: [["Fauntleroy", "Vashon"]],
});

export default {
  async fetch(): Promise<Response> {
    const schedule = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    const again = await ferries.getSchedule({ from: "Vashon", to: "Fauntleroy" });
    return Response.json({
      sailingDay: schedule.sailingDay,
      count: schedule.sailings.length,
      first: schedule.sailings[0],
      reverseCount: again.sailings.length,
    });
  },
};
