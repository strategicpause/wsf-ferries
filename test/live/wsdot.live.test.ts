// Live tests against the real WSDOT API. Run by hand only: `pnpm test:live`.
// They need WSDOT_ACCESS_CODE in a local .env (gitignored). Without it they're skipped.
// They catch WSDOT changing its response format, terminal IDs or Terminal pairs.
import { describe, expect, test } from "vitest";
import { createFerries, type FerriesOptions } from "../../src/index.js";

const accessCode = process.env.WSDOT_ACCESS_CODE ?? "";

describe.skipIf(accessCode === "")("live WSDOT", () => {
  test("today's Vashon schedules load and look right", { timeout: 60_000 }, async () => {
    const ferries = createFerries({
      accessCode,
      routes: [
        ["Fauntleroy", "Vashon"],
        ["Southworth", "Vashon"],
        ["Point Defiance", "Tahlequah"],
      ],
    });

    const queries = [
      { from: "Fauntleroy", to: "Vashon" },
      { from: "Vashon", to: "Southworth" },
      { from: "Tahlequah", to: "Point Defiance" },
    ] as const;
    for (const query of queries) {
      const schedule = await ferries.getSchedule(query);
      expect(schedule.sailings.length).toBeGreaterThan(0);
      for (const sailing of schedule.sailings) {
        expect(sailing.departs).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00-0[78]:00$/);
        expect(sailing.vessel).not.toBe("");
      }
    }
  });

  test("the built-in terminal pairs match WSDOT's", { timeout: 30_000 }, async () => {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(
      new Date(),
    );
    const response = await fetch(
      `https://www.wsdot.wa.gov/ferries/api/schedule/rest/terminalsandmates/${day}?apiaccesscode=${encodeURIComponent(accessCode)}`,
      { headers: { Accept: "application/json" } },
    );
    expect(response.status).toBe(200);
    const mates = (await response.json()) as {
      DepartingDescription: string;
      ArrivingDescription: string;
    }[];
    const name = (d: string) => (d.trim() === "Vashon Island" ? "Vashon" : d.trim());

    for (const m of mates) {
      const route = [
        name(m.DepartingDescription),
        name(m.ArrivingDescription),
      ] as unknown as FerriesOptions["routes"][number];
      // Throws InvalidRoute if WSDOT serves a pair the library doesn't know.
      createFerries({ accessCode, routes: [route] });
    }
    expect(mates).toHaveLength(38);
  });
});
