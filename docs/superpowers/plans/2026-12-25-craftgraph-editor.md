# CraftGraph Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build CraftGraph, a local-first interactive Crafting & Tech-Tree Graph Editor web app tailored to multi-rank permanent charm upgrades with live orphan/cycle validation, a simulated Player Crafting UI Preview, lossless Godot 4 JSON export/import, and a user-friendly `README.md`.

**Architecture:** A pure, framework-agnostic TypeScript domain core (`src/core/`) handles immutable graph operations, multi-rank cost/stat math, Tarjan SCC cycle + domain-aware orphan validation, inventory simulation, Godot 4 v1.0 JSON serialization/deserialization, and Undo/Redo state with debounced `localStorage` autosave. A bespoke DOM + SVG Bézier graph canvas and modular UI panels (`src/ui/`, `src/styles/`) subscribe to the store and serve via Vite in development and a zero-dependency Node.js HTTP static server (`server.js`) in production.

**Tech Stack:** Vite 6, TypeScript 5 (strict), Vanilla CSS (no TailwindCSS), Vitest, Bun (local install/scripts), Node.js HTTP server (`npm start` via `node server.js`, no Dockerfile).

**Spec:** `docs/superpowers/specs/2026-12-25-crafting-tech-tree-editor-design.md`

## Global Constraints

- No `Dockerfile` or `project.toml`; `package.json` `"scripts": { "start": "node server.js" }` using standard Node.js `http` module, binding `127.0.0.1` locally and `0.0.0.0` when `process.env.K_SERVICE` is set, listening on `process.env.PORT || 8080`.
- Use `bun` for dependency installation (`bun install`) and local scripts (`bun run test`, `bun run build`).
- Vanilla CSS only (no TailwindCSS); purpose-built DOM + SVG Bézier canvas (no React Flow or external graph UI framework).
- Dark tactile drafting-table aesthetic: `color-scheme: dark`, warm obsidian/charcoal surfaces, semantic non-neon accents (Aged Bone `#d4b98c` for Resource, Forged Steel `#6ca6a6` for Item, Burnished Copper `#d98445` for Upgrade, Crimson `#d94b4b` for Cycle Error, Amber `#d9a036` for Orphan Warning, Moss `#5ca36d` for Craftable). No purple-on-dark, no grid-line pattern backgrounds, no glowing colored border outlines, no gradient headline text, no tech-stack callouts in UI copy.
- Modern Web Guidance compliance: native `<dialog closedby="any">` opened via `.showModal()` with pointerdown/pointerup fallback + `overscroll-behavior: contain`; native `[popover]` for context menu and presets menu with viewport-clamped JS positioning fallback; `scrollbar-color`/`scrollbar-width` with `@supports not (scrollbar-color: auto)` WebKit fallback; semantic landmarks (`<header>`, `<main>`, `<aside>`, `<search>`, single `<h1>`), explicit `<label for>`, `<pre role="region" tabindex="0"><code>`, centralized `aria-live="polite"` announcer, `:focus-visible` outlines, `@media (prefers-reduced-motion: reduce)`, and never conveying status by color alone.
- Every core module under `src/core/` must be unit-tested with Vitest following strict TDD (failing test first -> minimal implementation -> green test).
- Include a user-friendly `README.md` covering setup, core concepts, validation, Player Crafting UI Preview, Godot 4 integration, and keyboard shortcuts.

## Review Focus

1. **Node ID rename propagation & collision safety:** Renaming a node's `id` (e.g., `bones` -> `skeleton_bones`) or introducing a colliding ID must update every connected edge's `source`/`target`, active selection, and active simulator inventory/ranks without dangling references or overwriting an existing node. *(Pinned in Tasks 2 & 6)*
2. **Node type conversion & `max_rank` reduction integrity:** Switching a node between `resource`/`item`/`upgrade` or lowering an upgrade's `max_rank` below its currently simulated rank (or below an outgoing `requires.min_rank`) must clamp active simulator ranks, preserve valid fields, and immediately trigger the `min_rank > max_rank` warning without crashing. *(Pinned in Tasks 2, 3 & 4)*
3. **Numeric edge inputs (`0`, negative, `NaN`, short `custom_multipliers`):** Invalid or extreme values for `quantity`, `min_rank`, `max_rank`, `drop_amount`, `craft_output_qty`, `cost_scaling.factor`, or sparse `custom_multipliers` must sanitize/clamp cleanly to safe floors (`>= 1` for counts, ranks, and scaled costs; finite numbers for stats) and never yield `NaN` or free/negative crafts. *(Pinned in Tasks 1 & 4)*
4. **Malformed, partial, or `_editor`-stripped Godot JSON import:** Hand-edited JSON missing `_editor` or optional fields (`tags`, `description`, `stat_definitions`, `cost_scaling`) must import cleanly with sensible defaults and automatic layout; invalid JSON syntax or edges referencing unknown node IDs must fail with structured error messages without mutating the active graph. *(Pinned in Task 5)*
5. **Broken-recipe blocking in Player Crafting UI Preview:** Crafting evaluation for nodes inside a cycle, self-loops, uncraftable orphan Items/Upgrades (0 incoming edges), or unsatisfied `min_rank > max_rank` prerequisites must return explicit structured blocking reasons and refuse crafting rather than permitting impossible crafts or throwing. *(Pinned in Tasks 3 & 4)*

---

