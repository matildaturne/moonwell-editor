// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TreeEntry } from "../bridge/index.ts";
import { Filters, type MenuPlace } from "../controls/index.ts";
import { objectFilters } from "../lists/index.ts";
import type { Asked } from "./actions.svelte.ts";
import type { KindTree } from "./lines.ts";
import ObjectTree from "./ObjectTree.svelte";

afterEach(cleanup);

const entry = (id: string, folder: string): TreeEntry => ({
  id,
  baseId: null,
  name: `Unit ${id}`,
  suffix: "",
  path: [folder],
  changed: false,
  icon: "",
  iconModes: null,
  hidden: false,
});
const many = Array.from({ length: 2000 }, (_, at) =>
  entry(`u${String(at).padStart(3, "0")}`, "Human"),
);
const entries = [...many, entry("ogru", "Orc")];

const unit = (id: string): Asked => ({ kind: "unit", id });

type Given = {
  selected?: string | null;
  entries?: TreeEntry[] | null;
  /** In place of the units alone. */
  trees?: readonly KindTree[];
  problem?: string;
  renaming?: string | null;
  filter?: string;
  filters?: Filters;
  onrename?: (object: Asked, name: string | null) => void;
};

function show(given: Given = {}) {
  const picked: string[] = [];
  const menus: [string, MenuPlace][] = [];
  const renamed: [string, string | null][] = [];
  const props = {
    problem: "",
    active: true,
    filter: "",
    filters: new Filters(),
    onfold: () => {},
    onpick: ({ id }: Asked) => picked.push(id),
    onmenu: ({ id }: Asked, at: MenuPlace) => menus.push([id, at]),
    onrename: ({ id }: Asked, name: string | null) => renamed.push([id, name]),
  };
  const propsOf = ({ selected, renaming, entries: units = entries, trees, ...more }: Given) => ({
    ...props,
    trees: trees ?? [{ kind: "unit" as const, entries: units }],
    selected: selected ? unit(selected) : null,
    renaming: renaming ? unit(renaming) : null,
    ...more,
  });
  const { rerender } = render(ObjectTree, propsOf(given));
  const change = (more: Given) => rerender(propsOf(more));
  return { picked, menus, renamed, change, filters: given.filters ?? props.filters };
}

const tree = () => screen.getByRole("tree");
/** The objects that show, without the groups, which open and close. */
const shown = () =>
  screen
    .queryAllByRole("treeitem")
    .filter((item) => item.ariaExpanded === null)
    .map((item) => item.textContent);
const group = (name: RegExp) => screen.getByRole("treeitem", { name });
const filterBox = () => screen.getByLabelText("Filter objects") as HTMLInputElement;
/** Has the tree draw what it scrolled to, and says which object is selected of those that show. */
async function selected(): Promise<string> {
  await tick();
  await fireEvent.scroll(tree());
  const row = screen.queryByRole("treeitem", { selected: true });
  return /\S+$/.exec(row?.textContent?.trim() ?? "")?.[0] ?? "not in sight";
}

