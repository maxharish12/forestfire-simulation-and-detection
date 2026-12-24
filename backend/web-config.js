import { linkedProject } from "./settings.js";

// Only used at setup. Never return the Admin access token or raw API response.
async function getConfiguration(credential, request, url) {
  const { access_token } = await credential.getAccessToken();
  const result = await request(url, {
    headers: { Authorization: "Bearer " + access_token },
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!result.ok) throw Error("Firebase configuration is unavailable.");
  return result.json();
}

export async function fetchWebKey(credential, request = fetch) {
  const { projectId, appId } = linkedProject;
  const config = await getConfiguration(
    credential,
    request,
    `https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps/${appId}/config`,
  );
  if (
    config.projectId !== projectId ||
    config.appId !== appId ||
    !/^[A-Za-z0-9_-]{24,}$/.test(config.apiKey || "")
  )
    throw Error("Cannot verify the registered Fireline app.");
  return config.apiKey;
}

export async function fetchDatabaseURL(credential, request = fetch) {
  const number = linkedProject.appId.split(":")[1];
  const parent = "projects/" + number;
  const { instances = [] } = await getConfiguration(
    credential,
    request,
    `https://firebasedatabase.googleapis.com/v1beta/${parent}/locations/-/instances`,
  );
  const instance = instances.find(
    (db) =>
      db.project === parent &&
      db.type === "DEFAULT_DATABASE" &&
      db.state === "ACTIVE",
  );
  if (!instance?.databaseUrl)
    throw Error("No active default Realtime Database found.");
  const url = instance.databaseUrl.replace(/\/+$/, "");
  return url.startsWith("https://") ? url : "https://" + url;
}
