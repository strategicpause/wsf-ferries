# wsf-ferries

Washington State Ferries schedules for TypeScript, made simple. Ask "from this terminal to that terminal on this day", and get the departure times. The library handles the [WSDOT ferries APIs](https://wsdot.wa.gov/ferries/api/schedule/documentation/rest.html), caching, and refreshing.

> **Status:** built and tested against recorded WSDOT responses. Not yet published to npm. See [docs/design.md](docs/design.md).

## Goals

- **Simple.** One call, named terminals, plain JSON results. No WSDOT IDs, .NET dates or season logic.
- **Gentle on WSDOT.** Only schedules someone views are fetched: one request per route and day, refreshed at most every 12 hours by default. Visitor traffic beyond that never reaches WSDOT.
- **Keeps working when WSDOT doesn't.** Cached schedules keep being served if WSDOT fails.
- **Runs anywhere.** Long-running Node servers and serverless hosts. The only dependency is zod.

## Example

```ts
import { createFerries } from "wsf-ferries";

const ferries = createFerries({
  accessCode: process.env.WSDOT_ACCESS_CODE,
  routes: [
    ["Fauntleroy", "Vashon"],
    ["Southworth", "Vashon"],
    ["Point Defiance", "Tahlequah"],
  ],
});

const schedule = await ferries.getSchedule({
  from: "Fauntleroy",
  to: "Vashon",
  date: "2026-12-20", // optional, default today
});
// {
//   from: "Fauntleroy", to: "Vashon", sailingDay: "2026-12-20",
//   sailings: [{ departs: "2026-12-20T05:10:00-08:00", vessel: "Kittitas", notes: [] }, ...]
// }
```

- Each route works in both directions. Dates up to 14 days ahead can be asked for by default (`days`).
- Terminal pairs WSF doesn't serve, such as Fauntleroy to Tahlequah, are rejected by the types and at runtime.
- `notes` holds WSF's own warnings for a sailing, such as "Via Fauntleroy, crossing time approximately 50 minutes."
- WSDOT doesn't publish arrival times, so there are none.

## Errors

Errors are typed, so a page can catch them and show a fallback, such as a link to WSF's schedule:

```ts
import { ScheduleUnavailable } from "wsf-ferries";

try {
  return await ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
} catch (error) {
  if (error instanceof ScheduleUnavailable) return null; // show "See the WSF schedule" instead
  throw error;
}
```

`ScheduleUnavailable` means nothing was cached and WSDOT couldn't be reached. The others (`InvalidRoute`, `RouteNotConfigured`, `DateOutOfRange`, `MissingAccessCode`) mean the call itself was wrong. Details are in [docs/design.md](docs/design.md#errors).

## Caching and hosting

- **How it caches:** the first request for a route on a day fetches it from WSDOT (one request covers both directions) and keeps it in memory. After `refreshEvery` (12 hours by default), the next read still answers at once from memory and refreshes in the background.
- **Long-running server:** works as is.
- **Serverless (for example, Cloudflare Workers or Vercel):** works as is. Each instance fills its own memory as visitors view schedules. To share one cache between instances, pass a `store`: two async functions, `get(key)` and `set(key, value)`, backed by Redis, SQL or similar.

## Not included

Real-time data (vehicle space, wait times, vessel positions, alerts), fares, and the King County Water Taxi ([why](docs/adr/0001-wsf-only-no-water-taxi.md)).

## Access code

The WSDOT APIs need a free access code. Register an email address at the [WSDOT Traveler Information API](https://www.wsdot.wa.gov/traffic/api) page. The library requires it. Keep it out of git and out of the browser: the library only ever runs on a server.

## Development

Needs Node 22 or later, pnpm, gitleaks and lefthook. Set up once per clone:

```sh
brew install gitleaks lefthook   # or install them another way
pnpm install
lefthook install
```

| Command                     | What it does                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm test`                 | Unit tests with coverage (fails below 90%). Tests never call WSDOT.                                       |
| `pnpm lint` / `pnpm format` | ESLint / Prettier                                                                                         |
| `pnpm typecheck`            | TypeScript, strict                                                                                        |
| `pnpm verify`               | Everything CI runs: format, lint, types, dependency check, tests, build, package check                    |
| `pnpm test:live`            | Optional tests against the real WSDOT API. Needs `WSDOT_ACCESS_CODE` in a local `.env`. Run by hand only. |
| `pnpm test:workers`         | A smoke test in workerd, Cloudflare's runtime, via Miniflare. Run by hand only. Never calls WSDOT.        |

Git hooks run gitleaks, lint and format checks on every commit, and gitleaks, type check and tests on every push. CI (`.github/workflows/ci.yml` and `secret-scan.yml`) runs them again, and also checks that the npm package holds only built code and no secrets. GitHub's own secret scanning with push protection is on for this repository. Never skip the hooks with `--no-verify`.

Words used in the code and docs are defined in [GLOSSARY.md](GLOSSARY.md).

## License

[MIT](LICENSE). Reuse is welcome.

This project is not affiliated with or endorsed by WSDOT or Washington State Ferries. Ferry data comes from WSDOT and is subject to its terms of use.
