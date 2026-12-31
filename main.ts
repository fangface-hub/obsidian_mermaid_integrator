import { autocompletion, snippet, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState, StateField, type Extension } from "@codemirror/state";
import { EditorView, showPanel, type Panel } from "@codemirror/view";
import {
    App,
    Editor,
    MarkdownView,
    Notice,
    Plugin,
    PluginSettingTab,
    TFile,
    normalizePath,
    setIcon
} from "obsidian";

  declare const __MERMAID_INTEGRATOR_BUILD_ID__: string;
  declare const __MERMAID_INTEGRATOR_BUILD_VERSION__: string;
  declare const __MERMAID_INTEGRATOR_DEBUG_LOG_ENABLED__: boolean;

type MermaidDirection = "TD" | "LR";

interface MermaidIntegratorSettings {
  defaultDirection: MermaidDirection;
  showToolbar: boolean;
}

interface MermaidBlockInfo {
  metadata: MermaidMetadata;
}

const DEFAULT_SETTINGS: MermaidIntegratorSettings = {
  defaultDirection: "TD",
  showToolbar: true
};

const FALLBACK_RETRY_MAX_ATTEMPTS = 30;
const FALLBACK_INITIAL_DELAY_MS = 30;
const FALLBACK_RETRY_DELAY_MS = 80;
const FALLBACK_SETTLE_DELAYS_MS = [320, 900];

const MERMAID_KEYWORD_OPTIONS: Completion[] = [
  { label: "flowchart", type: "keyword" },
  { label: "graph", type: "keyword" },
  { label: "sequenceDiagram", type: "keyword" },
  { label: "classDiagram", type: "keyword" },
  { label: "stateDiagram-v2", type: "keyword" },
  { label: "erDiagram", type: "keyword" },
  { label: "journey", type: "keyword" },
  { label: "gantt", type: "keyword" },
  { label: "pie", type: "keyword" },
  { label: "mindmap", type: "keyword" },
  { label: "timeline", type: "keyword" },
  { label: "gitGraph", type: "keyword" },
  { label: "quadrantChart", type: "keyword" },
  { label: "requirementDiagram", type: "keyword" },
  { label: "C4Context", type: "keyword" },
  { label: "sankey-beta", type: "keyword" },
  { label: "xychart-beta", type: "keyword" },
  { label: "block-beta", type: "keyword" },
  { label: "kanban", type: "keyword" },
  { label: "packet-beta", type: "keyword" },
  { label: "architecture-beta", type: "keyword" },
  { label: "subgraph", type: "keyword" },
  { label: "direction", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "style", type: "keyword" },
  { label: "linkStyle", type: "keyword" },
  { label: "click", type: "keyword" },
  { label: "data-align", type: "property" },
  { label: "data-width", type: "property" },
  { label: "data-margin", type: "property" },
  { label: "data-background", type: "property" },
  { label: "data-zoom", type: "property" },
  { label: "data-interactive", type: "property" },
  { label: "data-theme", type: "property" }
];

const MERMAID_WORD_RE = /[A-Za-z][A-Za-z0-9_-]*/;

function isInsideMermaidFence(state: EditorState, pos: number): boolean {
  const textBeforeCursor = state.doc.sliceString(0, pos);
  const lines = textBeforeCursor.split("\n");
  let inMermaidFence = false;

  for (const line of lines) {
    const match = line.match(/^```\s*([A-Za-z0-9_-]+)?\s*$/);
    if (!match) {
      continue;
    }

    if (!inMermaidFence) {
      inMermaidFence = (match[1] ?? "").toLowerCase() === "mermaid";
    } else {
      inMermaidFence = false;
    }
  }

  return inMermaidFence;
}

function mermaidKeywordCompletion(context: CompletionContext): CompletionResult | null {
  if (!isInsideMermaidFence(context.state, context.pos)) {
    return null;
  }

  const word = context.matchBefore(MERMAID_WORD_RE);
  if (!word && !context.explicit) {
    return null;
  }

  return {
    from: word ? word.from : context.pos,
    options: MERMAID_KEYWORD_OPTIONS,
    validFor: MERMAID_WORD_RE
  };
}

function isInsideMermaidFenceText(source: string, offset: number): boolean {
  const textBeforeCursor = source.slice(0, Math.max(0, offset));
  const lines = textBeforeCursor.split("\n");
  let inMermaidFence = false;

  for (const line of lines) {
    const match = line.match(/^```\s*([A-Za-z0-9_-]+)?\s*$/);
    if (!match) {
      continue;
    }

    if (!inMermaidFence) {
      inMermaidFence = (match[1] ?? "").toLowerCase() === "mermaid";
    } else {
      inMermaidFence = false;
    }
  }

  return inMermaidFence;
}

