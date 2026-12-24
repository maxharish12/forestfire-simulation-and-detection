// These tests are restricted to the local Firebase emulators and a demo project.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  getAuth,
} from "firebase/auth";
import {
  getDatabase,
  connectDatabaseEmulator,
  ref,
  onValue,
  get,
  set,
} from "firebase/database";
import { handle } from "../api/index.js";
import { start } from "../server.mjs";
const timeout = setTimeout(() => {
  console.error("Timed out. Start both emulators first.");
  process.exit(1);
}, 90000);
const server = await start({ port: 0, emulate: true }),
  apps = [];
const email = () => randomUUID() + "@example.com";
const password = randomUUID();
try {
  const config = await (await fetch(server.url + "/api/config")).json();
  assert.equal(config.emulate, true);
  assert.equal(config.projectId, "demo-fireline");
  assert.deepEqual(Object.keys(config).sort(), [
    "apiKey",
    "authDomain",
    "databaseURL",
    "emulate",
    "projectId",
  ]);
  assert.equal((await fetch(server.url + "/.env")).status, 404);
  assert.equal((await fetch(server.url + "/app.js")).status, 200);
  const client = () => {
    const app = initializeApp(config, randomUUID());
    apps.push(app);
    const auth = getAuth(app);
    connectAuthEmulator(auth, "http://127.0.0.1:9099", {
      disableWarnings: true,
    });
    const db = getDatabase(app);
    connectDatabaseEmulator(db, "127.0.0.1", 9000);
    return { auth, db };
  };
  const a = client(),
    b = client(),
    other = client();
  async function api(c, path, data, status = 200) {
    const token = await c.auth.currentUser?.getIdToken();
    const request = new Request(server.url + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: {
        "x-fireline": "1",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const result = process.argv.includes("--hosted")
      ? await handle(request, () => server.cloud)
      : await fetch(request);
    const out = await result.json();
    assert.equal(
      result.status,
      status,
      path + " " + (out.error || result.status),
    );
    return out;
  }
  await api(a, "state", null, 401);
  const account = email();
  const { user } = await createUserWithEmailAndPassword(
    a.auth,
    account,
    password,
  );
  await signInWithEmailAndPassword(b.auth, account, password);
  await createUserWithEmailAndPassword(other.auth, email(), password);
  await sendPasswordResetEmail(a.auth, account);
  console.log(
    "PASS registration, password sign-in, reset request and unauthenticated denial",
  );
  const init = await api(a, "command", {
    action: "join",
    name: "Test",
    role: "command",
    version: 0,
  });
  assert.equal(init.role, "operator");
  const explanation = await api(a, "explain?cell=1954&step=0");
  assert.equal(explanation.version, 1);
  assert.equal(explanation.contributions.length, 5);
  assert.equal(explanation.score, init.run.frames[0].risk[1954]);
  await api(other, "explain?cell=1954&step=0", null, 404);
  console.log("PASS private, read-only cell explanations");
  assert.equal((await api(b, "me")).version, 1);
  assert.equal((await api(other, "me")).registered, false);
  await api(a, "command", { action: "dispatch", version: 1 }, 400);
  const path = "fireline/workspaces/" + user.uid;
  await assert.rejects(
    get(ref(other.db, path + "/version")),
    /permission.denied/i,
  );
  await assert.rejects(get(ref(a.db, path + "/body")), /permission.denied/i);
  await assert.rejects(
    set(ref(a.db, path + "/version"), 200),
    /permission.denied/i,
  );
  console.log(
    "PASS private workspaces, denied direct writes and command isolation",
  );
  const observed = [];
  let stop, waitResolve, fail;
  const arrived = new Promise((resolve, reject) => {
    waitResolve = resolve;
    fail = reject;
  });
  await new Promise((first, reject) => {
    stop = onValue(
      ref(b.db, path + "/version"),
      (snap) => {
        observed.push(snap.val());
        if (snap.val() === 1) first();
        if (snap.val() === 2) waitResolve();
      },
      (err) => {
        reject(err);
        fail(err);
      },
    );
  });
  const output = await api(a, "command", { action: "step", version: 1 });
  await arrived;
  stop();
  assert.deepEqual(observed, [1, 2]);
  assert.deepEqual((await api(b, "state")).run, output.run);
  assert.deepEqual(await api(b, "state?since=2"), { version: 2 });
  await api(b, "command", { action: "reset", version: 1 }, 409);
  console.log(
    "PASS live version listener in second session, saved run and stale write protection",
  );
  await server.cloud.auth.setCustomUserClaims(user.uid, {
    firelineCommand: true,
  });
  await user.getIdToken(true);
  assert.equal((await api(a, "me")).role, "command");
  await api(a, "command", {
    action: "alert",
    version: 2,
    zone: "North",
    tier: "Drill",
    text: "Test",
    channels: "Practice",
  });
  assert.equal((await api(b, "state")).run.alerts.length, 1);
  const planned = await api(a, "command", { action: "adaptive", version: 3 });
  assert(planned.run.frames[1].outlook.impact);
  const shifted = await api(a, "command", {
    action: "wind",
    version: 4,
    speed: 11,
    bearing: 275,
  });
  const second = await api(b, "state");
  assert.equal(second.run.frames[1].outlook.bearing, 275);
  assert.equal(shifted.run.frames[1].grid, planned.run.frames[1].grid);
  assert.deepEqual(second.run.frames[1].units, shifted.run.frames[1].units);
  console.log("PASS adaptive forecast, wind change and plan across sessions");
  let spotted = await api(a, "command", {
    action: "scenario",
    config: { spotting: true },
    version: second.version,
  });
  for (let t = 0; t < 3; t++)
    spotted = await api(a, "command", {
      action: "step",
      version: spotted.version,
    });
  const replay = (await api(b, "state")).run;
  assert.equal(replay.c.spotting, true);
  assert(replay.frames[3].spots.length > 0);
  assert.deepEqual(replay.frames[3].spots, spotted.run.frames[3].spots);
  console.log("PASS ember setting and spot-fire history across sessions");
  await signOut(a.auth);
  await api(a, "state", null, 401);
  console.log("PASS command role, saved drill, sign out");
} finally {
  await Promise.all(apps.map((a) => deleteApp(a)));
  await server.close();
  clearTimeout(timeout);
}

// The Node client may retain SDK background timers after all assertions and cleanup.
process.exit(0);
