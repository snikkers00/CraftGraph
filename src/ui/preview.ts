import { evaluateRecipe, getActiveBuildSummary } from '../core/simulator';
import type { EditorState, EditorStore } from '../core/store';
import type { CraftNode } from '../core/types';

type PreviewFilter = 'all' | 'upgrades' | 'items' | 'craftable';

export function mountPreview(el: HTMLElement, store: EditorStore): void {
  let activeFilter: PreviewFilter = 'all';
  let searchQuery = '';
  let logOpen = false;
  let lastPreviewSig = '';

  function formatStatValue(node: CraftNode, key: string, value: number | string | boolean): string {
    const def = node.stats.find((s) => s.key === key);
    const unit = def?.unit ?? '';
    return `${String(value)}${unit}`;
  }

  function computePreviewSig(state: EditorState): string {
    const nodeSig = state.doc.nodes
      .map((n) =>
        [
          n.id,
          n.type,
          n.name,
          n.description,
          n.category,
          n.tags.join(','),
          n.glyph,
          n.dropAmount,
          n.craftOutputQty,
          n.maxRank,
          n.costScaling.mode,
          n.costScaling.factor,
          (n.costScaling.customMultipliers ?? []).join(','),
          JSON.stringify(n.stats),
        ].join('|')
      )
      .join(';');
    const edgeSig = state.doc.edges
      .map((e) => `${e.id}:${e.source}:${e.target}:${e.kind}:${e.quantity}:${e.minRank}`)
      .join(';');
    return [
      activeFilter,
      searchQuery,
      nodeSig,
      edgeSig,
      Array.from(state.validation.cycleNodeIds).sort().join(','),
      JSON.stringify(state.sim.inventory),
      JSON.stringify(state.sim.unlockedRanks),
      state.sim.log.length,
      state.sim.log[0]?.id ?? '',
    ].join('::');
  }

  function render(state: EditorState, force = false): void {
    const sig = computePreviewSig(state);
    if (!force && sig === lastPreviewSig) return;
    lastPreviewSig = sig;

    const activeEl = document.activeElement as HTMLElement | null;
    const focusedInside = Boolean(activeEl && el.contains(activeEl));
    const wasSearchFocused = activeEl?.id === 'preview-search-input';
    const selStart = wasSearchFocused ? (activeEl as HTMLInputElement).selectionStart : null;
    const selEnd = wasSearchFocused ? (activeEl as HTMLInputElement).selectionEnd : null;
    const prevFocusKey = focusedInside && !wasSearchFocused ? activeEl?.dataset.focusKey ?? null : null;
    const prevScrollTop = el.scrollTop;

    el.innerHTML = '';

    // Header
    const head = document.createElement('div');
    head.className = 'preview-header';
    const titleBox = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = 'Player Crafting UI Preview';
    const sub = document.createElement('p');
    sub.className = 'preview-sub';
    sub.textContent =
      'Live simulation backed directly by your graph. Gather drops, test multi-rank scaling, and spot blocked recipes.';
    titleBox.append(h2, sub);

    const actions = document.createElement('div');
    actions.className = 'toolbar-group';
    const waveBtn = document.createElement('button');
    waveBtn.type = 'button';
    waveBtn.id = 'btn-sim-wave';
    waveBtn.dataset.focusKey = 'sim-wave';
    waveBtn.className = 'btn btn-primary';
    waveBtn.textContent = '+ Simulate Wave';
    waveBtn.addEventListener('click', () => store.simulateWave());

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'btn-sim-reset';
    resetBtn.dataset.focusKey = 'sim-reset';
    resetBtn.className = 'btn';
    resetBtn.textContent = 'Reset Run';
    resetBtn.addEventListener('click', () => store.resetSimulation());
    actions.append(waveBtn, resetBtn);
    head.append(titleBox, actions);
    el.appendChild(head);

    // Simulated Inventory Bar (Resources + owned Items)
    const getOwned = (id: string) =>
      Object.hasOwn(state.sim.inventory, id) ? state.sim.inventory[id]! : 0;

    const invNodes = state.doc.nodes.filter(
      (n) => n.type === 'resource' || (n.type === 'item' && getOwned(n.id) > 0)
    );
    const invBar = document.createElement('div');
    invBar.className = 'inventory-bar';
    invBar.setAttribute('aria-label', 'Simulated inventory');

    if (invNodes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state-box';
      empty.textContent = 'No resources yet. Add a Resource node to simulate enemy drops.';
      invBar.appendChild(empty);
    } else {
      for (const node of invNodes) {
        const count = getOwned(node.id);
        const chip = document.createElement('div');
        chip.className = `inv-chip ${node.type === 'item' ? 'is-item' : 'is-resource'}`;
        const top = document.createElement('div');
        top.className = 'inv-chip-top';
        const nm = document.createElement('span');
        nm.className = 'inv-name';
        nm.textContent = `${node.glyph} ${node.name}`;
        const cnt = document.createElement('span');
        cnt.className = 'inv-count';
        cnt.dataset.invNodeId = node.id;
        cnt.textContent = String(count);
        top.append(nm, cnt);

        const btnRow = document.createElement('div');
        btnRow.className = 'inv-actions';

        const minusBtn = document.createElement('button');
        minusBtn.type = 'button';
        minusBtn.dataset.focusKey = `inv-minus:${node.id}`;
        minusBtn.className = 'btn';
        minusBtn.textContent = '−';
        minusBtn.setAttribute('aria-label', `Remove 1 ${node.name}`);
        minusBtn.addEventListener('click', () => store.setInventory(node.id, Math.max(0, count - 1)));

        const gatherBtn = document.createElement('button');
        gatherBtn.type = 'button';
        gatherBtn.dataset.focusKey = `inv-gather:${node.id}`;
        gatherBtn.className = 'btn inv-gather-btn';
        gatherBtn.textContent = node.type === 'resource' ? `+${node.dropAmount}` : '+1';
        gatherBtn.setAttribute(
          'aria-label',
          `Gather ${node.type === 'resource' ? node.dropAmount : 1} ${node.name}`
        );
        gatherBtn.addEventListener('click', () => {
          if (node.type === 'resource') store.gather(node.id, 1);
          else store.setInventory(node.id, count + 1);
        });

        const plusBtn = document.createElement('button');
        plusBtn.type = 'button';
        plusBtn.dataset.focusKey = `inv-plus5:${node.id}`;
        plusBtn.className = 'btn';
        plusBtn.textContent = '+5';
        plusBtn.setAttribute('aria-label', `Add 5 ${node.name}`);
        plusBtn.addEventListener('click', () => store.setInventory(node.id, count + 5));

        btnRow.append(minusBtn, gatherBtn, plusBtn);
        chip.append(top, btnRow);
        invBar.appendChild(chip);
      }
    }
    el.appendChild(invBar);

    // Active Build Summary
    const activeBuild = getActiveBuildSummary(state.doc, state.sim);
    const buildSec = document.createElement('section');
    buildSec.className = 'build-summary';
    const buildTitle = document.createElement('h3');
    buildTitle.className = 'build-summary-title';
    buildTitle.textContent = `Active Permanent Build (${activeBuild.length} Unlocked)`;
    buildSec.appendChild(buildTitle);

    if (activeBuild.length === 0) {
      const hint = document.createElement('span');
      hint.className = 'field-hint';
      hint.textContent = 'Gather resources and unlock charms below to assemble a test build.';
      buildSec.appendChild(hint);
    } else {
      const chips = document.createElement('div');
      chips.className = 'build-chips';
      for (const item of activeBuild) {
        const c = document.createElement('div');
        c.className = 'build-chip';
        c.dataset.buildNodeId = item.node.id;
        const main = document.createElement('strong');
        main.textContent = `${item.node.glyph} ${item.node.name} Lv.${item.rank}/${item.maxRank}`;
        const statsText = Object.entries(item.stats)
          .map(([k, v]) => `${k}: ${formatStatValue(item.node, k, v)}`)
          .join(' · ');
        c.appendChild(main);
        if (statsText) {
          const st = document.createElement('span');
          st.className = 'build-chip-stats';
          st.textContent = statsText;
          c.appendChild(st);
        }
        chips.appendChild(c);
      }
      buildSec.appendChild(chips);
    }
    el.appendChild(buildSec);

    // Search & Filters
    const controls = document.createElement('div');
    controls.className = 'preview-controls';

    const searchWrap = document.createElement('search');
    searchWrap.className = 'preview-search';
    const searchLabel = document.createElement('label');
    searchLabel.setAttribute('for', 'preview-search-input');
    searchLabel.className = 'visually-hidden';
    searchLabel.textContent = 'Search recipes and charms';
    const searchIn = document.createElement('input');
    searchIn.type = 'search';
    searchIn.id = 'preview-search-input';
    searchIn.value = searchQuery;
    searchIn.setAttribute('placeholder', 'Filter by name, category, or tag...');
    searchIn.addEventListener('input', () => {
      searchQuery = searchIn.value;
      render(store.getState(), true);
    });
    searchWrap.append(searchLabel, searchIn);

    const filterGroup = document.createElement('div');
    filterGroup.className = 'segmented';
    filterGroup.setAttribute('role', 'group');
    filterGroup.setAttribute('aria-label', 'Filter recipes');
    const filters: Array<{ id: PreviewFilter; label: string }> = [
      { id: 'all', label: 'All' },
      { id: 'upgrades', label: 'Upgrades' },
      { id: 'items', label: 'Items' },
      { id: 'craftable', label: 'Craftable Now' },
    ];
    for (const f of filters) {
      const fb = document.createElement('button');
      fb.type = 'button';
      fb.dataset.focusKey = `filter:${f.id}`;
      fb.className = 'btn';
      fb.textContent = f.label;
      fb.setAttribute('aria-pressed', String(activeFilter === f.id));
      fb.addEventListener('click', () => {
        activeFilter = f.id;
        render(store.getState(), true);
      });
      filterGroup.appendChild(fb);
    }
    controls.append(searchWrap, filterGroup);
    el.appendChild(controls);

    // Craftable cards
    const q = searchQuery.trim().toLowerCase();
    const candidates = state.doc.nodes.filter((n) => {
      if (n.type === 'resource') {
        const hasInputs = state.doc.edges.some((e) => e.target === n.id);
        if (!hasInputs) return false;
      }
      if (activeFilter === 'upgrades' && n.type !== 'upgrade') return false;
      if (activeFilter === 'items' && n.type !== 'item') return false;
      if (q) {
        const hay = `${n.name} ${n.id} ${n.category} ${n.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const grid = document.createElement('div');
    grid.className = 'craft-grid';

    let renderedCount = 0;
    for (const node of candidates) {
      const ev = evaluateRecipe(state.doc, state.sim, state.validation, node.id);
      if (activeFilter === 'craftable' && !ev.canCraft) continue;
      renderedCount += 1;

      const isUpgrade = node.type === 'upgrade';
      const isMaxed = isUpgrade && ev.currentRank >= ev.maxRank;
      const isCycle = ev.blockReason === 'in_cycle';

      const card = document.createElement('article');
      card.className = 'craft-card';
      card.dataset.recipeId = node.id;
      if (isCycle) card.classList.add('is-blocked-error');
      else if (isMaxed) card.classList.add('is-maxed');
      else if (ev.canCraft) card.classList.add('is-ready');

      const cardHead = document.createElement('div');
      cardHead.className = 'craft-card-head';
      const titleRow = document.createElement('div');
      titleRow.className = 'craft-card-title-row';
      const glyph = document.createElement('span');
      glyph.className = 'node-glyph';
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = node.glyph;
      const info = document.createElement('div');
      const name = document.createElement('h3');
      name.className = 'craft-card-name';
      name.textContent = node.name;
      const cat = document.createElement('div');
      cat.className = 'craft-card-cat';
      cat.textContent = [node.type.toUpperCase(), node.category, ...node.tags.slice(0, 2)]
        .filter(Boolean)
        .join(' · ');
      info.append(name, cat);
      titleRow.append(glyph, info);

      const badge = document.createElement('div');
      badge.className = 'rank-pips';
      if (isUpgrade) {
        for (let r = 1; r <= Math.min(ev.maxRank, 6); r++) {
          const pip = document.createElement('span');
          pip.className = `rank-pip ${r <= ev.currentRank ? 'is-filled' : ''}`;
          pip.setAttribute('aria-hidden', 'true');
          badge.appendChild(pip);
        }
        const label = document.createElement('span');
        label.textContent = isMaxed ? 'MAX' : `${ev.currentRank}/${ev.maxRank}`;
        badge.appendChild(label);
      } else {
        badge.textContent = `Owned: ${getOwned(node.id)}`;
      }
      cardHead.append(titleRow, badge);
      card.appendChild(cardHead);

      if (node.description) {
        const desc = document.createElement('p');
        desc.className = 'craft-desc';
        desc.textContent = node.description;
        card.appendChild(desc);
      }

      if (isUpgrade && Object.keys(ev.nextStats).length > 0) {
        const box = document.createElement('div');
        box.className = 'craft-stats-diff';
        for (const [k, nextVal] of Object.entries(ev.nextStats)) {
          const line = document.createElement('div');
          line.className = 'craft-stat-line';
          const lbl = document.createElement('span');
          lbl.textContent = k;
          const valSpan = document.createElement('span');
          const curVal = ev.currentStats[k];
          if (ev.currentRank > 0 && !isMaxed && curVal !== undefined && curVal !== nextVal) {
            const cur = document.createTextNode(`${formatStatValue(node, k, curVal)} → `);
            const nxt = document.createElement('span');
            nxt.className = 'stat-next';
            nxt.textContent = formatStatValue(node, k, nextVal);
            valSpan.append(cur, nxt);
          } else {
            valSpan.className = isMaxed || ev.currentRank > 0 ? '' : 'stat-next';
            valSpan.textContent = formatStatValue(node, k, isMaxed ? curVal ?? nextVal : nextVal);
          }
          line.append(lbl, valSpan);
          box.appendChild(line);
        }
        card.appendChild(box);
      }

      if (ev.requirements.length > 0 && !isMaxed) {
        const ul = document.createElement('ul');
        ul.className = 'req-list';
        for (const req of ev.requirements) {
          const li = document.createElement('li');
          li.className = `req-item ${req.met ? 'is-met' : 'is-unmet'}`;
          const lbl = document.createElement('span');
          lbl.className = 'req-label';
          const icon = req.met ? '✓' : req.kind === 'requires' ? '🔒' : '✕';
          lbl.textContent =
            req.kind === 'requires'
              ? `${icon} Requires ${req.sourceName} Lv.${req.required}`
              : `${icon} ${req.sourceName}`;
          const cnt = document.createElement('span');
          cnt.className = 'req-count';
          cnt.textContent = req.unreachable
            ? `Impossible (>max)`
            : `${req.have}/${req.required}`;
          li.append(lbl, cnt);
          ul.appendChild(li);
        }
        card.appendChild(ul);
      }

      const footer = document.createElement('div');
      footer.className = 'craft-card-footer';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.focusKey = `craft:${node.id}`;
      btn.className = ev.canCraft ? 'btn btn-primary' : 'btn';
      btn.disabled = !ev.canCraft;

      if (isCycle) {
        btn.textContent = 'Blocked: Circular Recipe';
      } else if (ev.blockReason === 'no_inputs') {
        btn.textContent = 'Uncraftable: No Inputs';
      } else if (isMaxed) {
        btn.textContent = '✓ Max Rank Unlocked';
      } else if (isUpgrade) {
        btn.textContent =
          ev.currentRank === 0 ? `Unlock Rank 1` : `Upgrade to Rank ${ev.nextRank}`;
      } else {
        btn.textContent = `Craft ×${ev.outputQty}`;
      }

      btn.addEventListener('click', () => store.craft(node.id));
      footer.appendChild(btn);

      if (
        !ev.canCraft &&
        ev.blockMessage &&
        !isMaxed &&
        ev.blockReason !== 'in_cycle' &&
        ev.blockReason !== 'no_inputs'
      ) {
        const hint = document.createElement('span');
        hint.className = 'field-hint';
        hint.textContent = ev.blockMessage;
        footer.appendChild(hint);
      }
      card.appendChild(footer);
      grid.appendChild(card);
    }

    if (renderedCount === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state-box';
      empty.textContent =
        activeFilter === 'craftable'
          ? 'No recipes are craftable right now. Click "+ Simulate Wave" or gather drops above.'
          : 'No matching recipes found.';
      grid.appendChild(empty);
    }
    el.appendChild(grid);

    // Recent Craft Log (persists open state across re-renders)
    if (state.sim.log.length > 0) {
      const details = document.createElement('details');
      details.className = 'craft-log-details';
      details.open = logOpen;
      details.addEventListener('toggle', () => {
        logOpen = details.open;
      });
      const summary = document.createElement('summary');
      summary.textContent = `Recent Activity (${state.sim.log.length})`;
      const list = document.createElement('ol');
      list.className = 'craft-log-list';
      for (const entry of state.sim.log.slice(0, 8)) {
        const li = document.createElement('li');
        li.textContent = entry.detail;
        list.appendChild(li);
      }
      details.append(summary, list);
      el.appendChild(details);
    }

    el.scrollTop = prevScrollTop;
    if (wasSearchFocused) {
      const newSearch = el.querySelector('#preview-search-input') as HTMLInputElement | null;
      if (newSearch) {
        newSearch.focus();
        if (selStart !== null) {
          newSearch.setSelectionRange(selStart, selEnd ?? selStart);
        }
      }
    } else if (prevFocusKey) {
      const restored = el.querySelector(
        `[data-focus-key="${CSS.escape(prevFocusKey)}"]`
      ) as HTMLElement | null;
      if (restored && !restored.hasAttribute('disabled')) {
        restored.focus();
      }
    }
  }

  render(store.getState(), true);
  store.subscribe((s) => render(s));
}
