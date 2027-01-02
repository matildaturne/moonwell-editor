// @vitest-environment jsdom
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Place } from "../controls/index.ts";
import { followPlaces } from "../controls/testing.ts";
import { cameraMark, footman } from "../mapView/testing.ts";
import { type Desk, openTerrain } from "./desk.svelte.testing.ts";

let desk: Desk;
let places: Place[];

beforeEach(async () => {
  desk = await openTerrain({
    things: [footman(), footman({ number: 2, x: 200 })],
    cameras: [cameraMark({ z: 500 })],
  });
  places = followPlaces(desk.editor.mapPlaces.now);
});
afterEach(() => {
  desk.stop();
  vi.unstubAllGlobals();
});

const names = () => places.map((place) => place.name());
const over = (x: number, y: number) => {
  const { view } = desk.editor;
  view.move({ ...view.camera, x, y, distance: 1000 });
};
const at = () => {
  const { x, y } = desk.editor.view.camera;
  return [x, y];
};
const go = (place: Place | undefined) => {
  place?.show();
  flushSync();
};
const look = () => {
  desk.editor.look();
  flushSync();
};
const lookAtAll = () => {
  desk.editor.lookAtAll();
  flushSync();
};

describe("a view of the map", () => {
  it("is a place, which comes back as it was left after a jump to something else", () => {
    const { chosen, view } = desk.editor;
    over(64, 32);
    const first = view.camera;
    desk.editor.use("select");
    chosen.choose([2]);
    look();
    expect(view.camera).toMatchObject({ x: 200 });
    chosen.mark = { kind: "camera", number: 1 };
    desk.editor.lookThrough();
    flushSync();
    lookAtAll();
    expect(names()).toEqual([
      "Terrain Editor",
      expect.stringContaining("hfoo"),
      cameraMark().name,
      "Whole map",
    ]);

    go(places[0]);
    expect(view.camera).toEqual(first);
    go(places[2]);
    expect([view.aloft, view.eye[2]]).toEqual([true, expect.closeTo(1868, 0)]);
  });

  it("is the same place while there is nothing to jump to", () => {
    look();
    desk.editor.lookThrough();
    flushSync();
    expect(names()).toEqual(["Terrain Editor"]);
  });

  it("is another one at each jump to the same, but not while the view has not moved since", () => {
    lookAtAll();
    lookAtAll();
    expect(names()).toEqual(["Terrain Editor", "Whole map"]);
    over(64, 32);
    lookAtAll();
    expect(names()).toEqual(["Terrain Editor", "Whole map", "Whole map"]);
    go(places[1]);
    expect(at()).toEqual([64, 32]);
  });

  it("is where the user is once they have gone back there, and as they leave it then", () => {
    lookAtAll();
    const [first, all] = places;
    go(first);
    expect(desk.editor.mapPlaces.now().key).toBe(first?.key);
    over(96, 96);
    go(all);
    go(first);
    expect(at()).toEqual([96, 96]);
  });
});
