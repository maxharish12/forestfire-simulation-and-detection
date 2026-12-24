import { emberForecast, trials } from "./embers.js";
import { highestRisk, mountInsights } from "./insights.js";
import * as account from "./account.js";

const $ = (id) => document.getElementById(id),
  all = (s) => [...document.querySelectorAll(s)],
  text = (id, v) => ($(id).textContent = v ?? "—"),
  on = (id, fn) => ($(id).onclick = fn),
  show = (id, b) => ($(id).hidden = !b);
const esc = (x) =>
  String(x ?? "—").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const fmt = (i) => "C" + String(i).padStart(4, "0"),
  row = (i) => i >> 6,
  col = (i) => i % 64,
  rc = (i) => (i == null ? "—" : "R" + row(i) + " C" + col(i)),
  at = (i) => [-row(i) - 0.5, col(i) + 0.5],
  distance = (i, j) =>
    Math.round(100 * Math.hypot(col(i) - col(j), row(i) - row(j)));
const labels = ["Unburned", "Burning", "Burned", "Contained"],
  colors = ["#8daa91", "#e74420", "#302b2a", "#127755"];
let pendingPause = false,
  me = {},
  run,
  terrain,
  step = 0,
  chosen,
  version = 0,
  timer,
  busy = false,
  playing = false,
  notice,
  layer = "elevation",
  aFilter = "ALL",
  eFilter = "ALL",
  eventId,
  selectedEventId,
  routeId = 0,
  routes = [],
  satpoints = [];
const frame = () => run.frames[step],
  live = () => run.frames.length - 1,
  enabled = (id) => $(id).getAttribute("aria-checked") === "true";
const clock = (t) =>
  new Date(t).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
    hour12: false,
  }) + " IST";
const compass = (b) =>
  [
    "north",
    "northeast",
    "east",
    "southeast",
    "south",
    "southwest",
    "west",
    "northwest",
  ][Math.round(b / 45) % 8];
const elapsed = (s) =>
  s < 6
    ? s * 10 + " min"
    : Math.floor(s / 6) + " hr" + (s % 6 ? " " + (s % 6) * 10 + " min" : "");
const riskLabel = (p) =>
  p == null
    ? "No estimate"
    : p >= terrain.meta.operating_thresholds.validation_tuned_threshold
      ? "High"
      : p >= 0.25
        ? "Moderate"
        : "Lower";
const vulnerability = (v) =>
  v < 0.42 ? "Low" : v < 0.58 ? "Moderate" : v < 0.72 ? "High" : "Critical";
const crew = (id) =>
  id?.startsWith("UNIT-") ? "Crew " + Number(id.slice(-2)) : id;
const statusLabel = (s) =>
  ({
    AVAILABLE: "Ready",
    CONTAINING: "At firebreak",
    MOVING: "On the way",
    COOLDOWN: "Resting",
    CRITICAL: "Urgent",
    CONTAINED: "Protected",
    DISPATCH: "Assigned",
  })[s] || s;
const meters = (n) =>
  n >= 1000 ? (n / 1000).toFixed(1) + " km" : Math.round(n) + " m";
function nearest(x, y) {
  const point = terrain.geo.labels
    .filter((a) => a[0] >= 0 && a[0] < 64 && a[1] >= 0 && a[1] < 64)
    .map(([u, v, name]) => ({ name, d: Math.hypot(x - u, y - v) }))
    .sort((a, b) => a.d - b.d)[0];
  return point.name;
}
const nearCell = (i) => nearest(col(i) + 0.5, row(i) + 0.5);
let weather = null,
  observed = null,
  syncDown = false,
  lastCheck = 0,
  weatherFailed = false,
  satFailed = false,
  checking = false,
  loadingFeeds = false,
  pointsOn = true;
function syncStatus(ok) {
  syncDown = !ok;
  if (ok) lastCheck = Date.now();
  text(
    "syncStatus",
    ok
      ? "Workspace synced at " +
          clock(lastCheck) +
          ". Play or step forward to advance simulation time."
      : "Updates interrupted. Showing the last saved simulation. Retrying automatically.",
  );
  if (!listening && ok)
    text(
      "syncStatus",
      "Live sync unavailable. Checking saved changes every 15 seconds. Check database rules.",
    );
  if (frame()) brief();
}
function playbackLabel() {
  if (run.empty) return "Cleared";
  if (step < live()) return "Replay";
  if (step === 18) return "Complete";
  if (playing) return "Running";
  if (run.running) return "Latest step";
  return step ? "Paused" : "Ready";
}
function brief() {
  const f = frame(),
    previous = run.frames[step - 1],
    area = f.grid.replace(/[03]/g, "").length;
  const spread = previous
    ? area - previous.grid.replace(/[03]/g, "").length
    : 0;
  const burning = f.grid.includes("1");
  const note = run.empty
    ? "Choose a starting point on the map."
    : !burning
      ? "No fire is burning in this simulation."
      : !step
        ? "Fire starts near " + nearCell(run.c.origin) + "."
        : spread
          ? "Fire reached " +
            spread +
            " more hectare" +
            (spread === 1 ? "" : "s") +
            " in the last 10 minutes."
          : "No new ground burned in the last 10 minutes.";
  const mode = playbackLabel();
  const state = syncDown ? "Connection lost · Last saved view" : mode;
  text("brief", state + " · " + elapsed(step) + " simulated. " + note);
  text("progress", syncDown ? "Updates interrupted. Reconnecting…" : note);
}
function feedText() {
  const now = Date.now(),
    w = weather,
    a = observed;
  const old =
    w &&
    (weatherFailed ||
      now - w.observedAt > 3600000 ||
      now - w.observedAt < -900000);
  const wind = w
    ? w.speed === 0
      ? "calm"
      : (w.speed * 3.6).toFixed(1) + " km/h toward " + compass(w.bearing)
    : "";
  const info = w
    ? (old ? "Outdated Ooty estimate" : "Ooty weather estimate") +
      " · " +
      clock(w.observedAt) +
      " · " +
      Math.round(w.temperature) +
      "°C · " +
      w.humidity +
      "% humidity · " +
      wind
    : weatherFailed
      ? "Ooty weather unavailable. Enter wind and humidity manually."
      : "Checking Ooty weather…";
  text("conditions", info);
  text(
    "weather-note",
    info +
      (old
        ? " · Out of date."
        : w && w.speed > 25
          ? " · Wind exceeds the simulation limit."
          : ""),
  );
  $("use-weather").disabled = !w || old || w.speed > 25;
  const delayed =
    a &&
    (a.stale ||
      satFailed ||
      now - a.time > 1200000 ||
      (a.latest && now - a.latest > 21600000));
  let message = "Checking satellite coverage…";
  if (a) {
    const count = a.points.length;
    message =
      (delayed ? "Delayed · " : "") +
      a.source +
      " · Checked " +
      clock(a.time) +
      " · " +
      (count
        ? count +
          " heat signal" +
          (count === 1 ? "" : "s") +
          " in the Ooty region. " +
          (pointsOn && !delayed
            ? "Purple circles show satellite readings."
            : "Points hidden.")
        : "No heat signals reported near Ooty.") +
      " Satellites can miss fires.";
    if (delayed && a.latest)
      message += " Latest global reading at " + clock(a.latest) + ".";
  } else if (satFailed)
    message = "Satellite data unavailable. The map shows the simulation only.";
  text("satinfo", message);
  text(
    "sat",
    satFailed || delayed
      ? "Retry satellite check"
      : loadingFeeds
        ? "Checking…"
        : !a || !a.points.length
          ? "Refresh satellites"
          : pointsOn
            ? "Hide satellite points"
            : "Show satellite points",
  );
  $("sat").disabled = loadingFeeds;
  $("sat").setAttribute(
    "aria-pressed",
    String(pointsOn && !delayed && !!a?.points.length),
  );
  const visible = pointsOn && !delayed && a ? a.points : [];
  if (visible !== satpoints && (satpoints.length || visible.length)) {
    satpoints = visible;
    draw("sim");
  }
}
let feedCheck = 0;
async function feeds() {
  if (loadingFeeds || document.hidden) return;
  loadingFeeds = true;
  feedCheck = Date.now();
  feedText();
  await Promise.all([
    api("weather")
      .then((w) => {
        weather = w;
        weatherFailed = false;
      })
      .catch(() => {
        weatherFailed = true;
      })
      .finally(feedText),
    api("observations")
      .then((a) => {
        observed = a;
        satFailed = false;
      })
      .catch(() => {
        satFailed = true;
      })
      .finally(feedText),
  ]);
  loadingFeeds = false;
  feedText();
  followWind();
}
let remoteVersion = 0,
  listening = true;
