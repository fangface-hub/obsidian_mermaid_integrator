# Mermaid Integrator

Edit [Mermaid](https://mermaid.js.org/) diagrams in Obsidian faster: insert templates, wrap selections in Mermaid code blocks, and control the size and alignment of rendered diagrams with simple metadata.

Requires Obsidian 1.16.0 or later. Works on desktop and mobile.

## Installation

1. Open **Settings → Community plugins** and turn off Restricted mode.
1. Click **Browse**, search for **Mermaid Integrator**, then click **Install**.
1. Click **Enable**.

![Mermaid Integrator enabled in Community plugins](docs/images/install.png)

## Usage

### 1. Wrap selected text in a Mermaid code block

1. Select text in the editor.
1. Open the command palette (`Ctrl/Cmd + P`).
1. Run **Mermaid Integrator: Wrap selection with Mermaid code block**.

![Wrap selection command](docs/images/wrap-selection.png)

### 2. Insert a flowchart template

1. Place the cursor where you want the diagram.
1. Open the command palette and run **Mermaid Integrator: Insert Mermaid flowchart template**.

![Insert flowchart template](docs/images/insert-template.png)

The flow direction of the inserted template (top-to-bottom or left-to-right) follows your settings.

### 3. Use the template toolbar

While the cursor is inside a `mermaid` code block, a toolbar of diagram templates is shown. Click a button to insert that template.

![Template toolbar](docs/images/toolbar.png)

### 4. Style diagrams with `%% @meta`

Add a `%% @meta` comment at the top of a Mermaid block to adjust how the diagram is rendered.

````markdown
```mermaid
%% @meta data-align:center; data-width:80%; data-margin:0 auto;
flowchart TD
   A[Start] --> B[End]
```
````

![Rendered diagram with metadata](docs/images/meta.png)

Rules:

- Start the line with `%% @meta`.
- Write `key:value;` pairs.
- Put the metadata before the Mermaid code.

| Metadata | Meaning | Example |
| --- | --- | --- |
| `data-align` | Horizontal alignment of the diagram. | `left`, `center`, `right` |
| `data-width` | Diagram width. Disables responsive `max-width: 100%` for that diagram. | `80%`, `600px`, `original` |
| `data-margin` | Outer margin of the diagram container. | `12px`, `0 auto` |
| `data-background` | Background color of the diagram container. | `#fff` |
| `data-zoom` | Zoom scale. | `1.2` |
| `data-interactive` | Adds a `data-interactive` attribute to the container. | `true` |
| `data-theme` | Adds a `data-theme` attribute to the container. | `dark` |

`data-width:original` keeps Mermaid's original width behavior.

## Settings

Open **Settings → Mermaid Integrator**.

![Settings](docs/images/settings.png)

| Setting | Description |
| --- | --- |
| Show template toolbar | Show the template toolbar while editing Mermaid code blocks. |
| Default flow direction | Direction used by the inserted template: top to bottom (`TD`) or left to right (`LR`). |

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md) for build, lint, and release instructions.

## License

See [LICENSE](LICENSE).
