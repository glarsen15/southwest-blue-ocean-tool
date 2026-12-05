(function () {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#2a78d6', '#1baf7a', '#eda100', '#008300', '#4a3aa7', '#e34948'];
const pct = x => Math.round(x * 100) + '%';

let tables = [];     // uploaded CSV tables, re-filtered on every run
let pasted = [];
let state = null;    // {brands, focus, reviews, docs, extraction, attributes, result}
let config = {};
let recTouched = false;

const brandList = () => $('brands').value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6);

function describeData() {
  const rows = tables.reduce((s, t) => s + t.table.length - 1, 0);
  $('loaded').textContent = tables.length || pasted.length
    ? `${tables.map(t => t.name).join(', ')}${tables.length ? ` (${rows} rows)` : ''}${pasted.length ? ` + ${pasted.length} pasted items` : ''}`
    : 'No data loaded.';
}

function addTable(text, name) {
  const table = Engine.parseCSV(text.replace(/^﻿/, ''));
  const cols = Engine.guessColumns(table[0] || []);
  if (cols.brand < 0 || cols.text < 0) throw new Error(`${name}: needs a company/airline column and a review text column. Found: ${(table[0] || []).join(', ')}`);
  tables.push({ name, table, cols });
}

function collect() {
  const brands = brandList();
  const opts = { from: $('from').value, to: $('to').value };
  let reviews = tables.flatMap(t => Engine.toReviews(t.table, t.cols, brands, Object.assign({ source: t.name }, opts)));
  reviews = reviews.concat(pasted.filter(p => brands.includes(p.brand)));
  const cap = +$('cap').value || 0;
  if (cap) reviews = brands.flatMap(b => reviews.filter(r => r.brand === b)
    .sort((a, c) => String(c.date || '').localeCompare(String(a.date || ''))).slice(0, cap));
  return { brands, reviews };
}

function run() {
  const { brands, reviews } = collect();
  if (brands.length < 4) throw new Error('Enter at least four competitors.');
  const empty = brands.filter(b => !reviews.some(r => r.brand === b));
  if (empty.length) throw new Error('No reviews found for: ' + empty.join(', ') + '. Check the names, date range and files.');
  const docs = Engine.prepare(reviews);
  const extraction = Engine.extract(docs, { k: Math.min(16, Math.max(7, +$('k').value || 11)), exclude: $('exclude').value.split(',') });
  const focus = brands.includes($('focus').value.trim()) ? $('focus').value.trim() : brands[0];
  state = { brands, focus, reviews, docs, extraction };
  state.attributes = extraction.attributes.map((a, i) => Object.assign({ id: i, include: true, original: { name: a.name, keywords: a.keywords.slice() } }, a));
  if (config.edits) config.edits.forEach(e => {
    const a = state.attributes.find(x => x.original.name === e.from);
    if (a) Object.assign(a, { name: e.name, keywords: e.keywords, include: e.include });
  });
  rescore();
}

/* Topics sharing a name are merged. */
function merged() {
  const map = new Map();
  for (const a of state.attributes) {
    if (!a.include || !a.keywords.length) continue;
    const key = a.name.trim().toLowerCase();
    if (!map.has(key)) map.set(key, { name: a.name.trim(), keywords: [], stability: [] });
    const m = map.get(key);
    m.keywords = [...new Set(m.keywords.concat(a.keywords))]; m.stability.push(a.stability);
  }
  return [...map.values()].map(m => ({ name: m.name, keywords: m.keywords, stability: m.stability.reduce((x, y) => x + y, 0) / m.stability.length }));
}

function rescore() {
  state.result = Engine.score(state.docs, merged(), state.brands);
  render();
}

function render() {
  const r = state.result;
  $('results').hidden = false;
  renderSample(); renderChart(); renderScores(); renderSplit(); renderOpenings(); renderAttributes(); renderMethod();
  if (!recTouched) $('recommendation').value = config.recommendation || draftRecommendation();
  syncPrint();
  $('status').textContent = `${r.rows.length} attributes scored from ${state.reviews.length} reviews.` +
    (r.rows.length < 7 ? ' Fewer than seven: raise "Topics to extract" or add data.' : '');
  $('evidence').innerHTML = '';
}

function renderSample() {
  const rows = state.brands.map(b => {
    const mine = state.reviews.filter(x => x.brand === b);
    const dates = mine.map(x => x.date).filter(Boolean).sort();
    const rated = mine.filter(x => x.rating !== null && x.scale);
    const yesNo = state.reviews.every(x => x.rating === null || x.rating === 1 || x.rating === 5);
    const sources = [...new Set(mine.map(x => x.source))].join(', ');
    return `<tr><td>${esc(b)}</td><td>${mine.length}</td><td>${dates.length ? dates[0] + ' to ' + dates[dates.length - 1] : 'undated'}</td><td>${!rated.length ? '—' : yesNo ? pct(rated.filter(x => x.rating === 5).length / rated.length) + ' recommend' : (rated.reduce((s, x) => s + x.rating, 0) / rated.length).toFixed(1) + ' / ' + rated[0].scale}</td><td>${esc(sources)}</td></tr>`;
  }).join('');
  $('sample').textContent = (config.sourceNote ? config.sourceNote + ' ' : '') + `Sample: ${state.reviews.length} items, ${state.extraction.sentences} sentences with candidate terms.`;
  $('sampleTable').innerHTML = `<table><tr><th>Company</th><th>Items</th><th>Dates</th><th>Reviewers’ own verdict</th><th>Source</th></tr>${rows}</table>`;
}

function marker(i, x, y, size, color) {
  const a = `fill="${color}" stroke="#fff" stroke-width="1.5"`, s = size;
  return [
    `<circle cx="${x}" cy="${y}" r="${s}" ${a}/>`,
    `<rect x="${x - s}" y="${y - s}" width="${2 * s}" height="${2 * s}" ${a}/>`,
    `<path d="M${x} ${y - s * 1.4}L${x + s * 1.4} ${y}L${x} ${y + s * 1.4}L${x - s * 1.4} ${y}Z" ${a}/>`,
    `<path d="M${x} ${y - s * 1.3}L${x + s * 1.3} ${y + s}L${x - s * 1.3} ${y + s}Z" ${a}/>`,
    `<path d="M${x - s * 1.3} ${y - s}L${x + s * 1.3} ${y - s}L${x} ${y + s * 1.3}Z" ${a}/>`,
    `<path d="M${x - s * .5} ${y - s * 1.3}h${s}v${s * .8}h${s * .8}v${s}h${-s * .8}v${s * .8}h${-s}v${-s * .8}h${-s * .8}v${-s}h${s * .8}Z" ${a}/>`
  ][i];
}

function renderChart() {
  const rows = state.result.rows, brands = state.brands;
  const W = 1000, H = 600, L = 100, R = 20, T = 62, B = 200;
  const step = (W - L - R) / rows.length;
  const x = i => L + step * (i + 0.5), y = v => T + (5 - v) / 4 * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Strategy canvas; values are in the score table below" font-family="system-ui,sans-serif" font-size="12">`;
  s += `<text x="${W / 2}" y="24" text-anchor="middle" font-size="18" font-weight="700" fill="#17191c">Strategy Canvas: ${esc(state.focus)} vs. Competitors</text>`;
  rows.forEach((row, i) => {
    const tag = row.gap && row.commoditized ? ['GAP + TIED', '#fdecd8'] : row.gap ? ['GAP', '#fdecd8'] : row.commoditized ? ['TIED', '#eceef1'] : null;
    if (tag) s += `<rect x="${x(i) - step / 2 + 2}" y="${T}" width="${step - 4}" height="${H - T - B}" fill="${tag[1]}"/><text x="${x(i)}" y="${T - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#565b63">${tag[0]}</text>`;
  });
  for (let v = 1; v <= 5; v++) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 3 ? '#8b9098' : '#e2e4e8'}" ${v === 3 ? 'stroke-dasharray="5 4"' : ''}/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" fill="#565b63">${v}</text>`;
  s += `<text transform="translate(58 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" fill="#565b63">Sentiment score (3 = evenly split)</text>`;
  rows.forEach((row, i) => { s += `<text transform="translate(${x(i)} ${H - B + 18}) rotate(-35)" text-anchor="end" fill="#17191c">${esc(row.name)}</text>`; });
  const order = brands.map((b, i) => [b, i]).sort((a, b) => (a[0] === state.focus) - (b[0] === state.focus));
  for (const [b, i] of order) {
    const focus = b === state.focus;
    let d = '', pen = false;
    rows.forEach((row, j) => {
      const v = row.cells[b].score;
      if (v === null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(j)} ${y(v)}`; pen = true;
    });
    s += `<path d="${d}" fill="none" stroke="${COLORS[i]}" stroke-width="${focus ? 4 : 2}"/>`;
    rows.forEach((row, j) => {
      const c = row.cells[b];
      if (c.score === null) return;
      s += `<g data-tip="${esc(`${b} · ${row.name}: ${c.score.toFixed(2)} ± ${c.ci.toFixed(2)} (${c.n} reviews)`)}">${marker(i, x(j), y(c.score), focus ? 6 : 4.5, COLORS[i])}<circle cx="${x(j)}" cy="${y(c.score)}" r="11" fill="transparent"/></g>`;
    });
  }
  /* legend sits under the plot, with its own title below the company names */
  const slot = 130, start = (W - slot * brands.length) / 2;
  brands.forEach((b, i) => {
    const cx = start + slot * i + 22;
    s += `<line x1="${cx - 12}" x2="${cx + 12}" y1="${H - 50}" y2="${H - 50}" stroke="${COLORS[i]}" stroke-width="${b === state.focus ? 4 : 2}"/>${marker(i, cx, H - 50, 5, COLORS[i])}`;
    s += `<text x="${cx + 18}" y="${H - 46}" font-size="13" font-weight="${b === state.focus ? 700 : 400}" fill="#17191c">${esc(b)}</text>`;
  });
  s += `<text x="${W / 2}" y="${H - 16}" text-anchor="middle" font-size="13" font-weight="700" fill="#17191c">Company</text>`;
  s += '</svg>';
  $('chart').innerHTML = `${s}<p class="note">GAP: even the best score is below 3. TIED: commoditized, best and worst within 0.5 points.</p>`;
}