async function watch(force = false) {
  if (document.hidden) return;
  if (Date.now() - feedCheck >= (weatherFailed || satFailed ? 120000 : 600000))
    feeds();
  if (checking || playing || busy || (!force && remoteVersion <= version))
    return;
  checking = true;
  try {
    const a = await api("state?since=" + version);
    if (busy || playing) return;
    if (a.version > version && a.run) receive(a);
    syncStatus(true);
  } catch (e) {
    if (e.status === 401) return;
    syncStatus(false);
  } finally {
    checking = false;
  }
}
function receive(a) {
  const changed =
    JSON.stringify(a.run.c) !== JSON.stringify(run.c) ||
    a.run.frames.length < run.frames.length;
  const replay = step < live() && !changed;
  run = a.run;
  version = a.version;
  me.role = a.role || me.role;
  if (!replay) step = live();
  if (changed) {
    if (!run.outlookOn && heat()) $("sim-layer-select").value = "fire";
    if (a.run.frames.length <= 1 && !replay)
      chosen = highestRisk(frame(), run.c.origin);
    configure();
    eventId = null;
  }
  render();
}
function currentWeather() {
  feedText();
  if ($("use-weather").disabled) return;
  $("speed").value = weather.speed.toFixed(2);
  $("bearing").value = Math.round(weather.bearing) % 360;
  $("humidity").value = Math.round(weather.humidity);
  text(
    "weather-note",
    "Copied wind and humidity from " +
      clock(weather.observedAt) +
      ". Apply the scenario to use them.",
  );
}
function modelInfo() {
  const m = terrain.meta.verified_metrics,
    t = terrain.meta.operating_thresholds;
  dialog(
    "Model test results",
    "Results on historical data. PR-AUC " +
      m.model_b_temporal_holdout_pr_auc +
      " · ROC-AUC " +
      m.model_b_temporal_holdout_roc_auc +
      " · Brier score " +
      m.model_b_temporal_holdout_brier_loss +
      ". The default cutoff is " +
      t.default_prob_threshold +
      ". Spread scores below 0.25 are lower risk, and scores from " +
      t.validation_tuned_threshold +
      " upwards are high risk. These scores rank nearby locations. They are not confirmed fire detections or calibrated odds.",
    { Close: null },
  );
}
function explainEvent(e) {
  if (e?.adaptive) return e.summary;
  if (!e) return "Select an update to see what happened.";
  if (e.type === "CONTAINED")
    return "Firebreak completed near " + nearCell(e.target) + ".";
  if (e.type === "COOLDOWN") return "Crew resting for 10 minutes.";
  return (
    (e.summary.startsWith("Manual")
      ? "Sent by command"
      : "Assigned automatically") +
    " near " +
    nearCell(e.target) +
    (e.type === "CRITICAL" ? " for high spread risk." : ".")
  );
}

