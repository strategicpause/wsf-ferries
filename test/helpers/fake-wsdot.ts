// A fake WSDOT Schedule API that serves recorded responses (test/fixtures/wsdot).
// Route schedules exist for 2026-12-20 only. For any other date, the 2026-12-20 schedule is
// served with every time moved by the same number of days.
import { readFileSync } from "node:fs";

const FIXTURES = new URL("../fixtures/wsdot/", import.meta.url);
const RECORDED_DAY = Date.UTC(2026, 11, 20);
const DAY_MS = 24 * 60 * 60 * 1000;

function fixture(name: string): string {
  return readFileSync(new URL(name, FIXTURES), "utf8");
}

function shiftDates(body: string, days: number): string {
  return body.replace(/\\\/Date\((\d+)([-+]\d{4})\)\\\//g, (_match, ms: string, offset: string) => {
    return `\\/Date(${String(Number(ms) + days * DAY_MS)}${offset})\\/`;
  });
}

export interface FakeWsdot {
  http: (url: string, init?: RequestInit) => Promise<Response>;
  /** Paths requested so far, without the query string. */
  requests: string[];
  /** Full URLs requested so far, with the query string. */
  urls: string[];
  /** Makes every request fail with 503 (true), or succeed again (false). */
  failAll: (fail: boolean) => void;
}

export function fakeWsdot(): FakeWsdot {
  const requests: string[] = [];
  const urls: string[] = [];
  let failing = false;

  const http = (url: string): Promise<Response> => {
    urls.push(url);
    const path = new URL(url).pathname;
    requests.push(path);
    if (failing) return Promise.resolve(new Response("Service Unavailable", { status: 503 }));

    const match = /\/schedule\/(\d{4})-(\d{2})-(\d{2})\/(\d+)$/.exec(path);
    if (!match) return Promise.resolve(new Response("Not Found", { status: 404 }));
    const [, y, m, d, routeId] = match as unknown as [string, string, string, string, string];
    const days = (Date.UTC(Number(y), Number(m) - 1, Number(d)) - RECORDED_DAY) / DAY_MS;
    const body = shiftDates(fixture(`schedule-2026-12-20-route-${routeId}.json`), days);
    return Promise.resolve(new Response(body, { headers: { "Content-Type": "application/json" } }));
  };

  return {
    http,
    requests,
    urls,
    failAll: (fail) => {
      failing = fail;
    },
  };
}
