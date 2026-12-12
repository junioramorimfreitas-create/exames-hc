// Executar com: node --test labSheetTests.js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const PDFLib = require("./vendor/pdf-lib/pdf-lib.min.js");
const LabSheet = require("./labSheet.js");

function loadExamParserApp() {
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
  const code = fs.readFileSync(path.join(__dirname, "script.js"), "utf8");
  vm.runInNewContext(code, sandbox, { filename: "script.js" });
  return sandbox.window.__EXAMES_APP__;
}

const app = loadExamParserApp();

test("normalizeUnit normaliza unidades válidas e rejeita faixas de referência", () => {
  assert.equal(LabSheet.normalizeUnit("MMOL/L"), "mmol/L");
  assert.equal(LabSheet.normalizeUnit("mg/dl  VR: 70-99"), "mg/dL");
  assert.equal(LabSheet.normalizeUnit("segundos"), "s");
  assert.equal(LabSheet.normalizeUnit("seg."), "s");
  assert.equal(LabSheet.normalizeUnit("minutos"), "min");
  assert.equal(LabSheet.normalizeUnit("1,15 - 1,32"), "");
  assert.equal(LabSheet.normalizeUnit("(VR: 1,15-1,32)"), "");
  assert.equal(LabSheet.normalizeUnit("VR: 10-14"), "");
});

test("sanitizeText converte caracteres Unicode problemáticos para WinAnsi seguro e trata null/undefined", () => {
  assert.equal(LabSheet.sanitizeText(undefined), "");
  assert.equal(LabSheet.sanitizeText(null), "");
  assert.equal(LabSheet.sanitizeText("\u22123,4\u00A0mmol/L"), "-3,4 mmol/L");
  assert.equal(LabSheet.sanitizeText("≤ 1,5\u200B μg/mL"), "<= 1,5 µg/mL");
  assert.equal(LabSheet.sanitizeText("“Amostra”\tO₂…"), '"Amostra" O2...');
  assert.equal(LabSheet.sanitizeText("ΔP"), "delta-P");
});

test("collections extrai exames extras (Smart Split espaço simples), clearance em urina 24h e ignora outros fluidos", () => {
  const raw = [
    "Coletado em: 10/12/2026 07:00",
    "HEMOGLOBINA\t11,2 g/dL",
    "Neutrófilos bastonetes 4 %",
    "Neutrófilos segmentados 68 %",
    "Eosinófilos 2 %",
    "Linfócitos 21 %",
    "Monócitos 5 %",
    "CK-MB massa 3,1 ng/mL",
    "Tempo de trombina 15,2 segundos",
    "Tempo de coagulação 6 minutos",
    "Lactato arterial 1,9 MMOL/L",
    "Glicemia 108 mg/dL",
    "TEMPO DE PROTROMBINA\t13,4 segundos",
    "INR =\t1,14",
    "TEMPO DE TROMBOPLASTINA PARCIAL ATIVADA\t31,8 segundos",
    "R =\t1,06",
    "BILIRRUBINA DIRETA\t0,4 mg/dL",
    "BILIRRUBINA INDIRETA\t0,6 mg/dL",
    "URINA 24 HORAS",
    "CLEARANCE DE CREATININA\t82 mL/min",
    "SODIO\t110 mEq/L",
    "LIQUOR - LCR",
    "GLICOSE\t52 mg/dL",
    "LACTATO\t2,5 mmol/L"
  ].join("\n");

  const last = { exams: app.parseExams(raw), gasos: app.parseGasometrias(raw) };
  const groups = LabSheet.collections(last, app);
  assert.equal(groups.length, 1);

  const col = LabSheet.column(groups[0], -1);
  assert.equal(col.Hb, "11,2");
  assert.equal(col.differential, "4 / 68 %");
  assert.equal(col.eos, "2 %");
  assert.equal(col.lymph, "21 %");
  assert.equal(col.mono, "5 %");
  assert.equal(col.ckmb, "3,1");
  assert.equal(col.tt, "15,2");
  assert.equal(col.tc, "6");
  assert.equal(col.Lactato, "1,9 mmol/L");
  assert.equal(col.Glic, "108");
  assert.equal(col.coag, "13,4 s / 1,14");
  assert.equal(col.aptt, "31,8 s / R 1,06");
  assert.equal(col.bili, "0,4 / 0,6");
  assert.equal(col.clearance, "82");
  // Sódio urinário não deve entrar no sódio sérico
  assert.equal(col.Na, undefined);
  assert.ok(LabSheet.countPopulatedFields(col) >= 13);
});

