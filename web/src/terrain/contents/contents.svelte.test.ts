// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TreeEntry } from "../../bridge/index.ts";
import { answered } from "../../bridge/testing.ts";
import { cameraMark, footman, regionMark } from "../../mapView/testing.ts";
import { areas, type Desk, openTerrain, showAreas } from "../desk.svelte.testing.ts";
import { groupsOf } from "./groups.ts";

const knight = { typeId: "hkni", name: "Knight" };
const things = [
  footman({ number: 3, x: 300 }),
  footman({ number: 1 }),
  footman({ number: 2, ref: "gg_unit_hkni_0002", ...knight }),
  footman({ number: 4, kind: "item", typeId: "ratf", name: "Claws" }),
];

let desk: Desk;
afterEach(() => {
  cleanup();
  desk?.stop();
  vi.unstubAllGlobals();
});

async function open(regions = [regionMark()]) {
  desk = await openTerrain({ things, regions, cameras: [cameraMark()] });
  showAreas(desk);
  flushSync();
  return desk.editor;
}

const { contents } = areas;
const rows = () =>
  contents()
    .getAllByRole("treeitem")
    .map((row) =>
      [...row.querySelectorAll("span")].map((each) => each.textContent).filter(Boolean),
    );
const row = (name: RegExp) => contents().getByRole("treeitem", { name });
const chosen = () =>
  contents()
    .getAllByRole("treeitem", { selected: true })
    .map((each) => each.textContent?.trim());

it("the groups are the types of each kind by name, with their things by number", () => {
  const groups = groupsOf(things);
  expect([...groups.keys()]).toEqual(["unit", "item"]);
  expect(groups.get("unit")?.map(({ name, numbers }) => [name, numbers])).toEqual([
    ["Footman", [1, 3]],
    ["Knight", [2]],
  ]);
});

