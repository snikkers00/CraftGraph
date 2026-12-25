import { computeRankTable } from '../core/scaling';
import type { EditorState, EditorStore } from '../core/store';
import type {
  CostScalingMode,
  CraftEdge,
  CraftNode,
  EdgeKind,
  NodeType,
  StatDef,
} from '../core/types';

export interface InspectorActions {
  centerOnNodes: (nodeIds: string[]) => void;
}

const GLYPH_PRESETS = ['🦴', '◈', '⬢', '✧', '❖', '☥', '🛡', '»', '☾', '✹', '⚒', '✦', '⚔', '◎', '†'];

function formatStatSummary(stats: Record<string, number | string | boolean>): string {
  const entries = Object.entries(stats);
  if (entries.length === 0) return '—';
  return entries.map(([k, v]) => `${k}: ${String(v)}`).join(', ');
}

function makeField(labelText: string, inputEl: HTMLElement, id: string, hintText?: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const label = document.createElement('label');
  label.setAttribute('for', id);
  label.textContent = labelText;
  inputEl.id = id;
  wrap.append(label, inputEl);
  if (hintText) {
    const hint = document.createElement('span');
    hint.className = 'field-hint';
    hint.textContent = hintText;
    wrap.appendChild(hint);
  }
  return wrap;
}

