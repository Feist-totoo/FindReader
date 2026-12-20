"use strict";
globalThis.ReaderSourceRules = (() => {
  function validate(rule) {
    if (typeof rule !== "string") throw Error("规则必须为字符串");
    if (rule.length > 16000) throw Error("规则过长");
    if (/@js\s*:|<\/?(?:web)?js>|javascript:|@(?:put|get):/i.test(rule))
      throw Error("此规则包含暂不支持的脚本或动态变量");
  }
  function split(input, delimiter) {
    const out = [];
    let depth = 0,
      quote = "",
      start = 0;
    for (let i = 0; i < input.length; i++) {
      const c = input[i];
      if (c === "\\") {
        i++;
        continue;
      }
      if (quote) {
        if (c === quote) quote = "";
      } else if (c === '"' || c === "'") quote = c;
      else if ("[({".includes(c)) depth++;
      else if ("])}".includes(c)) depth--;
      else if (depth === 0 && input.startsWith(delimiter, i)) {
        out.push(input.slice(start, i));
        i += delimiter.length - 1;
        start = i + 1;
      }
    }
    out.push(input.slice(start));
    return out;
  }
  function regex(pattern, flags = "gs") {
    if (pattern.length > 500 || /\([^)]*[+*][^)]*\)[+*{]|\\[1-9]/.test(pattern))
      throw Error("请简化正则表达式");
    return new RegExp(pattern, flags);
  }
  function replace(value, suffix) {
    validate(suffix);
    const [pattern, replacement = "", first] = suffix.split("##");
    if (!pattern) return value;
    if (String(value).length > 500000) throw Error("正则处理文本超过 500 KB");
    return String(value).replace(
      regex(pattern, first === undefined ? "gs" : "s"),
      replacement,
    );
  }
  function jsonPath(data, rule) {
    let path = rule.replace(/^\$/, ""),
      current = [data];
    while (path) {
      let match;
      if ((match = /^(?:\.?([\w-]+)|\[['"]([^'"]+)['"]\])/.exec(path))) {
        const key = match[1] || match[2];
        if (["__proto__", "constructor", "prototype"].includes(key))
          throw Error("无效 JSONPath 字段");
        current = current.flatMap((v) =>
          v && Object.hasOwn(v, key) ? [v[key]] : [],
        );
      } else if ((match = /^(?:\.\*|\[\*\])/.exec(path))) {
        current = current.flatMap((v) =>
          Array.isArray(v)
            ? v
            : v && typeof v === "object"
              ? Object.values(v)
              : [],
        );
      } else if ((match = /^\[(-?\d+)\]/.exec(path))) {
        current = current.flatMap((v) =>
          Array.isArray(v) ? [v.at(Number(match[1]))] : [],
        );
      } else if ((match = /^\[(-?\d*):(-?\d*)\]/.exec(path))) {
        current = current.flatMap((v) =>
          Array.isArray(v)
            ? v.slice(
                match[1] ? Number(match[1]) : 0,
                match[2] ? Number(match[2]) : undefined,
              )
            : [],
        );
      } else throw Error("不支持的 JSONPath 语法：" + path);
      current = current.filter((v) => v != null);
      if (current.length > 10000) throw Error("JSONPath 结果超过 10000 项");
      path = path.slice(match[0].length);
    }
    return current.flatMap((v) => (Array.isArray(v) ? v : [v]));
  }
  function parse(text) {
    try {
      return JSON.parse(text);
    } catch {
      return new DOMParser().parseFromString(text, "text/html");
    }
  }
  const serialize = (root) =>
    typeof root === "string"
      ? root
      : root.outerHTML ||
        root.documentElement?.outerHTML ||
        JSON.stringify(root);
  function textOf(node) {
    const clone = node.cloneNode(true);
    clone
      .querySelectorAll?.("script,style,noscript")
      .forEach((n) => n.remove());
    clone.querySelectorAll?.("br").forEach((n) => n.replaceWith("\n"));
    clone.querySelectorAll?.("p,div,section,li").forEach((n) => n.append("\n"));
    return (clone.textContent || clone.documentElement?.textContent || "").trim();
  }
  function indexed(nodes, spec, exclude) {
    const indices = [];
    const index = (n) => (Number(n) < 0 ? nodes.length + Number(n) : Number(n));
    for (const part of spec.split(",")) {
      if (!part.includes(":")) indices.push(index(part));
      else {
        const [a, b, c] = part.split(":"),
          start = Math.max(0, Math.min(nodes.length - 1, a ? index(a) : 0)),
          end = Math.max(
            0,
            Math.min(nodes.length - 1, b ? index(b) : nodes.length - 1),
          );
        const step = c ? Math.abs(Number(c)) : 1;
        if (!step) throw Error("选择器步长不能为 0");
        for (
          let i = start;
          start <= end ? i <= end : i >= end;
          i += start <= end ? step : -step
        )
          indices.push(i);
      }
    }
    return exclude
      ? nodes.filter((_, i) => !indices.includes(i))
      : [...new Set(indices)].map((i) => nodes[i]).filter(Boolean);
  }
  function cssNodes(root, stage) {
    let css = stage.trim(),
      spec = null,
      exclude = false;
    const bracket = /\[(!?)([-\d:,\s]+)\]$/.exec(css),
      dot = /([.!])(-?\d+(?::-?\d+)*)$/.exec(css);
    if (bracket) {
      spec = bracket[2];
      exclude = !!bracket[1];
      css = css.slice(0, bracket.index);
    } else if (dot) {
      spec = dot[2].split(":").join(",");
      exclude = dot[1] === "!";
      css = css.slice(0, dot.index);
    }
    css = css
      .replace(/^id\./, "#")
      .replace(/^class\./, ".")
      .replace(/^tag\./, "");
    let nodes;
    if (css === "children") nodes = Array.from(root.children || []);
    else if (!css) nodes = [root];
    else if (css.startsWith("text."))
      nodes = [root, ...root.querySelectorAll("*")].filter((n) =>
        Array.from(n.childNodes)
          .filter((x) => x.nodeType === 3)
          .some((x) => x.textContent.includes(css.slice(5))),
      );
    else
      nodes = root.querySelectorAll
        ? [
            ...(root.matches?.(css) ? [root] : []),
            ...root.querySelectorAll(css),
          ]
        : [];
    return spec ? indexed(nodes, spec, exclude) : nodes;
  }
  function branch(root, expression, nodes, base) {
    if (expression.startsWith("template:")) {
      let missing = false;
      const value = expression.slice(9).replace(/\{([\w.]+)\}/g, (_, key) => {
        const v = key === "bookUrl" ? base : jsonPath(root, key)[0];
        if (v == null || v === "") missing = true;
        return key.endsWith("Url") ? v : encodeURIComponent(v ?? "");
      });
      return missing ? [] : [value];
    }
    if (expression.startsWith("regex:") || expression.startsWith(":")) {
      const legacy = expression.startsWith("regex:"),
        [pattern, group = "0"] = expression.slice(legacy ? 6 : 1).split("##");
      if (!/^\d+$/.test(group)) throw Error("正则捕获组必须是数字");
      const input = serialize(root);
      if (input.length > 500000) throw Error("正则处理文本超过 500 KB");
      const result = [];
      for (const match of input.matchAll(regex(pattern))) {
        if (+group >= match.length) throw Error("正则捕获组不存在");
        result.push(match[+group] || "");
        if (result.length >= 10000) break;
      }
      return result;
    }
    if (typeof root === "string") root = parse(root);
    if (/^(?:@?json:|\$)/i.test(expression) || !root?.nodeType)
      return jsonPath(root, expression.replace(/^@?json:/i, ""));
    if (/^(?:@xpath:|\/|\.\/)/i.test(expression)) {
      const doc = root.ownerDocument || root;
      const result = doc.evaluate(
        expression.replace(/^@xpath:/i, ""),
        root,
        null,
        0,
        null,
      );
      if (result.resultType === 1) return [String(result.numberValue)];
      if (result.resultType === 2) return [result.stringValue];
      if (result.resultType === 3) return [String(result.booleanValue)];
      const values = [];
      let item;
      while ((item = result.iterateNext()))
        values.push(nodes ? item : item.textContent);
      return values;
    }
    const chain = split(
      expression.replace(/^(?:@css:|@@)/i, "").split("@Header:")[0],
      "@",
    ).filter(Boolean);
    let attr = "text";
    if (!nodes && (chain.length > 1 || /^[\w:-]+$/.test(chain.at(-1))))
      attr = chain.pop();
    else if (
      nodes &&
      chain.length > 1 &&
      /^(text|html|all|href|src)$/.test(chain.at(-1))
    )
      chain.pop();
    let matches = [root];
    for (const css of chain) matches = matches.flatMap((n) => cssNodes(n, css));
    matches = Array.from(new Set(matches));
    if (nodes) return matches;
    return matches.map((n) => {
      if (attr === "text") return textOf(n);
      if (attr === "html" || attr === "all")
        return n.innerHTML || n.outerHTML || "";
      if (attr === "ownText" || attr === "textNodes")
        return Array.from(n.childNodes)
          .filter((c) => c.nodeType === 3)
          .map((c) => c.textContent.trim())
          .filter(Boolean)
          .join(attr === "textNodes" ? "\n" : "");
      return n.getAttribute?.(attr.replace(/^attr:/, "")) || "";
    });
  }
  function values(root, rule, nodes = false, base = "") {
    if (!rule) return [];
    validate(rule);
    rule = rule.trim();
    // The old regex:pattern##group syntax remains distinct from Legado ## replacement.
    const legacyRegex = rule.startsWith("regex:");
    const marker = legacyRegex ? -1 : rule.indexOf("##");
    const expr = marker >= 0 ? rule.slice(0, marker) : rule;
    const suffix = marker >= 0 ? rule.slice(marker + 2) : null;
    function evaluate(expression) {
      for (const delimiter of ["||", "|", "&&", "%%"]) {
        if (
          delimiter === "|" &&
          /^(?:@xpath:|\/|\.\/|regex:|:)/i.test(expression.trim())
        )
          continue;
        const parts = split(expression, delimiter);
        if (parts.length < 2) continue;
        if (delimiter === "||" || delimiter === "|") {
          for (const part of parts) {
            const found = evaluate(part.trim()).filter(
              (v) => v != null && String(v).trim(),
            );
            if (found.length) return found;
          }
          return [];
        }
        const arrays = parts.map((p) => evaluate(p.trim()));
        if (delimiter === "&&") return arrays.flat();
        const result = [];
        for (let i = 0; arrays.some((a) => i < a.length); i++)
          for (const a of arrays) if (i < a.length) result.push(a[i]);
        return result;
      }
      return expression
        ? branch(root, expression, nodes, base)
        : [serialize(root)];
    }
    let result = evaluate(expr);
    if (suffix != null)
      result = result.map((v) =>
        replace(typeof v === "object" && v.nodeType ? serialize(v) : v, suffix),
      );
    return result
      .filter((v) => v != null && (typeof v !== "string" || v.trim()))
      .slice(0, 10000);
  }
  const select = (root, rule, list = false, base = "") => {
    const found = values(root, rule, list, base);
    return list
      ? found
      : found
          .map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v)))
          .join("\n")
          .trim();
  };
  return { select, values, parse, validate, replace, split };
})();
