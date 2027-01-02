<script lang="ts">
/**
 * The contents of the files' page: the folders of the map's files. A click shows what is in one. Files dropped on a folder go
 * into it, from outside the editor and from the table.
 */
import {
  icons,
  type MenuPlace,
  type OpenMenu,
  PopMenu,
  RenameInput,
  Tree,
  TreeBar,
  t,
} from "../controls/index.ts";
import { hasFiles, hasOwn } from "./dropped.ts";
import type { FilesEditor } from "./editor.svelte.ts";
import { folderMenu } from "./menus.ts";
import type { FolderLine } from "./table.ts";

let { editor }: { editor: FilesEditor } = $props();

/** Every file, and then the folders. */
const lines = $derived<FolderLine[]>([
  {
    key: "",
    path: "",
    name: t("imports.all"),
    depth: 0,
    count: editor.table.files?.length ?? 0,
    open: null,
  },
  ...editor.table.folders,
]);
const shown = $derived(editor.table.folder.toLowerCase());
const { renaming } = $derived(editor.moving);
const renamed = $derived(renaming && "folder" in renaming ? renaming.folder : null);

let tree: Tree<FolderLine> | undefined = $state();
let menu = $state.raw<OpenMenu | null>(null);
/** The folder that something is dragged over; null for none. */
let over = $state<string | null>(null);

// The keys go on from the folder that shows, also where something else has shown it.
$effect(() => tree?.goTo(shown));

function open(line: FolderLine): void {
  if (line.key !== shown) editor.table.openFolder(line.path);
}

function openMenu(line: FolderLine, at: MenuPlace): void {
  open(line);
  menu = { items: folderMenu(editor, line.path), at };
}

/** Whether what is dragged can be dropped on a folder. The map's own files are somewhere already, so not on every file. */
const takes = (event: DragEvent, { key }: FolderLine): boolean =>
  editor.table.problem === "" && (hasFiles(event) || (hasOwn(event) && key !== ""));

function dragOver(event: DragEvent, line: FolderLine): void {
  if (!takes(event, line)) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.dataTransfer) event.dataTransfer.dropEffect = hasFiles(event) ? "copy" : "move";
  over = line.key;
}

function drop(event: DragEvent, line: FolderLine): void {
  over = null;
  if (!takes(event, line) || !event.dataTransfer) return;
  event.preventDefault();
  event.stopPropagation();
  if (hasFiles(event)) void editor.importing.drop(event.dataTransfer, line.path);
  else void editor.moving.into(line.path);
}

const attributes = (line: FolderLine) => ({
  title: line.path,
  class: over === line.key ? "outline -outline-offset-1 outline-accent" : "",
  ondragover: (event: DragEvent) => dragOver(event, line),
  ondragleave: () => {
    if (over === line.key) over = null;
  },
  ondrop: (event: DragEvent) => drop(event, line),
});
</script>

<aside class="flex min-h-0 flex-col overflow-hidden rounded-ui bg-panel" aria-label={t("imports.folders")}>
  <TreeBar label={t("imports.folders")} {lines} onfold={editor.table.foldAll} />
  <Tree
    label={t("imports.folders")}
    {lines}
    isChosen={({ key }) => key === shown}
    onpick={open}
    ondblclick={(line) => line.open !== null && editor.table.toggle(line)}
    onmenu={openMenu}
    ontoggle={(line) => editor.table.toggle(line)}
    {attributes}
    bind:this={tree}
  >
    {#snippet content(line)}
      <span class="shrink-0 text-faint">
        {#if line.key === ""}<icons.files size={13} />{:else}<icons.folder size={13} />{/if}
      </span>
      {#if line.key !== "" && line.path === renamed}
        <RenameInput
          value={line.name}
          label={t("imports.newName", { name: line.name })}
          onname={(name) => editor.moving.renamed(name)}
          next={() => tree}
        />
      {:else}
        <span class="truncate">{line.name}</span>
      {/if}
      <span class="ml-auto font-mono text-mono text-faint">{line.count}</span>
    {/snippet}
  </Tree>
</aside>

<PopMenu label={t("imports.folders")} bind:menu />
