// Overtake: change lanes to pass traffic while the pace rises.
Games.overtake = (root) => {
  const { make, button } = Core;
  const scope = Core.scope();
  const W = 360, H = 540, LANES = 4, LW = W / LANES, PY = H - 80;
  const canvas = make("canvas", { width: W, height: H, className: "tall" });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Overtaking game road");
  const msg = make("p", { className: "big", textContent: "How many cars can you pass?" });
  msg.setAttribute("aria-live", "polite");
  const controls = make("div", { className: "row" });
  const pad = make("div", { className: "touch two" });
  [["◀ Left", -1], ["Right ▶", 1]].forEach(([label, d]) => {
    const b = make("button", { type: "button", textContent: label });
    scope.on(b, "pointerdown", (e) => { e.preventDefault(); move(d); });
    pad.append(b);
  });
  root.append(make("p", { className: "muted", textContent: "Switch lanes with ← → or A D, the buttons, or by tapping either side of the road." }),
    msg, controls, canvas, pad);

  let lane, x, cars, score, time, spawn, safe, running = false, last = null;
  function reset() {
    lane = 1; x = lane; cars = []; score = 0; time = 0; spawn = 0.6; safe = 1; last = null;
  }
  function start() {
    reset(); running = true; controls.replaceChildren(); msg.textContent = "Passed: 0";
    pad.scrollIntoView({ block: "nearest" });
  }
  function move(d) { if (running) lane = Math.max(0, Math.min(LANES - 1, lane + d)); }

  function update(dt) {
    time += dt;
    const speed = Math.min(560, 230 + time * 6);
    spawn -= dt;
    if (spawn <= 0) {
      // One lane near the last safe lane always stays open, so a route exists.
      safe = Math.max(0, Math.min(LANES - 1, safe + Math.floor(Math.random() * 3) - 1));
      const free = [0, 1, 2, 3].filter((l) => l !== safe).sort(() => Math.random() - 0.5);
      free.slice(0, Math.random() < Math.min(0.7, 0.25 + time / 120) ? 2 : 1)
        .forEach((l) => cars.push({ lane: l, y: -60, passed: false }));
      spawn = 230 / speed;
    }
    x += Math.max(-9 * dt, Math.min(9 * dt, lane - x));
    for (const c of cars) {
      c.y += speed * dt;
      if (Math.abs(c.lane - x) < 0.55 && Math.abs(c.y - PY) < 46) return crash();
      if (!c.passed && c.y > PY + 46) { c.passed = true; score++; msg.textContent = `Passed: ${score}`; }
    }
    cars = cars.filter((c) => c.y < H + 60);
  }
  function crash() {
    running = false;
    msg.textContent = `Crash! You passed ${score}.` + (Core.best("overtake", score, false) && score ? " New best!" : "");
    controls.replaceChildren(button("Again", start, "primary"), Core.shareButton(`I passed ${score} cars in Overtake. Can you beat it?`), Core.merch());
  }

  const g = canvas.getContext("2d");
  function car(l, y, colour) {
    const cx = l * LW + LW / 2;
    g.fillStyle = "#08090b";
    [[-22, -20], [13, -20], [-22, 8], [13, 8]].forEach(([a, b]) => g.fillRect(cx + a, y + b, 9, 15));
    g.fillStyle = colour; g.fillRect(cx - 10, y - 24, 20, 48); g.fillRect(cx - 20, y - 28, 40, 6); g.fillRect(cx - 18, y + 22, 36, 6);
  }
  function draw() {
    g.fillStyle = "#30343d"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#ffffff30";
    const shift = (time * 260) % 60;
    for (let l = 1; l < LANES; l++) for (let y = -60 + shift; y < H; y += 60) g.fillRect(l * LW - 1, y, 2, 30);
    cars.forEach((c) => car(c.lane, c.y, "#8fa3c8"));
    car(x, PY, "#ffb000");
  }

  scope.on(document, "keydown", (e) => {
    const d = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[e.code];
    if (d && running) { e.preventDefault(); if (!e.repeat) move(d); }
  });
  scope.on(canvas, "pointerdown", (e) => {
    const r = canvas.getBoundingClientRect();
    move(e.clientX < r.left + r.width / 2 ? -1 : 1);
  });
  scope.frames((t) => {
    const dt = Math.min(0.033, last == null ? 0 : (t - last) / 1000); last = t;
    if (running) update(dt);
    draw();
  });
  reset();
  controls.append(button("Start", start, "primary"));
  return () => scope.stop();
};
