<script module lang="ts">
/** A line of a tree. Those under it come after it, and lie deeper. */
export type TreeLine = {
  key: string;
  /** How deep it lies, from 0. */
  depth: number;
  /** How far it is set in, where that is not as deep as it lies: what is under a heading is level with it. */
  indent?: number;
  /** Whether it is a heading, such as Custom, which has no arrow. */
  heading?: boolean;
  /** Whether what is under it shows; null or nothing for one that holds nothing. */
  open?: boolean | null;
};
</script>

<script lang="ts" generics="Line extends TreeLine">
/**
 * The lines of a tree, as the contents of every page have them: how they look, and what the mouse and the keys do. The page says what
 * lines there are, what is in one, and what it is to pick it.
 *
 * Up and Down pick the next line, and Home and End the first and the last. Right opens a line. Left closes it, or the one it is in
 * where it has nothing to close.
 */
import { type Snippet, untrack } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { Held } from "./choosing.ts";
import FoldArrow from "./FoldArrow.svelte";
import LongList from "./LongList.svelte";
import { foldByKey, goByKey } from "./listKeys.ts";
import type { MenuPlace } from "./Menu.svelte";
import { t } from "./text.ts";

type Props = {
  /** Its name for screen readers. */
  label: string;
  /** Those that show; null while they load. */
  lines: readonly Line[] | null;
  /** What is in a line, after its arrow. */
  content: Snippet<[Line]>;
  /** Why the lines could not be read; "" when they could. */
  problem?: string;
  /** What to say when there is no line. */
  empty?: string;
  isChosen: (line: Line) => boolean;
  /** Whether the user is in the tree. Elsewhere it only shows faintly what is chosen. */
  active?: boolean;
  /** Whether a line is none to pick, as a folder that only holds others: the keys pass it, and a click opens or closes it. */
  passes?: (line: Line) => boolean;
  /** The user picks a line alone, with a key or a click. */
  onpick: (line: Line) => void;
  /** For a tree where a click does more than that. `through` is what Shift takes: the lines from the one picked last to this one. */
  onclick?: (line: Line, held: Held, through: readonly Line[] | null) => void;
  ondblclick?: (line: Line) => void;
  /** A line's menu is asked for, by a right click or by the key for it. */
  onmenu?: (line: Line, at: MenuPlace) => void;
  /** Opens or closes a line. */
  ontoggle: (line: Line) => void;
  /** What else a row has, such as its tooltip and what can be dropped on it. */
  attributes?: (line: Line) => Omit<HTMLAttributes<HTMLDivElement>, "class"> & { class?: string };
};

let {
  label,
  lines,
  content,
  problem = "",
  empty = "",
  isChosen,
  active = true,
  passes = () => false,
  onpick,
  onclick = onpick,
  ondblclick,
  onmenu,
  ontoggle,
  attributes,
}: Props = $props();

const rowHeight = 22;
const rows = $derived(lines ?? []);

let list: LongList<Line> | undefined = $state();
/** The line that the keys go on from, and the lines there were when they came to it. */
let last: { key: string | null; among: readonly Line[] } = { key: null, among: [] };

const goOnFrom = ({ key }: Line) => {
  last = { key, among: rows };
};

export function focus(): void {
  list?.focus();
}

/**
 * Has the keys go on from a line, and brings it into view, with `under` of the lines after it where there is room. Does nothing while
 * there is no such line.
 */
export function goTo(key: string, under = 0): void {
  untrack(() => {
    const at = rows.findIndex((line) => line.key === key);
    const line = rows[at];
    if (!line) return;
    goOnFrom(line);
    list?.show(Math.min(at + under, rows.length - 1));
    list?.show(at);
  });
}

/**
 * The index of the line that the keys go on from, or of the one that it was folded into; below 0 for none. Once it is gone, as after a
 * delete, it is between two: half a line before the next one that is still there.
 */
function whereLast(): number {
  const { key, among } = last;
  const now = rows.findIndex((line) => line.key === key);
  const was = among.findIndex((line) => line.key === key);
  if (now >= 0 || was < 0) return now;
  const indexes = new Map(rows.map((line, index) => [line.key, index]));
  let depth = among[was]?.depth ?? 0;
  for (const above of among.slice(0, was).reverse()) {
    if (above.depth >= depth) continue;
    depth = above.depth;
    const at = indexes.get(above.key) ?? -1;
    if (rows[at]?.open === false) return at;
  }
  const next = among.slice(was + 1).find((line) => indexes.has(line.key));
  // It is another tree when none of them is left, and its keys start anew.
  if (!next && !among.some((line) => indexes.has(line.key))) return -1;
  return (indexes.get(next?.key ?? "") ?? rows.length) - 0.5;
}

