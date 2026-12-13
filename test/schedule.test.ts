import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createFerries,
  DateOutOfRange,
  InvalidRoute,
  MissingAccessCode,
  RouteNotConfigured,
  ScheduleUnavailable,
  WsdotError,
  memoryStore,
  type FerriesOptions,
} from "../src/index.js";
import { fakeWsdot } from "./helpers/fake-wsdot.js";

const ACCESS_CODE = "test-access-code";
const HOUR = 60 * 60 * 1000;

const VASHON_ROUTES: FerriesOptions["routes"] = [
  ["Fauntleroy", "Vashon"],
  ["Southworth", "Vashon"],
  ["Point Defiance", "Tahlequah"],
];

function setup(options: Partial<FerriesOptions> = {}) {
  const wsdot = fakeWsdot();
  const ferries = createFerries({
    accessCode: ACCESS_CODE,
    routes: VASHON_ROUTES,
    http: wsdot.http,
    ...options,
  });
  return { ferries, wsdot };
}

/** Lets a background refresh finish. */
async function settle() {
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-20T08:00:00-08:00") });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("getSchedule", () => {
  test("returns the sailings for a terminal pair on a sailing day", async () => {
    const { ferries } = setup();

    const schedule = await ferries.getSchedule({
      from: "Fauntleroy",
      to: "Vashon",
      date: "2026-12-20",
    });

    expect(schedule.from).toBe("Fauntleroy");
    expect(schedule.to).toBe("Vashon");
    expect(schedule.sailingDay).toBe("2026-12-20");
    expect(schedule.sailings[0]).toEqual({
      departs: "2026-12-20T05:10:00-08:00",
      vessel: "Kittitas",
      notes: [],
    });
  });

  test("attaches WSF's sailing notes to the sailings they apply to", async () => {
    const { ferries } = setup();

    const { sailings } = await ferries.getSchedule({ from: "Southworth", to: "Vashon" });

    const noted = sailings.filter((s) => s.notes.length > 0);
    expect(noted.map((s) => s.departs)).toEqual([
      "2026-12-20T23:20:00-08:00",
      "2026-12-21T00:35:00-08:00",
    ]);
    expect(noted[0]?.notes).toEqual(["Via Fauntleroy, crossing time approximately 50 minutes."]);
  });

  test("a sailing day runs past midnight, and each departure keeps its true date", async () => {
    const { ferries } = setup();

    const { sailings } = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(sailings).toHaveLength(32);
    expect(sailings.at(-1)?.departs).toBe("2026-12-21T01:05:00-08:00");
  });

  test("works in both directions of a configured route", async () => {
    const { ferries } = setup();

    const there = await ferries.getSchedule({ from: "Point Defiance", to: "Tahlequah" });
    const back = await ferries.getSchedule({ from: "Tahlequah", to: "Point Defiance" });

    expect(there.sailings).toHaveLength(19);
    expect(back.sailings).toHaveLength(19);
    expect(back.sailings[0]?.departs).not.toBe(there.sailings[0]?.departs);
  });

  test("the date defaults to today's sailing day in Pacific time", async () => {
    vi.setSystemTime(new Date("2026-12-21T07:30:00Z")); // 2026-12-20 23:30 in Seattle
    const { ferries } = setup();

    const schedule = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(schedule.sailingDay).toBe("2026-12-20");
  });

  test("serves later days in the window", async () => {
    const { ferries } = setup();

    const schedule = await ferries.getSchedule({
      from: "Fauntleroy",
      to: "Vashon",
      date: "2027-01-02",
    });

    expect(schedule.sailings[0]?.departs).toBe("2027-01-02T05:10:00-08:00");
  });
});

