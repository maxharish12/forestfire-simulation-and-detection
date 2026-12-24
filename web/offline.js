export const local = true;
async function request(path, body) {
  const r = await fetch("/api/" + path, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "X-Fireline": "1", "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Sign in again.");
  return data;
}
export const explain = (e) => e.message;
export async function initialize() {
  const info = await request("me");
  return info.signed ? { displayName: info.display } : null;
}
export async function login(email, password, remember, admin) {
  const code = admin
    ? prompt("Six-digit command code from the local server terminal")
    : "";
  await request("login", { email, password, remember, admin, code });
  location.replace("/");
}
export async function register(name, email, password) {
  const result = await request("register", { name, email, password });
  prompt(
    "Store this local account recovery key privately before continuing.",
    result.recovery,
  );
  await login(email, password, false, false);
}
export async function reset(email) {
  if (!email) throw Error("Enter the email of your local account first.");
  const key = prompt("Enter your saved recovery key");
  const password = document.getElementById("user-password").value;
  if (password.length < 10)
    throw Error(
      "Enter a new password of at least 10 characters in the password box first.",
    );
  const result = await request("recover", { email, password, key });
  prompt("Save this new recovery key privately.", result.recovery);
  return "Password changed. Sign in with the new password.";
}
export async function logout() {
  await request("logout", {});
  location.replace("/");
}
export const sessionToken = async () => null;
export function follow(change, connected) {
  const timer = setInterval(() => connected(true), 3000);
  return () => clearInterval(timer);
}
