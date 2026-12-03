// Top-down time trial with tyres, boost battery, wet or dry grip and a ghost car.
// opts: { laps, tyre, onDone(lapTimesMs) }. Without onDone it runs as a time trial.
const Track = (() => {
  // Original layout; the points are joined with a smooth closed curve.
  const P = [[150,430],[330,440],[520,440],[660,420],[725,350],[690,275],[590,265],[530,215],[575,150],
             [700,135],[720,80],[640,50],[470,60],[380,120],[390,220],[330,285],[235,255],[230,150],
             [160,75],[80,110],[65,250],[75,370]];
  const pts = [];
  P.forEach((p1, i) => {
    const at = (k) => P[(i + k + P.length) % P.length];
    const p0 = at(-1), p2 = at(1), p3 = at(2);
    for (let s = 0; s < 12; s++) {
      const t = s / 12;
      pts.push([0, 1].map((a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t +
        (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t +
        (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t)));
    }
  });
  const START = 14;
  return { points: pts.slice(START).concat(pts.slice(0, START)), half: 27 };
})();

const Sim = {
  DT: 1 / 120,
  create(tyre, wet) {
    const [a, b] = Track.points;
    return { x: a[0], y: a[1], heading: Math.atan2(b[1] - a[1], b[0] - a[0]), speed: 0,
             index: 0, steps: 0, lapStart: 0, laps: [], battery: 1, wear: 0, tyre, wet, off: false };
  },
  /** Advance one fixed step. input: { left, right, brake, boost }. Returns true when a lap ends. */
  step(c, input) {
    const dt = Sim.DT, n = Track.points.length;
    const boosting = input.boost && !input.brake && c.battery > 0;
    const soft = c.tyre === "soft";
    const grip = (soft ? 1.15 - 0.3 * c.wear : 1.0 - 0.08 * c.wear) * (c.wet ? 0.76 : 1);
    let top = boosting ? 255 : 205;
    if (c.off) top = 85;
    if (input.brake) c.speed = Math.max(45, c.speed - 260 * dt);
    else if (c.speed < top) c.speed = Math.min(top, c.speed + (boosting ? 170 : 105) * (c.wet ? 0.85 : 1) * dt);
    else c.speed = Math.max(top, c.speed - (c.off ? 280 : 80) * dt);
    if (boosting) c.battery = Math.max(0, c.battery - 0.34 * dt);
    else if (input.brake) c.battery = Math.min(1, c.battery + 0.45 * dt);
    else c.battery = Math.min(1, c.battery + 0.025 * dt);

    // At speed the tyres limit how fast the car can turn, so it runs wide.
    const turn = Math.min(3.3, (390 * grip) / Math.max(c.speed, 1)) * Math.min(1, c.speed / 50);
    c.heading += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * turn * dt;
    c.x = Math.max(8, Math.min(792, c.x + Math.cos(c.heading) * c.speed * dt));
    c.y = Math.max(8, Math.min(492, c.y + Math.sin(c.heading) * c.speed * dt));
    c.wear = Math.min(1, c.wear + (soft ? 0.012 : 0.004) * (input.left || input.right ? 1.5 : 0.6) * dt);
    c.steps++;

    const dist = (i) => Math.hypot(c.x - Track.points[i][0], c.y - Track.points[i][1]);
    let nearest = Infinity;
    for (let i = 0; i < n; i++) nearest = Math.min(nearest, dist(i));
    c.off = nearest > Track.half;
    // Progress only moves to nearby points on the road, so cutting across does not count.
    let next = c.index, bestD = Track.half + 6;
    for (let k = -8; k <= 18; k++) {
      const i = c.index + k, d = dist((i + n) % n);
      if (d < bestD) { bestD = d; next = i; }
    }
    const finished = next >= n;
    c.index = Math.max(-20, finished ? next - n : next);
    if (finished) {
      c.laps.push(Math.round((c.steps - c.lapStart) * dt * 1000));
      c.lapStart = c.steps;
    }
    return finished;
  },
};

Games.hotlap = (root, opts = {}) => {
  const { make, button } = Core;
  const scope = Core.scope();
  const wet = Games.conditions.wet;
  const mode = wet ? "wet" : "dry";
  const laps = opts.laps || 3;
  let tyre = opts.tyre || "hard", car = Sim.create(tyre, wet), phase = "ready", count = 0;
  let trace = [], ghost = Core.load(`ghost.${mode}`), carried = 0, last = null;

  const canvas = make("canvas", { width: 800, height: 500 });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Top-down race track");
  const hud = make("div", { className: "hud" });
  const msg = make("p", { className: "big" });
  msg.setAttribute("aria-live", "polite");
  const controls = make("div", { className: "row" });
  const keys = {}, touch = {};
  const pad = make("div", { className: "touch" },
    Core.hold(scope, "◀ Left", (v) => (touch.left = v)), Core.hold(scope, "Brake", (v) => (touch.brake = v)),
    Core.hold(scope, "Boost", (v) => (touch.boost = v)), Core.hold(scope, "Right ▶", (v) => (touch.right = v)));
  root.append(make("p", { className: "muted", textContent: `The car accelerates by itself. Steer with ← → or A D, brake with ↓ or S, boost with Space. Braking recharges the battery. Conditions: ${mode}.` }),
    controls, msg, hud, canvas, pad);

  const tyreButtons = ["soft", "hard"].map((t) => {
    const b = button(t === "soft" ? "Soft: more grip, wears fast" : "Hard: steady", () => { tyre = t; reset(); });
    b.dataset.tyre = t;
    return b;
  });

  function reset() {
    car = Sim.create(tyre, wet); phase = "ready"; trace = []; msg.textContent = "";
    tyreButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tyre === tyre)));
    const go = button(opts.onDone ? "Start lap" : `Start ${laps} laps`, () => { go.blur(); begin(); }, "primary");
    controls.replaceChildren(...(opts.tyre ? [] : tyreButtons), go);
    draw();
  }
  function begin() {
    car = Sim.create(tyre, wet); trace = []; phase = "countdown"; count = 3 / Sim.DT; carried = 0; last = null;
    controls.replaceChildren(...(opts.onDone ? [] : [button("Restart", reset)]));
    pad.scrollIntoView({ block: "nearest" });
  }

  function lapDone() {
    const ms = car.laps.at(-1);
    const record = Core.best(`hotlap.${mode}`, ms);
    if (record || !ghost) { ghost = trace; Core.save(`ghost.${mode}`, trace); }
    trace = [];
    msg.textContent = `Lap ${car.laps.length}: ${Core.seconds(ms)}${record ? " · new best!" : ""}`;
    if (car.laps.length < laps) return;
    phase = "done";
    if (opts.onDone) controls.replaceChildren(button("Continue", () => opts.onDone(car.laps.slice()), "primary"));
    else {
      const fastest = Math.min(...car.laps);
      controls.replaceChildren(button("Race again", reset, "primary"),
        Core.shareButton(`My best ${mode} lap: ${Core.seconds(fastest)}. Can you beat it?`), Core.merch());
    }
  }

  function tick() {
    if (phase === "countdown") {
      msg.textContent = String(Math.ceil(count * Sim.DT));
      if (--count <= 0) { phase = "racing"; msg.textContent = "GO!"; }
    } else if (phase === "racing") {
      const input = {
        left: touch.left || keys.ArrowLeft || keys.KeyA, right: touch.right || keys.ArrowRight || keys.KeyD,
        brake: touch.brake || keys.ArrowDown || keys.KeyS, boost: touch.boost || keys.Space };
      if ((car.steps - car.lapStart) % 6 === 0) trace.push([Math.round(car.x), Math.round(car.y), +car.heading.toFixed(2)]);
      if (Sim.step(car, input)) lapDone();
    }
  }

  const g = canvas.getContext("2d");
  function path() {
    g.beginPath();
    Track.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  }
  function drawCar(x, y, heading, colour, alpha) {
    g.save(); g.globalAlpha = alpha; g.translate(x, y); g.rotate(heading);
    g.fillStyle = "#08090b";
    [[-9, -9], [-9, 5], [5, -9], [5, 5]].forEach(([a, b]) => g.fillRect(a, b, 6, 4));
    g.fillStyle = colour; g.fillRect(-11, -4, 22, 8); g.fillRect(9, -7, 3, 14); g.fillRect(-13, -7, 3, 14);
    g.restore();
  }
  function draw() {
    g.fillStyle = wet ? "#14302a" : "#1d4a2b"; g.fillRect(0, 0, 800, 500);
    g.lineJoin = g.lineCap = "round";
    path(); g.strokeStyle = "#d9dbe0"; g.lineWidth = Track.half * 2 + 6; g.stroke();
    path(); g.strokeStyle = wet ? "#2c3442" : "#3a3d45"; g.lineWidth = Track.half * 2; g.stroke();
    path(); g.strokeStyle = "#ffffff22"; g.lineWidth = 1; g.setLineDash([10, 14]); g.stroke(); g.setLineDash([]);
    const [a, b] = Track.points;
    g.save(); g.translate(a[0], a[1]); g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    for (let i = -27; i < 27; i += 6) { g.fillStyle = (i + 27) % 12 ? "#fff" : "#111"; g.fillRect(-3, i, 6, 6); }
    g.restore();
    if (ghost && phase === "racing") {
      const p = ghost[Math.floor((car.steps - car.lapStart) / 6)];
      if (p) drawCar(p[0], p[1], p[2], "#9fd8ff", 0.45);
    }
    drawCar(car.x, car.y, car.heading, "#ffb000", 1);
    const best = Core.load(`hotlap.${mode}`);
    const items = [
      `Lap ${Math.min(car.laps.length + 1, laps)}/${laps}`,
      `Time ${Core.seconds((car.steps - car.lapStart) * Sim.DT * 1000)}`,
      `Best ${best ? Core.seconds(best) : "–"}`,
      `Battery ${Math.round(car.battery * 100)}%`, `Tyre wear ${Math.round(car.wear * 100)}%`,
      car.off && phase === "racing" ? "OFF TRACK" : ""];
    hud.textContent = items.filter(Boolean).join("  ·  ");
  }

  const DRIVE = ["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "KeyA", "KeyD", "KeyS", "Space"];
  scope.on(document, "keydown", (e) => {
    if (!DRIVE.includes(e.code) || phase === "ready" || phase === "done" || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); keys[e.code] = true;
  });
  scope.on(document, "keyup", (e) => { keys[e.code] = false; });
  scope.on(window, "blur", () => Object.keys(keys).forEach((k) => (keys[k] = false)));
  // Fixed time steps give the same handling on slow and fast screens.
  scope.frames((t) => {
    carried += Math.min(0.1, last == null ? 0 : (t - last) / 1000); last = t;
    while (carried >= Sim.DT) { tick(); carried -= Sim.DT; }
    draw();
  });
  reset();
  return () => scope.stop();
};
