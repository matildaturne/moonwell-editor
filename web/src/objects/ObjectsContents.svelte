<script lang="ts">
/** The contents of the object editor: the tree of all kinds of object. */
import { Menu, type MenuPlace, t } from "../controls/index.ts";
import type { Asked } from "./actions.svelte.ts";
import type { ObjectEditor } from "./editor.svelte.ts";
import ObjectTree from "./ObjectTree.svelte";

let { editor }: { editor: ObjectEditor } = $props();

const { actions, kinds, lists } = $derived(editor);
const trees = $derived(kinds.map((kind) => ({ kind, entries: lists.shown(kind) })));

let menu = $state.raw<(Asked & { at: MenuPlace }) | null>(null);

function openMenu({ kind, id }: Asked, at: MenuPlace): void {
  editor.open(kind, id);
  menu = { kind, id, at };
}

const enter = () => {
  editor.zone = "tree";
};
</script>

<aside
  class="flex min-h-0 flex-col overflow-hidden rounded-ui bg-panel"
  aria-label={t("objects.tree")}
  onpointerdown={enter}
  onfocusin={enter}
>
  <ObjectTree
    {trees}
    problem={kinds.map((kind) => lists.problem(kind)).find(Boolean) ?? ""}
    selected={editor.at}
    active={editor.zone === "tree"}
    renaming={actions.renaming}
    bind:filter={editor.filter}
    bind:asksFilter={editor.asksFilter}
    filters={editor.filters}
    bind:toggled={editor.toggled}
    onpick={({ kind, id }) => editor.open(kind, id)}
    onmenu={openMenu}
    onrename={({ kind, id }, name) => actions.renamed(kind, id, name)}
    onfold={editor.foldTree}
  />
</aside>

{#if menu}
  {#key menu}
    <Menu
      label={t("objects.menu")}
      items={actions.menuOf(menu.kind, menu.id)}
      at={menu.at}
      onclose={() => (menu = null)}
    />
  {/key}
{/if}
