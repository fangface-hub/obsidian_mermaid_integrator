const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

const source = fs.readFileSync(path.join(__dirname, "../main.ts"), "utf8");
const { code } = esbuild.transformSync(
  `${source}\nexport { applyMermaidMetadata, extractMermaidMetadata, MermaidIntegratorSettingTab };`,
  { loader: "ts", format: "cjs" }
);
const pluginModule = { exports: {} };
const mockRequire = (name) => name === "obsidian"
  ? { Plugin: class {}, PluginSettingTab: class {} }
  : require(name);
new Function("require", "module", "exports", code)(mockRequire, pluginModule, pluginModule.exports);
const { applyMermaidMetadata, extractMermaidMetadata, MermaidIntegratorSettingTab } = pluginModule.exports;

function element(initialStyles = {}) {
  const styles = { ...initialStyles };
  const classes = new Set();
  return {
    styles,
    classes,
    dataset: {},
    setCssProps: (props) => Object.assign(styles, props),
    addClass: (...names) => names.forEach((name) => classes.add(name)),
    removeClass: (...names) => names.forEach((name) => classes.delete(name))
  };
}

test("metadata preserves Pele color variables and existing styles across repeated applications", () => {
  const svg = element({ "--_fg": "var(--pele-fg,#1f1f1f)", "--_bg": "var(--pele-bg,#fff)", "max-width": "100%" });
  const container = element({ overflow: "hidden" });
  container.querySelector = () => svg;
  const metadata = extractMermaidMetadata("%% @meta data-align:center; data-width:80%; data-margin:0 auto; data-background:#fff; data-zoom:1.2;\nflowchart TD");

  applyMermaidMetadata(container, metadata);
  applyMermaidMetadata(container, metadata);

  assert.equal(svg.styles["--_fg"], "var(--pele-fg,#1f1f1f)");
  assert.equal(svg.styles["--_bg"], "var(--pele-bg,#fff)");
  assert.equal(svg.styles["max-width"], "100%");
  assert.equal(svg.styles.transform, "scale(1.2)");
  assert.equal(container.styles.overflow, "hidden");
  assert.equal(container.styles.width, "80%");
  assert.equal(container.styles.margin, "0 auto");
  assert.equal(container.styles.background, "#fff");
  assert.deepEqual([...svg.classes].sort(), [
    "mermaid-integrator-align",
    "mermaid-integrator-align-center",
    "mermaid-integrator-width",
    "mermaid-integrator-zoom"
  ]);
});

test("original width leaves SVG sizing untouched and alignment can change", () => {
  const svg = element({ width: "500px" });
  const container = element();
  container.querySelector = () => svg;
  applyMermaidMetadata(container, { width: "original", align: "left" });
  applyMermaidMetadata(container, { width: "original", align: "right" });
  assert.equal(svg.styles.width, "500px");
  assert.equal(svg.classes.has("mermaid-integrator-width"), false);
  assert.equal(svg.classes.has("mermaid-integrator-align-left"), false);
  assert.equal(svg.classes.has("mermaid-integrator-align-right"), true);
});

test("the searchable direction setting renders the saved value and persists changes", async () => {
  let saved = 0;
  const plugin = { settings: { defaultDirection: "LR" }, saveSettings: async () => { saved += 1; } };
  const tab = new MermaidIntegratorSettingTab({}, plugin);
  const definition = tab.getSettingDefinitions().find((item) => item.name === "Default flow direction");
  let selected;
  let onChange;
  const dropdown = {
    addOption: () => dropdown,
    setValue: (value) => { selected = value; return dropdown; },
    onChange: (callback) => { onChange = callback; return dropdown; }
  };
  definition.render({ addDropdown: (callback) => callback(dropdown) });
  assert.equal(selected, "LR");
  await onChange("TD");
  assert.equal(plugin.settings.defaultDirection, "TD");
  assert.equal(saved, 1);
});
