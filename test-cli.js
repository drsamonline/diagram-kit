/* Node test for the diagram CLI: a file in, an SVG out, and an error that a
 * build can gate on. The library tests cannot see an argument that is parsed but
 * never used, so the binary is driven here for real. */
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const CLI = path.join(__dirname, "cli.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "diagram-cli-"));
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (detail ? "  — " + detail : "")); }
}
function run(args) {
  const r = spawnSync(process.execPath, [CLI].concat(args), { cwd: dir, encoding: "utf8" });
  return { code: r.status, out: r.stdout || "", err: r.stderr || "" };
}

fs.mkdirSync(path.join(dir, "src"));
fs.writeFileSync(path.join(dir, "src", "a.diagram"), "flow\na [A]\nb [B]\na -> b\n");
fs.writeFileSync(path.join(dir, "src", "b.diagram"), "sequence\nX -> Y : hi\n");
fs.writeFileSync(path.join(dir, "bad.diagram"), "flow\na [A]\nthis is not a line\nb [B]\na -> b\n");
fs.writeFileSync(path.join(dir, "unknown.diagram"), "pancake\nflip\n");

let r = run(["src/a.diagram", "-o", "a.svg"]);
ok("a single file renders", r.code === 0, r.err);
ok("-o actually writes the file", fs.existsSync(path.join(dir, "a.svg")), r.err);
ok("the SVG is an SVG", /^<svg /.test(fs.readFileSync(path.join(dir, "a.svg"), "utf8")));
ok("the CLI reports the kind and the size", /a\.svg\s+flow\s+\d+ bytes/.test(r.out), r.out);

r = run(["src/a.diagram", "--palette", "slate", "-o", "dark.svg"]);
ok("a palette can be chosen", fs.readFileSync(path.join(dir, "dark.svg"), "utf8").indexOf("#0b1f26") !== -1);

r = run(["src/a.diagram", "--palette", "chartreuse", "-o", "x.svg"]);
ok("an unknown palette exits 2", r.code === 2, String(r.code));
ok("and names the ones that exist", /paper, slate/.test(r.err), r.err);

r = run(["src/", "--outdir", "out"]);
ok("a directory renders every file", r.code === 0, r.err);
ok("both SVGs were written", fs.existsSync(path.join(dir, "out", "a.svg")) && fs.existsSync(path.join(dir, "out", "b.svg")));

r = run(["src/", "--check"]);
ok("check passes a clean directory", r.code === 0, r.err);
ok("check names each kind", /a\.diagram\s+flow\s+ok/.test(r.out), r.out);

r = run(["bad.diagram", "--check"]);
ok("check fails on a parse error", r.code === 1, String(r.code));
ok("check reports the line number", /bad\.diagram line 3:/.test(r.err), r.err);

r = run(["bad.diagram", "-o", "bad.svg"]);
ok("a diagram with an error still writes its SVG", fs.existsSync(path.join(dir, "bad.svg")));
ok("…but the exit code says so", r.code === 1, String(r.code));

r = run(["unknown.diagram", "-o", "u.svg"]);
ok("an unknown kind writes an explanatory SVG", fs.readFileSync(path.join(dir, "u.svg"), "utf8").indexOf("must name the diagram") !== -1);
ok("and exits 1", r.code === 1, String(r.code));

r = run(["src/a.diagram"]);
ok("no -o is a usage error, not a silent success", r.code === 2, String(r.code));

r = run(["nope.diagram", "-o", "x.svg"]);
ok("a missing file exits 2", r.code === 2, String(r.code));

fs.rmSync(dir, { recursive: true, force: true });
console.log("\n  " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
