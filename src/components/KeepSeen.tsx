"use client";

// Entries of long lists (.skip-offscreen) are drawn only once they come near the screen, which
// keeps opening a long page fast. Left to the browser, they would be dropped again as soon as
// they leave it, and drawn anew each time they come back: scrolling quickly up and down then
// stutters. This marks an entry as seen when it comes within a screen of view; from then on it
// stays drawn (CSS: .skip-offscreen[data-seen]).
import { useEffect } from "react";

const SELECTOR = ".skip-offscreen:not([data-seen])";

export function KeepSeen() {
  useEffect(() => {
    if (typeof IntersectionObserver !== "function") return;
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-seen", "");
          seen.unobserve(entry.target);
        }
      },
      // One screen ahead in either direction: drawn before it scrolls into view.
      { rootMargin: "100% 0px" },
    );
    const watch = (root: ParentNode) => {
      for (const el of root.querySelectorAll(SELECTOR)) seen.observe(el);
    };
    watch(document);
    // New entries (another page, more of the timeline, a filter): watched as they are added.
    const added = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(SELECTOR)) seen.observe(node);
          watch(node);
        }
      }
    });
    added.observe(document.body, { childList: true, subtree: true });
    return () => {
      added.disconnect();
      seen.disconnect();
    };
  }, []);
  return null;
}
