# WSDOT fixtures

Real responses from the WSDOT Schedule API, recorded on 2026-12-13. They were requested without an access code, so none appears in them (CLAUDE.md rule 2).

- `schedule-2026-12-20-route-{id}.json`: `/schedule/2026-12-20/{routeId}` for Point Defiance–Tahlequah (1), Fauntleroy–Vashon (14) and Southworth–Vashon (15). Each holds both directions.
- `routes-2026-12-20.json`: `/routes/2026-12-20`, the source of the built-in route IDs.
- `terminalsandmates-2026-12-20.json`: `/terminalsandmates/2026-12-20`, the source of the built-in terminal IDs and Terminal pairs.

Also checked on 2026-12-13, not kept: `/schedule/2026-12-20/9` (Anacortes / San Juan Islands) returns all 20 pairs among Anacortes, Friday Harbor, Lopez Island, Orcas Island and Shaw Island.