## File Map

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `.gcloudignore` | Build, strict TypeScript, Vitest, and deployment ignore configuration |
| `server.js` | Zero-dependency Node.js HTTP static server for `dist/` (`PORT \|\| 8080`) |
| `src/core/types.ts` | Canonical TypeScript interfaces for graph, scaling, validation, simulation, and Godot JSON v1.0 |
| `src/core/scaling.ts` | Multi-rank cost scaling (`flat`, `linear`, `multiplier`, `custom`), stat computation, and rank table builder |
| `src/core/graph-ops.ts` | Pure immutable graph CRUD, ID slugification/renaming, duplicate guard, type normalization, layered topological `autoLayout` |
| `src/core/validator.ts` | Tarjan SCC cycle detection, self-loop detection, domain-aware orphan rules, and semantic advisories |
| `src/core/simulator.ts` | Simulated inventory & permanent unlock state, recipe craftability evaluation, crafting execution, wave bursts, active build stats |
| `src/core/godot-io.ts` | Schema v1.0 JSON exporter (`_editor` & `precomputedRanks` toggles), strict importer, Godot 4 `CraftingDatabase.gd` generator |
| `src/core/presets.ts` | Built-in presets: *Bone Charm Reliquary (2.5D Survivors)*, *Demo: Orphans & Cycles*, *Blank Graph* |
| `src/core/store.ts` | Reactive store with 50-step Undo/Redo stack, selection, viewport, debounced `localStorage` autosave, and live simulation state |
| `index.html` | Semantic HTML app shell, dialogs, popovers, and polite live region |
| `src/styles/tokens.css`, `layout.css`, `canvas.css`, `panels.css` | Tactile dark drafting-table design system, responsive shell, canvas/SVG wire states, inspector & player preview styles |
| `src/ui/toolbar.ts` | Top bar: title, presets popover, node add buttons, diagnostics badge, view mode switch, undo/redo, auto-layout, import/export |
| `src/ui/canvas.ts` | Zoom/pan DOM+SVG Bézier canvas, node drag + snap 20px, port drag-wiring, edge pills, context menu popover, interactive minimap |
| `src/ui/inspector.ts` | Context inspector for Node (multi-rank table & stats editor), Edge (`Consumes`/`Requires`), or Graph + clickable Diagnostics |
| `src/ui/preview.ts` | Live Player Crafting UI Preview: simulated inventory, gather/wave/reset, `<search>` + filters, multi-rank cards, active build summary |
| `src/ui/modals.ts` | Native `<dialog>` Export (JSON + GDScript tabs) and Import (file + paste) modals with `closedby="any"` fallback |
| `src/main.ts` | Application bootstrap wiring `EditorStore` to UI components, keyboard shortcuts, and live announcements |
| `README.md` | User-friendly documentation for indie devs & Godot 4 integration |

---

### Task 1: Project Scaffolding, Domain Types & Multi-Rank Scaling Math

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `.gcloudignore`, `server.js`
- Create: `src/core/types.ts`, `src/core/scaling.ts`
- Test: `tests/scaling.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `src/core/types.ts`: `NodeType`, `EdgeKind`, `CostScalingMode`, `CostScaling`, `StatDef`, `CraftNode`, `CraftEdge`, `ViewportState`, `GraphMeta`, `GraphDocument`, `DiagnosticSeverity`, `DiagnosticCode`, `Diagnostic`, `ValidationResult`, `RequirementStatus`, `CraftBlockReason`, `RecipeEvaluation`, `SimulationState`, `CraftLogEntry`, `GodotExportOptions`, `GodotExportV1`, `ImportResult`
  - `src/core/scaling.ts`:
    - `sanitizePositiveInt(value: number, fallback?: number): number`
    - `computeScaledCost(baseQty: number, rank: number, scaling: CostScaling): number`
    - `computeStatsAtRank(stats: StatDef[], rank: number): Record<string, number | string | boolean>`
    - `computeRankTable(node: CraftNode, incomingEdges: CraftEdge[]): Array<{ rank: number; consumes: Record<string, number>; requires: Record<string, number>; stats: Record<string, number | string | boolean> }>`

- [ ] **Step 1: Scaffold project config & production server**

Create:
- `package.json` with `"type": "module"`, scripts `{ "dev": "vite", "build": "tsc --noEmit && vite build", "start": "node server.js", "test": "vitest run", "test:watch": "vitest" }`, and devDependencies `vite`, `typescript`, `vitest`.
- `tsconfig.json` with strict mode, `target: "ES2022"`, `module: "ESNext"`, `moduleResolution: "bundler"`, `noEmit: true`, `include: ["src", "tests"]`.
- `vite.config.ts` with `build: { target: 'esnext' }` and `test: { environment: 'node' }`.
- `.gitignore` excluding `node_modules/`, `dist/`, `.env*`.
- `.gcloudignore` excluding `.git/`, `.env*`, `.next/cache/`, `node_modules/.cache/`, `.cache/`, `.turbo/`, `coverage/`, `*.map`, `*.d.ts`, `*.tsbuildinfo`.
- `server.js`: standard Node.js `node:http` + `node:fs` + `node:path` static server serving `dist/` with MIME types (`.html`, `.js`, `.css`, `.svg`, `.json`, `.png`, `.woff2`), path traversal guard, SPA fallback to `index.html`, binding `process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1'` on `Number(process.env.PORT) || 8080`, logging `http://localhost:${port}`.

Run: `bun install`
Expected: installs `vite`, `typescript`, `vitest` cleanly with exit code 0.

- [ ] **Step 2: Define canonical domain types in `src/core/types.ts`**

Define all interfaces matching Spec §5.1–§5.6 verbatim:
- `NodeType = 'resource' | 'item' | 'upgrade'`
- `EdgeKind = 'consumes' | 'requires'`
- `CostScalingMode = 'flat' | 'linear' | 'multiplier' | 'custom'`
- `CostScaling = { mode: CostScalingMode; factor: number; customMultipliers?: number[] }`
- `StatDef = { key: string; value: number | string | boolean; perRank?: number; unit?: string }`
- `CraftNode = { id: string; type: NodeType; name: string; description: string; category: string; tags: string[]; icon: string; glyph: string; stats: StatDef[]; dropAmount: number; craftOutputQty: number; maxRank: number; costScaling: CostScaling; position: { x: number; y: number } }`
- `CraftEdge = { id: string; source: string; target: string; kind: EdgeKind; quantity: number; minRank: number }`
- `GraphDocument = { meta: GraphMeta; nodes: CraftNode[]; edges: CraftEdge[]; viewport: ViewportState }`
- Validation, Simulator, and Godot v1.0 export/import types.

