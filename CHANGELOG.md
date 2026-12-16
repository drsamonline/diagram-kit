# Changelog

## 1.0.0 — 2026-12-16

**Four diagram kinds, text in and SVG out, with no dependencies.**

- `flow` — boxes, `{diamond}` decisions, `(rounded)` nodes, `a -> b`, `a -> b [Label] : edge label`,
  layered top to bottom by longest path. A cycle is a retry loop, not an error.
- `mindmap` — two spaces of indentation per level, tidy left-to-right, parent centred on its
  children.
- `er` — entities with fields and a note per field (`id PK`), relations with `1`/`N` read from
  the crow's foot.
- `sequence` — participants in order of first mention, calls, dashed returns, self-messages.
- `Diagram.render(source, opts)` returns `{svg, kind, errors}`; `Diagram.parse` returns the model
  for a host that owns its own renderer. Two palettes: `paper` and `slate`.
- `cli.js` — one file or a directory, `--palette`, `--check` (exit 1 on a parse error), `--outdir`.

### Fixed before 1.0.0, by looking at a rendered preview

| Defect | Why no assertion caught it |
|---|---|
| A diamond's label ran out through its own edge | the label was inside the *rect*, and the rect was not a diamond |
| Two arrows into one box landed on the same pixel and read as one thick arrow | geometry was correct; the picture was not |
| The ER verb overlapped the cardinality numbers and sat inside the entity box | every element was in bounds; three labels were within 40 px |

### Also fixed, by running it

- `a -> b [Label]` was rejected as "not a flow line" — the natural way to write a chain did not
  parse. An arrow that declares its target now names it.
- A crow's foot (`o{`) read as one-to-one, because the check looked for `||` on the wrong side.
- `-o` (one dash) wrote nothing, as it did in i18n-kit: the parser read `--o`.
