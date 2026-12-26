// Runs in the page's own world (manifest "world": "MAIN") so it can observe the
// page's history calls. A content script lives in an isolated world with its
// own `history` wrapper, so patching pushState there never fires for the page's
// navigations. This bridge patches them where the page actually calls them and
// re-signals the content script with a DOM event (events cross worlds).
(() => {
  const EVENT_NAME = "qp:locationchange";
  let lastHref = location.href;

  function notify() {
    // replaceState is often called with the same URL to update state only;
    // skip those so the content script is not woken for a no-op.
    if (location.href === lastHref) return;
    lastHref = location.href;
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }

  for (const method of ["pushState", "replaceState"]) {
    const original = history[method];
    if (typeof original !== "function") continue;
    history[method] = function () {
      const result = original.apply(this, arguments);
      notify();
      return result;
    };
  }
})();