- [ ] **Step 3: Write failing tests in `tests/scaling.test.ts`**

Write tests covering:
- `flat`: base `20` at ranks 1, 2, 3 -> `20, 20, 20`.
- `linear` with `factor: 0.5`: base `20` at ranks 1, 2, 3 -> `20, 30, 40`.
- `multiplier` with `factor: 1.5`: base `20` at ranks 1, 2, 3 -> `20, 30, 45`.
- `custom` with `[1, 2.5, 5]`: base `10` at ranks 1, 2, 3, 4 (missing index falls back to `1`) -> `10, 25, 50, 10`.
- Review Focus #3: `0`, `-5`, `NaN`, `Infinity` for `baseQty`, `rank`, `factor`, or `customMultipliers` clamp safely to integer `>= 1` and never return `NaN` or `<= 0`.
- `computeStatsAtRank`: Cooldown Shield `{ key: 'cooldown_sec', value: 12, perRank: -2, unit: 's' }` + `{ key: 'shield_charges', value: 1, perRank: 0 }` + `{ key: 'blocks_projectiles', value: true }` at ranks 1, 2, 3 -> `12 / 10 / 8`, `1`, `true`; floating-point precision rounded cleanly to 4 decimal places.
- `computeRankTable`: returns `maxRank` entries with scaled `consumes`, fixed `requires`, and resolved `stats`.

- [ ] **Step 4: Run failing test to confirm RED**

Run: `bun run test tests/scaling.test.ts`
Expected: FAIL (`src/core/scaling.ts` does not exist / exports missing).

- [ ] **Step 5: Implement `src/core/scaling.ts`**

Implement `sanitizePositiveInt`, `computeScaledCost`, `computeStatsAtRank`, and `computeRankTable` using Spec §5.1 formulas and safe finiteness/floor guards.

- [ ] **Step 6: Verify GREEN and check `server.js` syntax**

Run: `bun run test tests/scaling.test.ts && node --check server.js`
Expected: PASS (all scaling tests pass, `server.js` syntax OK).

---

### Task 2: Immutable Graph Operations, ID Renaming & Topological Auto-Layout

**Files:**
- Create: `src/core/graph-ops.ts`
- Test: `tests/graph-ops.test.ts`

**Interfaces:**
- Consumes: `src/core/types.ts`, `sanitizePositiveInt` from `src/core/scaling.ts`
- Produces:
  - `slugifyId(name: string): string`
  - `generateUniqueId(base: string, existingIds: Iterable<string>): string`
  - `createNode(doc: GraphDocument, type: NodeType, position: { x: number; y: number }, partial?: Partial<CraftNode>): { doc: GraphDocument; node: CraftNode }`
  - `updateNode(doc: GraphDocument, id: string, patch: Partial<Omit<CraftNode, 'id'>>): GraphDocument`
  - `renameNodeId(doc: GraphDocument, oldId: string, rawNewId: string): { doc: GraphDocument; newId: string; error?: string }`
  - `deleteNodes(doc: GraphDocument, ids: string[]): GraphDocument`
  - `duplicateNode(doc: GraphDocument, id: string): { doc: GraphDocument; node?: CraftNode }`
  - `addEdge(doc: GraphDocument, source: string, target: string, kind: EdgeKind, value?: number): { doc: GraphDocument; edge: CraftEdge; duplicate: boolean }`
  - `updateEdge(doc: GraphDocument, edgeId: string, patch: Partial<Pick<CraftEdge, 'kind' | 'quantity' | 'minRank'>>): { doc: GraphDocument; error?: string }`
  - `deleteEdge(doc: GraphDocument, edgeId: string): GraphDocument`
  - `autoLayoutGraph(doc: GraphDocument): GraphDocument`

- [ ] **Step 1: Write failing tests in `tests/graph-ops.test.ts`**

Cover:
- `slugifyId("Cooldown Shield!")` -> `"cooldown_shield"`; empty string -> `"node"`.
- `generateUniqueId("bones", ["bones", "bones_2"])` -> `"bones_3"`.
- `createNode` sets sensible type defaults (`resource`: `dropAmount: 10`, `category: 'drop'`, `glyph: '🦴'`; `item`: `craftOutputQty: 1`, `category: 'material'`, `glyph: '⚒'`; `upgrade`: `maxRank: 3`, `costScaling: { mode: 'linear', factor: 0.5 }`, `category: 'charm'`, `glyph: '✦'`).
- Review Focus #1: `renameNodeId` updates `node.id`, all edges where `source === oldId` or `target === oldId`, rejects empty/duplicate IDs with `{ error }`, and returns unchanged `doc` on collision.
- Review Focus #2: `updateNode` clamps `maxRank >= 1`, `dropAmount >= 1`, `craftOutputQty >= 1` and preserves valid properties when switching `type` (`upgrade` -> `item` -> `resource`).
- `addEdge` allows self-loops (`source === target`), blocks duplicate `(source, target, kind)` by returning `{ duplicate: true, edge: existing }`, and allows one `consumes` and one `requires` between the same pair if needed.
- `updateEdge` switching `kind` rejects if it would duplicate an existing `(source, target, newKind)` edge; clamps `quantity >= 1` and `minRank >= 1`.
- `deleteNodes` removes target nodes and every incident edge.
- `autoLayoutGraph` places upstream dependencies to the left of downstream targets (`x(bones) < x(bone_dust) < x(cooldown_shield)`), produces finite non-overlapping coordinates, and terminates cleanly even on cyclic graphs.

- [ ] **Step 2: Run failing test to confirm RED**

Run: `bun run test tests/graph-ops.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/graph-ops.ts`**

Implement pure immutable transformations; for `autoLayoutGraph`, use Kahn-style topological layering with cycle-breaking fallback (unvisited cyclic nodes placed in subsequent layers) and deterministic vertical spacing (`dx = 300`, `dy = 165`, origin `(80, 90)`).