function renderScores() {
  const head = state.brands.map(b => `<th>${esc(b)}</th>`).join('');
  const body = state.result.rows.map((row, i) => `<tr><th>${esc(row.name)}</th>` + state.brands.map(b => {
    const c = row.cells[b];
    return `<td>${c.score === null ? '<span>n/a</span>' : `<button class="cell" data-row="${i}" data-brand="${esc(b)}">${c.score.toFixed(2)}</button> ±${c.ci.toFixed(2)}`}<span class="sub">${c.n} reviews · ${pct(c.freq)}</span><span class="sub">${c.pos}+ ${c.neu}○ ${c.neg}−</span></td>`;
  }).join('') + `<td>${row.spread === null ? '—' : row.spread.toFixed(2)}</td></tr>`).join('');
  $('scores').innerHTML = `<table><tr><th>Attribute</th>${head}<th>Spread</th></tr>${body}</table>`;
}

/* Before/after comparison for the focus company, set by "splitDate" in data/config.json. */
function renderSplit() {
  const date = config.splitDate, f = state.focus;
  const docs = state.docs.filter(d => d.brand === f && d.date);
  const parts = date ? [docs.filter(d => d.date < date), docs.filter(d => d.date >= date)] : [];
  if (!parts.length || parts.some(p => !p.length)) { $('split').innerHTML = ''; return; }
  const res = parts.map(p => Engine.score(p, merged(), [f]).rows);
  const verdict = p => { const r = p.filter(d => d.rating !== null); return r.length ? ', ' + pct(r.filter(d => d.rating / d.scale >= 0.7).length / r.length) + ' positive verdict' : ''; };
  const cell = c => `<td>${c.score === null ? 'n/a' : c.score.toFixed(2) + ' ±' + c.ci.toFixed(2)}<span class="sub">${c.n} reviews · ${pct(c.freq)}</span></td>`;
  $('split').innerHTML = `<h3>${esc(f)} before and after ${esc(config.splitLabel || date)}</h3>
    <table><tr><th>Attribute</th><th>Before ${esc(date)} (${parts[0].length} reviews${verdict(parts[0])})</th><th>From ${esc(date)} (${parts[1].length} reviews${verdict(parts[1])})</th></tr>` +
    state.result.rows.map(r => `<tr><th>${esc(r.name)}</th>${res.map(rows => cell(rows.find(x => x.name === r.name).cells[f])).join('')}</tr>`).join('') +
    '</table><p class="note">Small samples have wide intervals. Where the two intervals overlap, do not read the difference as a real change.</p>';
}