describe("requests to WSDOT", () => {
  test("the first read of a route and day makes one request, for that route only", async () => {
    const { ferries, wsdot } = setup();

    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(wsdot.requests).toEqual(["/ferries/api/schedule/rest/schedule/2026-12-20/14"]);
  });

  test("later reads of the same route and day, either direction, use the cache", async () => {
    const { ferries, wsdot } = setup();

    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    await ferries.getSchedule({ from: "Vashon", to: "Fauntleroy" });
    await vi.advanceTimersByTimeAsync(11 * HOUR);
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(wsdot.requests).toHaveLength(1);
  });

  test("another day or route is another request", async () => {
    const { ferries, wsdot } = setup();

    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon", date: "2026-12-21" });
    await ferries.getSchedule({ from: "Southworth", to: "Vashon" });

    expect(wsdot.requests).toEqual([
      "/ferries/api/schedule/rest/schedule/2026-12-20/14",
      "/ferries/api/schedule/rest/schedule/2026-12-21/14",
      "/ferries/api/schedule/rest/schedule/2026-12-20/15",
    ]);
  });

  test("reads at the same moment share one request", async () => {
    const { ferries, wsdot } = setup();

    await Promise.all([
      ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" }),
      ferries.getSchedule({ from: "Vashon", to: "Fauntleroy" }),
      ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" }),
    ]);

    expect(wsdot.requests).toHaveLength(1);
  });

  test("after refreshEvery (12 hours by default), a read returns the cached schedule at once and refreshes it in the background", async () => {
    const { ferries, wsdot } = setup();
    const first = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    await vi.advanceTimersByTimeAsync(12 * HOUR);
    const stale = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    await settle();
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(stale).toEqual(first);
    expect(wsdot.requests).toHaveLength(2);
  });

  test("refreshEvery sets the age at which a schedule is refreshed", async () => {
    const { ferries, wsdot } = setup({ refreshEvery: 6 * HOUR });
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    await vi.advanceTimersByTimeAsync(6 * HOUR);
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    await settle();

    expect(wsdot.requests).toHaveLength(2);
  });

  test("the access code is sent with every request", async () => {
    const { ferries, wsdot } = setup();

    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(wsdot.urls[0]).toContain(`apiaccesscode=${ACCESS_CODE}`);
  });
});

describe("when WSDOT fails", () => {
  test("a read with nothing cached rejects with ScheduleUnavailable, caused by a WsdotError", async () => {
    const { ferries, wsdot } = setup();
    wsdot.failAll(true);

    const error: unknown = await ferries
      .getSchedule({ from: "Fauntleroy", to: "Vashon" })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ScheduleUnavailable);
    const cause = (error as ScheduleUnavailable).cause;
    expect(cause).toBeInstanceOf(WsdotError);
    expect(cause).toMatchObject({ status: 503, path: "/schedule/2026-12-20/14" });
  });

  test("after a failure, WSDOT isn't asked again for that route and day for a minute", async () => {
    const { ferries, wsdot } = setup();
    wsdot.failAll(true);
    await expect(ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" })).rejects.toThrow(
      ScheduleUnavailable,
    );

    await expect(ferries.getSchedule({ from: "Vashon", to: "Fauntleroy" })).rejects.toThrow(
      ScheduleUnavailable,
    );
    expect(wsdot.requests).toHaveLength(1);

    wsdot.failAll(false);
    await vi.advanceTimersByTimeAsync(60_000);
    const schedule = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    expect(schedule.sailings).toHaveLength(32);
    expect(wsdot.requests).toHaveLength(2);
  });

  test("a failed background refresh keeps serving the cached schedule", async () => {
    const { ferries, wsdot } = setup();
    const first = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    wsdot.failAll(true);

    await vi.advanceTimersByTimeAsync(12 * HOUR);
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    await settle();
    const after = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(after).toEqual(first);
    expect(wsdot.requests).toHaveLength(2); // and no retry within the minute
  });

  test("a response in an unexpected shape is never cached", async () => {
    const wsdot = fakeWsdot();
    let surprise = true;
    const http: typeof wsdot.http = (url, init) =>
      surprise
        ? Promise.resolve(new Response('{"TerminalCombos":"surprise"}'))
        : wsdot.http(url, init);
    const { ferries } = setup({ http });

    const error: unknown = await ferries
      .getSchedule({ from: "Fauntleroy", to: "Vashon" })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ScheduleUnavailable);
    expect((error as ScheduleUnavailable).cause).toMatchObject({ path: "/schedule/2026-12-20/14" });

    surprise = false;
    await vi.advanceTimersByTimeAsync(60_000);
    const schedule = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    expect(schedule.sailings).toHaveLength(32);
  });
});

