import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { handle } from "../api/index.js";
import { connectHosted } from "../backend/cloud.js";
import { linkedProject } from "../backend/settings.js";
await assert.rejects(connectHosted({}), /Invalid/);
await assert.rejects(
  connectHosted({
    FIREBASE_SERVICE_ACCOUNT_JSON:
      '{"type":"service_account","project_id":"other"}',
  }),
  /Invalid/,
);
await assert.rejects(
  connectHosted({ FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099" }),
  /disabled/,
);
const request = (path, init) =>
  new Request("https://example.invalid/api/" + path, init);
const config = { ...linkedProject, emulate: false, apiKey: "test" };
const stub = () => ({
  config,
  identify: async () => ({ id: "example", role: "operator" }),
  store: { read: async () => null },
});
assert.deepEqual(await (await handle(request("config"), stub)).json(), config);
assert.equal((await handle(request("state"), stub)).status, 401);
assert.equal((await handle(request("command"), stub)).status, 405);
assert.equal(
  (
    await handle(
      request("config", { headers: { "Sec-Fetch-Site": "cross-site" } }),
      stub,
    )
  ).status,
  403,
);
assert.equal((await handle(request("unknown"), stub)).status, 404);
assert.equal(
  (
    await handle(
      request("me", { headers: { authorization: "Bearer test" } }),
      stub,
    )
  ).status,
  200,
);
const error = await handle(request("config"), () => {
  throw new Error("private-data");
});
assert.equal(error.status, 503);
assert.ok(!(await error.text()).includes("private-data"));
for (const file of readdirSync("dist")) {
  assert.match(file, /^[a-z0-9-]+\.(woff2|js|css|txt|html|webp)$/);
  assert.doesNotMatch(
    readFileSync("dist/" + file, "utf8"),
    /FIREBASE_SERVICE_ACCOUNT_JSON|BEGIN PRIVATE KEY|firebase-admin\/app/,
  );
}
console.log("PASS Vercel API checks and public build isolation");
