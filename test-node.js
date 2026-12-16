/* Node test for diagram-kit: four layouts, and the properties that make an SVG
 * safe to commit — escaping, bounds, determinism, and an error with a line number
 * instead of a silently missing arrow. */
const path = require("path");
const D = require(path.join(__dirname, "diagram-kit.js"));

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (detail ? "  — " + detail : "")); }
}
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  ok(name, g === w, "got " + g + " want " + w);
}

const FLOW = `flow
a [Receive order]
b {Stock available?}
a -> b
b -> c [Allocate batch] : yes
b -> d [Back-order] : no
c -> e [Dispense]
d -> e
e -> b : restock`;
const MIND = `mindmap
Hospital
  Clinical
    OPD
    IPD
  Pharmacy
    Stock
    Billing`;
const ER = `er
Patient { id PK, name, dob }
Visit { id PK, patient_id FK, date }
Patient ||--o{ Visit : attends`;
const SEQ = `sequence
Reception -> Doctor : case no
Doctor -> Pharmacy : prescription
Pharmacy -> Doctor : dispensed
Doctor -> Reception : closed`;

/* -------------------------------------------------------------- structure */

eq("a flow parses its nodes", D.parse(FLOW).nodes.map(n => n.label),
  ["Receive order", "Stock available?", "Allocate batch", "Back-order", "Dispense"]);
eq("a brace makes a decision", D.parse(FLOW).nodes[1].shape, "diamond");
eq("an arrow that declares its target names it", D.parse(FLOW).nodes[2].label, "Allocate batch");
eq("the arrow's own label follows the colon", D.parse(FLOW).edges[1].label, "yes");
eq("an edge with no label has none", D.parse(FLOW).edges[0].label, null);
eq("a retry loop is not an error", D.parse(FLOW).errors, []);

eq("a mindmap keeps its depth", (function () {
  const r = D.parse(MIND).root;
  return [r.label, r.children.length, r.children[0].children.length, r.children[1].children[1].label];
})(), ["Hospital", 2, 2, "Billing"]);

eq("an ER entity keeps its fields", D.parse(ER).entities[0].fields.map(f => f.name + ":" + f.note),
  ["id:PK", "name:", "dob:"]);
eq("a crow's foot is many, a plain line is one", D.parse(ER).relations[0].cardinality, "N");

eq("participants come out in order of first mention", D.parse(SEQ).actors.map(a => a.name),
  ["Reception", "Doctor", "Pharmacy"]);
eq("a message carries its text", D.parse(SEQ).messages[0].text, "case no");

/* ---------------------------------------------------------------- renders */

["flow", "mindmap", "er", "sequence"].forEach((kind, i) => {
  const src = [FLOW, MIND, ER, SEQ][i];
  const r = D.render(src);
  ok(kind + " renders", r.kind === kind && /^<svg /.test(r.svg) && /<\/svg>$/.test(r.svg), r.kind);
  ok(kind + " has no errors", r.errors.length === 0, JSON.stringify(r.errors));
  ok(kind + " is deterministic", D.render(src).svg === r.svg);
  ok(kind + " declares a viewBox", /viewBox="0 0 [\d.]+ [\d.]+"/.test(r.svg));
});

/* --------------------------------------------------------------- escaping */

const NASTY = 'flow\na [<script>alert(1)</script>]\nb [& "quotes" \'apostrophe\']\na -> b';
const nasty = D.render(NASTY);
ok("a script tag in a label is escaped, not emitted", nasty.svg.indexOf("<script>") === -1, "raw <script> found");
ok("the escaped form is present", nasty.svg.indexOf("&lt;script&gt;") !== -1);
ok("an ampersand is escaped once", nasty.svg.indexOf("&amp;") !== -1 && nasty.svg.indexOf("&amp;amp;") === -1);
ok("a quote cannot close an attribute", nasty.svg.indexOf("&quot;") !== -1);

const nastyMind = D.render("mindmap\nRoot\n  <img onerror=x>");
ok("a mindmap label is escaped", nastyMind.svg.indexOf("<img") === -1);
const nastyER = D.render("er\nA { <b>x</b> }");
ok("an ER field is escaped", nastyER.svg.indexOf("<b>") === -1);
const nastySeq = D.render("sequence\nA -> B : <i>hi</i>");
ok("a sequence message is escaped", nastySeq.svg.indexOf("<i>hi</i>") === -1);

/* ----------------------------------------------------------------- bounds */

function viewBox(svg) {
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}

function outside(svg) {
  const vb = viewBox(svg);
  const bad = [];
  const rect = /<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g;
  let m;
  while ((m = rect.exec(svg))) {
    const x = Number(m[1]), y = Number(m[2]), w = Number(m[3]), h = Number(m[4]);
    if (x < -0.5 || y < -0.5 || x + w > vb.w + 0.5 || y + h > vb.h + 0.5) bad.push(["rect", x, y, w, h]);
  }
  const txt = /<text x="(-?[\d.]+)" y="(-?[\d.]+)"/g;
  while ((m = txt.exec(svg))) {
    const x = Number(m[1]), y = Number(m[2]);
    if (x < -0.5 || x > vb.w + 0.5 || y < -0.5 || y > vb.h + 0.5) bad.push(["text", x, y]);
  }
  return bad;
}

