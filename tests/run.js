// Test runner: node tests/run.js [--png]
// Valid cases: render + geometric invariants. Invalid cases: expected error/warning codes.
'use strict';
const fs = require('fs'), path = require('path');
const { render } = require('../src/use2case.js');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

// ── helpers ──
const D = (body, title = 'T') => `<diagram title="${title}">\n${body}\n</diagram>`;
const box = (s, p = 0) => ({ x0: s.x - s.w / 2 - p, y0: s.y - s.h / 2 - p, x1: s.x + s.w / 2 + p, y1: s.y + s.h / 2 + p });
const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
function segRect(p, q, r) {
  let t0 = 0, t1 = 1; const dx = q.x - p.x, dy = q.y - p.y;
  const c = (pp, qq) => { if (pp === 0) return qq >= 0; const t = qq / pp; if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; } return true; };
  return c(-dx, p.x - r.x0) && c(dx, r.x1 - p.x) && c(-dy, p.y - r.y0) && c(dy, r.y1 - p.y) && t0 <= t1;
}
function segEll(p, q, s) {
  const a = s.w / 2, b = s.h / 2, ux = (p.x - s.x) / a, uy = (p.y - s.y) / b, dx = (q.x - p.x) / a, dy = (q.y - p.y) / b;
  const A = dx * dx + dy * dy, B = 2 * (ux * dx + uy * dy), C = ux * ux + uy * uy - 1;
  if (C <= 0) return true; if (!A) return false; const disc = B * B - 4 * A * C; if (disc < 0) return false;
  const r = Math.sqrt(disc), t1 = (-B - r) / (2 * A), t2 = (-B + r) / (2 * A);
  return (t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1);
}
const segHitsShape = (p, q, s) => (s.kind === 'ellipse' ? segEll(p, q, s) : segRect(p, q, box(s)));
function crossings(edges) {
  const segs = edges.flatMap((e, i) => e.pts.slice(1).map((p, k) => [e.pts[k], p, i]));
  let n = 0;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const [p, q, ei] = segs[i], [r, s, ej] = segs[j]; if (ei === ej) continue;
    const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x); if (!d) continue;
    const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d, u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d;
    if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) n++;
  }
  return n;
}

function checkGeometry(g) {
  const issues = [];
  const S = g.shapes;
  // 1. no shape overlap (shapes + notes)
  const all = S.map((s) => ({ id: s.key, r: box(s) })).concat(g.notes.map((n) => ({ id: 'note:' + n.id, r: box(n) })));
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++)
    if (hit(all[i].r, all[j].r)) {
      // ellipse bounding boxes may touch at corners; verify with true shapes when both ellipses
      issues.push(`overlap: ${all[i].id} × ${all[j].id}`);
    }
  // 2. no line through a non-endpoint shape
  for (const e of g.edges) for (let k = 1; k < e.pts.length; k++) for (const s of S) {
    if (s.key === e.a || s.key === e.b) continue;
    if (segHitsShape(e.pts[k - 1], e.pts[k], s)) issues.push(`edge ${e.type} ${e.a}→${e.b} passes through ${s.key}`);
  }
  // 3. labels: not overlapping each other, shapes, or notes
  const labels = g.edges.flatMap((e) => e.labels.map((l) => ({ t: `${l.text}(${e.a}→${e.b})`, r: box(l) })));
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) if (hit(labels[i].r, labels[j].r)) issues.push(`label overlap: ${labels[i].t} × ${labels[j].t}`);
    for (const s of all) if (hit(labels[i].r, s.r)) issues.push(`label ${labels[i].t} over ${s.id}`);
  }
  // 4. shapes never straddle a container border (ellipse fully in or out)
  for (const s of S) for (const c of g.containers) {
    const r = box(s); const inside = r.x0 >= c.x0 && r.x1 <= c.x1 && r.y0 >= c.y0 && r.y1 <= c.y1;
    if (hit(r, c) && !inside) issues.push(`${s.key} straddles border of ${c.id}`);
  }
  // 5. finite coordinates
  for (const s of S) if (![s.x, s.y, s.w, s.h].every(Number.isFinite)) issues.push(`non-finite geometry on ${s.key}`);
  return issues;
}