/** The lines from the one picked last to this one; null when that one is gone. */
function linesTo(line: Line): readonly Line[] | null {
  const from = rows.findIndex(({ key }) => key === last.key);
  const to = rows.findIndex(({ key }) => key === line.key);
  return from < 0 ? null : rows.slice(Math.min(from, to), Math.max(from, to) + 1);
}

function click(line: Line, { ctrlKey, shiftKey }: MouseEvent): void {
  list?.focus();
  if (passes(line)) {
    goOnFrom(line);
    ontoggle(line);
    return;
  }
  const through = shiftKey ? linesTo(line) : null;
  // With Shift, the next click goes from the same one.
  if (!through) goOnFrom(line);
  onclick(line, { ctrlKey, shiftKey }, through);
}

/** Opens the line that the keys are at, or closes it or else the one it is in. */
function fold(at: number, opens: boolean): void {
  const line = rows[at];
  if (!line) return;
  if (typeof line.open === "boolean" && line.open !== opens) {
    goOnFrom(line);
    ontoggle(line);
  } else if (!opens) {
    const around = rows.slice(0, at).findLastIndex(({ depth }) => depth < line.depth);
    const holder = rows[around];
    if (!holder) return;
    ontoggle(holder);
    list?.show(around);
  }
}

/** Whether an event is for a box in a row, such as that of a new name. */
const isOfBox = ({ target }: Event) => target instanceof HTMLInputElement;

function onkeydown(event: KeyboardEvent): void {
  if (isOfBox(event)) return;
  const from = whereLast();
  const at = event.key === "ArrowUp" ? Math.ceil(from) : Math.floor(from);
  const isPassed = (index: number) => {
    const line = rows[index];
    return line !== undefined && passes(line);
  };
  const to = goByKey(event, { at, count: rows.length, passes: isPassed });
  const opens = foldByKey(event);
  if (to !== null) {
    const line = rows[to];
    // There can be none further on from where one was that is gone.
    const stays = to === at && at !== from;
    if (line && !passes(line) && !stays) {
      goOnFrom(line);
      onpick(line);
      list?.show(to);
    }
  } else if (opens !== null) {
    fold(at, opens);
  } else {
    return;
  }
  event.preventDefault();
}

function menuByClick(event: MouseEvent, line: Line): void {
  if (isOfBox(event)) return;
  event.preventDefault();
  list?.focus();
  goOnFrom(line);
  onmenu?.(line, { x: event.clientX, y: event.clientY });
}

/** The key for a menu goes to the list, which has the focus, and opens the menu of the line that the keys are at. */
function menuByKey(event: MouseEvent & { currentTarget: HTMLElement }): void {
  if (event.button === 2 || event.target !== event.currentTarget) return;
  const at = whereLast();
  const line = rows[at];
  if (!line || !list) return;
  event.preventDefault();
  onmenu?.(line, list.menuPlaceOf(at));
}

function lookOf(line: Line, on: boolean): string {
  if (on) return active ? "bg-selection text-normal [&_*]:text-inherit" : "bg-raised text-normal";
  return line.heading ? "font-semibold hover:text-normal" : "hover:bg-hover";
}

/** Where a line starts. The text of a heading is level with the arrows of what it holds (mdlsvensson, 2026-11-01). */
const startOf = ({ depth, indent = depth, heading }: Line) => (heading ? 14 : 10) + indent * 16;
</script>

{#if problem}
  <p class="m-0 px-2.5 text-warning">{problem}</p>
{:else if !lines}
  <p class="m-0 px-2.5 text-muted">{t("tree.loading")}</p>
{:else if lines.length === 0 && empty}
  <p class="m-0 px-2.5 text-muted">{empty}</p>
{/if}

<LongList
  {label}
  role="tree"
  items={rows}
  keyOf={({ key }) => key}
  {rowHeight}
  bind:this={list}
  {onkeydown}
  oncontextmenu={menuByKey}
>
  {#snippet row(line)}
    {@const on = isChosen(line)}
    {@const { class: more = "", ...others } = attributes?.(line) ?? {}}
    <!-- svelte-ignore a11y_click_events_have_key_events (the list has the keys) -->
    <div
      {...others}
      class="flex items-center gap-1.5 pr-2.5 whitespace-nowrap {lookOf(line, on)} {more}"
      style:height="{rowHeight}px"
      style:padding-left="{startOf(line)}px"
      role="treeitem"
      aria-level={line.depth + 1}
      aria-selected={on}
      aria-expanded={line.open ?? undefined}
      tabindex="-1"
      onclick={(event) => click(line, event)}
      ondblclick={() => ondblclick?.(line)}
      oncontextmenu={(event) => menuByClick(event, line)}
    >
      {#if !line.heading}
        <FoldArrow
          open={line.open ?? null}
          onclick={() => {
            list?.focus();
            ontoggle(line);
          }}
        />
      {/if}
      {@render content(line)}
    </div>
  {/snippet}
</LongList>
