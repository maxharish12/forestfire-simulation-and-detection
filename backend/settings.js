import { existsSync, readFileSync, realpathSync } from "node:fs";
import { relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import project from "./firebase-project.json" with { type: "json" };
export const linkedProject = Object.freeze(project);
export const root = fileURLToPath(new URL("../", import.meta.url));
export function readSettings(env, emulate = false) {
  if (emulate) {
    const projectId = "demo-fireline";
    return {
      emulate: true,
      projectId,
      apiKey: "demo-fireline-key",
      authDomain: projectId + ".firebaseapp.com",
      databaseURL: "https://demo-fireline-default-rtdb.firebaseio.com",
    };
  }
  if (env.FIREBASE_AUTH_EMULATOR_HOST || env.FIREBASE_DATABASE_EMULATOR_HOST)
    throw Error("Unset emulator variables before starting cloud mode.");
  const projectId = env.FIREBASE_PROJECT_ID?.trim() || linkedProject.projectId,
    linked = projectId === linkedProject.projectId,
    apiKey = env.FIREBASE_WEB_API_KEY?.trim(),
    databaseURL =
      env.FIREBASE_DATABASE_URL?.trim().replace(/\/+$/, "") ||
      (linked ? linkedProject.databaseURL : "");
  if (!projectId || !apiKey || !databaseURL)
    throw Error(
      "Firebase is not connected yet. Run npm run setup first. See README.md.",
    );
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId))
    throw Error("Check the Firebase project ID.");
  if (
    !/^https:\/\/[a-z0-9-]+(?:\.firebaseio\.com|\.[a-z0-9-]+\.firebasedatabase\.app)$/.test(
      databaseURL,
    )
  )
    throw Error("Enter the HTTPS root URL shown in Realtime Database.");
  if (!/^[A-Za-z0-9_-]{24,}$/.test(apiKey))
    throw Error("Check the Web API key from project settings.");
  if (
    linked &&
    (linkedProject.databaseURL
      ? databaseURL !== linkedProject.databaseURL
      : !databaseURL.startsWith("https://" + projectId + "-default-rtdb."))
  )
    throw Error("The database URL does not match the linked Fireline project.");
  checkAdminFile(env.GOOGLE_APPLICATION_CREDENTIALS, projectId);
  return {
    emulate: false,
    projectId,
    apiKey,
    databaseURL,
    authDomain: linked
      ? linkedProject.authDomain
      : projectId + ".firebaseapp.com",
    ...(linked ? { appId: linkedProject.appId } : {}),
  };
}

export function checkAdminFile(filename, projectId) {
  if (!filename || !isAbsolute(filename) || !existsSync(filename))
    throw Error(
      "Choose an absolute path to the service account JSON outside the project folder.",
    );
  const rel = relative(realpathSync(root), realpathSync(filename));
  if (!rel.startsWith(".." + sep) && !isAbsolute(rel))
    throw Error(
      "Move your service account JSON outside Fireline and update its path.",
    );
  let key;
  try {
    key = JSON.parse(readFileSync(filename, "utf8"));
  } catch {
    throw Error("Cannot read the selected service account JSON.");
  }
  if (
    key.project_id !== projectId ||
    key.type !== "service_account" ||
    !key.private_key ||
    !key.client_email
  )
    throw Error(
      "Select the Firebase Admin service account file for this project.",
    );
}
