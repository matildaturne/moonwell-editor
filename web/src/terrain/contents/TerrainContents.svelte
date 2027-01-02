<script lang="ts">
/**
 * The contents of the terrain page: all that stands on the map by its kind and type, the regions and cameras, and the tables. A
 * click chooses it, with Ctrl beside what is chosen already and with Shift up to it, and a double click takes the view there. On a
 * type it only opens or closes that (mdlsvensson, 2026-12-28): its menu, a click with Ctrl and the arrow keys choose all of it.
 */
import { untrack } from "svelte";
import {
  type Held,
  IconButton,
  icons,
  type MenuPlace,
  type OpenMenu,
  PopMenu,
  type Shell,
  Tree,
  TreeBar,
  t,
  whyEmpty,
} from "../../controls/index.ts";
import { iconPath, type ObjectLists, Picture } from "../../lists/index.ts";
import { toggled } from "../choosing.ts";
import { describeThing } from "../found.ts";
import { objectKindOf } from "../looks.ts";
import { menuOfThings, menuOfType } from "../menu.ts";
import type { TableKind } from "../tables.svelte.ts";
import type { TerrainEditor } from "../terrain.svelte.ts";
import { type Heading, headingLooks, type Line } from "./contents.svelte.ts";

type Props = {
  editor: TerrainEditor;
  lists: ObjectLists;
  shell: Pick<Shell, "keyOf" | "showObject">;
};

let { editor, lists, shell }: Props = $props();

const { chosen, contents, drawn } = $derived(editor);
const { filters, lines } = $derived(contents);

/** The headings under which the user makes something new, with what the button for that is called. */
const makes: Partial<Record<Heading, { kind: TableKind; name: string }>> = {
  itemTable: { kind: "itemTable", name: t("terrain.tables.addTable") },
  randomGroup: { kind: "randomGroup", name: t("terrain.tables.addGroup") },
};