// ── cases ──
const valid = {
  'minimal': D(`<actor id="a" name="User"/><usecase id="u" name="Login"/><association from="a" to="u"/>`),
  'no-title-only-actors': `<diagram><actor id="a" name="A"/><actor id="b" name="B"/><generalization child="b" parent="a"/></diagram>`,
  'empty-subject': D(`<actor id="a" name="A"/><subject id="s" name="Empty System"/>`),
  'free-usecases-many': D(`<actor id="a" name="A"/><actor id="b" name="B" side="right"/>
    ${Array.from({ length: 8 }, (_, i) => `<usecase id="u${i}" name="Free Use Case ${i}"/><association from="${i % 2 ? 'b' : 'a'}" to="u${i}"/>`).join('')}`),
  'deep-include-chain': D(`<actor id="a" name="A"/><subject id="s" name="Chain">
    ${Array.from({ length: 6 }, (_, i) => `<usecase id="c${i}" name="Step ${i}"/>`).join('')}</subject>
    <association from="a" to="c0"/>${Array.from({ length: 5 }, (_, i) => `<include from="c${i}" to="c${i + 1}"/>`).join('')}`),
  'fan-out-includes': D(`<actor id="a" name="Clerk"/><subject id="s" name="Fan">
    <usecase id="hub" name="Process Order"/>${Array.from({ length: 7 }, (_, i) => `<usecase id="f${i}" name="Sub Task ${i}"/>`).join('')}</subject>
    <association from="a" to="hub"/>${Array.from({ length: 7 }, (_, i) => `<include from="hub" to="f${i}"/>`).join('')}`),
  'fan-in-includes': D(`<actor id="a" name="A"/><actor id="b" name="B" side="right"/><subject id="s" name="FanIn">
    ${Array.from({ length: 6 }, (_, i) => `<usecase id="s${i}" name="Source ${i}"/>`).join('')}<usecase id="common" name="Validate Input"/></subject>
    ${Array.from({ length: 6 }, (_, i) => `<association from="${i < 3 ? 'a' : 'b'}" to="s${i}"/><include from="s${i}" to="common"/>`).join('')}`),
  'extend-many-points': D(`<actor id="a" name="A"/><subject id="s" name="Ext">
    <usecase id="base" name="Place Order"><extensionPoint id="p1" name="before payment"/><extensionPoint id="p2" name="after payment"/><extensionPoint id="p3" name="on cancel"/></usecase>
    <usecase id="e1" name="Add Gift Wrap"/><usecase id="e2" name="Request Invoice"/><usecase id="e3" name="Refund"/></subject>
    <association from="a" to="base"/>
    <extend from="e1" to="base" points="p1" condition="gift selected"/><extend from="e2" to="base" points="p2 p1" condition="business customer"/><extend from="e3" to="base" points="p3"/>`),
  'generalization-deep': D(`<actor id="u" name="User"/><actor id="m" name="Member"/><actor id="v" name="VIP"/><actor id="g" name="Gold VIP"/>
    <actor id="adm" name="Admin" side="right"/><actor id="sa" name="Super Admin"/>
    <generalization child="m" parent="u"/><generalization child="v" parent="m"/><generalization child="g" parent="v"/><generalization child="sa" parent="adm"/>
    <subject id="s" name="Portal"><usecase id="p" name="Pay" abstract="true"/><usecase id="pc" name="Pay Card"/><usecase id="pp" name="Pay PayPal"/><usecase id="pb" name="Pay Bank"/><usecase id="cfg" name="Configure"/></subject>
    <association from="u" to="p"/><association from="adm" to="cfg"/>
    <generalization child="pc" parent="p"/><generalization child="pp" parent="p"/><generalization child="pb" parent="p"/>`),
  'multi-parent-actor': D(`<actor id="a" name="Buyer"/><actor id="b" name="Seller" side="right"/><actor id="c" name="Trader"/>
    <generalization child="c" parent="a"/><generalization child="c" parent="b"/>
    <subject id="s" name="Market"><usecase id="buy" name="Buy"/><usecase id="sell" name="Sell"/></subject>
    <association from="a" to="buy"/><association from="b" to="sell"/>`),
  'two-subjects-shared': D(`<actor id="a" name="A"/><actor id="b" name="B" side="right"/>
    <subject id="s1" name="Front"><usecase id="f" name="Front Only"/><usecase id="sh1" name="Shared One" subjects="s2"/><usecase id="sh2" name="Shared Two" subjects="s2"/></subject>
    <subject id="s2" name="Back"><usecase id="k" name="Back Only"/></subject>
    <association from="a" to="f"/><association from="a" to="sh1"/><association from="b" to="sh2"/><association from="b" to="k"/><include from="f" to="sh1"/>`),
  'chain-of-four-subjects-shared': D(`<actor id="a" name="A"/>
    ${[1, 2, 3, 4].map((i) => `<subject id="s${i}" name="Sys ${i}"><usecase id="u${i}" name="Own ${i}"/>${i < 4 ? `<usecase id="x${i}" name="Link ${i}-${i + 1}" subjects="s${i + 1}"/>` : ''}</subject>`).join('')}
    ${[1, 2, 3, 4].map((i) => `<association from="a" to="u${i}"/>`).join('')}${[1, 2, 3].map((i) => `<include from="u${i}" to="x${i}"/>`).join('')}`),
  'three-subject-share-fallback': D(`<actor id="a" name="A"/>
    <subject id="s1" name="One"><usecase id="log" name="Audit" subjects="s2 s3"/></subject><subject id="s2" name="Two"><usecase id="b" name="B Task"/></subject><subject id="s3" name="Three"><usecase id="c" name="C Task"/></subject>
    <association from="a" to="log"/><include from="b" to="log"/><include from="c" to="log"/>`),
  'non-adjacent-share': D(`<actor id="a" name="A"/>
    <subject id="s1" name="One"><usecase id="x" name="X12" subjects="s2"/><usecase id="y" name="Y13" subjects="s3"/><usecase id="z" name="Z14" subjects="s4"/></subject>
    <subject id="s2" name="Two"/><subject id="s3" name="Three"/><subject id="s4" name="Four"/>
    <association from="a" to="x"/><association from="a" to="y"/><association from="a" to="z"/>`),
  'nested-packages': D(`<actor id="a" name="A"/><subject id="s" name="ERP">
    <usecase id="top" name="Login"/>
    <package id="p1" name="Sales"><usecase id="s1" name="Quote"/><package id="p2" name="Orders"><usecase id="s2" name="Create Order"/><package id="p3" name="Returns"><usecase id="s3" name="Return Item"/></package></package></package>
    <package id="emptyPkg" name="Nothing"/></subject>
    <association from="a" to="top"/><association from="a" to="s1"/><association from="a" to="s2"/><association from="a" to="s3"/><include from="s2" to="top"/>`),
  'top-level-package': D(`<package id="org" name="Org"><actor id="a" name="Staff"/><usecase id="u" name="Clock In"/><subject id="s" name="HR"><usecase id="v" name="Request Leave"/></subject></package>
    <association from="a" to="u"/><association from="a" to="v"/>`),
  'kinds-stereotypes-navigability': D(`<actor id="h" name="Human" stereotype="primary"/><actor id="sys" name="Bank API" kind="system" stereotype="external"/><actor id="abs" name="Abstract Party" abstract="true" side="right"/>
    <subject id="s" name="Core" stereotype="subsystem, secure"><usecase id="u" name="Transfer" stereotype="critical"/><usecase id="v" name="Audit" abstract="true"/></subject>
    <association from="h" to="u" navigable="to" fromMult="1" toMult="*"/><association from="u" to="sys" navigable="both" name="calls"/><association from="abs" to="v" navigable="from" fromMult="0..1" toMult="1..*"/>`),
  'parallel-associations': D(`<actor id="a" name="A"/><usecase id="u" name="U"/><association from="a" to="u" name="first"/><association from="a" to="u" name="second"/>`),
  'notes-everywhere': D(`<actor id="a" name="A"/><subject id="s" name="S"><usecase id="u" name="Use"/><usecase id="v" name="Vee"/></subject>
    <association id="as" from="a" to="u"/><include id="inc" from="u" to="v"/>
    <note id="n1" for="a">On actor</note><note id="n2" for="u v">On two use cases</note><note id="n3" for="s">On subject</note>
    <note id="n4" for="as inc">On relationships</note><note id="n5" for="n1">On a note</note><note id="n6">Free floating note
with an explicit
line break</note>`),
  'long-names-unicode-entities': D(`<actor id="a" name="Very Long Actor Name That Must Wrap Nicely"/><subject id="s" name="Sistem Informasi Akademik &amp; Keuangan Terpadu Universitas"><usecase id="u" name="Mengelola Kartu Rencana Studi Mahasiswa Semester Ganjil"/>
    <usecase id="w" name="Supercalifragilisticexpialidocious_identifier_without_spaces"/><usecase id="j" name="日本語のユースケース名"/><usecase id="q" name="Quote &quot;this&quot; &lt;tag&gt; &#169; &#x263A;"/></subject>
    <association from="a" to="u"/><association from="a" to="w"/><association from="a" to="j"/><association from="a" to="q"/>
    <note id="n" for="u"><![CDATA[CDATA <b>not</b> markup & stays literal]]></note>`, 'Unicode &amp; Entities'),
  'comments-pi-doctype': `<?xml version="1.0"?>\n<!DOCTYPE diagram>\n<!-- leading -->\n<diagram title="C"><!-- inner --><actor id="a" name="A"/><usecase id="u" name="U"/><association from="a" to="u"/></diagram>\n<!-- trailing -->`,
  'all-right-side': D(`${[1, 2, 3, 4, 5].map((i) => `<actor id="a${i}" name="Actor ${i}" side="right"/>`).join('')}<subject id="s" name="S">${[1, 2, 3].map((i) => `<usecase id="u${i}" name="UC ${i}"/>`).join('')}</subject>
    ${[1, 2, 3, 4, 5].map((i) => `<association from="a${i}" to="u${(i % 3) + 1}"/>`).join('')}`),
  'crossing-bait': D(`<actor id="a" name="A"/><actor id="b" name="B"/><actor id="c" name="C"/><actor id="d" name="D"/>
    <subject id="s" name="S"><usecase id="u1" name="One"/><usecase id="u2" name="Two"/><usecase id="u3" name="Three"/><usecase id="u4" name="Four"/></subject>
    <association from="a" to="u4"/><association from="b" to="u3"/><association from="c" to="u2"/><association from="d" to="u1"/>`),
};
// stress: deterministic pseudo-random graph
(function () {
  let seed = 42; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const A = 10, U = 36;
  let x = Array.from({ length: A }, (_, i) => `<actor id="a${i}" name="Actor ${i}"${i % 4 === 3 ? ' kind="system"' : ''}/>`).join('');
  x += `<subject id="s1" name="Alpha">${Array.from({ length: 18 }, (_, i) => `<usecase id="u${i}" name="Alpha Use Case ${i}"${i === 5 ? ' subjects="s2"' : ''}/>`).join('')}</subject>`;
  x += `<subject id="s2" name="Beta"><package id="pk" name="Pkg">${Array.from({ length: U - 18 }, (_, i) => `<usecase id="u${i + 18}" name="Beta Use Case ${i + 18}"/>`).join('')}</package></subject>`;
  const seen = new Set(); const add = (s) => { if (!seen.has(s)) { seen.add(s); x += s; } };
  for (let i = 0; i < U; i++) add(`<association from="a${rnd(A)}" to="u${i}"/>`);
  for (let i = 0; i < 14; i++) { const f = rnd(U - 1), t = f + 1 + rnd(U - f - 1); add(`<include from="u${f}" to="u${t}"/>`); }
  for (let i = 0; i < 6; i++) { const f = rnd(U - 1), t = f + 1 + rnd(U - f - 1); add(`<extend from="u${t}" to="u${f}"/>`); }
  add('<generalization child="a1" parent="a0"/><generalization child="a2" parent="a0"/>');
  valid['stress-random'] = D(x, 'Stress');
})();