interface ToolbarTemplate {
  title: string;
  icon: string;
  template: string;
}

const MERMAID_TOOLBAR_TEMPLATES: readonly ToolbarTemplate[] = [
  { title: "Flowchart", icon: "workflow", template: "flowchart TD\n  ${A}[${Start}] --> ${B}[${End}]\n" },
  { title: "Sequence diagram", icon: "messages-square", template: "sequenceDiagram\n  participant ${A}\n  participant ${B}\n  ${A}->>${B}: ${message}\n" },
  { title: "Class diagram", icon: "boxes", template: "classDiagram\n  class ${Name} {\n    +${field}\n    +${method}()\n  }\n" },
  { title: "State diagram", icon: "toggle-right", template: "stateDiagram-v2\n  [*] --> ${State}\n  ${State} --> [*]\n" },
  { title: "ER diagram", icon: "database", template: "erDiagram\n  ${CUSTOMER} ||--o{ ${ORDER} : places\n" },
  { title: "Gantt chart", icon: "calendar-range", template: "gantt\n  title ${Title}\n  dateFormat YYYY-MM-DD\n  section ${Section}\n  ${Task} :a1, ${2025-01-01}, ${7d}\n" },
  { title: "Pie chart", icon: "pie-chart", template: "pie title ${Title}\n  \"${A}\" : ${40}\n  \"${B}\" : ${60}\n" },
  { title: "User journey", icon: "route", template: "journey\n  title ${Title}\n  section ${Section}\n    ${Task}: ${5}: ${Me}\n" },
  { title: "Mindmap", icon: "git-fork", template: "mindmap\n  root((${Root}))\n    ${Topic1}\n    ${Topic2}\n" },
  { title: "Timeline", icon: "history", template: "timeline\n  title ${Title}\n  ${2025} : ${Event}\n" },
  { title: "Git graph", icon: "git-branch", template: "gitGraph\n  commit\n  branch ${develop}\n  checkout ${develop}\n  commit\n  checkout main\n  merge ${develop}\n" },
  { title: "Quadrant chart", icon: "layout-grid", template: "quadrantChart\n  title ${Title}\n  x-axis Low --> High\n  y-axis Low --> High\n  ${Item}: [${0.5}, ${0.5}]\n" },
  { title: "Requirement diagram", icon: "clipboard-list", template: "requirementDiagram\n  requirement ${req} {\n    id: 1\n    text: ${text}\n    risk: low\n    verifymethod: test\n  }\n" },
  { title: "C4 context", icon: "layers", template: "C4Context\n  title ${Title}\n  Person(${user}, \"${User}\")\n  System(${sys}, \"${System}\")\n  Rel(${user}, ${sys}, \"Uses\")\n" },
  { title: "Sankey", icon: "waves", template: "sankey-beta\n\n${Source},${Target},${10}\n" },
  { title: "XY chart", icon: "bar-chart-3", template: "xychart-beta\n  title \"${Title}\"\n  x-axis [${a}, ${b}, ${c}]\n  bar [${1}, ${2}, ${3}]\n" },
  { title: "Block diagram", icon: "square-stack", template: "block-beta\n  columns 2\n  ${A} ${B}\n" },
  { title: "Kanban", icon: "kanban", template: "kanban\n  ${Todo}\n    ${task1}[${Task}]\n" },
  { title: "Architecture", icon: "server", template: "architecture-beta\n  group ${api}(cloud)[${API}]\n  service ${db}(database)[${Database}] in ${api}\n" },
  { title: "Packet", icon: "network", template: "packet-beta\n  title ${Title}\n  0-15: \"${Source Port}\"\n  16-31: \"${Destination Port}\"\n" },
  { title: "Node", icon: "square", template: "${id}[${label}]" },
  { title: "Arrow", icon: "arrow-right", template: " --> " },
  { title: "Subgraph", icon: "group", template: "subgraph ${title}\n  ${content}\nend\n" },
  { title: "Note", icon: "sticky-note", template: "%% ${comment}" }
];

