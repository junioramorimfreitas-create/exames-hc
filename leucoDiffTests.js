// Executar com: node --test leucoDiffTests.js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadExamesModules() {
  const noopEl = () => {
    const el = {
      value: "",
      textContent: "",
      innerHTML: "",
      disabled: false,
      checked: false,
      hidden: false,
      style: {},
      dataset: {},
      children: [],
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener() {},
      removeEventListener() {},
      setAttribute() {},
      getAttribute() { return ""; },
      removeAttribute() {},
      querySelector() { return noopEl(); },
      querySelectorAll() { return []; },
      appendChild(c) { el.children.push(c); return c; },
      append(...args) { el.children.push(...args); },
      replaceChildren() { el.children = []; },
      focus() {},
      scrollIntoView() {}
    };
    return el;
  };
  const elements = new Map();
  const getEl = id => {
    if (!elements.has(id)) elements.set(id, noopEl());
    return elements.get(id);
  };
  const sandbox = {
    console,
    Date,
    Math,
    RegExp,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Promise,
    Error,
    window: {
      __EXAMES_APP__: {},
      location: { hash: "" },
      addEventListener() {},
      matchMedia: () => ({ matches: false, addEventListener() {} }),
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} }
    },
    document: {
      body: noopEl(),
      documentElement: noopEl(),
      getElementById: getEl,
      querySelector: () => noopEl(),
      querySelectorAll: () => [],
      addEventListener() {},
      createElement: noopEl
    },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { clipboard: { writeText: async () => {} } },
    setTimeout,
    clearTimeout
  };
  sandbox.globalThis = sandbox;

  for (const file of ["script.js", "tableExport.js", "chartManager.js"]) {
    const code = fs.readFileSync(path.join(__dirname, file), "utf8");
    vm.runInNewContext(code, sandbox, { filename: file });
  }
  return sandbox.window.__EXAMES_APP__;
}

const app = loadExamesModules();
const plain = v => JSON.parse(JSON.stringify(v));

test("formata padrão absoluto Leuco XX (Seg X / Lin X / Eo X / Mo X) em Linha Única e Categorias, com fallback para % quando só há %", () => {
  const rawAbs = [
    "Coletado em: 15/12/2026 07:00",
    "HEMOGRAMA COMPLETO - SANGUE - ,",
    "HEMOGLOBINA\t12,1 g/dL",
    "LEUCOCITOS\t8.540 /mm³",
    "NEUTROFILOS SEGMENTADOS\t5.800 /mm³",
    "LINFOCITOS\t1.790 /mm³",
    "EOSINOFILOS\t170 /mm³",
    "MONOCITOS\t430 /mm³",
    "PLAQUETAS\t245 mil/mm³"
  ].join("\n");

  const examsAbs = app.parseExams(rawAbs);
  const selected = ["Hb", "Leuco", "LeucoDiff", "Plaq"];

  const linesAbs = app.generateLinesPerDate(examsAbs, selected, new Map());
  assert.equal(linesAbs.length, 1);
  assert.equal(
    linesAbs[0],
    "(15/12/26) Hb 12,1 | Leuco 8.540 (Seg 5.800 / Lin 1.790 / Eo 170 / Mo 430) | Plaq 245"
  );

  const catTextAbs = app.generateTextByCategories(examsAbs, selected, new Map());
  assert.equal(
    catTextAbs,
    "(15/12/26)\n- Hemograma: Hb 12,1 | Leuco 8.540 (Seg 5.800 / Lin 1.790 / Eo 170 / Mo 430) | Plaq 245"
  );

  // Fallback para % quando o laudo só traz percentual
  const rawPctOnly = [
    "Coletado em: 16/12/2026 07:00",
    "LEUCOCITOS\t8,54 mil/mm³",
    "NEUTROFILOS SEGMENTADOS\t68 %",
    "LINFOCITOS\t21 %",
    "EOSINOFILOS\t2 %",
    "MONOCITOS\t5 %"
  ].join("\n");
  const linesPct = app.generateLinesPerDate(app.parseExams(rawPctOnly), ["Leuco", "LeucoDiff"], new Map());
  assert.equal(linesPct[0], "(16/12/26) Leuco 8,54 (Seg 68% / Lin 21% / Eo 2% / Mo 5%)");
});