const invalid = {
  E00: '<diagram><actor id="a" name="A"></diagram>',
  E00b: '<diagram><actor id="a" name="A" name="B"/></diagram>',
  E00c: '<diagram/><diagram/>',
  E01: '<usecases/>',
  E02: D('<bogus/>'),
  E03: D('<actor id="a"/>'),
  E03b: D('<actor id="9bad" name="X"/>'),
  E05: D('<actor id="a" name="A"/><usecase id="a" name="U"/>'),
  E06: D('<actor id="a" name="A"/><association from="a" to="nope"/>'),
  E06b: D('<usecase id="u" name="U" subjects="ghost"/>'),
  E07: D('<actor id="a" name="A"/><actor id="b" name="B"/><association from="a" to="b"/>'),
  E08: D('<usecase id="u" name="U"/><include from="u" to="u"/>'),
  E09: D('<usecase id="u" name="U"/><usecase id="v" name="V"/><extend from="v" to="u" points="missing"/>'),
  E10: D('<actor id="a" name="A"/><usecase id="u" name="U"/><generalization child="a" parent="u"/>'),
  E11: D('<usecase id="u" name="U"/><usecase id="v" name="V"/><include from="u" to="v"/><include from="v" to="u"/>'),
  E11b: D('<actor id="a" name="A"/><actor id="b" name="B"/><generalization child="a" parent="b"/><generalization child="b" parent="a"/>'),
  E12: D('<actor id="a" name="A" kind="robot"/>'),
  E13: D('<actor id="a" name="A"/><usecase id="u" name="U"/><association from="a" to="u" toMult="1-*"/>'),
  E14: D('<subject id="s" name="S"><actor id="a" name="A"/></subject>'),
  E14b: D('<usecase id="u" name="U"><include from="u" to="u"/></usecase>'),
  E15: D('<usecase id="u" name="U" side="left"/>'),
  W04: D('<actor id="a" name="A" color="red"/>'),
  W16: D('<usecase id="u" name="Lonely"/>'),
  W17: D('<actor id="a" name="A"/><usecase id="u" name="U"><extensionPoint id="e" name="unused"/></usecase><association from="a" to="u"/>'),
  W18: valid['three-subject-share-fallback'],
};