- [ ] **Step 4: Verify GREEN**

Run: `bun run test tests/graph-ops.test.ts`
Expected: PASS.

---

### Task 3: Automatic Graph Validator (Tarjan Cycles, Domain-Aware Orphans & Semantic Advisories)

**Files:**
- Create: `src/core/validator.ts`
- Test: `tests/validator.test.ts`

**Interfaces:**
- Consumes: `src/core/types.ts`
- Produces:
  - `validateGraph(doc: GraphDocument): ValidationResult`
    - `ValidationResult` contains:
      - `diagnostics: Diagnostic[]` (sorted: errors first, then warnings)
      - `errorCount: number`
      - `warningCount: number`
      - `cycleNodeIds: Set<string>`
      - `cycleEdgeIds: Set<string>`
      - `orphanNodeIds: Set<string>`
      - `nodeDiagnostics: Map<string, Diagnostic[]>`
      - `edgeDiagnostics: Map<string, Diagnostic[]>`

- [ ] **Step 1: Write failing tests in `tests/validator.test.ts`**

Cover:
- Clean DAG (`bones --consumes--> cooldown_shield`, `cooldown_shield --requires--> thorns_aegis`): `errorCount === 0`, `warningCount === 0` (confirms root Resource `bones` with 0 inputs is NOT flagged!).
- Self-loop (`a -> a`): `errorCount === 1`, `code === 'circular_dependency'`, `cycleNodeIds` has `'a'`, `cycleEdgeIds` has the self-loop edge ID.
- 2-node cycle (`a -> b -> a`) and 3-node mixed cycle (`a --consumes--> b --requires--> c --consumes--> a`): all participating nodes in `cycleNodeIds`, all intra-SCC edges in `cycleEdgeIds`, non-cycle feeder edge (`bones -> a`) NOT in `cycleEdgeIds`.
- Disconnected node (any type with 0 in, 0 out): single warning `code === 'orphan_disconnected'`, in `orphanNodeIds`.
- Unused resource (`Resource` with 1 incoming edge, 0 outgoing): warning `code === 'orphan_unused_resource'`, in `orphanNodeIds`.
- Uncraftable item or upgrade (`Item`/`Upgrade` with 0 incoming edges, 1 outgoing): warning `code === 'orphan_uncraftable'`, in `orphanNodeIds`.
- Semantic warning: `consumes` edge where `source.type === 'upgrade'` -> warning `code === 'consumes_upgrade'`.
- Review Focus #2: `requires` edge where `source.type === 'upgrade'` and `edge.minRank > source.maxRank` -> warning `code === 'unreachable_min_rank'`.

- [ ] **Step 2: Run failing test to confirm RED**

Run: `bun run test tests/validator.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/validator.ts`**

Implement Tarjan's Strongly Connected Components algorithm across all edges (`consumes` + `requires`), detect self-loops, mark intra-SCC edges as `cycleEdgeIds`, emit one diagnostic per cycle component plus exact domain-aware orphan and semantic warnings per Spec §5.3.

- [ ] **Step 4: Verify GREEN**

Run: `bun run test tests/validator.test.ts`
Expected: PASS.

---

### Task 4: Live Crafting & Multi-Rank Inventory Simulator

**Files:**
- Create: `src/core/simulator.ts`
- Test: `tests/simulator.test.ts`

**Interfaces:**
- Consumes: `src/core/types.ts`, `src/core/scaling.ts`, `validateGraph` from `src/core/validator.ts`
- Produces:
  - `createInitialSimulation(): SimulationState`
  - `sanitizeSimulationForGraph(sim: SimulationState, doc: GraphDocument): SimulationState`
  - `gatherResource(sim: SimulationState, doc: GraphDocument, nodeId: string, multiplier?: number): SimulationState`
  - `setInventoryCount(sim: SimulationState, nodeId: string, count: number): SimulationState`
  - `simulateWave(sim: SimulationState, doc: GraphDocument): SimulationState`
  - `evaluateRecipe(doc: GraphDocument, sim: SimulationState, validation: ValidationResult, nodeId: string): RecipeEvaluation`
  - `craftNode(doc: GraphDocument, sim: SimulationState, validation: ValidationResult, nodeId: string): { sim: SimulationState; crafted: boolean; reason?: CraftBlockReason; logEntry?: CraftLogEntry }`
  - `getActiveBuildSummary(doc: GraphDocument, sim: SimulationState): Array<{ node: CraftNode; rank: number; maxRank: number; stats: Record<string, number | string | boolean> }>`

- [ ] **Step 1: Write failing tests in `tests/simulator.test.ts`**

Cover:
- `gatherResource` adds `node.dropAmount * multiplier`; `setInventoryCount` clamps to integer `>= 0`.
- `simulateWave` grants `dropAmount` for every `Resource` node in the graph.
- Multi-rank `Upgrade` crafting:
  - Rank 0 -> Rank 1 deducts Rank-1 `consumes` costs (`20 Bones`), increments `unlockedRanks[id]` to `1`, does NOT consume `requires` prerequisite (`Bone Charm`).
  - Rank 1 -> Rank 2 requires scaled cost (`30 Bones` under `linear 0.5`), blocks when only `25 Bones` held (`reason: 'insufficient_ingredients'`), succeeds at `30 Bones`, reports updated `currentStats` and `nextStats`.
  - At `rank === maxRank`, `evaluateRecipe` returns `canCraft: false, blockReason: 'max_rank_reached'`.
