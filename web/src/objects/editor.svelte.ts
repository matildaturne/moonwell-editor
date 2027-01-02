import { tick, untrack } from "svelte";
import {
  errorText,
  FromMap,
  type Kind,
  type NewValue,
  type ObjectUser,
  type ObjectView,
  objectRules,
  part,
} from "../bridge/index.ts";
import { Filters, PerMap, type Place, type Shell, sendTyped, t } from "../controls/index.ts";
import { FieldPanel, type FieldsHost, inMode } from "../fields/index.ts";
import type { ObjectLists } from "../lists/index.ts";
import { Folding } from "../values/index.ts";
import { type Asked, nameField, ObjectActions } from "./actions.svelte.ts";
import { keyOf, keysAround, opensFirst } from "./lines.ts";

const messages = part("objects");

/** The group of filters that has the kinds. */
export const kindFilter = "kind";

/** What the user is at in one map. */
class Here {
  at = $state.raw<Asked | null>(null);
}

/** The object editor: the tree of all kinds, the object picked in it with its fields, and what is done with whole objects. */
export class ObjectEditor implements FieldsHost {
  /** What the tree is filtered by. */
  filter = $state("");
  /** Whether the user asked for the box of that, until it has the cursor. */
  asksFilter = $state(false);
  /** What else it is filtered by: the kinds, and what there is to say of an object. */
  readonly filters = new Filters();
  /** Where the user is, which is where copy and paste go (mdlsvensson, 2026-10-27). */
  zone = $state.raw<"tree" | "fields">("tree");
  /** The level whose tooltip shows, beside the fields and in its editor. It stays from object to object. */
  level = $state(1);
  /** Which sections of the inspector are open, from object to object. The last two start closed (mdlsvensson, 2026-10-29). */
  readonly sections = new Folding(["uses", "users"]);
  /** What of the tree the user opened or closed, by its keys. */
  toggled = $state<Record<string, boolean>>({});

  readonly lists: ObjectLists;
  readonly panel: FieldPanel;
  readonly actions: ObjectActions;
  readonly #shell: Shell;
  readonly #objects: FromMap<Asked, ObjectView>;
  readonly #users: FromMap<Asked, ObjectUser[]>;
  // Another map starts with none.
  readonly #maps = new PerMap(() => new Here());
  #last: ObjectView | null = null;
  /** What each object that showed is based on, by its kind and id. */
  readonly #bases = new Map<string, string | null>();

  readonly #here: Here = $derived.by(() => this.#maps.of(this.#shell.map?.id));

