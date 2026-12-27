"use strict";
globalThis.ReaderTools = (() => {
  const layoutKeys = [
    "version",
    "font",
    "fontIndex",
    "leading",
    "paragraph",
    "margin",
    "theme",
    "family",
    "mode",
  ];
  const layout = (prefs) =>
    Object.fromEntries(
      layoutKeys
        .filter((k) => Object.hasOwn(prefs, k))
        .map((k) => [k, prefs[k]]),
    );
  const preferences = (shared, style) =>
    FindReaderCore.settings({
      ...shared,
      ...(style?.enabled ? layout(style.layout || {}) : {}),
    });
  function changePreferences(shared, style, update) {
    const globalUpdate = Object.fromEntries(
      Object.entries(update).filter(
        ([key]) => !style?.enabled || !layoutKeys.includes(key),
      ),
    );
    const nextShared = FindReaderCore.settings({ ...shared, ...globalUpdate });
    const effective = FindReaderCore.settings({
      ...preferences(shared, style),
      ...update,
    });
    const nextStyle = style?.enabled
      ? { enabled: true, layout: layout(effective) }
      : style;
    return {
      shared: nextShared,
      style: nextStyle,
      effective: preferences(nextShared, nextStyle),
    };
  }
  function catalogue(chapters, query = "", reversed = false) {
    const key = query.normalize("NFKC").trim().toLocaleLowerCase();
    const number = /^\d+$/.test(key) ? Number(key) : null;
    const rows = chapters
      .map((chapter, index) => ({ ...chapter, ordinal: index + 1 }))
      .filter(
        (c) =>
          !key ||
          (number != null
            ? c.ordinal === number || c.title.trim().normalize("NFKC") === key
            : (c.title + " " + (c.volume || ""))
                .normalize("NFKC")
                .toLocaleLowerCase()
                .includes(key)),
      );
    return reversed ? rows.reverse() : rows;
  }
  function locateQuote(paragraphs, mark) {
    const index = Math.max(
      0,
      Math.min(paragraphs.length - 1, Number(mark.anchor?.index) || 0),
    );
    if (!mark.quote) return { ...mark.anchor, index, exact: false };
    const candidates = [];
    for (let i = 0; i < paragraphs.length; i++) {
      let from = 0,
        at;
      while ((at = paragraphs[i].indexOf(mark.quote, from)) >= 0) {
        candidates.push({ index: i, charOffset: at, exact: true });
        from = at + Math.max(1, mark.quote.length);
      }
    }
    candidates.sort(
      (a, b) =>
        Math.abs(a.index - index) - Math.abs(b.index - index) ||
        Math.abs(a.charOffset - (mark.anchor?.charOffset || 0)) -
          Math.abs(b.charOffset - (mark.anchor?.charOffset || 0)),
    );
    return {
      ...mark.anchor,
      ...(candidates[0] || { index, exact: false }),
      ratio: 0.01,
      lineOffset: 0,
      fraction: 0,
    };
  }
  return { layout, preferences, changePreferences, catalogue, locateQuote };
})();
