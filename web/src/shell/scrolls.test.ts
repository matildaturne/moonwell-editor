// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollBack, scrollsNow } from "./scrolls.ts";

afterEach(() => {
  document.body.replaceChildren();
});

/** Something on the page that scrolls. */
function scroller(shows: string, scrollTop = 0, around: Element = document.body): HTMLElement {
  const made = around.appendChild(document.createElement("div"));
  made.dataset.scrolls = shows;
  made.scrollTop = scrollTop;
  return made;
}
const frames = (count = 3) =>
  new Promise<void>((done) => {
    const next = (left: number) =>
      left === 0 ? done() : requestAnimationFrame(() => next(left - 1));
    next(count);
  });

describe("what scrolls on the page", () => {
  it("is known by what it shows, in a dialog apart from the page under it", () => {
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    scroller("item 1", 40);
    scroller("item 1", 7, dialog);
    document.body.appendChild(document.createElement("div")).scrollTop = 9;
    expect(scrollsNow()).toEqual({ "page item 1": 40, "dialog item 1": 7 });
  });

  it("is scrolled as it was once it is there, and nothing else in its place", async () => {
    const before = scroller("item 1", 5);
    scrollBack({ "page item 2": 120 });
    await frames();
    expect(before.scrollTop).toBe(5);
    const made = scroller("item 2");
    await vi.waitFor(() => expect(made.scrollTop).toBe(120));
    // Only once.
    made.scrollTop = 30;
    await frames();
    expect(made.scrollTop).toBe(30);
  });

  it("is scrolled once it is as long as it was, when what it shows comes later", async () => {
    const list = scroller("files");
    let longest = 0;
    let top = 0;
    Object.defineProperty(list, "scrollTop", {
      get: () => top,
      set: (to: number) => {
        top = Math.min(to, longest);
      },
    });
    scrollBack({ "page files": 120 });
    await frames();
    expect(top).toBe(0);
    longest = 500;
    await vi.waitFor(() => expect(top).toBe(120));
  });

  it("is left alone once the user does something", async () => {
    scrollBack({ "page item 2": 120 });
    dispatchEvent(new Event("wheel"));
    const made = scroller("item 2");
    await frames();
    expect(made.scrollTop).toBe(0);
  });
});
