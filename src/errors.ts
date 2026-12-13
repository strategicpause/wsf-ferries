// Typed errors. Messages never include the access code.

/** Base class for every error this library throws. */
export class FerriesError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** `createFerries` was called without an access code. */
export class MissingAccessCode extends FerriesError {}

/** A Terminal pair WSF doesn't serve. */
export class InvalidRoute extends FerriesError {}

/** A served Terminal pair that isn't in `routes`. */
export class RouteNotConfigured extends FerriesError {}

/** A date before today's Sailing day, after the window, or not "YYYY-MM-DD". */
export class DateOutOfRange extends FerriesError {}

/** No schedule is cached for this request, and WSDOT couldn't provide one. Its `cause` says why. */
export class ScheduleUnavailable extends FerriesError {}

/** A WSDOT request failed. Names the path only, never the URL, which carries the access code. */
export class WsdotError extends FerriesError {
  constructor(
    message: string,
    /** The API path, e.g. "/schedule/2026-12-20/14". */
    readonly path: string,
    /** The HTTP status, if WSDOT answered. */
    readonly status?: number,
  ) {
    super(message);
  }
}
