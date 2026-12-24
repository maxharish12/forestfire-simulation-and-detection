export const local = false;
import { initializeApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from "firebase/auth";
import {
  getDatabase,
  connectDatabaseEmulator,
  onValue,
  ref,
} from "firebase/database";
let auth,
  db,
  signedUid,
  authenticating = false;
export async function initialize() {
  const response = await fetch("/api/config", { cache: "no-store" });
  if (!response.ok)
    throw Object.assign(Error("Configuration unavailable."), {
      code: "workspace/unavailable",
    });
  const { emulate, ...options } = await response.json();
  const fb = initializeApp(options);
  auth = getAuth(fb);
  if (emulate) connectAuthEmulator(auth, "http://127.0.0.1:9099");
  db = getDatabase(fb);
  if (emulate) connectDatabaseEmulator(db, "127.0.0.1", 9000);
  await auth.authStateReady();
  signedUid = auth.currentUser?.uid;
  onAuthStateChanged(auth, (user) => {
    if (!authenticating && user?.uid !== signedUid) location.replace("/");
  });
  return auth.currentUser;
}
export async function sessionToken() {
  const u = auth.currentUser;
  if (!u || u.uid !== signedUid) throw Error("Please sign in again.");
  return u.getIdToken();
}
export async function logout() {
  authenticating = true;
  try {
    await signOut(auth);
    location.replace("/");
  } catch (e) {
    authenticating = false;
    throw e;
  }
}
export async function register(name, email, password) {
  if (!name.trim()) throw Error("Please enter a name.");
  authenticating = true;
  try {
    await setPersistence(auth, browserSessionPersistence);
    const { user } = await createUserWithEmailAndPassword(
      auth,
      email.trim(),
      password,
    );
    try {
      await updateProfile(user, { displayName: name.trim() });
    } catch {
      console.warn("Profile update pending.");
    }
    location.replace("/");
  } catch (e) {
    authenticating = false;
    throw e;
  }
}
export async function login(email, password, remember, admin) {
  if (!email.trim() || !password)
    throw Error("Enter your email address and password.");
  authenticating = true;
  try {
    await setPersistence(
      auth,
      remember ? browserLocalPersistence : browserSessionPersistence,
    );
    const { user } = await signInWithEmailAndPassword(
      auth,
      email.trim(),
      password,
    );
    if (
      admin &&
      (await user.getIdTokenResult()).claims.firelineCommand !== true
    ) {
      await signOut(auth);
      throw Error("Command access is required. Sign in under Field Operator.");
    }
    location.replace("/");
  } catch (e) {
    authenticating = false;
    throw e;
  }
}
export async function reset(email) {
  if (!email.trim()) throw Error("Enter your email address first.");
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (e) {
    if (e.code !== "auth/user-not-found") throw e;
  }
}
export function follow(versionChanged, connection, failed) {
  let stopped = false;
  const status = onValue(ref(db, ".info/connected"), (s) => {
    if (!stopped) connection(s.val() === true);
  });
  const version = onValue(
    ref(db, "fireline/workspaces/" + signedUid + "/version"),
    (snap) => {
      if (!stopped && snap.exists()) versionChanged(snap.val());
    },
    () => {
      stopped = true;
      status();
      failed();
    },
  );
  return () => {
    stopped = true;
    status();
    version();
  };
}
export function explain(e) {
  return (
    {
      "auth/invalid-email": "Enter a valid email address.",
      "auth/email-already-in-use": "Try signing in or resetting your password.",
      "auth/weak-password":
        "Choose a stronger password with at least 10 characters.",
      "auth/operation-not-allowed":
        "Enable Email/Password in Firebase Authentication.",
      "auth/network-request-failed":
        "Connection unavailable. Try again when online.",
      "auth/too-many-requests": "Too many attempts. Try again later.",
      "auth/invalid-api-key": "Check the Web API key in the local settings.",
      "auth/configuration-not-found":
        "Set up Firebase Authentication before signing in.",
    }[e.code] ||
    (e.code?.startsWith("auth/")
      ? "Sign-in failed. Check your email and password."
      : e.message)
  );
}