function mermaidToolbarPanel(view: EditorView): Panel {
  const dom = createDiv({ cls: "mermaid-integrator-toolbar" });
  for (const item of MERMAID_TOOLBAR_TEMPLATES) {
    const button = dom.createEl("button", {
      cls: "mermaid-integrator-toolbar-button",
      attr: { "aria-label": item.title }
    });
    button.type = "button";
    button.title = item.title;
    setIcon(button, item.icon);
    // Keep editor focus and selection when clicking.
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      const { from, to } = view.state.selection.main;
      snippet(item.template)(view, null, from, to);
      view.focus();
    });
  }
  return { dom, top: true };
}

const mermaidToolbarExtension: Extension = StateField.define<boolean>({
  create: (state) => isInsideMermaidFence(state, state.selection.main.head),
  update: (value, tr) =>
    tr.docChanged || tr.selection ? isInsideMermaidFence(tr.state, tr.state.selection.main.head) : value,
  provide: (field) => showPanel.from(field, (active) => (active ? mermaidToolbarPanel : null))
});

const mermaidAutocompleteExtension: Extension = [
  autocompletion(),
  EditorState.languageData.of(() => [{ autocomplete: mermaidKeywordCompletion }])
];

interface MermaidMetadata {
  align?: string;
  width?: string;
  margin?: string;
  background?: string;
  zoom?: string;
  interactive?: string;
  theme?: string;
}

function parseMetadataPairs(metaBody: string): MermaidMetadata {
  const metadata: MermaidMetadata = {};
  const declarations = metaBody
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  for (const declaration of declarations) {
    const separatorIndex = declaration.indexOf(":");
    if (separatorIndex <= 0) {
      continue;
    }

    const rawKey = declaration.slice(0, separatorIndex).trim().toLowerCase();
    const value = declaration.slice(separatorIndex + 1).trim();
    if (!value) {
      continue;
    }

    if (rawKey === "data-align") {
      metadata.align = value;
    } else if (rawKey === "data-width") {
      metadata.width = value;
    } else if (rawKey === "data-margin") {
      metadata.margin = value;
    } else if (rawKey === "data-background") {
      metadata.background = value;
    } else if (rawKey === "data-zoom") {
      metadata.zoom = value;
    } else if (rawKey === "data-interactive") {
      metadata.interactive = value;
    } else if (rawKey === "data-theme") {
      metadata.theme = value;
    }
  }

  return metadata;
}

function extractMermaidMetadata(source: string): MermaidMetadata {
  const metadata: MermaidMetadata = {};
  const lines = source.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(/^%%\s*@meta\s+(.+)$/i);
    if (!match) {
      continue;
    }

    Object.assign(metadata, parseMetadataPairs(match[1]));
  }

  return metadata;
}

function extractMermaidBlocks(source: string): MermaidBlockInfo[] {
  const blocks: MermaidBlockInfo[] = [];
  const blockPattern = /```\s*mermaid\s*\r?\n([\s\S]*?)\r?\n```/gi;
  let match: RegExpExecArray | null;

  while ((match = blockPattern.exec(source)) !== null) {
    const blockSource = match[1] ?? "";
    blocks.push({ metadata: extractMermaidMetadata(blockSource) });
  }

  return blocks;
}