test("column normaliza unidade de lactato da gasometria e preserva cálcio iônico com correção", () => {
  const raw = [
    "Coletado em: 11/12/2026 08:15",
    "GASOMETRIA ARTERIAL",
    "pH 7,38",
    "BE −2,4",
    "Ca2+ (pH 7,4) 1,16 mmol/L  1,15 - 1,32",
    "Lactato 2,3 MMOL/L",
    "GASOMETRIA VENOSA",
    "pH 7,32",
    "Ca2+ 1,12 mmol/L"
  ].join("\n");

  const last = { exams: app.parseExams(raw), gasos: app.parseGasometrias(raw) };
  const groups = LabSheet.collections(last, app);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].gases.length, 2);

  const art = LabSheet.column(groups[0], 0);
  assert.equal(art.sample, "A");
  assert.equal(art.CaIon, "1,16 mmol/L (PH 7,4)");
  assert.equal(art.Lactato, "2,3 mmol/L");

  const ven = LabSheet.column(groups[0], 1);
  assert.equal(ven.sample, "V");
  assert.equal(ven.CaIon, "1,12 mmol/L");
});

test("column compacta diferencial em cel/mm³ e gera PDF válido para TP/INR, Bast/Segm, BE com menos Unicode e Nome longo", async () => {
  const group = {
    date: "12/12/2026",
    time: "07:00",
    labs: {
      TP: { value: "13,2", unit: "segundos" },
      INR: { value: "1,12", unit: "" },
      TTPA: { value: "31,4", unit: "segundos" },
      R: { value: "1,05", unit: "" },
      bands: { value: "0,24", unit: "cel/mm³" },
      segs: { value: "5,40", unit: "cel/mm³" },
      CaIon: { value: "1,18", unit: "1,15 - 1,32" },
      BD: { value: "1,2", unit: "mg/dL" }
    },
    gases: []
  };

  const col = LabSheet.column(group, -1, { BE: "\u22123,4" });
  assert.equal(col.coag, "13,2 s / 1,12");
  assert.equal(col.aptt, "31,4 s / R 1,05");
  assert.equal(col.differential, "0,24 / 5,40 cel/mm³");
  assert.equal(col.CaIon, "1,18");
  assert.equal(col.bili, "1,2 / —");

  const bytes = await LabSheet.makePdf(
    {
      name: "Maria Aparecida da Conceição Ferreira dos Santos Oliveira Pereira de Albuquerque",
      rg: "12345678A",
      clinic: "UTI Clínica Médica"
    },
    [col],
    PDFLib
  );
  assert.ok(bytes instanceof Uint8Array && bytes.length > 1000);
  const loaded = await PDFLib.PDFDocument.load(bytes);
  assert.equal(loaded.getPageCount(), 1);
});

test("makePdf retorna erro contextualizado com metadados de campo/coluna e valida biblioteca ausente", async () => {
  await assert.rejects(
    () => LabSheet.makePdf({}, [], null),
    /Biblioteca de PDF não carregada/
  );

  await assert.rejects(
    () => LabSheet.makePdf({}, Array.from({ length: 8 }, () => ({})), PDFLib),
    /máximo sete coletas/
  );

  await assert.rejects(
    () => LabSheet.makePdf({}, [{ date: "05/12/2026", time: "07:15", coag: "A".repeat(45) }], PDFLib),
    err => {
      assert.match(err.message, /TP\/INR \(05\/12\/2026 07:15\)/);
      assert.equal(err.fieldKey, "coag");
      assert.equal(err.columnIndex, 0);
      return true;
    }
  );

  await assert.rejects(
    () => LabSheet.makePdf({ name: "Paciente \u{1F600}" }, [], PDFLib),
    err => {
      assert.match(err.message, /Caractere incompatível.*Nome/);
      assert.equal(err.fieldKey, "name");
      assert.equal(err.columnIndex, -1);
      return true;
    }
  );
});

test("makePdf suporta múltiplas páginas (7 coletas por folha) e preserva índice global de erro na página 2", async () => {
  const cols = Array.from({ length: 10 }, (_, i) => ({
    date: `${String(i + 1).padStart(2, "0")}/12/2026`,
    time: "07:00",
    Hb: String(10 + i)
  }));
  const bytes = await LabSheet.makePdf(
    { name: "Paciente Internação Longa", rg: "998877", clinic: "UTI" },
    cols,
    PDFLib,
    { allowMultiplePages: true }
  );
  const loaded = await PDFLib.PDFDocument.load(bytes);
  assert.equal(loaded.getPageCount(), 2);

  // Erro na 9ª coluna (índice 8, página 2) deve apontar columnIndex = 8
  const badCols = cols.map((c, idx) => (idx === 8 ? { ...c, coag: "X".repeat(45) } : c));
  await assert.rejects(
    () => LabSheet.makePdf({}, badCols, PDFLib, { allowMultiplePages: true }),
    err => {
      assert.equal(err.columnIndex, 8);
      assert.equal(err.fieldKey, "coag");
      assert.match(err.message, /09\/12\/2026 07:00/);
      return true;
    }
  );
});