describe("the contents", () => {
  it("have each type with its count, the regions and the cameras", async () => {
    await open();
    expect(rows()).toEqual([
      ["Units", "3"],
      ["Footman", "2"],
      ["Knight", "1"],
      ["Items", "1"],
      ["Claws", "1"],
      ["Regions", "1"],
      ["Spawn"],
      ["Cameras", "1"],
      ["Intro"],
      // They are there to make the first with.
      ["Item Tables", "0"],
      ["Random Groups", "0"],
    ]);
  });

  it("open and close a type with a click, which leaves what is chosen as it is", async () => {
    const editor = await open();
    editor.chosen.choose([2]);
    const looks = vi.spyOn(editor.view, "frame");
    await fireEvent.click(row(/^Footman/));
    expect([rows().length, editor.chosen.numbers]).toEqual([13, [2]]);
    await fireEvent.click(row(/^Footman/));
    expect([rows().length, editor.chosen.numbers]).toEqual([11, [2]]);
    await fireEvent.dblClick(row(/^Footman/));
    expect(looks).not.toHaveBeenCalled();
  });

  it("choose all of a type from its menu, and only then have the menu of what is chosen", async () => {
    const editor = await open();
    await fireEvent.contextMenu(row(/^Footman/));
    expect(editor.chosen.numbers).toEqual([]);
    const names = () => screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
    await screen.findByRole("menu");
    expect(names()).toEqual(["Select all", "Place more", "Show in Object Editor"]);
    await fireEvent.click(screen.getByRole("menuitem", { name: "Select all" }));
    expect(editor.chosen.numbers).toEqual([1, 3]);
    expect(chosen()).toEqual([expect.stringMatching(/^Footman/)]);
    await fireEvent.contextMenu(row(/^Footman/));
    await screen.findByRole("menuitem", { name: /^Cut/ });
    expect(editor.chosen.numbers).toEqual([1, 3]);
  });

  it("choose all of a type with Ctrl and the arrow keys, and one thing once it is open", async () => {
    const editor = await open();
    await fireEvent.click(row(/^Footman/), { ctrlKey: true });
    expect(editor.chosen.numbers).toEqual([1, 3]);
    await fireEvent.click(row(/^Knight/), { ctrlKey: true });
    expect(editor.chosen.numbers).toEqual([1, 3, 2]);
    await fireEvent.keyDown(contents().getByRole("tree"), { key: "ArrowUp" });
    expect(editor.chosen.numbers).toEqual([1, 3]);
    await fireEvent.keyDown(contents().getByRole("tree"), { key: "ArrowRight" });
    await fireEvent.keyDown(contents().getByRole("tree"), { key: "ArrowDown" });
    expect(editor.chosen.numbers).toEqual([1]);
    await fireEvent.keyDown(contents().getByRole("tree"), { key: "ArrowDown" });
    expect(editor.chosen.numbers).toEqual([3]);
  });

  it("go to the first and the last that can be chosen with Home and End", async () => {
    const editor = await open();
    const tree = contents().getByRole("tree");
    await fireEvent.keyDown(tree, { key: "End" });
    expect([editor.chosen.camera?.name, editor.chosen.numbers]).toEqual(["Intro", []]);
    await fireEvent.keyDown(tree, { key: "Home" });
    expect([editor.chosen.camera, editor.chosen.numbers]).toEqual([null, [1, 3]]);
  });

  it("leave the keys of back and forward to the window", async () => {
    await open();
    await fireEvent.click(row(/^Footman/), { ctrlKey: true });
    const tree = contents().getByRole("tree");
    // True when nothing took the key.
    expect(await fireEvent.keyDown(tree, { key: "ArrowRight", altKey: true })).toBe(true);
    expect(rows()).toHaveLength(11);
    expect(await fireEvent.keyDown(tree, { key: "ArrowRight" })).toBe(false);
  });

  it("choose several regions with Ctrl, and those up to one with Shift, things too", async () => {
    const editor = await open(
      ["Gate", "Spawn", "Tower"].map((name, at) => regionMark({ number: at + 1, name })),
    );
    const numbers = () => editor.chosen.regions.map(({ number }) => number);
    await fireEvent.click(row(/^Gate/));
    await fireEvent.click(row(/^Tower/), { ctrlKey: true });
    expect([numbers(), chosen()]).toEqual([
      [1, 3],
      ["Gate", "Tower"],
    ]);
    await fireEvent.click(row(/^Tower/), { ctrlKey: true });
    expect(numbers()).toEqual([1]);
    await fireEvent.click(row(/^Gate/));
    await fireEvent.click(row(/^Tower/), { shiftKey: true });
    expect([numbers(), editor.tools.group]).toEqual([[1, 2, 3], "select"]);
    // A camera goes with nothing else.
    await fireEvent.click(row(/^Intro/), { ctrlKey: true });
    expect([numbers(), editor.chosen.camera?.name]).toEqual([[], "Intro"]);

    await fireEvent.click(row(/^Footman/));
    await fireEvent.keyDown(contents().getByRole("tree"), { key: "ArrowDown" });
    expect(editor.chosen.numbers).toEqual([1]);
    const second = contents()
      .getAllByRole("treeitem")
      .findLast((each) => each.getAttribute("aria-level") === "3");
    if (second) await fireEvent.click(second, { shiftKey: true });
    expect(editor.chosen.numbers).toEqual([1, 3]);
  });

  it("have the cursor in their filter once the user asks for that, with what is there to type over", async () => {
    const editor = await open();
    editor.contents.filter = "foot";
    editor.filterContents();
    flushSync();
    const filter = contents().getByRole<HTMLInputElement>("textbox");
    expect(document.activeElement).toBe(filter);
    expect([filter.selectionStart, filter.selectionEnd]).toEqual([0, 4]);
  });

  it("take the tools of a region from those that do not choose, and the view there with a double click", async () => {
    const editor = await open();
    editor.use("ground");
    const looks = vi.spyOn(editor.view, "frame");
    await fireEvent.click(row(/^Spawn/));
    await fireEvent.dblClick(row(/^Spawn/));
    expect([editor.tools.group, editor.chosen.region?.name]).toEqual(["regions", "Spawn"]);
    expect(looks).toHaveBeenCalledTimes(1);
  });

  it("close a kind with a click, and have only what is sought for", async () => {
    await open();
    await fireEvent.click(row(/^Units/));
    expect(rows().slice(0, 2)).toEqual([
      ["Units", "3"],
      ["Items", "1"],
    ]);
    const box = contents().getByRole("textbox", { name: "Filter Objects…" });
    await fireEvent.input(box, { target: { value: "hkni" } });
    expect(rows()).toEqual([
      ["Units", "1"],
      ["Knight", "1"],
    ]);
    await fireEvent.input(box, { target: { value: "zz" } });
    contents().getByText(/zz/);
    await fireEvent.keyDown(box, { key: "Escape" });
    expect(rows()).toHaveLength(9);
  });

  it("are made anew when things come, go or turn into another type, and not when they move", async () => {
    const editor = await open();
    const before = editor.contents.groups;
    await desk.changed({ things: [footman({ number: 1, x: 640 })] });
    expect(editor.contents.groups).toBe(before);
    await desk.changed({ things: [footman({ number: 1, ...knight })] });
    flushSync();
    expect(rows().slice(1, 3)).toEqual([
      ["Footman", "1"],
      ["Knight", "2"],
    ]);
    await desk.changed({ gone: [3] });
    flushSync();
    expect(rows()[1]).toEqual(["Knight", "2"]);
  });

  const six = [1, 2, 3, 4, 5, 6].map((number) => footman({ number, x: number * 10 }));

  it("stay where they are when a heading is folded, and go to what is chosen on the map", async () => {
    desk = await openTerrain({ things: [...six, footman({ number: 7, ...knight })] });
    showAreas(desk);
    flushSync();
    const tree = contents().getByRole("tree");
    // Three lines show.
    Object.defineProperty(tree, "clientHeight", { value: 66 });
    const choose = (number: number) => {
      desk.editor.chosen.choose([number]);
      flushSync();
    };
    choose(1);
    tree.scrollTop = 110;
    await fireEvent.click(row(/^Regions/));
    flushSync();
    expect(tree.scrollTop).toBe(110);
    // An edit of what is chosen changes nothing of that.
    await desk.changed({ things: [footman({ number: 1, x: 640 })] });
    expect(tree.scrollTop).toBe(110);
    choose(7);
    expect(tree.scrollTop).toBeLessThan(110);
  });

  it("go on with Shift from the line that was clicked last", async () => {
    desk = await openTerrain({ things: six });
    showAreas(desk);
    const { chosen, contents: list } = desk.editor;
    const type = list.lines.find(({ key }) => key === "unit hfoo");
    if (type) list.toggle(type);
    flushSync();
    // Under "Units" and "Footman".
    const line = (at: number) => contents().getAllByRole("treeitem")[at + 1] as Element;
    await fireEvent.click(line(1));
    await fireEvent.click(line(4), { ctrlKey: true });
    await fireEvent.click(line(4), { ctrlKey: true });
    await fireEvent.click(line(6), { shiftKey: true });
    expect(chosen.numbers).toEqual([4, 5, 6]);
  });

  it("have every heading open while they are filtered, and as it was after that", async () => {
    const { contents: list } = await open();
    const isOpen = () => row(/^Units/).getAttribute("aria-expanded");
    list.filter = "foot";
    flushSync();
    await fireEvent.click(row(/^Units/));
    flushSync();
    expect(isOpen()).toBe("true");
    list.filter = "";
    flushSync();
    expect(isOpen()).toBe("true");
  });

  // Six Footmen, whose type is open, and a Knight after them.
  async function openSix() {
    const things = [...six, footman({ number: 7, ...knight })];
    desk = await openTerrain({ things, regions: [], cameras: [] });
    showAreas(desk);
    const { chosen, contents: list } = desk.editor;
    const type = list.lines.find(({ key }) => key === "unit hfoo");
    if (type) list.toggle(type);
    flushSync();
    const press = async (key: string) => {
      await fireEvent.keyDown(contents().getByRole("tree"), { key });
      flushSync();
      return chosen.numbers;
    };
    const click = (number: number, held = {}) =>
      fireEvent.click(contents().getAllByRole("treeitem")[number + 1] as Element, held);
    const remove = async (...gone: number[]) => {
      chosen.choose([]);
      await desk.changed({ gone });
      flushSync();
    };
    return { list, type, press, click, remove };
  }

  it.each([
    ["ArrowDown", 3, [3], [4]],
    ["ArrowUp", 3, [3], [2]],
    ["ArrowDown", 5, [2, 3, 4, 5], [6]],
    ["ArrowUp", 5, [2, 3, 4, 5], [1]],
    // All of the next type, as there is none left of this one.
    ["ArrowDown", 6, [6], [7]],
  ])("go on with %s from where thing %i was", async (key, clicked, gone, expected) => {
    const { press, click, remove } = await openSix();
    await click(clicked);
    await remove(...gone);
    expect(await press(key)).toEqual(expected);
  });

  it("go on from the last line once all behind it is gone", async () => {
    const { press, remove } = await openSix();
    await press("End");
    expect(desk.editor.chosen.numbers).toEqual([7]);
    await remove(7);
    expect(await press("ArrowDown")).toEqual([]);
    expect(await press("ArrowUp")).toEqual([6]);
  });

  it("go on from the type or the heading that a thing was folded into", async () => {
    const { list, type, press, click } = await openSix();
    await click(3);
    if (type) list.toggle(type);
    flushSync();
    expect(await press("ArrowDown")).toEqual([7]);
    await press("ArrowUp");
    await press("ArrowRight");
    expect(await press("ArrowDown")).toEqual([1]);
    const heading = list.lines[0];
    if (heading) list.toggle(heading);
    flushSync();
    await press("ArrowRight");
    expect(await press("ArrowDown")).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("go on from the heading that was asked for", async () => {
    const tables = { items: [{ number: 0, name: "Loot", sets: [] }], groups: [] };
    const answers = { "terrain.tables": () => answered(tables) };
    desk = await openTerrain({ things: six, answers });
    showAreas(desk);
    desk.editor.showTables("itemTable");
    flushSync();
    const tree = contents().getByRole("tree");
    expect(document.activeElement).toBe(tree);
    await fireEvent.keyDown(tree, { key: "ArrowDown" });
    expect(desk.editor.chosen.table).toEqual({ kind: "itemTable", number: 0 });
    expect(desk.editor.chosen.numbers).toEqual([]);
  });

  it("show the item tables of a map that has two with one number", async () => {
    const tables = {
      items: [
        { number: 1, name: "Boss", sets: [] },
        { number: 1, name: "Chest", sets: [] },
      ],
      groups: [],
    };
    desk = await openTerrain({
      things: six,
      answers: { "terrain.tables": () => answered(tables) },
    });
    showAreas(desk);
    desk.editor.showTables("itemTable");
    flushSync();
    expect(row(/^Boss/)).toBeDefined();
    expect(row(/^Chest/)).toBeDefined();
  });

  it("have the menu of the things on the map", async () => {
    const editor = await open();
    await fireEvent.click(row(/^Knight/), { ctrlKey: true });
    await fireEvent.contextMenu(row(/^Knight/));
    expect(editor.chosen.numbers).toEqual([2]);
    await fireEvent.click(await screen.findByRole("menuitem", { name: /^Place more/ }));
    expect(editor.tools.placing.typeId).toBe("hkni");
  });
});

describe("the filters of the contents", () => {
  const object = (id: string, path: string[], more: Partial<TreeEntry> = {}): TreeEntry => ({
    id,
    baseId: null,
    name: id,
    suffix: "",
    path,
    changed: false,
    icon: "",
    iconModes: null,
    hidden: false,
    ...more,
  });
  const objects = {
    unit: [
      object("hkni", ["Human", "Melee", "Units"]),
      object("hfoo", ["Human", "Melee", "Units"], { changed: true }),
      object("ogre", ["Orc", "Melee", "Buildings"]),
      object("h000", ["Custom", "Human", "Melee", "Heroes"], { baseId: "hfoo" }),
    ],
    item: [object("ratf", ["Permanent"])],
  };
  const placed = [
    footman({ number: 1, owner: 0 }),
    footman({ number: 2, owner: 1 }),
    footman({ number: 3, owner: 1, ...knight }),
    footman({ number: 4, owner: 1, typeId: "h000", name: "Captain" }),
    footman({ number: 5, owner: 24, typeId: "YYU0", name: "Random unit" }),
    footman({ number: 6, owner: 24, typeId: "zzzz", name: "zzzz" }),
    footman({ number: 7, owner: -1, kind: "item", typeId: "ratf", name: "Claws" }),
  ];

  async function openPlaced() {
    desk = await openTerrain({ things: placed, objects });
    desk.lists.of("unit");
    desk.lists.of("item");
    showAreas(desk);
    await vi.waitFor(() => expect(desk.lists.of("unit") && desk.lists.of("item")).toBeTruthy());
    flushSync();
    return desk.editor.contents;
  }
  const pick = (group: string, ...choices: string[]) => {
    for (const choice of choices) desk.editor.contents.filters.toggle(group, choice);
    flushSync();
  };
  const first = () => rows().map(([name, count]) => `${name} ${count ?? ""}`.trim());

  it("offer what the map has, with how much there is of it", async () => {
    const list = await openPlaced();
    const offered = list
      .filterGroups()
      .map(({ name, choices }) => [name, choices.map((each) => `${each.name} ${each.count}`)]);
    expect(offered).toEqual([
      ["Kind", ["Units 6", "Items 1", "Regions 1", "Cameras 1"]],
      ["Owner", ["Player 1 1", "Player 2 3", "Neutral Hostile 2"]],
      ["Origin", ["Standard 2", "Changed 2", "Custom 1", "Random 1", "Missing 1"]],
      ["Type", ["Heroes 1", "Units 3"]],
    ]);
  });

  it("leave the kinds picked", async () => {
    await openPlaced();
    pick("kind", "item", "camera");
    expect(first()).toEqual(["Items 1", "Claws 1", "Cameras 1", "Intro"]);
    pick("kind", "item", "camera", "itemTable");
    expect(first()).toEqual(["Item Tables 0"]);
  });

  it("leave only what the players picked own, which a type stands for then", async () => {
    await openPlaced();
    pick("owner", "1");
    expect(first()).toEqual(["Units 3", "Captain 1", "Footman 1", "Knight 1"]);
    await fireEvent.click(row(/^Footman/), { ctrlKey: true });
    expect([desk.editor.chosen.numbers, chosen()]).toEqual([
      [2],
      [expect.stringMatching(/^Footman/)],
    ]);
    // One that is given to another player goes.
    await desk.changed({ things: [footman({ number: 2, owner: 0 })] });
    expect(first()).toEqual(["Units 2", "Captain 1", "Knight 1"]);
  });

  it("leave what has a choice of each group picked", async () => {
    await openPlaced();
    pick("origin", "custom", "missing");
    expect(first()).toEqual(["Units 2", "Captain 1", "zzzz 1"]);
    pick("owner", "1");
    expect(first()).toEqual(["Units 1", "Captain 1"]);
    pick("race", "Orc");
    expect(rowsOrNone()).toEqual([]);
    contents().getByText("Nothing matches the filters.");
  });
  const rowsOrNone = () => contents().queryAllByRole("treeitem");

  it("find what the user has hidden on the map", async () => {
    const list = await openPlaced();
    desk.editor.chosen.choose([3]);
    desk.editor.things.hide();
    pick("sight", "hidden");
    expect(first()).toEqual(["Units 1", "Knight 1"]);
    list.reveal("itemTable");
    flushSync();
    expect(list.filters.count(list.filterIds)).toBe(0);
  });

  it("go with folders as the object editor has them, after which comes what is no object", async () => {
    const list = await openPlaced();
    await fireEvent.click(contents().getByRole("button", { name: "Folders" }));
    expect(list.inFolders).toBe(true);
    expect(first().slice(0, 7)).toEqual([
      "Units 6",
      "Human 3",
      "Custom 1",
      "Random unit 1",
      "zzzz 1",
      "Items 1",
      "Permanent 1",
    ]);
    await fireEvent.click(row(/^Human/));
    await fireEvent.click(row(/^Melee/));
    await fireEvent.click(row(/^Units 3/));
    const levels = contents()
      .getAllByRole("treeitem")
      .slice(0, 6)
      .map(
        (each) =>
          `${each.getAttribute("aria-level")} ${each.querySelector("span.truncate")?.textContent}`,
      );
    expect(levels).toEqual(["1 Units", "2 Human", "3 Melee", "4 Units", "5 Knight", "5 Footman"]);

    // The line of a thing on the map is that of the folder it is in while that is closed.
    desk.editor.chosen.choose([4]);
    flushSync();
    expect(list.lines[list.lineOf(4)]?.key).toBe("unit:Custom");
    await fireEvent.click(contents().getByRole("button", { name: "Folders" }));
    expect(first().slice(0, 2)).toEqual(["Units 6", "Captain 1"]);
  });

  it("open and close everything at once", async () => {
    const list = await openPlaced();
    list.switchFolders();
    flushSync();
    const press = (name: string) => fireEvent.click(contents().getByRole("button", { name }));
    await press("Collapse all");
    expect(list.lines.map(({ depth }) => depth)).toEqual(list.lines.map(() => 0));
    await press("Expand all");
    expect(list.lines.filter(({ what }) => what === "thing")).toHaveLength(placed.length);
    expect(list.lines.every((line) => !("open" in line) || line.open)).toBe(true);
    list.switchFolders();
  });

  it("have a menu by the key for it, and a folder closed from what is in it", async () => {
    await openPlaced();
    await fireEvent.click(row(/^Knight/), { ctrlKey: true });
    const tree = contents().getByRole("tree");
    await fireEvent.keyDown(tree, { key: "ArrowRight" });
    await fireEvent.keyDown(tree, { key: "ArrowDown" });
    expect(desk.editor.chosen.numbers).toEqual([3]);
    await fireEvent.contextMenu(tree);
    await screen.findByRole("menuitem", { name: /^Cut/ });
    await fireEvent.keyDown(tree, { key: "ArrowLeft" });
    expect(row(/^Knight/).ariaExpanded).toBe("false");
    await fireEvent.keyDown(tree, { key: "ArrowLeft" });
    expect(row(/^Units/).ariaExpanded).toBe("false");
  });
});
