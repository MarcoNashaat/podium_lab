// Start-lights reaction test.
// opts.onDone(ms, falseStart) is used by Race Weekend.
Games.lights = (root, opts = {}) => {
  const { make, button } = Core;
  const scope = Core.scope();
  const lamps = [0, 1, 2, 3, 4].map(() => make("i"));
  const msg = make("p", { className: "big", textContent: "Tap here or press Space to begin" });
  msg.setAttribute("aria-live", "polite");
  const pad = make("div", { className: "pad", tabIndex: 0 }, make("div", { className: "lamps" }, ...lamps), msg);
  const after = make("div", { className: "row" });
  root.append(make("p", { className: "muted", textContent: "Five lights come on one by one. React when they all go out." }), pad, after);

  let state = "idle", outAt = 0;
  const timers = Core.scope();
  const allOff = () => lamps.forEach((l) => l.classList.remove("on"));

  function start() {
    state = "arming"; allOff(); after.replaceChildren(); msg.textContent = "Wait for it…";
    lamps.forEach((l, i) => timers.later(() => l.classList.add("on"), 700 * (i + 1)));
    timers.later(() => { allOff(); outAt = performance.now(); state = "go"; msg.textContent = "GO!"; },
      3500 + 800 + Math.random() * 2200);
  }

  function finish(ms, falseStart) {
    timers.stop(); allOff(); state = "done";
    if (falseStart) msg.textContent = "False start!";
    else msg.textContent = Core.seconds(ms) + (Core.best("lights", Math.round(ms)) ? " · new best!" : "");
    if (opts.onDone) {
      after.replaceChildren(button("Continue", () => opts.onDone(ms, falseStart), "primary"));
    } else {
      after.replaceChildren(button("Try again", start, "primary"));
      if (!falseStart) after.append(Core.shareButton(`My start reaction: ${Core.seconds(ms)}. Can you beat it?`));
      after.append(Core.merch());
    }
  }

  function press(e) {
    e.preventDefault();
    if (state === "idle") start();
    else if (state === "arming") finish(0, true);
    else if (state === "go") finish(performance.now() - outAt, false);
  }

  scope.on(pad, "pointerdown", press);
  scope.on(document, "keydown", (e) => {
    if ((e.code === "Space" || e.code === "Enter") && !e.repeat && !e.target.closest?.("button, a")) press(e);
  });
  scope.on(document, "visibilitychange", () => {
    if (document.hidden && (state === "arming" || state === "go")) {
      timers.stop(); allOff(); state = "idle"; msg.textContent = "Paused. Tap to begin again";
    }
  });
  return () => { timers.stop(); scope.stop(); };
};
