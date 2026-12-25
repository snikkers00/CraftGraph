import type { GraphDocument } from './types';

export const PRESET_IDS = ['bone_reliquary', 'demo_diagnostics', 'blank'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

const PRESET_LIST: Array<{ id: PresetId; name: string; subtitle: string }> = [
  {
    id: 'bone_reliquary',
    name: 'Bone Charm Reliquary',
    subtitle: '2.5D Survivors meta-upgrade tree (0 errors)',
  },
  {
    id: 'demo_diagnostics',
    name: 'Demo: Orphans & Cycles',
    subtitle: 'Sample graph with broken loops and dead ends',
  },
  {
    id: 'blank',
    name: 'Blank Graph',
    subtitle: 'Empty drafting canvas',
  },
];

export function listPresets(): Array<{ id: PresetId; name: string; subtitle: string }> {
  return [...PRESET_LIST];
}

function cloneDoc(doc: GraphDocument): GraphDocument {
  return JSON.parse(JSON.stringify(doc)) as GraphDocument;
}

const BONE_RELIQUARY: GraphDocument = {
  meta: {
    name: 'Bone Charm Reliquary (2.5D Survivors)',
    description:
      'Meta-progression tree where enemies drop Bones, Soul Shards, and Cursed Iron to forge permanent multi-rank charm upgrades.',
  },
  viewport: { x: 40, y: 40, zoom: 0.92 },
  nodes: [
    // Column 0 — Enemy Drop Resources
    {
      id: 'bones',
      type: 'resource',
      name: 'Bones',
      description: 'Brittle skeletal fragments dropped by horde enemies.',
      category: 'drop',
      tags: ['common', 'enemy_drop'],
      icon: 'res://assets/icons/bones.png',
      glyph: '🦴',
      stats: [],
      dropAmount: 25,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 60, y: 80 },
    },
    {
      id: 'soul_shards',
      type: 'resource',
      name: 'Soul Shards',
      description: 'Pale embers harvested from elite wraiths.',
      category: 'drop',
      tags: ['uncommon', 'elite_drop'],
      icon: 'res://assets/icons/soul_shards.png',
      glyph: '◈',
      stats: [],
      dropAmount: 8,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 60, y: 290 },
    },
    {
      id: 'cursed_iron',
      type: 'resource',
      name: 'Cursed Iron',
      description: 'Heavy dark-iron scrap recovered from crypt bosses.',
      category: 'drop',
      tags: ['rare', 'boss_drop'],
      icon: 'res://assets/icons/cursed_iron.png',
      glyph: '⬢',
      stats: [],
      dropAmount: 4,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 60, y: 500 },
    },

    // Column 1 — Crafted Materials & Tier-1 Charm
    {
      id: 'bone_dust',
      type: 'item',
      name: 'Bone Dust',
      description: 'Finely ground calcium powder used to bind charm runes.',
      category: 'material',
      tags: ['refined', 'charm_mat'],
      icon: 'res://assets/icons/bone_dust.png',
      glyph: '✧',
      stats: [],
      dropAmount: 1,
      craftOutputQty: 2,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 380, y: 80 },
    },
    {
      id: 'bone_charm',
      type: 'upgrade',
      name: 'Bone Charm',
      description: 'Foundational permanent talisman that bolsters max health and unlocks defensive charms.',
      category: 'charm',
      tags: ['permanent', 'foundation', 'defensive'],
      icon: 'res://assets/icons/bone_charm.png',
      glyph: '☥',
      stats: [
        { key: 'max_hp_bonus', value: 15, perRank: 15, unit: 'HP' },
        { key: 'armor', value: 1, perRank: 1 },
      ],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 3,
      costScaling: { mode: 'linear', factor: 0.5 },
      position: { x: 380, y: 290 },
    },
    {
      id: 'sanctified_core',
      type: 'item',
      name: 'Sanctified Core',
      description: 'Volatile reliquary core forged from soul shards and cursed iron.',
      category: 'material',
      tags: ['refined', 'relic_mat'],
      icon: 'res://assets/icons/sanctified_core.png',
      glyph: '❖',
      stats: [],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 380, y: 500 },
    },

    // Column 2 — Mid-Tier Multi-Rank Upgrades
    {
      id: 'cooldown_shield',
      type: 'upgrade',
      name: 'Cooldown Shield',
      description: 'Periodically raises a bone barrier that absorbs the next incoming hit.',
      category: 'charm',
      tags: ['permanent', 'defensive', 'shield'],
      icon: 'res://assets/icons/cooldown_shield.png',
      glyph: '🛡',
      stats: [
        { key: 'cooldown_sec', value: 12, perRank: -2, unit: 's' },
        { key: 'shield_charges', value: 1, perRank: 0 },
        { key: 'blocks_projectiles', value: true },
      ],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 3,
      costScaling: { mode: 'linear', factor: 0.5 },
      position: { x: 710, y: 120 },
    },
    {
      id: 'spectral_dash',
      type: 'upgrade',
      name: 'Spectral Dash',
      description: 'Shortens phase-dash recharge and briefly turns the player intangible.',
      category: 'charm',
      tags: ['permanent', 'mobility'],
      icon: 'res://assets/icons/spectral_dash.png',
      glyph: '»',
      stats: [
        { key: 'dash_cooldown_sec', value: 5, perRank: -0.75, unit: 's' },
        { key: 'invuln_sec', value: 0.35, perRank: 0.1, unit: 's' },
      ],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 3,
      costScaling: { mode: 'multiplier', factor: 1.6 },
      position: { x: 710, y: 340 },
    },
    {
      id: 'vampiric_sigil',
      type: 'upgrade',
      name: 'Vampiric Sigil',
      description: 'Chance on enemy slay to siphon vitality into the charm bearer.',
      category: 'relic',
      tags: ['permanent', 'sustain', 'offensive'],
      icon: 'res://assets/icons/vampiric_sigil.png',
      glyph: '☾',
      stats: [
        { key: 'lifesteal_pct', value: 3, perRank: 2, unit: '%' },
        { key: 'heal_on_elite', value: 5, perRank: 3, unit: 'HP' },
      ],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 3,
      costScaling: { mode: 'custom', factor: 1, customMultipliers: [1, 2, 3.5] },
      position: { x: 710, y: 540 },
    },

    // Column 3 —Capstone Evolution Charm
    {
      id: 'thorns_aegis',
      type: 'upgrade',
      name: 'Thorns Aegis',
      description: 'When Cooldown Shield shatters, erupts bone splinters that damage nearby foes.',
      category: 'charm',
      tags: ['permanent', 'defensive', 'evolution'],
      icon: 'res://assets/icons/thorns_aegis.png',
      glyph: '✹',
      stats: [
        { key: 'burst_damage', value: 45, perRank: 25, unit: 'DMG' },
        { key: 'burst_radius', value: 2.5, perRank: 0.75, unit: 'm' },
      ],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 3,
      costScaling: { mode: 'multiplier', factor: 1.5 },
      position: { x: 1050, y: 220 },
    },
  ],
  edges: [
    // Bones -> Bone Dust
    { id: 'br_e1', source: 'bones', target: 'bone_dust', kind: 'consumes', quantity: 10, minRank: 1 },
    // Bones -> Bone Charm
    { id: 'br_e2', source: 'bones', target: 'bone_charm', kind: 'consumes', quantity: 15, minRank: 1 },
    // Soul Shards + Cursed Iron -> Sanctified Core
    { id: 'br_e3', source: 'soul_shards', target: 'sanctified_core', kind: 'consumes', quantity: 4, minRank: 1 },
    { id: 'br_e4', source: 'cursed_iron', target: 'sanctified_core', kind: 'consumes', quantity: 2, minRank: 1 },
    // Cooldown Shield
    { id: 'br_e5', source: 'bones', target: 'cooldown_shield', kind: 'consumes', quantity: 20, minRank: 1 },
    { id: 'br_e6', source: 'bone_dust', target: 'cooldown_shield', kind: 'consumes', quantity: 1, minRank: 1 },
    { id: 'br_e7', source: 'bone_charm', target: 'cooldown_shield', kind: 'requires', quantity: 1, minRank: 1 },
    // Spectral Dash
    { id: 'br_e8', source: 'soul_shards', target: 'spectral_dash', kind: 'consumes', quantity: 6, minRank: 1 },
    { id: 'br_e9', source: 'bone_charm', target: 'spectral_dash', kind: 'requires', quantity: 1, minRank: 1 },
    // Vampiric Sigil
    { id: 'br_e10', source: 'sanctified_core', target: 'vampiric_sigil', kind: 'consumes', quantity: 1, minRank: 1 },
    { id: 'br_e11', source: 'bone_dust', target: 'vampiric_sigil', kind: 'consumes', quantity: 2, minRank: 1 },
    // Thorns Aegis (requires Cooldown Shield Lv.2!)
    { id: 'br_e12', source: 'cooldown_shield', target: 'thorns_aegis', kind: 'requires', quantity: 1, minRank: 2 },
    { id: 'br_e13', source: 'sanctified_core', target: 'thorns_aegis', kind: 'consumes', quantity: 1, minRank: 1 },
    { id: 'br_e14', source: 'cursed_iron', target: 'thorns_aegis', kind: 'consumes', quantity: 3, minRank: 1 },
  ],
};

