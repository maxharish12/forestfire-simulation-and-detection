import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { linkedProject, readSettings } from "./backend/settings.js";
import { fetchWebKey, fetchDatabaseURL } from "./backend/web-config.js";

const project = linkedProject;
const cli = JSON.parse(readFileSync(new URL("./.firebaserc", import.meta.url)));
assert.equal(cli.projects.default, project.projectId);
assert.equal(project.authDomain, project.projectId + ".firebaseapp.com");
const key = "local-test-placeholder-for-web-config";
const credential = {
  getAccessToken: async () => ({ access_token: "test-only" }),
};
const lookup = (overrides = {}) =>
  fetchWebKey(credential, async (url, options) => {
    assert.equal(
      url,
      "https://firebase.googleapis.com/v1beta1/projects/" +
        project.projectId +
        "/webApps/" +
        project.appId +
        "/config",
    );
    assert.equal(options.headers.Authorization, "Bearer test-only");
    assert.equal(options.redirect, "error");
    return Response.json({ ...project, apiKey: key, ...overrides });
  });
assert.equal(await lookup(), key);
await assert.rejects(lookup({ appId: "other" }), /verify/);
await assert.rejects(lookup({ projectId: "other" }), /verify/);
await assert.rejects(lookup({ apiKey: "" }), /verify/);
await assert.rejects(
  fetchWebKey(credential, async () => new Response(null, { status: 403 })),
  /unavailable/,
);
const instance = {
  project: "projects/" + project.appId.split(":")[1],
  type: "DEFAULT_DATABASE",
  state: "ACTIVE",
  databaseUrl: project.projectId + "-default-rtdb.firebaseio.com",
};
const databaseLookup = (instances) =>
  fetchDatabaseURL(credential, async (url, options) => {
    assert.equal(
      url,
      "https://firebasedatabase.googleapis.com/v1beta/" +
        instance.project +
        "/locations/-/instances",
    );
    assert.equal(options.redirect, "error");
    return Response.json({ instances });
  });
assert.equal(
  await databaseLookup([
    { ...instance, type: "USER_DATABASE", databaseUrl: "other" },
    instance,
  ]),
  "https://" + instance.databaseUrl,
);
await assert.rejects(
  databaseLookup([
    { ...instance, state: "DISABLED" },
    { ...instance, project: "projects/123" },
  ]),
  /No active/,
);
const dir = mkdtempSync(join(tmpdir(), "fireline-settings-"));
try {
  const file = join(dir, "fixture.json");
  const account = (id) =>
    writeFileSync(
      file,
      JSON.stringify({
        project_id: id,
        type: "service_account",
        private_key: "test-only",
        client_email: "test@example.invalid",
      }),
      { mode: 0o600 },
    );
  account(project.projectId);
  const env = {
    GOOGLE_APPLICATION_CREDENTIALS: file,
    FIREBASE_WEB_API_KEY: key,
  };
  if (!project.databaseURL)
    env.FIREBASE_DATABASE_URL = "https://" + instance.databaseUrl;
  assert.deepEqual(readSettings(env), {
    ...project,
    databaseURL: project.databaseURL || env.FIREBASE_DATABASE_URL,
    apiKey: key,
    emulate: false,
  });
  assert.equal(readSettings(env, true).projectId, "demo-fireline");
  assert.throws(
    () =>
      readSettings({ ...env, FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099" }),
    /emulator/,
  );
  assert.throws(
    () => readSettings({ ...env, GOOGLE_APPLICATION_CREDENTIALS: undefined }),
    /absolute path/,
  );
  assert.throws(
    () =>
      readSettings({
        ...env,
        FIREBASE_DATABASE_URL: "https://other.firebaseio.com",
      }),
    /does not match/,
  );
  account("other-project");
  assert.throws(() => readSettings(env), /for this project/);
  const alt = readSettings({
    ...env,
    FIREBASE_PROJECT_ID: "other-project",
    FIREBASE_DATABASE_URL: "https://other-project.firebaseio.com",
  });
  assert.equal(alt.appId, undefined);
  assert.equal(alt.authDomain, "other-project.firebaseapp.com");
} finally {
  rmSync(dir, { force: true, recursive: true });
}
console.log(
  "PASS Firebase project, SDK lookup, credential isolation and emulator separation",
);
