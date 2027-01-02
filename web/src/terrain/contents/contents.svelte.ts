import type { Kind, PlacedThing, ThingKind, TreeEntry } from "../../bridge/index.ts";
import {
  type FilterGroup,
  Filters,
  inOrderOf,
  playerColors,
  sortedCounts,
  t,
  tally,
} from "../../controls/index.ts";
import {
  choicesOf,
  customKey,
  filterGroups,
  groupKeys,
  type ObjectChoices,
  type ObjectLists,
  objectFilters,
  passesFilters,
  standardKey,
  treeLines,
} from "../../lists/index.ts";
import type { Mark } from "../../mapView/index.ts";
import { remember, remembered } from "../../settings/index.ts";
import { playerName } from "../found.ts";
import { groupLooks, objectKindOf, thingLooks } from "../looks.ts";
import { tableName } from "../parts/chances.ts";
import type { TableKind, TableMark } from "../tables.svelte.ts";
import type { TerrainEditor } from "../terrain.svelte.ts";
import { type Groups, groupsOf, type TypeGroup } from "./groups.ts";

/** What the contents have a heading for. */
export type Heading = ThingKind | Mark["kind"] | TableKind;

/** A line of the contents. A heading, a folder and a type have others under them while they are open. */
export type Line = { key: string; depth: number } & (
  | { what: "heading"; of: Heading; count: number; open: boolean }
  | { what: "folder"; name: string; count: number; open: boolean }
  | {
      what: "type";
      kind: ThingKind;
      typeId: string;
      name: string;
      numbers: number[];
      open: boolean;
    }
  | { what: "thing"; number: number }
  | { what: "mark"; mark: Mark; name: string }
  | { what: "table"; table: TableMark; name: string }
);

type Numbered = { number: number; name: string };

const lineOf = (kind: string, number: number) => ({ key: `${kind} ${number}`, depth: 1 });

const kinds: readonly ThingKind[] = ["startLocation", "unit", "item", "destructable", "doodad"];

export const headingLooks: Record<Heading, { name: string; color?: string }> = {
  ...thingLooks,
  region: groupLooks.regions,
  camera: groupLooks.cameras,
  itemTable: { name: t("terrain.tables.items") },
  randomGroup: { name: t("terrain.tables.groups") },
};
const headings = Object.keys(headingLooks) as Heading[];

const sights: Record<string, string> = { shown: t("filters.shown"), hidden: t("filters.hidden") };

/** The groups of filters that only placed things have a choice of: each on its own, or also by the object that it is one of. */
const ofThings = ["owner", "sight"];
const ofPlaced = [...ofThings, ...objectFilters];

/**
 * All that the map has to pick from: the placed things by their kind and type, in the folders that the object editor has those in if
 * the user wants that, the regions and cameras, and the tables.
 */
export class MapContents {
  readonly #editor: TerrainEditor;
  readonly #lists: ObjectLists;
  filter = $state("");
  /** What else they are filtered by. */
  readonly filters = new Filters();
  readonly filterIds: readonly string[] = ["kind", ...ofPlaced];
  // The headings are open until they are closed, and the folders and types the other way round: a type can have thousands.
  #closed = $state.raw<ReadonlySet<Heading>>(new Set());
  #open = $state.raw<ReadonlySet<string>>(new Set());
  #inFolders = $state(remembered("contentsInFolders") === true);

  /** The heading that the user asks for, until it is in view. */
  asked = $state.raw<Heading | null>(null);

  constructor(editor: TerrainEditor, lists: ObjectLists) {
    this.#editor = editor;
    this.#lists = lists;
  }

  /** Whether the types are in the folders of the object editor's trees. The next start finds it as it is. */
  get inFolders(): boolean {
    return this.#inFolders;
  }