describe("the tree", () => {
  it("draws only the rows in view, of thousands", async () => {
    show();
    expect(shown()).toHaveLength(0);
    await fireEvent.click(group(/^Human/));
    // 600 pixels of 22 for each row, and 12 rows beyond them; two of them are the groups.
    expect(shown()).toHaveLength(Math.ceil(600 / 22) + 12 - 2);

    tree().scrollTop = 1000 * 22;
    await fireEvent.scroll(tree());

    expect(shown()).toHaveLength(Math.ceil(600 / 22) + 2 * 12);
    expect(shown()[0]).toContain("u986");
  });

  it("opens the folders of an object picked elsewhere and scrolls to it, once", async () => {
    const { change } = show();
    await change({ selected: "u900" });
    await tick();
    const { scrollTop } = tree();
    // Row 902, as two groups are above it, in the middle of 600 pixels.
    expect(scrollTop).toBe(902 * 22 - 300);
    await fireEvent.scroll(tree());
    expect(screen.getByRole("treeitem", { selected: true }).textContent).toContain("u900");

    // A group the user closes stays closed when the tree is read again after an edit.
    tree().scrollTop = 0;
    await fireEvent.scroll(tree());
    await fireEvent.click(group(/^Human/));
    await change({ selected: "u900", entries: [...entries] });
    await tick();
    expect(shown()).toHaveLength(0);
  });

  it("shows the object picked in the filtered tree once the filter is cleared", async () => {
    const { change } = show();
    await fireEvent.input(filterBox(), { target: { value: "u900" } });
    await change({ selected: "u900", filter: "u900" });
    expect(await selected()).toBe("u900");
    await fireEvent.keyDown(filterBox(), { key: "Escape" });
    expect(await selected()).toBe("u900");
  });

  it("shows the object that was opened while the filter hid it", async () => {
    const { change } = show();
    await fireEvent.input(filterBox(), { target: { value: "ogru" } });
    await change({ selected: "u900", filter: "ogru" });
    expect(await selected()).toBe("not in sight");
    await fireEvent.keyDown(filterBox(), { key: "Escape" });
    expect(await selected()).toBe("u900");
  });

  it("shows the object picked when its kind shows again after one with nothing picked", async () => {
    const { change } = show();
    await change({ selected: "u900" });
    await tick();
    // A browser takes the scroll of a list that has become short back to 0.
    await change({ entries: [entry("ratc", "Permanent")], selected: null });
    tree().scrollTop = 0;
    await fireEvent.scroll(tree());
    await change({ selected: "u900" });
    expect(await selected()).toBe("u900");
  });

  it("shows the object picked in the folder that an edit puts it in", async () => {
    const { change } = show();
    await change({ selected: "ogru" });
    expect(await selected()).toBe("ogru");
    await change({ selected: "ogru", entries: [...many, entry("ogru", "Undead")] });
    expect(await selected()).toBe("ogru");
  });

  it("leaves a group as it is that is clicked while the tree is filtered", async () => {
    show();
    await fireEvent.input(filterBox(), { target: { value: "ogru" } });
    await fireEvent.click(group(/^Standard/));
    await fireEvent.keyDown(filterBox(), { key: "Escape" });
    expect(group(/^Standard/).ariaExpanded).toBe("true");
  });

  it("goes to the next object with the arrow keys, which it keeps the focus for", async () => {
    const { picked, change } = show({ selected: "u000" });
    await tick();
    await fireEvent.click(screen.getByRole("treeitem", { selected: true }));
    expect(document.activeElement).toBe(tree());

    await fireEvent.keyDown(tree(), { key: "ArrowDown" });
    await change({ selected: "u001" });
    await fireEvent.keyDown(tree(), { key: "ArrowUp" });
    expect(picked).toEqual(["u000", "u001", "u000"]);
  });

  it("goes to its first and its last object with Home and End", async () => {
    const { picked, change } = show({ selected: "u001" });
    await tick();
    await fireEvent.keyDown(tree(), { key: "Home" });
    await change({ selected: "u000" });
    await fireEvent.keyDown(tree(), { key: "Home" });
    expect([picked, shown()[0]]).toEqual([["u000"], expect.stringContaining("u000")]);
    await fireEvent.keyDown(tree(), { key: "End" });
    expect(picked).toHaveLength(2);
  });

  it("filters by name or id, and Esc clears it", async () => {
    show();
    const filter = screen.getByLabelText("Filter objects") as HTMLInputElement;
    await fireEvent.input(filter, { target: { value: "ogru" } });
    expect(shown()).toHaveLength(1);
    await fireEvent.input(filter, { target: { value: "nothing" } });
    expect(screen.getByText("Nothing matches “nothing”.")).toBeTruthy();

    await fireEvent.keyDown(filter, { key: "Escape" });

    expect(filter.value).toBe("");
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
  });

  it("says that it loads, or why it could not", async () => {
    const { change } = show({ entries: null });
    expect(screen.getByText("Loading the tree…")).toBeTruthy();
    await change({ entries: null, problem: "No map is open." });
    expect(screen.getByText("No map is open.")).toBeTruthy();
    expect(screen.queryByText("Loading the tree…")).toBeNull();
  });

  it("opens the menu of an object with a right click, or of the selected one with the key for it", async () => {
    const { menus } = show({ selected: "ogru" });
    await tick();
    await fireEvent.contextMenu(screen.getByRole("treeitem", { selected: true }), {
      button: 2,
      clientX: 5,
      clientY: 6,
    });
    await fireEvent.contextMenu(tree(), { button: 2 });
    await fireEvent.contextMenu(tree());
    // The rows are 22 high, and it is the fourth of them.
    expect(menus).toEqual([
      ["ogru", { x: 5, y: 6 }],
      ["ogru", { x: 28, y: 88 }],
    ]);
  });

  it("opens the menu by the key where the object is in sight", async () => {
    const { menus } = show({ selected: "ogru" });
    expect(await selected()).toBe("ogru");
    const list = tree();
    vi.spyOn(list, "clientHeight", "get").mockReturnValue(66);
    list.scrollTop = 2200;
    await fireEvent.contextMenu(list);
    expect(list.scrollTop).toBeLessThan(88);
    expect(menus).toEqual([["ogru", { x: 28, y: 88 - list.scrollTop }]]);
  });

  it("renames an object in its row, once: with Enter or by leaving the box, and not with Esc", async () => {
    const { renamed, change } = show({ selected: "ogru", renaming: "ogru" });
    await tick();
    const box = () => screen.getByLabelText("New name for ogru") as HTMLInputElement;
    expect([document.activeElement, box().value]).toEqual([box(), "Unit ogru"]);
    await fireEvent.input(box(), { target: { value: "Grunt" } });
    await fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
    expect(renamed).toEqual([]);
    await fireEvent.keyDown(box(), { key: "Enter" });
    await fireEvent.blur(box());
    expect(renamed).toEqual([["ogru", "Grunt"]]);

    await change({ selected: "ogru", renaming: null });
    await change({ selected: "ogru", renaming: "ogru" });
    await fireEvent.keyDown(box(), { key: "Escape" });
    expect(renamed.at(-1)).toEqual(["ogru", null]);
    expect(document.activeElement).toBe(tree());
  });

  it("has the box of a new name in sight, also of an object that the filter hides", async () => {
    const { change } = show();
    const box = () => screen.queryByLabelText("New name for u900");
    await change({ selected: "u900" });
    await tick();
    tree().scrollTop = 0;
    await fireEvent.scroll(tree());
    await fireEvent.click(group(/^Human/));
    await change({ selected: "u900", renaming: "u900" });
    await tick();
    await fireEvent.scroll(tree());
    expect(document.activeElement).toBe(box());

    await change({ selected: "u900", renaming: null });
    await fireEvent.input(filterBox(), { target: { value: "ogru" } });
    await change({ selected: "u900", renaming: "u900", filter: "ogru" });
    await tick();
    await fireEvent.scroll(tree());
    expect([filterBox().value, document.activeElement]).toEqual(["", box()]);
  });

  it("takes the name when its row goes, though Svelte draws then", async () => {
    // Chromium takes the focus from a box as it is removed, which jsdom does not.
    const { remove } = Element.prototype;
    const removed = vi.spyOn(Element.prototype, "remove").mockImplementation(function (
      this: Element,
    ) {
      const { activeElement } = document;
      if (this.contains(activeElement)) activeElement?.dispatchEvent(new FocusEvent("blur"));
      remove.call(this);
    });
    // As the page does, which first closes the box: Svelte refuses that from a listener it does not know.
    const state = new SvelteMap([["renaming", true]]);
    const names: (string | null)[] = [];
    const onrename = (_: Asked, name: string | null) => {
      state.set("renaming", false);
      names.push(name);
    };
    const { change } = show({ selected: "ogru", renaming: "ogru", onrename });
    await tick();
    const box = screen.getByLabelText("New name for ogru");
    await fireEvent.input(box, { target: { value: "Grunt" } });
    await change({ selected: "ogru", renaming: "ogru", entries: many, onrename });
    removed.mockRestore();
    expect([box.isConnected, names]).toEqual([false, ["Grunt"]]);
  });

  it("closes the folder that its object is in with Left, and opens it with Right", async () => {
    const { picked } = show({ selected: "ogru" });
    expect(await selected()).toBe("ogru");
    await fireEvent.keyDown(tree(), { key: "ArrowLeft" });
    expect([group(/^Orc/).ariaExpanded, shown()]).toEqual(["false", []]);
    await fireEvent.keyDown(tree(), { key: "ArrowRight" });
    expect([group(/^Orc/).ariaExpanded, shown()]).toEqual([
      "true",
      [expect.stringContaining("ogru")],
    ]);
    expect(picked).toEqual([]);
  });

  it("shows what is picked in the filters, and the object selected once they are cleared", async () => {
    const own = { ...entry("o000", "Custom"), baseId: "ogru", path: ["Custom", "Orc"] };
    const { filters, change } = show({ entries: [...entries, own], selected: "ogru" });
    await fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const check = (name: RegExp) => fireEvent.click(screen.getByRole("checkbox", { name }));
    const names = () =>
      screen.getAllByRole("checkbox").map((each) => each.closest("label")?.textContent?.trim());
    expect(names()).toEqual(["Standard 2001", "Custom 1", "Human 2000", "Orc 2"]);

    await check(/^Custom/);
    expect(screen.queryByRole("treeitem", { name: /^Standard/ })).toBeNull();
    expect(group(/^Custom/).textContent).toContain("1");
    await check(/^Human/);
    screen.getByText("Nothing matches the filters.");
    screen.getByRole("button", { name: "Filters (2)" });

    await fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(filters.count(objectFilters)).toBe(0);
    expect(await selected()).toBe("ogru");
    await change({ selected: "ogru" });
  });

  it("takes the filters away that hide an object to rename", async () => {
    const filters = new Filters();
    filters.toggle("origin", "custom");
    show({ selected: "ogru", renaming: "ogru", filters });
    await tick();
    await tick();
    expect(document.activeElement).toBe(screen.getByLabelText("New name for ogru"));
  });

  it("stays at its object while the arrows go through the name typed for it", async () => {
    const { picked } = show({ selected: "ogru", renaming: "ogru" });
    await tick();
    const box = screen.getByLabelText("New name for ogru");
    await fireEvent.keyDown(box, { key: "ArrowUp" });
    await fireEvent.keyDown(box, { key: "ArrowUp", ctrlKey: true });
    expect(picked).toEqual([]);
  });
});