function showEvidence(i, brand) {
  const row = state.result.rows[i], c = row.cells[brand];
  const pick = label => c.evidence.filter(e => e.label === label).sort((a, b) => Math.abs(b.s) - Math.abs(a.s)).slice(0, 6);
  $('evidence').innerHTML = `<h3>${esc(brand)} · ${esc(row.name)}</h3>` + ['pos', 'neg', 'neu'].map(l =>
    `<p><b>${{ pos: 'Favourable', neg: 'Unfavourable', neu: 'Neutral' }[l]} (${c[l]})</b></p>` +
    pick(l).map(e => `<blockquote>${esc(e.text)} <span class="sub">${esc(e.source || '')} ${esc(e.date || '')} · sentence score ${e.s.toFixed(2)}</span></blockquote>`).join('')).join('');
  $('evidence').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function openings() {
  const rows = state.result.rows.filter(r => r.spread !== null);
  return {
    commodity: rows.filter(r => r.commoditized),
    closest: rows.slice().sort((a, b) => a.spread - b.spread)[0],
    gaps: rows.filter(r => r.gap).sort((a, b) => a.max - b.max),
    weakest: rows.slice().sort((a, b) => a.max - b.max)[0]
  };
}

function renderOpenings() {
  const o = openings(), opt = state.result.options;
  const li = r => `<li><b>${esc(r.name)}</b>: mean ${r.mean.toFixed(2)}, spread ${r.spread.toFixed(2)}, best is ${esc(r.leader)} at ${r.max.toFixed(2)}; mentioned in ${pct(r.share)} of reviews. ${r.separated ? 'Top and bottom intervals do not overlap.' : 'Top and bottom intervals overlap, so the ranking may be noise.'}</li>`;
  $('openings').innerHTML =
    `<p><b>Commoditized</b> (spread ≤ ${opt.commodity} points):</p>` + (o.commodity.length ? `<ul>${o.commodity.map(li).join('')}</ul>` : `<p>None meets the rule.${o.closest ? ' Closest:' : ''}</p>${o.closest ? `<ul>${li(o.closest)}</ul>` : ''}`) +
    `<p><b>Gap</b> (even the best company scores below ${opt.gap.toFixed(1)}):</p>` + (o.gaps.length ? `<ul>${o.gaps.map(li).join('')}</ul>` : `<p>None meets the rule.${o.weakest ? ' Weakest best-in-class:' : ''}</p>${o.weakest ? `<ul>${li(o.weakest)}</ul>` : ''}`);
}

function draftRecommendation() {
  const f = state.focus, o = openings();
  const rel = state.result.rows.filter(r => r.cells[f].score !== null && r.mean !== null)
    .map(r => ({ r, d: r.cells[f].score - r.mean })).sort((a, b) => b.d - a.d);
  if (!rel.length) return '';
  const fmt = x => `${x.r.name} (${x.r.cells[f].score.toFixed(2)} vs. average ${x.r.mean.toFixed(2)})`;
  const gap = o.gaps.slice().sort((a, b) => b.share - a.share)[0] || o.weakest;
  const above = rel.filter(x => x.d > 0).slice(0, 2), below = rel.filter(x => x.d < 0).slice(-2).reverse();
  const flat = o.commodity.find(r => r !== gap) || (o.closest !== gap ? o.closest : null);
  return [`DRAFT generated from the scores. Rewrite after reading the evidence.`,
    `RAISE: ${gap.name}. Best score in the set is only ${gap.max.toFixed(2)} and ${pct(gap.share)} of reviews raise it.`,
    `PROTECT: ${above.length ? above.map(fmt).join('; ') : f + ' is not above the average on any attribute'}.`,
    `FIX: ${below.length ? below.map(fmt).join('; ') : f + ' is not below the average on any attribute'}.`,
    flat ? `DO NOT OVERSPEND: ${flat.name}, where companies are hard to tell apart (spread ${flat.spread.toFixed(2)}).` : '',
    `CREATE: reviews describe what exists, so any new attribute has to be tested with non-customers.`].filter(Boolean).join('\n\n');
}

function renderAttributes() {
  const stats = Object.fromEntries(state.result.rows.map(r => [r.name.toLowerCase(), r]));
  $('attributes').innerHTML = state.attributes.map(a => {
    const row = stats[a.name.trim().toLowerCase()];
    const edited = a.name !== a.original.name || a.keywords.join() !== a.original.keywords.join() || !a.include;
    let data = '';
    if (row && a.include) {
      const hits = a.keywords.map(k => [k, row.keywordHits[Engine.tokenize(k).map(Engine.stem).join(' ')] || 0]).sort((x, y) => y[1] - x[1]);
      const all = state.brands.flatMap(b => row.cells[b].evidence.map(e => Object.assign({ b }, e))).filter(e => e.text.length > 25 && e.text.length < 220);
      const quotes = [all.slice().sort((x, y) => y.s - x.s)[0], all.slice().sort((x, y) => x.s - y.s)[0]].filter(Boolean);
      data = `<div class="sub">${row.mentions} reviews mention it · keyword sentence hits: ${hits.map(h => `${esc(h[0])} ${h[1]}`).join(', ')} · seed stability ${pct(row.stability)}</div>` +
        quotes.map(q => `<blockquote>“${esc(q.text)}” <span class="sub">${esc(q.b)} · ${esc(q.source || '')} ${esc(q.date || '')}</span></blockquote>`).join('');
    }
    if (!a.include) data = '<div class="sub">Excluded by analyst.</div>';
    return `<div class="attr" data-id="${a.id}"><div class="row">
      <label><span class="edit-only"><input type="checkbox" data-f="include" ${a.include ? 'checked' : ''}>Name</span><input data-f="name" value="${esc(a.name)}"></label>
      <label><span class="edit-only">Keywords</span><input data-f="keywords" value="${esc(a.keywords.join(', '))}"></label></div>
      ${edited ? `<div class="sub">Analyst edit. Extracted as “${esc(a.original.name)}”: ${esc(a.original.keywords.join(', '))}</div>` : ''}${data}</div>`;
  }).join('');
}

function renderMethod() {
  const o = state.result.options, v = Engine.validate(state.docs), e = state.extraction;
  $('method').innerHTML = `<ol>
    <li><b>Split</b> each item into sentences, also breaking at “but”, “however” and “although”.</li>
    <li><b>Extract.</b> Count words and word pairs, drop filler, brand names and opinion words, keep the ${e.vocabSize} most common (in at least ${e.minDf} reviews). Non-negative matrix factorisation on sentence TF-IDF groups words that appear together into topics (seed 42). A word joins one topic if at least 40% of its weight sits there. “Seed stability” is the share of a topic's top five words that stay together under two other random starts.</li>
    <li><b>Mention.</b> A review mentions an attribute if one of its sentences contains one of the keywords. Each review counts once per attribute.</li>
    <li><b>Sentiment.</b> Matching sentences are scored with a word list (−3 to +3), with negation and intensifiers, squashed to −1…+1 and averaged. An attribute’s own keywords are left out of this, so a word such as “delay” cannot make delay mentions negative by itself. Above +${o.threshold} is favourable, below −${o.threshold} unfavourable, otherwise neutral.</li>
    <li><b>Score = 1 + 4 × (favourable + ½ neutral + 1) / (mentions + 2).</b> 1 is all unfavourable, 3 evenly split, 5 all favourable. The +1 and +2 pull small samples toward 3. Fewer than ${o.minN} mentions: no score. The ± is a normal-approximation 95% interval.</li>
    <li><b>Frequency</b> is shown beside each score and not blended into it, so importance and satisfaction stay separate.</li>
    <li><b>Openings.</b> Commoditized: best minus worst ≤ ${o.commodity}. Gap: best score &lt; ${o.gap.toFixed(1)}. These cut-offs are judgment calls: half a point is one eighth of the scale, and 3.0 is the break-even point.</li></ol>
    <p><b>Check against reviewers’ own verdicts</b> (star rating, or recommend yes/no): ${v ? `across ${v.n} rated reviews, word-list sentiment correlates with the reviewer's own verdict at r = ${v.r.toFixed(2)}${v.agreement === null ? '' : `, and agrees on direction for ${pct(v.agreement)} of ${v.polar} clearly good or bad reviews`}.` : 'not available (fewer than 20 rated reviews).'}</p>
    <p><b>Sensitivity test:</b> ${sensitivity()}</p>${config.auditNote ? `<p><b>Spot check:</b> ${esc(config.auditNote)}</p>` : ''}
    <p><b>Limits.</b> People who post reviews are not a random sample and lean toward bad experiences, so compare companies with each other rather than reading a score as satisfaction. The word list misses sarcasm and context. A sentence about one thing can lend its tone to a keyword it only names in passing. The score is perception, not performance: it does not measure price or on-time rate. The method cannot see non-customers.</p>`;
}

/* Do the conclusions survive if neutral mentions are thrown out instead of counted as half? */
function sensitivity() {
  const rows = state.result.rows.filter(r => r.spread !== null);
  const alt = rows.map(r => {
    const v = state.brands.filter(b => r.cells[b].score !== null)
      .map(b => [b, 1 + 4 * (r.cells[b].pos + 1) / (r.cells[b].pos + r.cells[b].neg + 2)]).sort((x, y) => y[1] - x[1]);
    return { r, leader: v[0][0], spread: v[0][1] - v[v.length - 1][1] };
  });
  const names = list => list.map(x => x.r.name).join(', ') || 'none';
  const cut = state.result.options.commodity;
  return `rescoring without neutral mentions keeps the same leader on ${alt.filter(x => x.leader === x.r.leader).length} of ${alt.length} attributes. Commoditized under both scoring rules: ${names(alt.filter(x => x.r.commoditized && x.spread <= cut))}. Commoditized only when neutrals count: ${names(alt.filter(x => x.r.commoditized && x.spread > cut))}.`;
}

function syncPrint() {
  const url = $('toolUrl').value.trim();
  $('printLink').textContent = url || '[add your published link before printing]';
  if (url) $('printLink').href = url;
  $('recPrint').textContent = $('recommendation').value;
  $('refPrint').textContent = $('reflection').value || '[Add your 250-500 word reflection before submitting.]';
  const n = ($('reflection').value.match(/\S+/g) || []).length;
  $('wordCount').textContent = `${n} words${n < 250 ? ' (need at least 250)' : n > 500 ? ' (over 500)' : ''}`;
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function currentConfig() {
  return {
    sourceNote: config.sourceNote || '', splitDate: config.splitDate || '', splitLabel: config.splitLabel || '', auditNote: config.auditNote || '', brands: $('brands').value, focus: $('focus').value, from: $('from').value, to: $('to').value,
    cap: $('cap').value, k: $('k').value, exclude: $('exclude').value, toolUrl: $('toolUrl').value,
    edits: state.attributes.filter(a => a.name !== a.original.name || a.keywords.join() !== a.original.keywords.join() || !a.include)
      .map(a => ({ from: a.original.name, name: a.name, keywords: a.keywords, include: a.include })),
    recommendation: $('recommendation').value, reflection: $('reflection').value
  };
}

function guard(fn, message) {
  $('status').textContent = message || 'Working…';
  setTimeout(() => {
    try { fn(); } catch (e) { $('status').textContent = e.message; console.error(e); }
  }, 30);
}

$('files').addEventListener('change', async e => {
  try {
    for (const f of e.target.files) {
      $('status').textContent = 'Reading ' + f.name + '…';
      const text = /\.gz$/i.test(f.name)
        ? await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text()
        : await f.text();
      addTable(text, f.name);
    }
    $('status').textContent = '';
  } catch (err) { $('status').textContent = err.message; }
  describeData();
});
$('addPaste').onclick = () => {
  const brand = brandList().find(b => b.toLowerCase() === $('pasteBrand').value.trim().toLowerCase());
  if (!brand) { $('status').textContent = 'Company must match one of the competitors.'; return; }
  const source = $('pasteSource').value.trim() || 'pasted';
  $('pasteText').value.split(/\n\s*\n/).map(s => s.trim()).filter(s => s.length >= 20)
    .forEach(text => pasted.push({ brand, text, date: null, rating: null, scale: null, source }));
  $('pasteText').value = ''; describeData();
};
$('clear').onclick = () => { tables = []; pasted = []; config = {}; recTouched = false; $('files').value = ''; $('results').hidden = true; describeData(); };
$('run').onclick = () => { recTouched = false; guard(run); };
$('rescore').onclick = () => guard(rescore);
$('reset').onclick = () => guard(() => {
  state.attributes.forEach(a => Object.assign(a, { name: a.original.name, keywords: a.original.keywords.slice(), include: true }));
  rescore();
});
$('attributes').addEventListener('change', e => {
  const box = e.target.closest('.attr'); if (!box) return;
  const a = state.attributes[+box.dataset.id], f = e.target.dataset.f;
  if (f === 'include') a.include = e.target.checked;
  else if (f === 'name') a.name = e.target.value.trim() || a.original.name;
  else a.keywords = e.target.value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
});
$('scores').addEventListener('click', e => { const b = e.target.closest('.cell'); if (b) showEvidence(+b.dataset.row, b.dataset.brand); });
$('chart').addEventListener('mousemove', e => {
  const g = e.target.closest('[data-tip]'), t = $('tooltip');
  t.hidden = !g;
  if (g) { t.textContent = g.dataset.tip; t.style.left = Math.min(e.clientX + 12, innerWidth - 270) + 'px'; t.style.top = e.clientY + 12 + 'px'; }
});
$('chart').addEventListener('mouseleave', () => { $('tooltip').hidden = true; });
$('recommendation').oninput = () => { recTouched = true; syncPrint(); };
$('reflection').oninput = syncPrint;
$('toolUrl').oninput = syncPrint;
$('print').onclick = () => { syncPrint(); window.print(); };
$('dlConfig').onclick = () => download('config.json', JSON.stringify(currentConfig(), null, 2));
$('dlData').onclick = () => {
  const q = v => '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"';
  download('reviews.csv', 'airline,review,date,rating,source\n' + state.reviews.map(r => [r.brand, r.text, r.date, r.rating, r.source].map(q).join(',')).join('\n'));
};

const LOADING = 'Loading the review data and calculating results. This can take a minute or more. Please keep this page open.';

/* A published copy loads data/reviews.csv and data/config.json so visitors see results immediately. */
(async function boot() {
  if (/^https:/.test(location.protocol)) $('toolUrl').value = location.href.split(/[?#]/)[0];
  let found = false;
  $('setup').open = false;
  $('status').textContent = LOADING;
  try {
    const c = await fetch('data/config.json'); if (c.ok) config = await c.json();
    ['brands', 'focus', 'from', 'to', 'cap', 'k', 'exclude', 'reflection', 'toolUrl'].forEach(k => { if (config[k]) $(k).value = config[k]; });
    const d = await fetch('data/reviews.csv');
    if (d.ok) { addTable(await d.text(), 'reviews.csv'); describeData(); found = true; guard(run, LOADING); }
  } catch (e) { /* opened from disk or no bundled data: use the upload form */ }
  if (!found) { $('setup').open = true; $('status').textContent = ''; }
})();
})();
