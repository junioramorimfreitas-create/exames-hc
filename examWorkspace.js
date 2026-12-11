(() => {
  const app = window.__EXAMES_APP__;
  const workspace = document.querySelector(".exam-workspace");
  const tabs = Array.from(workspace.querySelectorAll('[role="tab"]'));
  const source = document.getElementById("rawInput");
  const sourceBody = document.getElementById("examSourceBody");
  const toggleSource = document.getElementById("toggleExamSource");
  const expand = document.getElementById("expandExamResult");
  const compact = window.matchMedia("(max-width: 760px)");

  function selectTab(selected) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
    }
    if (selected.id === "examsTablePanelTab") app.updateTable();
    if (selected.id === "examTrendTab") app.updateChart();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", event => {
      const positions = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      };
      if (!(event.key in positions)) return;
      event.preventDefault();
      const next = tabs[positions[event.key]];
      selectTab(next);
      next.focus();
    });
  });

  function showSource(show) {
    sourceBody.hidden = !show;
    toggleSource.setAttribute("aria-expanded", String(show));
    toggleSource.textContent = show ? "Recolher" : "Ver laudo";
  }

  function expandResult(expanded) {
    workspace.classList.toggle("exam-expanded", expanded);
    expand.setAttribute("aria-pressed", String(expanded));
    expand.textContent = expanded ? "Restaurar" : "Ampliar";
  }

  toggleSource.addEventListener("click", () => showSource(sourceBody.hidden));
  expand.addEventListener("click", () => expandResult(!workspace.classList.contains("exam-expanded")));
  compact.addEventListener("change", () => {
    expandResult(false);
    showSource(true);
  });
  source.addEventListener("input", event => {
    if (compact.matches && event.inputType === "insertFromPaste" && app.last &&
        !document.getElementById("btnCopyText").disabled) {
      showSource(false);
      selectTab(tabs[0]);
      tabs[0].focus();
    }
  });
  app.resetExamView = () => {
    showSource(true);
    expandResult(false);
    selectTab(tabs[0]);
  };
})();
