import { mkdir, copyFile } from "node:fs/promises";
import { build } from "esbuild";
await mkdir("dist", { recursive: true });
const files = [
  "index.html",
  "base.css",
  "style.css",
  "leaflet.css",
  "leaflet.js",
  "licenses.txt",
  "ooty.webp",
  "space-grotesk.woff2",
  "inter.woff2",
  "jetbrains-mono.woff2",
  "symbols.woff2",
];
await Promise.all(files.map((f) => copyFile("web/" + f, "dist/" + f)));
await build({
  entryPoints: ["web/app.js"],
  outfile: "dist/app.js",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  legalComments: "inline",
  minify: true,
});

// Vercel's Node loader cannot require the ESM-only jose entry from jwks-rsa.
// Supply that one CommonJS consumer with a bundled copy of its locked dependency.
if (process.env.VERCEL === "1") {
  const { createRequire } = await import("node:module");
  const { dirname, join } = await import("node:path");
  const { writeFile } = await import("node:fs/promises");
  const require = createRequire(import.meta.url);
  const parent = dirname(require.resolve("jwks-rsa/package.json"));
  const dir = join(parent, "node_modules", "jose");
  await mkdir(dir, { recursive: true });
  await build({
    entryPoints: [require.resolve("jose")],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node24",
    outfile: join(dir, "index.cjs"),
  });
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({ main: "index.cjs", private: true }),
  );
  console.log("Firebase server dependencies bundled");
  const consumer = createRequire(require.resolve("jwks-rsa"));
  if (typeof consumer("jose").importJWK !== "function")
    throw Error("Invalid auth bundle");
}
