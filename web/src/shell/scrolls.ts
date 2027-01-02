/** How far what scrolls on the page is scrolled, by what it shows (`data-scrolls`). */
export type Scrolls = Readonly<Record<string, number>>;

/** How long what is to be scrolled can take to show, in milliseconds. */
const patience = 1000;

/**
 * What is on the page now and is to be scrolled as it was when the user comes back to it. It says what it shows with `data-scrolls`, such
 * as `item 12`, so that nothing else is ever scrolled in its place. A dialog can show the same as the page under it.
 */
function scrollers(): Map<string, Element> {
  const all = [...document.querySelectorAll("[data-scrolls]")];
  return new Map(
    all.map((each) => {
      const where = each.closest("[role='dialog']") ? "dialog" : "page";
      return [`${where} ${each.getAttribute("data-scrolls")}`, each];
    }),
  );
}

export const scrollsNow = (): Scrolls =>
  Object.fromEntries([...scrollers()].map(([name, { scrollTop }]) => [name, scrollTop]));

/**
 * Scrolls what shows by then as it was. Some of it is there only once the core has answered, so each waits for its turn, until the user
 * does something.
 */
export function scrollBack(scrolls: Scrolls): void {
  const left = new Map(Object.entries(scrolls));
  const until = Date.now() + patience;
  const acts = new AbortController();
  for (const act of ["wheel", "pointerdown", "keydown"]) {
    const { signal } = acts;
    addEventListener(act, () => acts.abort(), { capture: true, passive: true, signal });
  }
  const scroll = () => {
    if (acts.signal.aborted) return;
    for (const [name, scroller] of scrollers()) {
      const top = left.get(name);
      if (top === undefined) continue;
      scroller.scrollTop = top;
      // It can be as long as it was only once all of it is there.
      if (Math.abs(scroller.scrollTop - top) <= 1) left.delete(name);
    }
    if (left.size > 0 && Date.now() < until) requestAnimationFrame(scroll);
    else acts.abort();
  };
  requestAnimationFrame(scroll);
}
