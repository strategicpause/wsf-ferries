# Design

Status: built and tested against recorded WSDOT responses. Facts marked **checked** were confirmed against WSDOT's live API or docs on 2026-12-13. Items marked **to verify** are not confirmed. Terms in bold capitals (**Terminal**, **Route**, **Sailing**, ...) are defined in [GLOSSARY.md](../GLOSSARY.md).

## Goal

Answer one question simply: **from this Terminal to that Terminal on this Sailing day, when do the boats leave?**

WSDOT's ferry APIs are large: four services, dozens of operations, numeric IDs, .NET dates and season logic. This library doesn't wrap them one for one. It hides them behind one call, designed backwards from a page that shows riders a schedule so they can plan their trip.

## Scope

In:

- Published WSF schedules for the **Routes** the caller configures, both directions, for a window of upcoming **Sailing days**.
- WSF's **Sailing notes**, such as "Via Fauntleroy, crossing time approximately 50 minutes."
- An in-memory cache, so WSDOT is asked as rarely as possible.

Out:

- Real-time data: vehicle space, wait times, vessel positions, alerts and bulletins. Pages that need them link to WSF.
- Fares.
- The King County Water Taxi ([ADR-0001](adr/0001-wsf-only-no-water-taxi.md)).
- Arrival times. WSDOT doesn't provide them: `ArrivingTime` was `null` on every sailing **checked**.

## Public API

```ts
import { createFerries } from "wsf-ferries";

const ferries = createFerries({
  accessCode: process.env.WSDOT_ACCESS_CODE, // required
  routes: [
    ["Fauntleroy", "Vashon"],
    ["Southworth", "Vashon"],
    ["Point Defiance", "Tahlequah"],
  ], // required; each works in both directions
  days: 14, // optional, default 14
  refreshEvery: 12 * 60 * 60 * 1000, // optional, ms, default 12 h
  store, // optional, default in-memory
});

const schedule = await ferries.getSchedule({
  from: "Fauntleroy",
  to: "Vashon",
  date: "2026-12-20", // optional, default today's Sailing day
});
```

That's the whole API. `createFerries` does no I/O and starts no timer, so it's safe at module top level on any runtime, including Cloudflare Workers.

### Options

