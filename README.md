<div align="center">

# CraftGraph

**A local-first Crafting & Tech-Tree Graph Editor built for indie game developers.**

Design enemy resource drops, craftable items, and multi-rank permanent upgrades on a zoomable drafting canvas, catch broken recipes automatically, playtest your economy in a live **Player Crafting UI Preview**, and export clean, lossless JSON ready for **Godot 4**.

<p>
  <a href="https://snikkers00.github.io/CraftGraph/">
    <img alt="Live Demo" src="https://img.shields.io/badge/Live_Demo-Launch_CraftGraph-d98445?style=for-the-badge&labelColor=24211d" />
  </a>
  <a href="https://github.com/snikkers00/CraftGraph/actions/workflows/deploy-pages.yml">
    <img alt="Deploy Status" src="https://img.shields.io/github/actions/workflow/status/snikkers00/CraftGraph/deploy-pages.yml?branch=main&style=for-the-badge&label=Pages_Build&labelColor=24211d&color=62ad74" />
  </a>
  <a href="LICENSE">
    <img alt="MIT License" src="https://img.shields.io/badge/License-MIT-d4b98c?style=for-the-badge&labelColor=24211d" />
  </a>
</p>

<p>
  <img alt="TypeScript 5" src="https://img.shields.io/badge/TypeScript-5-6ca6a6?style=flat-square&logo=typescript&logoColor=ece6dc&labelColor=24211d" />
  <img alt="Vite 6" src="https://img.shields.io/badge/Vite-6-d4b98c?style=flat-square&logo=vite&logoColor=ece6dc&labelColor=24211d" />
  <img alt="Godot 4 Ready" src="https://img.shields.io/badge/Godot_4-JSON_Ready-6ca6a6?style=flat-square&logo=godotengine&logoColor=ece6dc&labelColor=24211d" />
  <img alt="Vitest" src="https://img.shields.io/badge/Vitest-50_Tests-62ad74?style=flat-square&logo=vitest&logoColor=ece6dc&labelColor=24211d" />
  <img alt="Vanilla DOM + SVG" src="https://img.shields.io/badge/Canvas-Vanilla_DOM_%2B_SVG-d98445?style=flat-square&labelColor=24211d" />
</p>

<p>
  <a href="https://snikkers00.github.io/CraftGraph/">Live Demo</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="#core-concepts">Core Concepts</a> ·
  <a href="#testing-with-the-player-crafting-ui-preview">Player Preview</a> ·
  <a href="#using-exported-json-in-godot-4">Godot 4 Export</a> ·
  <a href="#quick-start">Quick Start</a>
</p>

<br />

<img alt="CraftGraph — Node Graph Editor and Multi-Rank Inspector" src="docs/images/craftgraph-editor.png" width="100%" />
<sub><em>Bone Charm Reliquary preset on the drafting canvas with Cooldown Shield selected in the right Inspector.</em></sub>

</div>

<br />

No account, login, or backend database required — your work auto-saves in your browser and round-trips directly with `.json` files in your game project.

---

## Highlights

- **Bespoke drafting canvas:** Place, drag, snap, and wire `Resource`, `Item`, and multi-rank `Upgrade` nodes with obstacle-avoiding Bézier curves, minimap navigation, and 50-step Undo/Redo.
- **Multi-rank charms in a single node:** Configure `flat`, `linear`, `multiplier`, or `custom` cost scaling alongside per-rank stat deltas without cloning Level 1/2/3 cards.
- **Always-on graph diagnostics:** Catch circular recipes (Tarjan SCC, including self-loops), disconnected/unused/uncraftable orphans, and semantic advisories directly on the canvas.
- **Live Player Crafting UI Preview:** Simulate enemy waves, gather drops, craft dependencies, verify unlock gates, and inspect your active build stats side by side with the graph.
- **Lossless Godot 4 export & import:** Exports versioned, ID-keyed JSON with precomputed rank tables, optional `_editor` coordinates for round-tripping, and a drop-in `CraftingDatabase.gd` loader.

---

## Quick Start

```bash
# Install dependencies (using Bun or npm)
bun install

# Start the development server with live reload
bun run dev

# Run automated unit tests
bun run test

# Type-check and build for production
bun run build

# Serve the production build locally (PORT defaults to 8080)
npm start
```

> **Tip:** CraftGraph ships with **Bone Charm Reliquary (2.5D Survivors)** preloaded so you can immediately explore a working charm upgrade tree. Use the **Presets ▾** menu in the top bar to switch to **Demo: Orphans & Cycles** or start from a **Blank Graph**.

---

## Core Concepts

