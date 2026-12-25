# CraftGraph — Crafting & Tech-Tree Graph Editor Design

**Date:** 2026-12-25  
**Scope:** Project (full interactive web application)  
**Selected Approach:** Local-First Custom Graph Studio

---

## 1. Intent & Why

An indie game developer is currently designing a 2.5D *Vampire Survivors*–style horde-survival game where players gather resources (such as **Bones**) from enemies and craft permanent charm upgrades (such as a **Cooldown Shield**). Authoring recipes and progression trees in raw JSON or spreadsheets hides structural bugs (orphaned items, circular dependencies) and makes cost/stat progression hard to feel until wired up in Godot.

**CraftGraph** provides a visual authoring, live validation, interactive playtesting, and Godot export loop in one tool—tailored to multi-rank permanent charm upgrades out of the box while staying **future-proof** for additional game mechanics (consumables, crafting materials, weapons, evolutions, or future games).

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Visual Graph Authoring:** Place, move, edit, duplicate, and delete `Resource`, `Item`, and `Upgrade` nodes on a smooth zoomable/pannable canvas.
- **Multi-Rank Upgrades:** Configure multiple ranks inside a single `Upgrade` node with per-rank cost scaling and per-rank stat progression.
- **Clear Dependency Semantics:** Wire directed edges distinguishing `Consumes` (deducted ingredients) from `Requires` (non-consumed prerequisite unlocks with minimum rank/count).
- **Automatic Structural Validation:** Continuously detect and highlight **circular dependencies** (errors) and **orphan/broken nodes** (warnings) directly on the canvas and in a Diagnostics panel.
- **Live Player Crafting UI Preview:** Playtest the live graph against a simulated inventory—gather drops, craft items, upgrade charms across ranks, inspect active build stats, and reset runs.
- **Godot 4–Ready JSON & Lossless Round-Trip:** Export clean, versioned, ID-keyed JSON (plus a copyable GDScript loader snippet) and re-import exported JSON back into the editor without losing layout or configuration.
- **Future-Proof Extensibility:** Support arbitrary categories, tags, Godot icon paths, and typed key-value `stats`/`effects` on every node.

### Non-Goals
- User accounts, login walls, cloud database syncing, or real-time multi-user collaboration.
- Exporting binary/text Godot `.tres` resources or shipping a Godot Editor plugin.
- Combat simulation, DPS calculation, or drop-rate Monte Carlo simulation.

### Anti-Goals
- **Lossy round-trips:** Exporting and re-importing JSON losing canvas coordinates, scaling settings, or custom stats.
- **False-positive validation noise:** Flagging intentional root drops (e.g., `Bones` with 0 incoming wires) as broken.
- **Blocking cycle wiring:** Preventing the user from connecting a cycle instead of letting them wire it and immediately highlighting the circular dependency.
- **Opaque scaling math:** Exporting only a formula name and forcing Godot code to guess rounding and rank costs.

---

## 3. Constraints

- **Stack:** Vite + TypeScript + Vanilla CSS (no TailwindCSS), served in production by a lightweight Node.js static server (`npm start` via `node`, reading `PORT` with default `8080`, no `Dockerfile`).
- **Canvas:** Purpose-built DOM + SVG Bézier graph canvas (no React Flow or external graph UI framework).
- **Persistence:** Local-first—debounced `localStorage` autosave plus explicit `.json` import/export.
- **Architecture:** Pure, framework-agnostic TypeScript domain core (graph mutations, validation, multi-rank calculator, crafting simulator, JSON serializer/deserializer) separated from UI rendering and covered by automated unit tests.
- **Visual Guardrails:** Tactile dark drafting-table aesthetic—no purple-on-dark, no grid-line pattern backgrounds, no glowing neon outlines, no gradient headline text.

---

## 4. Approaches Considered

1. **Local-First Custom Graph Studio (Selected):** Vite + TypeScript + Vanilla CSS + bespoke DOM/SVG canvas + browser autosave and lossless Godot JSON import/export. Selected for zero login friction, keeping the Godot repo's `.json` file as the single source of truth, and direct 1:1 mapping between domain state and canvas rendering.
2. **Cloud-Synced Multi-Project Studio (Rejected):** Same editor paired with Google Sign-In and a cloud database for cross-device project libraries. Rejected to avoid sign-in friction and backend overhead when the game repository's JSON file is the real source of truth.
3. **React + React Flow Workspace (Rejected):** Uses `@xyflow/react` for out-of-the-box canvas ergonomics (marquee select, viewport inertia, built-in minimap). Rejected due to heavier dependency footprint and maintaining a translation layer between React Flow's graph state and the Godot schema.

---

