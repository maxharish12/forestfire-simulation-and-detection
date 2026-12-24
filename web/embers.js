// Shared by the map preview, fire engine and paired planning forecasts.
// Illustrative training parameters, not calibrated to observed Ooty fires.
export const trials = 400;
const width = 64,
  cellMetres = 100;
export function trialSeed(seed, k) {
  return (seed + Math.imul(k + 1, 0x9e3779b1)) >>> 0;
}

// Separate random stream for each source, interval and ember packet.
// The same packet travels the same path with or without crew intervention.
function uniform(n) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (((n ^ (n >>> 16)) >>> 0) + 0.5) / 4294967296;
}
export function makeTransport({ speed, bearing, humidity }, cells) {
  const angle = (bearing * Math.PI) / 180,
    east = Math.sin(angle),
    north = Math.cos(angle);
  const dryAir = 1 - humidity / 100;
  return (i, t, seed, visit) => {
    const fuel = cells[i][2];
    if (!speed || !fuel) return;
    const launch =
      (0.25 + 0.6 * fuel) * (1 - cells[i][3]) * Math.min(1, speed / 5);
    const key = seed ^ Math.imul(i + 1, 0x27d4eb2d) ^ Math.imul(t, 0x165667b1);
    for (let packet = 0; packet < 2; packet++) {
      const n = key ^ Math.imul(packet + 1, 0x85ebca77);
      if (uniform(n) >= launch) continue;
      // Box-Muller pair for lognormal loft height and lateral dispersion.
      const radius = Math.sqrt(-2 * Math.log(uniform(n ^ 0x632be59b)));
      const phase = 2 * Math.PI * uniform(n ^ 0x9e3779b9);
      const loft =
        (120 + 160 * fuel) * Math.exp(0.5 * radius * Math.cos(phase));
      const seconds = Math.min(300, loft / 2.5);
      const along = speed * seconds;
      const across = along * 0.18 * radius * Math.sin(phase);
      const dx = Math.round((along * east + across * north) / cellMetres);
      const dy = Math.round((-along * north + across * east) / cellMetres);
      // Leave all eight neighbouring cells to the trained spread model.
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 2) continue;
      const x = (i % width) + dx,
        y = Math.floor(i / width) + dy;
      if (x < 0 || x >= width || y < 0 || y >= width) continue;
      const j = y * width + x;
      const receptive = cells[j][2] * (1 - cells[j][3]) * dryAir;
      const ignition = 0.65 * Math.exp(-seconds / 130) * receptive;
      visit(j, uniform(n ^ 0xb5297a4d) < ignition);
    }
  };
}

// Each cell gets at most one vote per trial for each event, even if several
// sources reach it. Count arrivals on firebreaks too, but never ignite them.
export function emberForecast(frame, weather, cells) {
  const emit = makeTransport(weather, cells),
    size = width * width;
  const landing = new Uint16Array(size),
    ignition = new Uint16Array(size);
  const landed = new Uint16Array(size),
    lit = new Uint16Array(size);
  const source = new Int16Array(size).fill(-1),
    fires = [];
  for (let i = 0; i < size; i++) if (frame.grid[i] === "1") fires.push(i);
  let peak = -1;
  for (let k = 1; k <= trials && fires.length && weather.speed; k++) {
    const seed = trialSeed(weather.seed, k - 1);
    for (const i of fires)
      emit(i, frame.t + 1, seed, (j, success) => {
        if (landed[j] !== k) {
          landed[j] = k;
          landing[j]++;
          if (source[j] === -1) source[j] = i;
          if (
            frame.grid[j] === "0" &&
            (peak === -1 || landing[j] > landing[peak])
          )
            peak = j;
        }
        if (success && frame.grid[j] === "0" && lit[j] !== k) {
          lit[j] = k;
          ignition[j]++;
        }
      });
  }
  return { landing, ignition, source, peak };
}
