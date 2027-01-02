/** What objects are filtered by besides a text, and so are the things on the map that are some. */
import type { Kind, TreeEntry } from "../bridge/index.ts";
import {
  type FilterGroup,
  type Filters,
  inOrderOf,
  sortedCounts,
  t,
  tally,
} from "../controls/index.ts";
import { foldersOf } from "./tree.ts";

const names = {
  origin: t("filters.origin"),
  race: t("filters.race"),
  usedIn: t("filters.usedIn"),
  type: t("filters.type"),
  class: t("filters.class"),
  category: t("filters.category"),
};

/** A group of these filters. */
type ObjectFilter = keyof typeof names;

/** What an object is in each group; nothing in a group that is not for its kind. */
export type ObjectChoices = Partial<Record<ObjectFilter, string>>;

/** The groups, in the order that they show. */
export const objectFilters = Object.keys(names) as ObjectFilter[];

/** What the folders of each level say of an object, the outermost first. */
const levels: Record<Kind, readonly ObjectFilter[]> = {
  unit: ["race", "usedIn", "type"],
  item: ["class"],
  destructable: ["category"],
  doodad: ["category"],
  ability: ["race", "type"],
  buff: ["race", "type"],
  upgrade: ["race"],
};

/** What of an object is the map's: nothing, some of its values, or all. The last two are types on the map that are no object. */
const originNames: Record<string, string> = {
  standard: t("tree.standard"),
  changed: t("filters.changed"),
  custom: t("tree.custom"),
  random: t("filters.random"),
  missing: t("filters.missing"),
};

export function choicesOf(entry: TreeEntry, kind: Kind): ObjectChoices {
  const folders = foldersOf(entry);
  const own = entry.baseId !== null;
  return {
    ...Object.fromEntries(levels[kind].map((group, level) => [group, folders[level]])),
    origin: own ? "custom" : entry.changed ? "changed" : "standard",
  };
}

export const passesFilters = (choices: ObjectChoices, filters: Filters): boolean =>
  objectFilters.every((group) => filters.passes(group, choices[group] ?? ""));

/**
 * The groups with what there is to pick.
 * @param all What there is, each with how many there are of it.
 */
export function filterGroups(
  all: Iterable<readonly [ObjectChoices, number]>,
  filters: Filters,
): FilterGroup[] {
  const counts = new Map(objectFilters.map((group) => [group, new Map<string, number>()]));
  for (const [choices, many] of all) {
    for (const [group, count] of counts) tally(count, choices[group] ?? "", many);
  }
  return [...counts].flatMap(([group, count]) =>
    group === "origin"
      ? filters.group(group, names[group], inOrderOf(count, originNames), (id) => ({
          name: originNames[id] ?? id,
        }))
      : filters.group(group, names[group], sortedCounts(count), (name) => ({ name })),
  );
}
