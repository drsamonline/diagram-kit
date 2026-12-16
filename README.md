# diagram-kit

<!-- visual:start -->
<p align="center">
  <img src="assets/readme/card.svg" alt="diagram-kit: text in the repository, SVG in the document — flow, mindmap, er and sequence, zero dependencies." width="100%">
</p>
<!-- visual:end -->

[![test](https://github.com/drsamonline/diagram-kit/actions/workflows/test.yml/badge.svg)](https://github.com/drsamonline/diagram-kit/actions/workflows/test.yml)
[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-blue)](LICENSE)

**A diagram in a document should be text in the repository, not a binary nobody can diff.**
Four kinds, one file, no dependencies: the same input gives the same bytes, so a diagram can be
reviewed like code and a diff says what changed.

| Kind | For | First line |
|---|---|---|
| `flow` | a process, a decision, a retry loop | `flow` |
| `mindmap` | a taxonomy, an outline, a table of contents | `mindmap` |
| `er` | a schema, and how the tables relate | `er` |
| `sequence` | who says what to whom, in order | `sequence` |

## Use it

```js
const Diagram = require("./diagram-kit.js");

const { svg, kind, errors } = Diagram.render(source, { palette: "slate" });
document.body.insertAdjacentHTML("beforeend", svg);   // or write it to a file
```

```sh
node cli.js examples/flow.diagram -o flow.svg
node cli.js examples/flow.diagram --palette slate -o flow-dark.svg
node cli.js examples/ --outdir out/       # every .diagram in a directory
node cli.js examples/ --check             # parse only; exit 1 on an error, for CI
```

## The four syntaxes

**flow** — boxes, a decision, arrows. An arrow may declare the node it points at, which is how a
chain is actually written:

```
flow
a [Receive order]
b {Stock available?}
a -> b
b -> c [Allocate batch] : yes
b -> d [Back-order] : no
c -> e [Dispense]
d -> e
e -> b : restock          // a retry loop is not an error
```

**mindmap** — indentation is the tree. Two spaces per level:

```
mindmap
Hospital
  Clinical
    OPD
    IPD
  Pharmacy
    Stock
```

**er** — entities with fields, then relations. `||` is one, `o{` is many:

```
er
Patient { id PK, name, dob }
Visit { id PK, patient_id FK, date }
Patient ||--o{ Visit : attends
```

**sequence** — participants are whoever is mentioned first:

```
sequence
Reception -> Doctor : case no
Doctor -> Pharmacy : prescription
Pharmacy -> Doctor : dispensed
```

`->` is a call, `-->` is a return (dashed), `->>` / `-->>` mark an asynchronous message.

## The three properties, each tested

| Property | Why |
|---|---|
| **Every label is escaped** | A label is data. `<script>alert(1)</script>` in a label prints as that text, and the SVG is safe to paste into a page |
| **Nothing is drawn outside the viewBox** | A node half off the canvas is a diagram that looks broken in a PDF. Every rect and every text baseline is checked against the declared box |
| **A line it does not understand is an error with its line number** | A diagram silently missing an arrow is worse than one that refuses to draw. The rest of the diagram still renders, and `--check` exits 1 so a build can gate on it |

## Verified

```
node test-node.js    65 passed, 0 failed   # four layouts, escaping, bounds, determinism, no overlap
node test-cli.js     19 passed, 0 failed   # the CLI, driven as a binary
node cli.js examples/ --check              # every example parses
```

Three of these were found by **rendering the SVG and looking at it**, which no assertion in the
first version would have caught:

| What the preview showed | Fix |
|---|---|
| A diamond's label ran out through its own edge — a diamond loses half its width to its points | the diamond's text is measured at 1.62× and the shape is sized to it |
| Two arrows into one box landed on the same pixel and read as one thick arrow | converging arrows are fanned across the target's width |
| The ER verb sat on top of the cardinality numbers, and the label landed inside the entity box | the ends carry `1`/`N`, the middle carries the verb, above the line |

## Consumers

- **knowledge** — a note can carry a diagram without a binary asset.
- **docs and READMEs** — the card at the top of this page is hand-drawn SVG; the ones inside
  `examples/` are the kit's own output, and they are committed so a change to the layout shows
  up in the diff.
- **art-kit / lini** — `render()` returns a string, so a host that already owns a renderer can
  take the model instead (`Diagram.parse(source)`).

## Honest limits

- **Layout is deliberately simple**: longest-path layers for a flow, a grid for ER, a tidy
  left-to-right tree for a mindmap. There is no crossing minimisation and no edge routing
  around boxes — a graph with many crossings will show them. That is the cost of zero
  dependencies, and for a document diagram it is the right trade.
- **Text is measured, not rendered**: 0.58 em per character. It is within a few percent of every
  sans-serif at these sizes, and it is why the output is byte-deterministic. A font with very
  wide glyphs will look tight.
- **Not Mermaid.** The syntax overlaps where it is obvious and differs where Mermaid guesses; a
  Mermaid file will not render, and this kit does not pretend to read one.
- Plurals, subgraphs, notes on nodes and click handlers do not exist. A diagram is a picture.

## Licence

PolyForm Noncommercial 1.0.0. (c) 2026 Dr Sohil Momin.
