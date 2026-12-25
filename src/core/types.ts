export type NodeType = 'resource' | 'item' | 'upgrade';
export type EdgeKind = 'consumes' | 'requires';
export type CostScalingMode = 'flat' | 'linear' | 'multiplier' | 'custom';

export interface CostScaling {
  mode: CostScalingMode;
  factor: number;
  customMultipliers?: number[];
}

export interface StatDef {
  key: string;
  value: number | string | boolean;
  perRank?: number;
  unit?: string;
}

export interface Position {
  x: number;
  y: number;
}

export interface CraftNode {
  id: string;
  type: NodeType;
  name: string;
  description: string;
  category: string;
  tags: string[];
  icon: string;
  glyph: string;
  stats: StatDef[];
  dropAmount: number;
  craftOutputQty: number;
  maxRank: number;
  costScaling: CostScaling;
  position: Position;
}

export interface CraftEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  quantity: number;
  minRank: number;
}

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}

export interface GraphMeta {
  name: string;
  description: string;
}

export interface GraphDocument {
  meta: GraphMeta;
  nodes: CraftNode[];
  edges: CraftEdge[];
  viewport: ViewportState;
}

export type DiagnosticSeverity = 'error' | 'warning';

export type DiagnosticCode =
  | 'circular_dependency'
  | 'orphan_disconnected'
  | 'orphan_unused_resource'
  | 'orphan_uncraftable'
  | 'consumes_upgrade'
  | 'unreachable_min_rank';

export interface Diagnostic {
  id: string;
  severity: DiagnosticSeverity;
  code: DiagnosticCode;
  message: string;
  nodeIds: string[];
  edgeIds: string[];
}

export interface ValidationResult {
  diagnostics: Diagnostic[];
  errorCount: number;
  warningCount: number;
  cycleNodeIds: Set<string>;
  cycleEdgeIds: Set<string>;
  orphanNodeIds: Set<string>;
  nodeDiagnostics: Map<string, Diagnostic[]>;
  edgeDiagnostics: Map<string, Diagnostic[]>;
}

export interface RequirementStatus {
  edgeId: string;
  sourceId: string;
  sourceName: string;
  sourceType: NodeType;
  sourceGlyph: string;
  kind: EdgeKind;
  required: number;
  have: number;
  met: boolean;
  unreachable?: boolean;
}

export type CraftBlockReason =
  | 'not_found'
  | 'pure_resource'
  | 'in_cycle'
  | 'no_inputs'
  | 'max_rank_reached'
  | 'missing_prereq'
  | 'insufficient_ingredients';

export interface RecipeEvaluation {
  nodeId: string;
  canCraft: boolean;
  blockReason?: CraftBlockReason;
  blockMessage?: string;
  currentRank: number;
  nextRank: number;
  maxRank: number;
  outputQty: number;
  requirements: RequirementStatus[];
  currentStats: Record<string, number | string | boolean>;
  nextStats: Record<string, number | string | boolean>;
}

export interface CraftLogEntry {
  id: string;
  timestamp: number;
  nodeId: string;
  nodeName: string;
  nodeType: NodeType;
  action: 'gather' | 'wave' | 'craft' | 'upgrade' | 'reset';
  detail: string;
}

export interface SimulationState {
  inventory: Record<string, number>;
  unlockedRanks: Record<string, number>;
  log: CraftLogEntry[];
}

export interface RankTableRow {
  rank: number;
  consumes: Record<string, number>;
  requires: Record<string, number>;
  stats: Record<string, number | string | boolean>;
}

export interface GodotExportOptions {
  includeEditorData: boolean;
  includePrecomputedRanks: boolean;
}

export interface GodotStatDef {
  key: string;
  value: number | string | boolean;
  per_rank?: number;
  unit?: string;
}

export interface GodotNodeV1 {
  id: string;
  type: NodeType;
  name: string;
  description: string;
  category: string;
  tags: string[];
  icon: string;
  stat_definitions: GodotStatDef[];
  drop_amount?: number;
  craft_output_qty?: number;
  max_rank?: number;
  cost_scaling?: {
    mode: CostScalingMode;
    factor: number;
    custom_multipliers?: number[];
  };
  ranks?: Array<{
    rank: number;
    consumes: Record<string, number>;
    requires: Record<string, number>;
    stats: Record<string, number | string | boolean>;
  }>;
}

export interface GodotRecipeEntry {
  id: string;
  qty: number;
}

export interface GodotRequireEntry {
  id: string;
  min_rank: number;
}

export interface GodotRecipeV1 {
  output_id: string;
  output_qty: number;
  consumes: GodotRecipeEntry[];
  requires: GodotRequireEntry[];
}

export interface GodotExportV1 {
  schema_version: '1.0';
  graph_meta: {
    name: string;
    description: string;
    exported_at: string;
  };
  nodes: Record<string, GodotNodeV1>;
  recipes: Record<string, GodotRecipeV1>;
  _editor?: {
    glyphs: Record<string, string>;
    positions: Record<string, Position>;
    viewport: ViewportState;
  };
}

export type ImportResult =
  | { ok: true; doc: GraphDocument; warnings: string[] }
  | { ok: false; errors: string[] };

export type ViewMode = 'editor' | 'split' | 'preview';

export interface ActiveBuildItem {
  node: CraftNode;
  rank: number;
  maxRank: number;
  stats: Record<string, number | string | boolean>;
}
