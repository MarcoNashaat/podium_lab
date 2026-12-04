// Shared helpers for all games.
const Games = {};

const Core = {
  make(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  },
  button(label, onClick, cls = "") {
    return Core.make("button", { type: "button", textContent: label, className: cls, onclick: onClick });
  },
  load(key, fallback = null) {
    try { return JSON.parse(localStorage.getItem(`podiumlab.${key}`)) ?? fallback; }
    catch { return fallback; }
  },
  save(key, value) {
    try { localStorage.setItem(`podiumlab.${key}`, JSON.stringify(value)); } catch { /* storage blocked */ }
  },
  /** Store a score if it beats the old one. Returns true for a new best. */
  best(key, value, lowerIsBetter = true) {
    const old = Core.load(key);
    if (old != null && (lowerIsBetter ? value >= old : value <= old)) return false;
    Core.save(key, value);
    document.dispatchEvent(new Event("records"));
    return true;
  },
  seconds: (ms) => `${(ms / 1000).toFixed(3)} s`,
  /** Collects timers and listeners so a game can be shut down cleanly. */
  scope() {
    const undo = [];
    return {
      on(target, type, fn, opts) {
        target.addEventListener(type, fn, opts);
        undo.push(() => target.removeEventListener(type, fn, opts));
      },
      later(fn, ms) { const id = setTimeout(fn, ms); undo.push(() => clearTimeout(id)); },
      frames(fn) {
        let id = requestAnimationFrame(function step(t) { id = requestAnimationFrame(step); fn(t); });
        undo.push(() => cancelAnimationFrame(id));
      },
      stop() { undo.splice(0).forEach((f) => f()); },
    };
  },
  /** A button that counts as held while pressed (touch or mouse). */
  hold(scope, label, set) {
    const b = Core.button(label);
    scope.on(b, "pointerdown", (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); set(true); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((t) => scope.on(b, t, () => set(false)));
    scope.on(b, "contextmenu", (e) => e.preventDefault());
    return b;
  },
  share(text, button) {
    const url = location.href.split("#")[0];
    const done = (msg) => { button.textContent = msg; };
    if (navigator.share) navigator.share({ text, url }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(`${text} ${url}`).then(() => done("Copied"), () => done("Could not copy"));
    else done("Sharing not supported");
  },
  /** Quiet store link shown under a finished game. */
  merch() {
    return Core.make("a", { className: "merch", textContent: "Box box. Grab the merch ↗", target: "_blank", rel: "noopener",
      href: "https://www.redbubble.com/people/Its-a-me-Marco/shop?anchor=profile" });
  },
  shareButton(text) {
    const b = Core.button("Share result", () => Core.share(text, b));
    return b;
  },
};