export function mountInspector(
  el: HTMLElement,
  store: EditorStore,
  actions: InspectorActions
): { focusDiagnostics: () => void } {
  let lastSelectionKey = '';
  let lastStructuralSig = '';

  function computeStructuralSig(state: EditorState): string {
    const node = state.selectedNodeIds.length === 1
      ? state.doc.nodes.find((n) => n.id === state.selectedNodeIds[0])
      : undefined;
    const edge = state.selectedEdgeId
      ? state.doc.edges.find((e) => e.id === state.selectedEdgeId)
      : undefined;
    const nodeSig = node
      ? JSON.stringify({
          id: node.id,
          type: node.type,
          name: node.name,
          description: node.description,
          category: node.category,
          tags: node.tags,
          icon: node.icon,
          glyph: node.glyph,
          dropAmount: node.dropAmount,
          craftOutputQty: node.craftOutputQty,
          maxRank: node.maxRank,
          costScaling: node.costScaling,
          stats: node.stats,
        })
      : '';
    const edgeSig = edge ? JSON.stringify(edge) : '';
    const diagSig = state.validation.diagnostics.map((d) => `${d.id}:${d.severity}:${d.message}`).join('|');
    return [
      state.selectedNodeIds.join(','),
      state.selectedEdgeId ?? '',
      state.doc.meta.name,
      state.doc.meta.description,
      state.doc.nodes.length,
      state.doc.edges.length,
      diagSig,
      nodeSig,
      edgeSig,
      state.doc.edges.map((e) => `${e.id}:${e.source}:${e.target}:${e.kind}:${e.quantity}:${e.minRank}`).join('|'),
    ].join('::');
  }

  function renderRankTableInto(wrap: HTMLElement, node: CraftNode, state: EditorState): void {
    wrap.innerHTML = '';
    if (node.type !== 'upgrade') return;
    const incoming = state.doc.edges.filter((e) => e.target === node.id);
    const rows = computeRankTable(node, incoming);
    const nodeMap = new Map(state.doc.nodes.map((n) => [n.id, n]));

    const table = document.createElement('table');
    table.className = 'rank-table';
    const caption = document.createElement('caption');
    caption.textContent = 'Precomputed per-rank costs & stats (exported to Godot)';
    table.appendChild(caption);

    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    for (const h of ['Lv', 'Consumes', 'Stats']) {
      const th = document.createElement('th');
      th.setAttribute('scope', 'col');
      th.textContent = h;
      hr.appendChild(th);
    }
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const r of rows) {
      const tr = document.createElement('tr');
      const tdRank = document.createElement('td');
      tdRank.textContent = `Lv.${r.rank}`;
      const tdCost = document.createElement('td');
      const costParts = Object.entries(r.consumes).map(
        ([sid, qty]) => `${qty} ${nodeMap.get(sid)?.name ?? sid}`
      );
      tdCost.textContent = costParts.length > 0 ? costParts.join(', ') : '—';
      const tdStats = document.createElement('td');
      tdStats.textContent = formatStatSummary(r.stats);
      tr.append(tdRank, tdCost, tdStats);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
  }

  function renderNodeEditor(node: CraftNode, state: EditorState): void {
    el.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'panel-header';
    const titleBox = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.className = 'panel-title';
    h2.textContent = `${node.glyph} ${node.name}`;
    const sub = document.createElement('p');
    sub.className = 'panel-subtitle';
    sub.textContent = `${node.type.toUpperCase()} · ${node.id}`;
    titleBox.append(h2, sub);

    const headBtns = document.createElement('div');
    headBtns.className = 'toolbar-group';
    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'btn';
    dupBtn.textContent = 'Dup';
    dupBtn.setAttribute('aria-label', `Duplicate ${node.name}`);
    dupBtn.addEventListener('click', () => store.duplicateSelectedNode());
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger';
    delBtn.textContent = 'Del';
    delBtn.setAttribute('aria-label', `Delete ${node.name}`);
    delBtn.addEventListener('click', () => store.deleteSelection());
    headBtns.append(dupBtn, delBtn);
    head.append(titleBox, headBtns);
    el.appendChild(head);

    // Node diagnostics if any
    const nodeDiags = state.validation.nodeDiagnostics.get(node.id) ?? [];
    if (nodeDiags.length > 0) {
      const diagList = document.createElement('ul');
      diagList.className = 'diag-list';
      for (const d of nodeDiags) {
        const li = document.createElement('li');
        li.className = `diag-item is-${d.severity}`;
        const tag = document.createElement('span');
        tag.className = 'diag-tag';
        tag.textContent = d.severity === 'error' ? '▲ Cycle Error' : '! Warning';
        const msg = document.createElement('span');
        msg.className = 'diag-item-msg';
        msg.textContent = d.message;
        li.append(tag, msg);
        diagList.appendChild(li);
      }
      el.appendChild(diagList);
    }

    // Core Fields
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = node.name;
    nameInput.addEventListener('change', () => {
      const val = nameInput.value.trim();
      if (val) store.updateNode(node.id, { name: val });
    });
    el.appendChild(makeField('Display Name', nameInput, 'insp-node-name'));

    const idError = document.createElement('span');
    idError.className = 'field-error';
    idError.setAttribute('role', 'alert');
    const idInput = document.createElement('input');
    idInput.type = 'text';
    idInput.dataset.mono = 'true';
    idInput.value = node.id;
    idInput.addEventListener('change', () => {
      const res = store.renameNodeId(node.id, idInput.value);
      if (res.error) {
        idError.textContent = res.error;
        idInput.value = node.id;
      } else {
        idError.textContent = '';
      }
    });
    const idWrap = makeField(
      'Godot ID (snake_case)',
      idInput,
      'insp-node-id',
      'Renaming updates all connected wires and preview state.'
    );
    idWrap.appendChild(idError);
    el.appendChild(idWrap);

    const row = document.createElement('div');
    row.className = 'field-row';

    const typeSel = document.createElement('select');
    for (const t of ['resource', 'item', 'upgrade'] as NodeType[]) {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = t === 'resource' ? 'Resource' : t === 'item' ? 'Item' : 'Upgrade';
      if (node.type === t) opt.selected = true;
      typeSel.appendChild(opt);
    }
    typeSel.addEventListener('change', () => {
      store.updateNode(node.id, { type: typeSel.value as NodeType });
    });
    row.appendChild(makeField('Node Type', typeSel, 'insp-node-type'));

    const catInput = document.createElement('input');
    catInput.type = 'text';
    catInput.value = node.category;
    catInput.setAttribute('placeholder', 'charm, drop...');
    catInput.addEventListener('change', () => {
      store.updateNode(node.id, { category: catInput.value.trim() });
    });
    row.appendChild(makeField('Category', catInput, 'insp-node-cat'));
    el.appendChild(row);

    // Glyph Picker
    const glyphWrap = document.createElement('div');
    glyphWrap.className = 'field';
    const glyphLabel = document.createElement('label');
    glyphLabel.setAttribute('for', 'insp-node-glyph');
    glyphLabel.textContent = 'Editor Glyph';
    const glyphPicker = document.createElement('div');
    glyphPicker.className = 'glyph-picker';
    for (const g of GLYPH_PRESETS) {
      const gb = document.createElement('button');
      gb.type = 'button';
      gb.className = 'glyph-btn';
      gb.textContent = g;
      gb.setAttribute('aria-pressed', String(node.glyph === g));
      gb.setAttribute('aria-label', `Use glyph ${g}`);
      gb.addEventListener('click', () => store.updateNode(node.id, { glyph: g }));
      glyphPicker.appendChild(gb);
    }
    const glyphInput = document.createElement('input');
    glyphInput.id = 'insp-node-glyph';
    glyphInput.type = 'text';
    glyphInput.value = node.glyph;
    glyphInput.maxLength = 4;
    glyphInput.addEventListener('change', () => {
      const g = glyphInput.value.trim();
      if (g) store.updateNode(node.id, { glyph: g });
    });
    glyphWrap.append(glyphLabel, glyphPicker, glyphInput);
    el.appendChild(glyphWrap);

    const tagsInput = document.createElement('input');
    tagsInput.type = 'text';
    tagsInput.value = node.tags.join(', ');
    tagsInput.setAttribute('placeholder', 'permanent, defensive, charm');
    tagsInput.addEventListener('change', () => {
      const tags = tagsInput.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      store.updateNode(node.id, { tags });
    });
    el.appendChild(makeField('Tags (comma-separated)', tagsInput, 'insp-node-tags'));

    const iconInput = document.createElement('input');
    iconInput.type = 'text';
    iconInput.dataset.mono = 'true';
    iconInput.value = node.icon;
    iconInput.setAttribute('placeholder', 'res://assets/icons/icon.png');
    iconInput.addEventListener('change', () => {
      store.updateNode(node.id, { icon: iconInput.value.trim() });
    });
    el.appendChild(makeField('Godot Icon Path', iconInput, 'insp-node-icon'));

    const descInput = document.createElement('textarea');
    descInput.value = node.description;
    descInput.addEventListener('change', () => {
      store.updateNode(node.id, { description: descInput.value });
    });
    el.appendChild(makeField('Description (shown in preview)', descInput, 'insp-node-desc'));

    // Type-Specific Configuration
    const specSec = document.createElement('section');
    specSec.className = 'panel-section';
    const specTitle = document.createElement('h3');
    specTitle.className = 'panel-section-title';

    if (node.type === 'resource') {
      specTitle.textContent = 'Resource Settings';
      specSec.appendChild(specTitle);
      const dropInput = document.createElement('input');
      dropInput.type = 'number';
      dropInput.min = '1';
      dropInput.step = '1';
      dropInput.value = String(node.dropAmount);
      dropInput.addEventListener('change', () => {
        store.updateNode(node.id, { dropAmount: Number(dropInput.value) });
      });
      specSec.appendChild(
        makeField('Drop Amount (+Gather)', dropInput, 'insp-drop-amt', 'Added per click or Simulate Wave.')
      );
    } else if (node.type === 'item') {
      specTitle.textContent = 'Item Crafting Settings';
      specSec.appendChild(specTitle);
      const qtyInput = document.createElement('input');
      qtyInput.type = 'number';
      qtyInput.min = '1';
      qtyInput.step = '1';
      qtyInput.value = String(node.craftOutputQty);
      qtyInput.addEventListener('change', () => {
        store.updateNode(node.id, { craftOutputQty: Number(qtyInput.value) });
      });
      specSec.appendChild(makeField('Output Quantity per Craft', qtyInput, 'insp-craft-qty'));
    } else {
      specTitle.textContent = 'Multi-Rank Upgrade Scaling';
      specSec.appendChild(specTitle);

      const uRow = document.createElement('div');
      uRow.className = 'field-row';
      const maxRankInput = document.createElement('input');
      maxRankInput.type = 'number';
      maxRankInput.min = '1';
      maxRankInput.max = '20';
      maxRankInput.step = '1';
      maxRankInput.value = String(node.maxRank);
      maxRankInput.addEventListener('change', () => {
        store.updateNode(node.id, { maxRank: Number(maxRankInput.value) });
      });
      uRow.appendChild(makeField('Max Rank', maxRankInput, 'insp-max-rank'));

      const modeSel = document.createElement('select');
      for (const m of ['flat', 'linear', 'multiplier', 'custom'] as CostScalingMode[]) {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        if (node.costScaling.mode === m) opt.selected = true;
        modeSel.appendChild(opt);
      }
      modeSel.addEventListener('change', () => {
        const mode = modeSel.value as CostScalingMode;
        const nextScaling =
          mode === 'custom'
            ? {
                mode,
                factor: node.costScaling.factor,
                customMultipliers:
                  node.costScaling.customMultipliers && node.costScaling.customMultipliers.length > 0
                    ? node.costScaling.customMultipliers
                    : Array.from({ length: node.maxRank }, (_, i) => Number((1 + i * 0.5).toFixed(2))),
              }
            : { mode, factor: mode === 'multiplier' && node.costScaling.factor < 1 ? 1.5 : node.costScaling.factor };
        store.updateNode(node.id, { costScaling: nextScaling });
      });
      uRow.appendChild(makeField('Cost Scaling Mode', modeSel, 'insp-scale-mode'));
      specSec.appendChild(uRow);

      if (node.costScaling.mode === 'linear' || node.costScaling.mode === 'multiplier') {
        const factorInput = document.createElement('input');
        factorInput.type = 'number';
        factorInput.step = '0.05';
        factorInput.min = '0';
        factorInput.value = String(node.costScaling.factor);
        factorInput.addEventListener('change', () => {
          store.updateNode(node.id, {
            costScaling: { ...node.costScaling, factor: Number(factorInput.value) },
          });
        });
        specSec.appendChild(
          makeField(
            node.costScaling.mode === 'linear'
              ? 'Linear Factor (base × (1 + factor × (r - 1)))'
              : 'Multiplier Base (base × factor^(r - 1))',
            factorInput,
            'insp-scale-factor'
          )
        );
      } else if (node.costScaling.mode === 'custom') {
        const customInput = document.createElement('input');
        customInput.type = 'text';
        customInput.dataset.mono = 'true';
        customInput.value = (node.costScaling.customMultipliers ?? [1]).join(', ');
        customInput.addEventListener('change', () => {
          const parts = customInput.value.split(',').map((s) => s.trim());
          while (parts.length > 0 && parts[parts.length - 1] === '') {
            parts.pop();
          }
          const parsed = parts.map((s) => {
            const n = Number(s);
            return s !== '' && Number.isFinite(n) && n > 0 ? n : 1;
          });
          store.updateNode(node.id, {
            costScaling: {
              ...node.costScaling,
              customMultipliers: parsed.length > 0 ? parsed : [1],
            },
          });
        });
        specSec.appendChild(
          makeField('Custom Multipliers (comma-separated per rank)', customInput, 'insp-scale-custom')
        );
      }

      const tableWrap = document.createElement('div');
      tableWrap.id = 'insp-rank-table';
      renderRankTableInto(tableWrap, node, state);
      specSec.appendChild(tableWrap);
    }
    el.appendChild(specSec);

    // Stats & Effects Editor
    const statsSec = document.createElement('section');
    statsSec.className = 'panel-section';
    const statsHead = document.createElement('div');
    statsHead.style.display = 'flex';
    statsHead.style.alignItems = 'center';
    statsHead.style.justifyContent = 'space-between';
    statsHead.style.marginBottom = '8px';
    const statsTitle = document.createElement('h3');
    statsTitle.className = 'panel-section-title';
    statsTitle.style.margin = '0';
    statsTitle.textContent = 'Stats & Effects (Future-Proof)';
    const addStatBtn = document.createElement('button');
    addStatBtn.type = 'button';
    addStatBtn.className = 'btn';
    addStatBtn.style.minBlockSize = '24px';
    addStatBtn.style.fontSize = '11px';
    addStatBtn.textContent = '+ Add Stat';
    addStatBtn.addEventListener('click', () => {
      const nextStats: StatDef[] = [
        ...node.stats,
        { key: `stat_${node.stats.length + 1}`, value: 1, perRank: 0, unit: '' },
      ];
      store.updateNode(node.id, { stats: nextStats });
    });
    statsHead.append(statsTitle, addStatBtn);
    statsSec.appendChild(statsHead);

    node.stats.forEach((stat, idx) => {
      const card = document.createElement('div');
      card.className = 'stat-card';

      const topRow = document.createElement('div');
      topRow.className = 'stat-editor-row';

      const keyIn = document.createElement('input');
      keyIn.type = 'text';
      keyIn.value = stat.key;
      keyIn.setAttribute('aria-label', `Stat ${idx + 1} key`);
      keyIn.addEventListener('change', () => {
        const next = node.stats.map((s, i) => (i === idx ? { ...s, key: keyIn.value.trim() } : s));
        store.updateNode(node.id, { stats: next });
      });

      const valTypeSel = document.createElement('select');
      valTypeSel.setAttribute('aria-label', `Stat ${idx + 1} value type`);
      for (const vt of ['number', 'text', 'boolean']) {
        const o = document.createElement('option');
        o.value = vt;
        o.textContent = vt;
        const curType = typeof stat.value === 'boolean' ? 'boolean' : typeof stat.value === 'string' ? 'text' : 'number';
        if (vt === curType) o.selected = true;
        valTypeSel.appendChild(o);
      }
      valTypeSel.addEventListener('change', () => {
        const vt = valTypeSel.value;
        const nextVal = vt === 'boolean' ? true : vt === 'text' ? String(stat.value) : Number(stat.value) || 0;
        const next = node.stats.map((s, i) => (i === idx ? { ...s, value: nextVal } : s));
        store.updateNode(node.id, { stats: next });
      });

      const valIn = document.createElement('input');
      valIn.setAttribute('aria-label', `Stat ${idx + 1} base value`);
      if (typeof stat.value === 'boolean') {
        valIn.type = 'checkbox';
        valIn.checked = stat.value;
        valIn.style.width = '18px';
        valIn.addEventListener('change', () => {
          const next = node.stats.map((s, i) => (i === idx ? { ...s, value: valIn.checked } : s));
          store.updateNode(node.id, { stats: next });
        });
      } else {
        valIn.type = typeof stat.value === 'number' ? 'number' : 'text';
        valIn.step = 'any';
        valIn.value = String(stat.value);
        valIn.addEventListener('change', () => {
          const parsed =
            typeof stat.value === 'number' ? (Number.isFinite(Number(valIn.value)) ? Number(valIn.value) : 0) : valIn.value;
          const next = node.stats.map((s, i) => (i === idx ? { ...s, value: parsed } : s));
          store.updateNode(node.id, { stats: next });
        });
      }

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn btn-danger';
      rmBtn.style.minBlockSize = '24px';
      rmBtn.style.minInlineSize = '24px';
      rmBtn.style.padding = '0';
      rmBtn.textContent = '×';
      rmBtn.setAttribute('aria-label', `Remove stat ${stat.key}`);
      rmBtn.addEventListener('click', () => {
        store.updateNode(node.id, { stats: node.stats.filter((_, i) => i !== idx) });
      });

      topRow.append(keyIn, valTypeSel, valIn, rmBtn);
      card.appendChild(topRow);

      if (typeof stat.value === 'number') {
        const subRow = document.createElement('div');
        subRow.className = 'stat-editor-sub';
        const perIn = document.createElement('input');
        perIn.type = 'number';
        perIn.step = 'any';
        perIn.value = String(stat.perRank ?? 0);
        perIn.setAttribute('placeholder', 'per rank delta');
        perIn.setAttribute('aria-label', `Stat ${idx + 1} per rank delta`);
        perIn.addEventListener('change', () => {
          const next = node.stats.map((s, i) =>
            i === idx ? { ...s, perRank: Number.isFinite(Number(perIn.value)) ? Number(perIn.value) : 0 } : s
          );
          store.updateNode(node.id, { stats: next });
        });
        const unitIn = document.createElement('input');
        unitIn.type = 'text';
        unitIn.value = stat.unit ?? '';
        unitIn.setAttribute('placeholder', 'unit (s, %, HP)');
        unitIn.setAttribute('aria-label', `Stat ${idx + 1} unit`);
        unitIn.addEventListener('change', () => {
          const trimmed = unitIn.value.trim();
          const next = node.stats.map((s, i) => {
            if (i !== idx) return s;
            const copy = { ...s };
            if (trimmed) copy.unit = trimmed;
            else delete copy.unit;
            return copy;
          });
          store.updateNode(node.id, { stats: next });
        });
        subRow.append(perIn, unitIn);
        card.appendChild(subRow);
      }

      statsSec.appendChild(card);
    });
    el.appendChild(statsSec);

    // Connections & Keyboard-accessible Quick Wire
    const connSec = document.createElement('section');
    connSec.className = 'panel-section';
    const connTitle = document.createElement('h3');
    connTitle.className = 'panel-section-title';
    connTitle.textContent = 'Connections';
    connSec.appendChild(connTitle);

    const nodeMap = new Map(state.doc.nodes.map((n) => [n.id, n]));
    const incident = state.doc.edges.filter((e) => e.source === node.id || e.target === node.id);

    if (incident.length === 0) {
      const p = document.createElement('p');
      p.className = 'field-hint';
      p.textContent = 'No connected wires yet.';
      connSec.appendChild(p);
    } else {
      const ul = document.createElement('ul');
      ul.className = 'conn-list';
      for (const edge of incident) {
        const li = document.createElement('li');
        li.className = 'conn-item';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'conn-item-btn';
        const otherId = edge.target === node.id ? edge.source : edge.target;
        const otherName = nodeMap.get(otherId)?.name ?? otherId;
        const dir = edge.target === node.id ? '←' : '→';
        const amt = edge.kind === 'consumes' ? `${edge.quantity}×` : `Req Lv.${edge.minRank}`;
        btn.textContent = `${dir} ${otherName} (${edge.kind}: ${amt})`;
        btn.addEventListener('click', () => store.selectEdge(edge.id));
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-danger';
        del.style.minBlockSize = '22px';
        del.style.minInlineSize = '22px';
        del.style.padding = '0';
        del.textContent = '×';
        del.setAttribute('aria-label', `Remove wire with ${otherName}`);
        del.addEventListener('click', () => store.deleteEdge(edge.id));
        li.append(btn, del);
        ul.appendChild(li);
      }
      connSec.appendChild(ul);
    }

    // Quick add incoming dependency (great for keyboard users!)
    const quickWrap = document.createElement('div');
    quickWrap.className = 'field';
    quickWrap.style.marginTop = '10px';
    const quickLabel = document.createElement('label');
    quickLabel.setAttribute('for', 'insp-quick-wire-src');
    quickLabel.textContent = 'Add Input Dependency';
    const quickRow = document.createElement('div');
    quickRow.style.display = 'flex';
    quickRow.style.gap = '6px';
    const srcSel = document.createElement('select');
    srcSel.id = 'insp-quick-wire-src';
    for (const candidate of state.doc.nodes) {
      const opt = document.createElement('option');
      opt.value = candidate.id;
      const suffix = candidate.id === node.id ? ' — self-loop' : '';
      opt.textContent = `${candidate.glyph} ${candidate.name} (${candidate.type}${suffix})`;
      srcSel.appendChild(opt);
    }
    const wireBtn = document.createElement('button');
    wireBtn.type = 'button';
    wireBtn.className = 'btn';
    wireBtn.textContent = '+ Wire';
    wireBtn.addEventListener('click', () => {
      const srcId = srcSel.value;
      const srcNode = nodeMap.get(srcId);
      if (!srcNode) return;
      const kind: EdgeKind = srcNode.type === 'upgrade' ? 'requires' : 'consumes';
      store.addEdge(srcId, node.id, kind, kind === 'consumes' ? 5 : 1);
    });
    quickRow.append(srcSel, wireBtn);
    quickWrap.append(quickLabel, quickRow);
    connSec.appendChild(quickWrap);
    el.appendChild(connSec);
  }

  function renderEdgeEditor(edge: CraftEdge, state: EditorState): void {
    el.innerHTML = '';
    const src = state.doc.nodes.find((n) => n.id === edge.source);
    const tgt = state.doc.nodes.find((n) => n.id === edge.target);

    const head = document.createElement('div');
    head.className = 'panel-header';
    const box = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.className = 'panel-title';
    h2.textContent = 'Dependency Wire';
    const sub = document.createElement('p');
    sub.className = 'panel-subtitle';
    sub.textContent = `${src?.name ?? edge.source} → ${tgt?.name ?? edge.target}`;
    box.append(h2, sub);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => store.deleteEdge(edge.id));
    head.append(box, delBtn);
    el.appendChild(head);

    const edgeDiags = state.validation.edgeDiagnostics.get(edge.id) ?? [];
    if (edgeDiags.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'diag-list';
      ul.style.marginBottom = '12px';
      for (const d of edgeDiags) {
        const li = document.createElement('li');
        li.className = `diag-item is-${d.severity}`;
        const tag = document.createElement('span');
        tag.className = 'diag-tag';
        tag.textContent = d.severity === 'error' ? '▲ Cycle Error' : '! Advisory';
        const msg = document.createElement('span');
        msg.className = 'diag-item-msg';
        msg.textContent = d.message;
        li.append(tag, msg);
        ul.appendChild(li);
      }
      el.appendChild(ul);
    }

    const errBox = document.createElement('span');
    errBox.className = 'field-error';
    errBox.setAttribute('role', 'alert');

    const kindSel = document.createElement('select');
    const optC = document.createElement('option');
    optC.value = 'consumes';
    optC.textContent = 'Consumes (deducted on craft)';
    if (edge.kind === 'consumes') optC.selected = true;
    const optR = document.createElement('option');
    optR.value = 'requires';
    optR.textContent = 'Requires (non-consumed prerequisite)';
    if (edge.kind === 'requires') optR.selected = true;
    kindSel.append(optC, optR);
    kindSel.addEventListener('change', () => {
      const res = store.updateEdge(edge.id, { kind: kindSel.value as EdgeKind });
      if (res.error) {
        errBox.textContent = res.error;
        kindSel.value = edge.kind;
      } else {
        errBox.textContent = '';
      }
    });
    const kindWrap = makeField('Wire Semantics', kindSel, 'insp-edge-kind');
    kindWrap.appendChild(errBox);
    el.appendChild(kindWrap);

    if (edge.kind === 'consumes') {
      const qtyIn = document.createElement('input');
      qtyIn.type = 'number';
      qtyIn.min = '1';
      qtyIn.step = '1';
      qtyIn.value = String(edge.quantity);
      qtyIn.addEventListener('change', () => {
        store.updateEdge(edge.id, { quantity: Number(qtyIn.value) });
      });
      el.appendChild(
        makeField(
          'Base Quantity (Rank 1)',
          qtyIn,
          'insp-edge-qty',
          tgt?.type === 'upgrade'
            ? `Scaled per rank using ${tgt.name}'s "${tgt.costScaling.mode}" rule.`
            : 'Amount deducted each time this recipe is crafted.'
        )
      );
    } else {
      const minIn = document.createElement('input');
      minIn.type = 'number';
      minIn.min = '1';
      minIn.step = '1';
      minIn.value = String(edge.minRank);
      minIn.addEventListener('change', () => {
        store.updateEdge(edge.id, { minRank: Number(minIn.value) });
      });
      el.appendChild(
        makeField(
          src?.type === 'upgrade' ? 'Minimum Required Rank' : 'Minimum Held Count',
          minIn,
          'insp-edge-minrank',
          'Checked before crafting without consuming the source.'
        )
      );
    }
  }

  function renderGraphOverview(state: EditorState): void {
    el.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'panel-header';
    const box = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.className = 'panel-title';
    h2.textContent = 'Graph & Diagnostics';
    const sub = document.createElement('p');
    sub.className = 'panel-subtitle';
    sub.textContent = 'Select any node or wire to edit properties.';
    box.append(h2, sub);
    head.appendChild(box);
    el.appendChild(head);

    // Metrics
    const metrics = document.createElement('div');
    metrics.className = 'metrics-grid';
    const counts = [
      { v: state.doc.nodes.filter((n) => n.type === 'resource').length, l: 'Resources' },
      { v: state.doc.nodes.filter((n) => n.type === 'item').length, l: 'Items' },
      { v: state.doc.nodes.filter((n) => n.type === 'upgrade').length, l: 'Upgrades' },
    ];
    for (const c of counts) {
      const m = document.createElement('div');
      m.className = 'metric-box';
      const mv = document.createElement('div');
      mv.className = 'metric-val';
      mv.textContent = String(c.v);
      const ml = document.createElement('div');
      ml.className = 'metric-label';
      ml.textContent = c.l;
      m.append(mv, ml);
      metrics.appendChild(m);
    }
    el.appendChild(metrics);

    // Diagnostics section
    const diagSec = document.createElement('section');
    diagSec.className = 'panel-section';
    diagSec.id = 'diagnostics-section';
    const dt = document.createElement('h3');
    dt.className = 'panel-section-title';
    const errWord = state.validation.errorCount === 1 ? 'Error' : 'Errors';
    const warnWord = state.validation.warningCount === 1 ? 'Warning' : 'Warnings';
    dt.textContent = `Live Validation (${state.validation.errorCount} ${errWord} · ${state.validation.warningCount} ${warnWord})`;
    diagSec.appendChild(dt);

    if (state.validation.diagnostics.length === 0) {
      const ok = document.createElement('div');
      ok.className = 'empty-state-box';
      ok.style.borderColor = 'rgba(98, 173, 116, 0.45)';
      ok.style.color = 'var(--color-valid)';
      ok.textContent = '✓ Graph is healthy — no circular recipes or orphan nodes detected.';
      diagSec.appendChild(ok);
    } else {
      const ul = document.createElement('ul');
      ul.className = 'diag-list';
      for (const d of state.validation.diagnostics) {
        const li = document.createElement('li');
        li.className = `diag-item is-${d.severity}`;
        const top = document.createElement('div');
        top.style.display = 'flex';
        top.style.alignItems = 'center';
        top.style.justifyContent = 'space-between';
        const tag = document.createElement('span');
        tag.className = 'diag-tag';
        tag.textContent = d.severity === 'error' ? '▲ Circular Error' : '! Warning';
        const focusBtn = document.createElement('button');
        focusBtn.type = 'button';
        focusBtn.className = 'btn';
        focusBtn.style.minBlockSize = '22px';
        focusBtn.style.fontSize = '11px';
        focusBtn.textContent = 'Focus';
        focusBtn.addEventListener('click', () => {
          if (d.nodeIds.length > 0) {
            store.selectNode(d.nodeIds[0]!, false);
            actions.centerOnNodes(d.nodeIds);
          } else if (d.edgeIds.length > 0) {
            store.selectEdge(d.edgeIds[0]!);
          }
        });
        top.append(tag, focusBtn);
        const msg = document.createElement('span');
        msg.className = 'diag-item-msg';
        msg.textContent = d.message;
        li.append(top, msg);
        ul.appendChild(li);
      }
      diagSec.appendChild(ul);
    }
    el.appendChild(diagSec);

    // Graph Metadata
    const metaSec = document.createElement('section');
    metaSec.className = 'panel-section';
    const mt = document.createElement('h3');
    mt.className = 'panel-section-title';
    mt.textContent = 'Project Metadata';
    metaSec.appendChild(mt);

    const gName = document.createElement('input');
    gName.type = 'text';
    gName.value = state.doc.meta.name;
    gName.addEventListener('change', () => {
      store.updateMeta({ name: gName.value.trim() || 'Untitled Recipe Graph' });
    });
    metaSec.appendChild(makeField('Graph Title', gName, 'insp-graph-name'));

    const gDesc = document.createElement('textarea');
    gDesc.value = state.doc.meta.description;
    gDesc.addEventListener('change', () => {
      store.updateMeta({ description: gDesc.value });
    });
    metaSec.appendChild(makeField('Notes / Description', gDesc, 'insp-graph-desc'));
    el.appendChild(metaSec);
  }

  function render(state: EditorState, force = false): void {
    const selKey = `${state.selectedNodeIds.join(',')}|${state.selectedEdgeId ?? ''}`;
    const structSig = computeStructuralSig(state);

    if (!force && selKey === lastSelectionKey && structSig === lastStructuralSig) {
      return;
    }

    const activeEl = document.activeElement as HTMLElement | null;
    const focusedInside = Boolean(activeEl && el.contains(activeEl));
    const prevFocusId = focusedInside && activeEl?.id ? activeEl.id : null;
    const prevScrollTop = el.scrollTop;

    lastSelectionKey = selKey;
    lastStructuralSig = structSig;

    if (state.selectedEdgeId) {
      const edge = state.doc.edges.find((e) => e.id === state.selectedEdgeId);
      if (edge) {
        renderEdgeEditor(edge, state);
      } else {
        renderGraphOverview(state);
      }
    } else if (state.selectedNodeIds.length === 1) {
      const node = state.doc.nodes.find((n) => n.id === state.selectedNodeIds[0]);
      if (node) {
        renderNodeEditor(node, state);
      } else {
        renderGraphOverview(state);
      }
    } else {
      renderGraphOverview(state);
    }

    el.scrollTop = prevScrollTop;
    if (prevFocusId) {
      const restored = el.querySelector(`#${CSS.escape(prevFocusId)}`) as HTMLElement | null;
      restored?.focus();
    }
  }

  function focusDiagnostics(): void {
    store.clearSelection();
    render(store.getState(), true);
    const sec = el.querySelector('#diagnostics-section') as HTMLElement | null;
    sec?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  render(store.getState(), true);
  store.subscribe((s) => render(s));

  return { focusDiagnostics };
}