describe("errors", () => {
  test("createFerries throws MissingAccessCode without an access code", () => {
    expect(() => createFerries({ accessCode: "", routes: VASHON_ROUTES })).toThrow(
      MissingAccessCode,
    );
    expect(() =>
      // A JavaScript caller can leave it out entirely.
      createFerries({ routes: VASHON_ROUTES } as unknown as FerriesOptions),
    ).toThrow(MissingAccessCode);
  });

  test("createFerries throws InvalidRoute for a pair WSF doesn't serve", () => {
    const routes = [["Fauntleroy", "Tahlequah"]] as unknown as FerriesOptions["routes"];
    expect(() => createFerries({ accessCode: ACCESS_CODE, routes })).toThrow(InvalidRoute);
  });

  test("createFerries makes no requests", () => {
    const { wsdot } = setup();
    expect(wsdot.requests).toEqual([]);
  });

  test.each([
    ["Fauntleroy", "Tahlequah"],
    ["Vashon", "Vashon"],
    ["Vashon Island", "Fauntleroy"],
  ])("getSchedule rejects %s to %s with InvalidRoute", async (from, to) => {
    const { ferries, wsdot } = setup();
    const query = { from, to } as unknown as Parameters<typeof ferries.getSchedule>[0];

    await expect(ferries.getSchedule(query)).rejects.toThrow(InvalidRoute);
    expect(wsdot.requests).toEqual([]);
  });

  test("getSchedule rejects a served pair that isn't configured with RouteNotConfigured", async () => {
    const { ferries, wsdot } = setup();

    await expect(ferries.getSchedule({ from: "Seattle", to: "Bainbridge Island" })).rejects.toThrow(
      RouteNotConfigured,
    );
    expect(wsdot.requests).toEqual([]);
  });

  test.each([
    ["before today", "2026-12-19"],
    ["after the 14-day window", "2027-01-03"],
    ["not a YYYY-MM-DD date", "12/20/2026"],
  ])("getSchedule rejects a date %s with DateOutOfRange", async (_label, date) => {
    const { ferries, wsdot } = setup();

    await expect(ferries.getSchedule({ from: "Fauntleroy", to: "Vashon", date })).rejects.toThrow(
      DateOutOfRange,
    );
    expect(wsdot.requests).toEqual([]);
  });

  test("days sets the window", async () => {
    const { ferries } = setup({ days: 2 });

    await expect(
      ferries.getSchedule({ from: "Fauntleroy", to: "Vashon", date: "2026-12-21" }),
    ).resolves.toMatchObject({ sailingDay: "2026-12-21" });
    await expect(
      ferries.getSchedule({ from: "Fauntleroy", to: "Vashon", date: "2026-12-22" }),
    ).rejects.toThrow(DateOutOfRange);
  });
});

describe("the store", () => {
  test("a store shared by two instances serves both, with one request", async () => {
    const store = memoryStore();
    const one = setup({ store });
    const two = setup({ store });

    await one.ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    const schedule = await two.ferries.getSchedule({ from: "Vashon", to: "Fauntleroy" });

    expect(schedule.sailings).toHaveLength(33);
    expect(two.wsdot.requests).toEqual([]);
  });

  test("yesterday's schedule for a route is removed when today's is fetched", async () => {
    const entries = new Map<string, string>();
    const store = {
      get: (key: string) => Promise.resolve(entries.get(key) ?? null),
      set: (key: string, value: string | null) => {
        if (value === null) entries.delete(key);
        else entries.set(key, value);
        return Promise.resolve();
      },
    };
    const { ferries } = setup({ store });
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    expect(entries.size).toBe(1);

    vi.setSystemTime(new Date("2026-12-21T08:00:00-08:00"));
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(entries.size).toBe(1);
  });
});

describe("the access code", () => {
  test("never appears in errors or the store", async () => {
    const SECRET = "secret-code-1234567890";
    const written: string[] = [];
    const inner = memoryStore();
    const store = {
      get: (key: string) => inner.get(key),
      set: async (key: string, value: string | null) => {
        written.push(key, value ?? "");
        await inner.set(key, value);
      },
    };
    const { ferries, wsdot } = setup({ accessCode: SECRET, store });
    await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    wsdot.failAll(true);

    const errors = await Promise.allSettled([
      ferries.getSchedule({ from: "Southworth", to: "Vashon" }),
      ferries.getSchedule({ from: "Fauntleroy", to: "Vashon", date: "2020-01-01" }),
      ferries.getSchedule({ from: "Seattle", to: "Bremerton" }),
    ]);

    expect(written.join("\n")).not.toContain(SECRET);
    for (const result of errors) {
      expect(result.status).toBe("rejected");
      const reason = (result as PromiseRejectedResult).reason as Error;
      expect(
        `${String(reason)} ${String(reason.cause)} ${JSON.stringify(reason.cause)}`,
      ).not.toContain(SECRET);
    }
  });
});

