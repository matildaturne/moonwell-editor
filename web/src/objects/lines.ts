/** The lines of the tree of all kinds of object: each kind with its own tree under it. */
import type { Kind, TreeEntry } from "../bridge/index.ts";
import type { TreeLine } from "../controls/index.ts";
import { customKey, groupKeys, type Line, standardKey, treeLines } from "../lists/index.ts";

/** A kind's objects; null while they load. */
export type KindTree = { kind: Kind; entries: TreeEntry[] | null };

/** A line: a kind, a group of its objects, or one of them. */
export type ObjectLine = TreeLine & { kind: Kind } & (
    | { type: "kind"; count: number }
    | { type: "group"; name: string; count: number }
    | { type: "entry"; entry: TreeEntry }
  );

/** The key of an object's line. Two of different kinds can have one id. */
export const keyOf = (kind: Kind, id: string): string => `${kind} ${id}`;

/** Whether a group is open that the user has neither opened nor closed: only Custom and Standard are. */
export const opensFirst = (kind: Kind, key: string): boolean =>
  key === customKey(kind) || key === standardKey(kind);

/** The keys of what an object is in, the kind first. */
export const keysAround = (kind: Kind, entry: TreeEntry): string[] => [
  kind,
  ...groupKeys(kind, entry),
];

/**
 * @param trees The kinds that show. One alone has no line for the kind: the list is its tree.
 * @param isOpen Whether a kind or a group is open. All are while there is a filter.
 */
export function objectLines(
  trees: readonly KindTree[],
  filter: string,
  isOpen: (kind: Kind, key: string) => boolean,
): ObjectLine[] {
  const first = trees.length === 1 ? 0 : 1;
  return trees.flatMap(({ kind, entries }): ObjectLine[] => {
    const all = entries ?? [];
    const open = filter.trim() !== "" || first === 0 || isOpen(kind, kind);
    const lines = open ? treeLines(all, kind, filter, (key) => isOpen(kind, key)) : [];
    const own = lines.map((line) => lineOf(line, kind, first));
    if (first === 0) return own;
    const count = open ? countOf(lines) : all.length;
    return count === 0 ? [] : [{ type: "kind", key: kind, kind, depth: 0, open, count }, ...own];
  });
}

/** How many objects are under the headings. */
const countOf = (lines: readonly Line[]): number =>
  lines.reduce((sum, line) => sum + (line.type === "group" && line.depth < 0 ? line.count : 0), 0);

/** A line of a kind's own tree. What is under Custom and Standard is level with them. */
function lineOf(line: Line, kind: Kind, first: number): ObjectLine {
  const depth = first + line.depth + 1;
  const place = { kind, depth, indent: first + Math.max(line.depth, 0) };
  if (line.type === "entry") {
    const { type, entry } = line;
    return { ...place, type, entry, key: keyOf(kind, entry.id) };
  }
  const { type, key, name, count, open } = line;
  return { ...place, type, key, name, count, open, heading: line.depth < 0 };
}
