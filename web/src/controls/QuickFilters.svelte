<script lang="ts">
/**
 * The choices of a group of filters as a row of icons. A click leaves only that one in the list, and a second one all again. With Ctrl
 * it comes to those picked already, or goes from them.
 */
import type { Filters } from "./filters.svelte.ts";
import type { Icon as AnyIcon } from "./subject.ts";

type Props = {
  label: string;
  filters: Filters;
  /** The group that the choices are of. */
  group: string;
  choices: readonly { id: string; name: string; icon: AnyIcon; color: string }[];
};

let { label, filters, group, choices }: Props = $props();
</script>

<div class="tool-row flex shrink-0 flex-wrap gap-0.5 px-[3px] pb-[3px]" role="group" aria-label={label}>
  {#each choices as { id, name, icon: Icon, color } (id)}
    <button
      type="button"
      class="tool-button {color} {filters.passes(group, id) ? '' : 'opacity-50 hover:opacity-100'}"
      title={name}
      aria-label={name}
      aria-pressed={filters.has(group, id)}
      onclick={({ ctrlKey }) => (ctrlKey ? filters.toggle(group, id) : filters.only(group, id))}
    >
      <Icon size={16} />
    </button>
  {/each}
</div>
