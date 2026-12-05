/* Blue Ocean Attribute Extractor - analysis engine.
   Pure functions, no network, no API key. Same input + same settings = same output. */
(function (root) {
'use strict';

const words = s => s.trim().split(/\s+/);

/* ---------- Sentiment lexicon (-3..+3). Edit here to change how sentences are judged. ---------- */
const LEX = {};
const addLex = (v, s) => words(s).forEach(w => { LEX[w] = v; });
addLex(3, 'excellent amazing awesome outstanding fantastic exceptional superb wonderful perfect loved love best phenomenal flawless incredible');
addLex(2, 'great friendly helpful comfortable comfy enjoyed enjoy pleasant impressed smooth easy kind courteous professional efficient clean recommend recommended happy pleased attentive polite spacious roomy generous seamless quick reliable thank thanks thankful nice glad delicious welcoming accommodating');
addLex(1, 'good fine decent ok okay fast free improved improvement fair reasonable affordable cheap convenient adequate satisfied liked prefer smile smiling punctual early ontime refreshing helped resolved');
addLex(-1, 'late delay delayed delays slow expensive cramped tight small charge charged extra wait waited waiting problem problems issue issues limited lacking missing difficult hard confusing confused crowded old dated noisy cold hot unfortunately mediocre average complaint complain overpriced pricey');
addLex(-2, 'bad poor rude cancel canceled cancelled cancellation lost broken dirty uncomfortable disappointed disappointing disappointment frustrated frustrating annoyed annoying unhelpful useless fail failed failure damaged stranded refused refuse denied deny unacceptable terrible unprofessional inconvenient inconvenience stuck mess chaos chaotic upset angry misleading lied lie overbooked bumped smelly filthy waste ignored sorry nightmare unfriendly dismissive');
addLex(-3, 'worst horrible awful appalling disgusting atrocious abysmal scam fraud hate hated pathetic outrageous incompetent disaster ridiculous horrendous theft robbed');

const NEGATORS = new Set(words("not no never none nothing nobody neither nor without cannot cant can't dont don't didnt didn't isnt isn't wasnt wasn't werent weren't wont won't wouldnt wouldn't couldnt couldn't doesnt doesn't aint hardly barely"));
const BOOST = new Set(words('very really extremely so incredibly super totally absolutely completely'));

/* ---------- Words that can never name an attribute ---------- */
const STOP = new Set(words(`a about above after again against all almost also although always am an and another any anyone anything are aren't around as ask asked at away back be became because been before being below best better between both but by came can cannot can't come could couldn't day days did didn't do does doesn't doing done don't down during each either else enough even ever every everyone everything few find finally first for found from further get gets getting give given go goes going gone got gotten had hadn't has hasn't have haven't having he her here hers herself him himself his how however i i'd i'll i'm i've if in instead into is isn't it it's its itself just keep kept know knew last later least left less let like little long look looked lot lots made make makes making many may maybe me mean might more most mostly much must my myself near need needed never new next no nobody none nor not nothing now of off offer offered often on once one only onto or other others our ours ourselves out over overall own part per put quite rather really right said same saw say saying says second see seem seemed seems seen several she should shouldn't since so some someone something sometimes soon still such sure take taken takes taking tell than that that's the their theirs them themselves then there there's these they they're thing things think this those though thought three through thus time times to today together told too took toward tried try trying turn two under unless until up upon us use used using very via want wanted wants was wasn't way we we're we've well went were weren't what when where whether which while who whole whom why will with within without won't would wouldn't yes yet you you're your yours yourself
airline airlines air airway airways flight flights fly flies flew flying flown plane planes aircraft trip trips travel traveled travelled traveling travelling traveler passenger passengers customer customers people person experience review company business service services
southwest delta united american jetblue alaska spirit frontier hawaiian allegiant swa aa ua dl jet blue
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december week weeks month months year years morning evening night yesterday tomorrow minute minutes min mins am pm today ago hour hours hr hrs
usa us u.s city airport round return returned way ways around recently actually basically definitely probably simply truly certainly honestly literally apparently especially usually however therefore`));

const IRREG = { bags: 'bag', luggage: 'baggage', delayed: 'delay', delays: 'delay', delaying: 'delay',
  cancelled: 'cancel', canceled: 'cancel', cancellation: 'cancel', cancellations: 'cancel', cancelling: 'cancel', canceling: 'cancel',
  seats: 'seat', seating: 'seat', seated: 'seat', boarded: 'board', boarding: 'board', checked: 'check', checking: 'check',
  charged: 'charge', charges: 'charge', charging: 'charge', fees: 'fee', booked: 'book', booking: 'book', bookings: 'book',
  attendants: 'attendant', agents: 'agent', staff: 'staff', crews: 'crew', refunded: 'refund', refunds: 'refund',
  paid: 'pay', paying: 'pay', payment: 'pay', changed: 'change', changes: 'change', changing: 'change' };

function stem(w) {
  if (IRREG[w]) return IRREG[w];
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

const tokenize = s => (s.toLowerCase().replace(/[’‘]/g, "'").replace(/on[- ]time/g, 'ontime')
  .replace(/wi-fi/g, 'wifi').replace(/carry[- ]?ons?\b/g, 'carryon').replace(/check[- ]in/g, 'checkin')
  .match(/[a-z']+/g) || []).map(w => w.replace(/^'+|'+$/g, '').replace(/'s$/, '')).filter(Boolean);

const splitSentences = text => String(text)
  .split(/(?:[.!?;]+(?:\s+|$)|\n+|,?\s+\b(?:but|however|although)\b\s+)/i)
  .map(s => s.trim()).filter(s => s.length > 2);

/* Sum of lexicon hits, flipped by a negator in the previous 3 words, boosted by an intensifier.
   Result is squashed to -1..1. */
function sentiment(tokens) {
  let sum = 0;
  for (let i = 0; i < tokens.length; i++) {
    let v = Object.prototype.hasOwnProperty.call(LEX, tokens[i]) ? LEX[tokens[i]] : 0;
    if (!v) continue;
    if (i > 0 && BOOST.has(tokens[i - 1])) v *= 1.5;
    for (let j = Math.max(0, i - 3); j < i; j++) if (NEGATORS.has(tokens[j])) { v *= -0.75; break; }
    sum += v;
  }
  return sum / Math.sqrt(sum * sum + 8);
}

/* Candidate attribute terms in a sentence: content words and adjacent content-word pairs. */
function termsOf(tokens, exclude) {
  const out = [];
  let prev = null;
  for (const t of tokens) {
    const s = stem(t);
    const ok = t.length > 2 && !STOP.has(t) && !STOP.has(s) && !(s in LEX && s !== 'delay' && s !== 'cancel') &&
      !(t in LEX && s !== 'delay' && s !== 'cancel') && !NEGATORS.has(t) && !exclude.has(s) && !exclude.has(t);
    if (!ok) { prev = null; continue; }
    out.push(s);
    if (prev && prev !== s) out.push(prev + ' ' + s);
    prev = s;
  }
  return out;
}

function prepare(reviews) {
  return reviews.map((r, i) => ({
    id: i, brand: r.brand, rating: r.rating, scale: r.scale, date: r.date, source: r.source,
    sentences: splitSentences(r.text).map(text => {
      const tokens = tokenize(text);
      const stems = tokens.map(stem);
      return { text, tokens, stems, s: sentiment(tokens) };
    })
  }));
}

function rng(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* Non-negative matrix factorisation of the sparse sentence x term TF-IDF matrix. */
function nmf(rows, m, k, seed, iters) {
  const n = rows.length, rand = rng(seed);
  const W = new Float64Array(n * k).map(() => rand() * 0.5 + 0.01);
  const H = new Float64Array(k * m).map(() => rand() * 0.5 + 0.01);
  const gram = (M, count, get) => {
    const G = new Float64Array(k * k);
    for (let x = 0; x < count; x++) for (let a = 0; a < k; a++) {
      const va = M[get(x, a)];
      for (let b = a; b < k; b++) G[a * k + b] += va * M[get(x, b)];
    }
    for (let a = 0; a < k; a++) for (let b = 0; b < a; b++) G[a * k + b] = G[b * k + a];
    return G;
  };
  for (let it = 0; it < iters; it++) {
    const HHt = gram(H, m, (t, a) => a * m + t);
    const num = new Float64Array(k);
    for (let i = 0; i < n; i++) {
      num.fill(0);
      for (const [t, v] of rows[i]) for (let a = 0; a < k; a++) num[a] += v * H[a * m + t];
      const old = W.slice(i * k, i * k + k);
      for (let a = 0; a < k; a++) {
        let den = 1e-9;
        for (let b = 0; b < k; b++) den += old[b] * HHt[b * k + a];
        W[i * k + a] = old[a] * num[a] / den;
      }
    }
    const WtW = gram(W, n, (i, a) => i * k + a);
    const WtV = new Float64Array(k * m);
    for (let i = 0; i < n; i++) for (const [t, v] of rows[i])
      for (let a = 0; a < k; a++) WtV[a * m + t] += W[i * k + a] * v;
    const col = new Float64Array(k);
    for (let t = 0; t < m; t++) {
      for (let a = 0; a < k; a++) col[a] = H[a * m + t];
      for (let a = 0; a < k; a++) {
        let den = 1e-9;
        for (let b = 0; b < k; b++) den += WtW[a * k + b] * col[b];
        H[a * m + t] = col[a] * WtV[a * m + t] / den;
      }
    }
  }
  return H;
}

/* Build the vocabulary, factorise, and turn each factor into a keyword list. */
function extract(docs, opts) {
  const o = Object.assign({ k: 10, seed: 42, iters: 80, exclude: [], maxTerms: 350, perTopic: 10 }, opts);
  const exclude = new Set(o.exclude.flatMap(w => tokenize(w).flatMap(t => [t, stem(t)])));
  const sentTerms = [], df = new Map(), reviewDf = new Map();
  for (const d of docs) {
    const seen = new Set();
    for (const s of d.sentences) {
      const t = [...new Set(termsOf(s.tokens, exclude))];
      if (t.length) sentTerms.push(t);
      for (const x of t) { df.set(x, (df.get(x) || 0) + 1); seen.add(x); }
    }
    for (const x of seen) reviewDf.set(x, (reviewDf.get(x) || 0) + 1);
  }
  const minDf = Math.max(3, Math.round(docs.length * 0.008));
  const vocab = [...reviewDf].filter(([t, c]) => c >= (t.includes(' ') ? minDf * 1.5 : minDf) && c < docs.length * 0.6)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, o.maxTerms).map(x => x[0]);
  const m = vocab.length, index = new Map(vocab.map((t, i) => [t, i]));
  if (m < o.k * 2) throw new Error('Not enough repeated vocabulary to extract ' + o.k + ' attributes. Add more review text.');
  const N = sentTerms.length;
  let rows = sentTerms.map(ts => {
    const r = ts.filter(t => index.has(t)).map(t => [index.get(t), Math.log(1 + N / df.get(t))]);
    const norm = Math.hypot(...r.map(x => x[1])) || 1;
    return r.map(([t, v]) => [t, v / norm]);
  }).filter(r => r.length);
  /* very large corpora: take every nth sentence for topic discovery (scoring still uses all) */
  if (rows.length > 25000) { const step = rows.length / 25000; rows = Array.from({ length: 25000 }, (_, i) => rows[Math.floor(i * step)]); }

  const topicsFor = seed => {
    const H = nmf(rows, m, o.k, seed, o.iters);
    for (let a = 0; a < o.k; a++) {
      let norm = 0; for (let t = 0; t < m; t++) norm += H[a * m + t] ** 2;
      norm = Math.sqrt(norm) || 1; for (let t = 0; t < m; t++) H[a * m + t] /= norm;
    }
    const topics = Array.from({ length: o.k }, () => []);
    for (let t = 0; t < m; t++) {
      let best = 0, sum = 0;
      for (let a = 0; a < o.k; a++) { sum += H[a * m + t]; if (H[a * m + t] > H[best * m + t]) best = a; }
      const share = H[best * m + t] / (sum || 1);
      if (share >= 0.4) topics[best].push({ term: vocab[t], weight: H[best * m + t], share });
    }
    return topics.map(ts => ts.sort((a, b) => b.weight - a.weight)
      .filter((x, _, all) => x.weight >= all[0].weight * 0.12).slice(0, o.perTopic));
  };

  const main = topicsFor(o.seed);
  /* Stability: rerun with two other random starts; how much of each keyword set reappears? */
  const others = [topicsFor(o.seed + 1), topicsFor(o.seed + 2)];
  const overlap = (a, b) => {
    const A = new Set(a.slice(0, 5).map(x => x.term)), B = new Set(b.slice(0, 8).map(x => x.term));
    return A.size ? [...A].filter(x => B.has(x)).length / A.size : 0;
  };
  const attributes = main.map(ts => ({
    name: ts.slice(0, 2).map(x => x.term).join(' / '),
    keywords: ts.map(x => x.term),
    stability: others.reduce((s, run) => s + Math.max(...run.map(r => overlap(ts, r))), 0) / others.length
  })).filter(a => a.keywords.length >= 1);
  return { attributes, vocabSize: m, minDf, sentences: N };
}

/* A sentence mentions an attribute when it contains one of the attribute's keywords (stemmed, whole words). */
function matcher(keywords) {
  const pats = keywords.map(k => tokenize(k).map(stem)).filter(p => p.length);
  return stems => {
    for (const p of pats) for (let i = 0; i + p.length <= stems.length; i++) {
      let j = 0; while (j < p.length && stems[i + j] === p[j]) j++;
      if (j === p.length) return p.join(' ');
    }
    return null;
  };
}

/* One review = at most one vote per attribute per brand. */
function score(docs, attributes, brands, opts) {
  const o = Object.assign({ minN: 10, threshold: 0.1, commodity: 0.5, gap: 3.0 }, opts);
  const totals = Object.fromEntries(brands.map(b => [b, docs.filter(d => d.brand === b).length]));
  const rows = attributes.map(a => {
    const match = matcher(a.keywords);
    /* the words that define an attribute must not also set its tone ("delay", "cancel" are on the word list) */
    const own = new Set(a.keywords.flatMap(k => tokenize(k).map(stem)));
    const each = a.keywords.map(k => [tokenize(k).map(stem).join(' '), matcher([k])]);
    const cells = {}, hits = {};
    brands.forEach(b => { cells[b] = { n: 0, pos: 0, neu: 0, neg: 0, evidence: [] }; });
    for (const d of docs) {
      const c = cells[d.brand]; if (!c) continue;
      let sum = 0, count = 0, sample = null;
      for (const s of d.sentences) {
        const k = match(s.stems);
        if (!k) continue;
        const tone = s.stems.some(x => own.has(x)) ? sentiment(s.tokens.filter((_, i) => !own.has(s.stems[i]))) : s.s;
        sum += tone; count++;
        for (const [key, m] of each) if (m(s.stems)) hits[key] = (hits[key] || 0) + 1;
        if (!sample || Math.abs(tone) > Math.abs(sample.s)) sample = { text: s.text, s: tone };
      }
      if (!count) continue;
      const v = sum / count;
      const label = v > o.threshold ? 'pos' : v < -o.threshold ? 'neg' : 'neu';
      c.n++; c[label]++;
      c.evidence.push({ text: sample.text, s: v, label, source: d.source, date: d.date });
    }
    brands.forEach(b => {
      const c = cells[b];
      c.freq = totals[b] ? c.n / totals[b] : 0;
      const p = (c.pos + 0.5 * c.neu + 1) / (c.n + 2);          // smoothed share of favourable mentions
      c.score = c.n >= o.minN ? 1 + 4 * p : null;
      c.ci = c.n >= o.minN ? 4 * 1.96 * Math.sqrt(p * (1 - p) / (c.n + 2)) : null;
    });
    const scored = brands.filter(b => cells[b].score !== null).map(b => ({ b, v: cells[b].score, ci: cells[b].ci }))
      .sort((x, y) => y.v - x.v);
    const top = scored[0], bottom = scored[scored.length - 1];
    const enough = scored.length >= Math.max(3, brands.length - 1);
    const spread = enough ? top.v - bottom.v : null;
    return {
      name: a.name, keywords: a.keywords, stability: a.stability, cells, keywordHits: hits,
      mentions: brands.reduce((s, b) => s + cells[b].n, 0),
      share: brands.reduce((s, b) => s + cells[b].freq, 0) / brands.length,
      mean: scored.length ? scored.reduce((s, x) => s + x.v, 0) / scored.length : null,
      spread, leader: top ? top.b : null, max: top ? top.v : null,
      separated: enough ? (top.v - top.ci) > (bottom.v + bottom.ci) : false,
      commoditized: enough && spread <= o.commodity,
      gap: enough && top.v < o.gap
    };
  });
  return { rows: rows.sort((a, b) => b.share - a.share), totals, options: o };
}

/* Does the lexicon agree with the stars the same reviewers gave? */
function validate(docs) {
  const pts = [];
  for (const d of docs) {
    if (d.rating === null || d.rating === undefined || !d.scale) continue;
    const s = d.sentences.reduce((a, x) => a + x.s, 0) / (d.sentences.length || 1);
    pts.push([s, d.rating / d.scale]);
  }
  if (pts.length < 20) return null;
  const mean = i => pts.reduce((a, p) => a + p[i], 0) / pts.length;
  const mx = mean(0), my = mean(1);
  let xy = 0, xx = 0, yy = 0, agree = 0, polar = 0;
  for (const [x, y] of pts) {
    xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2;
    if ((y <= 0.4 || y >= 0.7) && x !== 0) { polar++; if ((x > 0) === (y >= 0.7)) agree++; }
  }
  return { n: pts.length, r: xx && yy ? xy / Math.sqrt(xx * yy) : 0, agreement: polar ? agree / polar : null, polar };
}

/* ---------- CSV ---------- */
function parseCSV(text) {
  const delim = (text.slice(0, text.indexOf('\n') + 1 || text.length).includes('\t')) ? '\t' : ',';
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

function parseDate(v) {
  if (!v) return null;
  const t = Date.parse(String(v).replace(/(\d+)(st|nd|rd|th)\b/i, '$1').trim());
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function guessColumns(header) {
  const h = header.map(norm);
  const find = (...res) => { for (const re of res) { const i = h.findIndex(x => re.test(x)); if (i >= 0) return i; } return -1; };
  return {
    brand: find(/^(airline|airline name|brand|company|competitor)$/, /airline|brand|company/),
    text: find(/^(review|review text|text|content|review body|comment|reviews|customer review)$/, /body|content|comment|text/, /review(?!.*(date|title|rating))/),
    date: find(/^(date|review date|date published|published date)$/, /date(?!.*flown)/, /date/),
    rating: find(/^(rating|overall rating|overall|stars|score)$/, /overall/, /rating|stars/),
    source: find(/^(source|site|platform)$/)
  };
}

/* Turn table rows into reviews for the chosen brands. */
function toReviews(table, cols, brands, opts) {
  const o = Object.assign({ from: '', to: '', cap: 0, source: 'uploaded file' }, opts);
  if (cols.brand < 0 || cols.text < 0) throw new Error('Could not find an airline/brand column and a review text column.');
  const body = table.slice(1);
  const ratings = cols.rating >= 0 ? body.map(r => parseFloat(r[cols.rating])).filter(Number.isFinite) : [];
  const maxRating = ratings.reduce((a, b) => Math.max(a, b), 0);
  const scale = maxRating > 5 ? 10 : maxRating > 0 ? 5 : null;
  const keys = brands.map(b => [b, norm(b)]);
  const seen = new Set(), out = [];
  for (const r of body) {
    const name = norm(r[cols.brand] || '');
    const hit = keys.find(([, k]) => name === k || name.startsWith(k + ' '));
    const text = (r[cols.text] || '').replace(/^\s*(✅\s*)?(trip verified|not verified|verified review|unverified)\s*\|\s*/i, '').trim();
    if (!hit || text.length < 20 || seen.has(hit[0] + text)) continue;
    seen.add(hit[0] + text);
    const date = cols.date >= 0 ? parseDate(r[cols.date]) : null;
    if (o.from && (!date || date < o.from)) continue;
    if (o.to && (!date || date > o.to)) continue;
    const rating = cols.rating >= 0 ? parseFloat(r[cols.rating]) : NaN;
    out.push({ brand: hit[0], text, date, rating: Number.isFinite(rating) ? rating : null, scale,
      source: (cols.source >= 0 && r[cols.source]) || o.source });
  }
  if (!o.cap) return out;
  return brands.flatMap(b => out.filter(x => x.brand === b)
    .sort((a, c) => String(c.date || '').localeCompare(String(a.date || ''))).slice(0, o.cap));
}

const api = { tokenize, stem, splitSentences, sentiment, prepare, extract, matcher, score, validate, parseCSV, toReviews, guessColumns, parseDate };
if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
