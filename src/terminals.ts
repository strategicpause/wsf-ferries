// WSF terminals and routes. Snapshot of WSDOT's /terminalsandmates and /routes for 2026-12-20
// (test/fixtures/wsdot). A Terminal pair is valid when a route links both Terminals, and works in
// both directions. One WSDOT request for a route returns every pair on it.

const TERMINAL_IDS = {
  Anacortes: 1,
  "Bainbridge Island": 3,
  Bremerton: 4,
  Clinton: 5,
  Seattle: 7,
  Edmonds: 8,
  Fauntleroy: 9,
  "Friday Harbor": 10,
  Coupeville: 11,
  Kingston: 12,
  "Lopez Island": 13,
  Mukilteo: 14,
  "Orcas Island": 15,
  "Point Defiance": 16,
  "Port Townsend": 17,
  "Shaw Island": 18,
  Southworth: 20,
  Tahlequah: 21,
  Vashon: 22,
} as const;

/** WSDOT route IDs and the Terminals each route links. */
const ROUTES = [
  { id: 1, terminals: ["Point Defiance", "Tahlequah"] },
  { id: 3, terminals: ["Seattle", "Bremerton"] },
  { id: 5, terminals: ["Seattle", "Bainbridge Island"] },
  { id: 6, terminals: ["Edmonds", "Kingston"] },
  { id: 7, terminals: ["Mukilteo", "Clinton"] },
  { id: 8, terminals: ["Port Townsend", "Coupeville"] },
  {
    id: 9,
    terminals: ["Anacortes", "Friday Harbor", "Lopez Island", "Orcas Island", "Shaw Island"],
  },
  { id: 13, terminals: ["Fauntleroy", "Southworth"] },
  { id: 14, terminals: ["Fauntleroy", "Vashon"] },
  { id: 15, terminals: ["Southworth", "Vashon"] },
] as const satisfies readonly { id: number; terminals: readonly (keyof typeof TERMINAL_IDS)[] }[];

/** A WSF Terminal, by name. */
export type TerminalName = keyof typeof TERMINAL_IDS;

type RouteTerminals = (typeof ROUTES)[number]["terminals"];

/** The Terminals that `From` has direct sailings to. */
export type Destination<From extends TerminalName> = RouteTerminals extends infer T
  ? T extends readonly (infer Name)[]
    ? From extends Name
      ? Exclude<Name, From>
      : never
    : never
  : never;

/** A Terminal pair WSF serves, as `[from, to]`. */
export type Route = { [F in TerminalName]: readonly [F, Destination<F>] }[TerminalName];

export function terminalId(name: TerminalName): number {
  return TERMINAL_IDS[name];
}

/** The WSDOT route linking two Terminals, or undefined if WSF doesn't serve the pair. */
export function routeIdFor(from: string, to: string): number | undefined {
  if (from === to) return undefined;
  const terminals = (r: (typeof ROUTES)[number]) => r.terminals as readonly string[];
  return ROUTES.find((r) => terminals(r).includes(from) && terminals(r).includes(to))?.id;
}
