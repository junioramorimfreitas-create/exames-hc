(() => {
  const app = window.__EXAMES_APP__;
  const sheet = window.LabSheet;
  const byId = id => document.getElementById(id);
  const dialog = byId("labSheetDialog");
  const list = byId("sheetCollections");
  const preview = byId("sheetPreview");
  const download = byId("downloadLabSheet");
  const openTab = byId("openLabSheetTab");
  const message = byId("sheetMessage");
  const generate = byId("previewLabSheet");
  const multiPage = byId("sheetMultiPage");
  const selectAllBtn = byId("sheetSelectAll");
  const customPanel = byId("sheetCustomRowsPanel");
  const customGrid = byId("sheetCustomLabelsGrid");
  const identityInputs = { name: byId("sheetName"), rg: byId("sheetRG"), clinic: byId("sheetClinic") };
  const customLabelInputs = new Map();
  const customKeySet = new Set((sheet.customSlots || []).map(s => s.key));
  const pureGasKeys = new Set(["sample", "pH", "pO2", "pCO2", "BE", "SO2", "HCO3"]);
  let groups = [], entries = [], objectUrl, revision = 0, source, initialized = false;

  function element(tag, value) {
    const el = document.createElement(tag);
    if (value) el.textContent = value;
    return el;
  }

  function buildCustomLabelInputs() {
    if (!customGrid || customLabelInputs.size) return;
    for (const slot of sheet.customSlots || []) {
      const label = element("label", slot.placeholder.split(" (")[0]);
      const input = element("input");
      input.type = "text";
      input.autocomplete = "off";
      input.maxLength = 24;
      input.placeholder = slot.placeholder;
      label.append(input);
      customGrid.append(label);
      customLabelInputs.set(slot.key, input);
    }
  }
  buildCustomLabelInputs();

  function getCustomLabels() {
    const labels = {};
    for (const [key, input] of customLabelInputs) {
      const val = input.value.trim();
      if (val) labels[key] = val;
    }
    return labels;
  }

  function setStatus(text, tone = "") {
    message.textContent = text;
    message.classList.toggle("is-error", tone === "error");
    message.classList.toggle("is-success", tone === "success");
  }

  function clearFieldErrors() {
    dialog.querySelectorAll(".sheet-field-error").forEach(el => el.classList.remove("sheet-field-error"));
  }

  function invalidate() {
    revision++;
    clearFieldErrors();
    preview.hidden = download.hidden = true;
    if (openTab) {
      openTab.hidden = true;
      openTab.removeAttribute("href");
    }
    preview.removeAttribute("src");
    download.removeAttribute("href");
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    setStatus("");
  }

  function clear() {
    invalidate();
    for (const input of Object.values(identityInputs)) input.value = "";
    for (const input of customLabelInputs.values()) input.value = "";
    if (multiPage) multiPage.checked = false;
    if (customPanel) customPanel.open = false;
    list.replaceChildren();
    entries = [];
    groups = [];
    source = null;
    initialized = false;
  }

  function syncCustomRowsInEntries() {
    const labels = getCustomLabels();
    for (const entry of entries) {
      for (const slot of sheet.customSlots || []) {
        const labelText = labels[slot.key] || "";
        const meta = entry.customFields.get(slot.key);
        if (!meta) continue;
        meta.titleNode.textContent = labelText || slot.placeholder.split(" (")[0];
        meta.labelEl.hidden = !labelText;
        const input = entry.inputs.get(slot.key);
        const prevAuto = entry.lastCustomAuto.get(slot.key) || "";
        const nextAuto = labelText ? sheet.autoFillCustomValue(entry.group, labelText) : "";
        if (input && (input.value.trim() === "" || input.value.trim() === prevAuto)) {
          input.value = nextAuto;
        }
        entry.lastCustomAuto.set(slot.key, nextAuto);
      }
    }
  }

  function updateEntryBadge(entry) {
    const data = Object.fromEntries(Array.from(entry.inputs, ([key, input]) => [key, input.value.trim()]));
    const filled = sheet.countPopulatedFields(data);
    entry.badge.textContent = filled ? (filled === 1 ? "1 campo" : filled + " campos") : "Sem campos da ficha";
    entry.badge.classList.toggle("sheet-badge-empty", filled === 0);
  }

  function syncSelection() {
    const allowMulti = Boolean(multiPage && multiPage.checked);
    const count = entries.filter(e => e.check.checked).length;
    entries.forEach(e => {
      e.check.disabled = !allowMulti && !e.check.checked && count >= 7;
      e.fields.disabled = !e.check.checked;
      updateEntryBadge(e);
    });
    if (selectAllBtn) selectAllBtn.hidden = !allowMulti || entries.length <= 7;
    generate.disabled = entries.length > 0 && !count;
    if (!entries.length) {
      setStatus("Ficha em branco.");
    } else if (allowMulti && count > 7) {
      setStatus(`${count} de ${entries.length} coletas selecionadas · ${Math.ceil(count / 7)} folhas A4.`);
    } else if (!allowMulti && entries.length > 7) {
      setStatus(`${count} de ${entries.length} coletas selecionadas (ative múltiplas páginas para incluir todas).`);
    } else {
      setStatus(`${count} de ${entries.length} coletas selecionadas.`);
    }
  }

  function createCollectionEntry(group, isChecked) {
    const wrap = element("div");
    wrap.className = "sheet-collection";
    const head = element("div");
    head.className = "sheet-collection-head";
    const check = element("input");
    check.type = "checkbox";
    check.checked = isChecked;
    const titleParts = [(group.date || "Sem data") + (group.time ? " " + group.time : "")];
    if (group.gasTag) titleParts.push("· " + group.gasTag);
    const name = element("label");
    name.append(check, document.createTextNode(titleParts.join(" ")));
    const badge = element("span");
    badge.className = "sheet-badge";
    head.append(name, badge);

    const fields = element("fieldset");
    const gas = element("select");
    gas.setAttribute("aria-label", "Amostra de gasometria");
    if (group.gases.length > 1) gas.append(new Option("Escolha a amostra de gasometria", ""));
    group.gases.forEach((g, i) => {
      const tipoLabel = g.tipo === "desconhecido" ? "tipo não informado" : g.tipo;
      gas.append(new Option("Gasometria " + tipoLabel + " · amostra " + (i + 1), String(i)));
    });
    if (group.gases.length >= 1) {
      gas.append(new Option("Sem gasometria (apenas exames séricos)", "none"));
      const gasRow = element("div");
      gasRow.className = "sheet-gas-row";
      gasRow.append(gas);
      if (group.gases.length > 1) {
        const splitBtn = element("button", `Separar em ${group.gases.length} colunas`);
        splitBtn.type = "button";
        splitBtn.className = "btn-secondary btn-small";
        splitBtn.addEventListener("click", () => splitEntryGasometries(entry));
        gasRow.append(splitBtn);
      }
      fields.append(gasRow);
    }

    const details = element("details");
    details.append(element("summary", "Conferir ou editar valores"));
    const grid = element("div");
    grid.className = "sheet-fields";
    const inputs = new Map();
    const customFields = new Map();
    const lastCustomAuto = new Map();
    const customLabels = getCustomLabels();
    for (const [title, key] of sheet.rows) {
      if (!key) continue;
      const isCustom = customKeySet.has(key);
      const labelEl = element("label");
      const titleText = isCustom
        ? (customLabels[key] || "")
        : (key === "CaIon" ? "Cálcio iônico (com unidade)" : title);
      const titleNode = document.createTextNode(titleText);
      const input = element("input");
      input.type = "text";
      input.autocomplete = "off";
      input.maxLength = 80;
      labelEl.append(titleNode, input);
      if (isCustom) {
        labelEl.hidden = !titleText;
        customFields.set(key, { labelEl, titleNode });
      }
      grid.append(labelEl);
      inputs.set(key, input);
    }
    const gasIndexOf = () => (gas.value === "" || gas.value === "none") ? -1 : Number(gas.value);
    const values = () => sheet.column(group, gasIndexOf(), {}, getCustomLabels());
    let original = values();
    for (const [key, input] of inputs) {
      input.value = original[key] || "";
      if (customKeySet.has(key)) lastCustomAuto.set(key, original[key] || "");
    }
    gas.addEventListener("change", () => {
      const next = values();
      for (const [key, input] of inputs) {
        if (customKeySet.has(key)) continue;
        const changedByGas = next[key] !== original[key];
        if (changedByGas || pureGasKeys.has(key)) {
          input.value = next[key] || "";
        }
      }
      original = next;
    });
    details.append(grid);
    fields.append(details);
    wrap.append(head, fields);
    const entry = { wrap, check, fields, gas, inputs, details, badge, customFields, lastCustomAuto, group };
    return entry;
  }

  function splitEntryGasometries(targetEntry) {
    const idx = entries.indexOf(targetEntry);
    if (idx === -1) return;
    const splitGroups = sheet.splitGroupByGas(targetEntry.group);
    if (splitGroups.length <= 1) return;
    const newEntries = splitGroups.map(g => createCollectionEntry(g, targetEntry.check.checked));
    entries.splice(idx, 1, ...newEntries);
    targetEntry.wrap.replaceWith(...newEntries.map(e => e.wrap));
    const checkedCount = entries.filter(e => e.check.checked).length;
    if (checkedCount > 7 && multiPage && !multiPage.checked) {
      multiPage.checked = true;
    }
    invalidate();
    syncCustomRowsInEntries();
    syncSelection();
  }

  function addCollection(group, index) {
    const entry = createCollectionEntry(group, index >= groups.length - 7);
    list.append(entry.wrap);
    entries.push(entry);
  }

  function openDialog() {
    if (!initialized || source !== app.last) {
      clear();
      source = app.last;
      groups = sheet.collections(source, app);
      groups.forEach(addCollection);
      initialized = true;
    } else {
      invalidate();
    }
    syncCustomRowsInEntries();
    syncSelection();
    dialog.showModal();
  }

  function focusErrorField(error, selectedEntries) {
    if (!error || !error.fieldKey) return;
    let targetInput = null;
    if (error.fieldKey.startsWith("label:")) {
      const customKey = error.fieldKey.slice(6);
      if (customPanel) customPanel.open = true;
      targetInput = customLabelInputs.get(customKey) || null;
    } else if (error.columnIndex === -1) {
      targetInput = identityInputs[error.fieldKey] || null;
    } else if (typeof error.columnIndex === "number" && selectedEntries[error.columnIndex]) {
      const entry = selectedEntries[error.columnIndex];
      entry.details.open = true;
      targetInput = entry.inputs.get(error.fieldKey) || null;
    }
    if (targetInput) {
      targetInput.classList.add("sheet-field-error");
      targetInput.scrollIntoView({ block: "center", behavior: "smooth" });
      targetInput.focus();
    }
  }

  if (multiPage) {
    multiPage.addEventListener("change", () => {
      if (!multiPage.checked) {
        const checked = entries.filter(e => e.check.checked);
        if (checked.length > 7) {
          checked.slice(0, checked.length - 7).forEach(e => { e.check.checked = false; });
        }
      }
      invalidate();
      syncSelection();
    });
  }

  if (selectAllBtn) {
    selectAllBtn.addEventListener("click", () => {
      entries.forEach(e => { e.check.checked = true; });
      invalidate();
      syncSelection();
    });
  }

  for (const btn of dialog.querySelectorAll("[data-sheet-preset]")) {
    btn.addEventListener("click", () => {
      const preset = btn.dataset.sheetPreset;
      if (preset === "vent") {
        const map = { custom1: "PEEP", custom2: "delta-P", custom3: "VC", custom4: "FR" };
        for (const [k, v] of Object.entries(map)) {
          const input = customLabelInputs.get(k);
          if (input) input.value = v;
        }
      } else if (preset === "pcr_dd") {
        const map = { custom5: "PCR", custom6: "D-dímero" };
        for (const [k, v] of Object.entries(map)) {
          const input = customLabelInputs.get(k);
          if (input) input.value = v;
        }
      } else if (preset === "clear") {
        for (const input of customLabelInputs.values()) input.value = "";
      }
      invalidate();
      syncCustomRowsInEntries();
      syncSelection();
    });
  }

  if (customGrid) {
    customGrid.addEventListener("input", () => {
      syncCustomRowsInEntries();
    });
  }

  dialog.addEventListener("input", () => { invalidate(); syncSelection(); });
  dialog.addEventListener("change", () => { invalidate(); syncSelection(); });
  for (const trigger of document.querySelectorAll("#openLabSheet, [data-open-lab-sheet]")) {
    trigger.addEventListener("click", openDialog);
  }
  byId("closeLabSheet").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", invalidate);
  app.resetLabSheet = () => {
    if (dialog.open) dialog.close();
    clear();
  };

  generate.addEventListener("click", async () => {
    invalidate();
    const version = revision;
    const selectedEntries = entries.filter(e => e.check.checked);
    try {
      if (source !== app.last) throw Error("Os exames mudaram. Reabra a ficha para atualizar as coletas.");
      if (!window.PDFLib || !window.PDFLib.PDFDocument) {
        throw Error("Biblioteca de PDF não carregada. Recarregue a página e tente novamente.");
      }
      const columns = selectedEntries.map(e => {
        if (e.group.gases.length > 1 && e.gas.value === "") {
          e.gas.focus();
          throw Error("Escolha a amostra de gasometria em " + e.group.date + " " + e.group.time + ".");
        }
        return Object.fromEntries(Array.from(e.inputs, ([key, input]) => [key, input.value.trim()]));
      });
      const allowMultiplePages = Boolean(multiPage && multiPage.checked);
      const customLabels = getCustomLabels();
      const bytes = await sheet.makePdf({
        name: identityInputs.name.value,
        rg: identityInputs.rg.value,
        clinic: identityInputs.clinic.value
      }, columns, window.PDFLib, { allowMultiplePages, customLabels });
      if (version !== revision || !dialog.open) return;
      objectUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      preview.src = download.href = objectUrl;
      if (openTab) {
        openTab.href = objectUrl;
        openTab.hidden = false;
      }
      preview.hidden = download.hidden = false;
      const pageCount = Math.max(1, Math.ceil(columns.length / 7));
      setStatus(
        pageCount === 1
          ? "Ficha pronta · 1 página A4"
          : `Ficha pronta · ${pageCount} páginas A4 (${columns.length} coletas)`,
        "success"
      );
    } catch (error) {
      if (version === revision) {
        setStatus(error.message, "error");
        focusErrorField(error, selectedEntries);
      }
    }
  });
})();
