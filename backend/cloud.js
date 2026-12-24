import {
  initializeApp,
  applicationDefault,
  cert,
  deleteApp,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { existsSync } from "node:fs";
import { root, readSettings, linkedProject } from "./settings.js";
import { fetchWebKey } from "./web-config.js";

export async function connectHosted(env) {
  if (env.FIREBASE_AUTH_EMULATOR_HOST || env.FIREBASE_DATABASE_EMULATOR_HOST)
    throw Error("Emulators are disabled in hosted mode.");
  let account;
  try {
    account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || "null");
    if (typeof account === "string") account = JSON.parse(account);
  } catch {
    throw Error("Invalid Firebase configuration.");
  }
  if (
    account?.type !== "service_account" ||
    account.project_id !== linkedProject.projectId ||
    !account.client_email?.endsWith(
      "@" + linkedProject.projectId + ".iam.gserviceaccount.com",
    ) ||
    !account.private_key
  )
    throw Error("Invalid Firebase configuration.");
  const credential = cert({
    projectId: account.project_id,
    clientEmail: account.client_email,
    privateKey: account.private_key.replaceAll("\\n", "\n"),
  });
  const apiKey =
    env.FIREBASE_WEB_API_KEY?.trim() || (await fetchWebKey(credential));
  if (!/^AIza[0-9A-Za-z_-]{35}$/.test(apiKey))
    throw Error("Invalid web configuration.");
  return createCloud({ ...linkedProject, apiKey, emulate: false }, credential);
}

export function connect(emulate = false) {
  process.chdir(root);
  if (!emulate && existsSync(".env")) process.loadEnvFile(".env");
  const config = readSettings(process.env, emulate);
  if (emulate) {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
    process.env.FIREBASE_DATABASE_EMULATOR_HOST = "127.0.0.1:9000";
  }
  return createCloud(config, emulate ? null : applicationDefault());
}

function createCloud(config, credential) {
  const app = initializeApp({
    projectId: config.projectId,
    databaseURL: config.databaseURL,
    ...(credential ? { credential } : {}),
  });
  const auth = getAuth(app),
    db = getDatabase(app);
  const workspace = (uid) => db.ref("fireline/workspaces/" + uid);
  const store = {
    async read(uid) {
      return (await workspace(uid).get()).val();
    },
    async version(uid) {
      return (await workspace(uid).child("version").get()).val();
    },
    async commit(uid, version, body) {
      const result = await workspace(uid).transaction(
        (old) => {
          if ((old?.version ?? 0) !== version && old !== null) return;
          // A transaction may start with a cold cache. A server conflict retries with the stored version.
          return { version: version + 1, body };
        },
        undefined,
        false,
      );
      return result.committed;
    },
  };
  async function identify(header) {
    if (!header?.startsWith("Bearer ")) return null;
    const token = await auth.verifyIdToken(header.slice(7), true);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(token.uid)) return null;
    return {
      id: token.uid,
      role: token.firelineCommand === true ? "command" : "operator",
    };
  }
  return { config, auth, store, identify, close: () => deleteApp(app) };
}
