import type { Opened, PageSubject, Place } from "../controls/index.ts";
import type { Scrolls } from "./scrolls.ts";

/** Where the user is: a place, and the subject whose page shows it. */
export type Spot = {
  place: Place;
  /** Undefined where nothing is open. */
  subject: PageSubject | undefined;
  /** Whether it is on the map or on the campaign, and the number of that one (`OpenMap.id`); undefined while none is open there. */
  of: Opened;
  map: number | undefined;
  /** Whether the page shows nothing in particular, and is the place itself. */
  bare: boolean;
  /** Whether the user is still on the way to something, and only comes through here. */
  passing: boolean;
};

/** What is kept of a place for when the user comes back. */
type Kept = {
  scrolls: Scrolls;
  /** What the window of the settings showed when the user went on from there to something else; null when they did not. */
  settings: { tab: string; part: string } | null;
};

/** A place the user has been to. */
export type Visit = Spot & {
  /** What it was called when they were there last. */
  said: string;
  /** When they came to it with a key that goes through a list, such as an arrow; null when they did otherwise. */
  stepped: number | null;
  readonly kept: Kept;
};
/** A visit, and how many steps it is from here: `move` goes there by them. */
export type Step = { visit: Visit; by: number };

const most = 100;
/** For how many milliseconds a key that goes on through a list leaves out what the last one came to. */
const brief = 1000;

/** Whether the same page shows two places. */
const isOnPage = (one: Spot, other: Spot): boolean =>
  one.subject === other.subject && one.of === other.of && one.map === other.map;

/** Whether two are the same place: the keys are each subject's own. */
const isSame = (one: Spot, other: Spot): boolean =>
  one.place.key === other.place.key && isOnPage(one, other);

/**
 * The places the user has been to, for back and forward, as a browser keeps them. It is told where the user is whenever that changes
 * (`see`), and works out by itself which of that is a step. A place on the map can say nothing of itself while the user is at the campaign
 * that is open beside it, and the other way round.
 */
export class History {
  readonly #opened: () => Opened;
  readonly #numberOf: (of: Opened) => number | undefined;
  #visits = $state.raw<Visit[]>([]);
  // Which of them the user is at.
  #at = $state(-1);
  // What shows instead of the place that the user went back to, when that is another one.
  #instead: Spot | null = null;

  /** The visits before this one, the nearest first. */
  readonly behind: Step[] = $derived(
    this.#there(this.#visits.slice(0, Math.max(0, this.#at)).reverse()).map((visit, index) => ({
      visit,
      by: -index - 1,
    })),
  );
  /** Those the user went back from, the nearest first. */
  readonly ahead: Step[] = $derived(
    this.#there(this.#visits.slice(this.#at + 1)).map((visit, index) => ({ visit, by: index + 1 })),
  );

  /**
   * @param opened Whether the user is at the map or at the campaign.
   * @param numberOf The number of the one that is open; undefined for none.
   */
  constructor(
    opened: () => Opened = () => "map",
    numberOf: (of: Opened) => number | undefined = () => undefined,
  ) {
    this.#opened = opened;
    this.#numberOf = numberOf;
  }

  /** The visit that the user is at; undefined before the first. */
  get here(): Visit | undefined {
    return this.#visits[this.#at];
  }

  /** What to call a place that the user has been to. */
  nameOf({ of, place, said }: Visit): string {
    return of === this.#opened() ? place.name() : said;
  }

  /** Those whose place is there still. When one between two visits of a place has gone, those two are one. */
  #there(visits: Visit[]): Visit[] {
    let last = this.here;
    return visits.filter((visit) => {
      if (last && isSame(last, visit)) return false;
      if (visit.of === this.#opened() && visit.place.there?.() === false) return false;
      last = visit;
      return true;
    });
  }

  /**
   * The user is at a place now, whatever took them there. Another one than before is a step, and what lay ahead is gone. It takes over from
   * the one before when that was only the page, or on the way there.
   * @param steps Whether it was a key that goes through a list. Then what such a key came to just before is left out.
   */
  see(spot: Spot, steps = false): void {
    this.#dropClosed();
    const { here } = this;
    if (here && (isSame(here, spot) || (spot.bare && isOnPage(here, spot)))) {
      this.#instead = null;
      this.#renew(spot);
      return;
    }
    if (this.#instead && isSame(this.#instead, spot)) return;
    this.#instead = null;
    const now = Date.now();
    const isFirst = here?.bare === true && isOnPage(here, spot);
    const isBrief = steps && here?.stepped != null && now - here.stepped < brief;
    const gives = here !== undefined && (here.passing || isFirst || isBrief);
    const before = this.#visits.slice(0, gives ? this.#at : this.#at + 1);
    const last = before.at(-1);
    this.#at = before.length - 1;
    if (gives && last && isSame(last, spot)) {
      this.#visits = before;
      this.#renew(spot);
      return;
    }
    const visit: Visit = {
      ...spot,
      said: spot.place.name(),
      stepped: steps ? now : null,
      kept: { scrolls: {}, settings: null },
    };
    // The page may only have had nothing to show yet, which leaves what lies ahead.
    const ahead = isFirst && !here.passing ? this.#visits.slice(before.length + 1) : [];
    const all = [...before, visit, ...ahead];
    const over = Math.max(0, all.length - most);
    this.#visits = all.slice(over);
    this.#at = before.length - over;
  }

  /** What shows once the user has gone back or forward (`goTo`). That is no step, also when it is another place than they went to. */
  settle(spot: Spot): void {
    const { here } = this;
    if (!here) return;
    const isIt = isSame(here, spot) || (isOnPage(here, spot) && (here.bare || spot.bare));
    this.#instead = isIt ? null : spot;
    if (isIt) this.#renew(spot);
  }

  /** The place that the user is at says something else of itself, or has come in the place of its page. */
  #renew(spot: Spot): void {
    const { here } = this;
    if (!here) return;
    const place = spot.bare ? here.place : spot.place;
    const said = place.name();
    const bare = here.bare && spot.bare;
    const passing = here.passing && spot.passing;
    const isNew =
      place !== here.place || said !== here.said || bare !== here.bare || passing !== here.passing;
    if (isNew) this.#visits = this.#visits.with(this.#at, { ...here, place, said, bare, passing });
  }

  /** Drops the places on what is not open any more: another map or campaign is, or none. */
  #dropClosed(): void {
    const isOpen = ({ map, of }: Visit) => map === this.#numberOf(of);
    if (this.#visits.every(isOpen)) return;
    this.#at = this.#visits.slice(0, this.#at + 1).filter(isOpen).length - 1;
    this.#visits = this.#visits.filter(isOpen);
  }

  /** The place a number of steps forward, or back when it is below 0. Undefined when there is none. */
  find(by: number): Visit | undefined {
    return [...this.behind, ...this.ahead].find((each) => each.by === by)?.visit;
  }

  /** Goes to one of the places. */
  goTo(visit: Visit): void {
    const at = this.#visits.indexOf(visit);
    if (at >= 0) this.#at = at;
  }

  /** Goes a number of steps forward or back. Undefined when there is no such place. */
  move(by: number): Visit | undefined {
    const visit = this.find(by);
    if (visit) this.goTo(visit);
    return visit;
  }
}
