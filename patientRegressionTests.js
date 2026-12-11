// Executar com node --test patientRegressionTests.js.
// O teste de interface requer Playwright e Chromium (ou BROWSER_PATH).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const { parseNumber } = require("./clinicalUtils.js");

test("números decimais e agrupamento brasileiro são consumidos por inteiro", () => {
  for (const value of ["12abc", "1.0.00,5", "1 2", Infinity, "1,2,3", "", null]) {
    assert.ok(Number.isNaN(parseNumber(value)), String(value));
  }
  for (const [text, expected] of [["1.000,5", 1000.5], ["1.234", 1.234], ["0,05", 0.05], ["-0.5", -0.5]]) {
    assert.equal(parseNumber(text), expected);
  }
});

test("formulários, curvas, exportação e troca de paciente", async () => {
  const { chromium } = require("playwright");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    // Exercita o ciclo de vida dos gráficos sem buscar bibliotecas externas.
    await page.route(/^https?:/, route => route.abort());
    await page.addInitScript(() => {
      window.activeCharts = new Set();
      window.Chart = class {
        constructor(ctx) {
          this.id = (ctx.canvas || ctx).id;
          activeCharts.add(this.id);
        }
        destroy() { activeCharts.delete(this.id); }
        resize() {}
      };
    });
    await page.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    await page.locator("#btnAcceptDisclaimer").click();
    const click = id => page.locator("#" + id).evaluate(el => el.click());
    const set = (id, text) => page.locator("#" + id).evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, text);
    for (const [stem, label, number] of [["glycemia", "Glycemia", "140"], ["temperature", "Temperature", "38,2"]]) {
      for (const [date, valid] of [["29/02/2024 08:00", true], ["31/02/2024 08:00", false],
        ["29/02/2023 08:00", false], ["01/03/2024 24:15", false]]) {
        await set(stem + "Input", date + " " + number);
        await click("btnGenerate" + label);
        const state = await page.evaluate(({stem, label}) => ({
          plotted: activeCharts.has(stem + "Chart"),
          count: window.__EXAMES_APP__["last" + label + "Readings"]?.length || 0
        }), {stem, label});
        assert.deepEqual(state, { plotted: valid, count: Number(valid) }, stem + " " + date);
      }
    }

    await set("glycemiaInput", "01/03/2024 10:15 125");
    await click("btnGenerateGlycemia");
    await set("glycemiaInput", "");
    assert.equal(await page.locator("#glycemiaOutput").inputValue(), "");
    assert.equal(await page.evaluate(() => activeCharts.has("glycemiaChart")), false);

    await set("rawInput", "Coletado em: 20/10/2026 08:30\nHEMOGLOBINA\t12,3 g/dL");
    const inputWidth = await page.locator(".exam-source").boundingBox();
    const resultWidth = await page.locator(".exam-result").boundingBox();
    assert.ok(resultWidth.width > inputWidth.width);
    await page.getByRole("tab", { name: "Tabela", exact: true }).click();
    assert.ok(await page.locator("#examsTablePanel").isVisible());
    await page.keyboard.press("ArrowRight");
    assert.ok(await page.locator("#examTrend").isVisible());
    assert.ok(await page.locator("#chartExamSelector").isVisible());
    await page.locator("#expandExamResult").click();
    assert.equal(await page.locator(".exam-source").isVisible(), false);
    await page.locator("#expandExamResult").click();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.locator("#rawInput").evaluate(el => el.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" })));
    assert.equal(await page.locator("#rawInput").isVisible(), false);
    assert.ok(await page.locator("#examSummary").isVisible());
    await page.getByRole("button", { name: "Ver laudo", exact: true }).click();
    assert.ok(await page.locator("#rawInput").isVisible());
    for (const tab of ["Resumo", "Tabela", "Tendência"]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "Rolagem horizontal em " + tab);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("tab", { name: "Tabela", exact: true }).click();
    assert.match(await page.locator("#tableContainer").innerText(), /12,3/);
    const labInput = [
      "Coletado em: 05/12/2026 07:15", "Cálcio total\t9,5 mg/dL", "Cálcio iônico\t1,18 mmol/L", "HEMOGLOBINA\t12,3 g/dL",
      "Coletado em: 06/12/2026 07:30", "Cálcio total\t9,8 mg/dL",
      "Coletado em: 07/12/2026 07:10", "GASOMETRIA ARTERIAL", "pH 7,40", "Ca2+ 1,14 mmol/L",
      "GASOMETRIA VENOSA", "pH 7,36", "Ca++ 1,11 mmol/L"
    ].join("\n");
    await set("rawInput", labInput);
    await page.locator("#openLabSheet").click();
    const columns = page.locator(".sheet-collection");
    assert.equal(await columns.count(), 3);
    const field = (i, label) => columns.nth(i).getByLabel(label, { exact: true });
    const ca = "Cálcio iônico (com unidade)";
    assert.equal(await field(0, ca).inputValue(), "1,18 mmol/L");
    assert.equal(await field(1, ca).inputValue(), "");
    await page.locator("#previewLabSheet").click();
    assert.match(await page.locator("#sheetMessage").innerText(), /Escolha a amostra/);
    await columns.nth(2).locator("select").selectOption("1");
    assert.equal(await field(2, ca).inputValue(), "1,11 mmol/L");
    assert.equal(await field(2, "pH").inputValue(), "7,36");
    await page.locator("#sheetName").fill("Paciente fictício");
    await page.locator("#previewLabSheet").click();
    await page.locator("#downloadLabSheet").waitFor({ state: "visible" });
    const href = await page.locator("#downloadLabSheet").getAttribute("href");
    assert.equal(await page.locator("#sheetPreview").getAttribute("src"), href);
    const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#downloadLabSheet").click()]);
    assert.equal(file.suggestedFilename(), "exames-laboratoriais-HC.pdf");
    if (process.env.SHEET_TEST_PDF) await file.saveAs(process.env.SHEET_TEST_PDF);
    await page.locator("#sheetRG").fill("123");
    assert.ok(await page.locator("#downloadLabSheet").isHidden());
    await page.locator("#closeLabSheet").click();
    await set("rawInput", Array.from({length: 8}, (_, i) => "Coletado em: 0" + (i+1) + "/12/2026 07:00\nCálcio iônico\t1,15 mmol/L").join("\n"));
    await page.locator("#openLabSheet").click();
    assert.equal(await columns.count(), 8);
    assert.equal(await columns.locator("input:checked").count(), 7);
    assert.ok(await columns.first().locator("input[type=checkbox]").isDisabled());
    await columns.last().locator("input[type=checkbox]").uncheck();
    await columns.first().locator("input[type=checkbox]").check();
    await page.locator("#closeLabSheet").click();
    await set("rawInput", "ilegível");
    assert.equal(await page.evaluate(() => window.__EXAMES_APP__.last), null);
    assert.doesNotMatch(await page.locator("#tableContainer").innerText(), /12,3/);
    assert.ok(await page.locator("#btnExportExcel").isDisabled());

    await set("infusionWeightInput", "70");
    await set("infusionInputValue", "12");
    const result = page.locator("#infusionResultOutputValueLabel");
    assert.match(await result.innerText(), /\d/);
    await set("infusionInputValue", "12abc");
    assert.equal(await result.innerText(), "Erro");
    assert.equal(await page.locator("#infusionResultWeightLabel").innerText(), "--");
    await set("infusionInputValue", "12");

    const name = "Teste <b>literal</b> & exemplo";
    await set("antibioticNameInput", name);
    await set("antibioticStartDateTime", "2026-10-20T08:30");
    await click("btnAddAntibioticStartMarker");
    const markers = page.locator("#antibioticStartMarkersList");
    assert.ok((await markers.textContent()).includes(name));
    assert.equal(await markers.locator("b").count(), 0);
    await set("insulinDateTime", "2026-10-20T08:30");
    await click("btnAddInsulinMarker");
    assert.match(await page.locator("#insulinMarkersList").textContent(), /20\/10/);
    await page.reload();
    assert.ok((await markers.textContent()).includes(name));
    assert.equal(await markers.locator("b").count(), 0);
    await set("vitalsWeightInput", "75");
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await click("btnResetPatientSidebar");
    for (const id of ["infusionWeightInput", "infusionInputValue", "vitalsWeightInput", "antibioticStartDateTime", "insulinDateTime"]) {
      assert.equal(await page.locator("#" + id).inputValue(), "", id);
    }
    assert.equal(await result.innerText(), "--");
    for (const key of ["insulinMarkers", "antibioticStartMarkers"]) {
      assert.equal(await page.evaluate(k => window.__EXAMES_APP__[k].length, key), 0);
      assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
    }
    assert.equal(await page.evaluate(() => localStorage.getItem("theme")), "dark");
    await page.reload();
    assert.equal(await markers.textContent(), "");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
