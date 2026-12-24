import { createInterface } from "node:readline/promises";
import { existsSync, writeFileSync } from "node:fs";
import { readSettings, root } from "./backend/settings.js";
process.chdir(root);
if (existsSync(".env")) {
  console.log("Configuration already exists. Edit .env to make changes.");
  process.exit(0);
}
const input = createInterface({ input: process.stdin, output: process.stdout });
try {
  console.log(
    "THE FIRELINE · Firebase connection\nUse Firebase project settings and the URL from Realtime Database. Keep the Admin JSON outside this project.",
  );
  const entries = {};
  for (const [key, prompt] of Object.entries({
    FIREBASE_PROJECT_ID: "Project ID",
    FIREBASE_DATABASE_URL: "Realtime Database URL",
    FIREBASE_WEB_API_KEY: "Web API key",
    GOOGLE_APPLICATION_CREDENTIALS: "Full path to the Admin JSON file",
  })) {
    let answer = (await input.question(prompt + " > "))
      .trim()
      .replace(/^["']|["']$/g, "");
    if (
      process.platform === "win32" &&
      key === "GOOGLE_APPLICATION_CREDENTIALS"
    )
      answer = answer.replaceAll("\\", "/");
    if (/['\r\n]/.test(answer))
      throw Error(
        "This setup form cannot accept apostrophes or newlines. Edit .env manually.",
      );
    entries[key] = answer;
  }
  readSettings(entries);
  writeFileSync(
    ".env",
    Object.entries(entries)
      .map(([k, v]) => k + "='" + v + "'")
      .join("\n") + "\nPORT=3000\n",
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Local settings saved. Check that database rules are in place before running npm start.",
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  input.close();
}
