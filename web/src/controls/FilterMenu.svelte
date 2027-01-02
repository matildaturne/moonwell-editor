<script lang="ts">
/** The button that opens what a list can be filtered by, and says how much of that is picked. */
import type { FilterGroup, Filters } from "./filters.svelte.ts";
import { icons } from "./icons.ts";
import Popover from "./Popover.svelte";
import TextButton from "./TextButton.svelte";
import { t } from "./text.ts";

type Props = {
  filters: Filters;
  /** The groups that count for the list. */
  ids: readonly string[];
  /** Those groups with their choices, which are asked for once they are to show. */
  groups: () => FilterGroup[];
};

let { filters, ids, groups }: Props = $props();

let button = $state<HTMLButtonElement>();
let open = $state(false);
const count = $derived(filters.count(ids));
const shown = $derived(open ? groups() : []);
</script>

<button
  type="button"
  class="flex shrink-0 items-center gap-0.5 rounded-ui p-[3px] {count > 0
    ? 'bg-accent-background text-accent-text'
    : open
      ? 'text-accent-text'
      : 'text-muted hover:bg-hover hover:text-normal'}"
  title={t("filters.button")}
  aria-label={count > 0 ? t("filters.picked", { count }) : t("filters.button")}
  aria-haspopup="dialog"
  aria-expanded={open}
  bind:this={button}
  onclick={() => (open = !open)}
>
  <icons.filter size={14} />
  {#if count > 0}<span class="pr-0.5 font-mono text-mono leading-none">{count}</span>{/if}
</button>
{#if open && button}
  <!-- It opens away from the list, whose names stay in sight beside it. -->
  <Popover label={t("filters.button")} anchor={button} large onclose={() => (open = false)}>
    <div class="flex w-[300px] flex-col gap-1.5 px-1 py-1">
      {#each shown as { id, name, choices } (id)}
        <div role="group" aria-label={name}>
          <div class="px-1.5 text-faint">{name}</div>
          <div class="grid grid-cols-2">
            {#each choices as choice (choice.id)}
              <label class="flex min-w-0 cursor-pointer items-center gap-1.5 rounded-ui px-1.5 py-px hover:bg-hover">
                <input
                  type="checkbox"
                  checked={filters.has(id, choice.id)}
                  onchange={() => filters.toggle(id, choice.id)}
                />
                {#if choice.color}
                  <span class="size-2 shrink-0 rounded-full" style:background={choice.color}></span>
                {/if}
                <span class="truncate" title={choice.name}>{choice.name}</span>
                <span class="ml-auto font-mono text-mono text-faint" aria-hidden="true">{choice.count}</span>
              </label>
            {/each}
          </div>
        </div>
      {:else}
        <p class="m-0 px-1.5 text-muted">{t("filters.none")}</p>
      {/each}
      <div class="flex justify-end border-t border-line-faint pt-1.5">
        <TextButton disabled={count === 0} onclick={() => filters.clear(ids)}>{t("fields.clearFilters")}</TextButton>
      </div>
    </div>
  </Popover>
{/if}