- `Item` crafting: deducts `consumes`, respects `requires`, adds `craftOutputQty` to `inventory[id]`, repeatable indefinitely.
- Synthesizable `Resource` (a Resource with incoming edges) is craftable and adds `craftOutputQty` (defaulting to `1`) to inventory.
- Review Focus #2: `sanitizeSimulationForGraph` drops deleted node IDs, removes unlocked ranks for nodes switched away from `upgrade`, and clamps `unlockedRanks[id]` to `<= node.maxRank`.
- Review Focus #5: `evaluateRecipe` returns `blockReason: 'in_cycle'` for cyclic nodes, `'no_inputs'` for orphan Items/Upgrades with 0 incoming edges, `'missing_prereq'` when `requires` threshold is unmet (including `minRank > source.maxRank`), and `craftNode` leaves `sim` unchanged when blocked.
- `getActiveBuildSummary` returns only upgrades with `rank >= 1` and their resolved stats at current rank.

- [ ] **Step 2: Run failing test to confirm RED**

Run: `bun run test tests/simulator.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/simulator.ts`**

Implement pure simulation functions matching the signatures above.

- [ ] **Step 4: Verify GREEN**

Run: `bun run test tests/simulator.test.ts`
Expected: PASS.

---

### Task 5: Godot 4 JSON Export/Import, Starter Presets & GDScript Loader

**Files:**
- Create: `src/core/godot-io.ts`, `src/core/presets.ts`
- Test: `tests/godot-io.test.ts`

**Interfaces:**
- Consumes: `src/core/types.ts`, `src/core/scaling.ts`, `autoLayoutGraph` from `src/core/graph-ops.ts`, `validateGraph` from `src/core/validator.ts`
- Produces:
  - `src/core/godot-io.ts`:
    - `exportToGodotJson(doc: GraphDocument, options?: Partial<GodotExportOptions>): GodotExportV1`
    - `importFromGodotJson(rawJson: string): ImportResult`
    - `generateGodotLoaderScript(): string`
  - `src/core/presets.ts`:
    - `PRESET_IDS = ['bone_reliquary', 'demo_diagnostics', 'blank'] as const`
    - `getPreset(id: PresetId): GraphDocument`
    - `listPresets(): Array<{ id: PresetId; name: string; subtitle: string }>`

- [ ] **Step 1: Write failing tests in `tests/godot-io.test.ts`**

Cover:
- `exportToGodotJson` emits `schema_version: '1.0'`, `graph_meta`, ID-keyed `nodes` dictionary, ID-keyed `recipes` dictionary, precomputed `ranks` on upgrades when `includePrecomputedRanks: true`, omits `ranks` when `false`, includes `_editor` (`glyphs`, `positions`, `viewport`) when `includeEditorData: true`, omits `_editor` when `false`.
- Lossless round-trip: exporting `getPreset('bone_reliquary')` with `_editor: true` and re-importing via `importFromGodotJson` reproduces identical node IDs, types, positions, glyphs, `costScaling`, `stats`, `tags`, `category`, `icon`, `maxRank`, and edges (both `consumes` and `requires`).
- Review Focus #4:
  - Importing JSON with `_editor` stripped succeeds and assigns non-overlapping auto-laid-out positions.
  - Importing minimal hand-edited JSON omitting `tags`, `description`, `stat_definitions`, `cost_scaling`, `drop_amount` succeeds with valid defaults.
  - Importing malformed JSON string returns `{ ok: false, errors: [...] }`.
  - Importing JSON whose `recipes` references a nonexistent node ID returns `{ ok: false, errors: [...] }`.
- Starter presets verification:
  - `validateGraph(getPreset('bone_reliquary'))` has `errorCount === 0` and `warningCount === 0`, includes `bones`, `cooldown_shield` (multi-rank Upgrade with `cooldown_sec` scaling `12 -> 10 -> 8`), `bone_charm`, `thorns_aegis`, `bone_dust`, `sanctified_core`, `spectral_dash`, `vampiric_sigil`.
  - `validateGraph(getPreset('demo_diagnostics'))` has `errorCount >= 1` (contains a cycle) and `warningCount >= 2` (contains orphan nodes).
  - `getPreset('blank')` has 0 nodes and 0 edges.
- `generateGodotLoaderScript()` contains `class_name CraftingDatabase`, `FileAccess.open`, `JSON.parse_string`, `get_rank_data`, and `can_craft`.

- [ ] **Step 2: Run failing test to confirm RED**

Run: `bun run test tests/godot-io.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/godot-io.ts` and `src/core/presets.ts`**

Implement Schema v1.0 exporter/importer, clean Godot 4 GDScript loader generator, and all three presets (with well-spaced left-to-right canvas coordinates so the default graph looks studio-crafted on first load).

- [ ] **Step 4: Verify GREEN**

Run: `bun run test tests/godot-io.test.ts`
Expected: PASS.

---

### Task 6: Reactive Editor Store (Undo/Redo, Selection, Viewport & `localStorage` Autosave)

**Files:**
- Create: `src/core/store.ts`
- Test: `tests/store.test.ts`

**Interfaces:**
- Consumes: `src/core/types.ts`, `src/core/graph-ops.ts`, `src/core/validator.ts`, `src/core/simulator.ts`, `src/core/presets.ts`, `src/core/godot-io.ts`
- Produces:
  - `EditorStore` class with:
    - `getState(): EditorState` (`doc`, `validation`, `sim`, `selectedNodeIds`, `selectedEdgeId`, `viewMode: 'editor' | 'split' | 'preview'`, `snapToGrid: boolean`, `canUndo`, `canRedo`, `lastSavedAt`, `statusMessage`)
    - `subscribe(listener: (state: EditorState) => void): () => void`
    - Graph mutations (pushing to 50-entry Undo stack & clearing Redo): `addNode`, `updateNode`, `renameNodeId`, `moveNodes` (supports live drag preview without flooding Undo + `commitNodeMove` on pointerup), `deleteSelection`, `duplicateSelectedNode`, `addEdge`, `updateEdge`, `deleteEdge`, `autoLayout`, `updateMeta`, `loadPreset`, `importJson`
    - History: `undo()`, `redo()`
    - Selection/view: `selectNode(id, additive?)`, `selectEdge(id)`, `clearSelection()`, `setViewport(vp)`, `setViewMode(mode)`, `toggleSnap()`
    - Simulation: `gather(nodeId, mult?)`, `setInventory(nodeId, count)`, `simulateWave()`, `craft(nodeId)`, `resetSimulation()`
    - Persistence: `STORAGE_KEY = 'craftgraph.autosave.v1'`, injectable `StorageLike` adapter for deterministic unit testing.

