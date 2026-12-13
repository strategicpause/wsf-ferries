// Type-level tests. `pnpm typecheck` fails if any line marked @ts-expect-error compiles,
// so an invalid Terminal pair can't slip through the types.
import { expectTypeOf, test } from "vitest";
import type { Destination, Ferries, Route, TerminalName } from "../src/index.js";
import { createFerries } from "../src/index.js";

test("routes accept only Terminal pairs WSF serves", () => {
  expectTypeOf<["Fauntleroy", "Vashon"]>().toExtend<Route>();
  expectTypeOf<["Vashon", "Southworth"]>().toExtend<Route>();
  expectTypeOf<["Point Defiance", "Tahlequah"]>().toExtend<Route>();
  expectTypeOf<["Fauntleroy", "Tahlequah"]>().not.toExtend<Route>();
  expectTypeOf<["Vashon", "Vashon Island"]>().not.toExtend<Route>();

  const options = () =>
    createFerries({
      accessCode: "x",
      // @ts-expect-error: WSF doesn't sail from Fauntleroy to Tahlequah.
      routes: [["Fauntleroy", "Tahlequah"]],
    });
  expectTypeOf(options).toBeFunction();
});

test("getSchedule's `to` depends on `from`", () => {
  expectTypeOf<Destination<"Fauntleroy">>().toEqualTypeOf<"Southworth" | "Vashon">();
  expectTypeOf<Destination<"Tahlequah">>().toEqualTypeOf<"Point Defiance">();

  const query = (ferries: Ferries) => {
    void ferries.getSchedule({ from: "Fauntleroy", to: "Vashon" });
    // @ts-expect-error: Tahlequah isn't a destination from Fauntleroy.
    void ferries.getSchedule({ from: "Fauntleroy", to: "Tahlequah" });
    // @ts-expect-error: "Vashon Island" isn't a terminal name; it's "Vashon".
    void ferries.getSchedule({ from: "Vashon Island", to: "Fauntleroy" });
  };
  expectTypeOf(query).toBeFunction();
});

test("terminal names are WSF's, with Vashon shortened", () => {
  expectTypeOf<"Vashon">().toExtend<TerminalName>();
  expectTypeOf<"Tahlequah">().toExtend<TerminalName>();
  expectTypeOf<"Point Defiance">().toExtend<TerminalName>();
});