  readonly switchFolders = (): void => {
    this.#inFolders = !this.#inFolders;
    remember("contentsInFolders", this.#inFolders);
  };

  /** Anew only when things came, went or changed type. */
  readonly groups: Groups = $derived.by(() => groupsOf(this.#editor.drawn.roster.values()));

  readonly #sought = $derived(this.filter.trim().toLowerCase());

  readonly lines: readonly Line[] = $derived.by(() => {
    const { scene } = this.#editor.drawn;
    const { now } = this.#editor.tables;
    return [
      ...kinds.flatMap((kind) => this.#thingLines(kind)),
      ...this.#markLines("region", scene?.regions ?? []),
      ...this.#markLines("camera", scene?.cameras ?? []),
      ...this.#tableLines("itemTable", now?.items ?? []),
      ...this.#tableLines("randomGroup", now?.groups ?? []),
    ];
  });

  #finds(...names: string[]): boolean {
    return names.some((name) => name.toLowerCase().includes(this.#sought));
  }

  // A heading with the lines under it, while it is open; nothing where there is nothing to count.
  #under(of: Heading, count: number, lines: () => Line[]): Line[] {
    const seeks = this.#sought !== "";
    // One of a table is there to make the first with.
    const always = !seeks && (of === "itemTable" || of === "randomGroup");
    if (count === 0 && !always) return [];
    // What is sought for shows, whatever is closed.
    const open = seeks || !this.#closed.has(of);
    const heading: Line = { key: of, depth: 0, what: "heading", of, count, open };
    return open ? [heading, ...lines()] : [heading];
  }

  #thingLines(kind: ThingKind): Line[] {
    if (!this.filters.passes("kind", kind)) return [];
    const types = (this.groups.get(kind) ?? [])
      .filter(({ name, typeId }) => this.#finds(name, typeId, thingLooks[kind].name))
      .flatMap((type) => this.#filtered(type));
    const count = types.reduce((sum, { numbers }) => sum + numbers.length, 0);
    return this.#under(kind, count, () => {
      // There is only one type of start location.
      if (kind === "startLocation") {
        return types.flatMap(({ numbers }) => numbers.map((number) => thingLine(number, 1)));
      }
      return this.#inFolders
        ? this.#folderLines(kind, types)
        : types.flatMap((type) => this.#typeLines(type, 1));
    });
  }

  /** The things of a type that the filters leave, with it; nothing when they leave none. */
  #filtered(type: TypeGroup): TypeGroup[] {
    const { filters } = this;
    if (filters.count(objectFilters) > 0 && !passesFilters(this.#choicesOf(type), filters))
      return [];
    if (filters.count(ofThings) === 0) return [type];
    // These are told of every edit, as one can give a unit to another player.
    const { things } = this.#editor.drawn;
    const numbers = type.numbers.filter((number) => {
      const thing = things.get(number);
      return (
        thing &&
        filters.passes("owner", ownerOf(thing)) &&
        filters.passes("sight", this.#sightOf(number))
      );
    });
    return numbers.length > 0 ? [{ ...type, numbers }] : [];
  }

  /** What a type is in the groups of filters that are for objects. */
  #choicesOf(type: TypeGroup): ObjectChoices {
    const kind = objectKindOf(type.kind);
    if (!kind || !this.#lists.of(kind)) return {};
    const entry = this.#entryOf(type);
    if (entry) return choicesOf(entry, kind);
    // What has no name is called by its id.
    return { origin: type.name === type.typeId ? "missing" : "random" };
  }

  #entryOf({ kind, typeId }: Pick<TypeGroup, "kind" | "typeId">): TreeEntry | undefined {
    const objects = objectKindOf(kind);
    return objects ? this.#lists.find(objects, typeId) : undefined;
  }

  #sightOf(number: number): string {
    return this.#editor.hidden.has(number) ? "hidden" : "shown";
  }

  #markLines(kind: Mark["kind"], marks: readonly Numbered[]): Line[] {
    const shown = this.#passes(kind) ? marks.filter(({ name }) => this.#finds(name)) : [];
    return this.#under(kind, shown.length, () =>
      shown.map(({ number, name }) => ({
        ...lineOf(kind, number),
        what: "mark",
        mark: { kind, number },
        name,
      })),
    );
  }

  #tableLines(kind: TableKind, tables: readonly Numbered[]): Line[] {
    if (!this.#passes(kind)) return [];
    const shown = tables.filter((table) => this.#finds(tableName(table)));
    return this.#under(kind, shown.length, () =>
      shown.map((table, at) => {
        const { number } = table;
        const line = lineOf(kind, number);
        // Two can have one number, as another program can write them: the key of the later one has its place too.
        const isTaken = shown.findIndex((each) => each.number === number) < at;
        const key = isTaken ? `${line.key} ${at}` : line.key;
        return { ...line, key, what: "table", table: { kind, number }, name: tableName(table) };
      }),
    );
  }

  /** Whether the filters leave something that is no placed thing. */
  #passes(of: Mark["kind"] | TableKind): boolean {
    return this.filters.passes("kind", of) && this.filters.count(ofPlaced) === 0;
  }

  /**
   * The types in the folders and the order of the object editor's tree: the game's own first, and a folder with the map's after them.
   * Those that are no objects, such as a random unit, come last.
   */
  #folderLines(kind: Kind, types: readonly TypeGroup[]): Line[] {
    const byId = new Map(types.map((type) => [type.typeId, type]));
    const entries = (this.#lists.of(kind) ?? []).filter(({ id }) => byId.has(id));
    const filed = new Set(entries.map(({ id }) => id));
    const isOpen = (key: string) =>
      this.#sought !== "" || key === standardKey(kind) || this.#open.has(key);
    const countOf = ({ id }: TreeEntry) => byId.get(id)?.numbers.length ?? 0;
    // What is under the heading of the map's own is a level deeper than the rest, whose heading is left out.
    let first = 1;
    const lines = treeLines(entries, kind, "", isOpen, countOf).flatMap((line): Line[] => {
      if (line.type === "entry") {
        const type = byId.get(line.entry.id);
        return type ? this.#typeLines(type, first + line.depth) : [];
      }
      const { key, name, count, open } = line;
      if (key === standardKey(kind)) return [];
      if (key === customKey(kind)) first = 2;
      return [{ key, depth: first + line.depth, what: "folder", name, count, open }];
    });
    const others = types.filter(({ typeId }) => !filed.has(typeId));
    return [...lines, ...others.flatMap((type) => this.#typeLines(type, 1))];
  }

  #typeLines({ kind, typeId, name, numbers }: TypeGroup, depth: number): Line[] {
    const key = keyOfType({ kind, typeId });
    const open = this.#open.has(key);
    const type: Line = { key, depth, what: "type", kind, typeId, name, numbers, open };
    return open ? [type, ...numbers.map((number) => thingLine(number, depth + 1))] : [type];
  }

  /** What there is to filter by, with how much the map has of each. */
  readonly filterGroups = (): FilterGroup[] => {
    const { filters } = this;
    const { scene, things } = this.#editor.drawn;
    const { now } = this.#editor.tables;
    const counts = {
      kind: new Map<string, number>(),
      owner: new Map<string, number>(),
      sight: new Map<string, number>(),
    };
    const types = kinds.flatMap((kind) => this.groups.get(kind) ?? []);
    for (const { kind, numbers } of types) tally(counts.kind, kind, numbers.length);
    tally(counts.kind, "region", scene?.regions.length ?? 0);
    tally(counts.kind, "camera", scene?.cameras.length ?? 0);
    tally(counts.kind, "itemTable", now?.items.length ?? 0);
    tally(counts.kind, "randomGroup", now?.groups.length ?? 0);
    for (const thing of things.values()) {
      tally(counts.owner, ownerOf(thing));
      tally(counts.sight, this.#sightOf(thing.number));
    }
    return [
      ...filters.group("kind", t("filters.kind"), counts.kind, (id) => ({
        name: headingLooks[id as Heading].name,
      })),
      ...filters.group("owner", t("filters.owner"), sortedCounts(counts.owner), (id) => ({
        name: playerName(Number(id)),
        color: playerColors[Number(id)]?.css,
      })),
      ...filterGroups(
        types.map((type) => [this.#choicesOf(type), type.numbers.length] as const),
        filters,
      ),
      ...filters.group("sight", t("filters.sight"), inOrderOf(counts.sight, sights), (id) => ({
        name: sights[id] ?? id,
      })),
    ];
  };

  /** Has a heading come into view, with what is under it. */
  reveal(of: Heading): void {
    this.filter = "";
    this.filters.clear(this.filterIds);
    if (this.#closed.has(of)) this.#closed = switched(this.#closed, of);
    this.asked = of;
  }

  /** Opens or closes a heading, a folder or a type. All but the types are open while something is sought for. */
  toggle(line: Line): void {
    if (line.what === "type") this.#open = switched(this.#open, line.key);
    else if (this.#sought !== "") return;
    else if (line.what === "heading") this.#closed = switched(this.#closed, line.of);
    else if (line.what === "folder") this.#open = switched(this.#open, line.key);
  }

  /** Opens or closes all of them. */
  readonly foldAll = (open: boolean): void => {
    const types = open ? [...this.groups.values()].flat() : [];
    const folders = types.flatMap((type) => this.#foldersOf(type));
    this.#closed = new Set(open ? [] : headings);
    this.#open = new Set([...types.map(keyOfType), ...folders]);
  };

  /** The keys of the folders that a type is in, the outermost first. */
  #foldersOf(type: Pick<TypeGroup, "kind" | "typeId">): string[] {
    const kind = objectKindOf(type.kind);
    const entry = this.#entryOf(type);
    return kind && entry ? groupKeys(kind, entry) : [];
  }

  /** The line that stands for a thing on the map: its own, or while that is closed that of what it is in; -1 for none. */
  lineOf(number: number): number {
    const thing = this.#editor.drawn.things.get(number);
    if (!thing) return -1;
    const folders = this.#inFolders ? this.#foldersOf(thing).reverse() : [];
    const at = (key: string) => this.lines.findIndex((line) => line.key === key);
    const keys = [`thing ${number}`, keyOfType(thing), ...folders, thing.kind];
    return keys.map(at).find((line) => line >= 0) ?? -1;
  }
}

const keyOfType = ({ kind, typeId }: Pick<TypeGroup, "kind" | "typeId">) => `${kind} ${typeId}`;

/** The player who owns a thing, as a filter has them; "" for what nobody does. */
const ownerOf = ({ kind, owner }: PlacedThing): string =>
  (kind === "unit" || kind === "startLocation") && owner >= 0 ? `${owner}` : "";

function thingLine(number: number, depth: number): Line {
  return { key: `thing ${number}`, depth, what: "thing", number };
}

function switched<Of>(all: ReadonlySet<Of>, one: Of): ReadonlySet<Of> {
  const others = new Set(all);
  if (!others.delete(one)) others.add(one);
  return others;
}
