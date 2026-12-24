import { createInterface } from "node:readline/promises";
import { existsSync, writeFileSync } from "node:fs";
import { applicationDefault } from "firebase-admin/app";
import {
  checkAdminFile,
  linkedProject,
  readSettings,
  root,
} from "./backend/settings.js";
import { fetchWebKey, fetchDatabaseURL } from "./backend/web-config.js";
process.chdir(root);
if (existsSync(".env")) {
  console.log("Configuration already exists. Edit .env to make changes.");
  process.exit(0);
}
const input = createInterface({ input: process.stdin, output: process.stdout });
async function ask(prompt) {
  return (await input.question(prompt + " > "))
    .trim()
    .replace(/^["']|["']$/g, "");
}
try {
  console.log(
    "THE FIRELINE · " +
      linkedProject.projectId +
      "\nKeep the Admin JSON outside this folder. Enter its path only.",
  );
  let filename =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    (await ask("Full path to the Admin JSON file"));
  if (process.platform === "win32") filename = filename.replaceAll("\\", "/");
  checkAdminFile(filename, linkedProject.projectId);
  process.env.GOOGLE_APPLICATION_CREDENTIALS = filename;
  let webKey = process.env.FIREBASE_WEB_API_KEY?.trim();
  if (!webKey) {
    try {
      webKey = await fetchWebKey(applicationDefault());
    } catch {
      console.log(
        "Automatic lookup unavailable. In Firebase open Project settings → General → Fireline Web.",
      );
      webKey = await ask("Web API key (apiKey)");
    }
  }
  let databaseURL =
    linkedProject.databaseURL || process.env.FIREBASE_DATABASE_URL?.trim();
  if (!databaseURL) {
    try {
      databaseURL = await fetchDatabaseURL(applicationDefault());
    } catch {
      console.log(
        "Could not look up the default database. Check Realtime Database in fireline-70f89.",
      );
      databaseURL = await ask("Realtime Database URL");
    }
  }
  const entries = {
    FIREBASE_PROJECT_ID: linkedProject.projectId,
    FIREBASE_DATABASE_URL: databaseURL,
    FIREBASE_WEB_API_KEY: webKey,
    GOOGLE_APPLICATION_CREDENTIALS: filename,
  };
  readSettings(entries);
  if (Object.values(entries).some((value) => /['\r\n]/.test(value)))
    throw Error(
      "Use values without apostrophes or newlines, or edit .env manually.",
    );
  writeFileSync(
    ".env",
    Object.entries(entries)
      .map(([k, v]) => k + "='" + v + "'")
      .join("\n") + "\nPORT=3000\n",
    { flag: "wx", mode: 0o600 },
  );
  console.log("Local settings saved. Run npm start to open Fireline.");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  input.close();
}