- [ ] **Step 1: Write failing tests in `tests/store.test.ts`**

Cover:
- Initializes from saved storage when valid, otherwise falls back to `getPreset('bone_reliquary')`.
- Undo/Redo restores previous `doc` and recomputes `validation`; new mutation clears Redo stack; stack caps at 50 entries.
- `moveNodes` updates positions live without pushing Undo entries; `commitNodeMove` pushes a single Undo snapshot per drag.
- Review Focus #1: `renameNodeId` migrates `selectedNodeIds`, `sim.inventory`, and `sim.unlockedRanks` to the new ID cleanly.
- Deleting a selected node clears it from `selectedNodeIds` and cleans up `sim`.
- `importJson` with invalid JSON returns `{ ok: false, errors }` and leaves current `doc` untouched.

- [ ] **Step 2: Run failing test to confirm RED**

Run: `bun run test tests/store.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/store.ts`**

Implement `EditorStore` with debounced persistence (flushing synchronously when `debounceMs === 0` in tests) and structured `statusMessage` updates for screen-reader live announcements.

- [ ] **Step 4: Verify GREEN**

Run: `bun run test`
Expected: ALL core unit test suites pass (`scaling`, `graph-ops`, `validator`, `simulator`, `godot-io`, `store`).

---

### Task 7: Design System Styles, Semantic App Shell, Toolbar & Interactive DOM+SVG Graph Canvas

**Files:**
- Create: `index.html`
- Create: `src/styles/tokens.css`, `src/styles/layout.css`, `src/styles/canvas.css`, `src/styles/panels.css`
- Create: `src/ui/toolbar.ts`, `src/ui/canvas.ts`

**Interfaces:**
- Consumes: `EditorStore` from `src/core/store.ts`, `listPresets` from `src/core/presets.ts`, `computeScaledCost` from `src/core/scaling.ts`
- Produces:
  - `mountToolbar(el: HTMLElement, store: EditorStore, actions: { openExport: () => void; openImport: () => void; fitView: () => void; focusDiagnostics: () => void }): void`
  - `mountCanvas(el: HTMLElement, store: EditorStore): { fitView: () => void; centerOnNodes: (nodeIds: string[]) => void; zoomBy: (delta: number) => void; resetZoom: () => void }`

- [ ] **Step 1: Create `index.html` and CSS design system (`src/styles/*.css`)**

- `index.html`:
  - `<!DOCTYPE html>`, `<html lang="en">`, descriptive `<title>CraftGraph — Crafting & Tech-Tree Graph Editor</title>`, Google Fonts (`Space Grotesk` + `JetBrains Mono` with clean system fallbacks), `<meta name="description">`.
  - Semantic landmarks: `<header id="app-toolbar">`, `<main id="workspace">` containing `<section id="canvas-pane">` (graph viewport + HUD controls + minimap + `[popover]` canvas context menu), `<section id="preview-pane">` (hidden in `editor` mode, split in `split` mode, full in `preview` mode), `<aside id="inspector-pane">`.
  - Native `<dialog id="export-dialog" closedby="any" aria-labelledby="export-dialog-title">` and `<dialog id="import-dialog" closedby="any" aria-labelledby="import-dialog-title">`.
  - Centralized polite live region `<div id="live-announcer" class="visually-hidden" aria-live="polite" aria-atomic="true"></div>`.
- `src/styles/tokens.css`:
  - `color-scheme: dark;`, tactile obsidian/slate palette (`--bg-canvas: #131210`, `--bg-surface: #1b1916`, `--bg-elevated: #24211d`, `--border-subtle: #35302a`, `--border-strong: #4e473e`, `--text-primary: #ece6dc`, `--text-muted: #a69c8e`), semantic node & diagnostic tokens (`--accent-resource: #d4b98c`, `--accent-item: #6ca6a6`, `--accent-upgrade: #d98445`, `--color-error: #d94b4b`, `--color-warning: #d9a036`, `--color-valid: #5ca36d`).
  - `:focus-visible` high-contrast outline (`outline: 2px solid var(--accent-upgrade); outline-offset: 2px`), `.visually-hidden`, `@media (forced-colors: active)` border/outline fallbacks, standard `scrollbar-color` / `scrollbar-width: thin` with `@supports not (scrollbar-color: auto)` WebKit fallback.
- `src/styles/canvas.css`:
  - Matte dark drafting-table canvas surface with subtle radial vignette depth (**zero** grid-line background patterns, **zero** purple hues, **zero** glowing neon shadows).
  - Node cards with clear semantic left rail bar (solid muted accent), header with glyph + name + type chip, body showing key stats or `Max Rank` badge, left Input port & right Output port (`>= 24px` hit target via invisible padding ring for WCAG 2.5.8).
  - Distinct diagnostic overlays: crimson dashed border + `CYCLE` text pill on cyclic nodes; crimson animated dashed SVG wire (`stroke-dasharray` flow, disabled under `@media (prefers-reduced-motion: reduce)`); amber dashed border + `ORPHAN` text pill on orphan nodes.
  - Distinct wire styling: `Consumes` = solid warm stroke + quantity pill (`20×`); `Requires` = dashed teal-slate stroke + `Req Lv.1` pill; selected edge highlighted clearly.
  - Interactive bottom-right Minimap showing color-coded node rectangles, error/warning dots, and draggable viewport box.

- [ ] **Step 2: Implement `src/ui/toolbar.ts`**

