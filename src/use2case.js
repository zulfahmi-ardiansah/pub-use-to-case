#!/usr/bin/env node
/*!
 * Use2Case — convert UCX v1 (UML Use Case XML) to SVG.
 * Zero dependencies. Works in Node (CLI + require) and in the browser (window.Use2Case).
 *
 * CLI:     node src/use2case.js input.xml [-o out.svg] [--lenient] [--theme mono|blue]
 * Node:    const { render } = require('./src/use2case'); const { svg, warnings } = render(xml, opts);
 * Browser: <script src="src/use2case.js"></script>  Use2Case.render(xml, opts)
 */
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Use2Case = api;
  if (typeof require === 'function' && typeof module === 'object' && require.main === module) api._cli(process.argv.slice(2));
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this, function () {

  // ───────────────────────────── constants ─────────────────────────────
  const FONT = 13, LH = 16, PAD = 20, COLGAP = 80, ROWGAP = 28, SUBGAP = 22, BLOCKGAP = 40;
  const ACTOR_COLGAP = 70, MARGIN = 24, FRAME_HEAD = 30;
  const THEMES = {
    mono: { bg: '#ffffff', stroke: '#000000', text: '#000000', ucFill: '#ffffff', subjFill: 'none', noteFill: '#ffffff', pkgFill: 'none', muted: '#000000' },
    blue: { bg: '#ffffff', stroke: '#1f3a68', text: '#13233f', ucFill: '#eaf1fc', subjFill: 'rgba(31,58,104,0.03)', noteFill: '#fff8dc', pkgFill: 'rgba(31,58,104,0.04)', muted: '#4a5d80' },
  };

  // ───────────────────────────── text metrics ─────────────────────────────
  function charW(ch) {
    if (' il.,:;|!\'`'.includes(ch)) return 0.28;
    if ('fjtrI()[]{}-/'.includes(ch)) return 0.34;
    if ('mwMW@'.includes(ch)) return 0.86;
    if ('«»'.includes(ch)) return 0.56;
    if (ch >= 'A' && ch <= 'Z') return 0.68;
    if (ch >= '0' && ch <= '9') return 0.56;
    return ch.charCodeAt(0) > 0x2e80 ? 1.0 : 0.55;
  }
  function textW(s, size = FONT, bold = false) {
    let w = 0; for (const ch of s) w += charW(ch);
    return w * size * (bold ? 1.08 : 1);
  }
  function wrap(text, max) {
    const out = [];
    for (const para of String(text).split(/\r?\n/)) {
      let line = '';
      for (let word of para.trim().split(/\s+/).filter(Boolean)) {
        while (word.length > max) { if (line) { out.push(line); line = ''; } out.push(word.slice(0, max - 1) + '-'); word = word.slice(max - 1); }
        if (!line) line = word; else if ((line + ' ' + word).length <= max) line += ' ' + word; else { out.push(line); line = word; }
      }
      out.push(line);
    }
    return out.length ? out : [''];
  }
  const stereoText = (s) => '«' + s.split(',').map((x) => x.trim()).filter(Boolean).join(', ') + '»';
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ───────────────────────────── XML parser ─────────────────────────────
  function decode(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (m, e) => {
      if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'amp') return '&';
      if (e === 'quot') return '"'; if (e === 'apos') return "'";
      return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    });
  }
  function parseXML(src) {
    const starts = [0];
    for (let k = 0; k < src.length; k++) if (src[k] === '\n') starts.push(k + 1);
    const lineAt = (p) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= p) lo = m; else hi = m - 1; } return lo + 1; };
    const fail = (msg, ln) => { throw ucxError([`E00 XML syntax error at line ${ln}: ${msg}`], []); };
    const doc = { name: '#doc', children: [] };
    const stack = [doc];
    const openRe = /<([A-Za-z_][\w.:-]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
    const closeRe = /<\/([A-Za-z_][\w.:-]*)\s*>/y;
    const attrRe = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let i = 0;
    while (i < src.length) {
      const top = stack[stack.length - 1];
      const skip = (open, close, what) => { const e = src.indexOf(close, i + open.length); if (e < 0) fail('unterminated ' + what, lineAt(i)); const s = i; i = e + close.length; return src.slice(s + open.length, e); };
      if (src.startsWith('<!--', i)) { skip('<!--', '-->', 'comment'); continue; }
      if (src.startsWith('<![CDATA[', i)) { const t = skip('<![CDATA[', ']]>', 'CDATA'); if (top === doc) fail('CDATA outside root', lineAt(i)); top.text += t; continue; }
      if (src.startsWith('<?', i)) { skip('<?', '?>', 'processing instruction'); continue; }
      if (src.startsWith('<!', i)) { skip('<!', '>', 'declaration'); continue; }
      if (src.startsWith('</', i)) {
        closeRe.lastIndex = i; const r = closeRe.exec(src);
        if (!r) fail('malformed closing tag', lineAt(i));
        if (top === doc || top.name !== r[1]) fail(`unexpected </${r[1]}>` + (top !== doc ? `, expected </${top.name}> (opened at line ${top.line})` : ''), lineAt(i));
        stack.pop(); i = closeRe.lastIndex; continue;
      }
      if (src[i] === '<') {
        openRe.lastIndex = i; const r = openRe.exec(src);
        if (!r) fail('malformed tag', lineAt(i));
        const el = { name: r[1], attrs: Object.create(null), children: [], line: lineAt(i), text: '' };
        let a; attrRe.lastIndex = 0;
        while ((a = attrRe.exec(r[2]))) {
          if (a[1] in el.attrs) fail(`duplicate attribute "${a[1]}" on <${el.name}>`, el.line);
          el.attrs[a[1]] = decode(a[2] !== undefined ? a[2] : a[3]);
        }
        if (top === doc && doc.children.length) fail('multiple root elements', el.line);
        top.children.push(el);
        if (!r[3]) stack.push(el);
        i = openRe.lastIndex; continue;
      }
      const e = src.indexOf('<', i), end = e < 0 ? src.length : e, t = src.slice(i, end);
      if (top === doc) { if (t.trim()) fail('text outside root element', lineAt(i)); } else top.text += decode(t);
      i = end;
    }
    if (stack.length > 1) { const u = stack[stack.length - 1]; fail(`unclosed <${u.name}>`, u.line); }
    if (!doc.children.length) fail('no root element', 1);
    return doc.children[0];
  }

  function ucxError(errors, warnings) {
    const e = new Error(errors.join('\n'));
    e.errors = errors; e.warnings = warnings;
    return e;
  }

  // ───────────────────────────── schema + model ─────────────────────────────
  const SPEC = {
    diagram: [[], ['title', 'version', 'desc']],
    actor: [['id', 'name'], ['kind', 'side', 'abstract', 'stereotype', 'desc']],
    subject: [['id', 'name'], ['stereotype', 'desc']],
    package: [['id', 'name'], ['stereotype', 'desc']],
    usecase: [['id', 'name'], ['abstract', 'stereotype', 'subjects', 'desc']],
    extensionPoint: [['id', 'name'], []],
    association: [['from', 'to'], ['id', 'fromMult', 'toMult', 'navigable', 'name', 'desc']],
    include: [['from', 'to'], ['id', 'desc']],
    extend: [['from', 'to'], ['id', 'points', 'condition', 'desc']],
    generalization: [['child', 'parent'], ['id', 'desc']],
    note: [['id'], ['for', 'desc']],
  };
  const PARENTS = {
    actor: ['diagram', 'package'], subject: ['diagram', 'package'], package: ['diagram', 'package', 'subject'],
    usecase: ['diagram', 'subject', 'package'], extensionPoint: ['usecase'],
    association: ['diagram'], include: ['diagram'], extend: ['diagram'], generalization: ['diagram'], note: ['diagram'],
  };
  const ENUMS = { kind: ['human', 'system'], side: ['left', 'right'], abstract: ['true', 'false'], navigable: ['none', 'to', 'from', 'both'] };
  const ID_RE = /^[A-Za-z_][\w.-]*$/;
  const MULT_RE = /^(\d+|\*|\d+\.\.(\d+|\*))$/;

  function buildModel(xml, lenient) {
    const errors = [], warnings = [];
    const E = (m) => errors.push(m), W = (m) => warnings.push(m);
    if (xml.name !== 'diagram') throw ucxError([`E01 root element must be <diagram>, found <${xml.name}>`], warnings);
    const ids = new Map();
    const M = { title: '', desc: '', actors: [], subjects: [], topPackages: [], ucs: new Map(), rels: [], notes: [], free: { type: 'free', id: '#free', name: '', ucs: [], subs: [] } };

    const checkAttrs = (el) => {
      const [req, opt] = SPEC[el.name]; let ok = true;
      for (const k in el.attrs) {
        if (req.includes(k) || opt.includes(k)) continue;
        if (k === 'side') { E(`E15 side is only allowed on <actor> (found on <${el.name}> at line ${el.line})`); ok = false; }
        else W(`W04 unknown attribute "${k}" on <${el.name}> at line ${el.line} (ignored)`);
      }
      for (const k of req) if (!(k in el.attrs) || !el.attrs[k].trim()) { E(`E03 <${el.name}> at line ${el.line} missing required attribute "${k}"`); ok = false; }
      for (const k in ENUMS) if (k in el.attrs && (req.includes(k) || opt.includes(k)) && !ENUMS[k].includes(el.attrs[k])) {
        E(`E12 ${k}="${el.attrs[k]}" invalid at line ${el.line}; expected ${ENUMS[k].join('|')}`); ok = false;
      }
      return ok;
    };
    const reg = (id, kind, obj, line) => {
      if (!ID_RE.test(id)) { E(`E03 invalid id "${id}" at line ${line}; must match [A-Za-z_][\\w.-]*`); return false; }
      if (ids.has(id)) { E(`E05 duplicate id "${id}" (lines ${ids.get(id).line}, ${line})`); return false; }
      ids.set(id, { kind, obj, line }); return true;
    };
    const rawRels = [];

    function walk(el, ctx) {
      for (const c of el.children) {
        if (!SPEC[c.name]) { E(`E02 unknown element <${c.name}> at line ${c.line}`); continue; }
        if (c.name === 'diagram' || !PARENTS[c.name].includes(el.name)) {
          E(`E14 <${c.name}>${c.attrs.id ? ` "${c.attrs.id}"` : ''} at line ${c.line} may not be nested in <${el.name}>`); continue;
        }
        if (!checkAttrs(c)) continue;
        const a = c.attrs;
        switch (c.name) {
          case 'actor': {
            const actor = { id: a.id, name: a.name, kind: a.kind || 'human', side: a.side || null, abstract: a.abstract === 'true', stereo: a.stereotype || '', desc: a.desc || '', line: c.line };
            if (reg(a.id, 'actor', actor, c.line)) M.actors.push(actor);
            break;
          }
          case 'subject': case 'package': {
            const cont = { type: c.name, id: a.id, name: a.name, stereo: a.stereotype || '', desc: a.desc || '', ucs: [], subs: [], line: c.line };
            if (!reg(a.id, c.name, cont, c.line)) break;
            if (c.name === 'subject') { M.subjects.push(cont); walk(c, { container: cont, subject: cont }); }
            else {
              if (ctx.subject) ctx.container.subs.push(cont); else M.topPackages.push(cont);
              walk(c, { container: cont, subject: ctx.subject });
            }
            break;
          }
          case 'usecase': {
            const uc = { id: a.id, name: a.name, abstract: a.abstract === 'true', stereo: a.stereotype || '', desc: a.desc || '', eps: [], line: c.line,
              container: ctx.container || M.free, declSubject: ctx.subject, subjAttr: (a.subjects || '').split(/\s+/).filter(Boolean), subjects: [] };
            if (!reg(a.id, 'usecase', uc, c.line)) break;
            uc.container.ucs.push(uc.id); M.ucs.set(uc.id, uc);
            for (const ep of c.children) {
              if (ep.name !== 'extensionPoint') { E(SPEC[ep.name] ? `E14 <${ep.name}> at line ${ep.line} may not be nested in <usecase>` : `E02 unknown element <${ep.name}> at line ${ep.line}`); continue; }
              if (!checkAttrs(ep)) continue;
              const e = { id: ep.attrs.id, name: ep.attrs.name, used: false, line: ep.line };
              if (reg(e.id, 'ep', { ep: e, uc }, ep.line)) uc.eps.push(e);
            }
            break;
          }
          case 'extensionPoint': break; // handled inside usecase
          default: {
            if (a.id && !reg(a.id, c.name === 'note' ? 'note' : 'rel', c, c.line)) break;
            rawRels.push(c);
          }
        }
        if (['actor', 'note', 'association', 'include', 'extend', 'generalization', 'extensionPoint'].includes(c.name)) {
          for (const g of c.children) E(`E14 <${g.name}> at line ${g.line} may not be nested in <${c.name}>`);
        }
      }
    }
    checkAttrs(xml);
    M.title = xml.attrs.title || ''; M.desc = xml.attrs.desc || '';
    walk(xml, { container: null, subject: null });

    // use case subjects
    for (const uc of M.ucs.values()) {
      const list = uc.declSubject ? [uc.declSubject] : [];
      for (const sid of uc.subjAttr) {
        const r = ids.get(sid);
        if (!r) { E(`E06 usecase "${uc.id}" subjects: no element with id "${sid}"`); continue; }
        if (r.kind !== 'subject') { E(`E06 usecase "${uc.id}" subjects: "${sid}" is not a <subject>`); continue; }
        if (!list.includes(r.obj)) list.push(r.obj);
      }
      uc.subjects = list;
      if (!uc.declSubject && list.length) { // declared outside any subject but assigned to subjects: move into first
        M.free.ucs = M.free.ucs.filter((x) => x !== uc.id); list[0].ucs.push(uc.id); uc.container = list[0]; uc.declSubject = list[0];
      }
    }

    // relationships
    const kindOf = (id) => (ids.get(id) || {}).kind;
    const need = (el, attr) => { const id = el.attrs[attr]; if (!ids.has(id)) { E(`E06 <${el.name}${el.attrs.id ? ' id="' + el.attrs.id + '"' : ''} ${attr}="${id}"> at line ${el.line}: no element with id "${id}"`); return null; } return id; };
    const relsById = new Map();
    for (const el of rawRels) {
      const a = el.attrs, tag = `<${el.name}> at line ${el.line}`;
      if (el.name === 'note') {
        const targets = (a.for || '').split(/\s+/).filter(Boolean).filter((t) => {
          if (!ids.has(t)) { E(`E06 <note id="${a.id}"> at line ${el.line}: no element with id "${t}"`); return false; }
          if (kindOf(t) === 'ep') { E(`E06 <note id="${a.id}"> cannot target extension point "${t}"`); return false; }
          return true;
        });
        M.notes.push({ id: a.id, text: el.text.replace(/^\s*\n|\n\s*$/g, '').split('\n').map((l) => l.trim()).join('\n').trim(), targets, desc: a.desc || '', line: el.line });
        continue;
      }
      if (el.name === 'association') {
        const f = need(el, 'from'), t = need(el, 'to'); if (!f || !t) continue;
        const kf = kindOf(f), kt = kindOf(t);
        if (!((kf === 'actor' && kt === 'usecase') || (kf === 'usecase' && kt === 'actor'))) { E(`E07 association ${a.id || 'at line ' + el.line} must link an actor and a usecase (got ${kf}–${kt})`); continue; }
        let bad = false;
        for (const m of ['fromMult', 'toMult']) if (a[m] !== undefined && !MULT_RE.test(a[m].trim())) { E(`E13 invalid multiplicity "${a[m]}" in ${tag}; use n, n..m or *`); bad = true; }
        if (bad) continue;
        const actorIsFrom = kf === 'actor', nav = a.navigable || 'none';
        const r = { type: 'association', id: a.id || null, actor: actorIsFrom ? f : t, uc: actorIsFrom ? t : f,
          actorMult: (actorIsFrom ? a.fromMult : a.toMult) || '', ucMult: (actorIsFrom ? a.toMult : a.fromMult) || '',
          arrowAtActor: nav === 'both' || nav === (actorIsFrom ? 'from' : 'to'), arrowAtUc: nav === 'both' || nav === (actorIsFrom ? 'to' : 'from'),
          name: a.name || '', desc: a.desc || '', line: el.line };
        M.rels.push(r); if (r.id) relsById.set(r.id, r); continue;
      }
      if (el.name === 'include' || el.name === 'extend') {
        const f = need(el, 'from'), t = need(el, 'to'); if (!f || !t) continue;
        if (kindOf(f) !== 'usecase' || kindOf(t) !== 'usecase' || f === t) { E(`E08 <${el.name}> at line ${el.line}: endpoints must be distinct usecases`); continue; }
        const r = { type: el.name, id: a.id || null, from: f, to: t, desc: a.desc || '', line: el.line };
        if (el.name === 'extend') {
          r.condition = a.condition || ''; r.points = [];
          let bad = false;
          for (const p of (a.points || '').split(/\s+/).filter(Boolean)) {
            const ep = M.ucs.get(t).eps.find((e) => e.id === p);
            if (!ep) { E(`E09 extension point "${p}" is not declared on usecase "${t}" (line ${el.line})`); bad = true; } else { ep.used = true; r.points.push(ep); }
          }
          if (bad) continue;
        }
        M.rels.push(r); if (r.id) relsById.set(r.id, r); continue;
      }
      if (el.name === 'generalization') {
        const c = need(el, 'child'), p = need(el, 'parent'); if (!c || !p) continue;
        const kc = kindOf(c), kp = kindOf(p);
        if (kc !== kp || (kc !== 'actor' && kc !== 'usecase')) { E(`E10 generalization at line ${el.line} cannot relate ${kc} "${c}" to ${kp} "${p}"`); continue; }
        if (c === p) { E(`E11 cyclic generalization: ${c} → ${c}`); continue; }
        const r = { type: 'generalization', id: a.id || null, child: c, parent: p, of: kc, desc: a.desc || '', line: el.line };
        M.rels.push(r); if (r.id) relsById.set(r.id, r);
      }
    }
    // notes may target relationships by id
    for (const n of M.notes) n.targets = n.targets.filter((t) => kindOf(t) !== 'rel' || relsById.has(t) || (E(`E06 <note id="${n.id}">: relationship "${t}" was invalid`), false));
    M.relsById = relsById;

    // cycles (include, generalization)
    const cycleCheck = (type, src, dst) => {
      const edges = M.rels.filter((r) => r.type === type);
      const adj = new Map(); edges.forEach((r) => { if (!adj.has(r[src])) adj.set(r[src], []); adj.get(r[src]).push(r); });
      const state = new Map(), bad = new Set();
      const dfs = (u, path) => {
        state.set(u, 1);
        for (const r of adj.get(u) || []) {
          const v = r[dst];
          if (state.get(v) === 1) { const cyc = path.slice(path.indexOf(v)).concat(v); E(`E11 cyclic ${type}: ${cyc.join(' → ')}`); bad.add(r); }
          else if (!state.get(v)) dfs(v, path.concat(v));
        }
        state.set(u, 2);
      };
      for (const k of adj.keys()) if (!state.get(k)) dfs(k, [k]);
      M.rels = M.rels.filter((r) => !bad.has(r));
    };
    cycleCheck('include', 'from', 'to');
    cycleCheck('generalization', 'child', 'parent');

    // warnings
    const touched = new Set();
    M.rels.forEach((r) => [r.actor, r.uc, r.from, r.to, r.child, r.parent].forEach((x) => x && touched.add(x)));
    for (const uc of M.ucs.values()) {
      if (!touched.has(uc.id)) W(`W16 usecase "${uc.id}" is unconnected`);
      for (const ep of uc.eps) if (!ep.used) W(`W17 extension point "${ep.id}" is never referenced`);
    }
    M.ids = ids;
    if (errors.length && !lenient) throw ucxError(errors, warnings);
    return { M, errors, warnings };
  }

  // ───────────────────────────── geometry ─────────────────────────────
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const bbox = (s, p = 0) => ({ x0: s.x - s.w / 2 - p, y0: s.y - s.h / 2 - p, x1: s.x + s.w / 2 + p, y1: s.y + s.h / 2 + p });
  const rectsHit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const rectIn = (inner, outer) => inner.x0 >= outer.x0 && inner.x1 <= outer.x1 && inner.y0 >= outer.y0 && inner.y1 <= outer.y1;
  function segRect(p, q, r) {
    let t0 = 0, t1 = 1; const dx = q.x - p.x, dy = q.y - p.y;
    const clip = (pp, qq) => { if (pp === 0) return qq >= 0; const t = qq / pp; if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; } return true; };
    return clip(-dx, p.x - r.x0) && clip(dx, r.x1 - p.x) && clip(-dy, p.y - r.y0) && clip(dy, r.y1 - p.y) && t0 <= t1;
  }
  function segEllipse(p, q, c, a, b) {
    const ux = (p.x - c.x) / a, uy = (p.y - c.y) / b, dx = (q.x - p.x) / a, dy = (q.y - p.y) / b;
    const A = dx * dx + dy * dy, B = 2 * (ux * dx + uy * dy), C = ux * ux + uy * uy - 1;
    if (C <= 0) return true;
    if (A === 0) return false;
    const disc = B * B - 4 * A * C; if (disc < 0) return false;
    const s = Math.sqrt(disc), t1 = (-B - s) / (2 * A), t2 = (-B + s) / (2 * A);
    return (t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1);
  }
  const segSeg = (p, q, r, s) => {
    const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x); if (!d) return false;
    const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d, u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d;
    return t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999;
  };
  function hits(p, q, o, pad = 6) {
    return o.kind === 'ellipse' ? segEllipse(p, q, o, o.w / 2 + pad, o.h / 2 + pad) : segRect(p, q, bbox(o, pad));
  }
  function boundary(s, toward) {
    const dx = toward.x - s.x, dy = toward.y - s.y; if (!dx && !dy) return { x: s.x, y: s.y };
    let t;
    if (s.kind === 'ellipse') t = 1 / Math.sqrt((dx / (s.w / 2)) ** 2 + (dy / (s.h / 2)) ** 2);
    else t = Math.min(dx ? (s.w / 2) / Math.abs(dx) : Infinity, dy ? (s.h / 2) / Math.abs(dy) : Infinity);
    return { x: s.x + dx * t, y: s.y + dy * t };
  }

  // ───────────────────────────── sizing ─────────────────────────────
  function ucSize(uc) {
    const head = (uc.stereo ? [stereoText(uc.stereo)] : []).concat(wrap(uc.name, 20));
    const epLines = uc.eps.length ? ['extension points'].concat(uc.eps.map((e) => e.name)) : [];
    let tw = Math.max(...head.map((l) => textW(l)), ...epLines.map((l) => textW(l, 11)));
    let th = head.length * LH + (epLines.length ? 8 + epLines.length * 14 : 0);
    return { w: Math.max(120, tw * 1.42 + 18), h: Math.max(48, th * 1.42 + 12), head, epLines };
  }
  function actorSize(a) {
    const lines = wrap(a.name, 16), st = a.stereo ? [stereoText(a.stereo)] : [];
    const tw = Math.max(...lines.map((l) => textW(l)), ...st.map((l) => textW(l)));
    if (a.kind === 'system') {
      const all = [stereoText(a.stereo ? 'actor,' + a.stereo : 'actor')].concat(lines);
      return { w: Math.max(...all.map((l) => textW(l))) + 26, h: all.length * LH + 18, lines: all };
    }
    return { w: Math.max(40, tw + 8), h: 50 + 6 + (st.length + lines.length) * LH, lines: st.concat(lines) };
  }
  const headerLines = (c) => (c.stereo ? [stereoText(c.stereo)] : []).concat(wrap(c.name, 48));

  // ───────────────────────────── layout ─────────────────────────────
  function layout(M, warnings) {
    // layers: include from→to, extend base→extension, generalization parent→child
    const preds = new Map();
    const addP = (to, from) => { if (!preds.has(to)) preds.set(to, []); preds.get(to).push(from); };
    for (const r of M.rels) {
      if (r.type === 'include') addP(r.to, r.from);
      else if (r.type === 'extend') addP(r.from, r.to);
      else if (r.type === 'generalization' && r.of === 'usecase') addP(r.child, r.parent);
    }
    const layer = new Map(), visiting = new Set();
    const L = (u) => {
      if (layer.has(u)) return layer.get(u);
      if (visiting.has(u)) return 0;
      visiting.add(u); let v = 0;
      for (const p of preds.get(u) || []) v = Math.max(v, L(p) + 1);
      visiting.delete(u); layer.set(u, v); return v;
    };
    for (const id of M.ucs.keys()) L(id);

    // subject order: keep sharing subjects adjacent
    const S = M.subjects.slice(), shareCount = (a, b) => [...M.ucs.values()].filter((u) => u.subjects.length === 2 && u.subjects.includes(a) && u.subjects.includes(b)).length;
    const seq = [];
    if (S.length) { seq.push(S.shift()); while (S.length) { const cur = seq[seq.length - 1]; let bi = 0, bs = 0; S.forEach((s, i) => { const c = shareCount(cur, s); if (c > bs) { bs = c; bi = i; } }); seq.push(S.splice(bi, 1)[0]); } }
    const bands = seq.map((s, i) => (i < seq.length - 1 ? { type: 'band', id: '#band' + i, upper: s, lower: seq[i + 1], inst: [], subs: [] } : null));

    // instances
    const instances = new Map(); let ordCounter = 0;
    const mkInst = (uc, key, shared) => { const sz = ucSize(uc); const n = { key, uc, shared, kind: 'ellipse', w: sz.w, h: sz.h, sz, ord: ordCounter++, x: 0, y: 0 }; if (!instances.has(uc.id)) instances.set(uc.id, []); instances.get(uc.id).push(n); return n; };
    const containerInsts = new Map();
    const pushInst = (c, n) => { if (!containerInsts.has(c)) containerInsts.set(c, []); containerInsts.get(c).push(n); };
    for (const uc of M.ucs.values()) {
      const subs = uc.subjects;
      if (subs.length <= 1) { pushInst(uc.container, mkInst(uc, uc.id, false)); continue; }
      const ix = subs.map((s) => seq.indexOf(s)).sort((a, b) => a - b);
      if (subs.length === 2 && ix[1] - ix[0] === 1) { pushInst(bands[ix[0]], mkInst(uc, uc.id, false)); continue; }
      warnings.push(`W18 usecase "${uc.id}" is shared by ${subs.length} ${subs.length === 2 ? 'non-adjacent ' : ''}subjects; drawn once per subject with «shared»`);
      subs.forEach((s) => pushInst(s === uc.declSubject ? uc.container : s, mkInst(uc, uc.id + '@' + s.id, true)));
    }
    const allContainers = [];
    const prep = (c) => { c.inst = containerInsts.get(c) || []; allContainers.push(c); c.subs.forEach(prep); c.subs = c.subs.filter((s) => s.inst.length || s.subs.length); };
    seq.forEach(prep); M.topPackages.forEach(prep); prep(M.free); bands.forEach((b) => b && (b.inst = containerInsts.get(b) || []));
    const tops = M.topPackages.filter((p) => p.inst.length || p.subs.length);
    seq.forEach((s, i) => { s.noHeader = !!(bands[i - 1] && bands[i - 1].inst.length); });

    const columns = (insts) => {
      const by = new Map(); insts.forEach((n) => { const l = layer.get(n.uc.id); if (!by.has(l)) by.set(l, []); by.get(l).push(n); });
      return [...by.keys()].sort((a, b) => a - b).map((k) => by.get(k).sort((a, b) => a.ord - b.ord));
    };
    function sizeC(c) {
      c.subs.forEach(sizeC);
      c.hl = c.type === 'free' || c.type === 'band' ? [] : headerLines(c);
      c.head = c.type === 'package' ? c.hl.length * LH + 10 : c.type === 'subject' && !c.noHeader ? c.hl.length * LH + 16 : c.type === 'band' ? c.lower.hl.length * LH + 16 : 0;
      c.cols = c.type === 'band' ? (c.inst.length ? [c.inst.slice().sort((a, b) => a.ord - b.ord)] : []) : columns(c.inst);
      let gw = 0, gh = 0;
      if (c.type === 'band') { // single row
        const row = c.cols[0] || []; gw = row.reduce((s, n) => s + n.w, 0) + Math.max(0, row.length - 1) * 50; gh = Math.max(0, ...row.map((n) => n.h));
      } else c.cols.forEach((col, i) => {
        col.w = Math.max(...col.map((n) => n.w)); col.h = col.reduce((s, n) => s + n.h, 0) + (col.length - 1) * ROWGAP;
        gw += col.w + (i ? COLGAP : 0); gh = Math.max(gh, col.h);
      });
      let sw = 0, sh = 0; c.subs.forEach((s, i) => { sw = Math.max(sw, s.w); sh += s.h + (i || c.cols.length ? SUBGAP : 0); });
      const hw = c.hl.length ? Math.max(...c.hl.map((l) => textW(l, FONT, true))) + 24 : 0;
      c.gw = gw; c.gh = gh; c.cw = Math.max(gw, sw, hw, c.type === 'subject' ? 140 : 0);
      c.w = c.cw + 2 * PAD; c.h = c.head + PAD + gh + sh + PAD;
      if (c.type === 'band') c.h = c.head + gh + PAD;
    }
    function place(c, x, y) {
      c.x = x; c.y = y;
      const gy0 = y + c.head + (c.type === 'band' ? 0 : PAD);
      if (c.type === 'band') {
        let gx = x + PAD + (c.cw - c.gw) / 2;
        for (const n of c.cols[0] || []) { n.x = gx + n.w / 2; n.y = gy0 + c.gh / 2; gx += n.w + 50; }
      } else {
        let gx = x + PAD + (c.cw - c.gw) / 2;
        for (const col of c.cols) {
          let cy = gy0 + (c.gh - col.h) / 2;
          for (const n of col) { n.x = gx + col.w / 2; n.y = cy + n.h / 2; cy += n.h + ROWGAP; }
          gx += col.w + COLGAP;
        }
      }
      let sy = gy0 + c.gh + (c.cols.length ? SUBGAP : 0);
      for (const s of c.subs) { place(s, x + PAD + (c.cw - s.w) / 2, sy); sy += s.h + SUBGAP; }
    }

    // actors
    const actorById = new Map(M.actors.map((a) => [a.id, a]));
    M.actors.forEach((a) => { const sz = actorSize(a); Object.assign(a, { w: sz.w, h: sz.h, lines: sz.lines, kindShape: 'rect', key: a.id }); });
    const genParents = new Map(), genChildren = new Map();
    M.rels.filter((r) => r.type === 'generalization' && r.of === 'actor').forEach((r) => {
      (genParents.get(r.child) || genParents.set(r.child, []).get(r.child)).push(r.parent);
      (genChildren.get(r.parent) || genChildren.set(r.parent, []).get(r.parent)).push(r.child);
    });
    { // sides
      let alt = 0; const sideOf = (a, seen = new Set()) => {
        if (a.side) return a.side; if (seen.has(a.id)) return null; seen.add(a.id);
        for (const p of genParents.get(a.id) || []) { const s = sideOf(actorById.get(p), seen); if (s) return s; }
        return null;
      };
      const roots = M.actors.filter((a) => !a.side);
      roots.forEach((a) => { a.autoSide = sideOf(a); });
      roots.forEach((a) => { if (!a.autoSide && !(genParents.get(a.id) || []).length) a.autoSide = alt++ % 2 ? 'right' : 'left'; });
      for (let k = 0; k < M.actors.length; k++) roots.forEach((a) => { if (!a.autoSide) { const p = (genParents.get(a.id) || []).map((x) => actorById.get(x)).find((x) => x.side || x.autoSide); if (p) a.autoSide = p.side || p.autoSide; } });
      M.actors.forEach((a) => { a.finalSide = a.side || a.autoSide || 'left'; });
      const depth = new Map(), dv = new Set();
      const D = (a) => { if (depth.has(a.id)) return depth.get(a.id); if (dv.has(a.id)) return 0; dv.add(a.id); let d = 0;
        for (const p of genParents.get(a.id) || []) { const pa = actorById.get(p); if (pa.finalSide === a.finalSide) d = Math.max(d, D(pa) + 1); }
        depth.set(a.id, d); return d; };
      M.actors.forEach((a) => { a.depth = D(a); });
    }
    const nbrs = new Map(); const link = (a, b) => { (nbrs.get(a) || nbrs.set(a, []).get(a)).push(b); (nbrs.get(b) || nbrs.set(b, []).get(b)).push(a); };
    M.rels.forEach((r) => { if (r.type === 'association') link(r.actor, r.uc); else if (r.type === 'generalization') link(r.child, r.parent); else link(r.from, r.to); });
    const yOf = (id) => { if (actorById.has(id)) return actorById.get(id).y; const is = instances.get(id); return is.reduce((s, n) => s + n.y, 0) / is.length; };

    let W = 0, X0 = 0, sysBottom = 0;
    const cols = { left: [], right: [] };
    function placeAll() {
      seq.forEach(sizeC); tops.forEach(sizeC); sizeC(M.free); bands.forEach((b) => b && b.inst.length && sizeC(b));
      W = Math.max(0, ...seq.map((s) => s.w), ...bands.filter((b) => b && b.inst.length).map((b) => b.w));
      seq.forEach((s) => { s.cw = W - 2 * PAD; s.w = W; });
      bands.forEach((b) => { if (b && b.inst.length) { b.cw = W - 2 * PAD; b.w = W; } });
      // actor columns
      for (const side of ['left', 'right']) {
        cols[side] = [];
        M.actors.filter((a) => a.finalSide === side).forEach((a) => { (cols[side][a.depth] = cols[side][a.depth] || []).push(a); });
        for (let d = 0; d < cols[side].length; d++) cols[side][d] = cols[side][d] || [];
      }
      const colW = (c) => Math.max(40, ...c.map((a) => a.w));
      let leftTotal = 0; cols.left.forEach((c) => { leftTotal += colW(c) + ACTOR_COLGAP; });
      X0 = leftTotal + (cols.left.length ? 20 : 0);
      const wTop = Math.max(W, ...tops.map((p) => p.w), M.free.w || 0); if (!seq.length) W = wTop;
      let y = 0;
      seq.forEach((s, i) => {
        const above = bands[i - 1] && bands[i - 1].inst.length ? bands[i - 1] : null;
        if (!above) { if (i) y += BLOCKGAP; s.rectTop = y; }
        place(s, X0, y); y += s.h;
        const b = bands[i] && bands[i].inst.length ? bands[i] : null;
        if (b) { place(b, X0, y); b.y = y; y += b.h; seq[i + 1].rectTop = b.y; }
        s.rectBottom = y;
      });
      for (const p of tops) { if (y) y += BLOCKGAP; place(p, X0 + (W - p.w) / 2, y); y += p.h; }
      if (M.free.inst.length) { if (y) y += BLOCKGAP; place(M.free, X0 + (W - M.free.w) / 2, y); y += M.free.h; }
      sysBottom = y;
      // actor x
      let cx = X0 - ACTOR_COLGAP + 10; cols.left.forEach((c) => { const w = colW(c); c.forEach((a) => { a.x = cx - w / 2; }); cx -= w + ACTOR_COLGAP; });
      cx = X0 + W + ACTOR_COLGAP - 10; cols.right.forEach((c) => { const w = colW(c); c.forEach((a) => { a.x = cx + w / 2; }); cx += w + ACTOR_COLGAP; });
      // desired y
      const desired = new Map();
      M.actors.forEach((a) => { const ys = (nbrs.get(a.id) || []).filter((id) => M.ucs.has(id)).map(yOf); if (ys.length) desired.set(a.id, ys.reduce((s, v) => s + v, 0) / ys.length); });
      for (let k = 0; k < 4; k++) M.actors.forEach((a) => {
        if (desired.has(a.id) && !(genParents.get(a.id) || []).length) return;
        const rel = (nbrs.get(a.id) || []).filter((id) => actorById.has(id) && desired.has(id)).map((id) => desired.get(id));
        if (rel.length && !desired.has(a.id)) desired.set(a.id, rel.reduce((s, v) => s + v, 0) / rel.length);
      });
      let fallback = sysBottom / 2;
      M.actors.forEach((a) => { if (!desired.has(a.id)) desired.set(a.id, fallback += 1); });
      for (const side of ['left', 'right']) for (const c of cols[side]) {
        c.sort((a, b) => desired.get(a.id) - desired.get(b.id) || a.line - b.line);
        let prev = -Infinity; const placed = [];
        c.forEach((a) => { const top = Math.max(desired.get(a.id) - a.h / 2, prev + 26); placed.push(top); prev = top + a.h; });
        const shift = c.reduce((s, a, i) => s + (desired.get(a.id) - a.h / 2 - placed[i]), 0) / (c.length || 1);
        c.forEach((a, i) => { a.y = placed[i] + shift + a.h / 2; });
      }
    }
    for (let it = 0; it < 4; it++) {
      placeAll();
      for (const list of instances.values()) for (const n of list) {
        const ys = (nbrs.get(n.uc.id) || []).map(yOf).filter((v) => !isNaN(v));
        n.key2 = ys.length ? ys.reduce((s, v) => s + v, 0) / ys.length : n.y;
      }
      const all = [...instances.values()].flat().sort((a, b) => a.key2 - b.key2 || a.ord - b.ord);
      all.forEach((n, i) => { n.ord = i; });
    }
    placeAll();
    // overlapping subjects alternate a small horizontal inset so each rectangle's outline stays distinguishable
    seq.forEach((s, i) => {
      const chained = (bands[i - 1] && bands[i - 1].inst.length) || (bands[i] && bands[i].inst.length);
      const ins = chained && i % 2 ? 16 : 0;
      s.rx0 = s.x - ins; s.rx1 = s.x + s.w + ins;
    });

    return { seq, bands: bands.filter((b) => b && b.inst.length), tops, instances, allContainers, W, X0 };
  }

  // ───────────────────────────── routing, labels, notes ─────────────────────────────
  function routeEdges(M, G, warnings) {
    const shapes = [];
    for (const list of G.instances.values()) shapes.push(...list);
    M.actors.forEach((a) => shapes.push(a));
    const headers = [];
    const addHeader = (c, x, y, w, h) => headers.push({ kind: 'rect', key: 'hdr:' + c.id, x: x + w / 2, y: y + h / 2, w, h });
    G.seq.forEach((s) => { const w = Math.max(...s.hl.map((l) => textW(l, FONT, true))) + 8; addHeader(s, s.rx0 + 6, s.rectTop + 4, w, s.hl.length * LH + 4); });
    G.allContainers.filter((c) => c.type === 'package' && (c.inst.length || c.subs.length)).forEach((p) => addHeader(p, p.x, p.y, p.tabW = Math.max(...p.hl.map((l) => textW(l, FONT, true))) + 18, p.head));
    const obstacles = shapes.concat(headers);

    const pick = (id, other) => { const is = G.instances.get(id); if (!is) return M.actors.find((a) => a.id === id); return is.reduce((b, n) => (dist(n, other) < dist(b, other) ? n : b)); };
    const center = (id) => { const is = G.instances.get(id); return is ? is[0] : M.actors.find((a) => a.id === id); };

    function route(a, b, extraObs = []) {
      const others = obstacles.concat(extraObs).filter((o) => o !== a && o !== b);
      const A = { x: a.x, y: a.y }, B = { x: b.x, y: b.y };
      const clear = (p, q) => others.every((o) => !hits(p, q, o));
      if (clear(A, B)) return [A, B];
      const cands = [];
      for (const o of others) {
        const pts = o.kind === 'ellipse'
          ? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: o.x + Math.cos(k * Math.PI / 4) * (o.w / 2 + 22), y: o.y + Math.sin(k * Math.PI / 4) * (o.h / 2 + 22) }))
          : [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]].map(([sx, sy]) => ({ x: o.x + sx * (o.w / 2 + 18), y: o.y + sy * (o.h / 2 + 18) }));
        for (const p of pts) if (!others.some((x) => x.kind === 'ellipse' ? segEllipse(p, p, x, x.w / 2 + 8, x.h / 2 + 8) : segRect(p, p, bbox(x, 8)))) cands.push(p);
      }
      // gap passages: midpoints between neighbouring obstacles let lines slip between stacked ellipses
      for (let i = 0; i < others.length; i++) for (let j = i + 1; j < others.length; j++) {
        const o1 = others[i], o2 = others[j]; if (dist(o1, o2) > 260) continue;
        const r1 = bbox(o1), r2 = bbox(o2);
        const gx = r1.x1 < r2.x0 ? (r1.x1 + r2.x0) / 2 : r2.x1 < r1.x0 ? (r2.x1 + r1.x0) / 2 : (o1.x + o2.x) / 2;
        const gy = r1.y1 < r2.y0 ? (r1.y1 + r2.y0) / 2 : r2.y1 < r1.y0 ? (r2.y1 + r1.y0) / 2 : (o1.y + o2.y) / 2;
        const p = { x: gx, y: gy };
        if (!others.some((x) => x.kind === 'ellipse' ? segEllipse(p, p, x, x.w / 2 + 8, x.h / 2 + 8) : segRect(p, p, bbox(x, 8)))) cands.push(p);
      }
      let best = null, bl = Infinity;
      for (const c of cands) { const l = dist(A, c) + dist(c, B); if (l < bl && clear(A, c) && clear(c, B)) { best = [A, c, B]; bl = l; } }
      if (best && bl < 1.25 * dist(A, B)) return best;
      const cs = cands.map((c) => ({ c, d: dist(A, c) + dist(c, B) })).sort((x, y) => x.d - y.d).slice(0, 160).map((x) => x.c);
      const fa = cs.filter((c) => clear(A, c)), tb = cs.filter((c) => clear(c, B));
      for (const c1 of fa) for (const c2 of tb) { const l = dist(A, c1) + dist(c1, c2) + dist(c2, B); if (l < bl && clear(c1, c2)) { best = [A, c1, c2, B]; bl = l; } }
      if (best) return best;
      warnings.push(`W19 could not route around all shapes between "${a.key}" and "${b.key}"`);
      return [A, B];
    }
    const finish = (pts, a, b) => { const p = pts.slice(); p[0] = boundary(a, p[1]); p[p.length - 1] = boundary(b, p[p.length - 2]); return p; };

    const edges = [];
    for (const r of M.rels) {
      let a, b;
      if (r.type === 'association') { const act = M.actors.find((x) => x.id === r.actor); a = act; b = pick(r.uc, act); }
      else if (r.type === 'generalization') { a = r.of === 'actor' ? M.actors.find((x) => x.id === r.child) : pick(r.child, center(r.parent)); b = r.of === 'actor' ? M.actors.find((x) => x.id === r.parent) : pick(r.parent, a); }
      else { a = pick(r.from, center(r.to)); b = pick(r.to, a); }
      const pts = finish(route(a, b), a, b);
      edges.push({ rel: r, a, b, pts });
    }

    // labels
    const placed = []; // rects
    const shapeRects = shapes.map((s) => bbox(s, 3)).concat(headers.map((h) => bbox(h, 2)));
    const borderSegs = G.seq.map((s) => ({ x0: s.rx0, y0: s.rectTop, x1: s.rx1, y1: s.rectBottom }))
      .concat(G.allContainers.filter((c) => c.type === 'package' && (c.inst.length || c.subs.length)).map((c) => ({ x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h })))
      .flatMap((r) => [[{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }], [{ x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }], [{ x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }], [{ x: r.x0, y: r.y1 }, { x: r.x0, y: r.y0 }]]);
    const segsOf = (skip) => edges.filter((e) => e !== skip).flatMap((e) => e.pts.slice(1).map((p, i) => [e.pts[i], p]));
    const conflicts = (r, skip) => {
      let c = 0;
      for (const s of shapeRects) if (rectsHit(r, s)) c += 10;
      for (const s of placed) if (rectsHit(r, s)) c += 10;
      for (const [p, q] of segsOf(skip)) if (segRect(p, q, r)) c += 3;
      for (const [p, q] of borderSegs) if (segRect(p, q, r)) c += 4;
      return c;
    };
    function placeOnLine(e, text, size = 12) {
      const w = textW(text, size) + 8, h = size + 6; let best = null, bc = Infinity;
      const segs = e.pts.slice(1).map((p, i) => [e.pts[i], p]).sort((s1, s2) => dist(s2[0], s2[1]) - dist(s1[0], s1[1]));
      for (const [p, q] of segs) for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) {
        const x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t;
        const len = dist(p, q) || 1, nx = -(q.y - p.y) / len, ny = (q.x - p.x) / len;
        for (const off of [0, 12, -12]) {
          const r = { x0: x + nx * off - w / 2, y0: y + ny * off - h / 2, x1: x + nx * off + w / 2, y1: y + ny * off + h / 2 };
          const c = conflicts(r, e) + Math.abs(off) / 40;
          if (c < bc) { bc = c; best = r; }
          if (c === 0) break;
        }
        if (bc === 0) break;
      }
      placed.push(best); return { text, size, x: (best.x0 + best.x1) / 2, y: (best.y0 + best.y1) / 2, rect: best };
    }
    function placeNearEnd(e, text, atStart) {
      const p = atStart ? e.pts[0] : e.pts[e.pts.length - 1], q = atStart ? e.pts[1] : e.pts[e.pts.length - 2];
      const len = dist(p, q) || 1, ux = (q.x - p.x) / len, uy = (q.y - p.y) / len;
      const w = textW(text, 11) + 6, h = 15; let best = null, bc = Infinity;
      for (const along of [16, 26, 38]) for (const off of [12, -12, 20, -20]) {
        const x = p.x + ux * along - uy * off, y = p.y + uy * along + ux * off;
        const r = { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
        const c = conflicts(r, null); if (c < bc) { bc = c; best = r; } if (!c) break;
      }
      placed.push(best); return { text, size: 11, x: (best.x0 + best.x1) / 2, y: (best.y0 + best.y1) / 2 };
    }
    for (const e of edges) {
      const r = e.rel; e.labels = [];
      if (r.type === 'include' || r.type === 'extend') e.labels.push(e.mainLabel = placeOnLine(e, `«${r.type}»`));
      if (r.type === 'association') {
        if (r.name) e.labels.push(e.mainLabel = placeOnLine(e, r.name));
        if (r.actorMult) e.labels.push(placeNearEnd(e, r.actorMult, true));
        if (r.ucMult) e.labels.push(placeNearEnd(e, r.ucMult, false));
      }
    }

    // notes (explicit + extend conditions)
    const notes = M.notes.map((n) => ({ ...n }));
    for (const e of edges) if (e.rel.type === 'extend' && (e.rel.condition || e.rel.points.length)) {
      const lines = []; if (e.rel.condition) lines.push(`Condition: {${e.rel.condition}}`);
      if (e.rel.points.length) lines.push('extension point: ' + e.rel.points.map((p) => p.name).join(', '));
      notes.push({ id: '#cond' + notes.length, text: lines.join('\n'), targets: [], edgeAnchor: e, auto: true });
    }
    const relEdge = new Map(edges.filter((e) => e.rel.id).map((e) => [e.rel.id, e]));
    const contRect = (c) => c.type === 'subject' ? { x0: c.rx0, y0: c.rectTop, x1: c.rx1, y1: c.rectBottom } : { x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h };
    const containerRects = G.seq.concat(G.allContainers.filter((c) => c.type === 'package' && (c.inst.length || c.subs.length))).map(contRect);
    const anchorPoint = (t) => {
      if (relEdge.has(t)) { const e = relEdge.get(t); const m = e.pts.length >> 1; const p = e.pts[m - 1], q = e.pts[m]; return { pt: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }; }
      const k = M.ids.get(t);
      if (k.kind === 'actor') return { shape: M.actors.find((a) => a.id === t) };
      if (k.kind === 'usecase') return { shape: G.instances.get(t)[0] };
      if (k.kind === 'note') return { noteId: t };
      const c = k.obj; const r = contRect(c); return { pt: { x: r.x1, y: r.y0 + 10 } };
    };
    const allSegs = () => edges.flatMap((e) => e.pts.slice(1).map((p, i) => [e.pts[i], p]));
    const placedNotes = [];
    for (const n of notes) {
      const lines = wrap(n.text || '', 30); n.lines = lines;
      n.w = Math.max(60, ...lines.map((l) => textW(l, 12))) + 26; n.h = lines.length * 15 + 16; n.kind = 'rect'; n.key = 'note:' + n.id;
      const anchors = n.edgeAnchor ? [{ pt: { x: n.edgeAnchor.mainLabel.x, y: n.edgeAnchor.mainLabel.y }, viaLabel: n.edgeAnchor.mainLabel }] : n.targets.map(anchorPoint).filter((a) => !a.noteId);
      n.anchors = anchors;
      const origin = anchors.length ? (anchors[0].pt || anchors[0].shape) : { x: G.X0 + G.W + 60, y: 0 };
      const segs = allSegs();
      const ok = (r) => {
        for (const s of shapeRects) if (rectsHit(r, bbox({ x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2, w: s.x1 - s.x0, h: s.y1 - s.y0 }, 8))) return false;
        for (const s of placed) if (rectsHit(r, s)) return false;
        for (const s of placedNotes) if (rectsHit(r, bbox(s, 12))) return false;
        for (const cr of containerRects) if (rectsHit(r, { x0: cr.x0 - 8, y0: cr.y0 - 8, x1: cr.x1 + 8, y1: cr.y1 + 8 }) && !rectIn(r, { x0: cr.x0 + 8, y0: cr.y0 + 8, x1: cr.x1 - 8, y1: cr.y1 - 8 })) return false;
        for (const [p, q] of segs) if (segRect(p, q, { x0: r.x0 - 6, y0: r.y0 - 6, x1: r.x1 + 6, y1: r.y1 + 6 })) return false;
        return true;
      };
      let found = null;
      for (let rad = 50; rad <= 900 && !found; rad += 25) for (let k = 0; k < 24 && !found; k++) {
        const ang = -Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
        const x = origin.x + Math.cos(ang) * rad, y = origin.y + Math.sin(ang) * rad;
        const r = { x0: x - n.w / 2, y0: y - n.h / 2, x1: x + n.w / 2, y1: y + n.h / 2 };
        if (ok(r)) found = { x, y };
      }
      if (!found) { warnings.push(`W20 note "${n.id}" could not be placed without overlap`); found = { x: origin.x, y: origin.y + 80 }; }
      n.x = found.x; n.y = found.y; placedNotes.push(n);
      n.links = anchors.map((an) => {
        if (an.shape) return finish(route(n, an.shape, placedNotes.filter((o) => o !== n)), n, an.shape);
        const p = boundary(n, an.pt); return [p, an.pt];
      });
    }
    // note → note anchors
    for (const n of notes) for (const t of n.targets) {
      const k = M.ids.get(t); if (k && k.kind === 'note') { const o = notes.find((x) => x.id === t); n.links.push(finish([{ x: n.x, y: n.y }, { x: o.x, y: o.y }], n, o)); }
    }
    return { edges, notes, headers };
  }

  // ───────────────────────────── SVG emit ─────────────────────────────
  function emit(M, G, R, theme) {
    const T = THEMES[theme] || THEMES.mono;
    const out = [];
    // bounds
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const grow = (x0, y0, x1, y1) => { b.x0 = Math.min(b.x0, x0); b.y0 = Math.min(b.y0, y0); b.x1 = Math.max(b.x1, x1); b.y1 = Math.max(b.y1, y1); };
    for (const list of G.instances.values()) list.forEach((n) => { const r = bbox(n); grow(r.x0, r.y0, r.x1, r.y1); });
    M.actors.forEach((a) => { const r = bbox(a); grow(r.x0, r.y0, r.x1, r.y1); });
    G.seq.forEach((s) => grow(s.rx0, s.rectTop, s.rx1, s.rectBottom));
    G.allContainers.filter((c) => c.type === 'package' && (c.inst.length || c.subs.length)).forEach((c) => grow(c.x, c.y, c.x + c.w, c.y + c.h));
    R.notes.forEach((n) => { const r = bbox(n); grow(r.x0, r.y0, r.x1, r.y1); });
    R.edges.forEach((e) => { e.pts.forEach((p) => grow(p.x, p.y, p.x, p.y)); e.labels.forEach((l) => grow(l.x - 40, l.y - 10, l.x + 40, l.y + 10)); });
    if (!isFinite(b.x0)) grow(0, 0, 200, 80);
    const titleText = M.title ? 'uc ' + M.title : '';
    const tagW = titleText ? textW(titleText, FONT, true) + 30 : 0;
    const ox = MARGIN + 12 - b.x0, oy = MARGIN + (titleText ? FRAME_HEAD : 0) + 12 - b.y0;
    const width = Math.ceil(Math.max(b.x1 - b.x0 + 2 * MARGIN + 24, tagW + 2 * MARGIN));
    const height = Math.ceil(b.y1 - b.y0 + 2 * MARGIN + 24 + (titleText ? FRAME_HEAD : 0));
    const X = (x) => +(x + ox).toFixed(1), Y = (y) => +(y + oy).toFixed(1);
    const txt = (x, y, s, o = {}) => `<text x="${+x.toFixed(1)}" y="${+y.toFixed(1)}" font-size="${o.size || FONT}"${o.anchor === 'start' ? '' : ' text-anchor="middle"'}${o.bold ? ' font-weight="bold"' : ''}${o.italic ? ' font-style="italic"' : ''}${o.halo ? ` stroke="${T.bg}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : ''} dominant-baseline="central">${esc(s)}</text>`;
    const meta = (name, desc) => `<title>${esc(name)}</title>` + (desc ? `<desc>${esc(desc)}</desc>` : '');

    out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="ucx-title"${M.desc ? ' aria-describedby="ucx-desc"' : ''} font-family="Arial, Helvetica, sans-serif" fill="${T.text}">`);
    out.push(`<title id="ucx-title">${esc(M.title || 'Use case diagram')}</title>` + (M.desc ? `<desc id="ucx-desc">${esc(M.desc)}</desc>` : ''));
    out.push(`<rect width="${width}" height="${height}" fill="${T.bg}"/>`);
    // frame
    if (titleText) {
      const fx = MARGIN - 6, fy = MARGIN - 6;
      out.push(`<g class="frame" fill="none" stroke="${T.stroke}"><rect x="${fx}" y="${fy}" width="${width - 2 * fx}" height="${height - 2 * fy}"/><path d="M${fx} ${fy + FRAME_HEAD - 6}H${fx + tagW - 10}L${fx + tagW} ${fy + FRAME_HEAD - 16}V${fy}"/></g>`);
      out.push(`<g class="frame-title">${txt(fx + 8, fy + (FRAME_HEAD - 6) / 2, titleText, { anchor: 'start', bold: true })}</g>`);
    }
    // subjects
    for (const s of G.seq) {
      out.push(`<g class="subject" id="${esc(s.id)}">${meta(s.name, s.desc)}<rect x="${X(s.rx0)}" y="${Y(s.rectTop)}" width="${(s.rx1 - s.rx0).toFixed(1)}" height="${(s.rectBottom - s.rectTop).toFixed(1)}" fill="${T.subjFill}" stroke="${T.stroke}" stroke-width="1.2"/>`);
      s.hl.forEach((l, i) => out.push(txt(X(s.rx0 + 12), Y(s.rectTop + 12 + LH / 2 + i * LH), l, { anchor: 'start', bold: i >= (s.stereo ? 1 : 0) })));
      out.push('</g>');
    }
    // packages
    for (const p of G.allContainers.filter((c) => c.type === 'package' && (c.inst.length || c.subs.length))) {
      out.push(`<g class="package" id="${esc(p.id)}">${meta(p.name, p.desc)}<rect x="${X(p.x)}" y="${Y(p.y)}" width="${p.tabW.toFixed(1)}" height="${p.head}" fill="${T.pkgFill}" stroke="${T.stroke}"/><rect x="${X(p.x)}" y="${Y(p.y + p.head)}" width="${p.w}" height="${(p.h - p.head).toFixed(1)}" fill="${T.pkgFill}" stroke="${T.stroke}"/>`);
      p.hl.forEach((l, i) => out.push(txt(X(p.x + 9), Y(p.y + 5 + LH / 2 + i * LH), l, { anchor: 'start', bold: i >= (p.stereo ? 1 : 0) })));
      out.push('</g>');
    }
    // edges
    const poly = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)} ${Y(p.y)}`).join('');
    const openHead = (p, q) => { const a = Math.atan2(q.y - p.y, q.x - p.x), l = 12, w = 0.45; return `M${X(p.x + Math.cos(a + w) * l)} ${Y(p.y + Math.sin(a + w) * l)}L${X(p.x)} ${Y(p.y)}L${X(p.x + Math.cos(a - w) * l)} ${Y(p.y + Math.sin(a - w) * l)}`; };
    const triHead = (p, q) => { const a = Math.atan2(q.y - p.y, q.x - p.x), l = 16, w = 0.5; return `M${X(p.x)} ${Y(p.y)}L${X(p.x + Math.cos(a + w) * l)} ${Y(p.y + Math.sin(a + w) * l)}L${X(p.x + Math.cos(a - w) * l)} ${Y(p.y + Math.sin(a - w) * l)}Z`; };
    const shorten = (pts, d) => { const p = pts.slice(), e = p[p.length - 1], f = p[p.length - 2], L = dist(e, f) || 1; p[p.length - 1] = { x: e.x + (f.x - e.x) * d / L, y: e.y + (f.y - e.y) * d / L }; return p; };
    for (const e of R.edges) {
      const r = e.rel, pts = e.pts, end = pts[pts.length - 1], prev = pts[pts.length - 2];
      const name = r.type === 'association' ? `${r.actor} — ${r.uc}` : r.type === 'generalization' ? `${r.child} generalizes ${r.parent}` : `${r.from} ${r.type}s ${r.to}`;
      out.push(`<g class="${r.type}"${r.id ? ` id="${esc(r.id)}"` : ''}>${meta(name, r.desc)}`);
      if (r.type === 'generalization') {
        out.push(`<path d="${poly(shorten(pts, 14))}" fill="none" stroke="${T.stroke}" stroke-width="1.2"/><path d="${triHead(end, prev)}" fill="${T.bg}" stroke="${T.stroke}" stroke-width="1.2"/>`);
      } else if (r.type === 'association') {
        out.push(`<path d="${poly(pts)}" fill="none" stroke="${T.stroke}" stroke-width="1.2"/>`);
        if (r.arrowAtUc) out.push(`<path d="${openHead(end, prev)}" fill="none" stroke="${T.stroke}" stroke-width="1.2"/>`);
        if (r.arrowAtActor) out.push(`<path d="${openHead(pts[0], pts[1])}" fill="none" stroke="${T.stroke}" stroke-width="1.2"/>`);
      } else {
        out.push(`<path d="${poly(pts)}" fill="none" stroke="${T.stroke}" stroke-width="1.2" stroke-dasharray="7 5"/><path d="${openHead(end, prev)}" fill="none" stroke="${T.stroke}" stroke-width="1.2"/>`);
      }
      for (const l of e.labels) out.push(txt(X(l.x), Y(l.y), l.text, { size: l.size, halo: true }));
      out.push('</g>');
    }
    // use cases
    for (const list of G.instances.values()) for (const n of list) {
      const uc = n.uc, a = n.w / 2, bb = n.h / 2, s = n.sz;
      out.push(`<g class="usecase" id="${esc(n.key.replace('@', '--'))}">${meta(uc.name, uc.desc)}<ellipse cx="${X(n.x)}" cy="${Y(n.y)}" rx="${a.toFixed(1)}" ry="${bb.toFixed(1)}" fill="${T.ucFill}" stroke="${T.stroke}" stroke-width="1.2"/>`);
      const head = n.shared ? ['«shared»'].concat(s.head) : s.head;
      const epH = s.epLines.length ? 8 + s.epLines.length * 14 : 0, total = head.length * LH + epH;
      let y = n.y - total / 2 + LH / 2;
      head.forEach((l, i) => { const isName = i >= head.length - s.head.length + (uc.stereo ? 1 : 0); out.push(txt(X(n.x), Y(y), l, { italic: isName && uc.abstract })); y += LH; });
      if (epH) {
        const ly = y - LH / 2 + 4, dy = ly - n.y, half = a * Math.sqrt(Math.max(0, 1 - (dy / bb) ** 2));
        out.push(`<line x1="${X(n.x - half)}" y1="${Y(ly)}" x2="${X(n.x + half)}" y2="${Y(ly)}" stroke="${T.stroke}"/>`);
        let ey = ly + 4 + 7;
        s.epLines.forEach((l, i) => { out.push(txt(X(n.x), Y(ey), l, { size: 11, italic: i === 0 })); ey += 14; });
      }
      out.push('</g>');
    }
    // actors
    for (const ac of M.actors) {
      const top = ac.y - ac.h / 2;
      out.push(`<g class="actor" id="${esc(ac.id)}">${meta(ac.name, ac.desc)}`);
      if (ac.kind === 'system') {
        out.push(`<rect x="${X(ac.x - ac.w / 2)}" y="${Y(top)}" width="${ac.w.toFixed(1)}" height="${ac.h.toFixed(1)}" fill="${T.ucFill}" stroke="${T.stroke}" stroke-width="1.2"/>`);
        ac.lines.forEach((l, i) => out.push(txt(X(ac.x), Y(top + 9 + LH / 2 + i * LH), l, { bold: i > 0, italic: i > 0 && ac.abstract })));
      } else {
        const cx = X(ac.x), t = Y(top);
        out.push(`<g fill="none" stroke="${T.stroke}" stroke-width="1.5" stroke-linecap="round"><circle cx="${cx}" cy="${t + 8}" r="7" fill="${T.bg}"/><path d="M${cx} ${t + 15}V${t + 33}M${cx - 14} ${t + 21}H${cx + 14}M${cx} ${t + 33}L${cx - 11} ${t + 48}M${cx} ${t + 33}L${cx + 11} ${t + 48}"/></g>`);
        const st = ac.stereo ? 1 : 0;
        ac.lines.forEach((l, i) => out.push(txt(X(ac.x), Y(top + 56 + LH / 2 + i * LH), l, { italic: i >= st && ac.abstract })));
      }
      out.push('</g>');
    }
    // notes
    for (const n of R.notes) {
      const x0 = X(n.x - n.w / 2), y0 = Y(n.y - n.h / 2), x1 = X(n.x + n.w / 2), y1 = Y(n.y + n.h / 2), f = 10;
      out.push(`<g class="note${n.auto ? ' condition' : ''}"${n.auto ? '' : ` id="${esc(n.id)}"`}>${meta(n.auto ? 'extend condition' : 'note ' + n.id, n.desc)}`);
      for (const l of n.links) out.push(`<path d="${poly(l)}" fill="none" stroke="${T.muted}" stroke-dasharray="3 3"/>`);
      out.push(`<path d="M${x0} ${y0}H${x1 - f}L${x1} ${y0 + f}V${y1}H${x0}Z" fill="${T.noteFill}" stroke="${T.stroke}"/><path d="M${x1 - f} ${y0}V${y0 + f}H${x1}" fill="none" stroke="${T.stroke}"/>`);
      n.lines.forEach((l, i) => out.push(txt(x0 + 9, y0 + 8 + 7.5 + i * 15, l, { anchor: 'start', size: 12 })));
      out.push('</g>');
    }
    out.push('</svg>');
    return out.join('\n');
  }

  // ───────────────────────────── public API ─────────────────────────────
  function render(xml, opts = {}) {
    const lenient = !!opts.lenient;
    const { M, errors, warnings } = buildModel(parseXML(String(xml)), lenient);
    const G = layout(M, warnings);
    const R = routeEdges(M, G, warnings);
    const svg = emit(M, G, R, opts.theme || 'mono');
    const res = { svg, warnings, errors };
    if (opts.debug) { // layout geometry for tests (pre-offset coordinates)
      res.geometry = {
        shapes: [...G.instances.values()].flat().map((n) => ({ key: n.key, kind: 'ellipse', x: n.x, y: n.y, w: n.w, h: n.h }))
          .concat(M.actors.map((a) => ({ key: a.id, kind: 'rect', x: a.x, y: a.y, w: a.w, h: a.h }))),
        containers: G.seq.map((s) => ({ id: s.id, x0: s.rx0, y0: s.rectTop, x1: s.rx1, y1: s.rectBottom }))
          .concat(G.allContainers.filter((c) => c.type === 'package' && (c.inst.length || c.subs.length)).map((c) => ({ id: c.id, x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h }))),
        edges: R.edges.map((e) => ({ type: e.rel.type, a: e.a.key, b: e.b.key, pts: e.pts, labels: e.labels.map((l) => ({ text: l.text, x: l.x, y: l.y, w: textW(l.text, l.size) + 6, h: l.size + 4 })) })),
        notes: R.notes.map((n) => ({ id: n.id, x: n.x, y: n.y, w: n.w, h: n.h })),
      };
    }
    return res;
  }

  function _cli(argv) {
    const fs = require('fs');
    let input = null, output = null, lenient = false, theme = 'mono';
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '-o' || a === '--out') output = argv[++i];
      else if (a === '--lenient') lenient = true;
      else if (a === '--theme') theme = argv[++i];
      else if (a === '-h' || a === '--help') { process.stdout.write('usage: use2case input.xml [-o out.svg] [--lenient] [--theme mono|blue]\n'); return; }
      else input = a;
    }
    if (!input) { process.stderr.write('usage: use2case input.xml [-o out.svg] [--lenient] [--theme mono|blue]\n'); process.exitCode = 2; return; }
    if (!THEMES[theme]) { process.stderr.write(`unknown theme "${theme}" (mono|blue)\n`); process.exitCode = 2; return; }
    try {
      const res = render(fs.readFileSync(input, 'utf8'), { lenient, theme });
      res.errors.forEach((e) => process.stderr.write('error (lenient): ' + e + '\n'));
      res.warnings.forEach((w) => process.stderr.write('warning: ' + w + '\n'));
      if (output) fs.writeFileSync(output, res.svg); else process.stdout.write(res.svg + '\n');
    } catch (e) {
      (e.warnings || []).forEach((w) => process.stderr.write('warning: ' + w + '\n'));
      process.stderr.write((e.errors ? e.errors.map((x) => 'error: ' + x).join('\n') : e.code === 'ENOENT' ? `error: cannot read file "${e.path}"` : String(e.stack || e)) + '\n');
      process.exitCode = 1;
    }
  }

  return { render, parseXML, THEMES, _cli, version: '1.0.0' };
});
