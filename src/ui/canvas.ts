import type { EditorState, EditorStore } from '../core/store';
import type { CraftNode, NodeType, Position } from '../core/types';

export interface CanvasHandle {
  fitView: () => void;
  centerOnNodes: (nodeIds: string[]) => void;
  zoomBy: (delta: number) => void;
  resetZoom: () => void;
  getViewportCenterWorld: () => Position;
}

const NODE_WIDTH = 224;
const NODE_DEFAULT_HEIGHT = 104;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.0;

function snap(val: number, enabled: boolean): number {
  return enabled ? Math.round(val / 20) * 20 : Math.round(val);
}

function makeSvgEl<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS('http://www.w3.org/2000/svg', tag);
}

function cubicPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  selfLoop = false,
  arcOffset = 0
): {
  d: string;
  midX: number;
  midY: number;
} {
  if (selfLoop) {
    const loopW = 74;
    const loopH = 88;
    const d = `M ${x1} ${y1} C ${x1 + loopW} ${y1 - loopH}, ${x2 - loopW} ${y2 - loopH}, ${x2} ${y2}`;
    return { d, midX: (x1 + x2) / 2, midY: y1 - loopH * 0.72 };
  }
  const dx = Math.abs(x2 - x1);
  const handle = Math.max(58, Math.min(200, dx * 0.45));
  const c1x = x1 + handle;
  const c2x = x2 - handle;
  const c1y = y1 + arcOffset;
  const c2y = y2 + arcOffset;
  const d = `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;
  // Cubic Bézier midpoint at t = 0.5
  const midX = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
  const midY = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
  return { d, midX, midY };
}

export function mountCanvas(container: HTMLElement, store: EditorStore): CanvasHandle {
  container.innerHTML = '';

  const stage = document.createElement('div');
  stage.className = 'canvas-stage';

  const svg = makeSvgEl('svg');
  svg.classList.add('canvas-edges-svg');
  svg.setAttribute('aria-hidden', 'true');

  const edgeGroupLayer = makeSvgEl('g');
  const previewPath = makeSvgEl('path');
  previewPath.classList.add('edge-preview-path');
  previewPath.style.display = 'none';
  svg.append(edgeGroupLayer, previewPath);

  const nodesLayer = document.createElement('div');
  nodesLayer.className = 'canvas-nodes-layer';

  const edgeBadgeLayer = document.createElement('div');
  edgeBadgeLayer.className = 'edge-badge-layer';

  stage.append(svg, nodesLayer, edgeBadgeLayer);

  const emptyState = document.createElement('div');
  emptyState.className = 'canvas-empty';
  const emptyBox = document.createElement('div');
  const emptyH = document.createElement('h2');
  emptyH.textContent = 'Empty Drafting Table';
  const emptyP = document.createElement('p');
  emptyP.textContent = 'Use + Resource, + Item, or + Upgrade above — or double-click anywhere on the canvas to place your first node.';
  emptyBox.append(emptyH, emptyP);
  emptyState.appendChild(emptyBox);

  const hint = document.createElement('div');
  hint.className = 'canvas-hint';
  hint.textContent = 'Drag port → port to wire · Double-click to add · Scroll to zoom';

  // Bottom-left HUD controls
  const hud = document.createElement('div');
  hud.className = 'canvas-hud';
  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.id = 'btn-zoom-out';
  zoomOutBtn.className = 'btn';
  zoomOutBtn.textContent = '−';
  zoomOutBtn.setAttribute('aria-label', 'Zoom out');

  const zoomReadout = document.createElement('button');
  zoomReadout.type = 'button';
  zoomReadout.id = 'btn-zoom-reset';
  zoomReadout.className = 'btn zoom-readout';
  zoomReadout.textContent = '100%';
  zoomReadout.setAttribute('aria-label', 'Reset zoom to 100%');

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.id = 'btn-zoom-in';
  zoomInBtn.className = 'btn';
  zoomInBtn.textContent = '+';
  zoomInBtn.setAttribute('aria-label', 'Zoom in');

  const fitBtn = document.createElement('button');
  fitBtn.type = 'button';
  fitBtn.id = 'btn-zoom-fit';
  fitBtn.className = 'btn';
  fitBtn.textContent = 'Fit';
  fitBtn.setAttribute('aria-label', 'Fit all nodes in view');

  hud.append(zoomOutBtn, zoomReadout, zoomInBtn, fitBtn);

  // Bottom-right interactive Minimap
  const minimapWrap = document.createElement('div');
  minimapWrap.className = 'canvas-minimap';
  minimapWrap.setAttribute('aria-label', 'Graph minimap navigation');
  const minimapSvg = makeSvgEl('svg');
  minimapSvg.classList.add('minimap-svg');
  minimapSvg.setAttribute('aria-hidden', 'true');
  minimapWrap.appendChild(minimapSvg);

  // Native context menu popover + invisible cursor anchor
  const menuAnchor = document.createElement('span');
  menuAnchor.className = 'menu-anchor';

  const contextPopover = document.createElement('div');
  contextPopover.id = 'canvas-context-menu';
  contextPopover.className = 'menu-popover';
  contextPopover.setAttribute('popover', 'auto');
  const contextList = document.createElement('div');
  contextList.className = 'menu-list';
  contextList.setAttribute('aria-label', 'Canvas actions');

  let contextWorldPos: Position = { x: 120, y: 120 };

  const supportsPopover = Object.hasOwn(HTMLElement.prototype, 'popover');

  const closeContextPopover = (): void => {
    if (supportsPopover && typeof contextPopover.hidePopover === 'function') {
      try {
        contextPopover.hidePopover();
      } catch {
        // ignore
      }
    } else {
      contextPopover.classList.remove(':popover-open');
    }
  };

  function addContextItem(label: string, onSelect: () => void): void {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'menu-item menu-item-row';
    b.textContent = label;
    b.addEventListener('click', () => {
      closeContextPopover();
      onSelect();
    });
    contextList.appendChild(b);
  }

  addContextItem('+ Add Resource Here', () => {
    const s = store.getState();
    store.addNode('resource', {
      x: snap(contextWorldPos.x - NODE_WIDTH / 2, s.snapToGrid),
      y: snap(contextWorldPos.y - 40, s.snapToGrid),
    });
  });
  addContextItem('+ Add Item Here', () => {
    const s = store.getState();
    store.addNode('item', {
      x: snap(contextWorldPos.x - NODE_WIDTH / 2, s.snapToGrid),
      y: snap(contextWorldPos.y - 40, s.snapToGrid),
    });
  });
  addContextItem('+ Add Upgrade Here', () => {
    const s = store.getState();
    store.addNode('upgrade', {
      x: snap(contextWorldPos.x - NODE_WIDTH / 2, s.snapToGrid),
      y: snap(contextWorldPos.y - 40, s.snapToGrid),
    });
  });
  const sep = document.createElement('div');
  sep.className = 'menu-separator';
  contextList.appendChild(sep);
  addContextItem('Fit All Nodes', () => fitView());
  addContextItem('Auto-Layout Graph', () => store.autoLayout());
  contextPopover.appendChild(contextList);

  container.append(stage, emptyState, hint, hud, minimapWrap, menuAnchor, contextPopover);

  // State tracking for interactions
  let spaceHeld = false;
  let panning = false;
  let panStart = { clientX: 0, clientY: 0, vpX: 0, vpY: 0 };

  let draggingNodes: {
    startClientX: number;
    startClientY: number;
    zoom: number;
    initialPositions: Array<{ id: string; x: number; y: number }>;
  } | null = null;

  let wiring: {
    sourceId: string;
    startX: number;
    startY: number;
    hoveredTargetId: string | null;
  } | null = null;

  const nodeElements = new Map<string, HTMLElement>();

  function screenToWorld(clientX: number, clientY: number): Position {
    const rect = container.getBoundingClientRect();
    const vp = store.getState().doc.viewport;
    return {
      x: (clientX - rect.left - vp.x) / vp.zoom,
      y: (clientY - rect.top - vp.y) / vp.zoom,
    };
  }

  function getPortCenterWorld(node: CraftNode, side: 'in' | 'out'): Position {
    const el = nodeElements.get(node.id);
    const height = el ? el.offsetHeight || NODE_DEFAULT_HEIGHT : NODE_DEFAULT_HEIGHT;
    return {
      x: side === 'in' ? node.position.x : node.position.x + NODE_WIDTH,
      y: node.position.y + height / 2,
    };
  }

  function getViewportCenterWorld(): Position {
    const rect = container.getBoundingClientRect();
    const vp = store.getState().doc.viewport;
    const w = rect.width || 800;
    const h = rect.height || 600;
    return {
      x: (w / 2 - vp.x) / vp.zoom,
      y: (h / 2 - vp.y) / vp.zoom,
    };
  }

  function zoomAtPoint(nextZoom: number, clientX: number, clientY: number): void {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    const rect = container.getBoundingClientRect();
    const vp = store.getState().doc.viewport;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const worldX = (px - vp.x) / vp.zoom;
    const worldY = (py - vp.y) / vp.zoom;
    store.setViewport({
      x: px - worldX * clamped,
      y: py - worldY * clamped,
      zoom: clamped,
    });
  }

  function zoomBy(delta: number): void {
    const rect = container.getBoundingClientRect();
    zoomAtPoint(
      store.getState().doc.viewport.zoom + delta,
      rect.left + rect.width / 2,
      rect.top + rect.height / 2
    );
  }

  function resetZoom(): void {
    const rect = container.getBoundingClientRect();
    zoomAtPoint(1, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  function centerOnNodes(nodeIds: string[]): void {
    const state = store.getState();
    const targets = state.doc.nodes.filter((n) => nodeIds.includes(n.id));
    if (targets.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of targets) {
      const h = nodeElements.get(n.id)?.offsetHeight || NODE_DEFAULT_HEIGHT;
      minX = Math.min(minX, n.position.x);
      minY = Math.min(minY, n.position.y);
      maxX = Math.max(maxX, n.position.x + NODE_WIDTH);
      maxY = Math.max(maxY, n.position.y + h);
    }

    const rect = container.getBoundingClientRect();
    const cw = rect.width || 800;
    const ch = rect.height || 600;
    const padX = 76;
    const padTop = 78;
    const padBottom = 148;
    const bw = Math.max(100, maxX - minX + padX * 2);
    const bh = Math.max(100, maxY - minY + padTop + padBottom);
    const zoom = Math.max(MIN_ZOOM, Math.min(1.05, Math.min(cw / bw, ch / bh)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2 + (padBottom - padTop) / (2 * zoom);

    store.setViewport({
      x: cw / 2 - cx * zoom,
      y: ch / 2 - cy * zoom,
      zoom,
    });
  }

  function fitView(): void {
    const nodes = store.getState().doc.nodes;
    if (nodes.length === 0) {
      store.setViewport({ x: 80, y: 80, zoom: 1 });
      return;
    }
    centerOnNodes(nodes.map((n) => n.id));
  }

  zoomOutBtn.addEventListener('click', () => zoomBy(-0.15));
  zoomInBtn.addEventListener('click', () => zoomBy(0.15));
  zoomReadout.addEventListener('click', () => resetZoom());
  fitBtn.addEventListener('click', () => fitView());

  // Open context menu popover at client coordinates
  function openContextMenu(clientX: number, clientY: number): void {
    contextWorldPos = screenToWorld(clientX, clientY);
    menuAnchor.style.left = `${clientX}px`;
    menuAnchor.style.top = `${clientY}px`;
    const menuW = 210;
    const menuH = 190;
    contextPopover.style.left = `${Math.max(8, Math.min(clientX, window.innerWidth - menuW))}px`;
    contextPopover.style.top = `${Math.max(8, Math.min(clientY, window.innerHeight - menuH))}px`;
    if (supportsPopover && typeof contextPopover.showPopover === 'function') {
      try {
        contextPopover.showPopover();
      } catch {
        // ignore if already open
      }
    } else {
      contextPopover.classList.add(':popover-open');
    }
  }

  if (!supportsPopover) {
    document.addEventListener('click', (e) => {
      if (!contextPopover.contains(e.target as Node)) closeContextPopover();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeContextPopover();
    });
  }

  container.addEventListener('contextmenu', (e) => {
    if ((e.target as HTMLElement).closest('.node-card, .canvas-hud, .canvas-minimap')) return;
    e.preventDefault();
    openContextMenu(e.clientX, e.clientY);
  });

  container.addEventListener('dblclick', (e) => {
    if ((e.target as HTMLElement).closest('.node-card, .canvas-hud, .canvas-minimap, .edge-pill')) {
      return;
    }
    openContextMenu(e.clientX, e.clientY);
  });

  // Space bar pan mode
  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (e.code === 'Space' && tag !== 'input' && tag !== 'textarea' && tag !== 'select' && tag !== 'button') {
      spaceHeld = true;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spaceHeld = false;
    }
  });

  // Wheel zoom
  container.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      zoomAtPoint(store.getState().doc.viewport.zoom * factor, e.clientX, e.clientY);
    },
    { passive: false }
  );

  // Canvas pointer pan
  container.addEventListener('pointerdown', (e) => {
    if (e.button === 1 || (e.button === 0 && spaceHeld)) {
      e.preventDefault();
      const vp = store.getState().doc.viewport;
      panning = true;
      panStart = { clientX: e.clientX, clientY: e.clientY, vpX: vp.x, vpY: vp.y };
      container.classList.add('is-panning');
      container.setPointerCapture(e.pointerId);
      return;
    }

    if (
      e.button === 0 &&
      !(e.target as HTMLElement).closest('.node-card, .edge-pill, .edge-group, .canvas-hud, .canvas-minimap')
    ) {
      store.clearSelection();
      const vp = store.getState().doc.viewport;
      panning = true;
      panStart = { clientX: e.clientX, clientY: e.clientY, vpX: vp.x, vpY: vp.y };
      container.classList.add('is-panning');
      container.setPointerCapture(e.pointerId);
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (panning) {
      const vp = store.getState().doc.viewport;
      store.setViewport({
        x: panStart.vpX + (e.clientX - panStart.clientX),
        y: panStart.vpY + (e.clientY - panStart.clientY),
        zoom: vp.zoom,
      });
      return;
    }

    if (draggingNodes) {
      const s = store.getState();
      const dx = (e.clientX - draggingNodes.startClientX) / draggingNodes.zoom;
      const dy = (e.clientY - draggingNodes.startClientY) / draggingNodes.zoom;
      const updates = draggingNodes.initialPositions.map((p) => ({
        id: p.id,
        position: {
          x: snap(p.x + dx, s.snapToGrid),
          y: snap(p.y + dy, s.snapToGrid),
        },
      }));
      store.moveNodes(updates);
      return;
    }

    if (wiring) {
      const world = screenToWorld(e.clientX, e.clientY);
      const { d } = cubicPath(wiring.startX, wiring.startY, world.x, world.y, false);
      previewPath.setAttribute('d', d);
      previewPath.style.display = 'block';

      // Clear previous hover ring
      container.querySelectorAll('.node-port-in.is-target-hover').forEach((el) => {
        el.classList.remove('is-target-hover');
      });

      const elAtPoint = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const targetPort = elAtPoint?.closest('.node-port-in') as HTMLElement | null;
      const targetCard = elAtPoint?.closest('.node-card') as HTMLElement | null;
      const targetId = targetPort?.dataset.nodeId ?? targetCard?.dataset.nodeId ?? null;
      wiring.hoveredTargetId = targetId;
      if (targetId) {
        const portEl = nodeElements.get(targetId)?.querySelector('.node-port-in');
        portEl?.classList.add('is-target-hover');
      }
    }
  });

  window.addEventListener('pointerup', () => {
    if (panning) {
      panning = false;
      container.classList.remove('is-panning');
    }
    if (draggingNodes) {
      draggingNodes = null;
      store.commitNodeMove();
    }
    if (wiring) {
      const sourceId = wiring.sourceId;
      const targetId = wiring.hoveredTargetId;
      wiring = null;
      previewPath.style.display = 'none';
      container.classList.remove('is-wiring');
      container.querySelectorAll('.node-port-in.is-target-hover').forEach((el) => {
        el.classList.remove('is-target-hover');
      });
      if (targetId) {
        const srcNode = store.getState().doc.nodes.find((n) => n.id === sourceId);
        const defaultKind = srcNode?.type === 'upgrade' ? 'requires' : 'consumes';
        store.addEdge(sourceId, targetId, defaultKind, defaultKind === 'consumes' ? 5 : 1);
      }
    }
  });

  // Minimap click-to-pan
  let minimapBounds = { minX: 0, minY: 0, scale: 1 };
  function panFromMinimap(clientX: number, clientY: number): void {
    const rect = minimapSvg.getBoundingClientRect();
    const worldX = minimapBounds.minX + (clientX - rect.left) / minimapBounds.scale;
    const worldY = minimapBounds.minY + (clientY - rect.top) / minimapBounds.scale;
    const cRect = container.getBoundingClientRect();
    const vp = store.getState().doc.viewport;
    store.setViewport({
      x: cRect.width / 2 - worldX * vp.zoom,
      y: cRect.height / 2 - worldY * vp.zoom,
      zoom: vp.zoom,
    });
  }

  let minimapDragging = false;
  minimapWrap.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    minimapDragging = true;
    panFromMinimap(e.clientX, e.clientY);
  });
  window.addEventListener('pointermove', (e) => {
    if (minimapDragging) panFromMinimap(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', () => {
    minimapDragging = false;
  });

  // Build or update a node card DOM element
  function buildNodeCard(node: CraftNode): HTMLElement {
    const card = document.createElement('article');
    card.className = `node-card type-${node.type}`;
    card.dataset.nodeId = node.id;
    card.tabIndex = 0;
    card.setAttribute('aria-label', `${node.type}: ${node.name}`);

    card.addEventListener('keydown', (e) => {
      if (e.target !== card) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        store.selectNode(card.dataset.nodeId!, e.shiftKey);
      } else if (e.key === ' ') {
        e.preventDefault();
      }
    });
    card.addEventListener('keyup', (e) => {
      if (e.target !== card) return;
      if (e.key === ' ') {
        store.selectNode(card.dataset.nodeId!, e.shiftKey);
      }
    });

    const badges = document.createElement('div');
    badges.className = 'node-badges-top';
    card.appendChild(badges);

    const header = document.createElement('div');
    header.className = 'node-header';
    const glyph = document.createElement('span');
    glyph.className = 'node-glyph';
    glyph.setAttribute('aria-hidden', 'true');
    const titleWrap = document.createElement('div');
    titleWrap.className = 'node-title-wrap';
    const title = document.createElement('div');
    title.className = 'node-title';
    const meta = document.createElement('div');
    meta.className = 'node-meta';
    const typeSpan = document.createElement('span');
    typeSpan.className = 'node-type-label';
    const idSpan = document.createElement('span');
    idSpan.className = 'node-id-short';
    meta.append(typeSpan, idSpan);
    titleWrap.append(title, meta);
    header.append(glyph, titleWrap);

    const body = document.createElement('div');
    body.className = 'node-body';

    const portIn = document.createElement('button');
    portIn.type = 'button';
    portIn.className = 'node-port node-port-in';
    portIn.dataset.nodeId = node.id;
    portIn.setAttribute('aria-label', `Input port for ${node.name}`);

    const portOut = document.createElement('button');
    portOut.type = 'button';
    portOut.className = 'node-port node-port-out';
    portOut.dataset.nodeId = node.id;
    portOut.setAttribute('aria-label', `Drag output wire from ${node.name}`);

    portOut.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const id = card.dataset.nodeId!;
      const curNode = store.getState().doc.nodes.find((n) => n.id === id);
      if (!curNode) return;
      const start = getPortCenterWorld(curNode, 'out');
      wiring = {
        sourceId: id,
        startX: start.x,
        startY: start.y,
        hoveredTargetId: null,
      };
      container.classList.add('is-wiring');
    });

    card.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.node-port')) return;
      if (e.button !== 0) return;
      e.stopPropagation();
      const id = card.dataset.nodeId!;
      const s = store.getState();
      if (e.shiftKey) {
        store.selectNode(id, true);
      } else if (!s.selectedNodeIds.includes(id)) {
        store.selectNode(id, false);
      }
      const selected = store.getState().selectedNodeIds;
      const dragSet = selected.includes(id) ? selected : [id];
      const initialPositions = store
        .getState()
        .doc.nodes.filter((n) => dragSet.includes(n.id))
        .map((n) => ({ id: n.id, x: n.position.x, y: n.position.y }));
      store.beginNodeDrag();
      draggingNodes = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        zoom: store.getState().doc.viewport.zoom,
        initialPositions,
      };
    });

    card.append(header, body, portIn, portOut);
    return card;
  }

  function updateNodeCard(card: HTMLElement, node: CraftNode, state: EditorState): void {
    const isSelected = state.selectedNodeIds.includes(node.id);
    const isCycle = state.validation.cycleNodeIds.has(node.id);
    const isOrphan = state.validation.orphanNodeIds.has(node.id);

    card.className = `node-card type-${node.type}`;
    if (isSelected) card.classList.add('is-selected');
    if (isCycle) card.classList.add('is-cycle');
    else if (isOrphan) card.classList.add('is-orphan');

    card.style.left = `${node.position.x}px`;
    card.style.top = `${node.position.y}px`;
    if (isSelected) card.setAttribute('aria-current', 'true');
    else card.removeAttribute('aria-current');
    card.setAttribute('aria-label', `${node.type}: ${node.name}${isCycle ? ' (circular error)' : isOrphan ? ' (orphan warning)' : ''}`);

    const badges = card.querySelector('.node-badges-top')!;
    badges.innerHTML = '';
    if (isCycle) {
      const b = document.createElement('span');
      b.className = 'node-diag-badge is-cycle';
      b.textContent = 'CYCLE';
      badges.appendChild(b);
    }
    if (isOrphan) {
      const b = document.createElement('span');
      b.className = 'node-diag-badge is-orphan';
      b.textContent = 'ORPHAN';
      badges.appendChild(b);
    }

    card.querySelector('.node-glyph')!.textContent = node.glyph;
    card.querySelector('.node-title')!.textContent = node.name;
    card.querySelector('.node-type-label')!.textContent = node.type;
    card.querySelector('.node-id-short')!.textContent = node.category || node.id;

    const body = card.querySelector('.node-body')!;
    body.innerHTML = '';
    if (node.type === 'resource') {
      const pill = document.createElement('span');
      pill.className = 'node-drop-pill';
      pill.textContent = `Drop +${node.dropAmount}`;
      body.appendChild(pill);
    } else if (node.type === 'item') {
      const pill = document.createElement('span');
      pill.className = 'node-qty-pill';
      pill.textContent = `Craft ×${node.craftOutputQty}`;
      body.appendChild(pill);
    } else {
      const curRank = state.sim.unlockedRanks[node.id] ?? 0;
      const pill = document.createElement('span');
      pill.className = 'node-rank-pill';
      pill.textContent =
        curRank > 0
          ? `Lv.${curRank} / ${node.maxRank} · ${node.costScaling.mode}`
          : `Max Lv.${node.maxRank} · ${node.costScaling.mode}`;
      body.appendChild(pill);
    }

    for (const stat of node.stats.slice(0, 2)) {
      const row = document.createElement('div');
      row.className = 'node-stat-row';
      const k = document.createElement('span');
      k.textContent = stat.key;
      const v = document.createElement('span');
      v.className = 'node-stat-val';
      const unit = stat.unit ? stat.unit : '';
      if (typeof stat.value === 'number' && stat.perRank) {
        const sign = stat.perRank > 0 ? '+' : '';
        v.textContent = `${stat.value}${unit} (${sign}${stat.perRank}/lv)`;
      } else {
        v.textContent = `${String(stat.value)}${unit}`;
      }
      row.append(k, v);
      body.appendChild(row);
    }
  }

  function renderMinimap(state: EditorState): void {
    minimapSvg.innerHTML = '';
    const W = 168;
    const H = 108;
    const cRect = container.getBoundingClientRect();
    const cw = cRect.width || 800;
    const ch = cRect.height || 600;
    const vp = state.doc.viewport;

    const viewMinX = -vp.x / vp.zoom;
    const viewMinY = -vp.y / vp.zoom;
    const viewMaxX = viewMinX + cw / vp.zoom;
    const viewMaxY = viewMinY + ch / vp.zoom;

    let minX = viewMinX;
    let minY = viewMinY;
    let maxX = viewMaxX;
    let maxY = viewMaxY;

    for (const n of state.doc.nodes) {
      minX = Math.min(minX, n.position.x - 60);
      minY = Math.min(minY, n.position.y - 60);
      maxX = Math.max(maxX, n.position.x + NODE_WIDTH + 60);
      maxY = Math.max(maxY, n.position.y + NODE_DEFAULT_HEIGHT + 60);
    }

    const spanX = Math.max(400, maxX - minX);
    const spanY = Math.max(260, maxY - minY);
    const scale = Math.min(W / spanX, H / spanY);
    const ox = (W - spanX * scale) / 2;
    const oy = (H - spanY * scale) / 2;

    minimapBounds = { minX: minX - ox / scale, minY: minY - oy / scale, scale };

    for (const n of state.doc.nodes) {
      const r = makeSvgEl('rect');
      r.setAttribute('x', String(ox + (n.position.x - minX) * scale));
      r.setAttribute('y', String(oy + (n.position.y - minY) * scale));
      r.setAttribute('width', String(Math.max(6, NODE_WIDTH * scale)));
      r.setAttribute('height', String(Math.max(4, NODE_DEFAULT_HEIGHT * scale)));
      r.setAttribute('rx', '2');

      let fill = '#d4b98c';
      if (state.validation.cycleNodeIds.has(n.id)) fill = '#e05555';
      else if (state.validation.orphanNodeIds.has(n.id)) fill = '#dda43b';
      else if (n.type === 'item') fill = '#6ca6a6';
      else if (n.type === 'upgrade') fill = '#d98445';
      r.setAttribute('fill', fill);
      r.setAttribute('fill-opacity', '0.85');
      minimapSvg.appendChild(r);
    }

    const vr = makeSvgEl('rect');
    vr.classList.add('minimap-viewport-rect');
    vr.setAttribute('x', String(ox + (viewMinX - minX) * scale));
    vr.setAttribute('y', String(oy + (viewMinY - minY) * scale));
    vr.setAttribute('width', String(Math.max(8, (viewMaxX - viewMinX) * scale)));
    vr.setAttribute('height', String(Math.max(6, (viewMaxY - viewMinY) * scale)));
    vr.setAttribute('rx', '2');
    minimapSvg.appendChild(vr);
  }

  function render(state: EditorState): void {
    const vp = state.doc.viewport;
    stage.style.transform = `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`;
    zoomReadout.textContent = `${Math.round(vp.zoom * 100)}%`;

    emptyState.style.display = state.doc.nodes.length === 0 ? 'grid' : 'none';

    // Sync node cards
    const liveIds = new Set(state.doc.nodes.map((n) => n.id));
    for (const [id, el] of nodeElements) {
      if (!liveIds.has(id)) {
        el.remove();
        nodeElements.delete(id);
      }
    }

    const nodeMap = new Map<string, CraftNode>();
    for (const node of state.doc.nodes) {
      nodeMap.set(node.id, node);
      let card = nodeElements.get(node.id);
      if (!card) {
        card = buildNodeCard(node);
        nodeElements.set(node.id, card);
        nodesLayer.appendChild(card);
      }
      updateNodeCard(card, node, state);
    }

    // Render SVG Bézier edges & interactive midpoint badges
    edgeGroupLayer.innerHTML = '';
    edgeBadgeLayer.innerHTML = '';

    for (const edge of state.doc.edges) {
      const src = nodeMap.get(edge.source);
      const tgt = nodeMap.get(edge.target);
      if (!src || !tgt) continue;

      const isSelf = src.id === tgt.id;
      const p1 = getPortCenterWorld(src, 'out');
      const p2 = getPortCenterWorld(tgt, 'in');
      // Slightly separate parallel consumes/requires wires
      const hasSibling = state.doc.edges.some(
        (other) =>
          other.id !== edge.id && other.source === edge.source && other.target === edge.target
      );
      const offsetY = hasSibling ? (edge.kind === 'consumes' ? -16 : 16) : 0;

      // Avoid intermediate node cards when wires skip across columns
      let arcOffset = 0;
      if (!isSelf && Math.abs(p2.x - p1.x) > 360) {
        const minEX = Math.min(p1.x, p2.x);
        const maxEX = Math.max(p1.x, p2.x);
        const midLineY = (p1.y + p2.y) / 2 + offsetY;
        const blocker = state.doc.nodes.find((n) => {
          if (n.id === src.id || n.id === tgt.id) return false;
          const h = nodeElements.get(n.id)?.offsetHeight || NODE_DEFAULT_HEIGHT;
          const nx1 = n.position.x - 20;
          const nx2 = n.position.x + NODE_WIDTH + 20;
          const ny1 = n.position.y - 26;
          const ny2 = n.position.y + h + 26;
          return nx2 > minEX + 40 && nx1 < maxEX - 40 && midLineY > ny1 && midLineY < ny2;
        });
        if (blocker) {
          const bh = nodeElements.get(blocker.id)?.offsetHeight || NODE_DEFAULT_HEIGHT;
          const blockerCenterY = blocker.position.y + bh / 2;
          arcOffset = midLineY <= blockerCenterY ? -145 : 145;
        }
      }

      const { d, midX, midY } = cubicPath(
        p1.x,
        p1.y + offsetY,
        p2.x,
        p2.y + offsetY,
        isSelf,
        arcOffset
      );

      const isSelected = state.selectedEdgeId === edge.id;
      const isCycle = state.validation.cycleEdgeIds.has(edge.id);
      const edgeDiags = state.validation.edgeDiagnostics.get(edge.id) ?? [];
      const hasWarn = !isCycle && edgeDiags.some((diag) => diag.severity === 'warning');

      const g = makeSvgEl('g');
      g.classList.add('edge-group');
      const hit = makeSvgEl('path');
      hit.classList.add('edge-hit-path');
      hit.setAttribute('d', d);

      const line = makeSvgEl('path');
      line.classList.add('edge-path', `kind-${edge.kind}`);
      if (isSelected) line.classList.add('is-selected');
      else if (isCycle) line.classList.add('is-cycle');
      else if (hasWarn) line.classList.add('is-warning');
      line.setAttribute('d', d);

      const selectEdgeHandler = (ev: Event) => {
        ev.stopPropagation();
        store.selectEdge(edge.id);
      };
      hit.addEventListener('pointerdown', selectEdgeHandler);

      g.append(hit, line);
      edgeGroupLayer.appendChild(g);

      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `edge-pill kind-${edge.kind}`;
      if (isSelected) pill.classList.add('is-selected');
      else if (isCycle) pill.classList.add('is-cycle');
      else if (hasWarn) pill.classList.add('is-warning');
      pill.style.left = `${midX}px`;
      pill.style.top = `${midY}px`;
      const prefix = isCycle ? '⟳ ' : hasWarn ? '! ' : '';
      pill.textContent =
        edge.kind === 'consumes'
          ? `${prefix}${edge.quantity}×`
          : isCycle
            ? `⟳ Req ${edge.minRank}`
            : `${prefix}Req Lv.${edge.minRank}`;
      const diagSuffix = isCycle ? ' (circular error)' : hasWarn ? ' (warning)' : '';
      pill.setAttribute(
        'aria-label',
        `${src.name} ${edge.kind} ${tgt.name} (${edge.kind === 'consumes' ? `${edge.quantity}` : `Lv.${edge.minRank}`})${diagSuffix}. Click to edit wire.`
      );
      pill.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      pill.addEventListener('click', selectEdgeHandler);
      edgeBadgeLayer.appendChild(pill);
    }

    renderMinimap(state);
  }

  render(store.getState());
  store.subscribe(render);

  // Re-render once on resize so minimap and port centers stay exact
  window.addEventListener('resize', () => render(store.getState()));

  // Expose helper for keyboard-accessible placement
  const handle: CanvasHandle = {
    fitView,
    centerOnNodes,
    zoomBy,
    resetZoom,
    getViewportCenterWorld,
  };
  return handle;
}

export function nodeTypeLabel(type: NodeType): string {
  if (type === 'resource') return 'Resource';
  if (type === 'item') return 'Item';
  return 'Upgrade';
}
