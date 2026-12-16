# Security

## What this kit touches

Text in, SVG out. It reads a `.diagram` file and writes a string. It executes nothing it reads.

## The one risk worth naming

An SVG is **rendered by a browser**, so a label is untrusted input in the same way a query string
is. Two things follow, and both are tested:

- **Every label is escaped** before it reaches the document — `&`, `<`, `>`, `"`, `'`. A label
  containing `<script>` prints as text. The test asserts the raw tag is absent from the output,
  not that an escape function was called.
- **No foreign content is emitted.** There is no `<foreignObject>`, no `<use href>` to an external
  file, no `<image>`, and no `<script>`. An SVG from this kit is shapes and text.

A host that inserts the SVG into a page should insert it as markup from this kit's own output —
which is what the kit returns — rather than by string-concatenating a label into an SVG template
of its own.

## Reporting

Email **sohilmomin2000@gmail.com** with the subject `[SECURITY] diagram-kit`. Please do not open a
public issue for a vulnerability.