- Brand mark (`<h1>CraftGraph</h1>`) + editable graph title badge.
- Presets button using native `popovertarget="presets-popover"` (with viewport-aware positioning fallback) listing *Bone Charm Reliquary*, *Demo: Orphans & Cycles*, *Blank Graph*.
- Node placement buttons: `+ Resource`, `+ Item`, `+ Upgrade` (places near viewport center with slight stagger).
- Live Diagnostics pill button showing exact error & warning counts with icons + text (`0 Errors · 0 Warnings` / `1 Cycle · 2 Orphans`); clicking focuses the Diagnostics list in the Inspector.
- Mode segmented toggle (`Editor` | `Split` | `Player Preview`) using `aria-pressed`.
- Utility controls: Undo, Redo, Auto-Layout, Snap toggle (`Snap 20px`), Import JSON, Export Godot JSON.

- [ ] **Step 3: Implement `src/ui/canvas.ts`**

- Smooth GPU-accelerated `transform: translate(x, y) scale(zoom)` stage for HTML node cards + synchronized SVG overlay for cubic Bézier wires and inline interactive pill labels.
- Cursor-centered wheel zoom (`0.25x`–`2.0x`), empty-canvas / middle-mouse / Space+drag panning, HUD zoom controls (`-`, `100%`, `+`, `Fit`).
- Smooth node dragging (supports dragging multi-selected nodes together, optional `20px` snap, calls `store.moveNodes` during drag and `store.commitNodeMove` on pointerup).
- Port-to-port drag wiring: pointerdown on Output port draws live SVG Bézier wire to cursor, highlights hovered Input ports, pointerup on Input port calls `store.addEdge(source, target, defaultKind)` (defaulting to `'requires'` if `source.type === 'upgrade'`, else `'consumes'`).
- Double-click empty canvas or right-click opens native `[popover]` context menu at cursor (using anchor element + JS viewport-clamped fallback) with `Add Resource Here`, `Add Item Here`, `Add Upgrade Here`, `Fit View`, `Auto-Layout`.
- Bottom-right Minimap canvas/SVG synchronized with graph bounds & viewport, clickable/draggable to pan viewport.
- Exposes `fitView()`, `centerOnNodes(ids)`, `zoomBy(delta)`, `resetZoom()`.

- [ ] **Step 4: Typecheck**

Verify `src/core` + `src/ui/toolbar.ts` + `src/ui/canvas.ts` compile cleanly with Task 8 wiring `src/main.ts`.

---

### Task 8: Context Inspector, Live Player Crafting UI Preview, Godot Modals & App Bootstrap

**Files:**
- Create: `src/ui/inspector.ts`, `src/ui/preview.ts`, `src/ui/modals.ts`, `src/main.ts`

**Interfaces:**
- Consumes: `EditorStore`, `computeScaledCost`/`computeStatsAtRank`/`computeRankTable` from `src/core/scaling.ts`, `evaluateRecipe`/`getActiveBuildSummary` from `src/core/simulator.ts`, `exportToGodotJson`/`generateGodotLoaderScript` from `src/core/godot-io.ts`, `mountToolbar`, `mountCanvas`
- Produces: complete runnable CraftGraph web app

- [ ] **Step 1: Implement `src/ui/inspector.ts`**

Context-sensitive right `<aside>` with explicit `<label for="...">` on every input:
- **When a Node is selected:**
  - Header with type badge, Duplicate button, Delete button.
  - Core fields: Name, Godot ID (`snake_case` with live error hint if colliding), Node Type selector, Category, Editor Glyph picker (compact row of relevant icons + custom input), Godot Icon Path (`res://...`), Tags (comma-separated or chip add/remove), Description.
  - Type-specific section:
    - `Resource`: `Drop Amount (+Gather)`.
    - `Item`: `Craft Output Quantity`.
    - `Upgrade`: `Max Rank`, `Cost Scaling Mode` (`flat` | `linear` | `multiplier` | `custom`), `Scaling Factor` or comma-separated `Custom Multipliers`, plus a live semantic `<table>` (`<caption>` + `<th scope="col">`) previewing Rank 1..N exact scaled costs and resolved stats!
  - **Stats & Effects** editor: list of `{ key, value, perRank, unit }` rows with type toggle (`number`/`text`/`boolean`), `+ Add Stat` button, and per-row remove button.
  - **Connections** summary: clickable list of incoming & outgoing edges (clicking selects that edge) + quick "+ Wire Dependency" dropdown selector so users can also wire dependencies via keyboard without mouse dragging!
  - Node-level diagnostics callouts (if node is in a cycle or orphan).
- **When an Edge is selected:**
  - Shows `Source -> Target` header, `Wire Kind` toggle (`Consumes` vs `Requires`), `Base Quantity` (when `Consumes`) or `Min Rank / Count` (when `Requires`), Delete Wire button, and any edge diagnostic warning.
- **When nothing is selected (or Diagnostics focused):**
  - Graph Metadata (`Name`, `Description`), Graph Stats (nodes/edges count), and the **Diagnostics Panel** listing every Circular Dependency error and Orphan / Semantic warning with clickable **"Focus"** buttons that pan/center the canvas onto the offending nodes!

- [ ] **Step 2: Implement `src/ui/preview.ts`**

Live **Player Crafting UI Preview** reacting instantaneously to every graph edit:
- **Simulated Inventory Strip:**
  - Lists every `Resource` (and crafted `Item` with count > 0 or craftable) showing glyph, name, live count, quick `+Gather (+dropAmount)` button, `-`/`+` adjusters, plus top-level **Simulate Wave** and **Reset Run** buttons.
- **Active Build Summary:**
  - Compact horizontal shelf showing unlocked permanent upgrades (`Cooldown Shield Lv. 2 · 10s cooldown, 1 charge`) so the dev feels the build coming together.
