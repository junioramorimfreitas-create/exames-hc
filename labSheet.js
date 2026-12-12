// Modelo M.1-033, em pontos tipográficos, com sete colunas de coleta.
(function (root) {
  const rows = [
    ["DATA", "date"], ["HORA", "time"], ["Aparelho", "device"], ["FiO₂", "fio2"],
    ["", "custom1"], ["", "custom2"], ["", "custom3"], ["", "custom4"],
    ["Gaso (A ou V)", "sample"], ["pH", "pH"], ["pO₂", "pO2"], ["pCO₂", "pCO2"],
    ["Saturação", "SO2"], ["HCO₃", "HCO3"], ["BE", "BE"], ["Sódio", "Na"], ["Potássio", "K"],
    ["Uréia", "Ur"], ["Creatinina", "Cr"], ["Clearance", "clearance"], ["Glicemia", "Glic"],
    ["Cálcio", "CaIon"], ["Fósforo", "P"], ["Magnésio", "Mg"], ["Cloro", "Cl"],
    ["Lactato", "Lactato"], ["Amilase", "Amilase"], ["Bilir Dir / Indir", "bili"],
    ["Fost. Alcalina", "FA"], ["γ GT", "GGT"], ["TGO", "AST"], ["TGP", "ALT"],
    ["CPK", "CPK"], ["CKMB", "ckmb"], ["DHL", "LDH"], ["Albumina", "Alb"], ["Hb", "Hb"],
    ["Ht", "Ht"], ["Leucócitos", "Leuco"], ["Bast / Segm", "differential"], ["Eosinófilos", "eos"],
    ["Linfócitos", "lymph"], ["Monócitos", "mono"], ["", "custom5"], ["Plaquetas", "Plaq"], ["TC", "tc"],
    ["TP/INR", "coag"], ["TT", "tt"], ["TTPA", "aptt"], ["", "custom6"]
  ];
  const customSlots = [
    { key: "custom1", group: "vent", placeholder: "Linha 1 após FiO₂ (ex.: PEEP)" },
    { key: "custom2", group: "vent", placeholder: "Linha 2 após FiO₂ (ex.: delta-P)" },
    { key: "custom3", group: "vent", placeholder: "Linha 3 após FiO₂ (ex.: VC)" },
    { key: "custom4", group: "vent", placeholder: "Linha 4 após FiO₂ (ex.: FR)" },
    { key: "custom5", group: "extra", placeholder: "Linha após Monócitos (ex.: PCR)" },
    { key: "custom6", group: "extra", placeholder: "Linha após TTPA (ex.: D-dímero)" }
  ];
  const customKeySet = new Set(customSlots.map(s => s.key));
  const customAutoFillAliases = [
    [/^(?:PCR|PROTEINA\s+C\s+REATIVA)\b/, "PCR"],
    [/^(?:D[\s-]*DIMERO|DIMERO[\s-]*D|DD)\b/, "DD"],
    [/^VHS\b/, "VHS"],
    [/^TROPO(?:NINA)?\b/, "Tropo"],
    [/^(?:BT|BILIRRUBINA\s+TOTAL|BILI\s*T)\b/, "BT"],
    [/^(?:CAT|CALCIO\s+TOTAL)\b/, "CaT"],
    [/^LIPASE\b/, "Lipase"],
    [/^RET(?:ICULOCITOS?)?\b/, "Ret"],
    [/^VANCO(?:MICINA)?\b/, "Vancomicina"],
    [/^(?:NT[\s-]*PRO[\s-]*BNP|BNP)\b/, "NTproBNP"],
    [/^AC(?:IDO)?\.?\s*URICO\b/, "AcUrico"],
    [/^PROT(?:EINAS)?\.?\s*TOTAIS\b/, "ProtTot"],
    [/^FERRITINA\b/, "Ferritina"],
    [/^(?:FK|TACROLIMUS)\b/, "FK"]
  ];
  const directKeys = new Set(rows.map(row => row[1]).filter(Boolean).concat(["BD", "BI", "TP", "INR", "TTPA", "R"]));
  const sheetDataKeys = new Set(rows.map(row => row[1]).filter(k => k && k !== "date" && k !== "time"));
  const unitCanonical = {
    "mmol/l": "mmol/L",
    "mg/dl": "mg/dL",
    "meq/l": "mEq/L",
    "g/dl": "g/dL",
    "u/l": "U/L",
    "ui/l": "UI/L",
    "ng/ml": "ng/mL",
    "ml/min": "mL/min",
    "s": "s",
    "seg": "s",
    "seg.": "s",
    "segundo": "s",
    "segundos": "s",
    "min": "min",
    "min.": "min",
    "minuto": "min",
    "minutos": "min",
    "%": "%"
  };
  const validUnitToken = /^(?:%|s|seg\.?|segundos?|min\.?|minutos?|(?:mil|cel|c[eé]l)?\/?(?:mm[³3]|[µμu]l)|[a-zµμ]+\/[a-z0-9µμ³²]+(?:\/[a-z0-9.,²³]+)?)$/i;
  const nonUnitWords = /^(?:vr|ref|referencia|normal|ate|de|a|para|adultos|homens|mulheres)$/i;

  function normalizeUnit(rawUnit) {
    const token = String(rawUnit || "").trim().split(/\s+/)[0].replace(/[,;:]+$/, "");
    if (!token || nonUnitWords.test(token)) return "";
    const mapped = unitCanonical[token.toLowerCase()];
    if (mapped) return mapped;
    if (!validUnitToken.test(token)) return "";
    return token.replaceAll("μ", "µ");
  }

  function withUnit(record) {
    if (!record) return "";
    const unit = normalizeUnit(record.unit);
    return [record.value, unit].filter(Boolean).join(" ");
  }

  function matchExtraKey(normName) {
    const clean = String(normName || "").replace(/[:=\-]+$/, "").trim();
    if (!clean) return null;
    if (/\b(?:CLEARANCE|DEPURACAO)\s+DE\s+CREATININA\b/.test(clean)) return "clearance";
    if (/\bCK[\s-]*MB\b|\bCREATINO[\s-]*(?:FOSFO)?QUINASE\b.*\bMB\b/.test(clean)) return "ckmb";
    if (/^TEMPO DE TROMBINA\b/.test(clean)) return "tt";
    if (/^TEMPO DE COAGULACAO\b/.test(clean)) return "tc";
    if (/^(?:NEUTROFILOS\s+)?BASTONETES?\b/.test(clean)) return "bands";
    if (/^(?:NEUTROFILOS\s+)?SEGMENTADOS?\b/.test(clean)) return "segs";
    if (/^EOSINOFILOS?\b/.test(clean)) return "eos";
    if (/^LINFOCITOS?(?!\s+T\b)(?!.*\bCD[348]\b)\b/.test(clean)) return "lymph";
    if (/^MONOCITOS?\b/.test(clean)) return "mono";
    if (/^(?:LACTATO|ACIDO\s+LACTICO)\b/.test(clean)) return "Lactato";
    if (/^GLICEMIA\b/.test(clean)) return "Glic";
    return null;
  }

  function collections(last, app) {
    if (!last) return [];
    const groups = new Map();
    function group(date, time) {
      const key = (date || "-") + "@@" + (time || "");
      if (!groups.has(key)) groups.set(key, { date, time, labs: {}, gases: [] });
      return groups.get(key);
    }
    for (const ex of last.exams) {
      if (ex.fromGaso) continue;
      const name = ex.normName.trim();
      const section = String(ex.section || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      const context = name + " " + section;
      if (/\b(LIQUOR|LCR|PLEURAL|ASCITICO|ASCITE|SINOVIAL|PERICARDICO)\b/.test(context)) continue;
      const extraKey = matchExtraKey(name);
      if (/\bURINA\b/.test(context) && extraKey !== "clearance") continue;
      const key = extraKey || app.findExamDefinition(ex)?.abbr;
      if (!key) continue;
      const labs = group(ex.date, ex.time).labs;
      if (!Object.hasOwn(labs, key)) labs[key] = ex;
    }
    for (const gas of last.gasos) group(gas.date, gas.time === "-" ? "" : gas.time).gases.push(gas);
    return app.getAllSortedDates(groups, new Map()).map(key => groups.get(key));
  }

  function differentialParts(rec) {
    if (!rec) return null;
    const unit = rec.unit?.match(/^(%|(?:mil|cel|c[eé]l)?\/?(?:mm[³3]|[µμu]L))/i)?.[0]?.replaceAll("μ", "µ") || "";
    return { value: rec.value, unit };
  }

  function formatDifferential(rec) {
    const parts = differentialParts(rec);
    return parts ? [parts.value, parts.unit].filter(Boolean).join(" ") : "";
  }

  function autoFillCustomValue(group, label) {
    if (!group || !group.labs || !label) return "";
    const norm = String(label).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
    if (!norm) return "";
    for (const [pattern, abbr] of customAutoFillAliases) {
      if (pattern.test(norm) && group.labs[abbr]) {
        return group.labs[abbr].value || "";
      }
    }
    return "";
  }

  function splitGroupByGas(group) {
    if (!group || !group.gases || group.gases.length <= 1) return [group];
    return group.gases.map((gas, idx) => ({
      date: group.date,
      time: group.time,
      labs: idx === 0 ? group.labs : {},
      gases: [gas],
      gasTag: ({ arterial: "Gaso A", venosa: "Gaso V" })[gas.tipo] || ("Gaso " + (idx + 1))
    }));
  }

  function column(group, gasIndex, edits = {}, customLabels = {}) {
    const lab = group.labs || {};
    const gas = gasIndex >= 0 ? group.gases[gasIndex] : undefined;
    const data = {};
    for (const key of directKeys) if (lab[key]) data[key] = lab[key].value;
    Object.assign(data, gas?.valores);
    data.date = group.date === "-" ? "" : group.date;
    data.time = group.time;
    data.sample = ({ arterial: "A", venosa: "V" })[gas?.tipo] || "";
    const calcium = lab.CaIon || gas?.calcium;
    data.CaIon = [withUnit(calcium), calcium?.correction].filter(Boolean).join(" ");
    for (const key of ["eos", "lymph", "mono"]) data[key] = formatDifferential(lab[key]);
    if (lab.bands || lab.segs) {
      const b = differentialParts(lab.bands);
      const s = differentialParts(lab.segs);
      if (b && s && b.unit && b.unit.toLowerCase() === s.unit.toLowerCase()) {
        data.differential = b.value + " / " + s.value + " " + b.unit;
      } else {
        data.differential = (formatDifferential(lab.bands) || "—") + " / " + (formatDifferential(lab.segs) || "—");
      }
    }
    data.Lactato = withUnit(lab.Lactato);
    if (gas?.valores.Lactato) {
      data.Lactato = [gas.valores.Lactato, normalizeUnit(gas.lactateUnit)].filter(Boolean).join(" ");
    }
    if (lab.BD || lab.BI) data.bili = (lab.BD?.value || "—") + " / " + (lab.BI?.value || "—");
    if (lab.TP && lab.INR) data.coag = withUnit(lab.TP) + " / " + lab.INR.value;
    else data.coag = [lab.TP && ("TP " + withUnit(lab.TP)), lab.INR && ("INR " + lab.INR.value)].filter(Boolean).join(" / ");
    data.aptt = [withUnit(lab.TTPA), lab.R && ("R " + lab.R.value)].filter(Boolean).join(" / ");
    for (const slot of customSlots) {
      const customLabel = customLabels?.[slot.key];
      if (customLabel) {
        const autoVal = autoFillCustomValue(group, customLabel);
        if (autoVal) data[slot.key] = autoVal;
      }
    }
    return Object.assign(data, edits);
  }

  function countPopulatedFields(col) {
    let count = 0;
    for (const key of sheetDataKeys) {
      if (col && String(col[key] || "").trim()) count++;
    }
    return count;
  }

  function sanitizeText(value) {
    if (value == null) return "";
    return String(value)
      .replace(/[\r\n\t]+/g, " ")
      .replace(/[\u00A0\u2007\u202F]/g, " ")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replaceAll("≤", "<=")
      .replaceAll("≥", ">=")
      .replaceAll("−", "-")
      .replaceAll("μ", "µ")
      .replaceAll("…", "...")
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/Δ(?=[A-Za-z])/g, "delta-")
      .replaceAll("Δ", "delta")
      .replaceAll("₂", "2")
      .replaceAll("₃", "3")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function sheetError(message, meta) {
    const err = new Error(message);
    if (meta) Object.assign(err, meta);
    return err;
  }

  function wrapTwoLines(str, font, size, maxWidth) {
    const words = str.split(" ");
    if (words.length < 2) return null;
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const l1 = words.slice(0, i).join(" ");
      const l2 = words.slice(i).join(" ");
      const wMax = Math.max(font.widthOfTextAtSize(l1, size), font.widthOfTextAtSize(l2, size));
      if (!best || wMax < best.wMax) best = { lines: [l1, l2], wMax };
    }
    return best;
  }

  async function makePdf(identity, columns, lib, options = {}) {
    if (!lib || !lib.PDFDocument) throw sheetError("Biblioteca de PDF não carregada. Recarregue a página.");
    const perPage = 7;
    const allowMultiplePages = Boolean(options.allowMultiplePages);
    const customLabels = options.customLabels || {};
    if (!allowMultiplePages && columns.length > perPage) throw sheetError("Selecione no máximo sete coletas.");
    const doc = await lib.PDFDocument.create();
    doc.setTitle("Exames laboratoriais · M.1-033");
    const { Helvetica, HelveticaBold, HelveticaOblique } = lib.StandardFonts;
    const [regular, bold, italic] = await Promise.all([Helvetica, HelveticaBold, HelveticaOblique].map(f => doc.embedFont(f)));
    const gray = v => lib.rgb(v, v, v);
    const ink = gray(0.12), blue = lib.rgb(.15, .24, .41);
    const pageCount = Math.max(1, Math.ceil(columns.length / perPage));
    const x = 63, y = 146, w = 469, first = 69, rh = 12.65, cw = (w - first) / perPage;

    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      const page = doc.addPage(lib.PageSizes.A4);
      const h = page.getHeight();
      const slice = columns.slice(pageIndex * perPage, (pageIndex + 1) * perPage);
      const colOffset = pageIndex * perPage;
      const rect = (rx, ry, rw, height, color) => page.drawRectangle({ x: rx, y: h - ry - height, width: rw, height, color });
      const line = (lx, ly, xx, yy) => page.drawLine({ start: { x: lx, y: h - ly }, end: { x: xx, y: h - yy }, thickness: .52, color: gray(.25) });
      const text = (str, tx, ty, size, font = regular, color = ink) =>
        page.drawText(str, { x: tx, y: h - ty, size, font, color });

      function field(value, fx, fy, width, size, centered, label, meta = {}) {
        if (!value) return;
        const str = sanitizeText(value);
        if (!str) return;
        const where = meta.colLabel ? `${label} (${meta.colLabel})` : label;
        let length;
        try { length = italic.widthOfTextAtSize(str, size); }
        catch { throw sheetError("Caractere incompatível na ficha em " + where + ". Revise o texto.", meta); }
        if (meta.allowWrap && length > width) {
          const wrapped = wrapTwoLines(str, italic, 9.2, width);
          if (wrapped) {
            const fit2 = Math.min(1, width / wrapped.wMax);
            if (9.2 * fit2 >= 5) {
              const finalSize = 9.2 * fit2;
              text(wrapped.lines[0], fx, fy - 3.2, finalSize, italic, blue);
              text(wrapped.lines[1], fx, fy + 6.4, finalSize, italic, blue);
              return;
            }
          }
        }
        const fit = Math.min(1, width / length);
        if (size * fit < 5) throw sheetError("Texto longo demais em " + where + ". Abrevie o campo na revisão.", meta);
        text(str, fx + (centered ? (width - length * fit) / 2 : 0), fy, size * fit, italic, blue);
      }

      function drawCustomRowLabel(rawLabel, top, key) {
        if (rawLabel == null) return "";
        const str = sanitizeText(rawLabel);
        if (!str) return "";
        const maxW = first - 8;
        let length;
        try { length = regular.widthOfTextAtSize(str, 7.6); }
        catch { throw sheetError("Caractere incompatível no rótulo da linha livre (" + str + ").", { fieldKey: "label:" + key, columnIndex: -1 }); }
        const fit = Math.min(1, maxW / length);
        if (7.6 * fit < 5) {
          throw sheetError("Rótulo longo demais na linha livre (" + str + "). Abrevie o nome da linha.", { fieldKey: "label:" + key, columnIndex: -1 });
        }
        text(str, x + 4, top + 9.15, 7.6 * fit, regular, ink);
        return str;
      }

      let titleX = x;
      for (const ch of "HOSPITAL DAS CLÍNICAS") {
        text(ch, titleX, 64, 15);
        titleX += regular.widthOfTextAtSize(ch, 15) + 1.85;
      }
      text("Faculdade de Medicina da Universidade de São Paulo", x, 80, 10.6);
      rect(x, 92, 271, 32, gray(.644));
      const title = "EXAMES LABORATORIAIS";
      text(title, x + (271 - bold.widthOfTextAtSize(title, 13.1)) / 2, 113, 13.1, bold);
      // Caixa de identificação com cantos suavemente arredondados, fiel ao M.1-033.
      page.drawSvgPath("M 4 0 H 188 Q 192 0 192 4 V 67 Q 192 71 188 71 H 4 Q 0 71 0 67 V 4 Q 0 0 4 0 Z",
        { x: 340, y: h - 54, borderColor: ink, borderWidth: .65 });
      for (const [label, key, yy, allowWrap] of [["Nome", "name", 73, true], ["RG:", "rg", 94, false], ["Clínica:", "clinic", 119, false]]) {
        text(label, 344, yy, 9.4);
        field(identity?.[key], 380, yy, 148, 10, false, label.replace(/:$/, ""), { fieldKey: key, columnIndex: -1, allowWrap });
      }
      rect(x - 4, y - 5, w + 8, rh * rows.length + 10, gray(.57));
      rect(x, y, w, rh * rows.length, gray(1));
      rows.forEach(([label, key], i) => {
        const top = y + i * rh;
        if (i >= 2 && i % 2 === 0) rect(x, top, w, rh, gray(.808));
        let displayLabel = label;
        if (customKeySet.has(key)) {
          displayLabel = drawCustomRowLabel(customLabels[key], top, key) || ("Linha livre " + key.slice(6));
        } else if (label && /[₂₃]$/.test(label)) {
          const base = label.slice(0, -1);
          text(base, x + 4, top + 8.9, 7.6);
          text(label.endsWith("₂") ? "2" : "3", x + 4 + regular.widthOfTextAtSize(base, 7.6), top + 10.2, 5.5);
        } else if (label === "γ GT") {
          // Gama em vetor para também imprimir em leitores sem a fonte Symbol.
          page.drawSvgPath("M0 0 Q1.3 -1 2.2 4 Q3.6 1.5 4 0 M2.2 4 Q1 7 1.7 6.5 Q2.5 6 2.2 4",
            { x: x + 4, y: h - top - 5, borderColor: ink, borderWidth: .65 });
          text("GT", x + 10, top + 9.15, 7.6);
        } else if (label) {
          text(label, x + 4, top + 9.15, 7.6, i < 2 ? bold : regular);
        }
        slice.forEach((col, j) => {
          const colLabel = [col.date, col.time].filter(Boolean).join(" ") || ("Coluna " + (colOffset + j + 1));
          field(col[key], x + first + j * cw + 2, top + 9.4, cw - 4, 8.4, true, displayLabel, {
            fieldKey: key,
            columnIndex: colOffset + j,
            colLabel
          });
        });
        line(x, top, x + w, top);
      });
      const bottom = y + rows.length * rh;
      line(x, bottom, x + w, bottom);
      line(x, y, x, bottom);
      for (let j = 0; j <= perPage; j++) line(x + first + j * cw, y, x + first + j * cw, bottom);
      text("M.1-033", x, bottom + 14, 7, bold);
      if (pageCount > 1) {
        const pageLabel = `Folha ${pageIndex + 1}/${pageCount}`;
        text(pageLabel, x + w - regular.widthOfTextAtSize(pageLabel, 7), bottom + 14, 7, regular);
      }
    }
    return doc.save();
  }
  const api = {
    rows,
    customSlots,
    collections,
    splitGroupByGas,
    autoFillCustomValue,
    column,
    makePdf,
    normalizeUnit,
    sanitizeText,
    countPopulatedFields
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LabSheet = api;
})(globalThis);
