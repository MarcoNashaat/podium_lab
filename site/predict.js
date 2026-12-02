// Uses the $, el, table and niceDate helpers from app.js.
const LABEL = { early: "Early (before the grid)", grid: "With starting grid" };
const chance = (p) => `${Math.round(p * 100)}%`;

function renderPrediction({ prediction: p, backtest, history }) {
  if (p) {
    $("pred-note").textContent = `${p.race}, ${niceDate(p.date)}. ` + (p.version === "grid"
      ? `Updated using the starting grid (${p.gridSource}).`
      : "Early prediction from recent form and circuit history; the grid is not included.") +
      " Each percentage is that driver's estimated chance of a top-3 finish.";
    $("podium").replaceChildren(...p.drivers.slice(0, 3).map((d, i) => {
      const li = document.createElement("li");
      li.className = `p${i + 1}`;
      li.append(el("span", `P${i + 1}`), el("strong", d.driver), el("small", d.team),
        el("b", chance(d.probability)));
      return li;
    }));
    table("chances", ["Driver", "Podium chance", "Grid", "Avg points, last 5", "Podium rate here"],
      p.drivers.map((d) => [d.driver, chance(d.probability), d.grid,
        d.formPoints.toFixed(1), chance(d.circuitPodiumRate)]));
    [...$("chances").querySelectorAll("tr")].slice(1).forEach((tr, i) => {
      const bar = document.createElement("div");
      bar.className = "bar";
      bar.style.width = chance(p.drivers[i].probability);
      tr.children[1].append(bar);
    });
    $("pred-baseline").textContent =
      `Simple baseline (${p.version === "grid" ? "top 3 on the grid" : "championship top 3"}): ` +
      p.baseline.join(", ");
    $("prediction").hidden = false;
  }
  const scored = history.filter((h) => h.hits != null).reverse();
  $("live-empty").hidden = scored.length > 0;
  if (scored.length) {
    table("live", ["Race", "Version", "Predicted", "Model", "Baseline"],
      scored.map((h) => [`${h.race} (${h.date.slice(0, 4)})`, LABEL[h.version],
        h.drivers.join(", "), `${h.hits}/3`, `${h.baselineHits}/3`]));
  }
  table("backtest", ["Season", "Version", "Races", "Model", "Baseline"],
    Object.entries(backtest).flatMap(([v, seasons]) => seasons.map((s) =>
      [s.season, LABEL[v], s.races, s.modelHitsPerRace.toFixed(2), s.baselineHitsPerRace.toFixed(2)])));
  $("record").hidden = false;
}

fetch("data/predictions.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(renderPrediction)
  .catch((err) => console.error("Predictions unavailable:", err));
