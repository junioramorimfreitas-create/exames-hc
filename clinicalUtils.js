(function (root) {
  function parseNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
    if (typeof value !== "string") return NaN;
    let text = value.trim();
    if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(text)) text = text.replaceAll(".", "");
    if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return NaN;
    const number = Number(text.replace(",", "."));
    return Number.isFinite(number) ? number : NaN;
  }

  function localTimestamp(year, month, day, hour, minute) {
    const date = new Date(year, month - 1, day, hour, minute);
    if (date.getFullYear() !== year || date.getMonth() + 1 !== month ||
        date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) return NaN;
    return date.getTime();
  }

  function escapeHtml(value) {
    return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  }

  const utils = { parseNumber, localTimestamp, escapeHtml };
  if (typeof module !== "undefined" && module.exports) module.exports = utils;
  else root.ClinicalUtils = utils;
})(globalThis);
