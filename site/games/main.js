// Race Weekend, the game menu and personal records.
Games.conditions = { wet: false, race: null };

Games.weekend = (root) => {
  const { make, button, seconds } = Core;
  const FALSE_START = 2000;
  const area = make("div");
  root.append(area);
  let stop = () => {}, data;
  function stage(title, game, opts) {
    stop(); area.replaceChildren(make("h3", { textContent: title }));
    const box = make("div"); area.append(box);
    stop = Games[game](box, opts) || (() => {});
  }
  function intro() {
    stop(); stop = () => {};
    data = {};
    const best = Core.load(`weekend.${Games.conditions.wet ? "wet" : "dry"}`);
    area.replaceChildren(
      make("p", { textContent: "Start, one lap, a pit stop, one more lap. Your total time is the score." }),
      make("p", { className: "muted", textContent: `Best total: ${best ? seconds(best) : "none yet"}. A false start adds ${FALSE_START / 1000} s.` }),
      button("Start the weekend", () => stage("Stage 1 of 4: The start", "lights", {
        onDone: (ms, early) => { data.start = early ? FALSE_START : ms; tyres("Choose tyres for lap 1", (t) => lap(1, t)); },
      }), "primary"));
  }
  function tyres(title, pick) {
    stop(); stop = () => {};
    area.replaceChildren(make("h3", { textContent: title }), make("div", { className: "row" },
      button("Soft: more grip, wears fast", () => pick("soft"), "primary"), button("Hard: steady", () => pick("hard"), "primary")));
  }
  function lap(n, tyre) {
    stage(`Stage ${n === 1 ? 2 : 4} of 4: Lap ${n} on ${tyre} tyres`, "hotlap", {
      laps: 1, tyre,
      onDone: ([ms]) => {
        data[`lap${n}`] = ms;
        if (n === 1) stage("Stage 3 of 4: Pit stop", "pit", { onDone: (p) => { data.pit = p; tyres("Choose tyres for lap 2", (t) => lap(2, t)); } });
        else result();
      },
    });
  }
  function result() {
    stop(); stop = () => {};
    const total = Math.round(data.start + data.lap1 + data.pit + data.lap2);
    const record = Core.best(`weekend.${Games.conditions.wet ? "wet" : "dry"}`, total);
    const list = make("dl");
    [["Start", data.start], ["Lap 1", data.lap1], ["Pit stop", data.pit], ["Lap 2", data.lap2]]
      .forEach(([k, v]) => list.append(make("div", {}, make("dt", { textContent: k }), make("dd", { textContent: seconds(v) }))));
    area.replaceChildren(make("p", { className: "big", textContent: `Total ${seconds(total)}${record ? " · new best!" : ""}` }), list,
      make("div", { className: "row" }, button("Race again", intro, "primary"),
        Core.shareButton(`My race weekend total: ${seconds(total)}. Can you beat it?`), Core.merch()));
  }
  intro();
  return () => stop();
};

(() => {
  const { make, button, load, seconds } = Core;
  const MENU = [["weekend", "Race Weekend"], ["hotlap", "Hot Lap"], ["lights", "Lights Out"], ["pit", "Pit Stop Rush"], ["overtake", "Overtake"]];
  const tabs = document.getElementById("tabs");
  const stage = document.getElementById("stage");
  const records = document.getElementById("records");
  let stop = () => {};

  tabs.append(...MENU.map(([id, name]) => make("a", { href: `#${id}`, textContent: name })));

  function show() {
    const [id, name] = MENU.find((m) => `#${m[0]}` === location.hash) || MENU[0];
    stop();
    [...tabs.children].forEach((a) => a.getAttribute("href") === `#${id}`
      ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    const box = make("div");
    const heading = make("h2", { textContent: name });
    stage.replaceChildren(heading);
    if (Games.conditions.race && (id === "hotlap" || id === "weekend")) {
      stage.append(make("p", { className: "muted", textContent:
        `${Games.conditions.wet ? "Wet" : "Dry"} track in the game for the ${Games.conditions.race} week. This is not a weather forecast.` }));
    }
    stage.append(box);
    stop = Games[id](box) || (() => {});
  }

  function showRecords() {
    const time = (k) => (load(k) == null ? "–" : seconds(load(k)));
    const rows = [["Race Weekend (dry)", time("weekend.dry")], ["Race Weekend (wet)", time("weekend.wet")],
      ["Hot Lap (dry)", time("hotlap.dry")], ["Hot Lap (wet)", time("hotlap.wet")],
      ["Lights Out", time("lights")], ["Pit Stop Rush", time("pit")], ["Overtake, cars passed", load("overtake") ?? "–"]];
    const list = make("dl");
    rows.forEach(([k, v]) => list.append(make("div", {}, make("dt", { textContent: k }), make("dd", { textContent: v }))));
    records.replaceChildren(make("h3", { textContent: "Your records" }), list, button("Reset my records", () => {
      if (!confirm("Delete your saved scores and ghost laps in this browser?")) return;
      try { Object.keys(localStorage).filter((k) => k.startsWith("podiumlab.")).forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
      showRecords(); show();
    }));
  }

  // The same race week always gets the same conditions: about one week in three is wet.
  fetch("data/summary.json", { cache: "no-cache" })
    .then((r) => r.json())
    .then(({ nextRace }) => {
      if (!nextRace) return;
      const hash = [...nextRace.date].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
      Games.conditions = { wet: hash % 3 === 0, race: nextRace.name };
    })
    .catch(() => {})
    .finally(() => {
      document.addEventListener("records", showRecords);
      window.addEventListener("hashchange", show);
      showRecords(); show();
    });
})();
