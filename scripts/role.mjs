import { connect } from "../backend/cloud.js";
const [role, uid] = process.argv.slice(2);
if (
  !["command", "operator"].includes(role) ||
  !/^[a-zA-Z0-9_-]{1,128}$/.test(uid || "")
)
  throw Error(
    "Run npm run role -- command USER_UID or npm run role -- operator USER_UID",
  );
const cloud = connect();
try {
  const user = await cloud.auth.getUser(uid);
  await cloud.auth.setCustomUserClaims(uid, {
    ...user.customClaims,
    firelineCommand: role === "command",
  });
  await cloud.auth.revokeRefreshTokens(uid);
  console.log("Role saved. Sign in again for the new permissions.");
} finally {
  await cloud.close();
}