| Option         | Required | Default        | Meaning                                                                                 |
| -------------- | -------- | -------------- | --------------------------------------------------------------------------------------- |
| `accessCode`   | yes      |                | WSDOT access code. Missing or empty: `createFerries` throws `MissingAccessCode`.        |
| `routes`       | yes      |                | Terminal pairs to serve. Each works in both directions.                                 |
| `days`         | no       | 14             | How many Sailing days, starting today, can be asked for.                                |
| `refreshEvery` | no       | 12 h           | Age at which a cached schedule is refreshed in the background, the next time it's read. |
| `store`        | no       | in-memory      | Where cached schedules live (see [Store](#store)).                                      |
| `http`         | no       | global `fetch` | For tests (see [Interfaces](#interfaces)).                                              |

### Terminals and validation

- Terminals are named, not numbered: `"Fauntleroy"`, `"Vashon"`, `"Southworth"`, `"Point Defiance"`, `"Tahlequah"` and the other WSF terminals. Names follow WSF's own. The one exception is WSF's "Vashon Island", which is `"Vashon"`.
- The library maps names to WSDOT terminal and route IDs internally. **Checked** with `/terminalsandmates` and `/routes`: Fauntleroy 9, Vashon Island 22, Southworth 20, Point Defiance 16, Tahlequah 21. The routes are Fauntleroy–Vashon 14, Southworth–Vashon 15 and Point Defiance–Tahlequah 1, plus seven more for the rest of WSF.
- A Terminal pair is valid when a Route links both Terminals. TypeScript only accepts a `to` that pairs with `from`, so `["Fauntleroy", "Tahlequah"]` fails to compile. The same table rejects it at runtime with `InvalidRoute`, for JavaScript callers.
- The table is a snapshot of WSF's network: 19 terminals, 10 routes and 38 Terminal pairs. A new terminal or route needs a new release.

### Result

```ts
type Schedule = {
  from: TerminalName;
  to: TerminalName;
  sailingDay: string; // "2026-12-20"
  sailings: Sailing[]; // in departure order
};

type Sailing = {
  departs: string; // ISO 8601 with the Pacific offset, e.g. "2026-12-20T05:10:00-08:00"
  vessel: string; // e.g. "Kittitas"
  notes: string[]; // WSF's Sailing notes for this sailing; usually empty
};
```

- A **Sailing day** can run past midnight. **Checked:** the schedule for 2026-12-20, Fauntleroy → Vashon, ends with a departure at 01:05 on 2026-12-21. `departs` always carries the true date.
- A pair with no sailings that day gets an empty `sailings` list.
- Dates in and out are strings, so results survive JSON unchanged.

### Errors

All errors are typed classes that extend `FerriesError`. None of them contains the access code.

| Error                 | When                                                                                                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MissingAccessCode`   | `createFerries` without an access code                                                                                                                                                    |
| `InvalidRoute`        | A Terminal pair WSF doesn't serve, in `routes` or `getSchedule`                                                                                                                           |
| `RouteNotConfigured`  | A valid pair that isn't in `routes`                                                                                                                                                       |
| `DateOutOfRange`      | A date before today's Sailing day, after the window, or not `YYYY-MM-DD`                                                                                                                  |
| `ScheduleUnavailable` | Nothing cached for this request, and fetching it failed. Its `cause` says why.                                                                                                            |
| `WsdotError`          | The usual `cause` of `ScheduleUnavailable`. Has `path` (e.g. `/schedule/2026-12-20/14`) and `status` (absent if WSDOT couldn't be reached). Never the URL, which carries the access code. |

Validation errors are thrown before any request, so bad input never reaches WSDOT.

## Caching

Schedules change rarely, and slightly old data is fine. The rules:

- **On demand.** The first read of a Route on a Sailing day fetches that Route and day: one `/schedule/{date}/{routeId}` request, which returns both directions (**checked**). The result is cached. Later reads of either direction come from the cache.
- **Refresh in the background.** A read of a cached schedule older than `refreshEvery` gets the cached schedule at once, and one background request refreshes it.
- **One request at a time.** Reads that miss at the same moment share one request.
- **Back off after a failure.** After a failed request, or a failed store write, that Route and day isn't requested again for a minute. Reads meanwhile get the cached schedule if there is one, or `ScheduleUnavailable`.
- **Cached data outlives failures.** A failed refresh keeps the old schedule.
- **Yesterday is removed.** Each fetch deletes that Route's schedule for yesterday, which can no longer be read.
- **Only the date window is fetchable.** Dates outside today to today + `days` − 1 are rejected before any request.

Requests to WSDOT are at most one per Route, per Sailing day viewed, per `refreshEvery`, per cache. Visitor traffic beyond that never reaches WSDOT.

Facts behind these choices:

- **WSDOT sends no expiry hints. Checked:** responses carry only `Cache-Control: private`, with no `Expires`, `ETag` or `max-age`. So `refreshEvery` is fixed.
- **`/cacheflushdate` isn't used.** WSDOT's docs suggest polling it and dropping the cache when it changes. A fixed refresh age is simpler, and schedules change rarely.

### Store

The default store is an in-memory map, which lives as long as the process or serverless instance. A short-lived instance simply fetches what its visitors view. For a cache shared between instances, pass a `store`: two async callbacks backed by anything (Redis, SQL, KV):

```ts
type Store = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<void>; // null deletes
};
```

- One entry per Route and Sailing day, about 10–35 KB of JSON. Keys look like `wsf-ferries:v1:route:14:2026-12-20`.
- The library ships only the in-memory store, so it depends only on zod.
- The shared test suite in `test/store.test.ts` shows what a store must do.

## Hosting

- **Long-running server** (Node on a VPS, a container): use the defaults. Memory holds everything viewed. The first visitor to view a Route and day waits for one request, and everyone after reads memory.
- **Serverless** (for example, Cloudflare Workers or Vercel Functions): the defaults work. Each instance has its own memory and fills it on demand. Pass a shared `store` only if you want instances to share one cache.
- **Background refresh on serverless:** the refresh after `refreshEvery` runs as a promise that isn't awaited. A platform may stop or freeze an instance before it finishes. The schedule then stays stale until the next read, which is harmless.

## Interfaces

| Interface    | Purpose                | Default        | Test version                              |
| ------------ | ---------------------- | -------------- | ----------------------------------------- |
| `HttpClient` | Calls WSDOT            | Global `fetch` | Recorded responses, failures, odd shapes  |
| `Store`      | Holds cached schedules | In-memory map  | The same map, or one that counts or fails |

Time comes from the global `Date`, which tests control with Vitest's fake timers. The library imports only zod, and uses only standard APIs (`fetch`, `Intl`, `Date`). Tests never call WSDOT.

## WSDOT details

- **Dates:** the JSON uses the .NET form, for example `/Date(1797190200520-0800)/` (**checked**). That's milliseconds since the epoch plus the Pacific offset in effect. The library turns it into ISO 8601 with that offset.
- **Today:** "today's Sailing day" is the Pacific calendar date, from `Intl` with `America/Los_Angeles`. **To verify:** when WSF's Sailing day actually rolls over. Between midnight and the last late sailing, a rider may still want the previous day's schedule.
- **Time adjustments:** WSDOT's docs say `/schedule` "accounts for all contingencies, sailing date ranges and time adjustments", so the library doesn't apply `/timeadj` itself.
- **Sailing notes:** each Terminal pair in a response has a list of `Annotations`, and each sailing has `AnnotationIndexes` pointing into it. The library resolves these into each sailing's `notes`. **Checked** on 2026-12-20: 2 of 22 Southworth → Vashon sailings say "Via Fauntleroy, crossing time approximately 50 minutes", and 2 of 33 Vashon → Fauntleroy sailings say "Via Southworth, crossing time 45 minutes".
- **Validation:** every response is parsed with zod, checking only the fields used. An unexpected shape is a `WsdotError` and is never cached.
- **Access code:** WSDOT documents `apiaccesscode` as required on every operation except `/cacheflushdate`. The library requires it. **To verify:** on 2026-12-13, `/schedule`, `/routes`, `/terminalsandmates` and `/validdaterange` answered without one. The library doesn't rely on that.

## Quality checks

| Check                  | Tool                                                                                                                                         | Pre-commit   | Pre-push     | CI           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------ | ------------ |
| Secrets in git         | gitleaks (`.gitleaks.toml`)                                                                                                                  | staged files | full history | full history |
| Lint                   | ESLint with `typescript-eslint` strict, type-aware rules                                                                                     | staged files |              | yes          |
| Formatting             | Prettier                                                                                                                                     | staged files |              | yes          |
| Types                  | TypeScript `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`                                                                |              | yes          | yes          |
| Tests and coverage     | Vitest, V8 coverage, at least 90% lines, branches, functions and statements                                                                  |              | yes          | yes          |
| Runs on any runtime    | ESLint `no-restricted-imports` (only zod) and `no-restricted-globals` (no `process`, `Buffer`, ...) in `src/`, plus `scripts/check-deps.mjs` | lint         | yes          | yes          |
| What npm would publish | `scripts/check-pack.mjs`: only `dist/`, `README.md`, `LICENSE` and `package.json`, then gitleaks over the packed files                       |              |              | yes          |

- `pnpm verify` runs everything CI runs.
- Tests sit at four seams: `getSchedule` with a fake WSDOT (`test/schedule.test.ts`), the types (`test/types.test.ts`, checked by `pnpm typecheck`), the store contract (`test/store.test.ts`), and live WSDOT (`pnpm test:live`, by hand only).
- Unit tests check that the access code never appears in errors or the store.
- **Ad hoc only:** `pnpm test:workers` runs the library inside workerd, Cloudflare's runtime, via Miniflare (`scripts/smoke-workers.mjs`, `test/workers/`). It checks that `createFerries` is safe at module top level, the default `fetch` works, and `Intl` gives Pacific dates. It's not in `pnpm verify` or CI. Miniflare is pinned to version 4: version 5 uses a new configuration format that its README doesn't document yet. The compatibility date is the newest that Miniflare 4's runtime supports.
- pnpm runs dependency install scripts only for packages listed under `allowBuilds` in `pnpm-workspace.yaml`: `esbuild` and `workerd`, which download their native binaries.
- The package targets Node 22 or later (Node 20 reached end of life in April 2026). It's ESM only.

## Secrets

- The access code is a server-only secret. It's passed to `createFerries`, sent only in WSDOT request URLs, and never logged or put in errors or store keys.
- It never appears in this repository. Tests use the fake `HttpClient` and need no code.
- Live tests, run only by hand, read it from `WSDOT_ACCESS_CODE` in a local `.env`.

## Open questions

- **WSDOT terms of use and rate limits:** none are published on the API help or documentation pages (**checked**). To verify elsewhere before release.
- **When the Sailing day rolls over** (see [WSDOT details](#wsdot-details)).
