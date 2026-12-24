import { linkedProject } from "./settings.js";

// Only used at setup. Never return the Admin access token or raw API response.
export async function fetchWebKey(credential, request = fetch) {
  const { projectId, appId } = linkedProject;
  const url = `https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps/${appId}/config`;
  const { access_token } = await credential.getAccessToken();
  const result = await request(url, {
    headers: { Authorization: "Bearer " + access_token },
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!result.ok) throw Error("Firebase configuration is unavailable.");
  const config = await result.json();
  if (
    config.projectId !== projectId ||
    config.appId !== appId ||
    !/^[A-Za-z0-9_-]{24,}$/.test(config.apiKey || "")
  )
    throw Error("Cannot verify the registered Fireline app.");
  return config.apiKey;
}