const DEMO_DIAGNOSTICS: GraphDocument = {
  meta: {
    name: 'Demo: Orphans & Cycles',
    description:
      'Diagnostic showcase containing a 3-node circular recipe, a disconnected orphan drop, an uncraftable relic, and an upgrade-consumption advisory.',
  },
  viewport: { x: 60, y: 60, zoom: 0.95 },
  nodes: [
    {
      id: 'ash_dust',
      type: 'resource',
      name: 'Ash Dust',
      description: 'Valid root drop feeding the cycle.',
      category: 'drop',
      tags: ['demo'],
      icon: '',
      glyph: '∴',
      stats: [],
      dropAmount: 10,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 80, y: 120 },
    },
    {
      id: 'cursed_prism',
      type: 'item',
      name: 'Cursed Prism',
      description: 'Part of a circular dependency.',
      category: 'material',
      tags: ['cycle_demo'],
      icon: '',
      glyph: '△',
      stats: [],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 390, y: 60 },
    },
    {
      id: 'obsidian_seal',
      type: 'upgrade',
      name: 'Obsidian Seal',
      description: 'Requires Cursed Prism and feeds Soul Key.',
      category: 'charm',
      tags: ['cycle_demo'],
      icon: '',
      glyph: '◉',
      stats: [{ key: 'curse_resist', value: 10, perRank: 5, unit: '%' }],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 2,
      costScaling: { mode: 'linear', factor: 0.5 },
      position: { x: 700, y: 140 },
    },
    {
      id: 'soul_key',
      type: 'item',
      name: 'Soul Key',
      description: 'Closes the cycle back into Cursed Prism.',
      category: 'material',
      tags: ['cycle_demo'],
      icon: '',
      glyph: '⚷',
      stats: [],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 460, y: 290 },
    },
    {
      id: 'forgotten_coin',
      type: 'resource',
      name: 'Forgotten Coin',
      description: 'Completely disconnected orphan node.',
      category: 'drop',
      tags: ['orphan'],
      icon: '',
      glyph: '◎',
      stats: [],
      dropAmount: 5,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 80, y: 380 },
    },
    {
      id: 'phantom_hilt',
      type: 'item',
      name: 'Phantom Hilt',
      description: 'Has no recipe inputs, so it cannot be crafted.',
      category: 'material',
      tags: ['orphan'],
      icon: '',
      glyph: '†',
      stats: [],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 380, y: 470 },
    },
    {
      id: 'ghost_blade',
      type: 'upgrade',
      name: 'Ghost Blade',
      description: 'Depends on uncraftable Phantom Hilt.',
      category: 'weapon',
      tags: ['weapon'],
      icon: '',
      glyph: '⚔',
      stats: [{ key: 'damage', value: 18, perRank: 6, unit: 'DMG' }],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 3,
      costScaling: { mode: 'linear', factor: 0.5 },
      position: { x: 700, y: 470 },
    },
  ],
  edges: [
    { id: 'dd_e1', source: 'ash_dust', target: 'cursed_prism', kind: 'consumes', quantity: 5, minRank: 1 },
    { id: 'dd_e2', source: 'cursed_prism', target: 'obsidian_seal', kind: 'consumes', quantity: 1, minRank: 1 },
    { id: 'dd_e3', source: 'obsidian_seal', target: 'soul_key', kind: 'consumes', quantity: 1, minRank: 1 },
    { id: 'dd_e4', source: 'soul_key', target: 'cursed_prism', kind: 'consumes', quantity: 1, minRank: 1 },
    { id: 'dd_e5', source: 'phantom_hilt', target: 'ghost_blade', kind: 'consumes', quantity: 1, minRank: 1 },
  ],
};

const BLANK_GRAPH: GraphDocument = {
  meta: {
    name: 'Untitled Recipe Graph',
    description: 'Start by placing Resources, Items, and Upgrades on the canvas.',
  },
  viewport: { x: 80, y: 80, zoom: 1 },
  nodes: [],
  edges: [],
};

export function getPreset(id: PresetId): GraphDocument {
  switch (id) {
    case 'bone_reliquary':
      return cloneDoc(BONE_RELIQUARY);
    case 'demo_diagnostics':
      return cloneDoc(DEMO_DIAGNOSTICS);
    case 'blank':
      return cloneDoc(BLANK_GRAPH);
  }
}