function toast(s) {
  text("notice", s);
  show("notice", true);
  clearTimeout(notice);
  notice = setTimeout(() => show("notice", false), 4500);
}
async function api(path, data) {
  const token = await account.sessionToken();
  const r = await fetch("/api/" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
    method: data ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(data
        ? { "Content-Type": "application/json", "X-Fireline": "1" }
        : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (r.status === 401) {
    await account.logout();
    throw Error("Please sign in again.");
  }
  const a = await r.json();
  if (!r.ok)
    throw Object.assign(
      new Error(a.error || "Session expired. Sign in again."),
      { status: r.status },
    );
  return a;
}
function dialog(title, msg, buttons) {
  const d = $("dialog");
  text("title", title);
  text("message", msg);
  $("choices").replaceChildren();
  for (const [name, fn] of Object.entries(buttons)) {
    const b = document.createElement("button");
    b.className = fn ? "primary" : "secondary";
    b.textContent = name;
    b.onclick = () => {
      d.close();
      if (fn) fn();
    };
    $("choices").append(b);
  }
  d.showModal();
}
function feedback(m) {
  text("authmsg", m);
  show("authmsg", true);
}
function showAccountForms() {
  text(
    "welcome",
    account.local
      ? "Local workspace · Saved on this computer. Sign up or sign in."
      : "Sign up for a personal simulation or sign in to continue.",
  );
  $("authnav").innerHTML =
    '<button class="link" id="signup">Sign up</button><button class="link" id="signin">Sign in</button>';
  function toggle(v) {
    show("register", v);
    show("user-login-form", !v);
    text("login-heading", v ? "Sign Up" : "Sign In");
    show("authmsg", false);
  }
  on("signup", () => toggle(true));
  on("signin", () => toggle(false));
  toggle(true);
  all("[data-toggle-password]").forEach(
    (b) =>
      (b.onclick = () => {
        let x = $(b.dataset.togglePassword);
        x.type = x.type === "text" ? "password" : "text";
        b.firstElementChild.textContent =
          x.type === "text" ? "visibility_off" : "visibility";
      }),
  );
  async function submit(form, task) {
    const button = form.querySelector('button[type="submit"],button.primary');
    if (button?.disabled) return;
    if (button) button.disabled = true;
    show("authmsg", false);
    try {
      await task();
    } catch (e) {
      feedback(account.explain(e));
    } finally {
      if (button) button.disabled = false;
    }
  }
  $("register").onsubmit = (e) => {
    e.preventDefault();
    if ($("newpass").value !== $("repeat").value)
      return feedback("Passwords do not match.");
    submit(e.target, () =>
      account.register(
        $("fullname").value,
        $("signupemail").value,
        $("newpass").value,
      ),
    );
  };
  on("btn-user-reset", async () => {
    try {
      const message = await account.reset($("user-email").value);
      feedback(
        message ||
          "If an account exists, check your inbox for a password reset link.",
      );
    } catch (e) {
      feedback(account.explain(e));
    }
  });
  for (const admin of [false, true]) {
    $(admin ? "admin-login-form" : "user-login-form").onsubmit = (e) => {
      e.preventDefault();
      submit(e.target, () =>
        account.login(
          $(admin ? "admin-id" : "user-email").value,
          $(admin ? "admin-password" : "user-password").value,
          !!e.target.userRemember?.checked,
          admin,
        ),
      );
    };
  }
}
async function init() {
  try {
    const user = await account.initialize();
    if (!user) {
      show("loading", false);
      show("auth", true);
      showAccountForms();
      return;
    }
    me = await api("me");
    version = me.version || 0;
    if (!me.registered) {
      try {
        await join(
          me.role,
          user.displayName ||
            user.email?.split("@")[0]?.slice(0, 70) ||
            "Operator",
        );
      } catch (e) {
        if (e.status !== 409) throw e;
        me = await api("me");
        await openApp();
      }
    } else await openApp();
  } catch (e) {
    if (e.code === "workspace/unavailable") {
      show("loading", false);
      show("auth", true);
      showAccountForms();
      text(
        "welcome",
        "Sign-in is temporarily unavailable. Please refresh to try again.",
      );
      all("#auth input, #auth button, #auth [type=submit]").forEach(
        (el) => (el.disabled = true),
      );
      const retry = document.createElement("button");
      retry.className = "link";
      retry.textContent = "Refresh";
      retry.onclick = () => location.reload();
      $("authnav").replaceChildren(retry);
      return;
    }
    text(
      "loading",
      "Cannot open your workspace. " +
        account.explain(e) +
        " Refresh to retry.",
    );
    const back = document.createElement("button");
    back.className = "link";
    back.textContent = "Sign out";
    back.onclick = () => account.logout().catch(() => location.reload());
    $("loading").append(" ", back);
    show("loading", true);
  }
}
async function join(role, name) {
  const a = await api("command", { action: "join", version, name, role });
  Object.assign(me, a);
  await openApp(a);
}
async function openApp(s) {
  terrain = await api("terrain");
  s = s || (await api("state"));
  run = s.run;
  version = s.version;
  step = live();
  chosen = highestRisk(frame(), run.c.origin);
  show("auth", false);
  show("app", true);
  show("loading", false);
  setup();
  staticInfo();
  configure();
  render();
  if (location.hash && $(location.hash.slice(1)))
    $(location.hash.slice(1)).scrollIntoView();
  syncStatus(true);
  feeds();
  listening = true;
  account.follow(
    (v) => {
      if (v > version) {
        remoteVersion = Math.max(remoteVersion, v);
        watch();
      }
    },
    (online) => {
      if (online) watch(true);
      else if (lastCheck) syncStatus(false);
    },
    () => {
      listening = false;
      text(
        "syncStatus",
        "Live updates unavailable. Check database rules. Checking saved changes every 15 seconds.",
      );
    },
  );
  setInterval(
    () => watch(!listening || syncDown || Date.now() - lastCheck >= 60000),
    15000,
  );
  setInterval(feedText, 30000);
  document.addEventListener("visibilitychange", () => watch(true));
  window.addEventListener("online", () => {
    feedCheck = 0;
    watch(true);
  });
}
async function refresh() {
  const a = await api("state");
  if (a.version > version) receive(a);
  syncStatus(true);
}
function schedule() {
  clearTimeout(timer);
  if (playing && step < 18)
    timer = setTimeout(() => {
      if (busy) return schedule();
      if (step < live()) {
        step++;
        render();
        schedule();
      } else cmd(run.running ? "tick" : "start");
    }, +$("sim-speed-select").value);
  else playing = false;
}
async function cmd(action, params = {}) {
  if (busy) {
    if (action === "pause") {
      playing = false;
      pendingPause = true;
    } else toast("Finishing the last change.");
    return;
  }
  busy = true;
  $("app").classList.add("busy");
  clearTimeout(timer);
  try {
    const a = await api("command", { action, version, ...params });
    run = a.run;
    version = a.version;
    if (["reset", "clear", "scenario", "pause", "step"].includes(action))
      playing = false;
    if (action === "start" && !pendingPause) playing = true;
    if (action === "wind") {
      configure();
      toast("Wind updated. The forecast now uses the new direction and speed.");
    }
    if (["scenario", "reset", "clear"].includes(action)) {
      const spotting = run.c.spotting && !run.empty;
      $("sim-layer-select").value = spotting ? "embers" : "fire";
      if (spotting)
        $("layer-prob-toggle").setAttribute("aria-checked", "false");
      $("track-wind").checked = false;
      chosen = highestRisk(run.frames.at(-1), run.c.origin);
      eventId = null;
      configure();
    }
    if (!["star", "compare", "ack", "alert", "pause"].includes(action))
      step = live();
    if (["scenario", "reset"].includes(action) && emberLayer()) focusEmber();
    if (step === 18 || pendingPause) playing = false;
    syncStatus(true);
    if (action === "alert") $("alert-message-input").value = "";
    render();
    if (
      ["optimize", "release", "alert", "ack", "dispatch", "compare"].includes(
        action,
      )
    )
      toast(
        {
          optimize: "Allocation updated",
          release: "Automatic assignments paused",
          alert: "Drill saved privately",
          ack: "Acknowledged",
          dispatch: "Unit dispatched",
          compare: "Comparison complete",
        }[action],
      );
  } catch (e) {
    playing = false;
    toast(e.message);
    if (e.status === 409) await refresh().catch(() => syncStatus(false));
    else if (!e.status || e.status >= 500) syncStatus(false);
    if (run) render();
  } finally {
    busy = false;
    $("app").classList.remove("busy");
    if (pendingPause) {
      pendingPause = false;
      playing = false;
      cmd("pause");
    } else {
      schedule();
      if (remoteVersion > version) watch();
    }
  }
}
const mapViews = {},
  bounds = [
    [-64, 0],
    [0, 64],
  ],
  geoBounds = [
    [-72, -8],
    [8, 72],
  ];
function makeMap(id) {
  const el = $(id + "-canvas"),
    main = id === "sim";
  const map = L.map(el, {
    crs: L.CRS.Simple,
    zoomControl: false,
    attributionControl: false,
    zoomSnap: 0.01,
    maxZoom: 8,
    scrollWheelZoom: false,
    maxBounds: geoBounds,
    maxBoundsViscosity: 1,
    dragging: !main,
  });
  L.control.attribution({ prefix: false }).addTo(map);
  L.imageOverlay("ooty.webp", geoBounds, {
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
  }).addTo(map);
  function fit() {
    if (!el.clientWidth) return;
    map.invalidateSize();
    map.setMinZoom(0);
    map.fitBounds(bounds, { animate: false });
    map.setMinZoom(map.getZoom());
  }
  fit();
  new ResizeObserver(fit).observe(el);
  if (!main) L.control.zoom({ position: "topleft" }).addTo(map);
  const overlay = L.layerGroup().addTo(map);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const bitmap = L.imageOverlay("", bounds, { interactive: false });
  const view = (mapViews[id] = { map, overlay, canvas, bitmap, fit });
  if (main)
    map.on("click", (e) => {
      const x = Math.floor(e.latlng.lng),
        y = Math.floor(-e.latlng.lat);
      if (x < 0 || y < 0 || x >= 64 || y >= 64) return;
      chosen = y * 64 + x;
      inspect();
      draw("sim");
    });
  return view;
}
const indexOf = {
  elevation: 0,
  slope: 1,
  fuel: 2,
  moisture: 3,
  vulnerability: 4,
};
const scales = [
  ["#eaeae3", "#8daa91", "#285943"],
  ["#f5f5f0", "#d9a441", "#202522"],
  ["#f5f5f0", "#d9a441", "#d9533f"],
  ["#d9533f", "#8daa91", "#285943"],
  ["#8daa91", "#d9a441", "#d9533f"],
];
let ranges = [];
function ramp(t, n) {
  const pair = scales[n],
    i = t > 0.5 ? 1 : 0,
    q = t * 2 - i;
  return (
    "rgb(" +
    [1, 3, 5]
      .map((k) =>
        Math.round(
          parseInt(pair[i].slice(k, k + 2), 16) * (1 - q) +
            parseInt(pair[i + 1].slice(k, k + 2), 16) * q,
        ),
      )
      .join(",") +
    ")"
  );
}
function lonlat(x, y) {
  let lon = 0,
    lat = 0;
  terrain.geo.corners.forEach(([a, b], i) => {
    let w = (i % 2 ? x / 64 : 1 - x / 64) * (i >= 2 ? y / 64 : 1 - y / 64);
    lon += w * a;
    lat += w * b;
  });
  return [lon, lat];
}
function outlook(f = frame()) {
  return f.outlook ?? run.frames[f.planAt]?.outlook;
}
function heat() {
  return ["outlook", "corridors"].includes($("sim-layer-select").value);
}
const emberLayer = () => $("sim-layer-select").value === "embers";
const percent = (n) => (100 * n) / trials + "%";
const emberColor = (n) =>
  n >= trials * 0.2 ? "#713981" : n >= trials * 0.05 ? "#e18417" : "#f8d052";
let cachedEmbers;
function emberField() {
  const f = frame();
  const weather = { ...run.c, ...(f.wind ?? run.original) };
  const key = [
    f.t,
    weather.speed,
    weather.bearing,
    weather.humidity,
    weather.seed,
    f.grid,
  ].join("/");
  if (cachedEmbers?.key !== key)
    cachedEmbers = {
      key,
      weather,
      ...emberForecast(f, weather, terrain.cells),
    };
  return cachedEmbers;
}
function focusEmber() {
  const { peak } = emberField();
  if (peak < 0) return;
  chosen = peak;
  const map = mapViews.sim?.map;
  if (map && !map.getBounds().contains(at(peak))) map.panTo(at(peak));
}
function showEmbers() {
  const active = emberLayer();
  $("ember-toggle").setAttribute("aria-pressed", String(active));
  show("ember-key", active);
  text(
    "explain-title",
    active ? "Spread from nearby flames" : "Why this spread score?",
  );
  if (!active) return;
  const { weather, peak, landing } = emberField();
  const f = frame(),
    count = f.spots?.length || 0;
  text(
    "ember-wind",
    weather.speed
      ? weather.speed + " m/s toward " + compass(weather.bearing)
      : "Calm wind",
  );
  show("ember-peak", peak >= 0);
  if (peak >= 0)
    text(
      "ember-peak",
      "Highest landing chance · " + fmt(peak) + " · " + percent(landing[peak]),
    );
  const note = !f.grid.includes("1")
    ? "No burning squares are releasing embers."
    : !weather.speed
      ? "There is no wind to carry embers downwind."
      : peak < 0
        ? "No long-range landings on unburned ground inside the map in these trials."
        : "Select a coloured square to compare landing and ignition. A dashed line traces one possible flight.";
  text("ember-note", note);
  text(
    "legend",
    (run.c.spotting
      ? "Spot fires enabled. " +
        (count ? count + " new this step, outlined in white. " : "")
      : "Preview only. To include spot fires, tick the ember option above and apply a new scenario. ") +
      trials +
      " trials over the next 10 simulated minutes. These estimates are for training only.",
  );
}
function windUpdate(speed, bearing) {
  if (step !== live() || run.empty || step === 18 || busy) return;
  if (
    !Number.isFinite(speed) ||
    !Number.isInteger(bearing) ||
    speed < 0 ||
    speed > 25 ||
    bearing < 0 ||
    bearing >= 360
  )
    return toast("Use 0–25 m/s and a direction from 0° to 359°.");
  if (speed === run.c.speed && bearing === run.c.bearing) return;
  cmd("wind", { speed, bearing });
}
function followWind() {
  if (
    !$("track-wind").checked ||
    $("use-weather").disabled ||
    !weather ||
    document.hidden
  )
    return;
  windUpdate(+weather.speed.toFixed(2), Math.round(weather.bearing) % 360);
}
function draw(id) {
  const main = id === "sim",
    ev = id === "evac",
    tr = id === "terrain",
    op = id === "opt",
    compare = id.startsWith("eval");
  const v = mapViews[id] || makeMap(id),
    o = v.overlay;
  o.clearLayers();
  const f = frame(),
    g = compare
      ? run.comparison[id === "eval-baseline" ? "base" : "opt"].grid
      : f.grid;
  const ctx = v.canvas.getContext("2d"),
    name = tr ? layer : main ? $("sim-layer-select").value : "fire",
    n = indexOf[name === "terrain" ? "elevation" : name];
  const projection = outlook(f);
  const ahead = (main && heat()) || (op && run.adaptive);
  const embers = main && emberLayer() ? emberField() : null;
  const corridor = op || name === "corridors";
  ctx.clearRect(0, 0, 1024, 1024);
  for (let i = 0; i < 4096; i++) {
    const x = col(i) * 16,
      y = row(i) * 16,
      s = +g[i];
    if (n != null) {
      const [lo, hi] = ranges[n];
      ctx.globalAlpha = name === "terrain" ? 0.38 : 0.69;
      ctx.fillStyle = ramp((terrain.cells[i][n] - lo) / (hi - lo || 1), n);
      ctx.fillRect(x, y, 16, 16);
    }
    if (!tr && (!ev || enabled("toggle-fire-risk"))) {
      if (embers) {
        const hits = embers.landing[i];
        if (hits && !s) {
          ctx.globalAlpha = 0.68 + 0.3 * Math.sqrt(hits / trials);
          ctx.fillStyle = emberColor(hits);
          ctx.fillRect(x, y, 16, 16);
        }
      } else if (ahead) {
        const pct = projection?.counts[i]?.[corridor ? 1 : 0] || 0;
        if (pct > 0 && !s) {
          ctx.globalAlpha = 0.28 + 0.62 * Math.sqrt(pct / 100);
          ctx.fillStyle =
            pct >= 60 ? "#773e85" : pct >= 25 ? "#db7a0a" : "#f4cb58";
          ctx.fillRect(x, y, 16, 16);
        }
      } else if (
        ((main && enabled("layer-prob-toggle")) || op || ev) &&
        f.risk[i] != null
      ) {
        ctx.globalAlpha = 0.83;
        ctx.fillStyle =
          f.risk[i] >=
          terrain.meta.operating_thresholds.validation_tuned_threshold
            ? "#c87704"
            : f.risk[i] >= 0.25
              ? "#f4bc46"
              : "#fff1aa";
        ctx.fillRect(x, y, 16, 16);
      }
      if (s) {
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = colors[s];
        ctx.fillRect(x, y, 16, 16);
      }
    }
  }
  ctx.globalAlpha = 1;
  if (main && enabled("map-toggle-grid")) {
    ctx.strokeStyle = "#16332d32";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k <= 1024; k += 16) {
      ctx.moveTo(k, 0);
      ctx.lineTo(k, 1024);
      ctx.moveTo(0, k);
      ctx.lineTo(1024, k);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = "#285943aa";
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 1024, 1024);
  if (embers) {
    ctx.save();
    ctx.strokeStyle = "#fff";
    for (const [, j] of f.spots || [])
      ctx.strokeRect(col(j) * 16 + 2, row(j) * 16 + 2, 12, 12);
    const source = embers.source[chosen];
    if (source >= 0) {
      ctx.beginPath();
      ctx.setLineDash([7, 5]);
      ctx.moveTo(col(source) * 16 + 8, row(source) * 16 + 8);
      ctx.lineTo(col(chosen) * 16 + 8, row(chosen) * 16 + 8);
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = "#422149";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }
  if (main) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#151715";
    ctx.strokeRect(col(chosen) * 16, row(chosen) * 16, 16, 16);
  }
  v.bitmap.setUrl(v.canvas.toDataURL());
  if (!v.map.hasLayer(v.bitmap)) v.bitmap.addTo(v.map);
  const marker = (coords, klass, icon, size, tip) => {
    const m = L.marker(coords, {
      interactive: !!tip,
      keyboard: !!tip,
      icon: L.divIcon({ className: klass, html: icon, iconSize: size }),
    }).addTo(o);
    if (tip) m.bindTooltip(tip);
    return m;
  };
  for (const [x, y, t] of terrain.geo.labels)
    if (
      x > 2 &&
      x < 62 &&
      y >= 1 &&
      y < 63 &&
      (main || t === "Ooty" || t === "Fernhill" || t === "Kandal")
    )
      marker(
        [-y, x],
        "place" + (t === "Ooty" ? " town" : ""),
        esc(t),
        [96, 18],
      );
  if (main || id === "agent" || op) {
    if (!main || enabled("layer-agents-toggle"))
      for (const u of f.units) {
        if (!main && u.track.length > 1)
          L.polyline(u.track.map(at), {
            color: "#155247",
            weight: 2,
            interactive: false,
          }).addTo(o);
        if (!main && u.target != null)
          L.polyline([at(u.pos), at(u.target)], {
            color: "#243f44",
            dashArray: "4 4",
            weight: 2,
            interactive: false,
          }).addTo(o);
        if (u.target != null && u.plan && (main || op)) {
          marker(
            at(u.target),
            "plan-site",
            '<span class="material-symbols-outlined">shield</span>',
            [19, 19],
            crew(u.id) + " · " + esc(u.plan.why),
          ).on("click", () => jump(u.target));
        }
        marker(
          at(u.pos),
          "truck",
          '<span class="material-symbols-outlined">fire_truck</span>',
          [25, 25],
          crew(u.id) + " · " + statusLabel(u.status),
        ).on("click", () => jump(u.pos));
      }
    if (main && g.includes("1")) {
      let i = g[run.c.origin] === "1" ? run.c.origin : g.indexOf("1");
      marker(
        at(i),
        "blaze",
        '<span class="material-symbols-outlined">local_fire_department</span>',
        [25, 25],
        "Simulated fire · " + fmt(i),
      ).on("click", () => jump(i));
    }
  }
  if (ev)
    routes.forEach((r, i) => {
      const ll = r.points.map(([x, y]) => [-y, x]);
      L.polyline(ll, {
        weight: i === routeId ? 5 : 3,
        color: ["#207155", "#c87b0b", "#c9392b"][r.level],
        opacity: i === routeId ? 1 : 0.72,
      })
        .addTo(o)
        .on("click", () => {
          routeId = i;
          evacuation();
        });
      if (enabled("toggle-shelters"))
        marker(
          ll.at(-1),
          "endpoint",
          String(i + 1),
          [23, 23],
          r.title + " · training endpoint",
        );
    });
  if (main)
    for (const [lon, lat, time] of satpoints) {
      const a = lonlat(0, 0),
        b = lonlat(64, 0),
        c = lonlat(0, 64),
        u = b[0] - a[0],
        w = b[1] - a[1],
        h = c[1] - a[1],
        k = c[0] - a[0],
        det = u * h - w * k;
      const x = (64 * ((lon - a[0]) * h - (lat - a[1]) * k)) / det,
        y = (64 * ((lat - a[1]) * u - (lon - a[0]) * w)) / det;
      L.circleMarker([-y, x], {
        color: "#6924b4",
        fillColor: "#ead4ff",
        fillOpacity: 0.9,
        radius: 7,
      })
        .bindTooltip("Satellite heat signal · " + esc(time))
        .addTo(o);
    }
}
function jump(i) {
  chosen = i;
  $("simulation").scrollIntoView();
  if (!mapViews.sim.map.getBounds().contains(at(i)))
    mapViews.sim.map.panTo(at(i));
  inspect();
  draw("sim");
}
const showInsights = mountInsights({
  api,
  compass,
  riskLabel,
  select: (cell) => {
    chosen = cell;
    if (!mapViews.sim.map.getBounds().contains(at(cell)))
      mapViews.sim.map.panTo(at(cell));
    inspect();
    draw("sim");
  },
});
function inspect() {
  const i = chosen,
    [e, s, fu, m, v] = terrain.cells[i],
    f = frame(),
    p = f.risk[i],
    state = +f.grid[i];
  for (const [k, val] of Object.entries({
    "cell-id": "Near " + nearCell(i),
    "state-badge": labels[state],
    coords: fmt(i),
    elev: e.toFixed(1) + " m",
    slope: s.toFixed(1) + "°",
    fuel: Math.round(fu * 100) + " / 100",
    moisture: Math.round(m * 100) + "%",
    vuln: vulnerability(v),
    prob: riskLabel(p),
  }))
    text("inspector-" + k, val);
  text(
    "why",
    state === 1
      ? "This spot is already burning. Select unburned ground next to it to check spread risk."
      : state === 2
        ? "This ground has already burned."
        : state === 3
          ? "Crews built a firebreak here."
          : !fu
            ? "No vegetation is available to burn here."
            : p == null
              ? "No burning neighbour is next to this spot."
              : riskLabel(p) +
                " risk of spread from a nearby fire in this simulation.",
  );
  $("inspector-prob").previousElementSibling.textContent = heat()
    ? $("sim-layer-select").value === "corridors"
      ? "Spread through"
      : "Reached by fire"
    : "Fire Spread Risk";
  if (heat() && state === 0) {
    const projection = outlook(f);
    const [reach, carry, paths] = projection?.counts[i] || [0, 0, 0];
    text(
      "why",
      projection
        ? "At " +
            elapsed(projection.at) +
            ", " +
            reach +
            " of 100 runs reached this square within two hours. In " +
            carry +
            " runs the fire continued through it, feeding " +
            paths +
            " downstream paths in total."
        : "No forecast saved for this step. Return to the latest step and refresh the forecast.",
    );
  }
  $("inspector-prob-bar").style.background =
    p >= 0.5727 ? "#d9533f" : p >= 0.25 ? "#d9a441" : "#8daa91";
  $("inspector-prob-bar").style.width = (p || 0) * 100 + "%";
  if (heat()) {
    const display = outlook(f);
    const value =
      display && state === 0
        ? display.counts[i]?.[
            $("sim-layer-select").value === "corridors" ? 1 : 0
          ] || 0
        : null;
    text("inspector-prob", value == null ? "—" : value + "/100");
    $("inspector-prob-bar").style.width = (value || 0) + "%";
    $("inspector-prob-bar").style.background =
      value >= 60 ? "#c690db" : value >= 25 ? "#fb923c" : "#f4cb58";
  }
  show("ember-ignition", emberLayer());
  if (emberLayer()) {
    const { landing, ignition, source } = emberField();
    const hits = landing[i],
      starts = ignition[i],
      from = source[i];
    $("inspector-prob").previousElementSibling.textContent = "Ember landing";
    text("inspector-prob", percent(hits));
    $("inspector-prob-bar").style.width = percent(hits);
    $("inspector-prob-bar").style.background =
      hits >= trials * 0.2 ? "#dda6ef" : emberColor(hits);
    text("ember-ignition", "Spot fire chance · " + percent(starts));
    text(
      "ember-mobile",
      fmt(i) +
        " · Landing " +
        percent(hits) +
        " · Spot fire " +
        percent(starts) +
        " ↓",
    );
    const jump = f.spots?.find(([, target]) => target === i);
    const detail = jump
      ? "A spot fire started here this step from " +
        fmt(jump[0]) +
        ", " +
        meters(distance(jump[0], i)) +
        " away."
      : state === 3
        ? "A firebreak blocks ignition here. Embers can fly over it."
        : state
          ? "This square cannot ignite again."
          : !fu
            ? "There is no fuel to ignite here."
            : from < 0
              ? "No long-range landings were sampled here."
              : "One possible flight covers " +
                meters(distance(from, i)) +
                " from " +
                fmt(from) +
                ".";
    text(
      "why",
      "In " +
        trials +
        " trials, embers landed here in " +
        hits +
        " and started a fire in " +
        starts +
        ". " +
        detail,
    );
  }
  $("inspector-state-badge").style.cssText =
    "background:" + colors[state] + ";color:" + (state ? "white" : "#171717");
  text(
    "coords",
    rc(i) +
      " · " +
      lonlat(col(i) + 0.5, row(i) + 0.5)
        .reverse()
        .map((n) => n.toFixed(5) + "°")
        .join(", "),
  );
  $("star").setAttribute("aria-pressed", !!run.saved?.includes(i));
  $("saved").innerHTML = (run.saved || [])
    .map(
      (i) => '<button class="link" data-id="' + i + '">' + fmt(i) + "</button>",
    )
    .join("");
  $("ignite").disabled = fu <= 0;
  showInsights(f, i, f.wind ?? run.original ?? run.c);
}
function fill(sel, vals) {
  all(sel).forEach((x, i) => (x.textContent = vals[i] ?? "—"));
}
function staticInfo() {
  const x = terrain.cells,
    mean = (k) => (x.reduce((a, v) => a + v[k], 0) / 4096).toFixed(k ? 2 : 0);
  ranges = scales.map((_, i) => [
    Math.min(...x.map((t) => t[i])),
    Math.max(...x.map((t) => t[i])),
  ]);
  const categories = [0, 0, 0, 0];
  x.forEach(
    (t) =>
      categories[t[4] < 0.42 ? 0 : t[4] < 0.58 ? 1 : t[4] < 0.72 ? 2 : 3]++,
  );
  fill("#terrain article p", [
    ...ranges[0].map((v) => Math.round(v) + " m"),
    mean(0) + " m",
    Math.round(mean(2) * 100) + " / 100",
    Math.round(mean(3) * 100) + "%",
    (categories[2] + categories[3]).toLocaleString() + " ha",
  ]);
  fill("#predictive div.text-mono-md.tabular-nums", categories);
  terrainLayer();
}
function terrainLayer() {
  const n = indexOf[layer],
    unit = [" m", "°", "", "", ""][n];
  text(
    "terrain-layer-title",
    [
      "Height above sea level",
      "Terrain Slope",
      "Vegetation Density",
      "Fuel moisture",
      "Terrain vulnerability",
    ][n],
  );
  ranges[n].forEach((x, k) =>
    text(
      "terrain-legend-" + (k ? "max" : "min"),
      n === 4
        ? vulnerability(x)
        : n === 3
          ? Math.round(100 * x) + "%"
          : n === 2
            ? Math.round(100 * x) + " / 100"
            : Math.round(x) + unit,
    ),
  );
  $("terrain-legend-bar").style.background =
    "linear-gradient(90deg," + scales[n].join(",") + ")";
  draw("terrain");
}
function table(id, rows, click, sel) {
  const t = $(id);
  t.innerHTML =
    rows
      .map(
        ([key, ...cols]) =>
          "<tr " +
          (click ? 'tabindex="0" data-key="' + esc(key) + '"' : "") +
          ' class="' +
          (sel === key ? "chosen" : "") +
          '">' +
          cols.map((c) => "<td>" + esc(c) + "</td>").join("") +
          "</tr>",
      )
      .join("") ||
    '<tr><td colspan="8">No matching records for this step.</td></tr>';
  if (click)
    [...t.rows].forEach((tr, i) => {
      if (!rows[i]) return;
      tr.onclick = () => click(rows[i][0]);
      tr.onkeydown = (e) => {
        if (e.key === "Enter") tr.click();
      };
    });
}
function select(id, items) {
  let s = $(id),
    v = s.value;
  s.replaceChildren(...items.map(([k, t]) => new Option(t, k)));
  if (items.some(([k]) => String(k) === v)) s.value = v;
}
function operations() {
  const f = frame(),
    u = f.units,
    assigned = u.filter((x) => x.target != null),
    ready = u.filter((x) => x.status === "AVAILABLE"),
    working = u.length - ready.length;
  text("kpi-units", ready.length + " of " + u.length);
  $("kpi-units").nextElementSibling.textContent = working
    ? assigned.length +
      " travelling · " +
      u.filter((x) => x.cool).length +
      " resting · " +
      u.filter((x) => x.status === "CONTAINING").length +
      " at firebreaks."
    : "All crews are available.";
  text(
    "allocation",
    (run.auto
      ? "Automatic assignments are on. "
      : "Automatic assignments are off. ") +
      (assigned.length
        ? assigned.length +
          " of " +
          u.length +
          (assigned.length === 1
            ? " crews is heading to a firebreak site."
            : " crews are heading to firebreak sites.")
        : Object.keys(f.risk).length
          ? run.auto
            ? "Ready crews get assignments at the next step."
            : "Select a crew strategy to begin."
          : "There are no exposed locations to assign."),
  );
  const plan = outlook(f);
  const impact = plan?.impact;
  if (run.adaptive)
    text(
      "allocation",
      "Adaptive crews · " +
        (plan?.reason || "Forecast pending") +
        " at " +
        elapsed(plan?.at ?? step) +
        ". Plans refresh every 30 simulated minutes and after wind changes.",
    );
  text(
    "benefit",
    run.adaptive && impact
      ? "At that review, the proposed line reduced spread in " +
          impact.better +
          " of 100 paired runs. On average, " +
          Math.abs(impact.difference) +
          " ha " +
          (impact.difference < 0 ? "more" : "less") +
          " burned over two hours, assuming on-time arrivals."
      : "",
  );
  for (const option of $("unit-filter-select").options)
    if (option.value !== "ALL") option.text = crew(option.value);
  const stats = [
    u.length,
    working,
    ready.length,
    Object.keys(f.risk).length,
    assigned.length,
    Math.round((working / u.length) * 100) + "%",
  ];
  [
    "total-units",
    "deployed-units",
    "available-units",
    "priority-cells",
    "assigned-targets",
    "utilization",
  ].forEach((k, i) => text("opt-" + k, stats[i]));
  table(
    "agent-table-body",
    u
      .filter((x) => aFilter === "ALL" || x.status === aFilter)
      .map((x) => [
        x.pos,
        crew(x.id),
        fmt(x.pos),
        x.target == null ? "None" : fmt(x.target),
        statusLabel(x.status),
        meters(x.travel),
        x.cap + "% / " + x.cool * 10 + " min",
        x.cool
          ? "Recover"
          : x.target != null
            ? x.plan
              ? x.plan.why +
                " Arrival estimate at dispatch: " +
                x.plan.eta * 10 +
                " min."
              : x.manual
                ? "Manual firebreak assignment"
                : "Protect the fire edge · " +
                  riskLabel(f.risk[x.target]) +
                  " risk"
            : x.status === "CONTAINING"
              ? "Firebreak complete"
              : "Stand by",
      ]),
    jump,
  );
  table(
    "opt-table-body",
    assigned.map((x) => [
      x.target,
      fmt(x.target),
      crew(x.id),
      x.plan
        ? x.plan.priority + " / 100"
        : Math.round(
            100 * (0.65 * f.risk[x.target] + 0.35 * terrain.cells[x.target][4]),
          ) + " / 100",
      meters(distance(x.pos, x.target)),
      statusLabel(x.status),
    ]),
    jump,
  );
  text("kpi-active-dispatches", assigned.length);
  text(
    "kpi-response-time",
    assigned.length
      ? Math.round(
          assigned.reduce((a, x) => a + distance(x.pos, x.target), 0) /
            assigned.length,
        ) + " m"
      : "—",
  );
  select(
    "unit",
    u.filter((x) => !x.cool).map((x) => [x.id, crew(x.id)]),
  );
  select(
    "target",
    Object.keys(f.risk)
      .filter((i) => !assigned.some((x) => x.target === +i))
      .sort((a, b) => f.risk[b] - f.risk[a])
      .map((i) => [i, fmt(i) + " · " + riskLabel(f.risk[i]) + " risk"]),
  );
  const command = me.role === "command";
  $("btn-sim-dispatch").disabled =
    !command ||
    !$("target").value ||
    !$("unit").value ||
    step !== live() ||
    playing;
  $("btn-send-alert").disabled = !command || step !== live() || run.empty;
  text(
    "permissions",
    command
      ? playing
        ? "Pause before manual dispatch."
        : step !== live()
          ? "Return to the latest step to dispatch."
          : !$("target").value
            ? "No unassigned targets."
            : "Choose a crew and a site, then issue dispatch."
      : "Command access is required for manual dispatch and alert creation.",
  );
  events();
}
function events() {
  const events = run.events.filter((e) => e.t <= step).reverse(),
    unit = $("unit-filter-select").value;
  const filtered = events.filter(
    (e) =>
      (eFilter === "ALL" || e.type === eFilter) &&
      (unit === "ALL" || e.unit === unit),
  );
  const ev = filtered.find((x) => x.id === eventId) || filtered[0];
  selectedEventId = ev?.id;
  if (eventId !== selectedEventId) eventId = undefined;
  text("kpi-unack-alerts", events.filter((e) => !e.ack).length);
  text(
    "kpi-confirmations",
    events.filter((e) => e.type === "CONTAINED").length,
  );
  table(
    "dispatch-table-body",
    filtered.map((e) => [
      e.id,
      elapsed(e.t),
      "#" + e.id,
      crew(e.unit),
      statusLabel(e.type),
      fmt(e.target),
      explainEvent(e),
      e.ack ? "Reviewed" : "Pending",
    ]),
    (i) => {
      eventId = i;
      eventsRender();
    },
    ev?.id,
  );
  function eventsRender() {
    operations();
  }
  const vals = {
    "event-id": ev ? "Update #" + ev.id : "No event",
    "type-badge": statusLabel(ev?.type),
    timestamp: ev ? elapsed(ev.t) + " into the run" : "—",
    rationale: explainEvent(ev),
    unit: crew(ev?.unit),
    target: ev ? fmt(ev.target) : "—",
    travel: ev ? ev.travel + " m" : "—",
    capacity: ev ? ev.cap + "%" : "—",
    "ack-label": ev ? (ev.ack ? "Reviewed" : "Pending") : "—",
  };
  for (const [k, v] of Object.entries(vals)) text("insp-" + k, v);
  $("btn-ack-single").disabled = !ev || ev.ack;
  $("btn-ack-all").disabled = !events.some((e) => !e.ack) || step !== live();
}
function evacuation() {
  const f = frame(),
    hot = [],
    zones = new Set();
  for (let i = 0; i < 4096; i++)
    if ("12".includes(f.grid[i])) {
      hot.push([col(i), row(i)]);
      zones.add((col(i) >= 32) * 2 + (row(i) >= 32));
    }
  routes = terrain.geo.routes.map(([title, points]) => {
    let clear = Infinity,
      length = 0;
    for (let k = 1; k < points.length; k++) {
      const [x, y] = points[k - 1],
        [a, b] = points[k],
        d = Math.hypot(x - a, y - b);
      length += 100 * d;
      const ticks = Math.ceil(d * 5);
      for (let j = 0; j <= ticks; j++) {
        const u = x + ((a - x) * j) / (ticks || 1),
          v = y + ((b - y) * j) / (ticks || 1);
        for (const [i, l] of hot) {
          const dx = Math.max(0, i - u, u - i - 1),
            dy = Math.max(0, l - v, v - l - 1);
          clear = Math.min(clear, dx * dx + dy * dy);
        }
      }
    }
    clear = Math.max(0, 100 * Math.sqrt(clear) - 10);
    return {
      title,
      points,
      length,
      clear,
      level: clear <= 0 ? 2 : clear <= 300 ? 1 : 0,
    };
  });
  const status = ["Beyond 300 m", "Within 300 m", "At fire edge"];
  fill("#evacuation-overview article p.text-headline-lg", [
    zones.size,
    routes.filter((r) => !r.level).length + " / 5",
    "Unknown",
    "Unknown",
  ]);
  table(
    "route-table-body",
    routes.map((r, i) => [
      i,
      i + 1 + " · " + r.title,
      status[r.level],
      r.level === 2 ? "—" : Math.ceil(r.length / 500) + " min",
      (r.length / 1000).toFixed(1) + " km",
    ]),
    (i) => {
      routeId = i;
      evacuation();
    },
    routeId,
  );
  const rt = routes[routeId];
  text("adv-route-name", rt.title);
  text("adv-status-badge", status[rt.level]);
  $("adv-status-badge").style.background = ["#d2e8da", "#ffda89", "#ffc6ba"][
    rt.level
  ];
  text(
    "adv-clearance",
    Number.isFinite(rt.clear) ? Math.floor(rt.clear) + " m" : "—",
  );
  text("adv-shelter", "Near " + nearest(...rt.points.at(-1)));
  text(
    "adv-description",
    [
      "Beyond the 300 m simulation buffer.",
      "Near the simulated fire footprint.",
      "Touches or passes within 10 m of simulated fire or burned ground.",
    ][rt.level] +
      " Training only. ETA assumes 30 km/h. No route is certified safe.",
  );
  const alerts = run.alerts.filter((a) => a.t <= step);
  text("alert-count-badge", alerts.length + " saved");
  $("public-alert-feed").innerHTML =
    alerts
      .map(
        (a) =>
          "<article><b>" +
          esc(a.tier) +
          " · " +
          esc(a.zone) +
          "</b><p>" +
          esc(a.text) +
          "</p><small>T+" +
          a.t * 10 +
          " min · Drill only · " +
          esc(a.channels) +
          "</small></article>",
      )
      .join("") || "<p>No alerts saved in this scenario.</p>";
  draw("evac");
}
let lastComparison;
function evaluation() {
  const c = run.comparison;
  show("eval-empty-state", !c);
  $("eval-populated-view").style.display = c ? "flex" : "none";
  text(
    "past",
    run.history?.length
      ? "Earlier comparisons in export · " + run.history.length
      : "",
  );
  if (!c) {
    text(
      "outcome",
      "Compare the same fire with and without automatic crew assignments.",
    );
    lastComparison = null;
    return;
  }
  if (lastComparison === JSON.stringify(c)) return;
  lastComparison = JSON.stringify(c);
  const a = c.base.area.at(-1),
    b = c.opt.area.at(-1),
    sign = (n) => (n > 0 ? "+" + n : String(n)),
    time = (x) => (x == null ? "Still burning" : elapsed(x));
  text(
    "outcome",
    "After three simulated hours, " +
      (a === b
        ? "both runs affected " + a + " hectares."
        : "the fire affected " +
          Math.abs(a - b) +
          " " +
          (b < a ? "fewer" : "more") +
          " hectares with crews (" +
          b +
          " ha versus " +
          a +
          " ha)."),
  );
  if (c.adaptive) {
    text(
      "outcome",
      "After three simulated hours, the fire reached " +
        a +
        " ha without crews, " +
        c.standardArea +
        " ha with perimeter crews and " +
        b +
        " ha with adaptive crews. " +
        (c.standardArea === b
          ? "Both strategies tied."
          : "Adaptive crews saw " +
            Math.abs(c.standardArea - b) +
            " ha " +
            (b < c.standardArea ? "less" : "more") +
            " affected than perimeter crews.") +
        " All three runs used the same wind history and repeat code.",
    );
  }
  const values = [
    ["Area affected", a + " ha", b + " ha", sign(b - a) + " ha"],
    [
      "Share of map affected",
      ((100 * a) / 4096).toFixed(2) + "%",
      ((100 * b) / 4096).toFixed(2) + "%",
      sign(+(((b - a) * 100) / 4096).toFixed(2)) + " pts",
    ],
    [
      "Fire stopped after",
      time(c.base.time),
      time(c.opt.time),
      c.base.time && c.opt.time
        ? sign((c.opt.time - c.base.time) * 10) + " min"
        : "—",
    ],
    ["Crews used", 0, c.used, c.used + " / 6"],
    ["Travel distance", "0 m", meters(c.distance), meters(c.distance)],
    ["Firebreaks built", 0, c.actions, c.actions],
    [
      "Change in area",
      "—",
      "—",
      (Math.abs(1 - b / a) * 100).toFixed(1) +
        "%" +
        (b < a ? " less" : b > a ? " more" : ""),
    ],
  ];
  document.querySelector("#evaluation tbody").innerHTML = values
    .map(
      (row) => "<tr>" + row.map((x) => "<td>" + x + "</td>").join("") + "</tr>",
    )
    .join("");
  const hi = Math.max(a, b, 1),
    line = (v, color) =>
      '<polyline fill="none" stroke="' +
      color +
      '" stroke-width="3" points="' +
      v.map((n, i) => [40 + i * 19, 145 - (n / hi) * 120].join(",")).join(" ") +
      '"/>';
  $("charts").innerHTML =
    '<article><b>Affected area · hectares</b><svg viewBox="0 0 400 175" aria-label="Affected area from 0 to 180 minutes"><path d="M40 25V145H382" fill="none" stroke="#555"/><text x="0" y="28">' +
    hi +
    '</text><text x="22" y="165">0</text><text x="314" y="165">180 min</text>' +
    line(c.base.area, "#d9533f") +
    line(c.opt.area, "#285943") +
    "</svg></article><article><b>Final impact · automatic allocation</b>" +
    [a, b]
      .map(
        (v, i) =>
          "<p>" +
          (i ? "Optimized" : "Baseline") +
          " · " +
          v +
          ' ha</p><div style="height:13px;background:' +
          (i ? "#285943" : "#d9533f") +
          ";width:" +
          (100 * v) / hi +
          '%"></div>',
      )
      .join("") +
    '<p class="small">Both runs use the same conditions. Only automatic crew assignments count.</p></article>';
  draw("eval-baseline");
  draw("eval-optimized");
}
const scenarioFields = ["origin", "speed", "bearing", "humidity", "seed"];
function configure() {
  for (const k of scenarioFields) $(k).value = run.c[k];
  $("spotting").checked = !!run.c.spotting;
  text(
    "summary",
    "Current scenario · Near " +
      nearCell(run.c.origin) +
      " · " +
      (run.c.speed
        ? (run.c.speed * 3.6).toFixed(1) +
          " km/h toward " +
          compass(run.c.bearing)
        : "Calm wind") +
      " · Humidity " +
      run.c.humidity +
      "%" +
      (run.c.spotting ? " · Spot fires enabled" : ""),
  );
}
function render() {
  const f = frame(),
    counts = [0, 0, 0, 0];
  for (const s of f.grid) counts[s]++;
  const area = counts[1] + counts[2],
    boundary = new Set();
  for (let i = 0; i < 4096; i++)
    if (f.grid[i] === "1")
      for (const d of [-65, -64, -63, -1, 1, 63, 64, 65]) {
        const j = i + d;
        if (Math.abs(col(j) - col(i)) <= 1 && f.grid[j] === "3")
          boundary.add(j);
      }
  const pct = !counts[1]
    ? area
      ? 100
      : 0
    : (100 * boundary.size) /
      Math.max(1, boundary.size + Object.keys(f.risk).length);
  text("kpi-burned-area", area + " ha");
  brief();
  text("kpi-active-fire", counts[1] + " ha");
  $("kpi-active-fire").nextElementSibling.textContent = counts[1]
    ? "Burning in the simulation now."
    : "No simulated fire is burning.";
  $("kpi-burned-area").nextElementSibling.textContent =
    counts[2] + " ha burned · " + counts[1] + " ha burning.";
  $("kpi-containment").nextElementSibling.textContent = counts[1]
    ? boundary.size +
      (boundary.size === 1 ? " firebreak" : " firebreaks") +
      " along the fire edge."
    : area
      ? "No active fire remains."
      : "No active fire edge.";

  text(
    "kpi-containment",
    counts[1] ? Math.round(pct) + "%" : area ? "Fire out" : "—",
  );
  text("sim-step-val", step);
  text("sim-time-val", elapsed(step));
  $("sim-timeline-slider").max = 18;
  $("sim-timeline-slider").value = step;
  ["burning", "burned", "contained"].forEach((k, i) =>
    text("count-" + k, counts[i + 1]),
  );
  const st = playbackLabel();
  fill("#system .bg-dark-panel p", [
    st,
    "4,096 cells",
    "Ready",
    f.units.filter((x) => x.status === "AVAILABLE").length + " available",
  ]);
  $("btn-sim-start").disabled = playing || run.empty || step === 18;
  $("btn-sim-resume").disabled = playing || run.empty || !step || step === 18;
  $("btn-sim-pause").disabled = !playing;
  $("btn-sim-step").disabled = playing || step === 18 || run.empty;
  for (const id of ["btn-opt-run", "btn-opt-recalc", "btn-opt-reset"])
    $(id).disabled = step !== live() || run.empty || step === 18;
  $("btn-toggle-eval-data").disabled = !!run.empty;
  const probs = Object.values(f.risk),
    hist = [0, 0, 0];
  probs.forEach(
    (p) =>
      hist[
        p < 0.25
          ? 0
          : p < terrain.meta.operating_thresholds.validation_tuned_threshold
            ? 1
            : 2
      ]++,
  );
  const highest = Object.keys(f.risk).sort((a, b) => f.risk[b] - f.risk[a])[0];
  fill("#predictive p.tabular-nums", [
    probs.length + " ha",
    hist[2] + " ha",
    hist[1] + " ha",
    hist[0] + " ha",
    riskLabel(f.risk[highest]),
  ]);
  text(
    "forecast",
    highest == null
      ? "No neighbouring ground is currently exposed to simulated spread."
      : "The highest spread risk is near " +
          nearCell(+highest) +
          " (" +
          fmt(+highest) +
          "). " +
          hist[2] +
          " of " +
          probs.length +
          (probs.length === 1
            ? " exposed hectare is in the high-risk group."
            : " exposed hectares are in the high-risk group."),
  );

  all("#predictive article:last-child .h-3").forEach((bar, i) => {
    const val = Math.round((100 * hist[i]) / (probs.length || 1)) + "%";
    bar.firstElementChild.style.width = val;
    bar.nextElementSibling.textContent = val;
  });
  text(
    "legend",
    st +
      " · " +
      elapsed(step) +
      " simulated. " +
      (enabled("layer-prob-toggle")
        ? "Dark gold indicates higher spread risk. Red marks burning land."
        : "Red marks burning land, charcoal shows burned ground and green marks firebreaks."),
  );
  const plan = outlook(f);
  show("see-forecast", !!plan);
  const adaptive = $("adaptive");
  adaptive.textContent = run.adaptive ? "Adaptive crews ✓" : "Adaptive crews";
  adaptive.disabled = step !== live() || run.empty || step === 18;
  adaptive.setAttribute("aria-pressed", String(!!run.adaptive));
  $("wind-now").disabled = step !== live() || run.empty || step === 18;
  $("track-wind").disabled = $("wind-now").disabled;
  if (heat()) {
    const when = plan
      ? "From " +
        elapsed(plan.at) +
        " · 100 runs over the next 2 hours without new firebreaks. "
      : "";
    const what =
      $("sim-layer-select").value === "corridors"
        ? "Fire passed through"
        : "Fire reached";
    text(
      "legend",
      plan
        ? when +
            what +
            " each coloured square in 1–24 runs (yellow), 25–59 (orange) or 60–100 (purple). Red shows current simulated fire."
        : "No forecast for this step. Select a forecast layer at the latest step.",
    );
    if (plan)
      text(
        "forecast",
        when +
          "The fire reached " +
          plan.mean +
          " additional hectares on average. The middle 80% of runs covered about " +
          plan.low +
          "–" +
          plan.high +
          " ha. These are simulated outcomes.",
      );
  }
  showEmbers();
  inspect();
  operations();
  draw("sim");
  draw("agent");
  draw("opt");
  evacuation();
  evaluation();
}
function setup() {
  on("exit", () =>
    dialog(
      me.name,
      me.role === "command" ? "Command Administrator" : "Field Operator",
      {
        Close: null,
        "Sign out": () =>
          account.logout().catch((e) => toast(account.explain(e))),
      },
    ),
  );
  on("mobile-nav-toggle", () => {
    $("mobile-nav-toggle").setAttribute(
      "aria-expanded",
      !$("mobile-nav-drawer").classList.toggle("hidden"),
    );
  });
  function closeNav() {
    $("mobile-nav-drawer").classList.add("hidden");
    $("mobile-nav-toggle").setAttribute("aria-expanded", "false");
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#mobile-nav-toggle")) closeNav();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeNav();
  });
  function spy() {
    const section =
      scrollY + innerHeight >= document.documentElement.scrollHeight - 2
        ? "system"
        : all("#app main > section[id]")
            .filter(
              (x) =>
                x.getBoundingClientRect().top <
                Math.max(130, innerHeight * 0.32),
            )
            .at(-1)?.id || "overview";
    all(".nav-link").forEach((n) =>
      n.classList.toggle(
        "active",
        n.hash ===
          "#" +
            (section === "public-alert-panel"
              ? "evacuation-overview"
              : section),
      ),
    );
  }
  addEventListener("scroll", spy, { passive: true });
  spy();
  on("btn-sim-start", () => {
    if (step < live()) {
      playing = true;
      render();
      schedule();
    } else cmd("start");
  });
  $("btn-sim-resume").onclick = $("btn-sim-start").onclick;
  on("btn-sim-pause", () => {
    playing = false;
    cmd("pause");
    render();
  });
  on("btn-sim-step", () => {
    if (step < live()) {
      step++;
      render();
    } else cmd("step");
  });
  $("sim-speed-select").onchange = schedule;
  $("sim-timeline-slider").oninput = (e) => {
    clearTimeout(timer);
    playing = false;
    if (+e.target.value > live())
      toast("Only completed steps are available for replay.");
    step = Math.min(live(), +e.target.value);
    render();
    if (run.running || playing) cmd("pause");
  };
  $("configure").onsubmit = (e) => {
    e.preventDefault();
    const config = Object.fromEntries(
      scenarioFields.map((k) => [k, +$(k).value]),
    );
    config.spotting = $("spotting").checked;
    dialog(
      "Start a new scenario?",
      "Current run, dispatches and drill messages will be replaced.",
      {
        Cancel: null,
        "Apply settings": () => cmd("scenario", { config }),
      },
    );
  };
  on("ignite", () => {
    $("origin").value = chosen;
    $("origin").focus({ preventScroll: true });
    $("settings").scrollIntoView({ block: "center" });
  });
  const holds = {
    "btn-sim-reset": "reset",
    "btn-sim-clear": "clear",
    "btn-opt-reset": "release",
  };
  for (const [id, action] of Object.entries(holds)) {
    const b = $(id),
      fill = b.querySelector(".hold-confirm-fill");
    let h;
    function cancel() {
      clearTimeout(h);
      fill.style.transition = "none";
      fill.style.transform = "scaleX(0)";
    }
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      cancel();
      fill.getBoundingClientRect();
      fill.style.transition = "transform 1.5s linear";
      fill.style.transform = "scaleX(1)";
      h = setTimeout(() => {
        cancel();
        cmd(action);
      }, 1500);
    };
    b.onpointerup = b.onpointerleave = b.onpointercancel = b.onblur = cancel;
    b.onclick = (e) => {
      if (!e.detail)
        dialog(
          "Confirm change",
          "This will " +
            b.textContent.trim().split("Hold to").at(-1)?.trim().toLowerCase() +
            ".",
          { Cancel: null, Confirm: () => cmd(action) },
        );
    };
  }
  on("see-forecast", () => {
    $("layer-prob-toggle").setAttribute("aria-checked", "false");
    $("sim-layer-select").value = "outlook";
    render();
  });
  on("adaptive", async () => {
    $("layer-prob-toggle").setAttribute("aria-checked", "false");
    $("sim-layer-select").value = "outlook";
    $("layer-agents-toggle").setAttribute("aria-checked", "true");
    await cmd("adaptive");
  });
  on("wind-now", () => {
    $("track-wind").checked = false;
    windUpdate($("speed").valueAsNumber, $("bearing").valueAsNumber);
  });
  $("track-wind").onchange = () => {
    if ($("track-wind").checked && $("use-weather").disabled)
      toast("Waiting for a fresh wind reading.");
    followWind();
  };
  on("btn-opt-run", () => cmd("optimize"));
  on("btn-opt-recalc", () => cmd(run.adaptive ? "adaptive" : "optimize"));
  on("btn-sim-dispatch", () =>
    cmd("dispatch", { unit: $("unit").value, target: +$("target").value }),
  );
  on("btn-ack-all", () => cmd("ack", { id: "all" }));
  on("btn-ack-single", () => cmd("ack", { id: selectedEventId }));
  $("unit-filter-select").onchange = events;
  on("btn-recalc-routes", () => {
    evacuation();
    toast("Corridors checked at T+" + step * 10 + " min");
  });
  on("btn-send-alert", () =>
    cmd("alert", {
      tier: $("alert-tier-select").value,
      zone: $("alert-zone-select").value,
      text: $("alert-message-input").value.trim(),
      channels: all("#public-alert-panel input:checked")
        .map((n) => n.parentNode.textContent.trim())
        .join(", "),
    }),
  );
  on("btn-toggle-eval-data", async () => {
    text("btn-toggle-eval-data", "Comparing…");
    await cmd("compare");
    $("evaluation").scrollIntoView();
    text("btn-toggle-eval-data", "Run Comparison");
  });
  on("export", () => {
    const url = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify({
              type: "Training simulation",
              scenario: run,
              terrain: terrain.cells,
              corners: terrain.geo.corners,
            }),
          ],
          { type: "application/json" },
        ),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = "fireline-run.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  for (const [key, cb] of Object.entries({
    "terrain-layer": (v) => {
      layer = v;
      terrainLayer();
    },
    "agent-filter": (v) => {
      aFilter = v;
      operations();
    },
    "log-filter": (v) => {
      eFilter = v;
      events();
    },
  })) {
    const group = all("[data-" + key + "]");
    group.forEach(
      (b) =>
        (b.onclick = () => {
          for (const el of group) {
            el.classList.remove("bg-primary", "text-on-primary");
            el.classList.toggle("active-tab", b === el);
            el.setAttribute("aria-pressed", el === b);
          }
          cb(b.getAttribute("data-" + key));
        }),
    );
  }
  on("map-zoom-in", () => mapViews.sim.map.zoomIn());
  on("map-zoom-out", () => mapViews.sim.map.zoomOut());
  on("map-reset-view", () => mapViews.sim.fit());
  on("map-toggle-pan", () => {
    const drag = mapViews.sim.map.dragging;
    drag.enabled() ? drag.disable() : drag.enable();
    $("map-toggle-pan").classList.toggle("active-tab", drag.enabled());
    $("map-toggle-pan").setAttribute("aria-pressed", drag.enabled());
  });
  on("ember-toggle", () => {
    $("sim-layer-select").value = emberLayer() ? "fire" : "embers";
    $("sim-layer-select").onchange();
  });
  on("ember-peak", () => {
    focusEmber();
    inspect();
    draw("sim");
  });
  $("sim-layer-select").onchange = async () => {
    if (emberLayer()) {
      $("layer-prob-toggle").setAttribute("aria-checked", "false");
      focusEmber();
    }
    if (heat()) {
      $("layer-prob-toggle").setAttribute("aria-checked", "false");
      if (!outlook() && step === live() && !run.empty) {
        text("legend", "Running 100 simulations…");
        await cmd("outlook");
      }
    }
    render();
  };
  $("map-toggle-grid").setAttribute("aria-checked", "false");
  $("layer-agents-toggle").setAttribute("aria-checked", "false");
  for (const b of all("[role=switch]"))
    b.onclick = () => {
      if (b.id === "layer-prob-toggle" && (heat() || emberLayer()))
        $("sim-layer-select").value = "fire";
      b.setAttribute("aria-checked", !enabled(b.id));
      b.classList.add("is-squashing");
      setTimeout(() => b.classList.remove("is-squashing"), 90);
      render();
    };
  on("star", () => cmd("star", { id: chosen }));
  on("saved", (e) => {
    if (e.target.dataset.id) jump(+e.target.dataset.id);
  });
  $("find").onsubmit = (e) => {
    e.preventDefault();
    const x = $("search")
      .value.trim()
      .toUpperCase()
      .replace(/^C(ELL-?)?/, "")
      .split(/[, ]+/);
    if (
      !x.every((s) => /^\d+$/.test(s)) ||
      x.length > 2 ||
      (x.length === 2 && x.some((v) => +v > 63)) ||
      +x[0] > 4095
    )
      return toast(
        "Enter a cell from 0 to 4095 or a row and column from 0 to 63.",
      );
    jump(x.length === 1 ? +x[0] : +x[0] * 64 + +x[1]);
  };
  on("modelDetails", modelInfo);
  on("use-weather", currentWeather);
  on("sat", () => {
    if (
      satFailed ||
      !observed?.points.length ||
      observed.stale ||
      Date.now() - observed.time > 1200000 ||
      (observed.latest && Date.now() - observed.latest > 21600000)
    ) {
      feeds();
      return;
    }
    pointsOn = !pointsOn;
    feedText();
  });
  if (
    matchMedia("(pointer:fine) and (prefers-reduced-motion:no-preference)")
      .matches
  ) {
    for (const el of all(".magnetic-btn,#overview article")) {
      el.onpointermove = (e) => {
        const b = el.getBoundingClientRect(),
          x = (e.clientX - b.left) / b.width - 0.5,
          y = (e.clientY - b.top) / b.height - 0.5;
        el.style.transform =
          el.tagName === "BUTTON"
            ? "translate(" + x * 5 + "px," + y * 5 + "px)"
            : "perspective(750px) rotateX(" +
              -y * 3 +
              "deg) rotateY(" +
              x * 3 +
              "deg)";
      };
      el.onpointerleave = () => (el.style.transform = "");
    }
  }
}
init();
