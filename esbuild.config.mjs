import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const watch = process.argv.includes("--watch");
const debug = process.argv.includes("--debug");
const manifestPath = path.resolve("manifest.json");
const packagePath = path.resolve("package.json");

let manifest = null;
if (fs.existsSync(manifestPath)) {
  manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

const packageJson = fs.existsSync(packagePath)
  ? JSON.parse(fs.readFileSync(packagePath, "utf8"))
  : null;

const buildVersion =
  (manifest && typeof manifest.version === "string" ? manifest.version : null) ??
  (packageJson && typeof packageJson.version === "string" ? packageJson.version : "unknown");
const buildId = `${buildVersion}-${new Date().toISOString()}`;
const debugLogEnabled = watch || debug;

const context = await esbuild.context({
  entryPoints: ["main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "child_process", "@codemirror/state", "@codemirror/view"],
  define: {
    __MERMAID_INTEGRATOR_BUILD_ID__: JSON.stringify(buildId),
    __MERMAID_INTEGRATOR_BUILD_VERSION__: JSON.stringify(buildVersion),
    __MERMAID_INTEGRATOR_DEBUG_LOG_ENABLED__: JSON.stringify(debugLogEnabled)
  },
  format: "cjs",
  platform: "node",
  target: "es2020",
  outfile: "main.js",
  sourcemap: watch ? "inline" : false,
  logLevel: "info"
});

if (watch) {
  await context.watch();
  console.log("Watching for changes...");
} else {
  await context.rebuild();
  await context.dispose();
}
