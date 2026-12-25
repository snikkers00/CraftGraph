import { autoLayoutGraph, createEdgeId, defaultNodeConfig, slugifyId } from './graph-ops';
import { computeRankTable, sanitizePositiveInt } from './scaling';
import type {
  CostScaling,
  CostScalingMode,
  CraftEdge,
  CraftNode,
  GodotExportOptions,
  GodotExportV1,
  GodotNodeV1,
  GodotRecipeV1,
  GodotStatDef,
  GraphDocument,
  ImportResult,
  NodeType,
  Position,
  StatDef,
  ViewportState,
} from './types';

const VALID_TYPES = new Set<NodeType>(['resource', 'item', 'upgrade']);
const VALID_SCALING_MODES = new Set<CostScalingMode>(['flat', 'linear', 'multiplier', 'custom']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function exportToGodotJson(
  doc: GraphDocument,
  options?: Partial<GodotExportOptions>
): GodotExportV1 {
  const includeEditorData = options?.includeEditorData ?? true;
  const includePrecomputedRanks = options?.includePrecomputedRanks ?? true;

  const nodes: Record<string, GodotNodeV1> = {};
  const recipes: Record<string, GodotRecipeV1> = {};
  const glyphs: Record<string, string> = {};
  const positions: Record<string, Position> = {};

  const nodeIds = new Set(doc.nodes.map((n) => n.id));

  for (const node of doc.nodes) {
    const statDefinitions: GodotStatDef[] = node.stats.map((s) => {
      const def: GodotStatDef = { key: s.key, value: s.value };
      if (s.perRank !== undefined && Number.isFinite(s.perRank)) {
        def.per_rank = s.perRank;
      }
      if (s.unit && s.unit.trim()) {
        def.unit = s.unit.trim();
      }
      return def;
    });

    const outNode: GodotNodeV1 = {
      id: node.id,
      type: node.type,
      name: node.name,
      description: node.description,
      category: node.category,
      tags: [...node.tags],
      icon: node.icon,
      stat_definitions: statDefinitions,
    };

    if (node.type === 'resource') {
      outNode.drop_amount = sanitizePositiveInt(node.dropAmount, 1);
      if (node.craftOutputQty !== 1) {
        outNode.craft_output_qty = sanitizePositiveInt(node.craftOutputQty, 1);
      }
    } else if (node.type === 'item') {
      outNode.craft_output_qty = sanitizePositiveInt(node.craftOutputQty, 1);
    } else {
      outNode.max_rank = sanitizePositiveInt(node.maxRank, 1);
      outNode.cost_scaling = {
        mode: node.costScaling.mode,
        factor: Number.isFinite(node.costScaling.factor) ? node.costScaling.factor : 0,
        ...(node.costScaling.customMultipliers
          ? { custom_multipliers: [...node.costScaling.customMultipliers] }
          : {}),
      };
      if (includePrecomputedRanks) {
        const incoming = doc.edges.filter((e) => e.target === node.id && nodeIds.has(e.source));
        outNode.ranks = computeRankTable(node, incoming);
      }
    }

    nodes[node.id] = outNode;
    glyphs[node.id] = node.glyph;
    positions[node.id] = { x: Math.round(node.position.x), y: Math.round(node.position.y) };

    const incoming = doc.edges.filter((e) => e.target === node.id && nodeIds.has(e.source));
    if (incoming.length > 0) {
      recipes[node.id] = {
        output_id: node.id,
        output_qty:
          node.type === 'upgrade' ? 1 : sanitizePositiveInt(node.craftOutputQty, 1),
        consumes: incoming
          .filter((e) => e.kind === 'consumes')
          .map((e) => ({ id: e.source, qty: sanitizePositiveInt(e.quantity, 1) })),
        requires: incoming
          .filter((e) => e.kind === 'requires')
          .map((e) => ({ id: e.source, min_rank: sanitizePositiveInt(e.minRank, 1) })),
      };
    }
  }

  const exported: GodotExportV1 = {
    schema_version: '1.0',
    graph_meta: {
      name: doc.meta.name,
      description: doc.meta.description,
      exported_at: new Date().toISOString(),
    },
    nodes,
    recipes,
  };

  if (includeEditorData) {
    exported._editor = {
      glyphs,
      positions,
      viewport: {
        x: Math.round(doc.viewport.x),
        y: Math.round(doc.viewport.y),
        zoom: Number.isFinite(doc.viewport.zoom) ? doc.viewport.zoom : 1,
      },
    };
  }

  return exported;
}

export function importFromGodotJson(rawJson: string): ImportResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      errors: [
        `Invalid JSON syntax: ${err instanceof Error ? err.message : 'could not parse input'}.`,
      ],
    };
  }

  if (!isRecord(parsed)) {
    return { ok: false, errors: ['Root JSON value must be an object.'] };
  }

  if (parsed.schema_version !== undefined && parsed.schema_version !== '1.0') {
    warnings.push(`Unknown schema_version "${String(parsed.schema_version)}". Attempting v1.0 import.`);
  }

  if (!isRecord(parsed.nodes)) {
    return { ok: false, errors: ['Missing or invalid "nodes" object dictionary.'] };
  }

  const editor = isRecord(parsed._editor) ? parsed._editor : undefined;
  const glyphs = editor && isRecord(editor.glyphs) ? editor.glyphs : {};
  const positions = editor && isRecord(editor.positions) ? editor.positions : {};
  let hasAllPositions = true;

  const nodes: CraftNode[] = [];
  const nodeIds = new Set<string>();

  for (const [dictKey, rawNode] of Object.entries(parsed.nodes)) {
    if (!isRecord(rawNode)) {
      errors.push(`Node entry "${dictKey}" must be an object.`);
      continue;
    }

    const rawId = typeof rawNode.id === 'string' && rawNode.id.trim() ? rawNode.id : dictKey;
    const id = slugifyId(rawId);
    if (nodeIds.has(id)) {
      errors.push(`Duplicate node ID "${id}".`);
      continue;
    }

    const rawType = typeof rawNode.type === 'string' ? rawNode.type : '';
    if (!VALID_TYPES.has(rawType as NodeType)) {
      errors.push(`Node "${dictKey}" has invalid type "${rawType}". Expected resource, item, or upgrade.`);
      continue;
    }
    const type = rawType as NodeType;
    const defaults = defaultNodeConfig(type);

    const name =
      typeof rawNode.name === 'string' && rawNode.name.trim() ? rawNode.name.trim() : id;
    const description = typeof rawNode.description === 'string' ? rawNode.description : '';
    const category =
      typeof rawNode.category === 'string' && rawNode.category.trim()
        ? rawNode.category.trim()
        : defaults.category;
    const tags = Array.isArray(rawNode.tags)
      ? rawNode.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];
    const icon = typeof rawNode.icon === 'string' ? rawNode.icon : '';
    const rawGlyph = glyphs[id] ?? glyphs[dictKey];
    const glyph =
      typeof rawGlyph === 'string' && rawGlyph.trim() ? rawGlyph.trim() : defaults.glyph;

    const stats: StatDef[] = [];
    if (Array.isArray(rawNode.stat_definitions)) {
      for (const rawStat of rawNode.stat_definitions) {
        if (!isRecord(rawStat) || typeof rawStat.key !== 'string') continue;
        const val = rawStat.value;
        if (typeof val !== 'number' && typeof val !== 'string' && typeof val !== 'boolean') {
          continue;
        }
        const stat: StatDef = { key: rawStat.key, value: val };
        if (typeof rawStat.per_rank === 'number' && Number.isFinite(rawStat.per_rank)) {
          stat.perRank = rawStat.per_rank;
        }
        if (typeof rawStat.unit === 'string' && rawStat.unit.trim()) {
          stat.unit = rawStat.unit.trim();
        }
        stats.push(stat);
      }
    }

    const dropAmount =
      typeof rawNode.drop_amount === 'number'
        ? sanitizePositiveInt(rawNode.drop_amount, defaults.dropAmount)
        : defaults.dropAmount;
    const craftOutputQty =
      typeof rawNode.craft_output_qty === 'number'
        ? sanitizePositiveInt(rawNode.craft_output_qty, defaults.craftOutputQty)
        : defaults.craftOutputQty;
    const maxRank =
      typeof rawNode.max_rank === 'number'
        ? sanitizePositiveInt(rawNode.max_rank, defaults.maxRank)
        : defaults.maxRank;

    let costScaling: CostScaling = { ...defaults.costScaling };
    if (isRecord(rawNode.cost_scaling)) {
      const modeRaw = rawNode.cost_scaling.mode;
      const mode = VALID_SCALING_MODES.has(modeRaw as CostScalingMode)
        ? (modeRaw as CostScalingMode)
        : defaults.costScaling.mode;
      const factor =
        typeof rawNode.cost_scaling.factor === 'number' &&
        Number.isFinite(rawNode.cost_scaling.factor)
          ? Math.max(0, rawNode.cost_scaling.factor)
          : defaults.costScaling.factor;
      const customMultipliers = Array.isArray(rawNode.cost_scaling.custom_multipliers)
        ? rawNode.cost_scaling.custom_multipliers.map((n) =>
            typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 1
          )
        : undefined;
      costScaling = customMultipliers ? { mode, factor, customMultipliers } : { mode, factor };
    }

    const rawPos = positions[id] ?? positions[dictKey];
    let position: Position = { x: 0, y: 0 };
    if (
      isRecord(rawPos) &&
      typeof rawPos.x === 'number' &&
      Number.isFinite(rawPos.x) &&
      typeof rawPos.y === 'number' &&
      Number.isFinite(rawPos.y)
    ) {
      position = { x: Math.round(rawPos.x), y: Math.round(rawPos.y) };
    } else {
      hasAllPositions = false;
    }

    nodeIds.add(id);
    nodes.push({
      id,
      type,
      name,
      description,
      category,
      tags,
      icon,
      glyph,
      stats,
      dropAmount,
      craftOutputQty,
      maxRank,
      costScaling,
      position,
    });
  }

  const edges: CraftEdge[] = [];
  if (parsed.recipes !== undefined) {
    if (!isRecord(parsed.recipes)) {
      errors.push('"recipes" must be an object dictionary.');
    } else {
      for (const [recipeKey, rawRecipe] of Object.entries(parsed.recipes)) {
        if (!isRecord(rawRecipe)) {
          errors.push(`Recipe "${recipeKey}" must be an object.`);
          continue;
        }
        const targetRaw =
          typeof rawRecipe.output_id === 'string' && rawRecipe.output_id.trim()
            ? rawRecipe.output_id
            : recipeKey;
        const targetId = slugifyId(targetRaw);
        if (!nodeIds.has(targetId)) {
          errors.push(`Recipe "${recipeKey}" references unknown target node "${targetRaw}".`);
          continue;
        }

        if (typeof rawRecipe.output_qty === 'number') {
          const targetNode = nodes.find((n) => n.id === targetId);
          if (targetNode && targetNode.type !== 'upgrade') {
            targetNode.craftOutputQty = sanitizePositiveInt(rawRecipe.output_qty, 1);
          }
        }

        if (Array.isArray(rawRecipe.consumes)) {
          for (const entry of rawRecipe.consumes) {
            if (!isRecord(entry) || typeof entry.id !== 'string') continue;
            const sourceId = slugifyId(entry.id);
            if (!nodeIds.has(sourceId)) {
              errors.push(`Recipe "${targetId}" consumes unknown node "${entry.id}".`);
              continue;
            }
            const qty =
              typeof entry.qty === 'number' ? sanitizePositiveInt(entry.qty, 1) : 1;
            const dup = edges.some(
              (e) => e.source === sourceId && e.target === targetId && e.kind === 'consumes'
            );
            if (!dup) {
              edges.push({
                id: createEdgeId(),
                source: sourceId,
                target: targetId,
                kind: 'consumes',
                quantity: qty,
                minRank: 1,
              });
            }
          }
        }

        if (Array.isArray(rawRecipe.requires)) {
          for (const entry of rawRecipe.requires) {
            if (!isRecord(entry) || typeof entry.id !== 'string') continue;
            const sourceId = slugifyId(entry.id);
            if (!nodeIds.has(sourceId)) {
              errors.push(`Recipe "${targetId}" requires unknown node "${entry.id}".`);
              continue;
            }
            const minRank =
              typeof entry.min_rank === 'number' ? sanitizePositiveInt(entry.min_rank, 1) : 1;
            const dup = edges.some(
              (e) => e.source === sourceId && e.target === targetId && e.kind === 'requires'
            );
            if (!dup) {
              edges.push({
                id: createEdgeId(),
                source: sourceId,
                target: targetId,
                kind: 'requires',
                quantity: 1,
                minRank,
              });
            }
          }
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const metaRec = isRecord(parsed.graph_meta) ? parsed.graph_meta : {};
  const vpRec = editor && isRecord(editor.viewport) ? editor.viewport : {};
  const viewport: ViewportState = {
    x: typeof vpRec.x === 'number' && Number.isFinite(vpRec.x) ? Math.round(vpRec.x) : 40,
    y: typeof vpRec.y === 'number' && Number.isFinite(vpRec.y) ? Math.round(vpRec.y) : 40,
    zoom:
      typeof vpRec.zoom === 'number' && Number.isFinite(vpRec.zoom)
        ? Math.max(0.25, Math.min(2, vpRec.zoom))
        : 1,
  };

  let doc: GraphDocument = {
    meta: {
      name:
        typeof metaRec.name === 'string' && metaRec.name.trim()
          ? metaRec.name.trim()
          : 'Imported Graph',
      description: typeof metaRec.description === 'string' ? metaRec.description : '',
    },
    nodes,
    edges,
    viewport,
  };

  if (!hasAllPositions && nodes.length > 0) {
    doc = autoLayoutGraph(doc);
    warnings.push('Editor positions were missing; nodes were automatically laid out.');
  }

  return { ok: true, doc, warnings };
}

export function generateGodotLoaderScript(): string {
  return `# CraftingDatabase.gd — Godot 4 loader for CraftGraph v1.0 JSON exports
class_name CraftingDatabase
extends RefCounted

var meta: Dictionary = {}
var nodes: Dictionary = {}
var recipes: Dictionary = {}

func load_from_file(path: String) -> Error:
\tif not FileAccess.file_exists(path):
\t\tpush_error("CraftingDatabase: file not found at %s" % path)
\t\treturn ERR_FILE_NOT_FOUND
\tvar file := FileAccess.open(path, FileAccess.READ)
\tif file == null:
\t\tpush_error("CraftingDatabase: failed to open %s (%s)" % [path, error_string(FileAccess.get_open_error())])
\t\treturn FileAccess.get_open_error()
\tvar raw := file.get_as_text()
\tfile.close()
\tvar parsed = JSON.parse_string(raw)
\tif typeof(parsed) != TYPE_DICTIONARY:
\t\tpush_error("CraftingDatabase: invalid JSON in %s" % path)
\t\treturn ERR_PARSE_ERROR
\tmeta = parsed.get("graph_meta", {})
\tnodes = parsed.get("nodes", {})
\trecipes = parsed.get("recipes", {})
\treturn OK

func get_node_def(node_id: String) -> Dictionary:
\treturn nodes.get(node_id, {})

func get_rank_data(upgrade_id: String, target_rank: int) -> Dictionary:
\tvar node: Dictionary = nodes.get(upgrade_id, {})
\tif node.is_empty() or target_rank < 1:
\t\treturn {}
\tif node.get("type") == "upgrade" and target_rank > int(node.get("max_rank", 1)):
\t\treturn {}
\tvar ranks: Array = node.get("ranks", [])
\tfor row in ranks:
\t\tif int(row.get("rank", 0)) == target_rank:
\t\t\treturn row
\t# Fallback if JSON was exported without precomputed ranks
\tvar recipe: Dictionary = recipes.get(upgrade_id, {})
\tvar consumes := {}
\tvar scaling: Dictionary = node.get("cost_scaling", {"mode": "flat", "factor": 1.0})
\tfor entry in recipe.get("consumes", []):
\t\tvar base_qty := int(entry.get("qty", 1))
\t\tconsumes[entry.id] = _scale_cost(base_qty, target_rank, scaling)
\tvar requires := {}
\tfor entry in recipe.get("requires", []):
\t\trequires[entry.id] = int(entry.get("min_rank", 1))
\treturn {"rank": target_rank, "consumes": consumes, "requires": requires, "stats": _compute_stats(node, target_rank)}

func can_craft(target_id: String, inventory: Dictionary, unlocked_ranks: Dictionary) -> bool:
\tvar node: Dictionary = nodes.get(target_id, {})
\tif node.is_empty() or not recipes.has(target_id):
\t\treturn false
\tvar target_rank := 1
\tif node.get("type") == "upgrade":
\t\tvar cur_rank := int(unlocked_ranks.get(target_id, 0))
\t\tvar max_rank := int(node.get("max_rank", 1))
\t\tif cur_rank >= max_rank:
\t\t\treturn false
\t\ttarget_rank = cur_rank + 1
\tvar data := get_rank_data(target_id, target_rank)
\tif data.is_empty():
\t\treturn false
\tvar consumes: Dictionary = data.get("consumes", {})
\tvar requires: Dictionary = data.get("requires", {})
\tif consumes.is_empty() and requires.is_empty():
\t\treturn false
\tfor req_id in requires.keys():
\t\tvar min_needed := int(requires[req_id])
\t\tvar src: Dictionary = nodes.get(req_id, {})
\t\tvar have := int(unlocked_ranks.get(req_id, 0)) if src.get("type") == "upgrade" else int(inventory.get(req_id, 0))
\t\tif have < min_needed:
\t\t\treturn false
\tfor res_id in consumes.keys():
\t\tvar qty_needed := int(consumes[res_id])
\t\tif int(inventory.get(res_id, 0)) < qty_needed:
\t\t\treturn false
\treturn true

func _scale_cost(base_qty: int, rank: int, scaling: Dictionary) -> int:
\tvar safe_rank := maxi(1, rank)
\tvar mode: String = str(scaling.get("mode", "flat"))
\tvar factor: float = maxf(0.0, float(scaling.get("factor", 1.0)))
\tvar raw := float(base_qty)
\tmatch mode:
\t\t"linear":
\t\t\traw = base_qty * (1.0 + factor * (safe_rank - 1))
\t\t"multiplier":
\t\t\traw = base_qty * pow(factor, safe_rank - 1)
\t\t"custom":
\t\t\tvar mults: Array = scaling.get("custom_multipliers", [])
\t\t\tvar idx := safe_rank - 1
\t\t\tvar mult := float(mults[idx]) if idx >= 0 and idx < mults.size() else 1.0
\t\t\traw = base_qty * (mult if mult > 0.0 else 1.0)
\treturn maxi(1, int(round(raw)))

func _compute_stats(node: Dictionary, rank: int) -> Dictionary:
\tvar out := {}
\tfor s in node.get("stat_definitions", []):
\t\tvar val = s.get("value")
\t\tif typeof(val) == TYPE_FLOAT or typeof(val) == TYPE_INT:
\t\t\tvar per_rank := float(s.get("per_rank", 0.0))
\t\t\tout[s.key] = float(val) + per_rank * float(rank - 1)
\t\telse:
\t\t\tout[s.key] = val
\treturn out
`;
}
