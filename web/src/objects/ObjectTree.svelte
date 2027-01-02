<script lang="ts">
/** The tree of all kinds of object, with its filters. */
import { tick, untrack } from "svelte";
import { type Kind, objectRules, type TreeEntry } from "../bridge/index.ts";
import {
  type Filters,
  type MenuPlace,
  QuickFilters,
  RenameInput,
  Tree,
  TreeBar,
  t,
  whyEmpty,
} from "../controls/index.ts";
import {
  choicesOf,
  filterGroups,
  iconPath,
  kindLooks,
  objectFilters,
  Picture,
  passesFilters,
} from "../lists/index.ts";
import type { Asked } from "./actions.svelte.ts";
import { kindFilter } from "./editor.svelte.ts";
import {
  type KindTree,
  keyOf,
  keysAround,
  type ObjectLine,
  objectLines,
  opensFirst,
} from "./lines.ts";

type Props = {
  /** The kinds that show. */
  trees: readonly KindTree[];
  /** Why they could not be read; "" when they could. */
  problem: string;
  selected: Asked | null;
  /**
   * Whether the user is in the tree, where a copy takes its object: elsewhere it only shows faintly which one is open
   * (mdlsvensson, 2026-10-27).
   */
  active: boolean;
  /** The object whose name is in a box to change (mdlsvensson, 2026-10-29); null for none. */
  renaming: Asked | null;
  filter: string;
  /** Whether the user asked for the box of the filter, until it has the cursor. */
  asksFilter?: boolean;
  filters: Filters;
  /** The kinds and groups that the user opened or closed, by their keys. */
  toggled?: Record<string, boolean>;
  onpick: (object: Asked) => void;
  /** An object's menu is asked for. */
  onmenu: (object: Asked, at: MenuPlace) => void;
  /** A name was typed for the object renamed; null when the user gave it up. */
  onrename: (object: Asked, name: string | null) => void;
  /** Opens or closes all that shows. */
  onfold: (open: boolean) => void;
};

let {
  trees,
  problem,
  selected,
  active,
  renaming,
  filter = $bindable(),
  asksFilter = $bindable(false),
  filters,
  toggled = $bindable({}),
  onpick,
  onmenu,
  onrename,
  onfold,
}: Props = $props();

/** Each kind has an icon and a colour of its own (mdlsvensson, 2026-10-27). */
const kinds = objectRules.kinds.map((kind) => ({ id: kind, ...kindLooks[kind] }));

let tree: Tree<ObjectLine> | undefined = $state();

const isOpen = (kind: Kind, key: string): boolean => toggled[key] ?? opensFirst(kind, key);

// All is open then, whatever the user does with it.
const isFiltered = $derived(filter.trim() !== "");
const picked = $derived(filters.count(objectFilters));
const passes = (entry: TreeEntry, kind: Kind) =>
  picked === 0 || passesFilters(choicesOf(entry, kind), filters);
const wanted = $derived(
  picked === 0
    ? trees
    : trees.map(({ kind, entries }) => ({
        kind,
        entries: entries?.filter((entry) => passes(entry, kind)) ?? null,
      })),
);
const lines = $derived(
  trees.some(({ entries }) => entries) ? objectLines(wanted, filter, isOpen) : null,
);

const selectedKey = $derived(selected && keyOf(selected.kind, selected.id));
const renamingKey = $derived(renaming && keyOf(renaming.kind, renaming.id));

const groups = () =>
  filterGroups(
    trees.flatMap(({ kind, entries }) =>
      (entries ?? []).map((entry) => [choicesOf(entry, kind), 1] as const),
    ),
    filters,
  );

function toggle({ kind, key }: ObjectLine): void {
  if (!isFiltered) toggled[key] = !isOpen(kind, key);
}

function find(object: Asked | null): TreeEntry | undefined {
  const all = trees.find(({ kind }) => kind === object?.kind)?.entries;
  return all?.find(({ id }) => id === object?.id);
}

