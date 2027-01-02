/** For the tests of a subject's page: every area of it, side by side and without the window around them, and where it says the user is. */
import { render } from "@testing-library/svelte";
import { toStore } from "svelte/store";
import type { Page, Place, Subject } from "./index.ts";

/** Shows what a page has for each area, and what its subject asks. */
export function showPage(
  { toolbar, contents, stage, shelf, inspector }: Page,
  dialogs?: Subject["dialogs"],
): void {
  for (const area of [toolbar, contents, stage, shelf, inspector, dialogs]) {
    if (area) render(area.component, area.props);
  }
}

let stop = () => {};

/**
 * The places that a page says the user is at (`Page.place`), in order, as the shell follows them for back and forward. One is there once
 * while they stay. Only the page that was asked about last is followed.
 */
export function followPlaces(placeNow: NonNullable<Page["place"]>): Place[] {
  const places: Place[] = [];
  stop();
  stop = toStore(placeNow).subscribe((place) => {
    if (!place) return;
    if (places.at(-1)?.key === place.key) places.pop();
    places.push(place);
  });
  return places;
}
