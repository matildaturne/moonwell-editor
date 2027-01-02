// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, expect, it } from "vitest";
import { Filters } from "./filters.svelte.ts";
import Tree, { type TreeLine } from "./Tree.svelte";
import TreeBar from "./TreeBar.svelte";

afterEach(cleanup);

const content = createRawSnippet((line: () => TreeLine) => ({
  render: () => `<span>${line().key}</span>`,
}));
const line = (key: string, depth: number, open: boolean | null = null): TreeLine => ({
  key,
  depth,
  open,
});
/** A heading over others. */
const all: TreeLine = { ...line("All", 0, true), heading: true };
const lines = [line("a", 0, true), line("a1", 1), line("a2", 1), line("b", 0, false), line("c", 0)];

function show(given: Partial<{ lines: TreeLine[] | null; problem: string; empty: string }> = {}) {
  const said: string[] = [];
  const props = {
    label: "Things",
    lines: lines as TreeLine[] | null,
    content,
    isChosen: ({ key }: TreeLine) => key === "a1",
    passes: ({ key }: TreeLine) => key === "b",
    onpick: ({ key }: TreeLine) => said.push(`pick ${key}`),
    onclick: ({ key }: TreeLine, _: unknown, through: readonly TreeLine[] | null) =>
      said.push(`click ${key}${through ? ` ${through.map((each) => each.key)}` : ""}`),
    ontoggle: ({ key }: TreeLine) => said.push(`toggle ${key}`),
    onmenu: ({ key }: TreeLine) => said.push(`menu ${key}`),
    ...given,
  };
  const { rerender } = render(Tree, props as never);
  const change = (more: Partial<typeof props>) => rerender({ ...props, ...more } as never);
  return { said, change };
}

const tree = () => screen.getByRole("tree");
const row = (name: string) => screen.getByRole("treeitem", { name });
const press = async (...keys: string[]) => {
  for (const key of keys) await fireEvent.keyDown(tree(), { key });
};

it("goes through the lines that can be picked", async () => {
  const { said } = show();
  await press("ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "Home");
  expect(said).toEqual(["pick a", "pick a1", "pick a2", "pick c", "pick a"]);
});

it("opens with Right and closes with Left, from within too", async () => {
  const { said } = show();
  await fireEvent.click(row("a2"));
  await press("ArrowRight", "ArrowLeft");
  await fireEvent.click(row("a"));
  await press("ArrowLeft");
  await fireEvent.click(row("c"));
  await press("ArrowLeft");
  expect(said).toEqual(["click a2", "toggle a", "click a", "toggle a", "click c"]);
});

it("opens a line that is none to pick with a click, and the keys go on from it", async () => {
  const { said } = show();
  await fireEvent.click(row("b"));
  await press("ArrowDown");
  expect(said).toEqual(["toggle b", "pick c"]);
});

it("gives a click with Shift the lines from the one picked last", async () => {
  const { said } = show();
  await fireEvent.click(row("a2"));
  await fireEvent.click(row("c"), { shiftKey: true });
  await fireEvent.click(row("a"), { shiftKey: true });
  expect(said).toEqual(["click a2", "click c a2,b,c", "click a a,a1,a2"]);
});

it("goes on from where a line was, and anew in another tree", async () => {
  const { said, change } = show();
  await fireEvent.click(row("a2"));
  await change({ lines: lines.filter(({ key }) => key !== "a2") });
  await press("ArrowUp");
  expect(said.at(-1)).toBe("pick a1");
  await change({ lines: [line("x", 0), line("y", 0)] });
  await press("ArrowDown");
  expect(said.at(-1)).toBe("pick x");
});

it("has a menu by the key for it where the keys are, and by a right click", async () => {
  const { said } = show();
  await fireEvent.contextMenu(tree());
  expect(said).toEqual([]);
  await fireEvent.contextMenu(row("c"), { button: 2 });
  await fireEvent.contextMenu(tree());
  expect(said).toEqual(["menu c", "menu c"]);
  expect(document.activeElement).toBe(tree());
});

it("sets a line in as far as it is said to, whatever its level", async () => {
  const { change } = show();
  const levels = () =>
    screen.getAllByRole("treeitem").map((each) => each.getAttribute("aria-level"));
  expect(levels()).toEqual(["1", "2", "2", "1", "1"]);
  await change({ lines: [all, { ...line("a", 1, false), indent: 0 }] });
  expect(levels()).toEqual(["1", "2"]);
  // The text of a heading, which has no arrow, is level with the arrows of what it holds.
  const starts = screen.getAllByRole("treeitem").map(({ style }) => style.paddingLeft);
  expect(starts).toEqual(["14px", "10px"]);
});

it("says that it loads, why it could not, or why it is empty", async () => {
  const { change } = show({ lines: null });
  screen.getByText("Loading the tree…");
  await change({ lines: null, problem: "No map is open." });
  screen.getByText("No map is open.");
  await change({ lines: [], problem: "", empty: "Nothing is here." });
  screen.getByText("Nothing is here.");
});

it("has its bar offer only what there is to open or to close", async () => {
  const folds: boolean[] = [];
  const props = { label: "Folders", lines, onfold: (open: boolean) => folds.push(open) };
  const { rerender } = render(TreeBar, props);
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  await fireEvent.click(button("Expand all"));
  await fireEvent.click(button("Collapse all"));
  expect(folds).toEqual([true, false]);
  // A heading over the others stays open.
  await rerender({ ...props, lines: [all, line("a", 1)] });
  expect([button("Expand all").disabled, button("Collapse all").disabled]).toEqual([true, true]);
  await rerender({ ...props, onfold: null });
  expect([button("Expand all").disabled, button("Collapse all").disabled]).toEqual([true, true]);
});

it("keeps a choice that nothing has any more, to take it away again", () => {
  const filters = new Filters();
  const group = (counts: [string, number][]) =>
    filters.group("owner", "Owner", new Map(counts), (name) => ({ name }));
  expect(group([["1", 4]])).toEqual([]);
  filters.toggle("owner", "2");
  expect(group([["1", 4]])[0]?.choices.map(({ id, count }) => [id, count])).toEqual([
    ["1", 4],
    ["2", 0],
  ]);
  expect([filters.passes("owner", "2"), filters.passes("owner", "1")]).toEqual([true, false]);
  expect([filters.passes("owner", ""), filters.passes("origin", "")]).toEqual([false, true]);
  filters.toggle("owner", "2");
  expect(filters.passes("owner", "1")).toBe(true);
});
