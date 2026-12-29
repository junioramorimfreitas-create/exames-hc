(function () {
  const app = window.__EXAMES_APP__ = window.__EXAMES_APP__ || {};

  const vitalsInput = document.getElementById("vitalsInput");
  const vitalsOutput = document.getElementById("vitalsOutput");
  const btnGenerateVitals = document.getElementById("btnGenerateVitals");
  const btnClearVitalsInput = document.getElementById("btnClearVitalsInput");
  const btnCopyVitals = document.getElementById("btnCopyVitals");
  const vitalsStatus = document.getElementById("vitalsStatus");
  const btnToggleVitalsChart = document.getElementById("btnToggleVitalsChart");
  const vitalsChartContainer = document.getElementById("vitalsChartContainer");
  const vitalsChartControls = document.getElementById("vitalsChartControls");

  const vitalsWeightInput = document.getElementById("vitalsWeightInput");
  const vitalsHoursInput = document.getElementById("vitalsHoursInput");
  const vitalsIncludeMlKgH = document.getElementById("vitalsIncludeMlKgH");
  const vitalsDiuresisBadge = document.getElementById("vitalsDiuresisBadge");

  const btnAddBhDay = document.getElementById("btnAddBhDay");
  const vitalsBhAccumulatorCard = document.getElementById("vitalsBhAccumulatorCard");
  const vitalsBhTotalBadge = document.getElementById("vitalsBhTotalBadge");
  const vitalsIncludeAccumBH = document.getElementById("vitalsIncludeAccumBH");
  const btnClearBhDays = document.getElementById("btnClearBhDays");
  const vitalsBhHistoryList = document.getElementById("vitalsBhHistoryList");

  let vitalsChartInstance = null;
  let vitalsChartVisible = true;
  let bhSavedDays = [];
  const accumulatedNote = () => bhSavedDays.some(day => day.partial) ? " (parcial)" : "";

  const keywordMap = {
    T: [/temperatura corporea/i, /temp\.\s*corp/i],
    FC: [/frequencia cardiaca/i, /frequencia de pulso/i, /frequência de pulso/i],
    FR: [/frequencia respiratoria/i, /frequência respiratória/i],
    SpO2: [/saturacao de oxigenio/i, /saturação de oxigênio/i],
    Dx: [/glicemia capilar/i],
    PAS: [/pressao arterial sistolica/i, /pressão arterial sistólica/i, /pa sistolica/i, /pa sistólica/i],
    PAD: [/pad\s*[\/\\]\s*pas/i, /pa diastolica/i, /pa diastólica/i],
    PAM: [/pressao arterial media/i, /pressão arterial média/i]
  };

  // O MV pode usar vírgula tanto nos milhares quanto nos décimos.
  function lastVolume(row) {
    const token = row.replace(/\s*ml$/i, "").trim().split(/\s+/).pop();
    if (!/^[+-]?\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?$/.test(token)) return null;
    const parts = token.split(/[.,]/);
    const decimal = parts.length > 1 && parts.at(-1).length < 3 ? parts.pop() : "0";
    const value = Number(parts.join("") + "." + decimal);
    return Number.isFinite(value) ? value : null;
  }

  const lossKinds = [
    ["DU", /\b(diurese|urina|svd|sonda(?:gem)? vesical)\b/],
    ["UF", /\b(uf|ultrafiltrado|ultrafiltracao)\b/],
    ["SNG", /\b(sng|sonda gastrica|nasogastrica)\b/],
    ["Dreno Tx", /\bdreno (?:de )?(?:torax|toracico)\b/],
    ["Dreno biliar", /\b(dreno biliar|kehr)\b/],
    ["Dreno", /\b(drenos?|blake|portovac)\b/],
    ["Evac líquida", /\bevacuacao liquida\b|\bdiarreia\b/],
    ["Evac", /\b(evacuacao|fezes)\b/],
    ["Vômitos", /\b(vomitos?|emese)\b/],
    ["Ostomia", /\b(ileostomia|colostomia|ostomia)\b/],
    ["Fístula", /\b(fistula|debito fistuloso)\b/]
  ];

  function readBalance(lines) {
    // Evita misturar volumes de balanços diferentes em uma única leitura.
    if (lines.filter(line => /^total de ganhos\b/i.test(line)).length > 1 ||
        lines.filter(line => /^evolu.*ganhos.*perdas/i.test(line)).length > 1) {
      return { ...readBalance([]), multiple: true };
    }
    const amounts = new Map(), marks = new Map();
    let section = "", pending = "", gains = null, losses = null;
    let itemGains = null, evolution = null, hourly = null;
    for (const line of lines) {
      const row = line.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/−/g, "-").replace(/\s+/g, " ").trim();
      const value = lastVolume(row);
      if (/^ganhos\b/.test(row)) section = "in";
      else if (/^perdas\b/.test(row)) section = "out";
      else if (/^total de ganhos\b/.test(row)) {
        gains = value;
        section = "out";
      } else if (/^total de perdas\b/.test(row)) {
        losses = value == null ? null : Math.abs(value);
        section = "marks";
      } else if (/^total por hora\b/.test(row)) {
        hourly = value;
        section = "";
      } else if (/^evolucao.*ganhos.*perdas/.test(row)) {
        evolution = value;
        section = "";
      } else if (/^(itens |sinais vitais|sistema de gerenciamento|pagina |mv \||data de |prestador |conselho |identidade |paciente:)/.test(row)) {
        section = "";
      } else if (section) {
        const crosses = row.match(/(?:^|\s)\++(?=\s|$)/g)?.map(s => s.trim()) || [];
        if (value == null && !crosses.length) {
          pending = (pending + " " + row).trim();
          continue;
        }
        // Somente a coluna final de cada linha entra na soma.
        if (section === "in") {
          if (value != null) itemGains = (itemGains ?? 0) + value;
        } else {
          const label = (pending + " " + row).trim();
          const kind = lossKinds.find(([, pattern]) => pattern.test(label))?.[0] ?? "Outras perdas";
          if (crosses.length) marks.set(kind, [...(marks.get(kind) || []), ...crosses]);
          if (section === "out" && value != null)
            amounts.set(kind, (amounts.get(kind) || 0) + Math.abs(value));
        }
      }
      pending = "";
    }
    gains ??= itemGains;
    const known = [...amounts.values()].reduce((sum, v) => sum + v, 0);
    losses ??= amounts.size ? known : null;
    const remainder = losses == null ? 0 : Math.round((losses - known) * 100) / 100;
    const calculated = gains != null && losses != null ? Math.round((gains - losses) * 100) / 100 : null;
    const bhDay = evolution ?? hourly ?? calculated;
    const duTotal = amounts.get("DU") ?? null;
    const ufTotal = amounts.get("UF") ?? 0;
    return { gainsTotal: gains, totalLosses: losses, duTotal, ufTotal, amounts, marks,
      otherPerdasTotal: losses == null ? null : losses - (duTotal ?? 0) - ufTotal,
      remainder, bhDay, calculated, evolution, hourly };
  }

  function getMinMax(valuesArray) {
    if (!valuesArray || valuesArray.length === 0) return "-";
    const min = Math.min(...valuesArray);
    const max = Math.max(...valuesArray);
    
    const formatNum = (n) => String(n).replace(".", ",");
    
    if (min === max) return formatNum(min);
    return `${formatNum(min)}-${formatNum(max)}`;
  }

  function distributeValues(values, targetLength = 24) {
    if (!values || values.length === 0) return new Array(targetLength).fill(null);
    const result = new Array(targetLength).fill(null);
    if (values.length === 1) {
      result[0] = values[0];
      return result;
    }
    const spacing = (targetLength - 1) / (values.length - 1);
    for (let i = 0; i < values.length; i++) {
      const targetIdx = Math.round(i * spacing);
      result[targetIdx] = values[i];
    }
    return result;
  }

  function preprocessWrappedLines(inputText) {
    const rawLines = (inputText || "").split("\n");
    const cleanLines = [];
    
    for (let i = 0; i < rawLines.length; i++) {
      let current = rawLines[i].trim();
      if (!current) continue;
      
      if (i < rawLines.length - 1) {
        const next = rawLines[i + 1].trim();
        const isCurrentWrapped = current.endsWith("-") || 
                                 /^(pressao arterial sistolica|frequencia respiratoria|pressao arterial media|temperatura corporea|saturacao de oxigenio)$/i.test(current);
        const isNextStartWithUnit = /^(mmHg|RPM|BPM|%|mg\/dL|ºC|º C|DOR|GRAUS)\b/i.test(next);
        
        if (isCurrentWrapped && isNextStartWithUnit) {
          current = current + " " + next;
          i++; // Skip next line
        }
      }
      cleanLines.push(current);
    }
    return cleanLines.join("\n");
  }

  function parseVitalsAndFluids(inputText) {
    const processedText = preprocessWrappedLines(inputText);
    const lines = processedText.split("\n");
    
    // 1. Find date
    let dateStr = "";
    const dateMatch = inputText.match(/Data de Realização do Balanço:\s*(\d{2})\/(\d{2})\/(\d{2,4})/i);
    if (dateMatch) {
      const day = dateMatch[1];
      const month = dateMatch[2];
      const year = dateMatch[3].slice(-2);
      dateStr = `(${day}/${month}/${year})`;
    } else {
      const genericDate = inputText.match(/(\d{2})\/(\d{2})\/(\d{2,4})/);
      if (genericDate) {
        dateStr = `(${genericDate[1]}/${genericDate[2]}/${genericDate[3].slice(-2)})`;
      } else {
        const d = new Date();
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = String(d.getFullYear()).slice(-2);
        dateStr = `(${day}/${month}/${year})`;
      }
    }

    // 2. Fixed hour header from 07:00 to 06:00
    const hours = ["07:00", "08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00", "00:00", "01:00", "02:00", "03:00", "04:00", "05:00", "06:00"];

    // 3. Setup data collections for vital signs (raw sequential lists of values)
    const rawVitals = {
      T: [],
      FC: [],
      FR: [],
      SpO2: [],
      Dx: [],
      PAS: [],
      PAD: [],
      PAM: []
    };



    for (const line of lines) {
      const cleanL = line.trim();
      if (!cleanL) continue;

      let matchedParam = null;
      const isVitalsDialisePA = /di[aá]lise/i.test(cleanL) && /(pr[eé]|p[oó]s)/i.test(cleanL);

      for (const [param, regexes] of Object.entries(keywordMap)) {
        if (isVitalsDialisePA && (param === "PAS" || param === "PAD" || param === "PAM")) {
          continue;
        }
        if (regexes.some(r => r.test(cleanL))) {
          matchedParam = param;
          break;
        }
      }

      if (matchedParam) {
        const suffixRegex = /-\s*(?:ºC|BPM|RPM|%|mg\/dL|mmHg|DOR|GRAUS)\b/i;
        let valuePart = "";
        const sMatch = cleanL.match(suffixRegex);
        if (sMatch) {
          const idx = cleanL.indexOf(sMatch[0]);
          valuePart = cleanL.slice(idx + sMatch[0].length).trim();
        } else {
          let bestIdx = -1;
          const keywords = keywordMap[matchedParam];
          for (const kw of keywords) {
            const m = cleanL.match(kw);
            if (m) {
              bestIdx = cleanL.indexOf(m[0]) + m[0].length;
              break;
            }
          }
          if (bestIdx !== -1) {
            valuePart = cleanL.slice(bestIdx).trim();
          } else {
            valuePart = cleanL;
          }
        }

        // Match all numeric values in row sequentially
        const nums = valuePart.match(/([+-]?\d+(?:[\.,]\d+)?)/g) || [];
        nums.forEach(n => {
          const val = parseFloat(n.replace(",", "."));
          if (!isNaN(val)) {
            if (matchedParam === "T" && val < 34.0) {
              return;
            }
            rawVitals[matchedParam].push(val);
          }
        });
      }

    }

    // Distribute parsed raw values evenly across 24 fixed hours
    const vitalsData = {};
    for (const [key, list] of Object.entries(rawVitals)) {
      vitalsData[key] = distributeValues(list, hours.length);
    }

    return { dateStr, hours, rawVitals, vitalsData, ...readBalance(lines) };
  }

  function formatSignedFluid(v) {
    const num = Number(v) || 0;
    const absStr = String(Math.abs(num).toFixed(1)).replace(".0", "").replace(".", ",");
    if (num > 0) return `+${absStr}`;
    if (num < 0) return `-${absStr}`;
    return "0";
  }

  function updateDiuresisBadge(duTotal) {
    if (!vitalsDiuresisBadge) return null;
    const w = parseFloat(String(vitalsWeightInput?.value || "").replace(",", "."));
    const h = parseFloat(String(vitalsHoursInput?.value || "24").replace(",", ".")) || 24;
    if (!Number.isFinite(duTotal) || !Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) {
      vitalsDiuresisBadge.style.display = "none";
      vitalsDiuresisBadge.textContent = "";
      vitalsDiuresisBadge.classList.remove("oliguria");
      return null;
    }

    const mlKgH = duTotal / w / h;
    const formatted = mlKgH.toFixed(2).replace(".", ",");
    const isOliguria = mlKgH < 0.5;
    vitalsDiuresisBadge.style.display = "inline-flex";
    vitalsDiuresisBadge.classList.toggle("oliguria", isOliguria);
    vitalsDiuresisBadge.textContent = isOliguria
      ? `Diurese: ${formatted} mL/kg/h (Oligúria)`
      : `Diurese: ${formatted} mL/kg/h`;
    return formatted;
  }

  function renderBhAccumulator() {
    if (!vitalsBhAccumulatorCard || !vitalsBhHistoryList || !vitalsBhTotalBadge) return;
    if (!bhSavedDays.length) {
      vitalsBhAccumulatorCard.style.display = "none";
      vitalsBhHistoryList.innerHTML = "";
      vitalsBhTotalBadge.textContent = "0ml";
      return;
    }

    vitalsBhAccumulatorCard.style.display = "block";
    const totalBh = bhSavedDays.reduce((acc, item) => acc + item.bhValue, 0);
    vitalsBhTotalBadge.textContent = `${formatSignedFluid(totalBh)}ml (${bhSavedDays.length}d)${accumulatedNote()}`;

    vitalsBhHistoryList.innerHTML = bhSavedDays.map((item, idx) => `
      <span class="bh-day-chip">
        <span>${item.dateStr}: <strong>${formatSignedFluid(item.bhValue)}ml${item.partial ? " (parcial)" : ""}</strong></span>
        <button type="button" class="bh-remove-btn" data-bh-idx="${idx}" title="Remover este dia">&times;</button>
      </span>
    `).join("");

    vitalsBhHistoryList.querySelectorAll(".bh-remove-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = parseInt(btn.getAttribute("data-bh-idx"), 10);
        if (!isNaN(i)) {
          bhSavedDays.splice(i, 1);
          renderBhAccumulator();
          if (app.lastVitals) {
            vitalsOutput.value = formatOutput(app.lastVitals);
            if (typeof app.notifyComposerUpdate === "function") app.notifyComposerUpdate();
          }
        }
      });
    });
  }

  function formatOutput(parsed) {
    const { dateStr, rawVitals, duTotal, amounts, marks, totalLosses, bhDay, remainder } = parsed;
    const formatFluid = v => String(Number(v.toFixed(2))).replace(".", ",");
    if (parsed.multiple) {
      updateDiuresisBadge(null);
      return "Foram encontrados vários balanços. Cole um relatório por vez.";
    }
    const rate = updateDiuresisBadge(marks.has("DU") ? null : duTotal);
    let duLabel = duTotal == null ? "DU não registrada" : "DU " + formatFluid(duTotal) + "ml";
    if (marks.has("DU")) {
      duLabel = (duTotal == null ? "DU " : duLabel + " e ") + marks.get("DU").join(" / ") + " (não quantificada)";
    } else if (rate && vitalsIncludeMlKgH?.checked) {
      duLabel += " (" + rate + " ml/kg/h)";
    }

    const params = [
      `FC ${getMinMax(rawVitals.FC)}`,
      `PAS ${getMinMax(rawVitals.PAS)}`,
      `PAD ${getMinMax(rawVitals.PAD)}`,
      `PAM ${getMinMax(rawVitals.PAM)}`,
      `FR ${getMinMax(rawVitals.FR)}`,
      `SpO2 ${getMinMax(rawVitals.SpO2)}`,
      `T ${getMinMax(rawVitals.T)}`,
      `Dx ${getMinMax(rawVitals.Dx)}`,
      duLabel
    ];

    for (const kind of new Set([...amounts.keys(), ...marks.keys()])) {
      if (kind === "DU") continue;
      if (amounts.has(kind)) params.push(kind + " " + formatFluid(amounts.get(kind)) + "ml");
      if (marks.has(kind)) params.push(kind + " " + marks.get(kind).join(" / "));
    }
    if (remainder > 0) params.push("Outras perdas " + formatFluid(remainder) + "ml (não discriminadas)");
    if (totalLosses != null) params.push("Perdas " + formatFluid(totalLosses) + "ml");
    let bhSegment = bhDay == null ? "BH indeterminado" : "BH " + formatFluid(bhDay) + "ml";
    if (bhDay != null && marks.size) bhSegment += " (parcial, perdas não quantificadas)";
    else if (bhDay != null && duTotal == null) bhSegment += " (sem registro de DU)";
    if (bhSavedDays.length > 0 && (!vitalsIncludeAccumBH || vitalsIncludeAccumBH.checked)) {
      const totalAccum = bhSavedDays.reduce((acc, d) => acc + d.bhValue, 0);
      bhSegment += ` (BH acum ${bhSavedDays.length}d: ${formatSignedFluid(totalAccum)}ml${accumulatedNote()})`;
    }
    params.push(bhSegment);

    return `${dateStr} ${params.join(" | ")}`;
  }

  function getThemeColors() {
    const isDark = document.body.classList.contains("dark-theme");
    return {
      text: isDark ? "#94a3b8" : "#64748b",
      grid: isDark ? "#222f46" : "#e2e8f0",
      tooltipBg: isDark ? "#1e293b" : "#ffffff",
      tooltipText: isDark ? "#f1f5f9" : "#0f172a",
      tooltipBorder: isDark ? "#334155" : "#cbd5e1"
    };
  }

  function getButtonState(idx) {
    const buttons = document.querySelectorAll("#vitalsChartControls .btn-toggle-dataset");
    if (buttons && buttons[idx]) {
      return !buttons[idx].classList.contains("active");
    }
    return idx >= 4; // default hide FR, SpO2, Temp, Dx
  }

  function drawChart(hours, vitalsData) {
    if (vitalsChartInstance) {
      vitalsChartInstance.destroy();
      vitalsChartInstance = null;
    }

    const canvas = document.getElementById("vitalsChart");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    const colors = getThemeColors();

    const datasets = [
      {
        label: "FC (BPM)",
        data: vitalsData.FC,
        borderColor: "#ff4d4d",
        backgroundColor: "rgba(255, 77, 77, 0.1)",
        tension: 0.15,
        spanGaps: true,
        hidden: getButtonState(0)
      },
      {
        label: "PAS (mmHg)",
        data: vitalsData.PAS,
        borderColor: "#ff9f40",
        backgroundColor: "rgba(255, 159, 64, 0.1)",
        tension: 0.15,
        spanGaps: true,
        hidden: getButtonState(1)
      },
      {
        label: "PAD (mmHg)",
        data: vitalsData.PAD,
        borderColor: "#ffcd56",
        backgroundColor: "rgba(255, 205, 86, 0.1)",
        tension: 0.15,
        spanGaps: true,
        hidden: getButtonState(2)
      },
      {
        label: "PAM (mmHg)",
        data: vitalsData.PAM,
        borderColor: "#4bc0c0",
        backgroundColor: "rgba(75, 192, 192, 0.1)",
        tension: 0.15,
        spanGaps: true,
        hidden: getButtonState(3)
      },
      {
        label: "FR (RPM)",
        data: vitalsData.FR,
        borderColor: "#36a2eb",
        backgroundColor: "rgba(54, 162, 235, 0.1)",
        tension: 0.15,
        spanGaps: true,
        hidden: getButtonState(4)
      },
      {
        label: "SpO2 (%)",
        data: vitalsData.SpO2,
        borderColor: "#9966ff",
        backgroundColor: "rgba(153, 102, 255, 0.1)",
        tension: 0.15,
        spanGaps: true,
        hidden: getButtonState(5)
      },
      {
        label: "Temp (ºC)",
        data: vitalsData.T,
        borderColor: "#ff6384",
        backgroundColor: "rgba(255, 99, 132, 0.1)",
        tension: 0.15,
        spanGaps: true,
        hidden: getButtonState(6)
      },
      {
        label: "Dx (mg/dL)",
        data: vitalsData.Dx,
        borderColor: "#94a3b8",
        backgroundColor: "rgba(148, 163, 184, 0.1)",
        tension: 0.15,
        spanGaps: true,
        hidden: getButtonState(7)
      }
    ];

    vitalsChartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels: hours,
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false // hide default legend
          },
          tooltip: {
            backgroundColor: colors.tooltipBg,
            titleColor: colors.tooltipText,
            bodyColor: colors.tooltipText,
            borderColor: colors.tooltipBorder,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              title: () => ""
            }
          }
        },
        scales: {
          x: {
            grid: {
              color: colors.grid,
              drawBorder: false
            },
            ticks: {
              color: colors.text,
              font: {
                family: "Outfit",
                size: 11
              }
            }
          },
          y: {
            grid: {
              color: colors.grid,
              drawBorder: false
            },
            ticks: {
              color: colors.text,
              font: {
                family: "Outfit",
                size: 11
              }
            }
          }
        }
      }
    });
  }

  function setupDatasetToggleListeners() {
    const buttons = document.querySelectorAll("#vitalsChartControls .btn-toggle-dataset");
    buttons.forEach(button => {
      // Avoid duplicate event listener
      const newBtn = button.cloneNode(true);
      button.parentNode.replaceChild(newBtn, button);

      newBtn.addEventListener("click", () => {
        const idx = parseInt(newBtn.getAttribute("data-dataset-idx"));
        newBtn.classList.toggle("active");
        
        if (vitalsChartInstance) {
          const isHidden = !newBtn.classList.contains("active");
          vitalsChartInstance.setDatasetVisibility(idx, !isHidden);
          vitalsChartInstance.update();
        }
      });
    });
  }

  function clearResult() {
    vitalsOutput.value = "";
    vitalsStatus.textContent = "";
    if (vitalsDiuresisBadge) vitalsDiuresisBadge.style.display = "none";
    if (vitalsChartInstance) {
      vitalsChartInstance.destroy();
      vitalsChartInstance = null;
    }
    app.lastVitals = null;
  }

  function handleGenerate() {
    const input = vitalsInput.value.trim();
    if (!input) {
      clearResult();
      if (typeof app.notifyComposerUpdate === "function") app.notifyComposerUpdate();
      return;
    }

    try {
      const parsed = parseVitalsAndFluids(input);
      const text = formatOutput(parsed);
      vitalsOutput.value = text;
      vitalsStatus.textContent = "Controles gerados!";
      vitalsStatus.style.color = "var(--accent-color)";

      if (vitalsChartVisible) {
        if (vitalsChartContainer) vitalsChartContainer.style.display = "block";
        if (vitalsChartControls) vitalsChartControls.style.display = "flex";
        setupDatasetToggleListeners();
        drawChart(parsed.hours, parsed.vitalsData);
      }

      app.lastVitals = parsed;
      if (typeof app.notifyComposerUpdate === "function") app.notifyComposerUpdate();
    } catch (e) {
      clearResult();
      console.error(e);
      vitalsOutput.value = "Erro ao processar os dados. Verifique a formatação.";
      vitalsStatus.textContent = "Erro!";
      vitalsStatus.style.color = "#ef4444";
    }
  }

  // Atualização imediata quando peso, período ou opção de mL/kg/h ou BH acum mudam
  [vitalsWeightInput, vitalsHoursInput, vitalsIncludeMlKgH, vitalsIncludeAccumBH].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", () => {
      if (app.lastVitals) {
        vitalsOutput.value = formatOutput(app.lastVitals);
        if (typeof app.notifyComposerUpdate === "function") app.notifyComposerUpdate();
      }
    });
    el.addEventListener("change", () => {
      if (app.lastVitals) {
        vitalsOutput.value = formatOutput(app.lastVitals);
        if (typeof app.notifyComposerUpdate === "function") app.notifyComposerUpdate();
      }
    });
  });

  btnAddBhDay?.addEventListener("click", () => {
    if (!app.lastVitals) {
      handleGenerate();
    }
    if (!app.lastVitals) {
      if (typeof app.showToast === "function") {
        app.showToast("Gere os controles do dia primeiro antes de guardar no BH acumulado.");
      }
      return;
    }
    const p = app.lastVitals;
    const bhValue = p.bhDay;
    if (!Number.isFinite(bhValue)) {
      app.showToast?.("BH indeterminado. Confira o relatório antes de acumular.");
      return;
    }
    const day = { dateStr: p.dateStr, bhValue, partial: p.marks.size > 0 || p.duTotal == null };
    const existingIdx = bhSavedDays.findIndex((d) => d.dateStr === p.dateStr);
    if (existingIdx !== -1) {
      bhSavedDays[existingIdx] = day;
    } else {
      bhSavedDays.push(day);
    }
    renderBhAccumulator();
    vitalsOutput.value = formatOutput(app.lastVitals);
    if (typeof app.showToast === "function") {
      app.showToast(`Dia ${p.dateStr} guardado no BH Acumulado!`);
    }
    if (typeof app.notifyComposerUpdate === "function") app.notifyComposerUpdate();
  });

  btnClearBhDays?.addEventListener("click", () => {
    bhSavedDays = [];
    renderBhAccumulator();
    if (app.lastVitals) {
      vitalsOutput.value = formatOutput(app.lastVitals);
      if (typeof app.notifyComposerUpdate === "function") app.notifyComposerUpdate();
    }
  });

  // Setup UI Listeners
  btnGenerateVitals?.addEventListener("click", handleGenerate);

  btnClearVitalsInput?.addEventListener("click", () => {
    vitalsInput.value = "";
    clearResult();
    if (typeof app.notifyComposerUpdate === "function") app.notifyComposerUpdate();
  });

  btnCopyVitals?.addEventListener("click", () => {
    const text = vitalsOutput.value;
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      vitalsStatus.textContent = "Copiado para o clipboard!";
      setTimeout(() => {
        vitalsStatus.textContent = "Controles gerados!";
      }, 2000);
    });
  });

  btnToggleVitalsChart?.addEventListener("click", () => {
    vitalsChartVisible = !vitalsChartVisible;
    if (vitalsChartVisible) {
      vitalsChartContainer.style.display = "block";
      if (vitalsChartControls) vitalsChartControls.style.display = "flex";
      btnToggleVitalsChart.textContent = "Ocultar gráfico de sinais vitais";
      setupDatasetToggleListeners();

      if (app.lastVitals) {
        drawChart(app.lastVitals.hours, app.lastVitals.vitalsData);
      } else {
        handleGenerate();
      }
    } else {
      vitalsChartContainer.style.display = "none";
      if (vitalsChartControls) vitalsChartControls.style.display = "none";
      btnToggleVitalsChart.textContent = "Mostrar gráfico de sinais vitais";
      if (vitalsChartInstance) {
        vitalsChartInstance.destroy();
        vitalsChartInstance = null;
      }
    }
  });

  // Expose API for testing, reset and theme updates
  app.parseVitalsAndFluids = parseVitalsAndFluids;
  app.formatVitalsOutput = formatOutput;
  app.resetVitalsBhAccumulator = () => {
    bhSavedDays = [];
    if (vitalsWeightInput) vitalsWeightInput.value = "";
    if (vitalsHoursInput) vitalsHoursInput.value = "24";
    renderBhAccumulator();
    if (vitalsDiuresisBadge) vitalsDiuresisBadge.style.display = "none";
  };
  app.updateVitalsChartTheme = () => {
    if (vitalsChartVisible && app.lastVitals) {
      drawChart(app.lastVitals.hours, app.lastVitals.vitalsData);
    }
  };

})();