function sanitizeCssValue(value: string): string {
  return value.replace(/[{}<>"']/g, "").trim();
}

function applyAlignment(svg: SVGElement, alignValue: string): void {
  const normalized = alignValue.toLowerCase();
  svg.addClass("mermaid-integrator-align");
  svg.removeClass("mermaid-integrator-align-left", "mermaid-integrator-align-center", "mermaid-integrator-align-right");
  if (normalized === "left" || normalized === "center" || normalized === "right") {
    svg.addClass(`mermaid-integrator-align-${normalized}`);
  }
}

function applyMermaidMetadata(container: HTMLElement, metadata: MermaidMetadata): void {
  const svgTarget = container.querySelector("svg");

  if (metadata.align) {
    container.dataset.align = metadata.align;
    if (svgTarget) applyAlignment(svgTarget, metadata.align);
  }

  if (metadata.width) {
    container.dataset.width = metadata.width;
    if (metadata.width.toLowerCase() !== "original") {
      const normalizedWidth = sanitizeCssValue(metadata.width);
      container.setCssProps({ width: normalizedWidth });
      svgTarget?.addClass("mermaid-integrator-width");
    }
  }

  if (metadata.margin) {
    container.dataset.margin = metadata.margin;
    container.setCssProps({ margin: sanitizeCssValue(metadata.margin) });
  }

  if (metadata.background) {
    container.dataset.background = metadata.background;
    container.setCssProps({ background: sanitizeCssValue(metadata.background) });
  }

  if (metadata.zoom) {
    container.dataset.zoom = metadata.zoom;
    svgTarget?.setCssProps({ transform: `scale(${sanitizeCssValue(metadata.zoom)})` });
    svgTarget?.addClass("mermaid-integrator-zoom");
  }

  if (metadata.interactive) {
    container.dataset.interactive = metadata.interactive;
  }

  if (metadata.theme) {
    container.dataset.theme = metadata.theme;
  }
}

function hasMetadata(metadata: MermaidMetadata): boolean {
  return Object.values(metadata).some((value) => typeof value === "string" && value.length > 0);
}

function isVisibleMermaidTarget(target: HTMLElement): boolean {
  if (!target.isConnected) {
    return false;
  }

  if (target.closest(".is-hidden") || target.getAttribute("aria-hidden") === "true") {
    return false;
  }

  return target.getClientRects().length > 0;
}

function shouldScheduleSettleApply(reason: string): boolean {
  return reason !== "heartbeat_5s";
}

function isEditorLike(value: unknown): value is Editor {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<Editor>;
  return typeof candidate.getValue === "function"
    && typeof candidate.getCursor === "function"
    && typeof candidate.posToOffset === "function";
}

export default class MermaidIntegratorPlugin extends Plugin {
  settings: MermaidIntegratorSettings = { ...DEFAULT_SETTINGS };
  private debugLogPath = "";
  private debugLogQueue: Promise<void> = Promise.resolve();
  private readonly buildId = __MERMAID_INTEGRATOR_BUILD_ID__;
  private readonly buildVersion = __MERMAID_INTEGRATOR_BUILD_VERSION__;
  private readonly debugLogEnabled = __MERMAID_INTEGRATOR_DEBUG_LOG_ENABLED__;
  private fallbackTimer: number | null = null;
  private fallbackRetryTimer: number | null = null;
  private fallbackSettleTimers: number[] = [];
  private wasInsideMermaidFence = false;
  private readonly toolbarExtensions: Extension[] = [];

  async onload(): Promise<void> {
    await this.loadSettings();
    if (this.debugLogEnabled) {
      this.debugLogPath = normalizePath(`${this.app.vault.configDir}/plugins/${this.manifest.id}/mermaid-integrator-debug.log`);
    }
    this.enqueueDebugLog("plugin_onload", {
      manifestId: this.manifest.id,
      manifestVersion: this.manifest.version,
      buildVersion: this.buildVersion,
      buildId: this.buildId,
      debugLogPath: this.debugLogPath
    });
    this.registerEditorExtension(mermaidAutocompleteExtension);
    this.refreshToolbarExtension();
    this.registerEditorExtension(this.toolbarExtensions);
    this.registerEditorExtension(EditorView.updateListener.of((update) => {
      if (update.selectionSet && update.view.hasFocus) {
        this.handleMermaidFenceState(isInsideMermaidFence(update.state, update.state.selection.main.head), "editor_selection_change");
      }
    }));

    this.registerEvent(this.app.workspace.on("layout-change", () => {
      this.enqueueDebugLog("layout_change");
      this.scheduleFallbackApply("layout_change");
    }));

    this.registerEvent(this.app.workspace.on("active-leaf-change", () => {
      this.wasInsideMermaidFence = false;
      this.enqueueDebugLog("active_leaf_change");
      this.scheduleFallbackApply("active_leaf_change");
    }));

    this.registerEvent(this.app.workspace.on("file-open", () => {
      this.wasInsideMermaidFence = false;
      this.enqueueDebugLog("file_open");
      this.scheduleFallbackApply("file_open");
    }));

    this.registerEvent(this.app.workspace.on("editor-change", (editor) => {
      this.handleEditorFenceStateTransition(editor, "editor_change");
    }));

    this.app.workspace.onLayoutReady(() => {
      this.enqueueDebugLog("layout_ready");
      this.scheduleFallbackApply("layout_ready");
    });

    window.setTimeout(() => {
      this.enqueueDebugLog("heartbeat_5s");
      this.scheduleFallbackApply("heartbeat_5s");
    }, 5000);

    this.addCommand({
      id: "wrap-selection-with-mermaid-code-block",
      name: "Wrap selection with Mermaid code block",
      editorCallback: (editor: Editor) => {
        const selected = editor.getSelection();
        const fallback = this.createDefaultDiagram();
        const body = selected.trim().length > 0 ? selected : fallback;
        const wrapped = `\`\`\`mermaid\n${body}\n\`\`\``;
        editor.replaceSelection(wrapped);

        if (selected.trim().length === 0) {
          new Notice("Inserted Mermaid template code block.");
        }
      }
    });

    this.addCommand({
      id: "insert-mermaid-flow-template",
      name: "Insert Mermaid flowchart template",
      editorCallback: (editor: Editor) => {
        editor.replaceSelection(this.createDefaultDiagram());
      }
    });

    this.addSettingTab(new MermaidIntegratorSettingTab(this.app, this));
  }

  onunload(): void {
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }

    if (this.fallbackRetryTimer !== null) {
      window.clearTimeout(this.fallbackRetryTimer);
      this.fallbackRetryTimer = null;
    }

    this.clearFallbackSettleTimers();
  }

  private createDefaultDiagram(): string {
    return [
      `flowchart ${this.settings.defaultDirection}`,
      "  Start([Start]) --> Decide{Need details?}",
      "  Decide -->|Yes| Detail[Add nodes and labels]",
      "  Decide -->|No| End([End])",
      "  Detail --> End"
    ].join("\n");
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<MermaidIntegratorSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded ?? {});
  }

  // Mutates the registered extension array in place, then asks open editors to reconfigure.
  refreshToolbarExtension(): void {
    this.toolbarExtensions.length = 0;
    if (this.settings.showToolbar) {
      this.toolbarExtensions.push(mermaidToolbarExtension);
    }
    this.app.workspace.updateOptions();
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private enqueueDebugLog(event: string, payload?: Record<string, unknown>): void {
    if (!this.debugLogEnabled) {
      return;
    }

    const timestamp = new Date().toISOString();
    const serialized = payload ? JSON.stringify(payload) : "";
    const line = serialized.length > 0
      ? `[${timestamp}] ${event} ${serialized}\n`
      : `[${timestamp}] ${event}\n`;

    this.debugLogQueue = this.debugLogQueue.then(async () => {
      if (!this.debugLogPath) {
        return;
      }

      try {
        const exists = await this.app.vault.adapter.exists(this.debugLogPath);
        if (exists) {
          await this.app.vault.adapter.append(this.debugLogPath, line);
        } else {
          await this.app.vault.adapter.write(this.debugLogPath, line);
        }
      } catch {
        // Avoid breaking rendering when logging fails.
      }
    });
  }

  private scheduleFallbackApply(reason: string): void {
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
    }

    if (this.fallbackRetryTimer !== null) {
      window.clearTimeout(this.fallbackRetryTimer);
      this.fallbackRetryTimer = null;
    }

    this.clearFallbackSettleTimers();

    this.fallbackTimer = window.setTimeout(() => {
      this.fallbackTimer = null;
      void this.applyMetadataFromActiveFile(reason, 0);
    }, FALLBACK_INITIAL_DELAY_MS);

    if (!shouldScheduleSettleApply(reason)) {
      return;
    }

    for (let index = 0; index < FALLBACK_SETTLE_DELAYS_MS.length; index += 1) {
      const delayMs = FALLBACK_SETTLE_DELAYS_MS[index];
      const settleTimer = window.setTimeout(() => {
        this.fallbackSettleTimers = this.fallbackSettleTimers.filter((timer) => timer !== settleTimer);
        this.enqueueDebugLog("fallback_settle_apply", {
          reason,
          phase: index + 1,
          delayMs
        });
        void this.applyMetadataFromActiveFile(`${reason}_settle${index + 1}`, 0);
      }, delayMs);
      this.fallbackSettleTimers.push(settleTimer);
    }
  }

  private clearFallbackSettleTimers(): void {
    for (const timer of this.fallbackSettleTimers) {
      window.clearTimeout(timer);
    }
    this.fallbackSettleTimers = [];
  }

  private handleEditorFenceStateTransition(editor: unknown, source: string): void {
    if (!isEditorLike(editor)) {
      return;
    }

    this.handleMermaidFenceState(this.isCursorInsideMermaidFence(editor), source);
  }

  private handleMermaidFenceState(current: boolean, source: string): void {
    if (this.wasInsideMermaidFence && !current) {
      this.enqueueDebugLog("editor_leave_mermaid_fence", { source });
      this.scheduleFallbackApply("editor_leave_mermaid_fence");
    }

    this.wasInsideMermaidFence = current;
  }

  private isCursorInsideMermaidFence(editor: Editor): boolean {
    const text = editor.getValue();
    const cursor = editor.getCursor();
    const offset = editor.posToOffset(cursor);
    return isInsideMermaidFenceText(text, offset);
  }

  private async applyMetadataFromActiveFile(reason: string, attempt: number): Promise<void> {
    const activeFile = this.app.workspace.getActiveFile();
    if (!activeFile || activeFile.extension !== "md") {
      this.enqueueDebugLog("fallback_skip_no_markdown_file", { reason });
      return;
    }

    const markdownResult = await this.readActiveMarkdown(activeFile.path, reason);
    if (!markdownResult) {
      return;
    }
    const { markdown, source } = markdownResult;

    const blocks = extractMermaidBlocks(markdown);
    const { targets, rawTargetCount, visibleTargetCount } = this.findActiveViewMermaidTargets();
    this.enqueueDebugLog("fallback_scan", {
      reason,
      attempt,
      source,
      file: activeFile.path,
      blockCount: blocks.length,
      targetCount: targets.length,
      rawTargetCount,
      visibleTargetCount
    });

    if (blocks.length === 0) {
      return;
    }

    if (targets.length < blocks.length) {
      if (attempt >= FALLBACK_RETRY_MAX_ATTEMPTS) {
        this.enqueueDebugLog("fallback_give_up", {
          reason,
          attempt,
          file: activeFile.path,
          blockCount: blocks.length,
          targetCount: targets.length
        });
        return;
      }

      this.enqueueDebugLog("fallback_wait_targets", {
        reason,
        attempt,
        file: activeFile.path,
        blockCount: blocks.length,
        targetCount: targets.length
      });

      this.fallbackRetryTimer = window.setTimeout(() => {
        this.fallbackRetryTimer = null;
        void this.applyMetadataFromActiveFile(reason, attempt + 1);
      }, FALLBACK_RETRY_DELAY_MS);
      return;
    }

    const count = Math.min(blocks.length, targets.length);
    for (let index = 0; index < count; index += 1) {
      const metadata = blocks[index].metadata;
      if (!hasMetadata(metadata)) {
        continue;
      }

      applyMermaidMetadata(targets[index], metadata);
      this.enqueueDebugLog("fallback_applied", {
        index,
        metadata,
        containerStyle: targets[index].getAttribute("style") ?? "",
        svgStyle: targets[index].querySelector("svg")?.getAttribute("style") ?? ""
      });
    }
  }

  private async readActiveMarkdown(filePath: string, reason: string): Promise<{ markdown: string; source: string } | null> {
    const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (activeView?.file?.path === filePath) {
      const editorText = activeView.editor?.getValue();
      if (typeof editorText === "string" && editorText.length > 0) {
        return { markdown: editorText, source: "editor" };
      }

      const viewData = (activeView as unknown as { data?: string }).data;
      if (typeof viewData === "string" && viewData.length > 0) {
        return { markdown: viewData, source: "view_data" };
      }
    }

    try {
      const file = this.app.vault.getAbstractFileByPath(filePath);
      if (!(file instanceof TFile) || file.extension !== "md") {
        this.enqueueDebugLog("fallback_read_failed", {
          reason,
          path: filePath,
          error: "active file not found in vault"
        });
        return null;
      }

      return {
        markdown: await this.app.vault.cachedRead(file),
        source: "cache"
      };
    } catch (error) {
      this.enqueueDebugLog("fallback_read_failed", {
        reason,
        path: filePath,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    }
  }

  private findActiveViewMermaidTargets(): {
    targets: HTMLElement[];
    rawTargetCount: number;
    visibleTargetCount: number;
  } {
    const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!activeView) {
      return { targets: [], rawTargetCount: 0, visibleTargetCount: 0 };
    }

    const allTargets = Array.from(activeView.containerEl.querySelectorAll<HTMLElement>("div.mermaid"))
      .filter((target) => target.isConnected);
    const visibleTargets = allTargets.filter((target) => isVisibleMermaidTarget(target));

    return {
      targets: visibleTargets.length > 0 ? visibleTargets : allTargets,
      rawTargetCount: allTargets.length,
      visibleTargetCount: visibleTargets.length
    };
  }
}

class MermaidIntegratorSettingTab extends PluginSettingTab {
  plugin: MermaidIntegratorPlugin;

  constructor(app: App, plugin: MermaidIntegratorPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions() {
    return [{
      name: "Show template toolbar",
      desc: "Show a toolbar of diagram templates while editing mermaid code blocks.",
      render: (setting: import("obsidian").Setting) => {
        setting.addToggle((toggle) => {
          toggle
            .setValue(this.plugin.settings.showToolbar)
            .onChange(async (value: boolean) => {
              this.plugin.settings.showToolbar = value;
              await this.plugin.saveSettings();
              this.plugin.refreshToolbarExtension();
            });
        });
      }
    }, {
      name: "Default flow direction",
      desc: "Direction used by the inserted Mermaid template.",
      render: (setting: import("obsidian").Setting) => {
        setting.addDropdown((dropdown) => {
          dropdown
            .addOption("TD", "Top to bottom (td)")
            .addOption("LR", "Left to right (lr)")
            .setValue(this.plugin.settings.defaultDirection)
            .onChange(async (value: string) => {
              if (value !== "TD" && value !== "LR") return;
              this.plugin.settings.defaultDirection = value;
              await this.plugin.saveSettings();
            });
        });
      }
    }];
  }
}
