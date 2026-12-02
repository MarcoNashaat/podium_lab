const $ = (id) => document.getElementById(id);
const el = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text ?? "–";
  return node;
};
const pct = (v) => (v == null ? null : `${v}%`);

function table(id, headings, rows) {
  const head = document.createElement("tr");
  head.append(...headings.map((h) => el("th", h)));
  const body = rows.map((cells) => {
    const tr = document.createElement("tr");
    tr.append(...cells.map((c) => el("td", c)));
    return tr;
  });
  $(id).replaceChildren(head, ...body);
}

function facts(id, pairs) {
  $(id).replaceChildren(...pairs.map(([label, value]) => {
    const box = document.createElement("div");
    box.append(el("dt", label), el("dd", value));
    return box;
  }));
}

const niceDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB",
  { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function daysUntil(iso) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - today) / 86400000);
}

function render(data) {
  const race = data.nextRace;
  if (race) {
    $("round").textContent = `${race.year} season · Round ${race.round}`;
    $("race").textContent = race.name;
    $("circuit").textContent =
      [race.circuit.name, race.circuit.place, race.circuit.country].filter(Boolean).join(" · ");
    const days = daysUntil(race.date);
    $("countdown").textContent =
      days > 1 ? `${days} days to go` : days === 1 ? "Tomorrow" :
      days === 0 ? "Race day" : "Waiting for results";
    facts("facts", [
      ["Race date", niceDate(race.date)],
      ["Lap length", race.circuit.lengthKm && `${race.circuit.lengthKm} km`],
      ["Turns", race.circuit.turns],
      ["Laps", race.circuit.laps],
    ]);
  } else {
    $("race").textContent = "Next race not listed yet";
    $("circuit").textContent = "Check back when the new calendar is in the data.";
  }

  const h = data.circuitHistory;
  $("history-section").hidden = !h;
  if (h) {
    facts("stats", [
      ["Races analysed", h.races],
      ["Won from pole", pct(h.winFromPolePct)],
      ["Podiums from top 3 on grid", pct(h.podiumFromTop3GridPct)],
      ["Average winner's grid slot", h.averageWinnerGrid],
      ["Most wins", h.mostWins && `${h.mostWins.driver} (${h.mostWins.wins})`],
    ]);
    table("winners", ["Year", "Winner", "Team", "Grid"],
      h.winners.map((w) => [w.year, w.driver, w.team, w.grid]));
  }

  const rows = (list) => list.map((s) => [s.position, s.name, s.points]);
  table("drivers", ["Pos", "Driver", "Points"], rows(data.driverStandings));
  table("teams", ["Pos", "Team", "Points"], rows(data.constructorStandings));
  table("form", ["Driver", "Team", "Points", "Podiums"],
    data.recentForm.map((f) => [f.driver, f.team, f.points, f.podiums]));

  $("status").textContent =
    `Results up to the ${data.lastCompletedRace.name}, ${niceDate(data.lastCompletedRace.date)}`;
  $("app").hidden = false;
}

fetch("data/summary.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(render)
  .catch((err) => {
    console.error(err);
    $("status").textContent = "Race data is not available. Run the pipeline, then reload.";
  });