test("linhas livres (custom1..custom6) autopreenchem PCR/D-dímero, aceitam rótulos de ventilação e validam tamanho do rótulo", async () => {
  const raw = [
    "Coletado em: 12/12/2026 07:30",
    "HEMOGLOBINA\t11,0 g/dL",
    "PROTEINA C REATIVA\t84,5 mg/L",
    "DOSAGEM DO DIMERO-D QUANTITATIVO\t1.450 ng/mL"
  ].join("\n");
  const last = { exams: app.parseExams(raw), gasos: app.parseGasometrias(raw) };
  const groups = LabSheet.collections(last, app);
  assert.equal(groups.length, 1);

  const customLabels = {
    custom1: "Modo",
    custom2: "PEEP",
    custom5: "PCR",
    custom6: "D-dímero"
  };
  const col = LabSheet.column(groups[0], -1, { custom1: "PCV", custom2: "10" }, customLabels);
  assert.equal(col.custom1, "PCV");
  assert.equal(col.custom2, "10");
  assert.equal(col.custom5, "84,5");
  assert.equal(col.custom6, "1.450");

  const bytes = await LabSheet.makePdf({ name: "Paciente UTI" }, [col], PDFLib, { customLabels });
  const loaded = await PDFLib.PDFDocument.load(bytes);
  assert.equal(loaded.getPageCount(), 1);

  // Garante que linhas livres sem rótulo não desenham "undefined" em nenhum stream do PDF
  const zlib = require("node:zlib");
  const blankBytes = await LabSheet.makePdf({}, [], PDFLib);
  const blankPdf = await PDFLib.PDFDocument.load(blankBytes);
  const undefinedHex = Buffer.from("undefined", "latin1").toString("hex");
  let streamsChecked = 0;
  for (const [, obj] of blankPdf.context.enumerateIndirectObjects()) {
    if (!obj || !obj.contents) continue;
    streamsChecked++;
    let decoded;
    try { decoded = zlib.inflateSync(Buffer.from(obj.contents)).toString("latin1"); }
    catch { decoded = Buffer.from(obj.contents).toString("latin1"); }
    assert.equal(decoded.toLowerCase().includes("undefined"), false);
    assert.equal(decoded.toLowerCase().includes(undefinedHex), false);
  }
  assert.ok(streamsChecked > 0);

  await assert.rejects(
    () => LabSheet.makePdf({}, [col], PDFLib, { customLabels: { custom1: "Rótulo excessivamente longo para a primeira coluna" } }),
    err => {
      assert.equal(err.fieldKey, "label:custom1");
      assert.equal(err.columnIndex, -1);
      return true;
    }
  );
});

test("splitGroupByGas separa gasometria arterial e venosa no mesmo horário sem duplicar exames séricos", () => {
  const raw = [
    "Coletado em: 12/12/2026 08:00",
    "HEMOGLOBINA\t10,8 g/dL",
    "GASOMETRIA ARTERIAL",
    "pH 7,41",
    "pO2 92",
    "Ca2+ 1,15 mmol/L",
    "GASOMETRIA VENOSA",
    "pH 7,34",
    "SO2 68",
    "Ca2+ 1,13 mmol/L"
  ].join("\n");
  const last = { exams: app.parseExams(raw), gasos: app.parseGasometrias(raw) };
  const groups = LabSheet.collections(last, app);
  assert.equal(groups.length, 1);

  const split = LabSheet.splitGroupByGas(groups[0]);
  assert.equal(split.length, 2);
  assert.equal(split[0].gasTag, "Gaso A");
  assert.equal(split[1].gasTag, "Gaso V");

  const colArt = LabSheet.column(split[0], 0);
  const colVen = LabSheet.column(split[1], 0);
  assert.equal(colArt.Hb, "10,8");
  assert.equal(colArt.sample, "A");
  assert.equal(colArt.pH, "7,41");
  assert.equal(colArt.CaIon, "1,15 mmol/L");

  assert.equal(colVen.Hb, undefined);
  assert.equal(colVen.sample, "V");
  assert.equal(colVen.pH, "7,34");
  assert.equal(colVen.SO2, "68");
  assert.equal(colVen.CaIon, "1,13 mmol/L");

  // Omitir gasometria (-1) mantém apenas exames séricos
  const colNoGas = LabSheet.column(groups[0], -1);
  assert.equal(colNoGas.Hb, "10,8");
  assert.equal(colNoGas.sample, "");
  assert.equal(colNoGas.pH, undefined);
});
