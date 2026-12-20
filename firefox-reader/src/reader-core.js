"use strict";
globalThis.FindReaderCore = (() => {
  const fonts = [42, 46, 50, 54, 58, 62, 66, 70, 74, 78, 82, 86];
  const defaults = {
    version: 3,
    font: 18.29,
    fontIndex: 5,
    leading: 2.02,
    paragraph: 0.9,
    margin: 24,
    theme: "day",
    family: "system",
    mode: "scroll",
    autoNext: true,
    tapSide: false,
    info: true,
    scope: "book",
    keepScreen: "system",
  };
  const clamp = (v, min, max, fallback) =>
    Number.isFinite(Number(v))
      ? Math.max(min, Math.min(max, Number(v)))
      : fallback;
  function settings(raw = {}) {
    raw = raw || {};
    const index = Math.round(
      clamp(
        raw.fontIndex,
        0,
        11,
        raw.font != null
          ? fonts.reduce(
              (best, f, i) =>
                Math.abs(f * 0.295 - raw.font) <
                Math.abs(fonts[best] * 0.295 - raw.font)
                  ? i
                  : best,
              5,
            )
          : 5,
      ),
    );
    const old = {
      sepia: "cream",
      sage: "green",
      gray: "grey",
      ink: "night",
      blue: "day",
      linen: "paper",
    };
    const theme =
      raw.version === 3
        ? raw.theme
        : raw.theme === "paper"
          ? "day"
          : old[raw.theme] || raw.theme;
    return {
      ...defaults,
      version: 3,
      fontIndex: index,
      font: fonts[index] * 0.295,
      leading: clamp(raw.leading, 1.6, 2.5, 2.02),
      paragraph: clamp(raw.paragraph, 0.4, 1.4, 0.9),
      margin: clamp(raw.margin, 16, 32, 24),
      theme:
        [
          "day",
          "cream",
          "green",
          "pink",
          "grey",
          "paper",
          "dune",
          "nightimg",
          "night",
        ].includes(theme) || /^custom:[a-z0-9-]+$/.test(theme || "")
          ? theme
          : "day",
      family:
        ["system", "song", "hei", "kai"].includes(raw.family) ||
        /^custom:[a-z0-9-]+$/.test(raw.family || "")
          ? raw.family
          : raw.family === "serif"
            ? "song"
            : "system",
      mode: ["scroll", "ltr", "rtl"].includes(raw.mode) ? raw.mode : "scroll",
      autoNext: raw.autoNext !== false,
      tapSide: raw.tapSide === true,
      info: raw.info !== false,
      scope: raw.scope === "chapter" ? "chapter" : "book",
      keepScreen: ["system", "5", "10", "always"].includes(raw.keepScreen)
        ? raw.keepScreen
        : "system",
    };
  }
  function content(html, base, purifier) {
    const fragment = purifier.sanitize(html, {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS: [
        "p",
        "div",
        "section",
        "article",
        "span",
        "br",
        "hr",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "blockquote",
        "em",
        "strong",
        "b",
        "i",
        "u",
        "s",
        "small",
        "sub",
        "sup",
        "ruby",
        "rt",
        "rp",
        "pre",
        "code",
        "ul",
        "ol",
        "li",
        "table",
        "thead",
        "tbody",
        "tr",
        "th",
        "td",
        "caption",
        "a",
      ],
      ALLOWED_ATTR: ["href", "title", "lang", "dir"],
      FORBID_TAGS: [
        "script",
        "style",
        "iframe",
        "form",
        "input",
        "textarea",
        "select",
        "button",
        "svg",
        "math",
        "img",
        "video",
        "audio",
        "object",
        "embed",
      ],
      KEEP_CONTENT: true,
    });
    fragment.querySelectorAll("a").forEach((link) => {
      try {
        const url = new URL(link.getAttribute("href") || "", base);
        if (!["http:", "https:"].includes(url.protocol)) throw Error("scheme");
        link.href = url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      } catch {
        link.removeAttribute("href");
      }
    });
    // Normalize bare text / BR novel blocks into paragraphs for stable anchors.
    fragment.querySelectorAll("div,section,article").forEach((el) => {
      if (
        el.querySelector("p,h1,h2,h3,h4,pre,blockquote,ul,ol,table,div,section")
      )
        return;
      if (el.querySelector("br")) {
        let p = el.ownerDocument.createElement("p");
        const paragraphs = [];
        for (const child of Array.from(el.childNodes)) {
          if (child.nodeName === "BR") {
            if (p.textContent.trim()) paragraphs.push(p);
            p = el.ownerDocument.createElement("p");
          } else p.append(child);
        }
        if (p.textContent.trim()) paragraphs.push(p);
        if (paragraphs.length) el.replaceChildren(...paragraphs);
      }
    });
    return fragment;
  }
  return { defaults, fonts, settings, content };
})();