describe("the tree of all kinds", () => {
  const own = { ...entry("o000", ""), baseId: "ogru", path: ["Custom", "Orc"] };
  const trees: readonly KindTree[] = [
    { kind: "unit", entries: [entry("ogru", "Orc"), own] },
    { kind: "item", entries: [entry("ratc", "Permanent")] },
    { kind: "upgrade", entries: null },
  ];
  const lines = () =>
    screen.getAllByRole("treeitem").map((row) => [row.ariaLevel, row.textContent?.trim()]);

  it("has the objects of each under it, which is closed until the user opens it", async () => {
    show({ trees });
    expect(lines()).toEqual([
      ["1", "Units 2"],
      ["1", "Items 1"],
    ]);
    await fireEvent.click(group(/^Units/));
    expect(lines()).toEqual([
      ["1", "Units 2"],
      ["2", "Standard 1"],
      ["3", "Orc 1"],
      ["2", "Custom 1"],
      ["3", "Orc 1"],
      ["1", "Items 1"],
    ]);
  });

  it("opens the kind and the folders of an object that is picked elsewhere", async () => {
    const { change } = show({ trees });
    await change({ trees, selected: "ogru" });
    expect(await selected()).toBe("ogru");
    expect(group(/^Items/).ariaExpanded).toBe("false");
  });

  it("finds what is typed in every kind, and leaves out those without it", async () => {
    show({ trees });
    await fireEvent.input(filterBox(), { target: { value: "ratc" } });
    expect(lines().map(([, text]) => text)).toEqual([
      "Items 1",
      "Standard 1",
      "Permanent 1",
      expect.stringContaining("ratc"),
    ]);
  });

  it("tells two objects of different kinds apart that have one id", async () => {
    const same: KindTree[] = [
      { kind: "buff", entries: [entry("same", "Human")] },
      { kind: "unit", entries: [entry("same", "Human")] },
    ];
    const { change } = show({ trees: same });
    await change({ trees: same, selected: "same" });
    expect(await selected()).toBe("same");
    expect(group(/^Buffs/).ariaExpanded).toBe("false");
    expect(screen.getAllByRole("treeitem", { selected: true })).toHaveLength(1);
  });

  it("offers in the filters what any of them has, each choice once", async () => {
    show({ trees });
    await fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const names = screen
      .getAllByRole("checkbox")
      .map((each) => each.closest("label")?.textContent?.trim());
    expect(names).toEqual(["Standard 2", "Custom 1"]);
  });
});

describe("the kinds over the tree", () => {
  const kind = (name: string) => screen.getByRole("button", { name });
  const pressed = () =>
    within(screen.getByRole("group", { name: "Kinds" }))
      .getAllByRole("button", { pressed: true })
      .map(({ title }) => title);

  it("leave only the one clicked in it, and all with a second click", async () => {
    const { filters } = show();
    await fireEvent.click(kind("Items"));
    expect([filters.of("kind"), pressed()]).toEqual([["item"], ["Items"]]);
    await fireEvent.click(kind("Units"));
    expect([filters.of("kind"), pressed()]).toEqual([["unit"], ["Units"]]);
    await fireEvent.click(kind("Units"));
    expect(filters.of("kind")).toEqual([]);
  });

  it("come to those picked already, or go from them, with Ctrl", async () => {
    const { filters } = show();
    await fireEvent.click(kind("Items"));
    await fireEvent.click(kind("Units"), { ctrlKey: true });
    expect([filters.of("kind"), pressed()]).toEqual([
      ["item", "unit"],
      ["Units", "Items"],
    ]);
    await fireEvent.click(kind("Items"), { ctrlKey: true });
    expect(filters.of("kind")).toEqual(["unit"]);
  });
});
