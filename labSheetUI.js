(() => {
  const app = window.__EXAMES_APP__;
  const sheet = window.LabSheet;
  const byId = id => document.getElementById(id);
  const dialog = byId("labSheetDialog");
  const list = byId("sheetCollections");
  const preview = byId("sheetPreview");
  const download = byId("downloadLabSheet");
  const message = byId("sheetMessage");
  const generate = byId("previewLabSheet");
  let groups = [], entries = [], objectUrl, revision = 0, source;

  function invalidate() {
    revision++;
    preview.hidden = download.hidden = true;
    preview.removeAttribute("src");
    download.removeAttribute("href");
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    message.textContent = "";
  }

  function clear() {
    invalidate();
    for (const id of ["sheetName", "sheetRG", "sheetClinic"]) byId(id).value = "";
    list.replaceChildren();
    entries = [];
    groups = [];
    source = null;
  }

  function element(tag, value) {
    const el = document.createElement(tag);
    if (value) el.textContent = value;
    return el;
  }

  function syncSelection() {
    const count = entries.filter(e => e.check.checked).length;
    entries.forEach(e => {
      e.check.disabled = !e.check.checked && count >= 7;
      e.fields.disabled = !e.check.checked;
    });
    generate.disabled = groups.length > 0 && !count;
    message.textContent = groups.length ? count + " de " + groups.length + " coletas selecionadas." : "Ficha em branco.";
  }

  function addCollection(group, index) {
    const wrap = element("div");
    wrap.className = "sheet-collection";
    const check = element("input");
    check.type = "checkbox";
    check.checked = index >= groups.length-7;
    const name = element("label");
    name.append(check, document.createTextNode((group.date || "Sem data") + " " + (group.time || "")));
    const fields = element("fieldset");
    const gas = element("select");
    gas.setAttribute("aria-label", "Amostra de gasometria");
    if (group.gases.length > 1) gas.append(new Option("Escolha a amostra de gasometria", ""));
    group.gases.forEach((g,i) => gas.append(new Option("Gasometria " + g.tipo + " · amostra " + (i+1), String(i))));
    if (group.gases.length) fields.append(gas);

    const details = element("details");
    details.append(element("summary", "Conferir ou editar valores"));
    const grid = element("div");
    grid.className = "sheet-fields";
    const inputs = new Map();
    for (const [title,key] of sheet.rows) {
      if (!key) continue;
      const label = element("label", key === "CaIon" ? "Cálcio iônico (com unidade)" : title);
      const input = element("input");
      input.autocomplete = "off";
      input.maxLength = 80;
      label.append(input);
      grid.append(label);
      inputs.set(key,input);
    }
    const values = () => sheet.column(group, gas.value === "" ? -1 : Number(gas.value));
    let original = values();
    for (const [key,input] of inputs) input.value = original[key] || "";
    gas.addEventListener("change", () => {
      const next = values();
      for (const [key,input] of inputs) {
        if (next[key] !== original[key] || ["sample","pH","pO2","pCO2","BE","SO2","HCO3","Lactato","CaIon"].includes(key)) {
          input.value = next[key] || "";
        }
      }
      original = next;
    });
    details.append(grid);
    fields.append(details);
    wrap.append(name, fields);
    list.append(wrap);
    entries.push({check,fields,gas,inputs,group});
  }

  dialog.addEventListener("input", () => { invalidate(); syncSelection(); });
  dialog.addEventListener("change", () => { invalidate(); syncSelection(); });
  byId("openLabSheet").addEventListener("click", () => {
    clear();
    source = app.last;
    groups = sheet.collections(source, app);
    groups.forEach(addCollection);
    syncSelection();
    dialog.showModal();
  });
  byId("closeLabSheet").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", clear);
  app.resetLabSheet = () => {
    if (dialog.open) dialog.close();
    clear();
  };

  generate.addEventListener("click", async () => {
    invalidate();
    const version = revision;
    try {
      if (source !== app.last) throw Error("Os exames mudaram. Reabra a ficha para atualizar as coletas.");
      const columns = entries.filter(e => e.check.checked).map(e => {
        if (e.group.gases.length > 1 && e.gas.value === "") {
          e.gas.focus();
          throw Error("Escolha a amostra de gasometria em " + e.group.date + " " + e.group.time + ".");
        }
        return Object.fromEntries(Array.from(e.inputs, ([key,input]) => [key,input.value.trim()]));
      });
      const bytes = await sheet.makePdf({
        name: byId("sheetName").value, rg: byId("sheetRG").value, clinic: byId("sheetClinic").value
      }, columns, window.PDFLib);
      if (version !== revision || !dialog.open) return;
      objectUrl = URL.createObjectURL(new Blob([bytes], {type:"application/pdf"}));
      preview.src = download.href = objectUrl;
      preview.hidden = download.hidden = false;
      message.textContent = "Ficha pronta · 1 página A4";
    } catch (error) {
      if (version === revision) message.textContent = error.message;
    }
  });
})();
