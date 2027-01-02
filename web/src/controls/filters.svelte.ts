import { t } from "./text.ts";

/** What a list can be filtered by besides a text, such as who owns a thing: the choices, each by its id, and how many have it. */
export type FilterGroup = {
  id: string;
  name: string;
  choices: FilterChoice[];
};

export type FilterChoice = { id: string; name: string; count: number; color?: string };

/**
 * What the user has a list filtered by. A group where nothing is picked leaves out nothing. What shows has one of the choices picked in
 * each of the others.
 */
export class Filters {
  #picked = $state.raw<ReadonlyMap<string, ReadonlySet<string>>>(new Map());

  has(group: string, choice: string): boolean {
    return this.#picked.get(group)?.has(choice) ?? false;
  }

  /** Whether something shows that has a choice of a group; "" for what has none of them. */
  passes(group: string, choice: string): boolean {
    return this.#picked.get(group)?.has(choice) ?? true;
  }

  /** What is picked in a group. */
  of(group: string): readonly string[] {
    return [...(this.#picked.get(group) ?? [])];
  }

  /** How many choices are picked in some groups. */
  count(groups: readonly string[]): number {
    return groups.reduce((sum, group) => sum + (this.#picked.get(group)?.size ?? 0), 0);
  }

  /** Picks some choices of a group in place of those before, or none. */
  pick(group: string, choices: Iterable<string>): void {
    const picked = new Set(choices);
    const all = new Map(this.#picked);
    if (picked.size > 0) all.set(group, picked);
    else all.delete(group);
    this.#picked = all;
  }

  toggle(group: string, choice: string): void {
    const picked = new Set(this.#picked.get(group));
    if (!picked.delete(choice)) picked.add(choice);
    this.pick(group, picked);
  }

  /** Picks a choice alone, or nothing of its group when it was. */
  only(group: string, choice: string): void {
    const picked = this.of(group);
    this.pick(group, picked.length === 1 && picked[0] === choice ? [] : [choice]);
  }

  /** Lets all show again that some groups left out. */
  clear(groups: readonly string[]): void {
    this.#picked = new Map([...this.#picked].filter(([group]) => !groups.includes(group)));
  }

  /**
   * A group with the choices that something has, and those picked. None where there is nothing to choose between.
   * @param counts How many have each choice, in the order they show.
   */
  group(
    id: string,
    name: string,
    counts: ReadonlyMap<string, number>,
    look: (choice: string) => Pick<FilterChoice, "name" | "color">,
  ): FilterGroup[] {
    const picked = this.of(id);
    const choices = [...new Set([...counts.keys(), ...picked])];
    if (choices.length < 2 && picked.length === 0) return [];
    return [
      {
        id,
        name,
        choices: choices.map((choice) => ({
          id: choice,
          count: counts.get(choice) ?? 0,
          ...look(choice),
        })),
      },
    ];
  }
}

/** Counts something under a choice; nothing for "". */
export function tally(counts: Map<string, number>, choice: string, many = 1): void {
  if (choice && many > 0) counts.set(choice, (counts.get(choice) ?? 0) + many);
}

/** Counts in the order that some names have the choices in. */
export const inOrderOf = (counts: ReadonlyMap<string, number>, names: Record<string, string>) =>
  new Map(Object.keys(names).flatMap((id) => (counts.has(id) ? [[id, counts.get(id) ?? 0]] : [])));

const inOrder = new Intl.Collator("en", { numeric: true });

/** Counts in the order of the choices' own ids. */
export const sortedCounts = (counts: ReadonlyMap<string, number>) =>
  new Map([...counts].sort(([a], [b]) => inOrder.compare(a, b)));

/** Why a list is empty: what is typed or picked leaves nothing, or else what `otherwise` says. */
export function whyEmpty(filter: string, picked: number, otherwise = ""): string {
  if (filter.trim()) return t("tree.noMatch", { filter });
  return picked > 0 ? t("filters.noMatch") : otherwise;
}