  /** The object picked, also one that cannot be shown; null for none. */
  readonly at: Asked | null = $derived.by(() => this.#here.at);

  /** Why the object picked cannot be shown; "" when it can. */
  readonly problem: string = $derived.by(() => (this.at ? this.#objects.problem(this.at) : ""));

  /** The object picked, which is what is done with whole objects done with; null for none that can be shown. */
  readonly picked: Asked | null = $derived.by(() => (this.problem ? null : this.at));

  /** The kinds that show in the tree. */
  readonly kinds: readonly Kind[] = $derived.by(() =>
    objectRules.kinds.filter((kind) => this.filters.passes(kindFilter, kind)),
  );

  /**
   * The object picked, as the graphics mode has it. Until it is there it is the one shown before, so the page does not blink.
   * Null for none.
   */
  readonly object: ObjectView | null = $derived.by(() => {
    if (!this.picked) {
      this.#last = null;
      return null;
    }
    const object = this.#objects.get(this.picked);
    if (object) this.#last = inMode(object);
    return this.#last;
  });

  constructor(shell: Shell, lists: ObjectLists) {
    this.#shell = shell;
    this.lists = lists;
    this.#objects = new FromMap(shell, ["objects"], messages.object);
    this.#users = new FromMap(shell, ["objects"], messages.usedBy);
    this.panel = new FieldPanel(shell, lists, this);
    this.actions = new ObjectActions(shell, lists, this);
    // An undo takes an object away while another page shows too, so these go on as long as this editor does.
    $effect.root(() => {
      $effect(this.#leaveGone);
      $effect(this.actions.forgetGone);
    });
  }

  /** Shows the base of the object picked once an undo or a redo has taken that away, as after a delete. */
  readonly #leaveGone = (): void => {
    const { at, object, problem } = this;
    if (object) this.#bases.set(keyOf(object.kind, object.id), object.baseId);
    if (!at || !problem) return;
    const { kind, id } = at;
    // The core can refuse for another reason too, but not give the list then.
    if (!this.lists.of(kind) || this.lists.find(kind, id)) return;
    const baseId = this.#bases.get(keyOf(kind, id));
    if (baseId !== undefined) untrack(() => this.#showBase(kind, baseId));
  };

  /** Shows the base of an object that is gone, or nothing when the game does not have that. */
  #showBase(kind: Kind, baseId: string | null): void {
    if (baseId !== null && this.lists.find(kind, baseId)) this.open(kind, baseId);
    else this.#here.at = null;
  }

  /** Shows an object. */
  readonly open = (kind: Kind, id: string): void => {
    // What is typed is for the object that shows still.
    sendTyped();
    // Why there was none by this id can be from before one was made with it.
    if (this.#objects.problem({ kind, id })) this.#objects.forget({ kind, id });
    this.#here.at = { kind, id };
    // The tree goes to it, also from another kind that was alone there.
    if (!this.filters.passes(kindFilter, kind)) this.filters.pick(kindFilter, [kind]);
  };

  /** Leaves only one kind in the tree, or all when it was alone there. */
  readonly showOnly = (kind: Kind): void => {
    this.#shell.unfold("contents");
    this.filters.only(kindFilter, kind);
  };

  /** Has the user type what the tree is filtered by, and brings it back when it is folded away. */
  readonly filterTree = (): void => {
    this.#shell.unfold("contents");
    this.asksFilter = true;
  };

  /** Opens or closes all that shows in the tree. Custom and Standard stay open, as what is in them is what there is to open. */
  readonly foldTree = (open: boolean): void => {
    for (const kind of this.kinds) {
      const keys = (this.lists.shown(kind) ?? []).flatMap((entry) => keysAround(kind, entry));
      for (const key of new Set(keys)) this.toggled[key] = open || opensFirst(kind, key);
    }
  };

  /** The object picked, as a place to go back to; null for none. */
  readonly placeNow = (): Place | null => {
    const { at } = this;
    if (!at) return null;
    const { kind, id } = at;
    return {
      key: keyOf(kind, id),
      name: () => this.lists.find(kind, id)?.name ?? id,
      note: id,
      there: () => !this.lists.of(kind) || this.lists.find(kind, id) !== undefined,
      show: () => this.open(kind, id),
    };
  };

  #isAt({ kind, id }: Asked): boolean {
    return this.at?.kind === kind && this.at.id === id;
  }

  /** An object for what shows something of it beside the one picked; null until it is there. */
  seen(kind: Kind, id: string): ObjectView | null {
    const object = this.#objects.get({ kind, id });
    return object && inMode(object);
  }

  /** An object as the map has it now, when the page has it so; null when it has to be read. */
  now(kind: Kind, id: string): ObjectView | null {
    return this.#objects.now({ kind, id });
  }

  /** An object as the map has it now, whether it shows or not. */
  async read(kind: Kind, id: string): Promise<ObjectView> {
    await this.#objects.caughtUp({ kind, id });
    return this.#objects.get({ kind, id }) ?? messages.object({ kind, id });
  }

  /** The objects whose fields name an object: null until they are found, or with why they were not. */
  usersOf({ kind, id }: Asked): { found: ObjectUser[] | null; problem: string } {
    return {
      found: this.#users.get({ kind, id }),
      problem: this.#users.problem({ kind, id }),
    };
  }

  /** Sets fields of an object as one edit. Gives why it was refused, or null once the page has the new values. */
  async setOf({ kind, id }: Asked, values: NewValue[]): Promise<string | null> {
    try {
      await messages.set({ kind, id, values });
      await this.#objects.caughtUp({ kind, id });
      return null;
    } catch (error) {
      return errorText(error);
    }
  }

  /** Puts the cursor in the field with the name of the object picked, once that shows. */
  readonly rename = async (): Promise<void> => {
    const { panel, picked } = this;
    if (!picked) return;
    if (this.object?.kind !== picked.kind || this.object.id !== picked.id) {
      await this.#objects.caughtUp(picked);
      await tick();
      // The user may have gone on already.
      if (!this.#isAt(picked)) return;
    }
    const { object } = this;
    if (!object) return;
    if (object.readOnly !== null) {
      this.#shell.say(t("details.readOnly", { reason: object.readOnly }), { warn: true });
      return;
    }
    const field = nameField(object);
    if (field) await panel.focus(field);
  };

  /** Copies the field selected when the user is among the fields, and else the object. */
  readonly copy = (): void => {
    const { selected } = this.panel;
    if (this.zone === "fields" && selected) this.panel.copy(selected);
    else if (this.picked) this.actions.copy(this.picked.kind, this.picked.id);
  };

  /** Pastes into the field selected when the user is among the fields, and else as a new object. */
  readonly paste = (): void => {
    const { selected } = this.panel;
    if (this.zone === "fields" && selected) void this.panel.paste(selected);
    else void this.actions.paste();
  };
}
