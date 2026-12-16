/* diagram-kit — text to SVG: flow, mindmap, ER and sequence. Zero dependencies.
 *
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * (c) 2026 Dr Sohil Momin
 *
 * A diagram in a document should be text in the repository, not a binary nobody
 * can diff. This kit turns a small, boring syntax into a deterministic SVG:
 * the same input gives the same bytes, so a diagram can be reviewed like code.
 *
 *   flow          boxes and arrows, top to bottom
 *   mindmap       indentation becomes a tree, left to right
 *   er            entities with fields, and the relations between them
 *   sequence      participants and messages, in order
 *
 * Three rules the kit keeps, because each one is a defect in other diagram tools:
 * every label is escaped (a label is data, and `<script>` in a label must print
 * as text); nothing is drawn outside the viewBox; and a line the parser does not
 * understand is reported with its number rather than silently dropped — a
 * diagram missing an arrow is worse than one that refuses to draw.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Diagram = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var K = { version: "1.0.0" };

  /* ---------------------------------------------------------------- palette */

  var PALETTES = {
    /* Paper and ink, for a document. */
    paper: { bg: "#ffffff", ink: "#12232b", line: "#4a6470", fill: "#f4f7f8", accent: "#0f6e6e", muted: "#6b8189", note: "#8a6a1f" },
    /* Dark, for a slide. */
    slate: { bg: "#0b1f26", ink: "#eaf4f4", line: "#5c8894", fill: "#12333d", accent: "#7fd1c8", muted: "#9fc4c4", note: "#e0c07a" }
  };

  /* ---------------------------------------------------------------- helpers */

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* A proportional-font width, deliberately crude: 0.58 em per character is
   * within a few percent of every sans-serif at 11-16 px, and a layout that is
   * 4 px wrong is invisible while a layout that measures by rendering is not
   * deterministic. */
  function measure(text, size) { return String(text == null ? "" : text).length * size * 0.58; }

  function wrap(text, size, maxWidth) {
    var words = String(text == null ? "" : text).split(/\s+/).filter(Boolean);
    if (!words.length) return [""];
    var lines = [], line = "";
    words.forEach(function (w) {
      var next = line ? line + " " + w : w;
      if (measure(next, size) > maxWidth && line) { lines.push(line); line = w; }
      else line = next;
    });
    if (line) lines.push(line);
    return lines;
  }

  function round(n) { return Math.round(n * 100) / 100; }

  function parseError(line, message) { return { kind: "parse", line: line, detail: message }; }

  /* --------------------------------------------------------------- parsing */

  var KINDS = ["flow", "mindmap", "er", "sequence"];

  function parse(text) {
    var raw = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
    var lines = raw.map(function (l, i) { return { text: l, no: i + 1 }; })
      .filter(function (l) { return l.text.trim() && l.text.trim().slice(0, 2) !== "//"; });
    if (!lines.length) return { kind: null, errors: [], empty: true };

    var head = lines[0].text.trim().toLowerCase();
    if (KINDS.indexOf(head) === -1) {
      return {
        kind: null, empty: false,
        errors: [parseError(lines[0].no, "the first line must name the diagram: " + KINDS.join(", "))]
      };
    }
    var rest = lines.slice(1);
    var parsed = { flow: parseFlow, mindmap: parseMindmap, er: parseER, sequence: parseSequence }[head](rest);
    parsed.kind = head;
    parsed.errors = parsed.errors || [];
    parsed.empty = false;
    return parsed;
  }

  function nodeId(s) { return String(s).trim().replace(/[^\w.-]/g, "_"); }

  function parseFlow(lines) {
    var nodes = [], byId = {}, edges = [], errors = [];
    function node(id, label, shape) {
      id = nodeId(id);
      if (byId[id]) {
        if (label && !byId[id].label) byId[id].label = label;
        if (shape) byId[id].shape = shape;
        return byId[id];
      }
      var n = { id: id, label: label == null ? id : label, shape: shape || "box", order: nodes.length };
      byId[id] = n; nodes.push(n); return n;
    }
    lines.forEach(function (l) {
      var t = l.text.trim();
      /* `a [Label]`, `b {Decision?}`, `c (Rounded)` — a node declared with a shape. */
      var decl = /^([\w.-]+)\s*(?:\[([^\]]*)\]|\{([^}]*)\}|\(([^)]*)\))\s*$/.exec(t);
      if (decl) {
        var shape = decl[2] !== undefined ? "box" : decl[3] !== undefined ? "diamond" : "round";
        node(decl[1], (decl[2] || decl[3] || decl[4] || "").trim(), shape);
        return;
      }
      /* `a -> b [Label]` — the arrow declares the target *and* its text, which is
       * how a chain is actually written. The bracket belongs to the target node,
       * not to the arrow (the arrow's own label follows a colon). */
      var declEdge = /^([\w.-]+)\s*--?>\s*([\w.-]+)\s*(?:\[([^\]]*)\]|\{([^}]*)\}|\(([^)]*)\))\s*(?::\s*(.*))?$/.exec(t);
      if (declEdge) {
        var tshape = declEdge[3] !== undefined ? "box" : declEdge[4] !== undefined ? "diamond" : "round";
        var tlabel = (declEdge[3] || declEdge[4] || declEdge[5] || "").trim();
        var fromN = node(declEdge[1]);
        var toN = node(declEdge[2], tlabel || null, tlabel ? tshape : null);
        edges.push({ from: fromN.id, to: toN.id, label: (declEdge[6] || "").trim() || null });
        return;
      }
      /* `a -> b`, `a --> b : label` */
      var edge = /^([\w.-]+)\s*-->\s*([\w.-]+)\s*(?::\s*(.*))?$/.exec(t) || /^([\w.-]+)\s*->\s*([\w.-]+)\s*(?::\s*(.*))?$/.exec(t);
      if (edge) {
        var from = node(edge[1]), to = node(edge[2]);
        edges.push({ from: from.id, to: to.id, label: (edge[3] || "").trim() || null });
        return;
      }
      /* a bare word is a node, which is how a chain is written quickly */
      if (/^[\w.-]+$/.test(t)) { node(t); return; }
      errors.push(parseError(l.no, "not a flow line: " + t));
    });
    if (!nodes.length) errors.push(parseError(lines.length ? lines[0].no : 1, "the diagram has no nodes"));
    return { nodes: nodes, edges: edges, errors: errors };
  }

  function parseMindmap(lines) {
    var root = null, stack = [], errors = [];
    lines.forEach(function (l) {
      var indentMatch = /^(\s*)(.*)$/.exec(l.text);
      var depth = Math.floor(indentMatch[1].replace(/\t/g, "  ").length / 2);
      var label = indentMatch[2].trim();
      if (label.slice(0, 2) === "- ") label = label.slice(2).trim();
      var item = { label: label, depth: depth, children: [] };
      if (!root) {
        if (depth !== 0) { errors.push(parseError(l.no, "the first line of a mindmap is the root and must not be indented")); }
        root = item; stack = [item]; return;
      }
      while (stack.length > depth) stack.pop();
      if (stack.length < depth) {
        errors.push(parseError(l.no, "indented more than one level past its parent: " + label));
        depth = stack.length;
      }
      var parent = stack[depth - 1];
      if (!parent) { errors.push(parseError(l.no, "no parent to attach to: " + label)); return; }
      parent.children.push(item);
      stack = stack.slice(0, depth);
      stack.push(item);
    });
    return { root: root, errors: errors };
  }

  function parseER(lines) {
    var entities = [], byName = {}, relations = [], errors = [];
    lines.forEach(function (l) {
      var t = l.text.trim();
      var ent = /^([\w.-]+)\s*\{(.*)\}\s*$/.exec(t);
      if (ent) {
        var name = ent[1];
        var fields = ent[2].split(",").map(function (f) { return f.trim(); }).filter(Boolean).map(function (f) {
          var m = /^([\w.-]+)\s*(.*)$/.exec(f);
          return { name: m ? m[1] : f, note: m && m[2] ? m[2].trim() : "" };
        });
        if (byName[name]) { byName[name].fields = fields; return; }
        var e = { name: name, fields: fields };
        byName[name] = e; entities.push(e);
        return;
      }
      var rel = /^([\w.-]+)\s*([|}{o<>-]+)--([|}{o<>-]+)\s*([\w.-]+)\s*(?::\s*(.*))?$/.exec(t);
      if (rel) {
        relations.push({
          from: rel[1], to: rel[4],
          left: rel[2], right: rel[3],
          label: (rel[5] || "").trim() || null,
          /* The crow's foot is a brace: `o{`, `|{`, `}{` mean many, `||` means one.
           * Testing for "||" on the right was the first version's bug — it read
           * every relationship as one-to-one. */
          cardinality: (/[{}]/.test(rel[3]) ? "N" : "1")
        });
        return;
      }
      errors.push(parseError(l.no, "not an entity or a relation: " + t));
    });
    relations.forEach(function (r) {
      if (!byName[r.from]) errors.push({ kind: "parse", line: 0, detail: "relation names an entity that is not declared: " + r.from });
      if (!byName[r.to]) errors.push({ kind: "parse", line: 0, detail: "relation names an entity that is not declared: " + r.to });
    });
    return { entities: entities, relations: relations, errors: errors };
  }

  function parseSequence(lines) {
    var actors = [], byName = {}, messages = [], errors = [];
    function actor(name) {
      if (!byName[name]) { byName[name] = { name: name, order: actors.length }; actors.push(byName[name]); }
      return byName[name];
    }
    lines.forEach(function (l) {
      var t = l.text.trim();
      var msg = /^([\w.-]+)\s*(-->>|->>|-->|->)\s*([\w.-]+)\s*(?::\s*(.*))?$/.exec(t);
      if (msg) {
        actor(msg[1]); actor(msg[3]);
        messages.push({
          from: msg[1], to: msg[3],
          text: (msg[4] || "").trim(),
          dashed: msg[2].indexOf("--") === 0,
          async: msg[2].indexOf(">>") !== -1
        });
        return;
      }
      if (/^[\w.-]+$/.test(t)) { actor(t); return; }
      errors.push(parseError(l.no, "not a participant or a message: " + t));
    });
    return { actors: actors, messages: messages, errors: errors };
  }

  /* ---------------------------------------------------------------- layout */

  function svgOpen(w, h, pal) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + round(w) + " " + round(h) +
      '" width="' + round(w) + '" height="' + round(h) + '" font-family="Inter, Segoe UI, Helvetica, Arial, sans-serif" role="img">' +
      '<rect width="' + round(w) + '" height="' + round(h) + '" fill="' + pal.bg + '"/>';
  }

  function textEl(x, y, str, opts) {
    opts = opts || {};
    return '<text x="' + round(x) + '" y="' + round(y) + '" font-size="' + (opts.size || 13) +
      '" fill="' + (opts.fill || "#000") + '"' +
      (opts.anchor ? ' text-anchor="' + opts.anchor + '"' : "") +
      (opts.weight ? ' font-weight="' + opts.weight + '"' : "") +
      (opts.mono ? ' font-family="ui-monospace, Menlo, monospace"' : "") +
      ">" + esc(str) + "</text>";
  }

  function lines(block, cx, y, size, fill, anchor) {
    return block.map(function (l, i) { return textEl(cx, y + i * (size + 3), l, { size: size, fill: fill, anchor: anchor }); }).join("");
  }

  function arrow(x1, y1, x2, y2, colour, dashed) {
    return '<line x1="' + round(x1) + '" y1="' + round(y1) + '" x2="' + round(x2) + '" y2="' + round(y2) +
      '" stroke="' + colour + '" stroke-width="1.6"' + (dashed ? ' stroke-dasharray="5 4"' : "") +
      ' marker-end="url(#arrow)"/>';
  }

  function defs(pal) {
    return "<defs><marker id=\"arrow\" viewBox=\"0 0 10 10\" refX=\"9\" refY=\"5\" markerWidth=\"7\" markerHeight=\"7\" orient=\"auto-start-reverse\">" +
      '<path d="M 0 0 L 10 5 L 0 10 z" fill="' + pal.line + '"/></marker></defs>';
  }

  /* ------------------------------------------------------------------ flow */

  function layoutFlow(model, opts) {
    var pal = opts.palette;
    var size = opts.fontSize;
    var padX = 16, padY = 12, gapX = 44, gapY = 58;
    var nodes = model.nodes;

    /* Widest label wins, so a column of boxes lines up. */
    nodes.forEach(function (n) {
      /* A diamond loses half its width to its points, so its text needs about
       * 1.6x the room of a box or the label runs out through the edge — which is
       * exactly what the first rendered preview showed. */
      var factor = n.shape === "diamond" ? 1.62 : 1;
      n.lines = wrap(n.label, size, opts.maxLabelWidth / factor);
      var textW = Math.max.apply(null, n.lines.map(function (l) { return measure(l, size); }));
      n.w = Math.max(n.shape === "diamond" ? 150 : 96, Math.min(opts.maxLabelWidth, textW) * factor + padX * 2);
      n.h = n.lines.length * (size + 3) + padY * 2 - 3;
      if (n.shape === "diamond") n.h = Math.max(n.h * 1.5, 66);
    });

    /* Longest-path layering. A cycle is not an error in a flow diagram — it is a
     * retry loop — so a node already placed keeps the deeper layer it reached. */
    var layer = {}, incoming = {};
    nodes.forEach(function (n) { layer[n.id] = 0; incoming[n.id] = 0; });
    model.edges.forEach(function (e) { incoming[e.to] = (incoming[e.to] || 0) + 1; });
    var roots = nodes.filter(function (n) { return !incoming[n.id]; });
    if (!roots.length && nodes.length) roots = [nodes[0]];
    var queue = roots.map(function (n) { return n.id; }), guard = 0;
    while (queue.length && guard++ < nodes.length * nodes.length + 100) {
      var id = queue.shift();
      model.edges.filter(function (e) { return e.from === id; }).forEach(function (e) {
        var want = layer[id] + 1;
        if (want > layer[e.to]) { layer[e.to] = want; queue.push(e.to); }
      });
    }

    var rows = {};
    nodes.forEach(function (n) { (rows[layer[n.id]] = rows[layer[n.id]] || []).push(n); });
    var layerKeys = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });

    var widest = 0;
    layerKeys.forEach(function (k) {
      var total = rows[k].reduce(function (s, n) { return s + n.w; }, 0) + gapX * (rows[k].length - 1);
      widest = Math.max(widest, total);
    });
    var width = widest + opts.margin * 2;
    var y = opts.margin, rowY = {};
    layerKeys.forEach(function (k) {
      var total = rows[k].reduce(function (s, n) { return s + n.w; }, 0) + gapX * (rows[k].length - 1);
      var x = (width - total) / 2;
      var h = Math.max.apply(null, rows[k].map(function (n) { return n.h; }));
      rows[k].forEach(function (n) {
        n.x = x; n.y = y + (h - n.h) / 2; x += n.w + gapX;
      });
      rowY[k] = { y: y, h: h };
      y += h + gapY;
    });
    var height = y - gapY + opts.margin;

    var out = [svgOpen(width, height, pal), defs(pal)];
    model.edges.forEach(function (e) {
      var a = nodes.filter(function (n) { return n.id === e.from; })[0];
      var b = nodes.filter(function (n) { return n.id === e.to; })[0];
      if (!a || !b) return;
      var down = b.y >= a.y;
      var x1 = a.x + a.w / 2, y1 = down ? a.y + a.h : a.y;
      var x2 = b.x + b.w / 2, y2 = down ? b.y : b.y + b.h;
      /* Two arrows into one box otherwise land on the same pixel and read as one
       * thick arrow. Fan them across the target's width instead. */
      var into = model.edges.filter(function (other) { return other.to === e.to; });
      if (into.length > 1) {
        var slot = into.indexOf(e), span = Math.min(b.w - 24, 18 * (into.length - 1));
        x2 = b.x + b.w / 2 + (into.length === 1 ? 0 : (slot / (into.length - 1) - 0.5) * span);
      }
      if (Math.abs(y2 - y1) < 8) {
        /* Same layer: go round the side rather than through the boxes. */
        x1 = a.x + a.w; y1 = a.y + a.h / 2;
        x2 = b.x; y2 = b.y + b.h / 2;
      }
      out.push(arrow(x1, y1, x2, y2, pal.line, false));
      if (e.label) out.push(textEl((x1 + x2) / 2 + 6, (y1 + y2) / 2 - 4, e.label, { size: size - 2, fill: pal.muted }));
    });
    nodes.forEach(function (n) {
      if (n.shape === "diamond") {
        var cx = n.x + n.w / 2, cy = n.y + n.h / 2;
        out.push('<polygon points="' + [cx + "," + n.y, (n.x + n.w) + "," + cy, cx + "," + (n.y + n.h), n.x + "," + cy].map(function (p) { return round2(p); }).join(" ") +
          '" fill="' + pal.fill + '" stroke="' + pal.accent + '" stroke-width="1.6"/>');
      } else if (n.shape === "round") {
        out.push('<rect x="' + round(n.x) + '" y="' + round(n.y) + '" width="' + round(n.w) + '" height="' + round(n.h) +
          '" rx="' + round(Math.min(n.h / 2, 22)) + '" fill="' + pal.fill + '" stroke="' + pal.line + '" stroke-width="1.4"/>');
      } else {
        out.push('<rect x="' + round(n.x) + '" y="' + round(n.y) + '" width="' + round(n.w) + '" height="' + round(n.h) +
          '" rx="6" fill="' + pal.fill + '" stroke="' + pal.line + '" stroke-width="1.4"/>');
      }
      var ty = n.y + padY + size - 2;
      out.push(lines(n.lines, n.x + n.w / 2, ty, size, pal.ink, "middle"));
    });
    out.push("</svg>");
    return out.join("");
  }

  function round2(point) {
    var parts = String(point).split(",");
    return round(parts[0]) + "," + round(parts[1]);
  }

  /* --------------------------------------------------------------- mindmap */

  function layoutMindmap(model, opts) {
    var pal = opts.palette, size = opts.fontSize;
    var rows = [], cursor = 0;
    var colGap = opts.mindmapColumnGap;

    function walk(node, depth) {
      node.depth = depth;
      node.lines = wrap(node.label, depth === 0 ? size + 3 : size, opts.maxLabelWidth);
      node.w = Math.max.apply(null, node.lines.map(function (l) { return measure(l, size); })) + 22;
      node.h = Math.max(28, node.lines.length * (size + 3) + 10);
      if (!node.children.length) {
        node.y = cursor; cursor += node.h + 14;
      } else {
        node.children.forEach(function (c) { walk(c, depth + 1); });
        var first = node.children[0], last = node.children[node.children.length - 1];
        node.y = (first.y + last.y + last.h) / 2 - node.h / 2;
      }
      rows.push(node);
    }
    if (!model.root) return null;
    walk(model.root, 0);

    var columns = [];
    rows.forEach(function (n) { columns[n.depth] = Math.max(columns[n.depth] || 0, n.w); });
    var x = opts.margin;
    var colX = columns.map(function (w) { var at = x; x += w + colGap; return at; });
    rows.forEach(function (n) { n.x = colX[n.depth]; });

    var width = x - colGap + opts.margin;
    var height = Math.max(cursor + opts.margin * 2, 120);

    var out = [svgOpen(width, height, pal)];
    function edges(node) {
      node.children.forEach(function (c) {
        var x1 = node.x + node.w, y1 = node.y + node.h / 2;
        var x2 = c.x, y2 = c.y + c.h / 2;
        var mid = x1 + (x2 - x1) / 2;
        out.push('<path d="M ' + round(x1) + " " + round(y1) + " C " + round(mid) + " " + round(y1) + ", " + round(mid) + " " + round(y2) + ", " + round(x2) + " " + round(y2) +
          '" fill="none" stroke="' + pal.line + '" stroke-width="1.4"/>');
        edges(c);
      });
    }
    edges(model.root);
    rows.forEach(function (n) {
      var root0 = n.depth === 0;
      out.push('<rect x="' + round(n.x) + '" y="' + round(n.y) + '" width="' + round(n.w) + '" height="' + round(n.h) +
        '" rx="' + (root0 ? 14 : 8) + '" fill="' + (root0 ? pal.accent : pal.fill) + '" stroke="' + (root0 ? pal.accent : pal.line) + '" stroke-width="1.4"/>');
      out.push(lines(n.lines, n.x + 11, n.y + (n.h - (n.lines.length * (size + 3) - 3)) / 2 + size - 1,
        root0 ? size + 3 : size, root0 ? pal.bg : pal.ink, "start"));
    });
    out.push("</svg>");
    return out.join("");
  }

  /* -------------------------------------------------------------------- ER */

  function layoutER(model, opts) {
    var pal = opts.palette, size = opts.fontSize;
    var headH = 30, rowH = size + 8;
    var columns = opts.erColumns;

    model.entities.forEach(function (e) {
      e.w = Math.max(150, Math.max(measure(e.name, size + 2), Math.max.apply(null, e.fields.map(function (f) {
        return measure(f.name + (f.note ? "  " + f.note : ""), size);
      }).concat([0]))) + 24);
      e.h = headH + Math.max(1, e.fields.length) * rowH + 8;
    });

    /* A grid, filled in order: entities are few and the layout only has to be
     * readable, not optimal. Packing is what a graph-layout library is for, and
     * that is not worth a dependency in a document tool. */
    var colW = [], rows = [];
    model.entities.forEach(function (e, i) {
      var col = i % columns, row = Math.floor(i / columns);
      colW[col] = Math.max(colW[col] || 0, e.w);
      (rows[row] = rows[row] || []).push(e);
    });
    var colGap = model.relations.length ? 104 : 40;
    var colX = [], x = opts.margin;
    colW.forEach(function (w) { colX.push(x); x += w + colGap; });
    var width = x - colGap + opts.margin;
    var y = opts.margin, rowY = [];
    rows.forEach(function (list, ri) {
      var h = Math.max.apply(null, list.map(function (e) { return e.h; }));
      rowY[ri] = y;
      list.forEach(function (e, ci) {
        e.x = colX[ci]; e.y = y;
      });
      y += h + 46;
    });
    var height = y - 46 + opts.margin;

    var out = [svgOpen(width, height, pal), defs(pal)];
    model.entities.forEach(function (e) {
      out.push('<rect x="' + round(e.x) + '" y="' + round(e.y) + '" width="' + round(e.w) + '" height="' + round(e.h) +
        '" rx="8" fill="' + pal.fill + '" stroke="' + pal.line + '" stroke-width="1.4"/>');
      out.push('<path d="M ' + round(e.x) + " " + round(e.y + headH) + " L " + round(e.x + e.w) + " " + round(e.y + headH) +
        '" stroke="' + pal.line + '" stroke-width="1.2"/>');
      out.push(textEl(e.x + 12, e.y + 20, e.name, { size: size + 2, fill: pal.accent, weight: "700" }));
      e.fields.forEach(function (f, i) {
        var fy = e.y + headH + rowH * i + size + 2;
        out.push(textEl(e.x + 12, fy, f.name, { size: size, fill: pal.ink }));
        if (f.note) out.push(textEl(e.x + e.w - 12, fy, f.note, { size: size - 2, fill: pal.muted, anchor: "end" }));
      });
      if (!e.fields.length) out.push(textEl(e.x + 12, e.y + headH + size, "(no fields)", { size: size, fill: pal.muted }));
    });
    model.relations.forEach(function (r) {
      var a = model.entities.filter(function (e) { return e.name === r.from; })[0];
      var b = model.entities.filter(function (e) { return e.name === r.to; })[0];
      if (!a || !b) return;
      var aC = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, bC = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      var dx = bC.x - aC.x, dy = bC.y - aC.y;
      var from, to;
      if (Math.abs(dx) > Math.abs(dy)) {
        from = { x: dx > 0 ? a.x + a.w : a.x, y: aC.y };
        to = { x: dx > 0 ? b.x : b.x + b.w, y: bC.y };
      } else {
        from = { x: aC.x, y: dy > 0 ? a.y + a.h : a.y };
        to = { x: bC.x, y: dy > 0 ? b.y : b.y + b.h };
      }
      out.push(arrow(from.x, from.y, to.x, to.y, pal.line, false));
      /* The ends carry the cardinality, the middle carries the verb — three
       * labels within 40 px of each other read as one word. */
      out.push(textEl(from.x + (to.x - from.x) * 0.18, from.y + (to.y - from.y) * 0.18 - 6, "1", { size: size - 2, fill: pal.note, anchor: "middle" }));
      out.push(textEl(from.x + (to.x - from.x) * 0.82, from.y + (to.y - from.y) * 0.82 - 6, r.cardinality, { size: size - 2, fill: pal.note, anchor: "middle" }));
      if (r.label) {
        /* Above the line when it runs sideways, beside it when it runs down —
         * at +14 the label landed inside the entity box it pointed at. */
        var horizontal = Math.abs(to.x - from.x) > Math.abs(to.y - from.y);
        out.push(textEl((from.x + to.x) / 2 + (horizontal ? 0 : 8), (from.y + to.y) / 2 + (horizontal ? -14 : 4),
          r.label, { size: size - 2, fill: pal.muted, anchor: horizontal ? "middle" : "start" }));
      }
    });
    out.push("</svg>");
    return out.join("");
  }

  /* -------------------------------------------------------------- sequence */

  function layoutSequence(model, opts) {
    var pal = opts.palette, size = opts.fontSize;
    var gap = opts.sequenceGap, headH = 34, rowH = 42;
    var width = 0, xs = [];
    model.actors.forEach(function (a) {
      a.lines = wrap(a.name, size, opts.maxLabelWidth);
      a.w = Math.max.apply(null, a.lines.map(function (l) { return measure(l, size); })) + 28;
      a.x = width; width += a.w + gap;
    });
    width = width - gap + opts.margin * 2;
    model.actors.forEach(function (a) { a.x += opts.margin; a.cx = a.x + a.w / 2; });

    var height = opts.margin * 2 + headH + model.messages.length * rowH + 16;
    var out = [svgOpen(width, height, pal), defs(pal)];
    model.actors.forEach(function (a) {
      out.push('<rect x="' + round(a.x) + '" y="' + round(opts.margin) + '" width="' + round(a.w) + '" height="' + headH +
        '" rx="6" fill="' + pal.fill + '" stroke="' + pal.line + '" stroke-width="1.4"/>');
      out.push(lines(a.lines, a.cx, opts.margin + headH / 2 + size / 2 - 1, size, pal.ink, "middle"));
      out.push('<line x1="' + round(a.cx) + '" y1="' + round(opts.margin + headH) + '" x2="' + round(a.cx) + '" y2="' + round(height - opts.margin) +
        '" stroke="' + pal.line + '" stroke-width="1" stroke-dasharray="4 5" opacity="0.7"/>');
    });
    model.messages.forEach(function (m, i) {
      var a = model.actors.filter(function (x) { return x.name === m.from; })[0];
      var b = model.actors.filter(function (x) { return x.name === m.to; })[0];
      var y = opts.margin + headH + 22 + i * rowH;
      if (!a || !b) return;
      var self = a === b;
      if (self) {
        out.push('<path d="M ' + round(a.cx) + " " + round(y) + " h 34 v 20 h -34" + '" fill="none" stroke="' + pal.line +
          '" stroke-width="1.6" marker-end="url(#arrow)"/>');
        if (m.text) out.push(textEl(a.cx + 42, y + 4, m.text, { size: size - 1, fill: pal.ink }));
        return;
      }
      out.push(arrow(a.cx, y, b.cx, y, pal.line, m.dashed));
      if (m.text) {
        out.push(textEl((a.cx + b.cx) / 2, y - 7, m.text, { size: size - 1, fill: pal.ink, anchor: "middle" }));
      }
    });
    out.push("</svg>");
    return out.join("");
  }

  /* ------------------------------------------------------------------- api */

  var DEFAULTS = {
    palette: "paper", theme: null, fontSize: 13, margin: 24,
    maxLabelWidth: 220, mindmapColumnGap: 54, erColumns: 2, sequenceGap: 56
  };

  /**
   * Render a diagram to an SVG string.
   *
   * @param {string} text  the source, first line naming the kind
   * @param {object} [opts] palette, fontSize, margin, maxLabelWidth, erColumns…
   * @returns {{svg:string, kind:string|null, errors:Array, empty:boolean}}
   */
  K.render = function (text, opts) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var pal = typeof opts.palette === "string" ? PALETTES[opts.palette] : (opts.palette || PALETTES.paper);
    if (!pal) pal = PALETTES.paper;
    var model = parse(text);
    if (model.empty) {
      return { svg: emptySvg("Nothing to draw — the source is empty.", pal, opts), kind: null, errors: [], empty: true };
    }
    if (!model.kind) {
      return { svg: emptySvg(model.errors.length ? model.errors[0].detail : "Unknown diagram kind.", pal, opts), kind: null, errors: model.errors, empty: false };
    }
    var svg;
    if (model.kind === "flow") svg = layoutFlow(model, Object.assign({}, opts, { palette: pal }));
    else if (model.kind === "mindmap") svg = layoutMindmap(model, Object.assign({}, opts, { palette: pal }));
    else if (model.kind === "er") svg = layoutER(model, Object.assign({}, opts, { palette: pal }));
    else svg = layoutSequence(model, Object.assign({}, opts, { palette: pal }));
    if (!svg) svg = emptySvg("The diagram has no content.", pal, opts);
    return { svg: svg, kind: model.kind, errors: model.errors, empty: false, model: model };
  };

  function emptySvg(message, pal, opts) {
    var w = Math.max(320, measure(message, 14) + 48), h = 92;
    return svgOpen(w, h, pal) +
      textEl(w / 2, h / 2 + 5, message, { size: 14, fill: pal.muted, anchor: "middle" }) + "</svg>";
  }

  K.parse = parse;
  K.palettes = PALETTES;
  K.escape = esc;
  K.measure = measure;
  return K;
});