// Opens what an object picked elsewhere is in and scrolls it into view: when it is picked, goes to other groups, or other kinds or
// the whole tree show again. Only once: a group the user closes afterwards stays closed, and a tree read again after an edit leaves
// the scroll alone.
let revealed = "";
$effect(() => {
  const entry = find(selected);
  const shown = trees.map(({ kind }) => kind);
  const place =
    selected && entry
      ? [
          entry.id,
          isFiltered,
          passes(entry, selected.kind),
          ...shown,
          "",
          ...keysAround(selected.kind, entry),
        ].join("\n")
      : "";
  untrack(() => {
    if (selected && entry && place !== revealed) void reveal(selected.kind, entry);
    revealed = place;
  });
});

// The box of a new name is in the object's row, which has to be there.
$effect(() => {
  const entry = find(renaming);
  if (!renaming || !entry) return;
  const { kind } = renaming;
  untrack(() => {
    if (!passes(entry, kind)) filters.clear(objectFilters);
    if (!lines?.some(({ key }) => key === renamingKey)) filter = "";
    void reveal(kind, entry);
  });
});

async function reveal(kind: Kind, entry: TreeEntry): Promise<void> {
  for (const key of keysAround(kind, entry)) {
    if (!isOpen(kind, key)) toggled[key] = true;
  }
  await tick();
  tree?.goTo(keyOf(kind, entry.id));
}

const objectOf = (line: ObjectLine): Asked | null =>
  line.type === "entry" ? { kind: line.kind, id: line.entry.id } : null;

function pick(line: ObjectLine): void {
  const object = objectOf(line);
  if (object) onpick(object);
}

function openMenu(line: ObjectLine, at: MenuPlace): void {
  const object = objectOf(line);
  if (object) onmenu(object, at);
}
</script>

<TreeBar
  label={t("tree.filterPlaceholder")}
  name={t("tree.filter")}
  bind:filter
  bind:asked={asksFilter}
  menu={{ filters, ids: objectFilters, groups }}
  {lines}
  onfold={isFiltered ? null : onfold}
/>
<QuickFilters label={t("objects.kinds")} {filters} group={kindFilter} choices={kinds} />
<Tree
  label={t("objects.tree")}
  {lines}
  {problem}
  empty={whyEmpty(filter, picked)}
  isChosen={({ key }) => key === selectedKey}
  {active}
  passes={({ type }) => type !== "entry"}
  onpick={(line) => line.key !== selectedKey && pick(line)}
  onclick={pick}
  onmenu={openMenu}
  ontoggle={toggle}
  bind:this={tree}
>
  {#snippet content(line)}
    {#if line.type === "kind"}
      {@const { name, icon: Icon, color } = kindLooks[line.kind]}
      <span class="shrink-0 {color}"><Icon size={14} /></span>
      <span class="truncate font-semibold {color}">{name}</span>
      <span class="ml-auto font-mono text-mono text-faint">{line.count}</span>
    {:else if line.type === "group"}
      <span class="truncate">{line.name}</span>
      <span class="ml-auto font-mono text-mono font-normal text-faint">{line.count}</span>
    {:else if line.key === renamingKey}
      {@const object = { kind: line.kind, id: line.entry.id }}
      <RenameInput
        value={line.entry.name}
        label={t("tree.newName", { id: line.entry.id })}
        onname={(name) => onrename(object, name)}
        next={() => tree}
      />
      <span class="pl-2 font-mono text-mono text-faint">{line.entry.id}</span>
    {:else}
      {@const { entry } = line}
      {@const icon = iconPath(entry)}
      <!-- As World Editor shows one beside each object (mdlsvensson, 2026-10-27). The frame covers the border the game's
           icons have (mdlsvensson, 2026-10-29). -->
      {#if icon}
        <span class="relative size-4 shrink-0">
          <Picture path={icon} class="size-full" />
          <span
            class="pointer-events-none absolute inset-0 rounded-[2px] shadow-[inset_0_0_0_1px_var(--text-faint)]"
          ></span>
        </span>
      {/if}
      <span class="truncate {entry.baseId === null ? '' : 'text-accent-text'}">
        {entry.name}
        {#if entry.suffix}<span class="text-muted">{entry.suffix}</span>{/if}
      </span>
      {#if entry.changed && entry.baseId === null}
        <span class="size-1.5 shrink-0 rounded-full bg-changed" title={t("tree.changed")}></span>
      {/if}
      <span class="ml-auto pl-2 font-mono text-mono text-faint">{entry.id}</span>
    {/if}
  {/snippet}
</Tree>
