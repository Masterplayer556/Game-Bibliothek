// Shelf or list in «Bibliothek»: remembered in this browser (and kept in the device backup,
// see device-backup.ts).
export type LibraryView = "shelf" | "list";

export const LIBRARY_VIEW_KEY = "gb-library-view";
/** Fired when the view is set from outside the page (brought back from the device backup). */
export const LIBRARY_VIEW_EVENT = "gb-library-view-change";

export function readLibraryView(): LibraryView {
  try {
    return typeof window !== "undefined" && localStorage.getItem(LIBRARY_VIEW_KEY) === "list" ? "list" : "shelf";
  } catch {
    return "shelf";
  }
}

export function saveLibraryView(view: LibraryView): void {
  try {
    localStorage.setItem(LIBRARY_VIEW_KEY, view);
  } catch {
    // Without storage the choice holds until the page is closed.
  }
}