[FLOW, MIND, ER, SEQ].forEach((src, i) => {
  const svg = D.render(src).svg;
  const bad = outside(svg);
  ok(["flow", "mindmap", "er", "sequence"][i] + " draws nothing outside its viewBox", bad.length === 0, JSON.stringify(bad.slice(0, 3)));
});

/* ------------------------------------------------------------- no overlap */

const flowModel = D.render(FLOW).model.nodes;
let overlaps = 0;
for (let i = 0; i < flowModel.length; i++) {
  for (let j = i + 1; j < flowModel.length; j++) {
    const a = flowModel[i], b = flowModel[j];
    const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    if (hit) overlaps++;
  }
}
ok("no two flow boxes overlap", overlaps === 0, overlaps + " overlapping pair(s)");
ok("every flow node was placed", flowModel.every(n => typeof n.x === "number" && typeof n.y === "number"));

const erModel = D.render(ER).model.entities;
ok("ER entities do not overlap",
  !(erModel[0].x < erModel[1].x + erModel[1].w && erModel[1].x < erModel[0].x + erModel[0].w &&
    erModel[0].y < erModel[1].y + erModel[1].h && erModel[1].y < erModel[0].y + erModel[0].h));

/* ---------------------------------------------------------------- errors */

const badLine = D.render("flow\na [A]\nwhat is this\nb [B]\na -> b");
ok("an unknown line is reported", badLine.errors.length === 1, JSON.stringify(badLine.errors));
eq("the error carries the line number", badLine.errors[0].line, 3);
ok("the rest of the diagram still draws", badLine.svg.indexOf("B") !== -1);

const unknownKind = D.render("sequence-diagram\nA -> B : x");
ok("an unknown kind is refused", unknownKind.kind === null && unknownKind.errors.length === 1);
ok("and it names the kinds that exist", /flow, mindmap, er, sequence/.test(unknownKind.errors[0].detail), unknownKind.errors[0].detail);

const deepIndent = D.render("mindmap\nRoot\n      Too deep");
ok("an over-indented mindmap line is reported", deepIndent.errors.length === 1, JSON.stringify(deepIndent.errors));
eq("with its line number", deepIndent.errors[0].line, 3);

const badRel = D.render("er\nA { id }\nA ||--o{ Ghost");
ok("a relation to an undeclared entity is reported", badRel.errors.length === 1, JSON.stringify(badRel.errors));
ok("and names the entity", /Ghost/.test(badRel.errors[0].detail));

const noNodes = D.render("flow");
ok("a flow with no nodes says so", noNodes.errors.length >= 1);

/* ------------------------------------------------------------- edge cases */

const empty = D.render("");
ok("an empty source is not a broken SVG", empty.empty === true && /^<svg /.test(empty.svg));
ok("it says what is missing", /Nothing to draw/.test(empty.svg));

const comment = D.render("flow\n// a comment\na [A]");
ok("a comment line is skipped, not an error", comment.errors.length === 0);
ok("the node after it is drawn", comment.svg.indexOf("A") !== -1);

const selfMsg = D.render("sequence\nA -> A : think");
ok("a self-message draws", selfMsg.errors.length === 0 && selfMsg.svg.indexOf("<path") !== -1);

const longLabel = D.render("flow\na [" + "a very long label that must wrap ".repeat(4) + "]");
ok("a long label wraps instead of running off the page", outside(longLabel.svg).length === 0);
ok("and it becomes more than one line", longLabel.model.nodes[0].lines.length > 1);

/* --------------------------------------------------------------- palette */

const paper = D.render(FLOW, { palette: "paper" }).svg;
const slate = D.render(FLOW, { palette: "slate" }).svg;
ok("the two palettes differ", paper !== slate);
ok("paper is light", paper.indexOf('fill="#ffffff"') !== -1);
ok("slate is dark", slate.indexOf('fill="#0b1f26"') !== -1);
ok("an unknown palette falls back to paper", D.render(FLOW, { palette: "nope" }).svg.indexOf('fill="#ffffff"') !== -1);
ok("both palettes are exported", Object.keys(D.palettes).sort().join() === "paper,slate");

/* ------------------------------------------------------------------ scale */

const big = "flow\n" + Array.from({ length: 40 }, (_, i) => "n" + i + " [Node " + i + "]").join("\n") + "\n" +
  Array.from({ length: 39 }, (_, i) => "n" + i + " -> n" + (i + 1)).join("\n");
const bigRender = D.render(big);
ok("a 40-node chain renders", bigRender.model.nodes.length === 40 && outside(bigRender.svg).length === 0);
ok("a long chain is tall, not flat", viewBox(bigRender.svg).h > 40 * 40);

console.log("\n  " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