// ── run ──
let pass = 0, fail = 0; const report = [];
const ok = (name, msg) => { pass++; report.push(`  ✔ ${name}${msg ? '  ' + msg : ''}`); };
const bad = (name, msg) => { fail++; report.push(`  ✘ ${name}  ${msg}`); };

report.push('Valid diagrams (geometry invariants):');
for (const [name, xml] of Object.entries(valid)) {
  try {
    const t = Date.now();
    const r = render(xml, { debug: true });
    fs.writeFileSync(path.join(OUT, name + '.svg'), r.svg);
    if (!/^<svg[\s\S]*<\/svg>$/.test(r.svg)) { bad(name, 'output is not an <svg> document'); continue; }
    if (/NaN|undefined|Infinity/.test(r.svg)) { bad(name, 'SVG contains NaN/undefined/Infinity'); continue; }
    const issues = checkGeometry(r.geometry);
    const cx = crossings(r.geometry.edges);
    const routeWarn = r.warnings.filter((w) => /^W19|^W20/.test(w));
    if (issues.length || routeWarn.length) bad(name, [...issues, ...routeWarn].slice(0, 6).join(' | ') + (issues.length > 6 ? ` (+${issues.length - 6} more)` : ''));
    else ok(name, `${r.geometry.shapes.length} shapes, ${r.geometry.edges.length} edges, ${cx} crossings, ${Date.now() - t}ms`);
  } catch (e) { bad(name, 'threw: ' + (e.errors ? e.errors.join(' / ') : e.stack)); }
}

report.push('\nInvalid input (expected codes):');
for (const [name, xml] of Object.entries(invalid)) {
  const code = name.slice(0, 3);
  let msgs = [];
  try { const r = render(xml); msgs = r.warnings; } catch (e) { msgs = (e.errors || [String(e)]).concat(e.warnings || []); }
  const found = msgs.some((m) => m.startsWith(code));
  if (found) ok(name, msgs.find((m) => m.startsWith(code)));
  else bad(name, `expected ${code}, got: ${msgs.join(' / ') || '(nothing)'}`);
  // lenient must never throw except on E00/E01
  if (code !== 'E00' && code !== 'E01') {
    try { render(xml, { lenient: true }); } catch (e) { bad(name + ' (lenient)', 'threw: ' + (e.errors ? e.errors.join(' / ') : e.message)); }
  }
}

console.log(report.join('\n'));
console.log(`\n${pass} passed, ${fail} failed. SVGs in ${path.relative(process.cwd(), OUT)}`);
process.exitCode = fail ? 1 : 0;
