import {
  DateOutOfRange,
  InvalidRoute,
  MissingAccessCode,
  RouteNotConfigured,
  ScheduleUnavailable,
} from "./errors.js";
import { addDays, today } from "./sailing-day.js";
import { memoryStore, type Store } from "./store.js";
import {
  routeIdFor,
  terminalId,
  type Destination,
  type Route,
  type TerminalName,
} from "./terminals.js";
import { WsdotClient, type HttpClient, type RouteSchedule } from "./wsdot.js";

export interface FerriesOptions {
  /** WSDOT access code. Required. */
  accessCode: string;
  /** Terminal pairs to serve, e.g. ["Fauntleroy", "Vashon"]. Each works in both directions. */
  routes: readonly Route[];
  /** How many Sailing days, starting today, can be asked for. Default 14. */
  days?: number;
  /**
   * Age, in milliseconds, after which a cached schedule is refreshed in the background
   * the next time it's read. Default 12 hours.
   */
  refreshEvery?: number;
  /** Where schedules are cached. Default: in this process's memory. */
  store?: Store;
  /** For tests. Default: the global `fetch`. */
  http?: HttpClient;
}

export interface Sailing {
  /** ISO 8601 with the Pacific offset, e.g. "2026-12-20T05:10:00-08:00". */
  departs: string;
  vessel: string;
  /** WSF's Sailing notes for this sailing. Usually empty. */
  notes: string[];
}

export interface Schedule {
  from: TerminalName;
  to: TerminalName;
  sailingDay: string;
  sailings: Sailing[];
}

export interface ScheduleQuery<From extends TerminalName> {
  from: From;
  to: Destination<From>;
  /** Sailing day, "YYYY-MM-DD". Default: today. */
  date?: string;
}

export interface Ferries {
  /**
   * The Schedule for a Terminal pair on a Sailing day. Comes from the cache; on a miss, fetches
   * that route and day from WSDOT (one request, both directions) and caches it.
   */
  getSchedule<From extends TerminalName>(query: ScheduleQuery<From>): Promise<Schedule>;
}

const DEFAULT_DAYS = 14;
const DEFAULT_REFRESH_EVERY = 12 * 60 * 60 * 1000;
/** After a failed request, how long before WSDOT is asked again for that route and day. */
const RETRY_AFTER_FAILURE = 60 * 1000;
const KEY_PREFIX = "wsf-ferries:v1:route:";

/** What the store holds for one route on one Sailing day. */
interface Entry {
  fetchedAt: number;
  schedules: RouteSchedule;
}

/** The WSDOT route for a Terminal pair. Checked at runtime too, for JavaScript callers. */
function routeOf(from: string, to: string): number {
  const routeId = routeIdFor(from, to);
  if (routeId === undefined) throw new InvalidRoute(`WSF has no sailings from ${from} to ${to}.`);
  return routeId;
}

export function createFerries(options: FerriesOptions): Ferries {
  // Checked at runtime too, for JavaScript callers.
  if (typeof options.accessCode !== "string" || options.accessCode.trim() === "") {
    throw new MissingAccessCode("createFerries needs a WSDOT access code (accessCode).");
  }
  for (const [from, to] of options.routes) routeOf(from, to);

  const store = options.store ?? memoryStore();
  const days = options.days ?? DEFAULT_DAYS;
  const refreshEvery = options.refreshEvery ?? DEFAULT_REFRESH_EVERY;
  // Wrapped, not passed bare: a detached `fetch` throws "Illegal invocation" on some runtimes.
  const wsdot = new WsdotClient(
    options.accessCode,
    options.http ?? ((url, init) => fetch(url, init)),
  );
  const configured = new Set(options.routes.flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]));

  const inFlight = new Map<string, Promise<Entry>>();
  const failures = new Map<string, { at: number; error: unknown }>();

  const keyFor = (routeId: number, day: string) => `${KEY_PREFIX}${String(routeId)}:${day}`;

  /** Fetches one route and day and stores it. One request at a time per key; none for a minute after a failure. */
  function fetchEntry(routeId: number, day: string): Promise<Entry> {
    const key = keyFor(routeId, day);
    const running = inFlight.get(key);
    if (running) return running;

    const failure = failures.get(key);
    if (failure && Date.now() - failure.at < RETRY_AFTER_FAILURE) {
      // Rethrows the original failure, which may come from a caller-supplied store.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject(failure.error);
    }

    const fetching = (async () => {
      try {
        const entry: Entry = {
          fetchedAt: Date.now(),
          schedules: await wsdot.routeSchedule(day, routeId),
        };
        await store.set(key, JSON.stringify(entry));
        await store.set(keyFor(routeId, addDays(today(), -1)), null); // yesterday's, no longer readable
        failures.delete(key);
        return entry;
      } catch (error) {
        failures.set(key, { at: Date.now(), error });
        throw error;
      } finally {
        inFlight.delete(key);
      }
    })();
    inFlight.set(key, fetching);
    return fetching;
  }

  return {
    async getSchedule({ from, to, date }) {
      const routeId = routeOf(from, to);
      if (!configured.has(`${from}>${to}`)) {
        throw new RouteNotConfigured(`${from} to ${to} isn't in the configured routes.`);
      }
      const first = today();
      const last = addDays(first, days - 1);
      const day = date ?? first;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < first || day > last) {
        throw new DateOutOfRange(
          `Sailing day must be "YYYY-MM-DD" from ${first} to ${last}. Got "${day}".`,
        );
      }

      const cached = await store.get(keyFor(routeId, day));
      let entry: Entry;
      if (cached === null) {
        try {
          entry = await fetchEntry(routeId, day);
        } catch (error) {
          throw new ScheduleUnavailable(`No schedule for ${from} to ${to} on ${day} yet.`, {
            cause: error,
          });
        }
      } else {
        entry = JSON.parse(cached) as Entry;
        if (Date.now() - entry.fetchedAt >= refreshEvery) {
          // Refresh in the background; this reader gets the cached schedule now.
          fetchEntry(routeId, day).catch(() => undefined);
        }
      }

      const sailings =
        entry.schedules[`${String(terminalId(from))}-${String(terminalId(to))}`] ?? [];
      return { from, to, sailingDay: day, sailings };
    },
  };
}
