import { PerMap, type Place, type Shell, t } from "../controls/index.ts";
import type { MapView, View } from "../mapView/index.ts";

const viewValues = ["x", "y", "z", "distance", "yaw", "pitch", "roll"] as const;

/** Whether two views look at the same from the same place. */
export const isSameView = (one: View, other: View): boolean =>
  viewValues.every((value) => one[value] === other[value]);

/** A view that the user has come to. */
class Seen {
  readonly key: string;
  readonly name: string;
  /** What the view jumped to, and how it was then; null for the one that a map starts with. */
  readonly landed: { on: string; view: View } | null;
  /** Has the view be as the user left it. */
  back = () => {};

  constructor(key: string, name: string, landed: Seen["landed"] = null) {
    this.key = key;
    this.name = name;
    this.landed = landed;
  }
}

/** Where the user is on one map. */
class Here {
  seen = $state.raw(new Seen("terrain:0", t("terrain.page")));
}

/**
 * Views of the map as places to go back to, each as the user left it, however they moved it there. They come to another when it jumps to
 * something. When they fly, or go over the minimap, they stay at the same one (mdlsvensson, 2027-01-02).
 */
export class MapPlaces {
  readonly #shell: Pick<Shell, "map">;
  readonly #view: Pick<MapView, "camera" | "remember">;
  readonly #maps = new PerMap(() => new Here());
  readonly #here: Here = $derived.by(() => this.#maps.of(this.#shell.map?.id));
  #jumps = 0;
  // Has the view be as it was before another page took it beside its own work; null while none has it.
  #lent: (() => void) | null = null;

  constructor(shell: Pick<Shell, "map">, view: Pick<MapView, "camera" | "remember">) {
    this.#shell = shell;
    this.#view = view;
  }

  /** The view that the user is at. */
  readonly now = (): Place => {
    const here = this.#here;
    const { seen } = here;
    return {
      key: seen.key,
      name: () => seen.name,
      note: "",
      show: () => {
        if (here.seen === seen) return;
        this.#leave(here);
        here.seen = seen;
        seen.back();
      },
    };
  };

  #leave({ seen }: Here): void {
    seen.back = this.#lent ?? this.#view.remember();
    this.#lent = null;
  }

  /**
   * Has the view jump to something, which is another place. It is the same one when the view has not moved since it last jumped there.
   * @param on What it jumps to, the same for the same.
   */
  jump(on: string, name: string, go: () => void): void {
    const here = this.#here;
    const { landed } = here.seen;
    const isThere = landed?.on === on && isSameView(landed.view, this.#view.camera);
    if (!isThere) this.#leave(here);
    go();
    if (isThere) return;
    here.seen = new Seen(`terrain:${++this.#jumps}`, name, { on, view: this.#view.camera });
  }

  /**
   * Another page takes the view beside its own work. Gives what ends that: the view is as it was then, unless the user has gone back to
   * another place by it.
   */
  lend(): () => void {
    const back = this.#view.remember();
    this.#lent = back;
    return () => {
      if (this.#lent !== back) return;
      this.#lent = null;
      back();
    };
  }
}