### 1. Node Types
- **Resource** (`aged bone`): Raw drops and currencies enemies leave behind (e.g., *Bones*, *Soul Shards*, *Cursed Iron*). Resources are valid root nodes with zero incoming wires. Set **Drop Amount (+Gather)** to control how much the gather button (e.g., `+25`) and **+ Simulate Wave** grant in the live preview. *(If a Resource has incoming wires, it acts as a synthesizable material and can also be crafted.)*
- **Item** (`forged steel`): Repeatable crafted materials or consumables (e.g., *Bone Dust*, *Sanctified Core*). Set **Output Quantity per Craft** to control how many items each craft yields.
- **Upgrade** (`burnished copper`): Permanent multi-rank unlocks and charms (e.g., *Cooldown Shield*, *Thorns Aegis*, *Spectral Dash*). Configure **Max Rank** inside a single node instead of duplicating nodes for Level 1/2/3.

Every node also supports custom **Category**, **Tags**, **Godot Icon Path** (`res://...`), **Description**, and typed **Stats & Effects** (`number`, `text`, or `boolean`) with optional `per_rank` deltas — keeping your schema future-proof as your game grows.

### 2. Wire Types (`Consumes` vs `Requires`)
Drag from a node's **right port** (output) to another node's **left port** (input) to connect them, or use **Connections → Add Input Dependency** in the right Inspector panel.

- **Consumes** (solid line, e.g., `20×`): Ingredients deducted from your inventory on each craft. When targeting a multi-rank Upgrade, the quantity scales automatically per rank.
- **Requires** (dashed line, e.g., `Req Lv.1`): Non-consumed prerequisite gate. Checks that you own at least `min_rank` of an Upgrade (or hold at least `min_rank` of a Resource/Item) without spending it.

### 3. Multi-Rank Cost Scaling
Multi-rank **Upgrade** nodes support four scaling modes, previewed live inside a table in the Inspector:

| Mode | Formula (for 1-indexed rank `r`) | Example (`base = 20`, `factor = 0.5` or `1.5`) |
|---|---|---|
| `flat` | `base` | 20, 20, 20 |
| `linear` | `max(1, round(base * (1 + factor * (r - 1))))` | 20, 30, 40 (`factor = 0.5`) |
| `multiplier` | `max(1, round(base * factor^(r - 1)))` | 20, 30, 45 (`factor = 1.5`) |
| `custom` | `max(1, round(base * (custom_multipliers[r - 1] ?? 1)))` | `[1, 2, 3.5]` → 20, 40, 70 |

Numeric stats compute as `base + per_rank * (r - 1)` (for example, *Cooldown Shield* starts at `12s` cooldown with `per_rank: -2` → `12s → 10s → 8s`).

---

## Automatic Graph Validation

CraftGraph validates your graph on every edit so structural bugs never slip into your game build. Click the **Diagnostics pill** in the top bar (or click **Focus** on any issue in the Inspector) to center the canvas directly on the affected nodes.

| Highlight | Severity | Meaning & How to Fix |
|---|---|---|
| **Crimson dashed wire + `CYCLE` badge** | Error | **Circular dependency** (including self-loops) across any mix of `Consumes` and `Requires` wires. Cycles are allowed to be wired so you can spot them immediately. Break one wire in the loop to resolve. |
| **Amber dashed border + `ORPHAN` badge** | Warning | **Disconnected node** (0 in, 0 out), **Unused Resource** (crafted Resource with 0 outputs), or **Uncraftable Item/Upgrade** (0 inputs). Root `Resource` drops with 0 inputs are intentionally *not* flagged. |
| **Amber wire + `!` badge advisory** | Warning | Either a `Consumes` wire originating from a permanent `Upgrade` (switch it to `Requires`) or a `Requires` wire whose `min_rank` exceeds the source Upgrade's `max_rank`. |

---

## Testing with the Player Crafting UI Preview

<p align="center">
  <img alt="CraftGraph — Live Player Crafting UI Preview" src="docs/images/craftgraph-preview.png" width="100%" />
  <sub><em>Simulated run showing Bone Charm Lv.1/3, Cooldown Shield Lv.2/3, live stat diffs, and resource requirements.</em></sub>
</p>

Switch to **Split** (`2`) or **Preview** (`3`) mode to playtest your graph live against a simulated inventory:

1. **Gather Drops:** Click individual resource buttons (e.g., `+25`, `+5`, `−`), or hit **+ Simulate Wave** to grant a wave's worth of every Resource node at once.
2. **Craft & Upgrade:** Use the filter tabs (**All**, **Upgrades**, **Items**, **Craftable Now**) and search box to browse recipes. Each card shows:
   - Current rank pips (`1/3` or `MAX`),
   - Live stat comparison (`cooldown_sec: 12s → 10s`),
   - Green/red requirement checklist for both scaled `Consumes` costs and `Requires` gates,
   - Explicit inline lock states if a recipe is blocked by a circular error or missing inputs.
3. **Inspect Active Build:** Unlocked permanent upgrades appear in the **Active Permanent Build** summary strip with their current resolved stats.
4. **Edit Live:** Tweak any cost, stat, or wire in the canvas or Inspector and watch the Player Crafting UI Preview update immediately. Click **Reset Run** to start fresh.

