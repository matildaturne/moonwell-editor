import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Opened, PageSubject, Place } from "../controls/index.ts";
import { History, type Spot, type Step } from "./history.svelte.ts";

let history: History;
const objects = { page: { id: "showObjects" } } as unknown as PageSubject;
const terrain = { page: { id: "showTerrain" } } as unknown as PageSubject;

const place = (key: string, more: Partial<Place> = {}): Place => ({
  key,
  name: () => key.toUpperCase(),
  note: key,
  show: vi.fn(),
  ...more,
});
const spot = (key: string, more: Partial<Spot> = {}): Spot => ({
  place: place(key),
  subject: terrain,
  of: "map",
  map: undefined,
  bare: false,
  passing: false,
  ...more,
});
const see = (...keys: string[]) => {
  for (const key of keys) history.see(spot(key));
};
const shown = (steps: Step[]) => steps.map(({ visit, by }) => [visit.place.key, by]);
const keys = (steps: Step[]) => steps.map(({ visit }) => visit.place.key);

beforeEach(() => {
  history = new History();
});

it("lists what is behind and ahead, the nearest first, each with the way there", () => {
  see("a", "b", "c", "d");
  history.move(-2);
  expect(shown(history.behind)).toEqual([["a", -1]]);
  expect(shown(history.ahead)).toEqual([
    ["c", 1],
    ["d", 2],
  ]);
});

it("takes the same place twice in a row for one", () => {
  see("a", "a");
  expect(history.behind).toEqual([]);
});

it("goes by the later of two places with one key, as the earlier one can have gone for good", () => {
  let info = "read first";
  const spotOf = (key: string) => {
    const now = info;
    return spot(key, { place: place(key, { there: () => info === now }) });
  };
  history.see(spotOf("a"));
  info = "read again";
  history.see(spotOf("a"));
  history.see(spotOf("b"));
  expect(shown(history.behind)).toEqual([["a", -1]]);
});

it("goes by the key that a place has now, as that of a folder that got another path", () => {
  let path = "icons";
  const folder = place("", { name: () => path });
  Object.defineProperty(folder, "key", { get: () => path });
  see("all");
  history.see(spot("", { place: folder }));
  path = "pictures";
  see("pictures");
  expect(keys(history.behind)).toEqual(["all"]);
});

it("moves to a place, and nowhere past either end", () => {
  see("a", "b");
  expect(history.move(1)).toBeUndefined();
  expect(history.move(-1)?.place.key).toBe("a");
  expect(history.move(-1)).toBeUndefined();
  expect(shown(history.ahead)).toEqual([["b", 1]]);
});

it("forgets what lay ahead when the user goes to another place", () => {
  see("a", "b", "c");
  history.move(-2);
  see("a", "d");
  expect(shown(history.behind)).toEqual([["a", -1]]);
  expect(history.ahead).toEqual([]);
});

it("keeps the last hundred", () => {
  see(...Array.from({ length: 105 }, (_, index) => String(index)));
  expect(history.behind).toHaveLength(99);
  expect(history.behind.at(-1)?.visit.place.key).toBe("5");
});

it("passes a place that has gone, and takes the two visits around it for one", () => {
  const gone = new Set(["b"]);
  for (const key of ["a", "b", "a", "c", "b", "d"]) {
    history.see(spot(key, { place: place(key, { there: () => !gone.has(key) }) }));
  }
  expect(shown(history.behind)).toEqual([
    ["c", -1],
    ["a", -2],
  ]);
  expect(history.move(-1)?.place.key).toBe("c");
  expect(shown(history.ahead)).toEqual([["d", 1]]);
  expect(history.move(-1)?.place.key).toBe("a");
  expect(history.move(-1)).toBeUndefined();
  expect(history.move(2)?.place.key).toBe("d");
});

it("takes places of two pages by the same key for two", () => {
  history.see(spot("a", { subject: objects }));
  history.see(spot("a"));
  expect(shown(history.behind)).toEqual([["a", -1]]);
});

