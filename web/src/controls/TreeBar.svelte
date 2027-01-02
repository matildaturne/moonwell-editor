<script lang="ts">
/** What stands over a tree: the text and the filters that narrow it, what the page has besides, and what opens or closes all of it. */
import type { Snippet } from "svelte";
import FilterBox from "./FilterBox.svelte";
import FilterMenu from "./FilterMenu.svelte";
import type { FilterGroup, Filters } from "./filters.svelte.ts";
import IconButton from "./IconButton.svelte";
import { icons } from "./icons.ts";
import type { TreeLine } from "./Tree.svelte";
import { t } from "./text.ts";

type Props = {
  /** What stands in the box of the text while that is empty, or in its place where the tree has none. */
  label: string;
  /** The box's name for screen readers, where that is not the same. */
  name?: string;
  /** What is typed in the box; without this there is none. */
  filter?: string;
  /** Whether the user asked for the box, until it has the cursor. */
  asked?: boolean;
  menu?: { filters: Filters; ids: readonly string[]; groups: () => FilterGroup[] };
  /** The lines of the tree that show. */
  lines: readonly TreeLine[] | null;
  /** Opens or closes all lines but the headings; null while they stay as they are. */
  onfold: ((open: boolean) => void) | null;
  /** The page's own buttons. */
  children?: Snippet;
};

let {
  label,
  name,
  filter = $bindable(),
  asked = $bindable(false),
  menu,
  lines,
  onfold,
  children,
}: Props = $props();

const canClose = $derived(lines?.some(({ heading, open }) => open && !heading) ?? false);
const canOpen = $derived(lines?.some(({ open }) => open === false) ?? false);
</script>

<div class="flex items-center gap-0.5 p-[3px]">
  {#if filter === undefined}
    <span class="min-w-0 flex-1 truncate px-2 text-muted">{label}</span>
  {:else}
    <FilterBox class="min-w-0 flex-1 px-2" {label} {name} bind:text={filter} bind:asked />
  {/if}
  {#if menu}<FilterMenu {...menu} />{/if}
  {@render children?.()}
  <IconButton
    name={t("details.collapseAll")}
    icon={icons.collapseAll}
    disabled={!onfold || !canClose}
    onclick={() => onfold?.(false)}
  />
  <IconButton
    name={t("details.expandAll")}
    icon={icons.expandAll}
    disabled={!onfold || !canOpen}
    onclick={() => onfold?.(true)}
  />
</div>
