// Pit Stop Rush: hit the highlighted position in order. A wrong tap costs time.
// opts.onDone(ms) is used by Race Weekend.
Games.pit = (root, opts = {}) => {
  const { make, button } = Core;
  const scope = Core.scope();
  const PENALTY = 500;
  const SPOTS = [["Front left", "KeyQ"], ["Front jack", "KeyW"], ["Front right", "KeyE"],
                 ["Rear left", "KeyA"], ["Rear jack", "KeyS"], ["Rear right", "KeyD"]];
  const msg = make("p", { className: "big", textContent: "Ready?" });
  msg.setAttribute("aria-live", "polite");
  const pads = SPOTS.map(([name, code], i) => {
    const b = make("button", { type: "button" }, name, make("br"), make("small", { textContent: code.slice(3) }));
    scope.on(b, "pointerdown", (e) => { e.preventDefault(); hit(i); });
    return b;
  });
  const after = make("div", { className: "row" });
  const startBtn = button("Start pit stop", start, "primary");
  after.append(startBtn);
  root.append(make("p", { className: "muted", textContent: `Jacks up, change four wheels, jacks down. Tap the highlighted spot or use Q W E / A S D. Each mistake adds ${PENALTY / 1000} s.` }),
    msg, make("div", { className: "pit" }, ...pads), after);

  let order = [], step = -1, began = 0, mistakes = 0;
  const elapsed = () => performance.now() - began + mistakes * PENALTY;
  const mark = () => pads.forEach((p, i) => p.classList.toggle("target", i === order[step]));

  function start() {
    const wheels = [0, 2, 3, 5];
    for (let i = wheels.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [wheels[i], wheels[j]] = [wheels[j], wheels[i]];
    }
    order = [1, 4, ...wheels, 1, 4];
    step = 0; mistakes = 0; began = performance.now(); after.replaceChildren(); mark();
  }

  function hit(i) {
    if (step < 0) return;
    if (i !== order[step]) {
      mistakes++;
      pads[i].classList.add("wrong");
      scope.later(() => pads[i].classList.remove("wrong"), 200);
      return;
    }
    if (++step < order.length) return mark();
    const ms = elapsed();
    step = -1; mark();
    msg.textContent = `${Core.seconds(ms)} · ${mistakes} mistake${mistakes === 1 ? "" : "s"}` +
      (Core.best("pit", Math.round(ms)) ? " · new best!" : "");
    if (opts.onDone) after.replaceChildren(button("Continue", () => opts.onDone(ms), "primary"));
    else after.replaceChildren(button("Again", start, "primary"), Core.shareButton(`My pit stop: ${Core.seconds(ms)}. Can you beat it?`), Core.merch());
  }

  scope.on(document, "keydown", (e) => {
    const i = SPOTS.findIndex((s) => s[1] === e.code);
    if (i >= 0 && !e.repeat && !e.ctrlKey && !e.metaKey) { e.preventDefault(); hit(i); }
  });
  scope.frames(() => { if (step >= 0) msg.textContent = Core.seconds(elapsed()); });
  return () => scope.stop();
};
