#!/usr/bin/env node
/* cli.js — a .diagram file in, an .svg file out.
 *
 *   node cli.js examples/flow.diagram -o flow.svg
 *   node cli.js examples/flow.diagram --palette slate -o flow-dark.svg
 *   node cli.js examples/ --outdir out/          # every .diagram in a directory
 *   node cli.js examples/flow.diagram --check    # parse only; exit 1 on an error
 *
 * Exit 0 ok, 1 the source has an error (reported with its line number), 2 bad
 * usage. A diagram with a parse error still writes its SVG — a picture with one
 * arrow missing is more useful than no picture — but the exit code says so, so a
 * build can refuse it.
 */
const fs = require("fs");
const path = require("path");
const Diagram = require("./diagram-kit.js");

function arg(name, dflt) {
  const i = process.argv.indexOf("--" + name);
  if (i === -1) return dflt;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}
function flag(name) { return process.argv.includes("--" + name); }
function outFile() {
  const i = process.argv.indexOf("-o");
  if (i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("-")) return process.argv[i + 1];
  return arg("out", null) || arg("o", null);
}

function renderOne(file, out, opts) {
  const src = fs.readFileSync(file, "utf8");
  const r = Diagram.render(src, opts);
  fs.writeFileSync(out, r.svg);
  const rel = path.basename(out);
  if (r.errors.length) {
    r.errors.forEach(e => console.error("  line " + e.line + ": " + e.detail));
    console.error(rel + " written with " + r.errors.length + " error(s) — " + (r.kind || "unknown kind"));
    return 1;
  }
  console.log(rel + "  " + r.kind + "  " + r.svg.length + " bytes");
  return 0;
}

function main() {
  const target = process.argv[2];
  if (!target || target === "--help" || target === "-h") {
    console.log(fs.readFileSync(__filename, "utf8").split("*/")[0].split("\n").slice(1).join("\n").replace(/^ \* ?/gm, ""));
    return 0;
  }
  if (!fs.existsSync(target)) { console.error("diagram-kit: no such file or directory: " + target); return 2; }

  const opts = { palette: String(arg("palette", "paper")), fontSize: Number(arg("font-size", 13)) };
  if (!Diagram.palettes[opts.palette]) {
    console.error("diagram-kit: unknown palette '" + opts.palette + "' — have " + Object.keys(Diagram.palettes).join(", "));
    return 2;
  }

  if (flag("check")) {
    const files = fs.statSync(target).isDirectory()
      ? fs.readdirSync(target).filter(f => f.endsWith(".diagram")).map(f => path.join(target, f))
      : [target];
    let bad = 0;
    for (const f of files) {
      const r = Diagram.render(fs.readFileSync(f, "utf8"), opts);
      if (r.errors.length) {
        bad++;
        r.errors.forEach(e => console.error(path.basename(f) + " line " + e.line + ": " + e.detail));
      } else {
        console.log(path.basename(f) + "  " + r.kind + "  ok");
      }
    }
    if (bad) { console.error("\n" + bad + " file(s) with errors"); return 1; }
    return 0;
  }

  const outdir = arg("outdir", null);
  if (fs.statSync(target).isDirectory()) {
    if (!outdir) { console.error("diagram-kit: a directory needs --outdir"); return 2; }
    fs.mkdirSync(String(outdir), { recursive: true });
    const files = fs.readdirSync(target).filter(f => f.endsWith(".diagram"));
    let code = 0;
    for (const f of files) {
      const out = path.join(String(outdir), f.replace(/\.diagram$/, ".svg"));
      code = renderOne(path.join(target, f), out, opts) || code;
    }
    return code;
  }

  const out = outFile();
  if (!out) { console.error("diagram-kit: give -o out.svg"); return 2; }
  return renderOne(target, String(out), opts);
}

try {
  process.exit(main());
} catch (e) {
  console.error("diagram-kit: " + (e && e.message ? e.message : String(e)));
  process.exit(2);
}