test("prefere absoluto em linhas com % e absoluto (tabulado, espaço simples, 10^3/µL, K/uL e absoluto antes de %)", () => {
  const raw = [
    "Coletado em: 15/12/2026 08:00",
    "LEUCOCITOS\t10,20\tmil/mm³\t4,0 - 11,0",
    "Neutrófilos segmentados\t72,4 %\t7,38 10^3/µL\t40 - 70 %\t1,6 - 7,0 10^3/µL",
    "Linfócitos 18,0 % 1,84 K/uL 20 - 50 % 0,9 - 3,4 K/uL",
    "Eosinófilos 0,20 2,0 % 0,05 - 0,50",
    "Monócitos\t7,6%\t0,78\t2 - 10%"
  ].join("\n");

  const exams = app.parseExams(raw);
  const lines = app.generateLinesPerDate(exams, ["Leuco", "LeucoDiff"], new Map());
  assert.equal(
    lines[0],
    "(15/12/26) Leuco 10,20 (Seg 7,38 / Lin 1,84 / Eo 0,20 / Mo 0,78)"
  );
});

test("consolida % e absoluto quando vêm em linhas separadas (em qualquer ordem) e prioriza absoluto", () => {
  const raw = [
    "Coletado em: 15/12/2026 09:00",
    "LEUCOCITOS\t9,10 mil/mm³",
    "Neutrófilos (Absoluto)\t6,18 mil/mm³",
    "Neutrófilos (%)\t67,9 %",
    "Linfócitos\t22,1 %",
    "Linfócitos (Absoluto)\t2,01 mil/mm³",
    "Eosinófilos relativos:\t3,0 %",
    "Eosinófilos absolutos:\t0,27 mil/mm³",
    "Monócitos (%)\t7 %",
    "Monócitos (Absoluto)\t0,64"
  ].join("\n");

  const exams = app.parseExams(raw);
  const lines = app.generateLinesPerDate(exams, ["Leuco", "LeucoDiff"], new Map());
  assert.equal(
    lines[0],
    "(15/12/26) Leuco 9,10 (Seg 6,18 / Lin 2,01 / Eo 0,27 / Mo 0,64)"
  );
});

test("usa Neutrófilos como fallback para Seg e prioriza Segmentados quando ambos estão presentes", () => {
  const rawAutoOnly = [
    "Coletado em: 15/12/2026 07:00",
    "LEUCOCITOS\t7,40",
    "Neutrófilos\t64 %",
    "Linfócitos\t26 %",
    "Eosinófilos\t3 %",
    "Monócitos\t7 %"
  ].join("\n");

  const linesAuto = app.generateLinesPerDate(app.parseExams(rawAutoOnly), ["Leuco", "LeucoDiff"], new Map());
  assert.equal(linesAuto[0], "(15/12/26) Leuco 7,40 (Seg 64% / Lin 26% / Eo 3% / Mo 7%)");

  const rawBoth = [
    "Coletado em: 15/12/2026 07:30",
    "LEUCOCITOS\t14,20",
    "Neutrófilos\t80 %",
    "Bastonetes\t8 %",
    "Segmentados\t72 %",
    "Linfócitos\t12 %",
    "Eosinófilos\t1 %",
    "Monócitos\t7 %"
  ].join("\n");

  const linesBoth = app.generateLinesPerDate(app.parseExams(rawBoth), ["Leuco", "LeucoDiff"], new Map());
  assert.equal(linesBoth[0], "(15/12/26) Leuco 14,20 (Bast 8% / Seg 72% / Lin 12% / Eo 1% / Mo 7%)");
});