---

## Using Exported JSON in Godot 4

Click **Export Godot JSON** in the top bar:

1. **Options (Godot JSON v1.0 tab):**
   - **Include `_editor` layout (lossless re-import):** Saves node canvas coordinates, glyphs, and viewport zoom so you can re-import the exact `.json` file back into CraftGraph later without losing your layout. Uncheck it if you want a lean production-only file.
   - **Include precomputed upgrade ranks (default ON):** Exports a `ranks` array on every Upgrade containing each rank's exact rounded `consumes` costs, `requires` gates, and resolved `stats`, so your Godot code never has to duplicate or guess scaling math.
2. **GDScript Loader Tab:**
   - Switch to the **GDScript Loader (Godot 4)** tab and download or copy **`CraftingDatabase.gd`** into your project (`res://scripts/CraftingDatabase.gd`).
3. **Save & Load in Godot:**
   - Save the exported JSON as `res://data/recipe_graph.json`, then use it from any script:

```gdscript
var db := CraftingDatabase.new()
var err := db.load_from_file("res://data/recipe_graph.json")
if err == OK:
	var inventory := { "bones": 60, "bone_dust": 2 }
	var unlocked := { "bone_charm": 1 }

	if db.can_craft("cooldown_shield", inventory, unlocked):
		var rank_1 := db.get_rank_data("cooldown_shield", 1)
		print("Cooldown Shield Lv.1 stats: ", rank_1["stats"])
		print("Costs: ", rank_1["consumes"])
```

### Re-Importing Later
Click **Import** in the top bar to upload or paste any CraftGraph `.json` file. If `_editor.positions` was omitted (for example, from a lean export or hand-edited JSON), CraftGraph automatically lays out the nodes left-to-right on import.

---

## Keyboard Shortcuts & Canvas Controls

| Action | Control |
|---|---|
| Pan canvas | Drag empty canvas, middle-mouse drag, or `Space` + drag |
| Zoom at cursor | Mouse wheel (`25%` – `200%`) |
| Add node at cursor | Double-click or right-click empty canvas |
| Select node with keyboard | `Tab` to node card, press `Enter` or `Space` (`Shift` for multi-select) |
| Wire nodes | Drag right output port → left input port |
| Multi-select & move | `Shift` + click nodes, then drag |
| Fit all nodes / Reset 100% | `F` / `0` |
| Zoom in / out | `+` / `-` |
| Switch view mode | `1` (Editor), `2` (Split), `3` (Preview) |
| Toolbar quick actions | **Layout** (auto-arrange), **Snap** (20px grid), **Import**, **Export Godot JSON** |
| Undo / Redo | `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` (or `Ctrl/Cmd + Y`) |
| Duplicate selected node | `Ctrl/Cmd + D` |
| Delete selected node or wire | `Delete` or `Backspace` |

---

## Deploying to GitHub Pages

CraftGraph ships with a ready-to-run GitHub Actions workflow at `.github/workflows/deploy-pages.yml` and relative asset paths (`base: './'` in `vite.config.ts`) so it works under a repository subpath without extra configuration.

1. Push the `main` branch to your GitHub repository.
2. Open **Settings → Pages** and set **Source** to **GitHub Actions**. *(On GitHub Free, the repository must be **Public** to enable Pages.)*
3. Every push to `main` (or manual run from the **Actions** tab) runs tests, builds `dist/`, and publishes to `https://<username>.github.io/<repo>/` (e.g., `https://snikkers00.github.io/CraftGraph/`).

---

## Project Layout

```text
src/
├── core/         # Pure, unit-tested TypeScript domain engine (no DOM dependencies)
│   ├── types.ts      # Graph, validation, simulator, and Godot v1.0 schema types
│   ├── scaling.ts    # Multi-rank cost scaling & per-rank stat math
│   ├── graph-ops.ts  # Immutable CRUD, ID rename propagation & topological auto-layout
│   ├── validator.ts  # Tarjan SCC cycle detection, orphan checks & semantic advisories
│   ├── simulator.ts  # Inventory, wave bursts, crafting & active build summary
│   ├── godot-io.ts   # v1.0 JSON export/import & Godot 4 GDScript loader generator
│   ├── presets.ts    # Starter presets (Bone Charm Reliquary, Demo, Blank)
│   └── store.ts      # Reactive state, 50-step Undo/Redo & browser autosave
├── ui/           # Toolbar, DOM+SVG canvas, Inspector, Player Preview & native modals
└── styles/       # Vanilla CSS tactile dark drafting-table design system
tests/            # Vitest unit tests covering the core engine and HTTP server
docs/images/      # README screenshots
server.js         # Zero-dependency Node.js static server for dist/
```

---

## License

Released under the [MIT License](LICENSE).
