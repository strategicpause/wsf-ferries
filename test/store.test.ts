// The contract every Store must meet. Runs against the built-in memory store.
// To check your own store (Redis, SQL, ...), copy this suite and swap the factory.
import { describe, expect, test } from "vitest";
import { memoryStore, type Store } from "../src/index.js";

function storeContract(name: string, makeStore: () => Store) {
  describe(`${name} meets the Store contract`, () => {
    test("get returns null for a key never set", async () => {
      expect(await makeStore().get("missing")).toBeNull();
    });

    test("get returns exactly what set stored", async () => {
      const store = makeStore();
      const value = JSON.stringify({
        departs: "2026-12-20T05:10:00-08:00",
        notes: ["Via Fauntleroy"],
      });
      await store.set("wsf-ferries:v1:schedule:9-22:2026-12-20", value);
      expect(await store.get("wsf-ferries:v1:schedule:9-22:2026-12-20")).toBe(value);
    });

    test("set overwrites an existing value", async () => {
      const store = makeStore();
      await store.set("k", "first");
      await store.set("k", "second");
      expect(await store.get("k")).toBe("second");
    });

    test("set with null deletes the key, and deleting a missing key is fine", async () => {
      const store = makeStore();
      await store.set("k", "value");
      await store.set("k", null);
      await store.set("never-set", null);
      expect(await store.get("k")).toBeNull();
    });

    test("keys are independent", async () => {
      const store = makeStore();
      await store.set("a", "1");
      await store.set("b", "2");
      await store.set("a", null);
      expect(await store.get("b")).toBe("2");
    });
  });
}

storeContract("memoryStore", memoryStore);

test("each memoryStore is separate", async () => {
  const one = memoryStore();
  await one.set("k", "v");
  expect(await memoryStore().get("k")).toBeNull();
});
