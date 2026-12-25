import { exportToGodotJson, generateGodotLoaderScript } from '../core/godot-io';
import { slugifyId } from '../core/graph-ops';
import type { EditorStore } from '../core/store';

function installLightDismissFallback(dialog: HTMLDialogElement): void {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const isOutside = (e: PointerEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e);
  });
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e)) dialog.close();
  });
}

export interface ModalsHandle {
  openExport: () => void;
  openImport: () => void;
}

export function mountModals(store: EditorStore): ModalsHandle {
  const exportDialog = document.getElementById('export-dialog') as HTMLDialogElement;
  const exportBody = document.getElementById('export-dialog-body') as HTMLElement;
  const importDialog = document.getElementById('import-dialog') as HTMLDialogElement;
  const importBody = document.getElementById('import-dialog-body') as HTMLElement;

  installLightDismissFallback(exportDialog);
  installLightDismissFallback(importDialog);

  exportDialog.addEventListener('close', () => {
    exportDialog.returnValue = '';
  });
  importDialog.addEventListener('close', () => {
    importDialog.returnValue = '';
  });

  // ---- Export Dialog State ----
  let exportTab: 'json' | 'gdscript' = 'json';
  let includeEditorData = true;
  let includePrecomputedRanks = true;

  function renderExport(): void {
    const state = store.getState();
    exportBody.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'modal-head';
    const h1 = document.createElement('h1');
    h1.id = 'export-dialog-title';
    h1.textContent = 'Export for Godot 4';
    const closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.className = 'btn btn-icon';
    closeX.textContent = '×';
    closeX.setAttribute('aria-label', 'Close export dialog');
    closeX.addEventListener('click', () => exportDialog.close());
    head.append(h1, closeX);
    exportBody.appendChild(head);

    if (state.validation.errorCount > 0 || state.validation.warningCount > 0) {
      const banner = document.createElement('div');
      banner.className = `modal-banner ${state.validation.errorCount > 0 ? 'is-error' : ''}`;
      banner.textContent = `Heads up: this graph currently has ${state.validation.errorCount} circular error(s) and ${state.validation.warningCount} warning(s). Export is still allowed, and you can inspect them in Diagnostics.`;
      exportBody.appendChild(banner);
    }

    const tabs = document.createElement('div');
    tabs.className = 'modal-tabs';
    tabs.setAttribute('role', 'tablist');
    const jsonTab = document.createElement('button');
    jsonTab.type = 'button';
    jsonTab.className = 'btn';
    jsonTab.setAttribute('role', 'tab');
    jsonTab.setAttribute('aria-selected', String(exportTab === 'json'));
    jsonTab.textContent = 'Godot JSON (v1.0)';
    if (exportTab === 'json') jsonTab.classList.add('btn-primary');
    jsonTab.addEventListener('click', () => {
      exportTab = 'json';
      renderExport();
    });

    const gdTab = document.createElement('button');
    gdTab.type = 'button';
    gdTab.className = 'btn';
    gdTab.setAttribute('role', 'tab');
    gdTab.setAttribute('aria-selected', String(exportTab === 'gdscript'));
    gdTab.textContent = 'GDScript Loader (Godot 4)';
    if (exportTab === 'gdscript') gdTab.classList.add('btn-primary');
    gdTab.addEventListener('click', () => {
      exportTab = 'gdscript';
      renderExport();
    });
    tabs.append(jsonTab, gdTab);
    exportBody.appendChild(tabs);

    if (exportTab === 'json') {
      const opts = document.createElement('div');
      opts.className = 'modal-options';

      const edLabel = document.createElement('label');
      edLabel.className = 'checkbox-label';
      const edCheck = document.createElement('input');
      edCheck.type = 'checkbox';
      edCheck.checked = includeEditorData;
      edCheck.addEventListener('change', () => {
        includeEditorData = edCheck.checked;
        renderExport();
      });
      edLabel.append(edCheck, document.createTextNode('Include _editor layout (lossless re-import)'));

      const rkLabel = document.createElement('label');
      rkLabel.className = 'checkbox-label';
      const rkCheck = document.createElement('input');
      rkCheck.type = 'checkbox';
      rkCheck.checked = includePrecomputedRanks;
      rkCheck.addEventListener('change', () => {
        includePrecomputedRanks = rkCheck.checked;
        renderExport();
      });
      rkLabel.append(rkCheck, document.createTextNode('Include precomputed upgrade ranks'));

      opts.append(edLabel, rkLabel);
      exportBody.appendChild(opts);
    }

    const outputText =
      exportTab === 'json'
        ? JSON.stringify(
            exportToGodotJson(state.doc, {
              includeEditorData,
              includePrecomputedRanks,
            }),
            null,
            2
          )
        : generateGodotLoaderScript();

    const previewLabel = document.createElement('span');
    previewLabel.id = 'export-preview-label';
    previewLabel.className = 'field-hint';
    previewLabel.textContent =
      exportTab === 'json'
        ? 'Save as res://data/recipe_graph.json in your Godot 4 project.'
        : 'Save as res://scripts/CraftingDatabase.gd in your Godot 4 project.';
    exportBody.appendChild(previewLabel);

    const pre = document.createElement('pre');
    pre.className = 'code-preview scroller';
    pre.setAttribute('role', 'region');
    pre.setAttribute('aria-labelledby', 'export-preview-label');
    pre.setAttribute('tabindex', '0');
    const code = document.createElement('code');
    code.textContent = outputText;
    pre.appendChild(code);
    exportBody.appendChild(pre);

    const foot = document.createElement('div');
    foot.className = 'modal-foot';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn';
    copyBtn.textContent = exportTab === 'json' ? 'Copy JSON' : 'Copy GDScript';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(outputText);
        copyBtn.textContent = '✓ Copied!';
        store.announce('Copied export output to clipboard.');
        setTimeout(() => {
          copyBtn.textContent = exportTab === 'json' ? 'Copy JSON' : 'Copy GDScript';
        }, 1600);
      } catch {
        store.announce('Could not copy automatically. Select code text and copy manually.');
      }
    });

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn btn-primary';
    dlBtn.textContent = exportTab === 'json' ? 'Download .json' : 'Download .gd';
    dlBtn.addEventListener('click', () => {
      const filename =
        exportTab === 'json'
          ? `${slugifyId(state.doc.meta.name)}.json`
          : 'CraftingDatabase.gd';
      const blob = new Blob([outputText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      store.announce(`Downloaded ${filename}.`);
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => exportDialog.close());

    foot.append(copyBtn, dlBtn, closeBtn);
    exportBody.appendChild(foot);
  }

  // ---- Import Dialog ----
  function renderImport(): void {
    importBody.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'modal-head';
    const h1 = document.createElement('h1');
    h1.id = 'import-dialog-title';
    h1.textContent = 'Import Recipe Graph JSON';
    const closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.className = 'btn btn-icon';
    closeX.textContent = '×';
    closeX.setAttribute('aria-label', 'Close import dialog');
    closeX.addEventListener('click', () => importDialog.close());
    head.append(h1, closeX);
    importBody.appendChild(head);

    const fileWrap = document.createElement('div');
    fileWrap.className = 'field';
    const fileLabel = document.createElement('label');
    fileLabel.setAttribute('for', 'import-file-input');
    fileLabel.textContent = 'Upload a CraftGraph .json file';
    const fileIn = document.createElement('input');
    fileIn.type = 'file';
    fileIn.id = 'import-file-input';
    fileIn.accept = '.json,application/json';
    fileWrap.append(fileLabel, fileIn);
    importBody.appendChild(fileWrap);

    const textWrap = document.createElement('div');
    textWrap.className = 'field';
    const textLabel = document.createElement('label');
    textLabel.setAttribute('for', 'import-json-textarea');
    textLabel.textContent = 'Or paste JSON contents directly';
    const textarea = document.createElement('textarea');
    textarea.id = 'import-json-textarea';
    textarea.className = 'import-textarea scroller';
    textarea.setAttribute('placeholder', '{ "schema_version": "1.0", "nodes": { ... }, "recipes": { ... } }');
    textWrap.append(textLabel, textarea);
    importBody.appendChild(textWrap);

    const errBanner = document.createElement('div');
    errBanner.className = 'modal-banner is-error';
    errBanner.setAttribute('role', 'alert');
    errBanner.style.display = 'none';
    importBody.appendChild(errBanner);

    fileIn.addEventListener('change', async () => {
      const file = fileIn.files?.[0];
      if (!file) return;
      textarea.value = await file.text();
      errBanner.style.display = 'none';
    });

    const foot = document.createElement('div');
    foot.className = 'modal-foot';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => importDialog.close());

    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = 'Import Graph';
    submitBtn.addEventListener('click', () => {
      const raw = textarea.value.trim();
      if (!raw) {
        errBanner.textContent = 'Please upload a .json file or paste JSON text first.';
        errBanner.style.display = 'block';
        return;
      }
      const res = store.importJson(raw);
      if (!res.ok) {
        errBanner.textContent = res.errors.join(' ');
        errBanner.style.display = 'block';
        return;
      }
      errBanner.style.display = 'none';
      importDialog.close();
    });

    foot.append(cancelBtn, submitBtn);
    importBody.appendChild(foot);
  }

  return {
    openExport: () => {
      renderExport();
      if (!exportDialog.open) exportDialog.showModal();
    },
    openImport: () => {
      renderImport();
      if (!importDialog.open) importDialog.showModal();
    },
  };
}