## 5. Domain Model & Behavior

Items marked **(User-decided)** come directly from our discussion; items marked **(Designer call)** are concrete choices proposed here for your review.

### 5.1 Nodes
Every node carries:
- `id`: Unique `snake_case` identifier (auto-derived from `name`, editable; renaming updates all connected edges and active simulator state). **(Designer call)**
- `type`: `"resource"` | `"item"` | `"upgrade"`. **(User-decided)**
- `name`: Display name.
- `description`: Optional flavor/mechanical description shown in the Player Crafting UI Preview.
- `category`: Free-text/preset string (e.g., `"drop"`, `"material"`, `"charm"`, `"weapon"`, `"relic"`). **(Designer call)**
- `tags`: String array (e.g., `["defensive", "permanent"]`) for filtering and future Godot grouping. **(Designer call)**
- `icon`: Optional Godot resource path (e.g., `"res://assets/icons/cooldown_shield.png"`), paired with an editor visual glyph stored in `_editor.glyphs`. **(Designer call)**
- `stats`: Array of `{ key: string, value: number | string | boolean, per_rank?: number, unit?: string }`. For numeric stats at 1-indexed rank `r`, the computed value is `value + (per_rank ?? 0) * (r - 1)`. **(Designer call)**
- `position`: `{ x: number, y: number }` canvas coordinates.

Type-specific fields:
- **Resource:**
  - `drop_amount`: Integer `>= 1` (default `10`), used by quick "+ Gather" buttons in the simulated inventory. **(Designer call)**
  - Resources are valid root nodes (`0` incoming edges is expected).
- **Item:**
  - `craft_output_qty`: Integer `>= 1` (default `1`), number of items added to inventory per craft. **(Designer call)**
- **Upgrade:** **(User-decided: multi-rank inside one node)**
  - `max_rank`: Integer `>= 1` (default `3`).
  - `cost_scaling`: `{ mode: "flat" | "linear" | "multiplier" | "custom", factor: number, custom_multipliers?: number[] }`. **(Designer call)**
    - `flat`: `base`
    - `linear`: `max(1, round(base * (1 + factor * (r - 1))))`
    - `multiplier`: `max(1, round(base * factor^(r - 1)))`
    - `custom`: `max(1, round(base * (custom_multipliers[r - 1] ?? 1)))`

### 5.2 Edges (Dependencies)
Directed edges go `source -> target` (from ingredient/prerequisite into the crafted node):
- `id`: Unique edge ID.
- `source`, `target`: Node IDs.
- `kind`: `"consumes"` | `"requires"`. **(Confirmed proposal)**
  - `consumes`: Ingredient deducted on craft (`quantity`: integer `>= 1`; scaled by `target.cost_scaling` when `target` is a multi-rank Upgrade).
  - `requires`: Non-consumed unlock prerequisite (`min_rank`: integer `>= 1`; requires owned rank `>= min_rank` when `source` is an Upgrade, or held inventory count `>= min_rank` when `source` is a Resource/Item). Fixed threshold across ranks of `target`. **(Designer call)**
- Duplicate guard: At most one edge per `(source, target, kind)` tuple (re-wiring an existing tuple selects that edge).
- Self-loops and multi-node cycles are allowed to be wired so validation immediately surfaces them. **(Designer call)**

### 5.3 Live Validation (Orphans & Circular Recipes)
Runs automatically on every graph edit:
- **Circular Dependencies (`error`):**
  - Detected via Tarjan's Strongly Connected Components across all edges (`consumes` and `requires`) plus self-loops.
  - Every node in a cycle (SCC size `> 1` or self-loop) and every edge connecting nodes in the same SCC is marked `inCycle: true`.
  - Highlighted with crimson animated dashed strokes on cycle edges, crimson `CYCLE` badges/rings on nodes, and clickable Diagnostics entries that pan/center onto the cycle.
- **Orphan Nodes (`warning`):** **(Designer call on domain-aware rules)**
  - **Disconnected Orphan:** Any node with `0` incoming AND `0` outgoing edges.
  - **Unused Resource:** A `Resource` with `0` outgoing edges (and `>= 1` incoming edge).
  - **Uncraftable Recipe:** An `Item` or `Upgrade` with `0` incoming edges (and `>= 1` outgoing edge).
  - Highlighted with amber warning rings, `ORPHAN` badges on nodes, and clickable Diagnostics entries.
- **Semantic Advisories (`warning`):** **(Designer call)**
  - `consumes` edge originating from an `Upgrade` node (suggests switching to `requires` since upgrades are permanent unlocks).
  - `requires` edge whose `min_rank` exceeds the source `Upgrade`'s `max_rank`.

