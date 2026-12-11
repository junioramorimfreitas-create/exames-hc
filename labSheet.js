// Modelo M.1-033, em pontos tipográficos, com sete colunas de coleta.
(function (root) {
  const rows = [
    ["DATA", "date"], ["HORA", "time"], ["Aparelho", "device"], ["FiO₂", "fio2"], [], [], [], [],
    ["Gaso (A ou V)", "sample"], ["pH", "pH"], ["pO₂", "pO2"], ["pCO₂", "pCO2"],
    ["Saturação", "SO2"], ["HCO₃", "HCO3"], ["BE", "BE"], ["Sódio", "Na"], ["Potássio", "K"],
    ["Uréia", "Ur"], ["Creatinina", "Cr"], ["Clearance", "clearance"], ["Glicemia", "Glic"],
    ["Cálcio", "CaIon"], ["Fósforo", "P"], ["Magnésio", "Mg"], ["Cloro", "Cl"],
    ["Lactato", "Lactato"], ["Amilase", "Amilase"], ["Bilir Dir / Indir", "bili"],
    ["Fost. Alcalina", "FA"], ["γ GT", "GGT"], ["TGO", "AST"], ["TGP", "ALT"],
    ["CPK", "CPK"], ["CKMB", "ckmb"], ["DHL", "LDH"], ["Albumina", "Alb"], ["Hb", "Hb"],
    ["Ht", "Ht"], ["Leucócitos", "Leuco"], ["Bast / Segm", "differential"], ["Eosinófilos", "eos"],
    ["Linfócitos", "lymph"], ["Monócitos", "mono"], [], ["Plaquetas", "Plaq"], ["TC", "tc"],
    ["TP/INR", "coag"], ["TT", "tt"], ["TTPA", "aptt"], []
  ];
  const directKeys = new Set(rows.map(row => row[1]).concat(["BD", "BI", "TP", "INR", "TTPA", "R"]));
  function withUnit(record) {
    if (!record) return "";
    const units = { "mmol/l": "mmol/L", "mg/dl": "mg/dL", "meq/l": "mEq/L" };
    const token = (record.unit || "").trim().split(/\s+/)[0];
    const unit = units[token.toLowerCase()] || token;
    return [record.value, unit].filter(Boolean).join(" ");
  }

  function collections(last, app) {
    if (!last) return [];
    const groups = new Map();
    function group(date, time) {
      const key = (date || "-") + "@@" + (time || "");
      if (!groups.has(key)) groups.set(key, { date, time, labs: {}, gases: [] });
      return groups.get(key);
    }
    const extraLabels = {
      "CKMB": "ckmb", "CK-MB": "ckmb", "CK MB": "ckmb", "TEMPO DE TROMBINA": "tt",
      "TEMPO DE COAGULACAO": "tc", "CLEARANCE DE CREATININA": "clearance",
      "BASTONETES": "bands", "SEGMENTADOS": "segs", "EOSINOFILOS": "eos",
      "LINFOCITOS": "lymph", "MONOCITOS": "mono", "LACTATO": "Lactato"
    };
    for (const ex of last.exams) {
      if (ex.fromGaso) continue;
      const name = ex.normName.trim();
      const section = String(ex.section || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      if (/\b(LIQUOR|LCR|URINA|PLEURAL|ASCITICO|ASCITE|SINOVIAL|PERICARDICO)\b/.test(name+" "+section)) continue;
      const key = extraLabels[name] || app.findExamDefinition(ex)?.abbr;
      if (!key) continue;
      const labs = group(ex.date, ex.time).labs;
      if (!Object.hasOwn(labs, key)) labs[key] = ex;
    }
    for (const gas of last.gasos) group(gas.date, gas.time === "-" ? "" : gas.time).gases.push(gas);
    return app.getAllSortedDates(groups, new Map()).map(key => groups.get(key));
  }

  function column(group, gasIndex, edits = {}) {
    const lab = group.labs;
    const gas = group.gases[gasIndex];
    const data = {};
    for (const key of directKeys) if (lab[key]) data[key] = lab[key].value;
    Object.assign(data, gas?.valores);
    data.date = group.date === "-" ? "" : group.date;
    data.time = group.time;
    data.sample = ({ arterial: "A", venosa: "V" })[gas?.tipo] || "";
    const calcium = lab.CaIon || gas?.calcium;
    data.CaIon = [withUnit(calcium), calcium?.correction].filter(Boolean).join(" ");
    const differentialValue = rec => rec ? [rec.value, rec.unit?.match(/^(%|(?:cel|cél)?\/?(?:mm[³3]|[µμu]L))/i)?.[0]].filter(Boolean).join(" ") : "";
    for (const key of ["eos", "lymph", "mono"]) data[key] = differentialValue(lab[key]);
    if (lab.bands || lab.segs) data.differential = (differentialValue(lab.bands) || "—") + " / " + (differentialValue(lab.segs) || "—");
    data.Lactato = withUnit(lab.Lactato);
    if (gas?.valores.Lactato) data.Lactato = [gas.valores.Lactato, gas.lactateUnit].filter(Boolean).join(" ");
    if (lab.BD || lab.BI) data.bili = (lab.BD?.value || "—") + " / " + (lab.BI?.value || "—");
    data.coag = [lab.TP && ("TP " + withUnit(lab.TP)), lab.INR && ("INR " + lab.INR.value)].filter(Boolean).join(" / ");
    data.aptt = [withUnit(lab.TTPA), lab.R && ("R " + lab.R.value)].filter(Boolean).join(" / ");
    return Object.assign(data, edits);
  }

  async function makePdf(identity, columns, lib) {
    if (columns.length > 7) throw Error("Selecione no máximo sete coletas.");
    const doc = await lib.PDFDocument.create();
    doc.setTitle("Exames laboratoriais · M.1-033");
    const page = doc.addPage(lib.PageSizes.A4);
    const h = page.getHeight();
    const { Helvetica, HelveticaBold, HelveticaOblique } = lib.StandardFonts;
    const [regular, bold, italic] = await Promise.all([Helvetica, HelveticaBold, HelveticaOblique].map(f => doc.embedFont(f)));
    const gray = v => lib.rgb(v, v, v);
    const ink = gray(0.12), blue = lib.rgb(.15, .24, .41);
    const rect = (x, y, w, height, color) => page.drawRectangle({ x, y: h-y-height, width: w, height, color });
    const line = (x, y, xx, yy) => page.drawLine({start:{x,y:h-y},end:{x:xx,y:h-yy},thickness:.52,color:gray(.25)});
    const text = (str, x, y, size, font = regular, color = ink) =>
      page.drawText(str, { x, y:h-y, size, font, color });
    function field(value, x, y, width, size, centered, label) {
      if (!value) return;
      const str = String(value).replace(/[\r\n\t]+/g," ").replaceAll("≤","<=").replaceAll("≥",">=").replaceAll("μ","µ").trim();
      let length;
      try { length = italic.widthOfTextAtSize(str, size); }
      catch { throw Error("Caractere incompatível na ficha em " + label + ". Revise o texto."); }
      const fit = Math.min(1, width / length);
      if (size * fit < 5) throw Error("Texto longo demais em " + label + ". Abrevie o campo na revisão.");
      text(str, x + (centered ? (width-length*fit)/2 : 0), y, size*fit, italic, blue);
    }
    const x=63, y=146, w=469, first=69, rh=12.65, cw=(w-first)/7;
    let titleX=x;
    for (const ch of "HOSPITAL DAS CLÍNICAS") {
      text(ch,titleX,64,15);
      titleX += regular.widthOfTextAtSize(ch,15)+1.85;
    }
    text("Faculdade de Medicina da Universidade de São Paulo",x,80,10.6);
    rect(x,92,271,32,gray(.644));
    const title="EXAMES LABORATORIAIS";
    text(title,x+(271-bold.widthOfTextAtSize(title,13.1))/2,113,13.1,bold);
    page.drawRectangle({x:340,y:h-125,width:192,height:71,borderWidth:.65,borderColor:ink});
    for (const [label,key,yy] of [["Nome","name",73],["RG:","rg",94],["Clínica:","clinic",119]]) {
      text(label,344,yy,9.4);
      field(identity[key],380,yy,148,10,false,label);
    }
    rect(x-4,y-5,w+8,rh*rows.length+10,gray(.57));
    rect(x,y,w,rh*rows.length,gray(1));
    rows.forEach(([label,key],i) => {
      const top=y+i*rh;
      if (i>=2 && i%2===0) rect(x,top,w,rh,gray(.808));
      if (label && /[₂₃]$/.test(label)) {
        const base=label.slice(0,-1);
        text(base,x+4,top+8.9,7.6);
        text(label.endsWith("₂")?"2":"3",x+4+regular.widthOfTextAtSize(base,7.6),top+10.2,5.5);
      } else if (label==="γ GT") {
        // Gama em vetor para também imprimir em leitores sem a fonte Symbol.
        page.drawSvgPath("M0 0 Q1.3 -1 2.2 4 Q3.6 1.5 4 0 M2.2 4 Q1 7 1.7 6.5 Q2.5 6 2.2 4",
          { x:x+4, y:h-top-5, borderColor:ink, borderWidth:.65 });
        text("GT",x+10,top+9.15,7.6);
      } else if (label) text(label,x+4,top+9.15,7.6,i<2?bold:regular);
      columns.forEach((col,j) => field(col[key],x+first+j*cw+2,top+9.4,cw-4,8.4,true,label));
      line(x,top,x+w,top);
    });
    const bottom=y+rows.length*rh;
    line(x,bottom,x+w,bottom);
    line(x,y,x,bottom);
    for (let j=0;j<=7;j++) line(x+first+j*cw,y,x+first+j*cw,bottom);
    text("M.1-033",x,bottom+14,7,bold);
    return doc.save();
  }
  const api = { rows, collections, column, makePdf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LabSheet = api;
})(globalThis);