describe("a page that shows nothing in particular", () => {
  it("is a place, until it shows one", () => {
    history.see(spot("a", { subject: objects }));
    history.see(spot("map", { bare: true }));
    expect(history.here?.bare).toBe(true);
    see("b");
    expect(history.here?.bare).toBe(false);
    expect(keys(history.behind)).toEqual(["a"]);

    history.see(spot("page", { subject: objects, bare: true }));
    see("c");
    expect(keys(history.behind)).toEqual(["page", "b", "a"]);
  });

  it("leaves the place that it showed last, as when that is let go or read again", () => {
    see("a", "b", "c");
    history.move(-1);
    history.see(spot("map", { bare: true }));
    see("b");
    expect([keys(history.behind), keys(history.ahead)]).toEqual([["a"], ["c"]]);
  });

  it("keeps what lies ahead when what it shows is there only later", () => {
    history.see(spot("page", { bare: true }));
    history.see(spot("a", { subject: objects }));
    history.move(-1);
    history.settle(spot("page", { bare: true }));
    see("b");
    expect(shown(history.ahead)).toEqual([["a", 1]]);
    history.move(1);
    expect(shown(history.behind)).toEqual([["b", -1]]);
  });
});

it("leaves out what the user only came through", () => {
  see("a");
  history.see(spot("b", { subject: objects, passing: true }));
  history.see(spot("c", { subject: objects }));
  expect(keys(history.behind)).toEqual(["a"]);
  // Also when it is what they were on the way to.
  history.see(spot("d", { passing: true }));
  see("d", "e");
  expect(keys(history.behind)).toEqual(["d", "c", "a"]);
});

it("keeps the place that the user sets out from, also when they stay there", () => {
  see("a", "b");
  history.see(spot("b", { passing: true }));
  see("b", "c");
  expect(keys(history.behind)).toEqual(["b", "a"]);
});

it("makes no step of what shows after the user went back, whatever that is", () => {
  see("a", "b", "c");
  history.move(-1);
  history.settle(spot("other"));
  see("other");
  expect([keys(history.behind), keys(history.ahead)]).toEqual([["a"], ["c"]]);
  see("d");
  expect([keys(history.behind), keys(history.ahead)]).toEqual([["b", "a"], []]);
});

describe("the keys that go through a list", () => {
  const step = (key: string, after = 100) => {
    vi.advanceTimersByTime(after);
    history.see(spot(key), true);
  };

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("leave only what the user stops at", () => {
    see("a");
    for (const key of ["b", "c", "d"]) step(key);
    step("e", 1500);
    step("f");
    expect(keys(history.behind)).toEqual(["d", "a"]);
  });

  it("leave nothing when they come back to where they began", () => {
    see("a", "b");
    for (const key of ["c", "b"]) step(key);
    expect([history.here?.place.key, keys(history.behind)]).toEqual(["b", ["a"]]);
    step("c");
    expect(keys(history.behind)).toEqual(["b", "a"]);
  });

  it("leave what a click goes on from, and what it goes to", () => {
    see("a");
    step("b");
    see("c");
    step("d");
    expect(keys(history.behind)).toEqual(["c", "b", "a"]);
  });
});

describe("of a map and a campaign", () => {
  let at: Opened;
  let open: Partial<Record<Opened, number>>;
  const seeIn = (of: Opened, ...keys: string[]) => {
    at = of;
    for (const key of keys) history.see(spot(key, { of, map: open[of] }));
  };

  beforeEach(() => {
    at = "map";
    open = { map: 1, campaign: 2 };
    history = new History(
      () => at,
      (of) => open[of],
    );
  });

  it("knows the places of the other one by what they were called", () => {
    const footman = place("a", {
      name: () => (at === "map" ? "Footman" : "none"),
      there: () => at === "map",
    });
    history.see(spot("a", { place: footman, map: 1 }));
    seeIn("campaign", "a");
    const [back] = history.behind;
    expect(back && history.nameOf(back.visit)).toBe("Footman");
    at = "map";
    if (back) history.goTo(back.visit);
    expect(shown(history.ahead)).toEqual([["a", 1]]);
  });

  it("forgets those of one alone, once another is open in its place or none is", () => {
    seeIn("map", "a", "b");
    seeIn("campaign", "c");
    open.map = 3;
    seeIn("map", "d");
    expect(keys(history.behind)).toEqual(["c"]);
    open.map = undefined;
    seeIn("map", "start");
    expect(keys(history.behind)).toEqual(["c"]);
    open.campaign = undefined;
    seeIn("map", "start");
    expect(history.behind).toEqual([]);
  });

  it("has where a campaign would be for a place, until one is open", () => {
    open.campaign = undefined;
    seeIn("map", "a");
    seeIn("campaign", "none");
    seeIn("map", "b");
    expect(keys(history.behind)).toEqual(["none", "a"]);
    open.campaign = 4;
    seeIn("campaign", "c");
    expect(keys(history.behind)).toEqual(["b", "a"]);
  });
});
