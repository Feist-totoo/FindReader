const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const result = spawnSync(
  process.execPath,
  [
    path.join(__dirname, "../node_modules/web-ext/bin/web-ext.js"),
    "lint",
    "--source-dir",
    "src",
    "--output",
    "json",
  ],
  { cwd: path.join(__dirname, ".."), encoding: "utf8" },
);
if (!result.stdout.trim()) {
  console.error(result.stderr);
  process.exit(1);
}
const report = JSON.parse(result.stdout);
const vendorLines =
  fs
    .readFileSync(path.join(__dirname, "../src/vendor/Readability.js"), "utf8")
    .split("\n").length + 2;
const unexpected = (report.warnings || []).filter(
  (w) =>
    !(
      w.code === "UNSAFE_VAR_ASSIGNMENT" &&
      (/^vendor\/(Readability|purify)\.js$/.test(w.file) ||
        (w.file === "extractor-function.js" && w.line <= vendorLines))
    ),
);
console.log(JSON.stringify(report, null, 2));
if ((report.errors || []).length || unexpected.length) process.exit(1);
console.log(
  "No errors or first-party warnings. Upstream DOM parsing warnings retained for review; extracted HTML is sanitized by DOMPurify before display.",
);