test("separa todos os diferenciais extras não-zero em valor absoluto e omite diferenciais extras zerados", () => {
  const rawWithExtras = [
    "Coletado em: 15/12/2026 10:00",
    "LEUCOCITOS\t28,50 mil/mm³",
    "Blastos\t3 %\t0,86 mil/mm³",
    "Promielócitos\t1 %\t0,29 mil/mm³",
    "Mielócitos\t2 %\t0,57 mil/mm³",
    "Metamielócitos\t4 %\t1,14 mil/mm³",
    "Bastonetes\t6 %\t1,71 mil/mm³",
    "Segmentados\t52 %\t14,82 mil/mm³",
    "Linfócitos\t20 %\t5,70 mil/mm³",
    "Linfócitos atípicos\t3 %\t0,86 mil/mm³",
    "Eosinófilos\t2 %\t0,57 mil/mm³",
    "Monócitos\t5 %\t1,43 mil/mm³",
    "Basófilos\t1 %\t0,29 mil/mm³",
    "Plasmócitos\t1 %\t0,29 mil/mm³"
  ].join("\n");

  const linesExtras = app.generateLinesPerDate(app.parseExams(rawWithExtras), ["Leuco", "LeucoDiff"], new Map());
  assert.equal(
    linesExtras[0],
    "(15/12/26) Leuco 28,50 (Blastos 0,86 / Promielo 0,29 / Mielo 0,57 / Meta 1,14 / Bast 1,71 / Seg 14,82 / Lin 5,70 / LinfAtip 0,86 / Eo 0,57 / Mo 1,43 / Baso 0,29 / Plasm 0,29)"
  );

  const rawNormalZeros = [
    "Coletado em: 16/12/2026 10:00",
    "LEUCOCITOS\t6,80 mil/mm³",
    "Blastos\t0 %\t0,00 mil/mm³",
    "Bastonetes\t0,0 %\t0,00 mil/mm³",
    "Segmentados\t60 %\t4,08 mil/mm³",
    "Linfócitos\t32 %\t2,18 mil/mm³",
    "Eosinófilos\t0 %\t0,00 mil/mm³",
    "Monócitos\t8 %\t0,54 mil/mm³",
    "Basófilos\t0 %\t0,00 mil/mm³"
  ].join("\n");

  const linesNormal = app.generateLinesPerDate(app.parseExams(rawNormalZeros), ["Leuco", "LeucoDiff"], new Map());
  assert.equal(
    linesNormal[0],
    "(16/12/26) Leuco 6,80 (Seg 4,08 / Lin 2,18 / Eo 0,00 / Mo 0,54)"
  );
});

test("lida com diferencial parcial, ausência de diferencial, filtro desmarcado e Leuco ausente", () => {
  const rawPartial = [
    "Coletado em: 15/12/2026 07:00",
    "LEUCOCITOS\t9,00",
    "Segmentados\t70 %",
    "Linfócitos\t20 %",
    "Coletado em: 16/12/2026 07:00",
    "LEUCOCITOS\t8,10"
  ].join("\n");

  const exams = app.parseExams(rawPartial);
  const lines = app.generateLinesPerDate(exams, ["Leuco", "LeucoDiff"], new Map());
  assert.deepEqual(plain(lines), [
    "(15/12/26) Leuco 9,00 (Seg 70% / Lin 20%)",
    "(16/12/26) Leuco 8,10"
  ]);

  // Filtro Diferencial desmarcado
  const linesNoDiff = app.generateLinesPerDate(exams, ["Leuco"], new Map());
  assert.deepEqual(plain(linesNoDiff), [
    "(15/12/26) Leuco 9,00",
    "(16/12/26) Leuco 8,10"
  ]);

  // Diferencial marcado sem Leuco selecionado
  const linesOnlyDiff = app.generateLinesPerDate(exams, ["LeucoDiff"], new Map());
  assert.deepEqual(plain(linesOnlyDiff), [
    "(15/12/26) Dif. Leuco: Seg 70% / Lin 20%"
  ]);

  const catOnlyDiff = app.generateTextByCategories(exams, ["LeucoDiff"], new Map());
  assert.equal(catOnlyDiff, "(15/12/26)\n- Hemograma: Dif. Leuco: Seg 70% / Lin 20%");
});

test("mantém isolamento estrito contra Líquor, fluidos cavitários, Urina 1, CD4/CD8 e Eritroblastos", () => {
  const raw = [
    "Coletado em: 15/12/2026 07:00",
    "HEMOGRAMA COMPLETO - SANGUE - ,",
    "LEUCOCITOS\t8,00",
    "Eritroblastos\t2 %",
    "Segmentados\t65 %",
    "Linfócitos\t25 %",
    "Linfócitos T CD4\t12 %\t180 células/mm³",
    "Linfócitos T CD8\t40 %\t600 células/mm³",
    "Eosinófilos\t3 %",
    "Monócitos\t7 %",
    "LIQUOR - LCR",
    "CELULAS\t120",
    "NEUTROFILOS\t10 %",
    "LINFOCITOS\t80 %",
    "MONOCITOS\t10 %",
    "EOSINOFILOS\t5 %",
    "LIQUIDO PLEURAL",
    "TOTAL DE CELULAS NUCLEADAS\t1500",
    "NEUTROFILOS\t85 %",
    "LINFOCITOS\t10 %",
    "MONOCITOS\t5 %",
    "URINA TIPO 1",
    "LEUCOCITOS\t50.000"
  ].join("\n");

  const exams = app.parseExams(raw);
  const selected = ["Leuco", "LeucoDiff", "CD4", "CD8", "Cel", "PMN", "LMN", "Pleural_Cel", "Pleural_PMN", "Pleural_LMN", "U1_Leuco"];
  const lines = app.generateLinesPerDate(exams, selected, new Map());

  assert.match(lines[0], /Leuco 8,00 \(Seg 65% \/ Lin 25% \/ Eo 3% \/ Mo 7%\)/);
  assert.doesNotMatch(lines[0], /Blastos/);
  assert.match(lines[0], /CD4 180/);
  assert.match(lines[0], /CD8 600/);
  assert.match(lines[0], /LCR: Cel 120 \(90% LMN \/ 10% PMN\)/);
  assert.equal(lines[1], "(15/12/26) U1: Leuco 50.000");
  assert.equal(lines[2], "(15/12/26) Líq. Pleural: Cel 1500 (PMN 85% | LMN 15%)");
});

