import { connectHosted } from "../backend/cloud.js";
import { json, service } from "../backend/api.js";

let connection;
function cloud() {
  connection ??= connectHosted(process.env).catch((err) => {
    connection = undefined;
    throw err;
  });
  return connection;
}

const routes = new Set([
  "config",
  "me",
  "state",
  "terrain",
  "explain",
  "command",
  "weather",
  "observations",
]);
export async function handle(request, getCloud = cloud) {
  const { pathname } = new URL(request.url);
  const route = pathname.slice(5);
  if (!pathname.startsWith("/api/") || !routes.has(route)) return json({}, 404);
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return json({}, 403);
  if (request.method !== (route === "command" ? "POST" : "GET"))
    return json({}, 405);
  const auth = request.headers.get("authorization");
  if (route !== "config" && !auth?.startsWith("Bearer "))
    return json({ error: "Sign in to continue." }, 401);
  try {
    const backend = await getCloud();
    if (route === "config") return json(backend.config);
    let user;
    try {
      user = await backend.identify(auth);
    } catch (e) {
      if (
        !/^auth\/(id-token-(revoked|expired)|argument-error|invalid-id-token|user-disabled|user-not-found|invalid-argument)$/.test(
          e.code,
        )
      )
        throw e;
    }
    if (!user) return json({ error: "Please sign in again." }, 401);
    if (
      route === "command" &&
      Number(request.headers.get("content-length")) > 8192
    )
      return json({ error: "Request too large." }, 413);
    return await service(
      request,
      backend.store,
      user,
      process.env.FIRMS_MAP_KEY,
    );
  } catch (err) {
    const reason = [
      "Invalid Firebase configuration.",
      "Invalid web configuration.",
      "Firebase configuration is unavailable.",
      "Cannot verify the registered Fireline app.",
    ].includes(err?.message)
      ? err.message
      : /^[a-z-]+\/[a-z-]+$/.test(err?.code)
        ? err.code
        : "Service unavailable";
    console.error("Workspace request failed", route, reason);
    return json(
      { error: "Workspace temporarily unavailable. Please try again later." },
      503,
    );
  }
}
export default {
  fetch(request) {
    return handle(request);
  },
};
