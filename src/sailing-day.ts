// Sailing days are Pacific calendar dates, "YYYY-MM-DD".
const PACIFIC = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's Sailing day: the current calendar date in Pacific time. */
export function today(): string {
  return PACIFIC.format(new Date());
}

/** The Sailing day `days` after `day`. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
