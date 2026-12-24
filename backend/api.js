import { explainCell } from "./explain.js";
import {
  initial,
  forecast,
  changeWind,
  config,
  ensure,
  allocate,
  advance,
  evaluate,
  terrain,
  limit,
} from "./engine.js";
export const json = (o, status = 200) =>
  Response.json(o, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
export function issue(r, b, role) {
  const f = r.frames.at(-1);
  switch (b.action) {
    case "start":
      ensure(f.t < limit, "Reset to begin again.");
      r.running = true;
      break;
    case "pause":
      r.running = false;
      break;
    case "tick":
      ensure(r.running, "Playback paused");
      advance(r);
      break;
    case "step":
      r.running = false;
      advance(r);
      break;
    case "reset":
    case "clear":
    case "scenario": {
      const c = config(b.action === "scenario" ? b.config : r.c);
      const next = initial(c, b.action === "clear" ? false : true);
      if (b.action === "clear") {
        const x = next.frames[0];
        x.base = x.grid = "0".repeat(4096);
        x.risk = {};
        next.empty = true;
      }
      next.saved = r.saved || [];
      next.history = (r.history || []).slice(-4);
      if (r.comparison) next.history.push({ c: r.c, result: r.comparison });
      return next;
    }
    case "outlook":
      r.outlookOn = true;
      forecast(r, new Map(), "Forecast refreshed");
      break;
    case "wind":
      ensure(
        Number.isFinite(b.speed) && Number.isInteger(b.bearing),
        "Enter wind speed and direction.",
      );
      changeWind(r, b);
      r.outlookOn = true;
      break;
    case "adaptive":
      ensure(f.t < limit, "Choose a new scenario first.");
      r.adaptive = true;
      r.auto = true;
      r.outlookOn = true;
      delete r.comparison;
      forecast(r, new Map(), "Adaptive plan");
      break;
    case "optimize":
    case "release":
      r.auto = b.action === "optimize";
      r.adaptive = false;
      delete r.comparison;
      if (f.outlook) delete f.outlook.impact;
      for (const u of f.units)
        if (!u.cool) {
          u.target = null;
          u.manual = false;
          delete u.plan;
          u.status = "AVAILABLE";
        }
      allocate(r, f);
      break;
    case "dispatch":
      ensure(role === "command", "Command access required.");
      allocate(r, f, b);
      if (f.outlook) delete f.outlook.impact;
      break;
    case "ack":
      for (const e of r.events)
        if (e.id === b.id || b.id === "all") e.ack = true;
      break;
    case "alert":
      ensure(role === "command", "Command access required.");
      ensure(
        ["zone", "tier", "text", "channels"].every(
          (k) => typeof b[k] === "string" && b[k].trim() && b[k].length <= 480,
        ),
        "Enter an alert message and select channels.",
      );
      r.alerts.unshift({
        zone: b.zone,
        tier: b.tier,
        text: b.text,
        channels: b.channels,
        t: f.t,
        created: Date.now(),
      });
      r.alerts.length = Math.min(r.alerts.length, 100);
      break;
    case "compare":
      r.comparison = evaluate(r.original || r.c, !!r.adaptive, r.shifts || {});
      break;
    case "star": {
      const s = new Set(r.saved || []);
      ensure(terrain.cells[b.id] && Number.isInteger(b.id), "Invalid cell");
      if (s.has(b.id)) s.delete(b.id);
      else s.add(b.id);
      r.saved = [...s];
      break;
    }
    default:
      throw new RangeError("Unknown command");
  }
  return r;
}
export async function service(req, db, identity, key) {
  const path = new URL(req.url).pathname,
    user = identity.id;
  if (!user) return json({ error: "Sign in to continue." }, 401);
  if (!["POST", "GET"].includes(req.method)) return json({}, 405);
  if (
    req.method === "POST" &&
    (req.headers.get("x-fireline") !== "1" ||
      req.headers.get("sec-fetch-site") === "cross-site")
  )
    return json({}, 403);
  if (path === "/api/terrain") return json(terrain);
  if (path === "/api/observations") return observations(key);
  if (path === "/api/weather") return weather();
  if (path === "/api/state") {
    const since = new URL(req.url).searchParams.get("since");
    if (since !== null) {
      const stamp = await db.version(user);
      if (stamp !== null && stamp === Number(since))
        return json({ version: stamp });
    }
  }
  if (path === "/api/explain") {
    if (req.method !== "GET") return json({}, 405);
    const query = new URL(req.url).searchParams;
    const integer = (key) =>
      /^\d{1,4}$/.test(query.get(key)) ? Number(query.get(key)) : -1;
    const step = integer("step"),
      cell = integer("cell");
    if (cell < 0 || cell >= 4096 || step < 0 || step > limit)
      return json({ error: "Select a valid cell and time step." }, 400);
    const saved = await db.read(user);
    if (!saved) return json({ error: "Open a workspace first." }, 404);
    const result = explainCell(JSON.parse(saved.body).run, step, cell);
    return result
      ? json({ ...result, version: saved.version })
      : json({ error: "Select unburned vegetation beside the fire." }, 409);
  }
  const row = await db.read(user);
  let w = row ? JSON.parse(row.body) : null,
    v = row?.version || 0;
  const summary = () => ({
    name: w?.name,
    role: identity.role || "operator",
    registered: !!w,
    version: v,
  });
  if (path === "/api/me") return json(summary());
  if (path === "/api/state" && w) return json({ ...summary(), run: w.run });
  if (path !== "/api/command" || req.method !== "POST")
    return json({ error: "No workspace" }, 404);
  try {
    const raw = await req.text();
    ensure(raw.length < 4096, "Request too large");
    const b = JSON.parse(raw);
    if (b.version !== v)
      return json({ error: "Workspace changed. Refreshing…" }, 409);
    if (b.action === "join") {
      const name = String(b.name || "").trim();
      ensure(name.length > 0 && name.length <= 70, "Enter your display name.");
      if (!w) w = { name, run: initial() };
      w.name = name;
      w.role = identity.role || "operator";
    } else {
      ensure(w, "Open your workspace first.");
      ensure(
        !w.run.empty || ["reset", "scenario", "star"].includes(b.action),
        "Set an ignition point or reset to begin.",
      );
      w.run = issue(w.run, b, identity.role || "operator");
      if (
        [
          "start",
          "tick",
          "pause",
          "step",
          "wind",
          "adaptive",
          "outlook",
          "scenario",
          "clear",
          "reset",
          "dispatch",
          "release",
          "optimize",
        ].includes(b.action)
      )
        w.run.updatedAt = Date.now();
    }
    const payload = JSON.stringify(w);
    ensure(
      payload.length < 1800000,
      "Workspace full. Export and reset the scenario.",
    );
    if (!(await db.commit(user, v, payload)))
      return json({ error: "Another update arrived. Refreshing…" }, 409);
    v++;
    return json({ ...summary(), run: w.run });
  } catch (e) {
    if (e instanceof RangeError || e instanceof SyntaxError)
      return json({ error: e.message }, 400);
    throw e;
  }
}
async function observations(key) {
  if (!key) {
    const url =
      "https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/Satellite_VIIRS_Thermal_Hotspots_and_Fire_Activity/FeatureServer/0";
    try {
      const get = async (path) => {
        const a = await fetch(url + path, {
          signal: AbortSignal.timeout(12000),
        });
        if (!a.ok) throw Error();
        const obj = await a.json();
        if (obj.error) throw Error();
        return obj;
      };
      const [data, metadata] = await Promise.all([
        get(
          "/query?where=1%3D1&geometry=76.65%2C11.37%2C76.74%2C11.45&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&outSR=4326&f=json",
        ),
        get("?f=json"),
      ]);
      const time = Date.now(),
        latest = metadata.timeInfo?.timeExtent?.[1];
      if (
        !latest ||
        !Array.isArray(data.features) ||
        data.exceededTransferLimit
      )
        throw Error();
      const points = data.features
        .map(({ attributes: a }) => [a.longitude, a.latitude, a.acq_time])
        .filter(
          ([lon, lat, t]) =>
            lat >= 11.37 &&
            lat <= 11.45 &&
            lon >= 76.65 &&
            lon <= 76.74 &&
            t <= time &&
            time - t < 86400000,
        )
        .map(([x, y, t]) => [x, y, new Date(t).toISOString()]);
      return json({
        time,
        latest,
        source: "Esri · VIIRS · last 24 h",
        stale: time - latest > 21600000,
        points,
      });
    } catch {
      return json(
        { error: "VIIRS feed unavailable. Current observations are unknown." },
        503,
      );
    }
  }
  try {
    const res = await fetch(
      "https://firms.modaps.eosdis.nasa.gov/api/area/csv/" +
        encodeURIComponent(key) +
        "/VIIRS_SNPP_NRT/76.65,11.37,76.74,11.45/1",
      { signal: AbortSignal.timeout(9000) },
    );
    const [head, ...lines] = (await res.text()).trim().split(/\r?\n/),
      cols = head.split(",");
    if (!res.ok || !cols.includes("latitude") || !cols.includes("acq_date"))
      throw Error();
    return json({
      time: Date.now(),
      source: "NASA FIRMS · VIIRS S-NPP · today UTC",
      points: lines
        .map((line) => {
          const a = line.split(","),
            get = (k) => a[cols.indexOf(k)];
          return [
            +get("longitude"),
            +get("latitude"),
            get("acq_date") + " " + get("acq_time").padStart(4, "0") + " UTC",
          ];
        })
        .filter(
          (a) =>
            a[0] >= 76.65 && a[0] <= 76.74 && a[1] >= 11.37 && a[1] <= 11.45,
        ),
    });
  } catch {
    return json(
      { error: "No satellite response. Observation status unknown." },
      503,
    );
  }
}

// Only public Ooty coordinates are sent. Never transmit a user's run or location.
const forecastURL =
  "https://api.open-meteo.com/v1/forecast?latitude=11.4127&longitude=76.7031&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timeformat=unixtime";
export function parseWeather(data, now) {
  const x = data.current,
    u = data.current_units;
  if (
    !x ||
    u?.time !== "unixtime" ||
    u.wind_speed_10m !== "m/s" ||
    u.temperature_2m !== "°C" ||
    u.relative_humidity_2m !== "%" ||
    u.wind_direction_10m !== "°"
  )
    throw Error();
  const {
    temperature_2m: temperature,
    relative_humidity_2m: humidity,
    wind_speed_10m: speed,
    wind_direction_10m: direction,
    time,
  } = x;
  if (
    ![temperature, humidity, speed, direction, time].every(Number.isFinite) ||
    humidity < 0 ||
    humidity > 100 ||
    direction < 0 ||
    direction > 360 ||
    speed < 0 ||
    speed > 150 ||
    temperature > 70 ||
    temperature < -60 ||
    time * 1000 > now + 900000 ||
    time < 1
  )
    throw Error();
  return {
    temperature,
    humidity,
    speed,
    bearing: (direction + 180) % 360,
    observedAt: time * 1000,
    checkedAt: now,
  };
}
async function weather() {
  try {
    const res = await fetch(forecastURL, {
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw Error();
    return json(parseWeather(await res.json(), Date.now()));
  } catch {
    return json({ error: "Ooty weather unavailable." }, 503);
  }
}