### 5.4 Canvas & Editor UX
- **Navigation:** Cursor-centered wheel zoom (`0.25x`–`2.0x`), empty-canvas / middle-mouse / Space+drag pan, toolbar zoom controls (`+`, `-`, `Fit`, `100%`), optional `Snap 20px` toggle, `Auto-Layout` (topological left-to-right layering), and an interactive bottom-right **Minimap**.
- **Authoring:** Toolbar quick-add buttons (`+ Resource`, `+ Item`, `+ Upgrade`), canvas double-click / context menu placement at cursor, smooth node dragging, Shift-click multi-select, right-to-left port drag wiring with live Bézier preview, inline edge pill badges (`20×` solid for `Consumes`, `Req Lv.1` dashed for `Requires`), Duplicate node, Delete/Backspace, and full Undo/Redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`).
- **Context Inspector (Right Panel):** Edits the selected Node (including live multi-rank cost & stat preview table and `+ Add Stat` editor), selected Edge (toggle `Consumes` ↔ `Requires`, edit quantity/`min_rank`, delete), or Graph Metadata + Diagnostics list when nothing is selected.

### 5.5 Live Player Crafting UI Preview
- Switchable layout modes: **Editor**, **Split Preview** (canvas + live preview side-by-side), and **Player Preview** (focused playtest).
- **Simulated Inventory:** Shows Resources and crafted Items with live counts, `+ Gather` quick buttons (`+drop_amount`), manual `-`/`+` adjusters, **Simulate Wave** (grants a batch of all resources to test scaling fast), and **Reset Run** (resets inventory and unlocked ranks to 0).
- **Crafting & Upgrade Cards:** Filter tabs (`All`, `Upgrades`, `Items`, `Craftable Now`) + search/tag filter. Each card displays rank progress (`Rank 1 / 3` or `MAXED`), current → next-rank stat comparison, live green/red requirement checklist (scaled `Consumes` costs + `Requires` prerequisites), and a live **Craft / Upgrade** button.
- Recipes in a cycle or with zero incoming inputs show clear diagnostic states instead of silently breaking.
- **Active Build Summary:** Displays currently unlocked permanent upgrades with their active rank and computed stats.
- Note: If a `Resource` has incoming edges (synthesizable resource), it also appears as craftable while pure drop resources stay gather-only.

### 5.6 Godot-Ready JSON Export & Round-Trip Import
- **Schema v1.0** with top-level keys:
  - `schema_version`: `"1.0"`
  - `graph_meta`: `{ name, description, exported_at }`
  - `nodes`: ID-keyed dictionary (`db["nodes"]["cooldown_shield"]`) containing type, metadata, `stat_definitions`, `cost_scaling`, and (when toggled ON, default ON) a precomputed `ranks` array containing each rank's exact `consumes`, `requires`, and resolved `stats`.
  - `recipes`: ID-keyed dictionary of base recipes (`output_id`, `output_qty`, `consumes`, `requires`).
  - `_editor` *(optional toggle, default ON)*: `{ glyphs, positions, viewport }` for lossless round-trip import; can be toggled OFF for lean production builds.
- **Export Dialog:** Live formatted JSON preview, Copy / Download `.json`, non-blocking diagnostics warning banner if cycles/orphans exist, and a second tab containing a copyable Godot 4 **`CraftingDatabase.gd`** loader helper snippet. **(Designer call)**
- **Import:** Upload `.json` file or paste JSON; validates schema with clear errors and restores full graph state (auto-laying out nodes if `_editor.positions` was omitted).

### 5.7 Starter Presets
- **Bone Charm Reliquary (2.5D Survivors)** *(default)*: Playable, zero-error tree with Resources (`Bones`, `Soul Shards`, `Cursed Iron`), Items (`Bone Dust`, `Sanctified Core`), and Multi-Rank Upgrades (`Bone Charm`, `Cooldown Shield`, `Thorns Aegis`, `Spectral Dash`, `Vampiric Sigil`). **(Designer call)**
- **Demo: Orphans & Cycles**: Preset showcasing an unused resource, an uncraftable item, and a 3-node circular recipe so validation highlights can be tested in one click. **(Designer call)**
- **Blank Graph**: Clean canvas for starting from scratch.

---

## 6. Left to the Builder

- Internal `src/` directory organization, module boundaries, and automated test runner setup (e.g., Vitest).
- Exact keyboard shortcuts, responsive breakpoints, accessible dialog/popover implementations, and micro-interaction polish (guided by Modern Web Guidance).
- Color tokens, font pairing, and tactile dark-studio styling within the stated visual guardrails.
- Lightweight Node.js production server (`server.js` serving `dist/`) and deployment configuration if requested.