describe("talking to WSDOT", () => {
  test("uses the global fetch when no http is given", async () => {
    const wsdot = fakeWsdot();
    const spy = vi.fn(wsdot.http);
    vi.stubGlobal("fetch", spy);
    try {
      const ferries = createFerries({ accessCode: ACCESS_CODE, routes: VASHON_ROUTES });
      const schedule = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
      expect(schedule.sailings).toHaveLength(32);
      expect(spy).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("WSDOT being unreachable is a WsdotError with no status", async () => {
    const { ferries } = setup({ http: () => Promise.reject(new TypeError("fetch failed")) });

    const error: unknown = await ferries
      .getSchedule({ from: "Fauntleroy", to: "Vashon" })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ScheduleUnavailable);
    const cause = (error as ScheduleUnavailable).cause as WsdotError;
    expect(cause).toBeInstanceOf(WsdotError);
    expect(cause.status).toBeUndefined();
    expect(cause.message).toBe("WSDOT /schedule/2026-12-20/14 couldn't be reached.");
  });

  test("a sailing whose note list is null, or points past the notes, gets no notes", async () => {
    const departs = "/Date(1797789600000-0800)/"; // 2026-12-20 10:00 Pacific
    const body = JSON.stringify({
      TerminalCombos: [
        {
          DepartingTerminalID: 9,
          ArrivingTerminalID: 22,
          Annotations: ["A real note"],
          Times: [
            { DepartingTime: departs, VesselName: "Issaquah", AnnotationIndexes: null },
            { DepartingTime: departs, VesselName: "Issaquah", AnnotationIndexes: [5] },
          ],
        },
      ],
    });
    const { ferries } = setup({ http: () => Promise.resolve(new Response(body)) });

    const { sailings } = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(sailings).toEqual([
      { departs: "2026-12-20T10:00:00-08:00", vessel: "Issaquah", notes: [] },
      { departs: "2026-12-20T10:00:00-08:00", vessel: "Issaquah", notes: [] },
    ]);
  });

  test("a pair with no sailings that day gets an empty schedule", async () => {
    const { ferries } = setup({
      http: () => Promise.resolve(new Response('{"TerminalCombos":[]}')),
    });

    const schedule = await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });

    expect(schedule.sailings).toEqual([]);
  });
});

describe("the terminal table", () => {
  test("every pair WSF serves can be configured and read", async () => {
    // From test/fixtures/wsdot/terminalsandmates-2026-12-20.json, with "Vashon Island" as "Vashon".
    const mates = JSON.parse(
      readFileSync(
        new URL("./fixtures/wsdot/terminalsandmates-2026-12-20.json", import.meta.url),
        "utf8",
      ),
    ) as { DepartingDescription: string; ArrivingDescription: string }[];
    const name = (d: string) => (d.trim() === "Vashon Island" ? "Vashon" : d.trim());
    const routes = mates.map((m) => [name(m.DepartingDescription), name(m.ArrivingDescription)]);
    expect(routes).toHaveLength(38);

    const { ferries } = setup({
      routes: routes as unknown as FerriesOptions["routes"],
      http: () => Promise.resolve(new Response('{"TerminalCombos":[]}')),
    });
    for (const [from, to] of routes) {
      const query = { from, to } as unknown as Parameters<typeof ferries.getSchedule>[0];
      await expect(ferries.getSchedule(query)).resolves.toMatchObject({ sailings: [] });
    }
  });
});

describe("a store that fails", () => {
  test("a failed write is ScheduleUnavailable, and WSDOT isn't asked again for a minute", async () => {
    const storeError = new Error("store is down");
    const store = { get: () => Promise.resolve(null), set: () => Promise.reject(storeError) };
    const { ferries, wsdot } = setup({ store });

    const error: unknown = await ferries
      .getSchedule({ from: "Fauntleroy", to: "Vashon" })
      .catch((e: unknown) => e);
    await expect(ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" })).rejects.toThrow(
      ScheduleUnavailable,
    );

    expect(error).toBeInstanceOf(ScheduleUnavailable);
    expect((error as ScheduleUnavailable).cause).toBe(storeError);
    expect(wsdot.requests).toHaveLength(1);
  });
});
