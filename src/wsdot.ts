// Everything that knows WSDOT's URLs and response shapes.
import { z } from "zod";
import { WsdotError } from "./errors.js";

const BASE_URL = "https://www.wsdot.wa.gov/ferries/api/schedule/rest";

/** Fetch-compatible HTTP function. Defaults to the global `fetch`. */
export type HttpClient = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<Response>;

const WSDOT_DATE = /^\/Date\(-?\d+[-+]\d{4}\)\/$/;

/** A WSDOT date: `/Date(1797769200000-0800)/`, milliseconds since the epoch plus the offset in effect. */
const wsdotDate = z.string().regex(WSDOT_DATE);

/** Turns a validated `/Date(1797769200000-0800)/` into `2026-12-20T05:10:00-08:00`. */
function toIsoWithOffset(value: string): string {
  const inner = value.slice("/Date(".length, -")/".length); // "1797769200000-0800"
  const ms = Number(inner.slice(0, -5));
  const sign = inner.slice(-5, -4);
  const hh = inner.slice(-4, -2);
  const mm = inner.slice(-2);
  const offsetMinutes = (sign === "-" ? -1 : 1) * (Number(hh) * 60 + Number(mm));
  const local = new Date(ms + offsetMinutes * 60_000).toISOString().slice(0, 19);
  return `${local}${sign}${hh}:${mm}`;
}

// Only the fields the library uses.
const scheduleResponse = z.object({
  TerminalCombos: z.array(
    z.object({
      DepartingTerminalID: z.number(),
      ArrivingTerminalID: z.number(),
      Annotations: z.array(z.string()),
      Times: z.array(
        z.object({
          DepartingTime: wsdotDate,
          VesselName: z.string(),
          AnnotationIndexes: z.array(z.number()).nullable(),
        }),
      ),
    }),
  ),
});

export interface WsdotSailing {
  departs: string;
  vessel: string;
  notes: string[];
}

/** Sailings for every Terminal pair on a route, keyed "fromId-toId". */
export type RouteSchedule = Record<string, WsdotSailing[]>;

export class WsdotClient {
  constructor(
    private readonly accessCode: string,
    private readonly http: HttpClient,
  ) {}

  /** Every Terminal pair's sailings on one route for one Sailing day: both directions in one request. */
  async routeSchedule(day: string, routeId: number): Promise<RouteSchedule> {
    const body = await this.get(`/schedule/${day}/${String(routeId)}`, scheduleResponse);
    const result: RouteSchedule = {};
    for (const combo of body.TerminalCombos) {
      result[`${String(combo.DepartingTerminalID)}-${String(combo.ArrivingTerminalID)}`] =
        combo.Times.map((t) => ({
          departs: toIsoWithOffset(t.DepartingTime),
          vessel: t.VesselName,
          notes: (t.AnnotationIndexes ?? []).flatMap((i) => combo.Annotations[i] ?? []),
        }));
    }
    return result;
  }

  // Errors name the path only: the full URL carries the access code.
  private async get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const url = `${BASE_URL}${path}?apiaccesscode=${encodeURIComponent(this.accessCode)}`;
    let response: Response;
    try {
      response = await this.http(url, { headers: { Accept: "application/json" } });
    } catch {
      throw new WsdotError(`WSDOT ${path} couldn't be reached.`, path);
    }
    if (!response.ok) {
      throw new WsdotError(
        `WSDOT ${path} answered ${String(response.status)}.`,
        path,
        response.status,
      );
    }
    try {
      return schema.parse(await response.json());
    } catch {
      throw new WsdotError(`WSDOT ${path} answered in an unexpected shape.`, path, response.status);
    }
  }
}