- **Crafting & Charm Browser:**
  - `<search>` element with search input + filter tabs (`All`, `Upgrades`, `Items`, `Craftable Now`).
  - Responsive card grid of all craftable nodes (`Upgrade`, `Item`, plus any `Resource` with incoming edges):
    - Card header: glyph, name, category/tags, rank pips (`●●○ Rank 2 / 3` or `MAXED` for Upgrades; owned badge for Items).
    - Stat preview: shows current rank stats -> next rank stats with clear numeric deltas (e.g., `cooldown_sec: 12s -> 10s`).
    - Requirement checklist: each `Consumes` ingredient (showing scaled cost for next rank, e.g., `Bones 45 / 30 ✓` or `15 / 30 ✕`) and each `Requires` prerequisite (`Bone Charm Lv. 1 ✓` or `🔒`).
    - Diagnostic state badge if `in_cycle` (`Blocked: Circular Recipe`) or `no_inputs` (`Uncraftable: No Inputs`).
    - Primary action button (`Upgrade to Rank 2`, `Craft ×1`, or disabled/reason state).
- **Recent Craft Log:** Compact collapsible `<details>` showing the last 8 simulated actions.

- [ ] **Step 3: Implement `src/ui/modals.ts`**

Native `<dialog closedby="any">` modals following Modern Web Guidance:
- Light-dismiss fallback installed once when `!('closedBy' in HTMLDialogElement.prototype)` (pointerdown + pointerup outside bounding rect).
- `close` listener resets `dialog.returnValue = ''`.
- **Export Godot JSON Dialog (`#export-dialog`):**
  - Non-blocking validation banner if `errorCount > 0 || warningCount > 0`.
  - Two tabs (`Godot JSON (v1.0)` | `GDScript Loader (Godot 4)`).
  - Toggle checkboxes: `Include _editor layout (lossless re-import)` (default ON), `Include precomputed upgrade ranks` (default ON).
  - Accessible `<pre role="region" aria-labelledby="export-preview-label" tabindex="0"><code>` displaying live formatted output.
  - Buttons: `Copy to Clipboard` (announces via live region + button feedback), `Download .json` (slugified filename), `Close`.
- **Import JSON Dialog (`#import-dialog`):**
  - File upload input (`.json`) + `<textarea>` paste area.
  - Inline `role="alert"` error panel showing validation issues if import fails without disturbing the active graph.
  - Buttons: `Import Graph`, `Cancel`.

- [ ] **Step 4: Implement `src/main.ts` and preserve clean focus/keyboard shortcuts**

- Instantiate `EditorStore` with browser `localStorage`.
- Mount `toolbar`, `canvas`, `inspector`, `preview`, `modals`.
- Wire global keyboard shortcuts (ignoring events when focus is inside `<input>`, `<textarea>`, `<select>`, or open `<dialog>`):
  - `Ctrl/Cmd+Z` -> Undo; `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y` -> Redo
  - `Delete` / `Backspace` -> Delete selection
  - `Ctrl/Cmd+D` -> Duplicate selected node
  - `F` -> Fit View; `0` -> Reset 100% zoom; `+`/`-` -> Zoom
  - `1` / `2` / `3` -> Editor / Split / Player Preview mode
- Update `#live-announcer` whenever `state.statusMessage` changes.

- [ ] **Step 5: Run full test suite and production build**

Run: `bun run test && bun run build`
Expected: All Vitest tests pass and `tsc --noEmit && vite build` succeeds with 0 errors, producing `dist/`.

---

### Task 9: User-Friendly README, Production Verification & Live Browser Smoke Test

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: built `dist/`, `server.js`, and final app behavior
- Produces: verified production build, verified interactive UX in real browser, and clear user documentation

- [ ] **Step 1: Write user-friendly `README.md`**

Include clear, jargon-free sections for indie game developers:
1. **What CraftGraph Is** (1-paragraph summary + feature highlights).
2. **Quick Start** (`bun install`, `bun run dev`, `bun run build`, `npm start`, `bun run test`).
3. **Core Concepts** (Resources vs Items vs Multi-Rank Upgrades; `Consumes` vs `Requires` wires; custom categories, tags & per-rank stats for future-proofing).
4. **Automatic Graph Validation** (explaining Circular Dependency errors, Orphan warnings, and Semantic advisories with how to inspect & fix them).
5. **Testing with the Player Crafting UI Preview** (gathering drops, Simulate Wave, verifying rank scaling & prerequisite chains, Active Build Summary).
6. **Using Exported JSON in Godot 4** (schema overview, `_editor` & precomputed `ranks` options, lossless re-import, and a short drop-in GDScript snippet showing `CraftingDatabase.new().load_from_file("res://data/recipe_graph.json")`).
7. **Keyboard Shortcuts & Canvas Controls** (table of mouse & keyboard shortcuts).

- [ ] **Step 2: Run full verification suite**

Run:
- `bun run test` -> all tests pass
- `bun run build` -> TypeScript typecheck + Vite production bundle succeed with 0 errors
- `node --check server.js` -> syntax valid

- [ ] **Step 3: Live browser verification**

1. Free port 8080 (`lsof -ti :8080 | xargs kill -9 2>/dev/null || true`) and launch `node server.js` as a background daemon (`IsDaemon: true`) on `http://localhost:8080`.
2. Delegate to the `browser` subagent (`Model: "flash"`) to open `http://localhost:8080` and verify:
   - Default *Bone Charm Reliquary* preset renders cleanly on the zoomable canvas with 0 errors/warnings and zero console/page errors.
   - Switching to *Demo: Orphans & Cycles* highlights red cycle edges/nodes and amber orphan nodes with matching diagnostic counts.
   - Switching back to *Bone Charm Reliquary* and opening **Split** / **Player Preview**, clicking **Simulate Wave**, crafting `Bone Dust` & `Bone Charm`, and upgrading `Cooldown Shield` from Rank 0 -> Rank 1 -> Rank 2 deducts scaled Bones and updates stats (`12s -> 10s`) in Active Build Summary.
   - Opening **Export Godot JSON** shows valid v1.0 JSON and switches cleanly to the **GDScript Loader** tab; closing works cleanly.
   - Captures a verification screenshot to confirm visual polish and layout integrity.
3. Stop the temporary local server if deploying or confirm next steps per `build-application` Step 12.
