// The live simulator and the wind sandbox share no mutable settings.
const fields = [
  "Fuel density",
  "Fuel moisture",
  "Slope to cell",
  "Wind alignment",
  "Distance",
];
const score = (p) => (100 * p).toFixed(1);
const points = (p) =>
  Math.abs(p) < 1e-12
    ? "0.0"
    : (p > 0 ? "+" : "−") +
      (Math.abs(p) < 0.0005 ? "<0.1" : score(Math.abs(p)));
const decimal = (x) => String(+x.toFixed(3));
const fmt = (i) => "C" + String(i).padStart(4, "0");

export function highestRisk(frame, fallback) {
  let selected = fallback,
    max = -1;
  for (const [cell, risk] of Object.entries(frame.risk)) {
    if (risk > max) {
      max = risk;
      selected = +cell;
    }
  }
  return selected;
}

function measurements([fuel, moist, slope, wind, distance]) {
  return [
    Math.round(fuel * 100) + " / 100",
    Math.round(moist * 100) + "%",
    Math.abs(slope) < 0.05
      ? "Level"
      : Math.abs(slope).toFixed(1) + "° " + (slope > 0 ? "uphill" : "downhill"),
    Math.abs(wind) < 0.05
      ? "No wind along this path"
      : Math.abs(wind).toFixed(1) +
        " m/s " +
        (wind > 0 ? "toward this cell" : "away from this cell"),
    Math.round(distance) + " m",
  ];
}

function writeBars(panel, result) {
  const byImpact = result.contributions
    .map((value, i) => ({ value, i }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const biggest = byImpact[0];
  const scale = Math.max(0.001, Math.abs(biggest.value));
  const measures = measurements(result.inputs);
  const bars = panel.querySelector("#shap-bars");
  bars.replaceChildren();
  for (const { i, value } of byImpact) {
    const row = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = fields[i];
    const track = document.createElement("span"),
      bar = document.createElement("i");
    track.className = "impact-track";
    track.setAttribute("aria-hidden", "true");
    row.dataset.direction = value > 0 ? "up" : value < 0 ? "down" : "flat";
    bar.style.width = (50 * Math.abs(value)) / scale + "%";
    track.append(bar);
    const amount = document.createElement("strong");
    amount.textContent = points(value);
    row.title = fields[i] + " · " + measures[i];
    row.setAttribute(
      "aria-label",
      row.title + ", " + amount.textContent + " points",
    );
    row.append(label, track, amount);
    bars.append(row);
  }
  const driver = fields[biggest.i];
  panel.querySelector("#top-factor").textContent =
    Math.abs(biggest.value) < 0.0005
      ? "All five factors are close to the model average."
      : driver +
        " (" +
        measures[biggest.i] +
        ") " +
        (biggest.value > 0 ? "adds " : "subtracts ") +
        score(Math.abs(biggest.value)) +
        " points, the largest effect.";
}

export function mountInsights({ api, select, compass, riskLabel }) {
  const panel = document.getElementById("risk-explanation");
  const el = (id) => panel.querySelector("#" + id);
  let active,
    token = 0,
    pending,
    latest;
  function comparison() {
    const d = latest;
    if (!d) return;
    const i = +el("try-speed").value,
      j = +el("try-direction").value;
    const alt = d.comparisons[i][j],
      change = alt.score - d.score;
    el("try-direction").disabled = d.speeds[i] === 0;
    el("trial-value").textContent = score(alt.score);
    el("trial-label").textContent = riskLabel(alt.score);
    el("trial-change").dataset.direction =
      Math.abs(change) < 0.0005 ? "flat" : change > 0 ? "up" : "down";
    el("trial-change").textContent =
      Math.abs(change) < 0.0005
        ? "No change at this precision"
        : points(change) + " points";
    el("trial-source").textContent =
      alt.source === d.source
        ? ""
        : "Highest risk now comes from " + fmt(alt.source) + ".";
  }
  el("try-speed").onchange = el("try-direction").onchange = comparison;
  function render(d) {
    latest = d;
    el("explain-base").textContent = score(d.baseline);
    el("explain-score").textContent = score(d.score);
    el("explain-path").textContent = fmt(d.source) + " → " + fmt(d.cell);
    writeBars(panel, d);
    const speed = el("try-speed"),
      direction = el("try-direction");
    speed.replaceChildren(
      ...d.speeds.map((s, i) => new Option(decimal(s) + " m/s", i)),
    );
    direction.replaceChildren(
      ...d.bearings.map(
        (b, i) =>
          new Option(
            b +
              "° " +
              ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
                Math.round(b / 45) % 8
              ],
            i,
          ),
      ),
    );
    // Start with half speed, or a 5 m/s breeze in a calm scenario.
    speed.value = "1";
    direction.value = "0";
    el("current-wind").textContent =
      d.speeds[0] === 0
        ? "Calm"
        : decimal(d.speeds[0]) + " m/s toward " + compass(d.bearings[0]);
    el("current-value").textContent = score(d.score);
    el("current-label").textContent = riskLabel(d.score);
    comparison();
    el("explain-body").hidden = false;
    el("explain-empty").hidden = true;
  }
  function message(text, action, callback) {
    el("explain-body").hidden = true;
    el("explain-empty").hidden = false;
    el("explain-note").textContent = text;
    const button = el("explain-next");
    button.hidden = !callback;
    button.textContent = action || "";
    button.onclick = callback || null;
  }
  return function update(frame, cell, wind) {
    const p = frame.risk[cell];
    if (
      active &&
      active.cell === cell &&
      active.grid === frame.grid &&
      active.t === frame.t &&
      active.speed === wind.speed &&
      active.bearing === wind.bearing &&
      active.p === p
    )
      return;
    active = {
      cell,
      grid: frame.grid,
      t: frame.t,
      speed: wind.speed,
      bearing: wind.bearing,
      p,
    };
    const id = ++token;
    clearTimeout(pending);
    latest = null;
    if (p == null) {
      const next = highestRisk(frame, null);
      if (next == null)
        message("No unburned vegetation borders the fire at this step.");
      else
        message(
          "Select unburned ground beside the fire to see SHAP factors and test the wind.",
          "Explain highest risk · " + fmt(next),
          () => select(next),
        );
      return;
    }
    message("Calculating the five factors for " + fmt(cell) + "…");
    pending = setTimeout(async () => {
      try {
        const d = await api("explain?cell=" + cell + "&step=" + frame.t);
        if (token !== id) return;
        if (
          d.cell !== cell ||
          d.step !== frame.t ||
          Math.abs(d.score - p) > 1e-10 ||
          d.speeds[0] !== wind.speed ||
          d.bearings[0] !== wind.bearing
        )
          throw Error("Frame changed");
        render(d);
      } catch {
        if (token !== id) return;
        message(
          "The explanation is unavailable for this step.",
          "Try again",
          () => {
            active = null;
            update(frame, cell, wind);
          },
        );
      }
    }, 100);
  };
}