test("tableExport gera linhas separadas abaixo de Leuco com valores absolutos e inclui extras apenas quando não-zero", () => {
  const raw = [
    "Coletado em: 15/12/2026 07:00",
    "LEUCOCITOS\t11,20 mil/mm³",
    "Bastonetes\t5 %\t0,56 mil/mm³",
    "Segmentados\t67 %\t7,50 mil/mm³",
    "Linfócitos\t20 %\t2,24 mil/mm³",
    "Eosinófilos\t2 %\t0,22 mil/mm³",
    "Monócitos\t6 %\t0,67 mil/mm³",
    "Basófilos\t0 %\t0,00 mil/mm³",
    "Coletado em: 16/12/2026 07:00",
    "LEUCOCITOS\t8,40 mil/mm³",
    "Bastonetes\t0 %\t0,00 mil/mm³",
    "Segmentados\t64 %\t5,38 mil/mm³",
    "Linfócitos\t28 %\t2,35 mil/mm³",
    "Eosinófilos\t3 %\t0,25 mil/mm³",
    "Monócitos\t5 %\t0,42 mil/mm³",
    "Basófilos\t0 %\t0,00 mil/mm³"
  ].join("\n");

  app.getSelectedAbbrs = () => ["Leuco", "LeucoDiff", "Plaq"];
  const { aoa } = app.buildTableAOA(raw);
  const rowLabels = aoa.slice(1).map(r => r[0]);
  assert.deepEqual(plain(rowLabels), ["Leuco", "Bast", "Seg", "Lin", "Eo", "Mo", "Plaq"]);

  const byLabel = Object.fromEntries(aoa.slice(1).map(r => [r[0], r.slice(1)]));
  assert.deepEqual(plain(byLabel.Leuco), ["11,20", "8,40"]);
  assert.deepEqual(plain(byLabel.Bast), ["0,56", "0,00"]);
  assert.deepEqual(plain(byLabel.Seg), ["7,50", "5,38"]);
  assert.deepEqual(plain(byLabel.Lin), ["2,24", "2,35"]);
  assert.deepEqual(plain(byLabel.Eo), ["0,22", "0,25"]);
  assert.deepEqual(plain(byLabel.Mo), ["0,67", "0,42"]);
});

test("chartManager expõe subconjuntos numéricos do diferencial em valores absolutos quando LeucoDiff está ativo", () => {
  const raw = [
    "Coletado em: 15/12/2026 07:00",
    "LEUCOCITOS\t11,20 mil/mm³",
    "Bastonetes\t5 %\t0,56 mil/mm³",
    "Segmentados\t67 %\t7,50 mil/mm³",
    "Linfócitos\t20 %\t2,24 mil/mm³",
    "Eosinófilos\t2 %\t0,22 mil/mm³",
    "Monócitos\t6 %\t0,67 mil/mm³",
    "Basófilos\t0 %\t0,00 mil/mm³"
  ].join("\n");

  const exams = app.parseExams(raw);
  const selected = ["Leuco", "LeucoDiff"];
  const dateMap = app.buildDateMap(exams, selected);
  const available = app.getAvailableNumericExams(exams, dateMap, selected, new Map());

  assert.deepEqual(plain(available), ["Leuco", "Bast", "Seg", "Lin", "Eo", "Mo"]);
  assert.equal(app.extractNumericValue("7,50"), 7.5);
});
