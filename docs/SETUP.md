# Accounts, sync and deployment

[Project overview](../README.md) · [Demo guide](DEMO.md) · [Model and data](MODEL.md)

Run commands from the repository root. Choose local mode for a private practice session or Firebase for a workspace shared across your signed-in devices.

## Local mode without internet

With Node.js 24 LTS installed, double-click Start-Local.cmd on Windows or run `node local.mjs` and visit http://127.0.0.1:3001. This mode needs no package installation. The trained model, 100-run ensemble, adaptive crews, comparisons, map and sign-in work locally. Weather and satellite checks require a connection. Sign up separately, keep the recovery key private, and keep fireline.sqlite on this computer. To give a local account command access, stop the server, run `node local.mjs promote YOUR_EMAIL`, restart and use the code printed in the terminal. The local database and Firebase remain separate. There is no automatic upload or merging of local data.

## Start with Fireline Web

This repository links to [fireline-70f89](https://console.firebase.google.com/project/fireline-70f89/overview). The registered app is **Fireline Web**. Check that Email/Password is enabled before signing in. The Firebase CLI reads the project from `.firebaserc`. The backend reads the public app identifiers from [the project configuration](../backend/firebase-project.json).

1. Install Node.js 24 LTS and open the repository folder in your editor.
2. The [Singapore Realtime Database](https://console.firebase.google.com/project/fireline-70f89/database/fireline-70f89-default-rtdb/rules) is configured in `asia-southeast1`. Use the rules in [database.rules.json](../database.rules.json). The database rules allow a signed-in browser to read only its own workspace version. The authenticated backend handles all writes and full workspace reads. Setup uses the registered database URL automatically.
3. Use an existing Admin service account JSON for this project or obtain one privately from [Service accounts](https://console.firebase.google.com/project/fireline-70f89/settings/serviceaccounts/adminsdk). Keep it in a private folder outside the repository, such as `C:/Users/YourName/FirelineKeys/admin.json`. Never post the file or its contents in chat, Git, a web folder or shared archives.
4. On Windows, double-click **Start-Fireline.cmd**. Alternatively run these commands in the integrated terminal.

```sh
npm ci
npm run setup
npm start
```

Setup requests the **path** to the Admin JSON and uses the registered app ID to retrieve its web API key from Firebase. If the account cannot read web settings, copy only the `apiKey` value from [Project settings → General → Fireline Web](https://console.firebase.google.com/project/fireline-70f89/settings/general) into the local prompt. The web key goes to the browser. Admin credentials stay on the backend. Setup never overwrites an existing `.env`. If you already have one, check it against `.env.example` before restarting. To use a separate Firebase project, supply its own project ID, database URL, web key and Admin path together in `.env`. For CLI operations on another project always specify `--project` explicitly.

Open [THE FIRELINE](http://127.0.0.1:3000). Keep the terminal open. Stop the server with Ctrl+C.

## Sign in and verify sync

1. Create an account from Field Operator. Registration signs you in immediately. Returning users can select Sign in. Reset password sends a Firebase email to the address entered. Keep me signed in persists the session in that browser. Leave it unchecked on shared computers.
2. Open a second browser profile or private window at the same address and sign in with the same account. In the first window click Step Forward once. Both views should show the same new step and area. A view replaying earlier steps keeps its position. The server rejects simultaneous changes to a stale version and fetches the latest saved state.
3. Check Authentication → Users for your account. In Realtime Database → Data, look for fireline/workspaces/your-UID. Version increases on saved changes. The body field stores the scenario as JSON text to preserve the simulation arrays. A second account starts with a separate workspace.
4. The existing local SQLite accounts and runs are separate. They are never transferred automatically. Export any earlier run from its original edition if you want a record.
5. Use [the reference scenarios](SCENARIOS.md) for the five reference tests. Run `npm test` for the model and simulation checks. They work without cloud credentials.

The local server binds to 127.0.0.1. Two computers can sync by running their own trusted server instances with the same Firebase project and signing in as the same user. Do not distribute an Admin credential to end users. A public multi-user deployment needs a trusted HTTPS server. Static hosting alone cannot run the model or the Admin SDK.

## Command access

New users have operator access. The Command Administrator panel checks a server-managed Firebase role. The startup code applies only in local mode. To grant access, confirm the intended account's UID in Authentication → Users. Run the following locally as the project owner, replacing USER_UID with that exact UID.

```sh
npm run role -- command USER_UID
```

Run `npm run role -- operator USER_UID` to remove access. The command revokes old sessions, so sign in again after changing a role. The server enforces privileges on every action. Only the owner should run these commands.

## Test with emulators without a cloud project

Use Node.js 24 and Java 25. Run `npm ci` first. In one terminal start the Firebase CLI emulators.

```sh
npx --yes firebase-tools@16.0.1 emulators:start --project demo-fireline --only auth,database
```

In another terminal run `npm run test:firebase`. It uses isolated demo users and tests authentication, privacy rules, cross-session updates and stale writes. To browse a temporary test workspace use `npm run start:emulator`. Use a fresh browser profile when switching modes. Emulator accounts and data are temporary. Use `npm start` for your real project. Test mode always uses the local demo project and ignores .env.

## Deploy on Vercel

Use Node 24, the repository root, `npm run build` and the `dist` output directory. The Vercel function in `api/index.js` runs in Singapore. It uses the same simulation engine and authenticated workspace transactions as the local server. Only the files listed in [the build script](../scripts/build.mjs) become public static assets.

In the Fireline project settings, add `FIREBASE_SERVICE_ACCOUNT_JSON` as a **Sensitive** environment variable scoped to **Production**. Its value is the full JSON for the Fireline service account. Never commit the key, paste it into a support conversation, expose it to previews, or supply a Windows path to the hosted server. If the service account cannot read the registered app configuration, set `FIREBASE_WEB_API_KEY` for Production using the web app's public apiKey. Redeploy after any environment change. The server only passes the Firebase web configuration to browsers.

Run `npm ci` and `npm run check` before deploying. With the Firebase emulators running, `npm run test:firebase -- --hosted` tests the Vercel request handler against isolated demo accounts. Production sign-in and sync can be checked with the two-session test above. For automatic deployments, connect the repository under Project Settings → Git and select main as the production branch. For manual deployments, use the same Vercel project.

## Troubleshooting

- **Missing configuration** — run `npm run setup`. If .env exists check that the project ID, key, database URL and service-account path match.
- **Sign-in unavailable** — check Email/Password is enabled and the web API key belongs to that project. Check Firebase's email template settings and spam folder for reset mail.
- **Live sync unavailable** — publish the included rules to the correct Realtime Database. The UI periodically checks the server while a listener is unavailable.
- **Workspace unavailable** — check the Admin service account has access to Firebase Authentication and the selected database. Confirm that the database URL ends at the database host, without a path.
- **Port in use** — stop the old server or set PORT in .env and open the URL printed on startup.

## Firebase references

[Authentication](https://firebase.google.com/docs/auth/web/password-auth) · [Realtime Database](https://firebase.google.com/docs/database/web/read-and-write) · [Admin SDK](https://firebase.google.com/docs/admin/setup)
