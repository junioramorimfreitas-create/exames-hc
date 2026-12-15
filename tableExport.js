(function () {
  const app = window.__EXAMES_APP__;
  if (!app) return;

  const rawInput = document.getElementById("rawInput");
  const tableContainer = document.getElementById("tableContainer");
  const btnExportExcel = document.getElementById("btnExportExcel");

  let lastAOA = null; // matriz (array of arrays) usada no export

  function getDateTimeKey(date, time) {
    // coluna é “data/hora” conforme preferências
    if (typeof app.formatDateTimeLabel === "function") {
      return app.formatDateTimeLabel(date, time || "");
    }
    // fallback
    return time ? `${date} ${time}` : date;
  }

  function buildColumns(dateMap, gasoMap) {
    const orderedDates = app.getAllSortedDates(dateMap, gasoMap);
    // para cada coleta (data+hora), usa os metadados do bucket quando disponíveis
    return orderedDates.map(collectionKey => {
      const bucket = dateMap.get(collectionKey) || {};
      const [datePart = "-", timePart = ""] = String(collectionKey).split("@@");
      const date = bucket.__date || datePart;
      const time = bucket.__time || timePart;
      return { collectionKey, date, time, key: getDateTimeKey(date, time) };
    });
  }

  function hasNonZeroExtraDiff(dateMap, diffAbbr) {
    if (!dateMap || !app.getLeucoDiffEntry) return false;
    for (const bucket of dateMap.values()) {
      const entry = app.getLeucoDiffEntry(bucket, diffAbbr);
      if (!entry) continue;
      const formatted = typeof app.formatLeucoDiffValue === "function" ? app.formatLeucoDiffValue(entry) : entry.value;
      if (!formatted) continue;
      const rawVal = typeof app.getLeucoDiffRawValue === "function"
        ? app.getLeucoDiffRawValue(entry)
        : (entry.absValue || entry.value);
      if (!app.isZeroDiffValue || !app.isZeroDiffValue(rawVal)) {
        return true;
      }
    }
    return false;
  }

  function buildRows(selectedAbbrs, dateMap) {
    // linhas = exames selecionados (ordem do examOrder), com tratamento especial para diferencial, sorologias fúngicas + gasometria
    const rows = [];

    // Exames “normais”
    for (const abbr of app.examOrder) {
      if (app.sorologiaAbbrs.has(abbr)) continue;
      if (app.leucoDiffAbbrSet && app.leucoDiffAbbrSet.has(abbr)) continue;
      if (!selectedAbbrs.includes(abbr)) continue;
      if (abbr === "LeucoDiff") {
        const order = app.leucoDiffDisplayOrder || ["Seg", "Lin", "Eo", "Mo"];
        const core = app.leucoDiffCoreSet || new Set(["Seg", "Lin", "Eo", "Mo"]);
        for (const diffAbbr of order) {
          if (core.has(diffAbbr) || hasNonZeroExtraDiff(dateMap, diffAbbr)) {
            rows.push({ label: diffAbbr, type: "leuco_diff", abbr: diffAbbr });
          }
        }
        continue;
      }
      const label = (typeof app.getDisplayName === "function") ? app.getDisplayName(abbr) : abbr;
      rows.push({ label, type: "abbr", abbr });
    }

    // Sorologias fúngicas (agrupadas do seu jeito, apenas se selecionadas)
    if (selectedAbbrs.includes("ID Histoplasma") || selectedAbbrs.includes("CI Histoplasma")) {
      rows.push({ label: "Histoplasma (ID/CI)", type: "soro", group: "Histoplasma" });
    }
    if (selectedAbbrs.includes("ID Aspergillus") || selectedAbbrs.includes("CI Aspergillus")) {
      rows.push({ label: "Aspergillus (ID/CI)", type: "soro", group: "Aspergillus" });
    }
    if (selectedAbbrs.includes("ID P. brasiliensis") || selectedAbbrs.includes("CI P. brasiliensis")) {
      rows.push({ label: "Paracoco (ID/CI)", type: "soro", group: "Paracoco" });
    }

    // Gasometria (linhas isoladas)
    if (selectedAbbrs.includes("GasArterial")) {
      const subkeys = ["pH", "pO2", "pCO2", "HCO3", "BE", "SO2", "Lactato"];
      for (const k of subkeys) {
        rows.push({ label: `${k} (art)`, type: "gaso_item", kind: "arterial", subkey: k });
      }
    }
    if (selectedAbbrs.includes("GasVenosa")) {
      const subkeys = ["pH", "HCO3", "BE", "Lactato"];
      for (const k of subkeys) {
        rows.push({ label: `${k} (ven)`, type: "gaso_item", kind: "venosa", subkey: k });
      }
    }

    return rows;
  }

  function sorologiaCellText(bucket, selectedAbbrs, groupLabel) {
    // reaproveita buildSorologiaParts e filtra pelo label
    const parts = app.buildSorologiaParts(bucket, selectedAbbrs);
    // parts vem tipo "Histoplasma ID NR / CI R (...)" etc.
    const found = parts.find(p => p.startsWith(groupLabel + " "));
    return found ? found.replace(groupLabel + " ", "") : "";
  }

  function gasoCellText(collectionKey, gasoMap, selectedAbbrs, kind) {
    if (!gasoMap || !gasoMap.has(collectionKey)) return "";
    const lista = gasoMap.get(collectionKey);

    let last = null;
    for (const g of lista) {
      if (g.tipo === kind) last = g;
    }
    if (!last) return "";

    // monta no mesmo padrão do seu buildGasometriaTextForDate, mas só um tipo por célula
    const ordemArt = ["pH", "pO2", "pCO2", "HCO3", "BE", "SO2", "Lactato"];
    const ordemVen = ["pH", "HCO3", "BE", "Lactato"];
    const ordem = (kind === "arterial") ? ordemArt : ordemVen;

    const sub = [];
    for (const k of ordem) if (last.valores && last.valores[k] != null) sub.push(`${k} ${last.valores[k]}`);
    return sub.join(" | ");
  }

  function buildAOA(raw) {
    const selectedAbbrs = app.getSelectedAbbrs();
    const exams = app.parseExams(raw);
    const gasos = app.parseGasometrias(raw);
    const gasoMap = app.buildGasometriaMap(gasos);
    const dateMap = app.buildDateMap(exams, selectedAbbrs);

    // columns
    const cols = buildColumns(dateMap, gasoMap);
    const header = ["Exame", ...cols.map(c => c.key)];

    // rows
    const rows = buildRows(selectedAbbrs, dateMap);

    const aoa = [header];

    for (const r of rows) {
      const line = [r.label];

      for (const c of cols) {
        const bucket = dateMap.get(c.collectionKey) || {};
        let cell = "";

        if (r.type === "abbr") {
          if (r.abbr === "LMN") {
            const linf = parseFloat(String(bucket.LinfLiquor?.value || "").replace(",", "."));
            const mono = parseFloat(String(bucket.MonoLiquor?.value || "").replace(",", "."));
            if (Number.isFinite(linf) && Number.isFinite(mono)) {
              cell = `${(linf + mono).toString().replace(".", ",")}%`;
            } else {
              cell = "";
            }
          } else if (r.abbr === "Pleural_LMN") {
            const linf = parseFloat(String(bucket.Pleural_Linf?.value || "").replace(",", "."));
            const mono = parseFloat(String(bucket.Pleural_Mono?.value || "").replace(",", "."));
            if (Number.isFinite(linf) && Number.isFinite(mono)) {
              cell = `${(linf + mono).toString().replace(".", ",")}%`;
            } else {
              cell = (bucket.Pleural_Linf?.value) ? `${bucket.Pleural_Linf.value}%` : "";
            }
          } else {
            let val = bucket[r.abbr]?.value ?? "";
            const isLiquorQualitative = app.liquorAbbrSet?.has(r.abbr) && !["Cel", "Hem", "Pt", "Gli", "Lac", "ADA"].includes(r.abbr);
            if (isLiquorQualitative && typeof app.formatLiquorMicroValue === "function") {
              val = app.formatLiquorMicroValue(val);
            }
            if (bucket[r.abbr] && bucket[r.abbr].category === "Sorologias" && typeof app.formatSorologiaValue === "function") {
              val = app.formatSorologiaValue(val);
            }
            if ((r.abbr === "U1_Nit" || r.abbr === "U1_LE") && typeof app.formatU1Value === "function") {
              val = app.formatU1Value(val);
            }
            cell = val;
          }
        } else if (r.type === "leuco_diff") {
          const entry = typeof app.getLeucoDiffEntry === "function" ? app.getLeucoDiffEntry(bucket, r.abbr) : bucket[r.abbr];
          cell = (entry && typeof app.formatLeucoDiffValue === "function") ? app.formatLeucoDiffValue(entry) : "";
        } else if (r.type === "soro") {
          cell = sorologiaCellText(bucket, selectedAbbrs, r.group);
        } else if (r.type === "gaso") {
          cell = gasoCellText(c.collectionKey, gasoMap, selectedAbbrs, r.kind);
        } else if (r.type === "gaso_item") {
          cell = "";
          if (gasoMap && gasoMap.has(c.collectionKey)) {
            const lista = gasoMap.get(c.collectionKey);
            const last = lista.find(g => g.tipo === r.kind);
            if (last && last.valores && last.valores[r.subkey] != null) {
              cell = last.valores[r.subkey];
            }
          }
        }

        line.push(cell);
      }

      aoa.push(line);
    }

    return { aoa, examsCount: exams.length, gasosCount: gasos.length };
  }

  function renderTable(aoa) {
    if (!tableContainer) return;

    const [header, ...body] = aoa;
    let html = `<table class="table"><thead><tr>`;
    for (const h of header) html += `<th>${escapeHtml(String(h))}</th>`;
    html += `</tr></thead><tbody>`;

    for (const row of body) {
      html += `<tr>`;
      for (const cell of row) html += `<td>${escapeHtml(String(cell ?? ""))}</td>`;
      html += `</tr>`;
    }

    html += `</tbody></table>`;
    tableContainer.innerHTML = html;
  }

  function exportExcel(aoa) {
    if (!window.XLSX) {
      alert("Biblioteca XLSX não carregou. Confira o script do CDN no index.html.");
      return;
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Exames");

    const filename = `exames_${new Date().toISOString().slice(0,10)}.xlsx`;
    XLSX.writeFile(wb, filename);
  }

  function escapeHtml(s) {
    return s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function updateTable() {
    const raw = (rawInput?.value || "").trim();
    if (!raw || !app.last) {
      if (tableContainer) {
        tableContainer.innerHTML = `<div class="culture-empty-state">Cole um laudo para comparar as coletas.</div>`;
      }
      if (btnExportExcel) btnExportExcel.disabled = true;
      lastAOA = null;
      return;
    }

    const { aoa } = buildAOA(raw);
    lastAOA = aoa;
    renderTable(aoa);
    if (btnExportExcel) btnExportExcel.disabled = false;
  }

  // Expor updateTable para permitir sincronização reativa pelo script.js
  app.updateTable = updateTable;
  app.buildTableAOA = buildAOA;

  btnExportExcel?.addEventListener("click", () => {
    updateTable();
    if (!lastAOA) return;
    exportExcel(lastAOA);
  });

})();