const numbers = $derived(new Set(chosen.numbers));
const marks = $derived(new Set(chosen.marks.map(({ kind, number }) => `${kind} ${number}`)));
/** How many things of each type are chosen. */
const byType = $derived.by(() => {
  const counts = new Map<string, number>();
  for (const { kind, typeId } of chosen.things) {
    const key = `${kind} ${typeId}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
});

function isChosen(line: Line): boolean {
  if (line.what === "thing") return numbers.has(line.number);
  if (line.what === "type") {
    // The filters can leave only some of a type, and others of it be chosen.
    const enough = (byType.get(line.key) ?? 0) >= line.numbers.length;
    return enough && line.numbers.every((number) => numbers.has(number));
  }
  if (line.what === "heading" || line.what === "folder") return false;
  if (line.what === "table") {
    const { table } = chosen;
    return table?.kind === line.table.kind && table.number === line.table.number;
  }
  return marks.has(line.key);
}

let tree: Tree<Line> | undefined = $state();
/** What is chosen, the last of several, by the key of its own line; "" for nothing. */
const newest = $derived.by(() => {
  const mark = chosen.mark ?? chosen.table;
  const number = chosen.numbers.at(-1);
  if (mark) return `${mark.kind} ${mark.number}`;
  return number === undefined ? "" : `thing ${number}`;
});
/** What was chosen last by a pick here. */
let picked = "";
let menu = $state.raw<OpenMenu | null>(null);

// What is chosen on the map comes into view, unless it was here that it was chosen.
$effect(() => {
  const key = newest;
  untrack(() => {
    const own = key === picked;
    picked = "";
    if (key === "" || own) return;
    const number = chosen.numbers.at(-1);
    const line = number === undefined ? null : lines[contents.lineOf(number)];
    tree?.goTo(line?.key ?? key);
  });
});

// So does what the user asks for from a menu, with as much under it as there is room for, and the keys go on from there.
$effect(() => {
  const { asked } = contents;
  if (!tree || !lines.some(({ key }) => key === asked)) return;
  tree.goTo(asked ?? "", 8);
  tree.focus();
  contents.asked = null;
});

/** The numbers of some lines when all are things or all regions, as one line is; null for others. */
function numbersOf(some: readonly Line[], { what }: Line): number[] | null {
  const all = some.flatMap((each) => {
    if (each.what === "mark" && each.mark.kind === "region") return [each.mark.number];
    return each.what === "thing" ? [each.number] : [];
  });
  const same = some.every((each) => each.what === what);
  return same && all.length === some.length ? all : null;
}

/**
 * Chooses what a line stands for. With Ctrl it comes to what is chosen already, or goes from it. With Shift all come from the
 * line picked last to this one.
 */
function click(line: Line, { ctrlKey }: Held, through: readonly Line[] | null): void {
  const all = through && numbersOf(through, line);
  if (!all) {
    // The next click with Shift goes from here then.
    if (through) tree?.goTo(line.key);
    if (line.what === "type" && !ctrlKey) contents.toggle(line);
    else choose(line, ctrlKey);
  } else if (line.what === "mark") editor.picks.regions(all);
  else editor.picks.things(all);
  picked = newest;
}

/** Chooses what a line stands for alone, which is all of a type. */
function pick(line: Line): void {
  choose(line);
  picked = newest;
}

function choose(line: Line, ctrlKey = false): void {
  if (line.what === "mark") {
    const { kind, number } = line.mark;
    if (!ctrlKey || kind !== "region") editor.picks.mark(line.mark);
    else
      editor.picks.regions(
        toggled(
          chosen.regions.map((region) => region.number),
          [number],
        ),
      );
  } else if (line.what === "table") editor.picks.table(line.table);
  else if (line.what === "type" || line.what === "thing") {
    const all = line.what === "type" ? line.numbers : [line.number];
    editor.picks.things(ctrlKey ? toggled(chosen.numbers, all) : all);
  }
}

function openMenu(line: Line, at: MenuPlace): void {
  if (line.what === "table") {
    pick(line);
    const note = shell.keyOf("deleteObject");
    menu = {
      items: [{ name: t("terrain.remove"), note, danger: true, run: editor.tables.remove }],
      at,
    };
  }
  if (line.what !== "thing" && line.what !== "type") return;
  const thing = drawn.things.get(line.what === "thing" ? line.number : (line.numbers[0] ?? 0));
  if (line.what === "type" && !isChosen(line)) {
    menu = { items: menuOfType(editor, shell, lists, thing, () => pick(line)), at };
    return;
  }
  if (!isChosen(line)) pick(line);
  menu = { items: menuOfThings(editor, shell, lists, thing), at };
}

function open(line: Line): void {
  if (line.what === "table") editor.editValues();
  else if (!("open" in line)) editor.look();
}

function iconOf(line: Line): string {
  const objects = line.what === "type" ? objectKindOf(line.kind) : null;
  const found = objects && line.what === "type" ? lists.find(objects, line.typeId) : null;
  return found ? iconPath(found) : "";
}

const place = (x: number, y: number) => `${Math.round(x)}, ${Math.round(y)}`;
</script>

<aside class="flex min-h-0 flex-col overflow-hidden rounded-ui bg-panel" aria-label={t("terrain.contents")}>
  <TreeBar
    label={t("terrain.contentsFilter")}
    bind:filter={contents.filter}
    bind:asked={editor.asksFilter}
    menu={{ filters, ids: contents.filterIds, groups: contents.filterGroups }}
    {lines}
    onfold={contents.foldAll}
  >
    <IconButton
      name={t("terrain.contentsInFolders")}
      icon={icons.folder}
      pressed={contents.inFolders}
      onclick={contents.switchFolders}
    />
  </TreeBar>
  <Tree
    label={t("terrain.contents")}
    {lines}
    empty={drawn.ready
      ? whyEmpty(contents.filter, filters.count(contents.filterIds), t("terrain.contentsEmpty"))
      : ""}
    {isChosen}
    passes={({ what }) => what === "heading" || what === "folder"}
    onpick={pick}
    onclick={click}
    ondblclick={open}
    onmenu={openMenu}
    ontoggle={(line) => contents.toggle(line)}
    bind:this={tree}
  >
    {#snippet content(line)}
      {#if line.what === "heading"}
        <span class="truncate font-semibold {headingLooks[line.of].color ?? ''}">{headingLooks[line.of].name}</span>
        {@const made = makes[line.of]}
        {#if made}
          <IconButton
            name={made.name}
            icon={icons.plus}
            size={13}
            tabindex={-1}
            onclick={(event) => {
              event.stopPropagation();
              void editor.addTable(made.kind);
            }}
          />
        {/if}
        <span class="ml-auto font-mono text-mono text-faint">{line.count}</span>
      {:else if line.what === "folder"}
        <span class="truncate">{line.name}</span>
        <span class="ml-auto font-mono text-mono text-faint">{line.count}</span>
      {:else if line.what === "type"}
        {@const icon = iconOf(line)}
        {#if icon}<Picture path={icon} class="size-4" />{/if}
        <span class="truncate {byType.has(line.key) && !isChosen(line) ? 'text-accent-text' : ''}">{line.name}</span>
        <span class="ml-auto font-mono text-mono text-faint">{line.numbers.length}</span>
      {:else if line.what === "mark" || line.what === "table"}
        <span class="truncate">{line.name}</span>
      {:else}
        {@const thing = drawn.things.get(line.number)}
        {#if thing}
          <span class="truncate">{describeThing(thing).owner || thing.name}</span>
          <span class="ml-auto font-mono text-mono text-faint">{place(thing.x, thing.y)}</span>
        {/if}
      {/if}
    {/snippet}
  </Tree>
</aside>

<PopMenu label={t("terrain.group.select")} bind:menu />
