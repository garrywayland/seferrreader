(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const API = 'https://www.sefaria.org/api';
  const KEY_SET = 'sefer-reader-settings';
  const KEY_HIST = 'sefer-reader-history';
  const libEl = $('lib'), reader = $('reader'), clip = $('clip'), flow = $('flow');

  // Fill the library view; null/false children are skipped.
  const setLib = (...kids) => libEl.replaceChildren(...kids.flat().filter(Boolean));

  // ================= Settings =================
  const HE_FONTS = [
    ['Frank Ruhl Libre', 'Frank Ruhl (classic sefer)'],
    ['Noto Serif Hebrew', 'Noto Serif (shows trop)'],
    ['David Libre', 'David'],
    ['Mekorot', 'Classic Rashi script (Mekorot)'],
    ['Noto Rashi Hebrew', 'Modern Rashi script'],
    ['Heebo', 'Heebo (sans)'],
  ];
  const EN_FONTS = [
    ['Crimson Pro', 'Crimson Pro'],
    ['EB Garamond', 'EB Garamond'],
    ['Source Serif 4', 'Source Serif'],
    ['Literata', 'Literata'],
    ['Inter', 'Inter (sans)'],
  ];
  const MARGINS = [0, 12, 32, 56, 88, 128];
  const DEFAULTS = { lang: 'he', theme: 'auto', heFont: 'Frank Ruhl Libre', enFont: 'Crimson Pro', size: 21, lh: 1.78, margin: 2, cols: 'auto', nums: true, vowels: 'all', align: 'auto', ahead: 10, yomiHidden: [], comm: {}, commFont: 'classic', commVowels: 'off', commSize: 'm', select: !(window.matchMedia && matchMedia('(pointer: coarse)').matches), tapSide: 'standard', tapZone: 35, ui: 'normal', wake: true, remTime: '07:30', print: { count: 0, paper: 'A4', cols: '2', size: 'M', margin: 'normal', comm: true } };
  const SET = Object.assign({}, DEFAULTS, readJSON(KEY_SET, {}));

  SET.shn = Object.assign({ fmt: 'side', left: 'rashi-onk', twice: false, only: false, week: 'this', loc: 'auto', done: {}, last: null }, SET.shn);
  // Shnayim Mikra keeps its own size, line spacing, margins and Hebrew font (starting from the general ones).
  SET.shn.view = Object.assign({ size: SET.size, lh: SET.lh, margin: SET.margin, heFont: SET.heFont }, SET.shn.view);
  const V = () => (S.data && S.data.mikra && !reader.hidden ? SET.shn.view : SET);
  function applyLook() {
    const v = V(), st = document.documentElement.style;
    applyCommScale();
    ensureFont(v.heFont);
    st.setProperty('--he', `"${v.heFont}", "Frank Ruhl Libre", "Noto Serif Hebrew", "Times New Roman", serif`);
    st.setProperty('--fs', v.size + 'px');
    st.setProperty('--lh', String(v.lh));
    st.setProperty('--mx', MARGINS[v.margin] + 'px');
    st.setProperty('--my', (v.margin * 6) + 'px');
  }
  SET.dvar = Object.assign({ type: 'all', len: 'any' }, SET.dvar);   // Quick d'var Torah filters
  if (SET.commFont === 'rashi') SET.commFont = 'classic';   // the old default (Noto Rashi) is now "modern"
  // The family used for commentary text, if it isn't the regular font.
  // Commentary (Rashi) is sized by letter height, not font size: Mekorot's letters are about 22% taller
  // than Frank Ruhl's at the same size, so a plain "80%" left Rashi as big as the Chumash. The target is
  // the commentary letter height as a share of the Chumash letter height, measured from the fonts in use.
  const COMM_TARGET = { s: 0.70, m: 0.78, l: 0.88 };
  const letterEmCache = new Map();
  function letterEm(family) {
    if (letterEmCache.has(family)) return letterEmCache.get(family);
    // Only trust a font that has really loaded: before that the canvas silently measures a fallback.
    try { if (!document.fonts.check(`100px "${family}"`, 'א') || ![...document.fonts].some(f => f.status === 'loaded' && f.family.replace(/^["']|["']$/g, '') === family)) return null; } catch { return null; }
    const cx = document.createElement('canvas').getContext('2d');
    cx.font = `400 100px "${family}"`;
    const hs = [...'אבגדהוזחטיכלמנסעפצקרשת'].map(l => { const m = cx.measureText(l); return m.actualBoundingBoxAscent + m.actualBoundingBoxDescent; }).sort((a, b) => a - b);
    const v = hs[Math.floor(hs.length / 2)] / 100;
    if (v > 0.2) { letterEmCache.set(family, v); return v; }
    return null;
  }
  function applyCommScale() {
    const v = V(), target = COMM_TARGET[SET.commSize] || 0.78;
    const bodyFam = flow.classList.contains('trop') ? 'Noto Serif Hebrew' : v.heFont;
    const b = letterEm(bodyFam), c = letterEm(SET.commFont === 'classic' ? 'Mekorot' : SET.commFont === 'modern' ? 'Noto Rashi Hebrew' : v.heFont), o = letterEm(v.heFont);
    const scale = b && c ? target * b / c : target / ({ classic: 1.22, modern: 1.13 }[SET.commFont] || 1);
    const st = document.documentElement.style;
    st.setProperty('--comm-scale', scale.toFixed(3));
    // Targum (in the Hebrew font) a little larger than Rashi, as printed
    st.setProperty('--onk-abs', (b && o ? 0.84 * b / o : 0.86).toFixed(3));
  }
  const rashiFam = () => (SET.commFont === 'classic' ? 'Mekorot' : SET.commFont === 'modern' ? 'Noto Rashi Hebrew' : null);
  // Printed Rashi has no nikud; Sefaria's Rashi text does. Hidden unless asked for.
  const NIKUD_RE = /[\u0591-\u05AF\u05B0-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;
  const prepComm = t => (t && SET.commVowels !== 'on' ? t.replace(NIKUD_RE, '') : prepHe(t));
  const prepFor = who => (/onkelos|targum|jonathan|neofiti/i.test((who && who.en) || '') ? prepHe : prepComm);
  function readJSON(k, fallback) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; } catch { return fallback; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

  const loadedFonts = new Map([['Frank Ruhl Libre', Promise.resolve()], ['Crimson Pro', Promise.resolve()]]);
  function ensureFont(family) {
    if (!loadedFonts.has(family) && family === 'Mekorot') {
      // The classic printed Rashi face is not on Google Fonts, so it is hosted with the site (fonts/).
      loadedFonts.set(family, Promise.all(['400', '700'].map(w => document.fonts.load(`${w} 16px Mekorot`, 'אב'))).then(() => {}, () => {}));
    }
    if (!loadedFonts.has(family)) {
      loadedFonts.set(family, new Promise(res => {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@400;700&display=swap`;
        l.onload = l.onerror = () => res();
        document.head.append(l);
        setTimeout(res, 4000);
      }));
    }
    return loadedFonts.get(family);
  }
  // Fonts that draw cantillation marks properly; others fall back to Noto Serif Hebrew when trop is shown.
  const TROP_FONTS = new Set(['Noto Serif Hebrew']);
  const TROP_RE = /[\u0591-\u05AF]/;
  function prepHe(t) {
    if (!t) return t;
    if (SET.vowels === 'notrop' || SET.vowels === 'none') t = t.replace(/[\u0591-\u05AF\u05BD]/g, '');
    if (SET.vowels === 'none') t = t.replace(/[\u05B0-\u05BC\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g, '');
    return t;
  }
  function applySettings() {
    // Remember the current pasuk before the change reflows the text.
    if (S.data && !reader.hidden && !S.keep) S.keep = { a: getAnchor(), frac: S.pages > 1 ? S.page / S.pages : 0 };
    ensureFont(SET.enFont);
    const st = document.documentElement.style;
    applyLook();
    st.setProperty('--en', `"${SET.enFont}", "Crimson Pro", Georgia, "Times New Roman", serif`);
    if (rashiFam()) ensureFont(rashiFam());
    st.setProperty('--comm-he', SET.commFont === 'classic' ? '"Mekorot", "Noto Rashi Hebrew", var(--he)' : SET.commFont === 'modern' ? '"Noto Rashi Hebrew", var(--he)' : 'var(--he)');
    if (SET.theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', SET.theme);
    flow.classList.toggle('nonums', !SET.nums);
    reader.classList.toggle('noselect', !SET.select);
    if (!SET.select) { try { window.getSelection().removeAllRanges(); } catch {} }
    st.setProperty('--ui-zoom', String({ normal: 1, large: 1.15, larger: 1.3 }[SET.ui] || 1));
    // Colour the browser/phone bars to match the page.
    try {
      const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
      document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.removeAttribute('media'); if (bg) m.setAttribute('content', bg); });
    } catch {}
    writeJSON(KEY_SET, SET);
  }

  // ================= Reading history =================
  let HIST = readJSON(KEY_HIST, []);
  if (!Array.isArray(HIST)) HIST = [];
  function recordHistory() {
    if (!S.data || !S.data.title || S.data.mikra) return;
    const pct = S.sections.length && S.cur >= 0 ? (S.cur + (S.page + 1) / S.pages) / S.sections.length : null;
    const e = { title: S.data.title, heTitle: S.data.heTitle, ref: S.ref, heRef: S.data.heRef, frac: S.pages > 1 ? S.page / S.pages : 0, pct, t: Date.now() };
    HIST = [e, ...HIST.filter(h => h.title !== e.title)].slice(0, 12);
    writeJSON(KEY_HIST, HIST);
  }
  const histFor = title => HIST.find(h => h.title === title);

  // ================= Helpers =================
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : String(c));
    }
    return el;
  }
  function gem(n, punct = true) {
    const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
    const hund = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
    let s = '';
    if (n >= 1000) { s += ones[Math.floor(n / 1000) % 10] + '׳'; n %= 1000; }
    s += hund[Math.floor(n / 100)];
    const r = n % 100;
    if (r === 15) s += 'טו'; else if (r === 16) s += 'טז';
    else s += tens[Math.floor(r / 10)] + ones[r % 10];
    if (!punct) return s;
    return s.length === 1 ? s + '׳' : s.slice(0, -1) + '״' + s.slice(-1);
  }
  function flat(t) {
    if (t == null) return [];
    if (typeof t === 'string') return [t];
    if (Array.isArray(t)) return t.flatMap(flat);
    return [];
  }
  function plain(html) {
    if (!html) return '';
    const t = document.createElement('template');
    t.innerHTML = String(html);
    return t.content.textContent.trim();
  }
  const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'BIG', 'SMALL', 'BR', 'U']);
  function clean(html) {
    const t = document.createElement('template');
    t.innerHTML = html;
    t.content.querySelectorAll('sup, .footnote, .footnote-marker, script, style, img, iframe').forEach(el => el.remove());
    const walk = node => {
      [...node.childNodes].forEach(ch => {
        if (ch.nodeType !== 1) return;
        walk(ch);
        if (!ALLOWED.has(ch.tagName)) { ch.replaceWith(...ch.childNodes); return; }
        [...ch.attributes].forEach(a => ch.removeAttribute(a.name));
      });
    };
    walk(t.content);
    return t.content;
  }
  let toastT;
  function toast(t) {
    const el = $('toast'); el.textContent = t; el.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 1800);
  }

  // ================= Links =================
  const refHash = ref => '#' + encodeURIComponent(ref.replace(/ /g, '_')).replace(/%2C/g, ',').replace(/%3A/g, ':');
  const bookHash = title => '#/b/' + encodeURIComponent(title);
  // Sefaria links: https://www.sefaria.org/Genesis.3.8?lang=bi  ->  "Genesis 3:8"
  function parseSefariaUrl(text) {
    const m = String(text || '').match(/https?:\/\/(?:[\w-]+\.)?sefaria\.org(?:\.il)?\/([^\s?#]+)/i);
    if (!m) return null;
    let seg = m[1].split('/')[0];
    try { seg = decodeURIComponent(seg); } catch {}
    if (!seg || /^(sheets|topics|collections|community|texts|calendars|profile|search|about|help|donate|settings|notifications|translations|updates|saved|history)$/i.test(seg)) return { error: 'not_text' };
    seg = seg.replace(/_/g, ' ');
    const r = seg.match(/^(.+?)\.(\d.*)$/);
    if (!r) return { book: seg };
    return { ref: `${r[1]} ${r[2].replace(/\./g, ':')}` };
  }
  // The same passage on sefaria.org
  function sefariaUrl(ref) {
    const m = String(ref).match(/^(.*?) (\d\S*)$/);
    const title = (m ? m[1] : ref).replace(/ /g, '_');
    const rest = m ? '.' + m[2].replace(/:/g, '.') : '';
    return 'https://www.sefaria.org/' + encodeURIComponent(title + rest);
  }
  const catHash = path => '#/c/' + path.map(encodeURIComponent).join('/');

  // ================= Sefaria API =================
  class ApiError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
  async function getJSON(url, retried) {
    let r;
    try { r = await fetch(url); }
    catch {
      if (!retried) { await sleep(700); return getJSON(url, true); }
      throw new ApiError(navigator.onLine === false ? 'offline' : 'network');
    }
    if (r.status === 404) throw new ApiError('not_found');
    if (r.status >= 500 && !retried) { await sleep(900); return getJSON(url, true); }
    if (!r.ok) throw new ApiError('http', 'HTTP ' + r.status);
    const j = await r.json();
    if (j && !Array.isArray(j) && j.error) throw new ApiError('not_found', j.error);
    return j;
  }
  const enc = s => encodeURIComponent(s.trim().replace(/ /g, '_'));
  const memo = new Map();
  function once(key, fn) {
    if (!memo.has(key)) { const p = fn(); memo.set(key, p); p.catch(() => memo.delete(key)); }
    return memo.get(key);
  }

  // Normalized text: {ref, heRef, sectionRef, title, heTitle, he[], en[], next, prev}
  async function fetchText(ref) {
    try {
      const d = await getJSON(`${API}/texts/${enc(ref)}?context=0&commentary=0&pad=0`);
      if (d.text === undefined && d.he === undefined) throw new ApiError('bad_shape');
      return {
        ref: d.ref || ref, heRef: d.heRef || d.ref || ref, sectionRef: d.sectionRef || d.ref || ref,
        title: d.indexTitle || d.book || '', heTitle: d.heIndexTitle || d.heTitle || '',
        he: flat(d.he), en: flat(d.text), heRaw: d.he, enRaw: d.text, next: d.next || null, prev: d.prev || null,
      };
    } catch (e) {
      if (e.code === 'not_found' || e.code === 'offline') throw e;
      const d = await getJSON(`${API}/v3/texts/${enc(ref)}?version=hebrew&version=english&return_format=text_only`);
      const vs = d.versions || [];
      const isEn = v => v.languageFamilyName === 'english' || v.language === 'en';
      const en = vs.find(isEn), he = vs.find(v => v !== en);
      return {
        ref: d.ref || ref, heRef: d.heRef || d.ref || ref, sectionRef: d.sectionRef || d.ref || ref,
        title: d.indexTitle || d.book || d.title || '', heTitle: d.heIndexTitle || d.heTitle || '',
        he: he ? flat(he.text) : [], en: en ? flat(en.text) : [], heRaw: he && he.text, enRaw: en && en.text, next: d.next || null, prev: d.prev || null,
      };
    }
  }
  const getText = ref => once('t:' + ref, () => fetchText(ref));
  // Full-text search (Sefaria's search service). The body is sent as text/plain so the browser
  // needs no CORS preflight.
  const SEARCH_URLS = [`${API}/search-wrapper/es8`, `${API}/search-wrapper`];
  const searchHash = (q, book, exact) => '#/s?' + new URLSearchParams({ q, ...(book ? { b: book } : {}), ...(exact ? { x: '1' } : {}) }).toString();
  function parseSearch(j) {
    const H = j && j.hits;
    if (!H || !Array.isArray(H.hits)) throw new ApiError('bad_shape');
    const total = H.total && typeof H.total === 'object' ? H.total.value : H.total;
    const seen = new Map();
    H.hits.forEach(hit => {
      const src = hit._source || {};
      const ref = src.ref || String(hit._id || '').replace(/ \(.*\)$/, '');
      if (!ref) return;
      const hl = hit.highlight ? Object.values(hit.highlight).flat() : [];
      const snippet = hl.slice(0, 2).join(' … ');
      const prev = seen.get(ref);
      if (prev && (prev.snippet || !snippet)) return;
      seen.set(ref, { ref, heRef: src.heRef || '', cats: src.categories || [], snippet });
    });
    return { total: typeof total === 'number' ? total : null, items: [...seen.values()], raw: H.hits.length };
  }
  async function runSearch({ q, book, exact, start }) {
    const entry = book ? BOOKS.get(book) : null;
    const filters = entry ? [[...entry.path, book].join('/')] : [];
    const size = book && !entry ? 200 : 50;
    const body = JSON.stringify({
      query: q, type: 'text', field: exact ? 'exact' : 'naive_lemmatizer', slop: exact ? 0 : 10, size, start,
      filters, filter_fields: filters.map(() => 'path'), source_proj: true, aggs: [],
      sort_method: 'score', sort_fields: ['pagesheetrank'], sort_reverse: false, sort_score_missing: 0.04,
    });
    let last = new ApiError('network');
    for (const url of SEARCH_URLS) {
      let res;
      try { res = await fetch(url, { method: 'POST', body }); }
      catch { last = new ApiError(navigator.onLine === false ? 'offline' : 'network'); continue; }
      if (!res.ok) { last = new ApiError('http', 'HTTP ' + res.status); continue; }
      try {
        const r = parseSearch(await res.json());
        if (book) r.items = r.items.filter(i => i.ref === book || i.ref.startsWith(book + ' ') || i.ref.startsWith(book + ','));
        return r;
      } catch (e) { last = e; }
    }
    throw last;
  }
  const getLinks = ref => once('l:' + ref, () => getJSON(`${API}/links/${enc(ref)}?with_text=0`));

  // ================= Commentaries =================
  const COMM_CATS = new Set(['Commentary', 'Targum']);
  function commName(l) {
    const ct = l.collectiveTitle || {};
    return { en: ct.en || (l.index_title || '').replace(/ on .+$/, '') || l.category, he: ct.he || '' };
  }
  function anchorIndex(l) {
    const ex = Array.isArray(l.anchorRefExpanded) && l.anchorRefExpanded.length ? l.anchorRefExpanded[l.anchorRefExpanded.length - 1] : l.anchorRef;
    const m = String(ex || '').match(/:(\d+)$/);
    return m ? Number(m[1]) - 1 : null;
  }
  // Commentaries available on a section, most comments first.
  async function commAvailable(sectionRef) {
    const links = await getLinks(sectionRef);
    const counts = new Map();
    (Array.isArray(links) ? links : []).forEach(l => {
      if (!COMM_CATS.has(l.category) || anchorIndex(l) == null) return;
      const n = commName(l);
      const c = counts.get(n.en) || { en: n.en, he: n.he, n: 0 };
      c.n++; counts.set(n.en, c);
    });
    return [...counts.values()].sort((a, b) => b.n - a.n);
  }
  function pickAt(arr, parts) {
    let cur = arr;
    for (const p of parts) {
      if (!Array.isArray(cur)) return [];
      const m = p.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) return [];
      if (m[2]) return flat(cur.slice(Number(m[1]) - 1, Number(m[2])));
      cur = cur[Number(m[1]) - 1];
    }
    return flat(cur);
  }
  // Load the chosen commentaries for a section: Map(segment index -> [{who, he, en}]).
  function loadComm(data) {
    const chosen = (SET.comm[data.title] || []).slice();
    if (!chosen.length || /-/.test(data.ref)) return Promise.resolve(null);
    return once('c:' + data.sectionRef + '|' + chosen.join('|'), async () => {
      const links = (await getLinks(data.sectionRef)) || [];
      const wanted = links.filter(l => COMM_CATS.has(l.category) && chosen.includes(commName(l).en) && anchorIndex(l) != null);
      const units = new Map();
      wanted.forEach(l => {
        const m = String(l.ref || l.sourceRef || '').match(/^(.+) (\d+[ab]?(?::\d+(?:-\d+)?)*)$/);
        if (!m) return;
        const parts = m[2].split(':');
        const unit = m[1] + ' ' + parts[0];
        if (!units.has(unit)) units.set(unit, getText(unit).catch(() => null));
        l._unit = unit; l._rest = parts.slice(1);
      });
      const texts = new Map();
      await Promise.all([...units].map(async ([u, p]) => texts.set(u, await p)));
      const map = new Map();
      wanted.forEach(l => {
        const t = texts.get(l._unit);
        if (!t) return;
        const he = pickAt(t.heRaw, l._rest).filter(Boolean).join(' ');
        const en = pickAt(t.enRaw, l._rest).filter(Boolean).join(' ');
        if (!he && !en) return;
        const i = anchorIndex(l), who = commName(l);
        if (!map.has(i)) map.set(i, []);
        map.get(i).push({ who, he, en, order: chosen.indexOf(who.en), ref: l.ref || '' });
      });
      const num = r => (r.match(/\d+/g) || []).map(Number);
      map.forEach(list => list.sort((a, b) => a.order - b.order || cmpNums(num(a.ref), num(b.ref))));
      return { ref: data.sectionRef, map };
    });
  }
  function cmpNums(a, b) { for (let k = 0; k < Math.max(a.length, b.length); k++) { const d = (a[k] || 0) - (b[k] || 0); if (d) return d; } return 0; }

  const getShape = title => once('s:' + title, async () => {
    const raw = await getJSON(`${API}/shape/${enc(title)}`);
    return (Array.isArray(raw) ? raw : [raw]).filter(x => x && x.title && 'chapters' in x);
  });
  function diasporaFlag() {
    let tz = 'UTC';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch {}
    const loc = SET.shn.loc;
    return loc === 'israel' ? 0 : loc === 'diaspora' ? 1 : (tz === 'Asia/Jerusalem' ? 0 : 1);
  }
  function getCalendar(offsetDays = 0) {
    let tz = 'UTC';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch {}
    const diaspora = diasporaFlag();
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const day = `year=${d.getFullYear()}&month=${d.getMonth() + 1}&day=${d.getDate()}`;
    return once(`cal:${diaspora}:` + day, async () => {
      const r = await getJSON(`${API}/calendars?diaspora=${diaspora}&timezone=${encodeURIComponent(tz)}&${day}`);
      return (r.calendar_items || [])
        .map(it => ({ ...it, ref: it.ref || (Array.isArray(it.refs) && it.refs[0]) || null, title: it.title || { en: it.category || '' } }))
        .filter(it => it.ref && it.title && it.title.en)
        .sort((a, b) => (a.order || 0) - (b.order || 0));
    });
  }
  const getIndex = title => once('i:' + title, () => getJSON(`${API}/v2/raw/index/${enc(title)}`));

  // Table of contents: the whole library tree, cached in the browser for a day.
  let TOC = null;
  const BOOKS = new Map(); // title -> {node, path}
  const getTOC = () => once('toc', async () => {
    let data = null;
    const url = `${API}/index`;
    try {
      if ('caches' in window) {
        const c = await caches.open('sefer-reader-toc');
        const hit = await c.match(url);
        if (hit && Date.now() - Number(hit.headers.get('x-saved') || 0) < 864e5) data = await hit.json();
        if (!data) {
          data = await getJSON(url);
          c.put(url, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'x-saved': String(Date.now()) } })).catch(() => {});
        }
      }
    } catch { data = null; }
    if (!data) data = await getJSON(url);
    TOC = Array.isArray(data) ? data : (data.contents || []);
    const walk = (nodes, path) => nodes.forEach(n => {
      if (!n) return;
      if (n.contents) walk(n.contents, [...path, n.category]);
      else if (n.title && !BOOKS.has(n.title)) BOOKS.set(n.title, { node: n, path });
    });
    walk(TOC, []);
    return TOC;
  });
  function findCat(path) {
    let nodes = TOC, node = null;
    for (const name of path) {
      node = (nodes || []).find(n => n && n.contents && n.category === name);
      if (!node) return null;
      nodes = node.contents;
    }
    return node;
  }

  // ================= Structure of a book =================
  function isTalmud(shape) {
    const ch = shape.chapters;
    return Array.isArray(ch) && ch.length > 2 && !ch[0] && !ch[1] && /^Seder /.test(shape.section || '')
      && !/^(Mishnah|Tosefta|Jerusalem)/.test(shape.title);
  }
  function buildSections(shape) {
    const t = shape.title, ch = shape.chapters;
    if (!Array.isArray(ch)) return [];
    const talmud = isTalmud(shape);
    const out = [];
    ch.forEach((c, i) => {
      const n = Array.isArray(c) ? c.length : c;
      if (!n) return;
      if (talmud) {
        const daf = Math.floor(i / 2) + 1, b = i % 2 === 1;
        out.push({ ref: `${t} ${daf}${b ? 'b' : 'a'}`, en: `${daf}${b ? 'b' : 'a'}`, he: `דף ${gem(daf)} ע״${b ? 'ב' : 'א'}`, short: gem(daf, false) + (b ? ':' : '.') });
      } else {
        out.push({ ref: `${t} ${i + 1}`, en: String(i + 1), he: gem(i + 1), short: gem(i + 1, false) });
      }
    });
    return out;
  }

  // Top-level categories: Sefaria-style colour stripe per area of the library.
  const CAT_COLORS = {
    'Tanakh': '#3f6fa3', 'Mishnah': '#3a8f84', 'Talmud': '#c39a3c', 'Midrash': '#6c9a48',
    'Halakhah': '#b2573f', 'Kabbalah': '#7a5aa8', 'Liturgy': '#c06c8b', 'Jewish Thought': '#4f6b8c',
    'Tosefta': '#4a9b9b', 'Chasidut': '#9b6c40', 'Musar': '#8b5a7c', 'Responsa': '#5b7f5b',
    'Second Temple': '#8d8b55', 'Reference': '#7a7a7a', 'Tanaitic': '#4a9b9b',
  };
  const catColor = name => CAT_COLORS[name] || 'var(--accent)';
  const countBooks = node => (node.contents || []).reduce((n, c) => n + (c.contents ? countBooks(c) : (c.title ? 1 : 0)), 0);

  // ================= Views =================
  function setMode(mode) {
    const r = mode === 'reader';
    document.body.classList.toggle('in-reader', r);
    document.body.classList.toggle('in-lib', !r);
    libEl.hidden = r; reader.hidden = !r; $('status').hidden = !r; $('bar').hidden = !r;
    if (!r) { hideMsg(); document.body.classList.remove('is-mikra'); }
    applyLook();
  }

  const searchIcon = () => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
    s.innerHTML = '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>';
    return s;
  };
  const gearIcon = () => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
    s.innerHTML = '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>';
    return s;
  };

  function masthead() {
    return h('header', { class: 'masthead' },
      h('a', { class: 'brand', href: '#/' }, h('span', { class: 'mark', lang: 'he' }, 'ספר'), h('span', { class: 'name' }, 'Sefer Reader')),
      h('button', { class: 'icon-btn', onclick: () => openMenu() }, gearIcon(), 'Reading settings'));
  }
  function searchBox(autofocus, scope) {
    const box = h('div', { class: 'sugg', role: 'listbox' });
    const input = h('input', { type: 'search', id: 'q', placeholder: 'Search, or paste a Sefaria link…', autocomplete: 'off', enterkeyhint: 'go', 'aria-label': 'Search' });
    attachSearch(input, box, null, scope ? () => scope : null);
    if (autofocus) setTimeout(() => input.focus(), 30);
    return h('div', { class: 'search' }, searchIcon(), input, box);
  }
  function loadingEl(t = 'Loading the library…') { return h('div', { class: 'loading' }, t); }
  function errorEl(e, retry) {
    const msg = e && e.code === 'offline' ? "You're offline. Connect to the internet to browse the library."
      : e && e.code === 'not_found' ? "Sefaria doesn't have that page."
      : "Couldn't reach Sefaria. Check your connection and try again.";
    return h('div', { class: 'err' }, msg, h('button', { class: 'btn', onclick: retry }, 'Try again'));
  }
  function foot() {
    return h('footer', { class: 'foot' }, 'Texts, translations and the library catalogue come from ',
      h('a', { href: 'https://www.sefaria.org', target: '_blank', rel: 'noopener' }, 'Sefaria'),
      ', a free library of Jewish texts. Each text keeps the license of its edition on Sefaria.');
  }

  let viewToken = 0;
  function renderHome() {
    const tok = ++viewToken;
    setMode('lib');
    document.title = 'Sefer Reader';
    const cats = h('div', { class: 'cats' }, loadingEl());
    const cont = HIST.length ? h('section', { class: 'lib-section' },
      h('h2', null, 'Continue reading'),
      h('div', { class: 'continue' }, HIST.slice(0, 8).map(e => {
        const card = h('a', { class: 'cont', href: refHash(e.ref) },
          h('span', { class: 'he-t', lang: 'he', dir: 'rtl' }, e.heTitle || e.title),
          h('span', { class: 'en-t' }, e.title),
          h('span', { class: 'where' },
            h('span', null, e.pct != null ? Math.round(e.pct * 100) + '% through' : 'In progress'),
            h('span', { class: 'r', lang: 'he', dir: 'rtl' }, e.heRef || e.ref)),
          e.pct != null ? h('span', { class: 'prog' }, h('i', { style: `width:${Math.max(2, e.pct * 100).toFixed(1)}%` })) : null,
          h('button', { class: 'x', 'aria-label': `Remove ${e.title} from Continue reading`, onclick: ev => {
            ev.preventDefault(); ev.stopPropagation();
            HIST = HIST.filter(x => x.title !== e.title); writeJSON(KEY_HIST, HIST); renderHome();
          } }, '×'));
        return card;
      }))) : null;
    const today = h('div', { class: 'yomi' }, loadingEl("Loading today's learning…"));
    const editBtn = h('button', { class: 'linkish', onclick: () => {
      const on = today.classList.toggle('editing');
      editBtn.textContent = on ? 'Done' : 'Choose';
    } }, 'Choose');
    setLib(
      masthead(),
      navigator.onLine === false ? h('p', { class: 'offline-note' }, "You're offline. Books you've downloaded or recently read still open.") : null,
      searchBox(false), cont,
      h('section', { class: 'lib-section' }, h('h2', { class: 'with-action' }, h('span', null, "Today's learning"), editBtn), today),
      h('section', { class: 'lib-section' }, h('h2', null, 'Browse the library'), cats),
      foot());
    window.scrollTo(0, 0);
    getCalendar().then(items => {
      if (tok !== viewToken) return;
      const pa = items.find(i => /parash/i.test(i.title.en));
      if (pa && pa.displayValue) {
        const k = slug(pa.displayValue.en || ''), n = doneArr(k).filter(Boolean).length;
        const last = SET.shn.last, day = last && last.key === k ? last.day : 0;
        items = [{ title: { en: 'Shnayim Mikra', he: 'שניים מקרא' }, displayValue: { he: (pa.displayValue.he || pa.displayValue.en) + (day ? ` · ${dayLabel(day)}` : ''), en: `${pa.displayValue.en} · ${n} of 7 days done` }, ref: '', href: refHash(mkRef(k, day)) }, ...items];
      }
      if (pa && pa.displayValue) {
        items = [items[0], { title: { en: "Quick d'var Torah", he: 'דבר תורה קצר' }, displayValue: { he: pa.displayValue.he || pa.displayValue.en, en: `${pa.displayValue.en} · a popular source, not Rashi` }, ref: '', href: '#/dvar' }, ...items.slice(1)];
      }
      const cards = items.map(it => {
        const key = it.title.en;
        const a = h('a', { class: 'yomi-card' + (SET.yomiHidden.includes(key) ? ' off' : ''), href: it.href || refHash(it.ref) },
          h('span', { class: 'y-top' }, h('span', { class: 'y-en' }, it.title.en), h('span', { class: 'y-he', lang: 'he' }, it.title.he || '')),
          h('span', { class: 'y-val', lang: 'he', dir: 'rtl' }, (it.displayValue && it.displayValue.he) || it.heRef || it.ref),
          h('span', { class: 'y-sub' }, (it.displayValue && it.displayValue.en) || it.ref),
          h('span', { class: 'y-check', 'aria-hidden': 'true' }));
        a.addEventListener('click', ev => {
          if (!today.classList.contains('editing')) return;
          ev.preventDefault();
          const off = a.classList.toggle('off');
          SET.yomiHidden = off ? [...new Set([...SET.yomiHidden, key])] : SET.yomiHidden.filter(x => x !== key);
          writeJSON(KEY_SET, SET);
        });
        return a;
      });
      today.replaceChildren(...cards);
      if (!cards.length) today.replaceChildren(h('div', { class: 'loading' }, "Sefaria didn't list any learning for today."));
    }).catch(e => { if (tok === viewToken) today.replaceChildren(errorEl(e, renderHome)); });
    getTOC().then(toc => {
      if (tok !== viewToken) return;
      cats.replaceChildren(...toc.filter(c => c && c.contents).map(c =>
        h('a', { class: 'cat', href: catHash([c.category]), style: `--c:${catColor(c.category)}` },
          h('span', { class: 'cat-names' }, h('span', { class: 'cat-en' }, c.category), h('span', { class: 'cat-he', lang: 'he' }, c.heCategory || '')),
          h('span', { class: 'cat-desc' }, plain(c.enShortDesc || c.enDesc) || `${countBooks(c)} works`))));
    }).catch(e => { if (tok === viewToken) cats.replaceChildren(errorEl(e, renderHome)); });
  }

  function crumbs(path, extra) {
    const out = [h('a', { href: '#/' }, 'Library')];
    path.forEach((p, i) => { out.push(h('span', { 'aria-hidden': 'true' }, '›')); out.push(h('a', { href: catHash(path.slice(0, i + 1)) }, p)); });
    if (extra) { out.push(h('span', { 'aria-hidden': 'true' }, '›')); out.push(h('span', null, extra)); }
    return h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, out);
  }
  function bookRow(n) {
    return h('a', { class: 'item', href: bookHash(n.title) },
      h('span', { class: 'item-en' }, n.title),
      h('span', { class: 'item-he', lang: 'he', dir: 'rtl' }, n.heTitle || ''),
      plain(n.enShortDesc) ? h('span', { class: 'item-desc' }, plain(n.enShortDesc)) : null);
  }

  async function renderCategory(path) {
    const tok = ++viewToken;
    setMode('lib');
    setLib(masthead(), loadingEl());
    try { await getTOC(); } catch (e) { if (tok === viewToken) setLib(masthead(), errorEl(e, () => renderCategory(path))); return; }
    if (tok !== viewToken) return;
    const node = findCat(path);
    if (!node) { setLib(masthead(), errorEl({ code: 'not_found' }, renderHome)); return; }
    document.title = `${node.category} · Sefer Reader`;
    const color = catColor(path[0]);
    const body = h('div', { class: 'list' });
    let pendingBooks = [];
    const flushBooks = () => { pendingBooks.forEach(b => body.append(bookRow(b))); pendingBooks = []; };
    node.contents.forEach(c => {
      if (!c) return;
      if (!c.contents) { if (c.title) pendingBooks.push(c); return; }
      flushBooks();
      const sub = [...path, c.category];
      const books = c.contents.filter(x => x && x.title && !x.contents);
      const allBooks = books.length === c.contents.filter(Boolean).length;
      body.append(h('div', { class: 'subcat' },
        h('a', { class: 'subcat-head', href: catHash(sub) },
          h('span', { class: 'item-en' }, c.category),
          h('span', { class: 'item-he', lang: 'he' }, c.heCategory || '')),
        plain(c.enShortDesc) ? h('p', { class: 'item-desc' }, plain(c.enShortDesc)) : null,
        allBooks && books.length <= 80
          ? h('div', { class: 'chips' }, books.map(b => h('a', { class: 'chip', href: bookHash(b.title) },
            h('span', null, b.title), h('span', { class: 'h', lang: 'he', dir: 'rtl' }, b.heTitle || ''))))
          : h('p', { class: 'item-desc' }, h('a', { href: catHash(sub) }, `${countBooks(c)} works →`))));
    });
    flushBooks();
    setLib(
      masthead(), searchBox(false), crumbs(path.slice(0, -1)),
      h('div', { class: 'page-head', style: `--c:${color}` },
        h('div', { class: 'names' }, h('h1', null, node.category), h('span', { class: 'he-name', lang: 'he' }, node.heCategory || '')),
        plain(node.enDesc || node.enShortDesc) ? h('p', { class: 'desc' }, plain(node.enDesc || node.enShortDesc)) : null),
      body, foot());
    window.scrollTo(0, 0);
  }

  function fmtDate(d) {
    if (d == null) return '';
    const arr = (Array.isArray(d) ? d : [d]).map(Number).filter(n => !isNaN(n));
    if (!arr.length) return '';
    const f = y => y < 0 ? `${-y} BCE` : String(y);
    return arr.length > 1 && arr[0] !== arr[arr.length - 1] ? `c. ${f(arr[0])}–${f(arr[arr.length - 1])}` : `c. ${f(arr[0])}`;
  }
  function authorNames(a) {
    if (!Array.isArray(a)) return [];
    return a.map(x => typeof x === 'string'
      ? x.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
      : (x && (x.en || (x.title && x.title.en) || x.slug)) || '').filter(Boolean);
  }

  async function renderBook(title) {
    const tok = ++viewToken;
    setMode('lib');
    setLib(masthead(), loadingEl('Loading…'));
    getTOC().catch(() => {});
    let shapes = [], idx = null;
    const [sR, iR] = await Promise.allSettled([getShape(title), getIndex(title)]);
    if (tok !== viewToken) return;
    if (sR.status === 'fulfilled') shapes = sR.value;
    if (iR.status === 'fulfilled') idx = iR.value;
    if (!shapes.length && !idx) {
      // Not a book we can describe; open it directly.
      location.replace(refHash(title));
      return;
    }
    try { await getTOC(); } catch {}
    if (tok !== viewToken) return;
    const entry = BOOKS.get(title);
    const node = (entry && entry.node) || {};
    const path = (entry && entry.path) || (idx && idx.categories) || [];
    const heTitle = node.heTitle || (idx && idx.heTitle) || (shapes[0] && shapes[0].heTitle) || '';
    document.title = `${title} · Sefer Reader`;

    const desc = plain((idx && idx.enDesc) || node.enDesc || node.enShortDesc || (idx && idx.enShortDesc));
    const meta = [authorNames(idx && idx.authors).join(', '), fmtDate(idx && idx.compDate), idx && idx.compPlace ? String(idx.compPlace) : '']
      .filter(Boolean).join(' · ');
    const sections = shapes.length === 1 ? buildSections(shapes[0]) : [];
    const hist = histFor(title);

    // Named parts of complex books (e.g. an Introduction before the chapters).
    const parts = [];
    const nodes = idx && idx.schema && Array.isArray(idx.schema.nodes) ? idx.schema.nodes : [];
    nodes.forEach(n => {
      const titles = n.titles || [];
      const en = (titles.find(t => t.lang === 'en' && t.primary) || titles.find(t => t.lang === 'en') || {}).text;
      const he = (titles.find(t => t.lang === 'he' && t.primary) || titles.find(t => t.lang === 'he') || {}).text;
      if (n.key === 'default' || !en) parts.push({ isDefault: true });
      else parts.push({ ref: `${title}, ${en}`, en, he });
    });
    const firstRef = parts.length && !parts[0].isDefault ? parts[0].ref : (sections[0] ? sections[0].ref : title);

    const grid = sections.length ? h('div', { class: 'grid-sec' }, sections.map(s =>
      h('a', { href: refHash(s.ref), class: hist && hist.ref === s.ref ? 'here' : null, title: s.ref },
        h('span', { class: 'h', lang: 'he' }, s.short), h('span', { class: 'e' }, s.en)))) : null;

    setLib(
      masthead(), searchBox(false, title), crumbs(path),
      h('div', { class: 'page-head', style: `--c:${catColor(path[0])}` },
        h('div', { class: 'names' }, h('h1', null, title), h('span', { class: 'he-name', lang: 'he', dir: 'rtl' }, heTitle)),
        meta ? h('p', { class: 'meta' }, meta) : null,
        desc ? h('p', { class: 'desc' }, desc) : null,
        h('div', { class: 'actions' },
          hist ? h('a', { class: 'btn primary', href: refHash(hist.ref) }, 'Continue at ', h('span', { lang: 'he', dir: 'rtl' }, hist.heRef || hist.ref)) : null,
          h('a', { class: 'btn' + (hist ? '' : ' primary'), href: refHash(firstRef) }, hist ? 'Start from the beginning' : 'Start reading'),
          h('button', { class: 'btn', onclick: () => openMenu() }, 'Reading settings')),
        offlineControl(title, [...parts.filter(p => !p.isDefault).map(p => p.ref), ...sections.map(s => s.ref)])),
      parts.filter(p => !p.isDefault).length ? h('section', { class: 'lib-section' }, h('h2', null, 'Parts'),
        h('div', { class: 'list parts' }, parts.map(p => p.isDefault
          ? (sections.length ? null : null)
          : h('a', { class: 'item', href: refHash(p.ref) }, h('span', { class: 'item-en' }, p.en), h('span', { class: 'item-he', lang: 'he', dir: 'rtl' }, p.he || ''))))) : null,
      grid ? h('section', { class: 'lib-section' }, h('h2', null, isTalmud(shapes[0]) ? 'Dapim' : 'Chapters'), grid) : null,
      foot());
    window.scrollTo(0, 0);
  }

  // ================= Offline downloads =================
  const textURL = ref => `${API}/texts/${enc(ref)}?context=0&commentary=0&pad=0`;
  async function countSaved(refs) {
    if (!('caches' in window)) return 0;
    let n = 0;
    try {
      const c = await caches.open('sefer-texts-v1');
      for (const r of refs) if (await c.match(textURL(r))) n++;
    } catch {}
    return n;
  }
  function offlineControl(title, refs) {
    if (!refs.length || !('serviceWorker' in navigator) || !('caches' in window)) return null;
    const label = refs.length === 1 ? 'section' : 'sections';
    const status = h('span', { class: 'off-status' });
    const btn = h('button', { class: 'btn' }, `Download for offline (${refs.length} ${label})`);
    const wrap = h('div', { class: 'offline' }, btn, status);
    countSaved(refs).then(n => {
      if (n === refs.length) { btn.hidden = true; status.textContent = '✓ Saved for offline reading'; }
      else if (n) status.textContent = `${n} of ${refs.length} already saved`;
    });
    btn.onclick = async () => {
      btn.disabled = true;
      try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch {}
      try { await Promise.race([navigator.serviceWorker.ready, sleep(3000)]); } catch {}
      let done = 0, failed = 0, i = 0;
      const tick = () => { status.textContent = `Downloading ${done} of ${refs.length}…`; };
      tick();
      const worker = async () => {
        while (i < refs.length) {
          const r = refs[i++];
          try {
            const c = await caches.open('sefer-texts-v1');
            if (!(await c.match(textURL(r)))) {
              const res = await fetch(textURL(r));
              if (!res.ok) throw new Error();
              // The service worker normally stores it; store it here too in case it isn't running yet.
              if (!(await c.match(textURL(r)))) await c.put(textURL(r), res);
            }
          } catch { failed++; }
          done++; tick();
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      const saved = await countSaved(refs);
      btn.disabled = false;
      if (saved === refs.length) { btn.hidden = true; status.textContent = '✓ Saved for offline reading'; }
      else { btn.textContent = 'Try again'; status.textContent = `${saved} of ${refs.length} saved${failed ? `. ${failed} couldn't be downloaded.` : '.'}`; }
    };
    return wrap;
  }

  // ================= Search (library and reader menu) =================
  function attachSearch(input, box, onPick, scopeFn) {
    let t, tok = 0;
    const go = hash => { box.replaceChildren(); input.value = ''; if (onPick) onPick(); location.hash = hash; };
    // A pasted Sefaria link opens straight away.
    const openLink = text => {
      const u = parseSefariaUrl(text);
      if (!u) return false;
      if (u.error) { toast("That Sefaria link isn't a text. Paste a link to a sefer, chapter or verse."); return true; }
      go(u.book ? bookHash(u.book) : refHash(u.ref));
      return true;
    };
    input.addEventListener('paste', e => {
      const t = (e.clipboardData || window.clipboardData || { getData: () => '' }).getData('text');
      if (parseSefariaUrl(t)) { e.preventDefault(); openLink(t); }
    });
    const pick = it => go(it.search ? searchHash(it.key, it.search.b, false) : it.book ? bookHash(it.key) : refHash(it.key));
    // Name matches (books, references) first, then ways to search the text itself.
    async function suggest(q) {
      let items = [];
      try {
        const [r] = await Promise.all([getJSON(`${API}/name/${encodeURIComponent(q)}?limit=12`), getTOC().catch(() => null)]);
        if (r.is_ref && r.ref && /\d/.test(r.ref)) items.push({ key: r.ref, label: r.ref, book: false });
        (r.completion_objects || []).filter(o => o.type === 'ref').forEach(o => {
          if (!items.some(i => i.key === o.key)) items.push({ key: o.key, label: o.title, book: BOOKS.has(o.key) });
        });
        items = items.slice(0, 8);
      } catch {}
      const scope = scopeFn && scopeFn();
      const actions = [];
      if (scope) actions.push({ key: q, label: `Search in ${scope} for “${q}”`, search: { b: scope } });
      actions.push({ key: q, label: `Search all texts for “${q}”`, search: { b: '' } });
      return { items, actions };
    }
    const render = (q, { items, actions }) => {
      box.dataset.q = q;
      box.replaceChildren(
        ...items.map(it => h('button', { type: 'button', onclick: () => pick(it) }, h('span', null, it.label), h('span', { class: 'kind' }, it.book ? 'Book' : 'Open'))),
        items.length ? h('div', { class: 'sugg-sep' }) : null,
        ...actions.map(it => h('button', { type: 'button', onclick: () => pick(it) }, h('span', null, it.label), h('span', { class: 'kind' }, 'Text'))));
    };
    input.addEventListener('input', () => {
      clearTimeout(t);
      const q = input.value.trim();
      box.dataset.q = '';
      if (q.length < 2 || /^https?:\/\//i.test(q)) { box.replaceChildren(); if (parseSefariaUrl(q)) openLink(q); return; }
      t = setTimeout(async () => {
        const my = ++tok;
        const r = await suggest(q);
        if (my === tok && input.value.trim() === q) render(q, r);
      }, 220);
    });
    input.addEventListener('keydown', async e => {
      if (e.key === 'Escape') { box.replaceChildren(); return; }
      if (e.key !== 'Enter') return;
      const v = input.value.trim(); if (!v) return;
      e.preventDefault();
      if (openLink(v)) return;
      const r = box.dataset.q === v ? null : await suggest(v);
      if (r) { ++tok; render(v, r); }
      const first = box.querySelector('button');
      if (first) first.click();
    });
  }

  // ---- Search results page
  async function renderSearch(params) {
    const tok = ++viewToken;
    setMode('lib');
    const q = (params.get('q') || '').trim(), book = params.get('b') || '', exact = params.get('x') === '1';
    document.title = q ? `“${q}” · Sefer Reader` : 'Search · Sefer Reader';
    getTOC().catch(() => {});
    const input = h('input', { type: 'search', id: 'sq', value: q, placeholder: 'Search the text: שמע ישראל, love your neighbor…', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Search the text' });
    const go = over => {
      const nq = input.value.trim(); if (!nq) return;
      const o = Object.assign({ b: book, x: exact }, over || {});
      location.hash = searchHash(nq, o.b, o.x);
    };
    const chip = (label, pressed, fn) => h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(pressed), onclick: fn }, label);
    const opts = h('div', { class: 'chips-row' },
      book ? chip(`In ${book}`, true, () => go({ b: '' })) : null,
      book ? chip('All texts', false, () => go({ b: '' })) : chip('All texts', true, () => {}),
      chip('Words', !exact, () => go({ x: false })), chip('Exact phrase', exact, () => go({ x: true })));
    const status = h('p', { class: 'res-status' });
    const list = h('div', { class: 'results' });
    const moreBtn = h('button', { class: 'btn', hidden: true }, 'Show more');
    setLib(masthead(), h('form', { class: 'search', onsubmit: ev => { ev.preventDefault(); go(); } }, searchIcon(), input),
      q ? opts : null, status, list, h('div', { class: 'actions' }, moreBtn), foot());
    window.scrollTo(0, 0);
    if (!q) { status.textContent = 'Type what you want to find. Hebrew works best, with or without nikud.'; setTimeout(() => input.focus(), 30); return; }
    let start = 0;
    const load = async () => {
      moreBtn.disabled = true;
      if (!start) status.textContent = 'Searching…';
      let r;
      try { r = await runSearch({ q, book, exact, start }); }
      catch (e) {
        if (tok !== viewToken) return;
        status.replaceChildren(errorEl(e, load));
        if (e && e.code !== 'offline' && e.code !== 'network') status.append(h('p', { class: 'help' }, "Sefaria's search isn't answering the way this page expects. Try again in a moment."));
        return;
      }
      if (tok !== viewToken) return;
      start += r.raw;
      r.items.forEach(it => {
        const a = h('a', { class: 'result', href: refHash(it.ref) },
          h('span', { class: 'r-top' }, h('span', { class: 'r-ref' }, it.ref), h('span', { class: 'r-he', lang: 'he', dir: 'rtl' }, it.heRef)),
          it.snippet ? h('span', { class: 'r-snip', dir: 'auto' }, clean(it.snippet)) : null,
          it.cats.length ? h('span', { class: 'r-cat' }, it.cats.slice(0, 3).join(' › ')) : null);
        list.append(a);
      });
      const n = list.children.length;
      status.textContent = n ? `${n}${r.raw >= 50 && r.total && r.total > n ? ' of ' + (r.total >= 10000 ? '10,000+' : r.total.toLocaleString()) : ''} result${n === 1 ? '' : 's'}${book ? ` in ${book}` : ''}` : '';
      if (!n && r.raw === 0) status.textContent = 'No matches. Try fewer words, or switch to Words. Hebrew spelling without nikud finds the most.';
      moreBtn.hidden = r.raw < (book && !BOOKS.get(book) ? 200 : 50);
      moreBtn.disabled = false;
    };
    moreBtn.onclick = load;
    load();
  }

  // ================= Reader =================
  const S = { ref: null, data: null, sections: [], shapeFor: null, cur: -1, page: 0, pages: 1, step: 0, rtl: true, loadToken: 0, loading: false };

  function showMsg(text, sub = '', actions = []) {
    $('msg').hidden = false;
    $('msg-text').textContent = text;
    $('msg-sub').textContent = sub;
    $('msg-actions').replaceChildren(...actions.map(([label, fn, primary]) => h('button', { class: 'btn' + (primary ? ' primary' : ''), onclick: fn }, label)));
  }
  function hideMsg() { $('msg').hidden = true; }
  function showError(e, retry, what) {
    const code = e && e.code;
    const libBtn = ['Back to the library', () => { location.hash = '#/'; }];
    if (code === 'offline') return showMsg("You're offline.", 'Connect to the internet to load the next section.', [['Try again', retry, true], libBtn]);
    if (code === 'not_found') return showMsg(`Sefaria couldn't find “${what}”.`, 'Check the name, or search the library.', [libBtn]);
    if (code === 'network') return showMsg("Couldn't reach Sefaria.", 'Check your connection and try again.', [['Try again', retry, true], libBtn]);
    return showMsg('Something went wrong loading the text.', e && e.message ? String(e.message).slice(0, 160) : '', [['Try again', retry, true], libBtn]);
  }

  async function loadShape(title) {
    if (!title || S.shapeFor === title) return;
    S.shapeFor = title; S.sections = []; S.cur = -1;
    try {
      const arr = await getShape(title);
      if (S.shapeFor !== title || arr.length !== 1) return;
      S.sections = buildSections(arr[0]);
    } catch { /* "Go to" simply stays hidden */ }
    if (S.shapeFor !== title) return;
    syncSection(); fillSectionSelect(); updateBar(); recordHistory();
  }
  function syncSection() { S.cur = S.data ? S.sections.findIndex(s => s.ref === S.data.sectionRef) : -1; }

  function para(html, cls, i, rtl) {
    const p = h('p', { class: 'seg ' + cls, dir: rtl ? 'rtl' : 'ltr', lang: cls === 'en' ? 'en' : 'he', 'data-i': i });
    p.append(h('span', { class: 'a' }));
    if (i != null) p.append(h('span', { class: 'n' }, rtl ? gem(i + 1, false) : String(i + 1)));
    p.append(clean(html));
    return p;
  }
  function commFor(i) { return commOf(S.comm, S.data, i); }
  function commOf(c, data, i) { return c && c.ref === data.sectionRef ? (c.map.get(i) || []) : []; }
  function commBlock(list, mode) {
    const box = h('div', { class: 'comm-block' });
    list.forEach((c, k) => {
      const useEn = mode === 'en' ? !!c.en : !c.he;
      const first = k === 0 || list[k - 1].who.en !== c.who.en;
      const p = h('p', { class: 'comm ' + (useEn ? 'c-en' : 'c-he'), dir: useEn ? 'ltr' : 'rtl', lang: useEn ? 'en' : 'he' },
        first ? h('cite', null, useEn ? c.who.en : (c.who.he || c.who.en)) : null);
      p.append(first ? ' ' : '', clean(useEn ? c.en : prepFor(c.who)(c.he)));
      box.append(p);
    });
    return box;
  }
  function render() {
    if (S.data.mikra) {
      const M = S.data.mikra;
      S.rtl = true; S.both = true;
      flow.replaceChildren(); flow.dir = 'rtl';
      flow.classList.toggle('nonums', !SET.nums);
      flow.classList.toggle('mk-solo', mkFmt() !== 'side');
      updateQuick(); updateMkNav();
      const trop = !TROP_FONTS.has(SET.heFont) && TROP_RE.test(M.verses.map(v => v.he).join(''));
      flow.classList.toggle('trop', trop);
    applyCommScale();
      applyCommScale();
      S.fontWait = Promise.all([trop ? ensureFont('Noto Serif Hebrew') : null, rashiFam() ? ensureFont(rashiFam()) : null]);
      S.head = [h('h2', { class: 'sec', dir: 'rtl' }, S.data.heRef)];
      if (M.parsha.approx) S.head.push(h('p', { class: 'note' }, 'מחולק לשבעה חלקים שווים'));
      S.rows = mikraRows(M);
      return;
    }
    const en = S.data.en, he = S.data.he.map(prepHe);
    let mode = SET.lang, note = '';
    const hasEn = en.some(Boolean), hasHe = he.some(Boolean);
    if (mode === 'en' && !hasEn) { mode = 'he'; note = 'No English translation on Sefaria for this section.'; }
    if (mode === 'both' && !hasEn) mode = 'he';
    if (mode !== 'en' && !hasHe) mode = 'en';
    S.rtl = mode !== 'en';

    flow.replaceChildren();
    flow.dir = S.rtl ? 'rtl' : 'ltr';
    flow.classList.toggle('nonums', !SET.nums);
    const trop = mode !== 'en' && !TROP_FONTS.has(SET.heFont) && TROP_RE.test(he.join(''));
    flow.classList.toggle('trop', trop);
    S.fontWait = trop ? ensureFont('Noto Serif Hebrew') : null;
    const head = [h('h2', { class: 'sec', dir: S.rtl ? 'rtl' : 'ltr' }, S.rtl ? S.data.heRef : S.data.ref)];
    if (note) head.push(h('p', { class: 'note' }, note));

    // Side-by-side bilingual text is paginated row by row in layoutBoth().
    S.both = mode === 'both';
    if (S.both) {
      S.head = head;
      S.rows = [];
      const len = Math.max(he.length, en.length);
      for (let i = 0; i < len; i++) {
        if (!he[i] && !en[i]) continue;
        S.rows.push({ he: he[i] ? cleanHtml(he[i]) : '', en: en[i] ? cleanHtml(en[i]) : '', i });
        commFor(i).forEach((c, k, list) => {
          const first = k === 0 || list[k - 1].who.en !== c.who.en;
          S.rows.push({
            comm: true,
            he: c.he ? (first ? `<cite>${esc(c.who.he || c.who.en)}</cite> ` : '') + cleanHtml(prepFor(c.who)(c.he)) : '',
            en: c.en ? (first ? `<cite>${esc(c.who.en)}</cite> ` : '') + cleanHtml(c.en) : '',
            i: null,
          });
        });
      }
      return;
    }
    flow.append(...head);

    let last = null;
    const arr = mode === 'en' ? en : he;
    arr.forEach((t, i) => {
      if (!t) return;
      flow.append(last = para(t, mode === 'en' ? 'en' : 'he', i, S.rtl));
      const list = commFor(i);
      if (list.length) { const b = commBlock(list, mode); flow.append(b); last = b.lastChild; }
    });
    if (!last) flow.append(last = h('p', { class: 'note' }, 'This section has no text on Sefaria.'));
    last.append(h('span', { id: 'end' }));
  }

  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function cleanHtml(raw) { const d = document.createElement('div'); d.append(clean(raw)); return d.innerHTML; }
  const wordCount = html => html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  // Split HTML after n words, closing and reopening any inline tags that span the cut.
  function splitHtml(html, n) {
    const toks = html.split(/(<[^>]+>|\s+)/).filter(Boolean);
    const stack = [];
    let i = 0, count = 0, headStr = '';
    for (; i < toks.length; i++) {
      const t = toks[i];
      if (t[0] === '<') {
        const m = t.match(/^<(\/)?([a-z0-9]+)/i);
        if (m && !/^br$/i.test(m[2])) { if (m[1]) stack.pop(); else stack.push({ name: m[2].toLowerCase(), tag: t }); }
        headStr += t;
      } else if (/^\s+$/.test(t)) headStr += t;
      else { if (count === n) break; count++; headStr += t; }
    }
    const close = stack.slice().reverse().map(x => `</${x.name}>`).join('');
    const open = stack.map(x => x.tag).join('');
    return [headStr.trim() + close, open + toks.slice(i).join('').trim()];
  }
  function rowEl(r) {
    if (r.head) return h('div', { class: 'brow mk-head' }, r.he);
    const row = h('div', { class: r.comm ? 'brow comm-row' : 'brow', 'data-i': r.i });
    const he = h('p', { class: 'seg he', dir: 'rtl', lang: 'he' });
    if (r.i != null && r.he) he.append(h('span', { class: 'n' }, r.num || gem(r.i + 1, false)));
    he.insertAdjacentHTML('beforeend', r.he);
    const en = r.lhe ? h('p', { class: 'seg he mk', dir: 'rtl', lang: 'he' }) : h('p', { class: 'seg en', dir: 'ltr', lang: 'en' });
    if (r.i != null && !r.he && !r.lhe) en.append(h('span', { class: 'n' }, String(r.i + 1)));
    en.insertAdjacentHTML('beforeend', r.en);
    row.append(he, en);
    return row;
  }
  // Fit as much of row r as possible onto page (height H): same fraction of words on each side.
  function splitRow(r, page, H, force) {
    const nh = wordCount(r.he), ne = wordCount(r.en);
    let lo = 0, hi = 1, best = null;
    for (let k = 0; k < 14; k++) {
      const f = (lo + hi) / 2;
      const a = { ...r, he: splitHtml(r.he, Math.round(nh * f))[0], en: splitHtml(r.en, Math.round(ne * f))[0] };
      const el = rowEl(a);
      page.append(el);
      const fits = page.offsetHeight <= H;
      el.remove();
      if (fits) { best = f; lo = f; } else hi = f;
    }
    if (best == null || best < (force ? 0.0001 : 0.12)) {
      if (!force) return null;
      best = Math.max(best || 0, 1 / Math.max(nh, ne, 1));
    }
    const kh = Math.max(force ? 1 : 0, Math.round(nh * best)), ke = Math.round(ne * best);
    const [ha, hb] = splitHtml(r.he, Math.min(kh, nh)), [ea, eb] = splitHtml(r.en, ke);
    return [{ ...r, he: ha, en: ea }, { ...r, he: hb, en: eb, i: null, num: null }];
  }
  function layoutBoth(W, H) {
    const G = 48;
    S.step = W + G;
    flow.replaceChildren();
    flow.style.width = W + 'px';
    flow.style.height = H + 'px';
    flow.style.columnWidth = 'auto';
    flow.style.columnGap = 'normal';
    flow.classList.toggle('narrow', W < 560);
    flow.classList.toggle('align-start', SET.align === 'start' || (SET.align === 'auto' && W < 960));
    let n = 0;
    const newPage = () => {
      const p = h('div', { class: 'bpage', style: `width:${W}px;left:${(S.rtl ? -1 : 1) * n * S.step}px` });
      n++; flow.append(p); return p;
    };
    let page = newPage();
    page.append(...S.head);
    const queue = S.rows.slice();
    while (queue.length) {
      const r = queue.shift();
      const el = rowEl(r);
      page.append(el);
      if (page.offsetHeight <= H) continue;
      el.remove();
      const empty = !page.querySelector('.brow');
      if (r.head) { if (empty) page.append(rowEl(r)); else { queue.unshift(r); page = newPage(); } continue; }
      const parts = splitRow(r, page, H, empty && page.children.length === 0);
      if (parts) { page.append(rowEl(parts[0])); if (wordCount(parts[1].he) + wordCount(parts[1].en)) queue.unshift(parts[1]); }
      else if (empty && page.children.length) { const p2 = splitRow(r, page, H, true); page.append(rowEl(p2[0])); queue.unshift(p2[1]); }
      else queue.unshift(r);
      if (queue.length) page = newPage();
    }
    if (!S.rows.length) page.append(h('p', { class: 'note' }, 'This section has no text on Sefaria.'));
    S.pages = n;
  }

  function layout() {
    const W = clip.clientWidth, H = clip.clientHeight;
    if (!W || !H) return;
    if (S.both) return layoutBoth(W, H);
    flow.classList.remove('narrow');
    if (!$('end')) return;
    const two = SET.cols === '2' ? W >= 360 : SET.cols === '1' ? false : W >= 640;
    const G = two ? Math.round(Math.min(80, Math.max(32, W * 0.07))) : 48;
    const colW = two ? (W - G) / 2 : W;
    flow.classList.toggle('align-start', SET.align === 'start' || (SET.align === 'auto' && colW < 480));
    flow.style.width = W + 'px';
    flow.style.height = H + 'px';
    flow.style.columnWidth = colW + 'px';
    flow.style.columnGap = G + 'px';
    S.step = W + G;
    const prev = flow.style.transform;
    flow.classList.add('instant');
    flow.style.transform = 'none';
    const fr = flow.getBoundingClientRect(), er = $('end').getBoundingClientRect();
    const off = S.rtl ? fr.right - er.right : er.left - fr.left;
    S.pages = Math.max(1, Math.floor((off + 1) / S.step) + 1);
    flow.style.transform = prev;
  }
  function updateBar() {
    const total = S.sections.length;
    $('bar').style.width = total && S.cur >= 0 ? (((S.cur + (S.page + 1) / S.pages) / total) * 100).toFixed(2) + '%' : '0';
  }
  function show(animate = true) {
    S.page = Math.max(0, Math.min(S.page, S.pages - 1));
    flow.classList.toggle('instant', !animate);
    const x = S.page * S.step;
    flow.style.transform = `translateX(${S.rtl ? x : -x}px)`;
    $('st-title').textContent = S.rtl ? S.data.heRef : S.data.ref;
    $('st-title').dir = S.rtl ? 'rtl' : 'ltr';
    $('st-page').textContent = `${S.page + 1} / ${S.pages}`;
    updateBar();
    if (!animate) requestAnimationFrame(() => flow.classList.remove('instant'));
    const hsh = refHash(S.ref);
    if (location.hash !== hsh) try { history.replaceState(null, '', hsh); } catch {}
    recordHistory();
    if (S.data.mikra) saveMikraPos();
  }
  // Shnayim Mikra remembers the aliyah (and page) you were on.
  let mkPosT;
  function saveMikraPos() {
    const M = S.data.mikra;
    SET.shn.last = { key: M.key, day: M.day, frac: S.pages > 1 ? S.page / S.pages : 0 };
    clearTimeout(mkPosT); mkPosT = setTimeout(() => writeJSON(KEY_SET, SET), 400);
  }

  // Open any reference; `at` is a fraction of the section (0 = start) or 'last'.
  async function openRef(ref, at = 0) {
    if (/^~m\//.test(ref)) return openMikra(ref, at);
    document.body.classList.remove('is-mikra');
    const orig = ref;
    // "Genesis 3:8" opens chapter 3 on that pasuk.
    let seg = null;
    const sm = ref.match(/^(.+ \d+[ab]?(?::\d+)*):(\d+)$/);
    if (sm) { ref = sm[1]; seg = Number(sm[2]) - 1; }
    const token = ++S.loadToken;
    setMode('reader');
    $('st-page').textContent = '…';
    if (!S.data) showMsg('Opening ' + ref + '…');
    S.loading = true;
    let data;
    try { data = await getText(ref); }
    catch (e) {
      if (token !== S.loadToken) return;
      S.loading = false;
      return showError(e, () => openRef(orig, at), ref);
    }
    if (token !== S.loadToken) return;
    S.data = data; S.ref = /-/.test(data.ref) ? data.ref : data.sectionRef;
    applyLook();
    document.title = `${data.ref} · Sefer Reader`;
    syncSection();
    S.commAvail = null;
    const commP = loadComm(data).catch(() => null);
    S.comm = await Promise.race([commP, sleep(4000).then(() => undefined)]);
    if (token !== S.loadToken) return;
    hideMsg();
    render();
    await waitFonts();
    if (token !== S.loadToken) return;
    layout();
    S.page = at === 'last' ? S.pages - 1 : Math.min(S.pages - 1, Math.floor((at || 0) * S.pages + 0.0001));
    if (seg != null) { place(seg, 0); markHit(seg); }
    show(false);
    S.loading = false;
    if (S.comm === undefined) commP.then(c => { if (token === S.loadToken && c) { S.comm = c; rerender(); } });
    commAvailable(data.sectionRef).then(a => { if (token === S.loadToken) { S.commAvail = a; if (!$('menu').hidden) renderCommMenu(); } }).catch(() => {});
    if (S.cur >= 0) $('m-sec').value = String(S.cur);
    loadShape(data.title);
    readAhead(data, token);
  }
  function markHit(i) {
    const el = flow.querySelector(`[data-i="${i}"]`);
    if (!el) return;
    el.classList.add('hit');
    setTimeout(() => el.classList.remove('hit'), 3500);
  }
  async function waitFonts() {
    try {
      if (S.fontWait) { await S.fontWait; await document.fonts.load('400 20px "Noto Serif Hebrew"', '\u05D0\u0591'); }
      const fams = [V().heFont, rashiFam()].filter(Boolean);
      await Promise.all(fams.map(f => document.fonts.load(`400 16px "${f}"`, 'אב').catch(() => {})));
      await document.fonts.ready;
    } catch {}
    applyCommScale();
  }
  // Fetch the next few sections in the background so they open instantly and are saved for offline.
  async function readAhead(data, token) {
    let d = data;
    for (let k = 0; k < (SET.ahead || 1) && d && d.next; k++) {
      if (token !== S.loadToken) return;
      try { d = await getText(d.next); await loadComm(d).catch(() => null); } catch { return; }
      await sleep(120);
    }
  }
  // Keep the reader on the same pasuk/segment when the layout changes.
  function getAnchor() {
    if (!S.data) return null;
    if (S.both) {
      const pg = flow.querySelectorAll('.bpage')[S.page];
      const el = pg && pg.querySelector('[data-i]');
      return el ? Number(el.dataset.i) : null;
    }
    const cr = clip.getBoundingClientRect();
    for (const a of flow.querySelectorAll('.seg > .a')) {
      const r = a.getBoundingClientRect();
      if (r.left >= cr.left - 2 && r.right <= cr.right + 2) return Number(a.parentNode.dataset.i);
    }
    return null;
  }
  function pageOf(i) {
    if (i == null) return null;
    if (S.both) {
      const pages = [...flow.querySelectorAll('.bpage')];
      const k = pages.findIndex(p => p.querySelector(`[data-i="${i}"]`));
      return k >= 0 ? k : null;
    }
    const a = flow.querySelector(`.seg[data-i="${i}"] > .a`);
    if (!a) return null;
    const prev = flow.style.transform;
    flow.classList.add('instant');
    flow.style.transform = 'none';
    const fr = flow.getBoundingClientRect(), r = a.getBoundingClientRect();
    flow.style.transform = prev;
    const off = S.rtl ? fr.right - r.right : r.left - fr.left;
    return Math.max(0, Math.min(S.pages - 1, Math.floor((off + 1) / S.step)));
  }
  function place(anchor, frac) {
    const p = pageOf(anchor);
    S.page = p != null ? p : Math.min(S.pages - 1, Math.floor(frac * S.pages + 0.0001));
  }
  function takeAnchor() {
    const k = S.keep || { a: getAnchor(), frac: S.pages > 1 ? S.page / S.pages : 0 };
    clearTimeout(S.keepT); S.keepT = setTimeout(() => { S.keep = null; }, 400);
    return k;
  }
  function relayout() {
    if (!S.data || reader.hidden) return;
    const { a, frac } = takeAnchor();
    layout();
    place(a, frac);
    show(false);
  }
  function rerender() {
    if (!S.data || reader.hidden) return;
    const { a, frac } = takeAnchor();
    render(); layout(); place(a, frac); show(false);
    if (S.fontWait || rashiFam()) relayoutAfterFonts();
  }
  let fontT;
  function relayoutAfterFonts() {
    clearTimeout(fontT);
    fontT = setTimeout(async () => { await waitFonts(); relayout(); }, 60);
  }

  function next() {
    if (!S.data || S.loading) return;
    if (S.page < S.pages - 1) { S.page++; show(); }
    else if (S.data.next) openRef(S.data.next, 0);
    else if (S.data.mikra) { setDone(S.data.mikra.key, S.data.mikra.day, true); toast('✓ סיימת את קריאת היום'); }
    else toast(S.rtl ? 'סוף הספר' : 'End of the book');
  }
  function prev() {
    if (!S.data || S.loading) return;
    if (S.page > 0) { S.page--; show(); }
    else if (S.data.prev) openRef(S.data.prev, 'last');
  }

  let down = null;
  reader.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  reader.addEventListener('pointerup', e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    down = null;
    wake();
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      // Hebrew: drag right reveals the next page (like turning a Hebrew book); English: the reverse.
      if ((dx > 0) === S.rtl) next(); else prev();
      return;
    }
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) return;
    // A tap while text is selected just clears the selection, as in any reader.
    const sel = window.getSelection();
    if (sel && String(sel).trim()) { sel.removeAllRanges(); return; }
    const w = window.innerWidth, x = e.clientX, zone = (SET.tapZone || 35) / 100;
    const leftIsNext = S.rtl !== (SET.tapSide === 'flipped');
    if (x < w * zone) leftIsNext ? next() : prev();
    else if (x > w * (1 - zone)) leftIsNext ? prev() : next();
    else openMenu();
  });
  reader.addEventListener('pointercancel', () => { down = null; });

  document.addEventListener('keydown', e => {
    if (!$('pdlg').hidden) { if (e.key === 'Escape') closePrint(); return; }
    if (!$('menu').hidden) { if (e.key === 'Escape') closeMenu(); return; }
    if (reader.hidden) return;
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    const k = e.key;
    if (k === 'ArrowLeft') { e.preventDefault(); S.rtl ? next() : prev(); }
    else if (k === 'ArrowRight') { e.preventDefault(); S.rtl ? prev() : next(); }
    else if (k === ' ' || k === 'PageDown' || k === 'ArrowDown') { e.preventDefault(); e.shiftKey ? prev() : next(); }
    else if (k === 'PageUp' || k === 'ArrowUp') { e.preventDefault(); prev(); }
    else if ((k === 'c' || k === 'C') && S.data && S.data.mikra) { e.preventDefault(); toggleOnly(); }
    else if (k === 'm' || k === 'Escape' || k === 'Enter') { e.preventDefault(); openMenu(); }
  });
  let rz;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(relayout, 120); });

  let lock = null;
  async function wake() {
    if (!SET.wake || lock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !reader.hidden) wake(); });

  // ================= Settings sheet =================
  function fillSelect(sel, list, value) {
    sel.replaceChildren(...list.map(([v, label]) => h('option', { value: v }, label)));
    sel.value = value;
  }
  fillSelect($('m-hefont'), HE_FONTS, SET.heFont);
  fillSelect($('m-enfont'), EN_FONTS, SET.enFont);
  function pressGroup(id, v) { document.querySelectorAll(`#${id} .seg-btn`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(v)))); }
  function syncControls() {
    pressGroup('m-lang', SET.lang); pressGroup('m-theme', SET.theme); pressGroup('m-cols', SET.cols);
    const v = V();
    $('m-hefont').value = v.heFont; $('m-enfont').value = SET.enFont;
    $('m-size').value = v.size; $('m-size-v').textContent = v.size + 'px';
    $('m-lh').value = v.lh; $('m-lh-v').textContent = Number(v.lh).toFixed(2);
    $('m-margin').value = v.margin; $('m-margin-v').textContent = ['None', 'Narrow', 'Normal', 'Wide', 'Wider', 'Widest'][v.margin];
    $('m-nums').checked = SET.nums;
    pressGroup('m-vowels', SET.vowels); pressGroup('m-align', SET.align); pressGroup('m-commfont', SET.commFont); pressGroup('m-commvowels', SET.commVowels); pressGroup('m-commsize', SET.commSize);
    $('m-ahead').value = String(SET.ahead);
    pressGroup('m-tapside', SET.tapSide); pressGroup('m-tapzone', SET.tapZone); pressGroup('m-ui', SET.ui);
    $('m-wake').checked = SET.wake;
    $('m-select').checked = SET.select;
    $('m-rem-time').value = SET.remTime;
    updateAppBox();
  }
  function openMenu() {
    const inReader = !reader.hidden && S.data;
    $('menu').hidden = false; $('scrim').hidden = false;
    $('m-he').textContent = inReader ? (S.data.heTitle || '') : 'הגדרות קריאה';
    $('m-en').textContent = inReader ? (S.data.title || '') : 'Reading settings';
    const mk = !!(inReader && S.data.mikra);
    document.body.classList.toggle('is-mikra', mk);
    $('m-sef').hidden = mk;
    $('m-about').hidden = mk || !(S.data && S.data.title);
    if (mk) renderMikraMenu();
    if (inReader && !mk) {
      renderCommMenu();
      $('m-about').href = bookHash(S.data.title);
      $('m-sef').href = sefariaUrl(S.ref || S.data.ref);
      $('m-goto').hidden = !S.sections.length;
      if (S.cur >= 0) $('m-sec').value = String(S.cur);
    }
    syncControls();
  }
  function closeMenu() { $('menu').hidden = true; $('scrim').hidden = true; }
  $('m-close').onclick = closeMenu;
  $('scrim').onclick = () => { closeMenu(); closePrint(); };
  $('m-home').onclick = closeMenu;
  $('m-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); toast('Link copied.'); }
    catch { toast('Copy the address from your browser bar.'); }
  };
  $('m-about').onclick = closeMenu;

  function fillSectionSelect() {
    const sel = $('m-sec');
    const opts = [];
    if (S.cur < 0 && S.data) opts.push(h('option', { value: '-1' }, SET.lang === 'en' ? S.data.ref : S.data.heRef));
    S.sections.forEach((s, i) => opts.push(h('option', { value: String(i) }, SET.lang === 'en' ? s.en : `${s.he}  (${s.en})`)));
    sel.replaceChildren(...opts);
    sel.value = String(S.cur);
    $('m-goto').hidden = !S.sections.length;
  }
  $('m-sec').onchange = e => { const i = Number(e.target.value); if (i >= 0) { closeMenu(); openRef(S.sections[i].ref, 0); } };
  $('m-prevsec').onclick = () => { if (S.data && S.data.prev) { closeMenu(); openRef(S.data.prev, 0); } };
  $('m-nextsec').onclick = () => { if (S.data && S.data.next) { closeMenu(); openRef(S.data.next, 0); } };
  attachSearch($('m-q'), $('m-sugg'), closeMenu, () => S.data && S.data.title);

  function bindGroup(id, key, after) {
    document.querySelectorAll(`#${id} .seg-btn`).forEach(b => b.onclick = () => {
      SET[key] = b.dataset.v; pressGroup(id, SET[key]); applySettings(); after && after();
    });
  }
  bindGroup('m-lang', 'lang', () => { fillSectionSelect(); rerender(); });
  bindGroup('m-theme', 'theme');
  bindGroup('m-cols', 'cols', relayout);
  bindGroup('m-vowels', 'vowels', rerender);
  bindGroup('m-align', 'align', relayout);
  bindGroup('m-commfont', 'commFont', relayoutAfterFonts);
  bindGroup('m-commsize', 'commSize', rerender);
  bindGroup('m-commvowels', 'commVowels', rerender);

  // ================= Print =================
  // The text is reflowed for paper (not copied from the screen pages): two columns on A4,
  // or Hebrew/English side by side, with chosen commentaries under each segment.
  const P_SIZE = { S: '10.5pt', M: '12pt', L: '14pt' };
  const P_MARGIN = { narrow: '10mm 10mm 12mm', normal: '15mm 14mm 17mm', wide: '22mm 20mm 24mm' };
  SET.print = Object.assign({}, DEFAULTS.print, SET.print);
  function syncPrint() {
    const P = SET.print;
    $('p-count').value = String(P.count);
    pressGroup('p-paper', P.paper); pressGroup('p-cols', P.cols); pressGroup('p-size', P.size); pressGroup('p-margin', P.margin);
    const chosen = S.data ? (SET.comm[S.data.title] || []) : [];
    $('p-comm-wrap').hidden = !chosen.length;
    $('p-comm').checked = P.comm;
    $('p-comm-names').textContent = chosen.length ? `(${chosen.join(', ')})` : '';
    const mk = !!(S.data && S.data.mikra);
    $('p-count').closest('.opt').hidden = mk;
    $('p-cols').closest('.opt').hidden = SET.lang === 'both' || mk;
  }
  function openPrint() {
    closeMenu();
    $('pdlg').hidden = false; $('scrim').hidden = false;
    resetPrintReady();
    syncPrint();
  }
  function closePrint() { $('pdlg').hidden = true; if ($('menu').hidden) $('scrim').hidden = true; }
  $('m-print').onclick = openPrint;
  $('p-close').onclick = closePrint;
  ['p-paper', 'p-cols', 'p-size', 'p-margin'].forEach(id => document.querySelectorAll(`#${id} .seg-btn`).forEach(b => b.onclick = () => {
    SET.print[id.slice(2)] = b.dataset.v; pressGroup(id, b.dataset.v); writeJSON(KEY_SET, SET);
  }));
  $('p-count').onchange = e => { SET.print.count = Number(e.target.value); writeJSON(KEY_SET, SET); };
  $('p-comm').onchange = e => { SET.print.comm = e.target.checked; writeJSON(KEY_SET, SET); };

  function printSection(data, comm) {
    if (data.mikra) {
      const sec = h('section', { class: 'p-sec trop', dir: 'rtl' }, h('h2', { class: 'sec', dir: 'rtl' }, data.heRef));
      mikraRows(data.mikra).forEach(r => sec.append(rowEl(r)));
      return { sec, trop: true, rtl: true };
    }
    const en = data.en, he = data.he.map(prepHe);
    let mode = SET.lang;
    const hasEn = en.some(Boolean), hasHe = he.some(Boolean);
    if ((mode === 'en' || mode === 'both') && !hasEn) mode = 'he';
    if (mode !== 'en' && !hasHe) mode = 'en';
    const rtl = mode !== 'en';
    const trop = mode !== 'en' && !TROP_FONTS.has(SET.heFont) && TROP_RE.test(he.join(''));
    const sec = h('section', { class: 'p-sec' + (trop ? ' trop' : ''), dir: rtl ? 'rtl' : 'ltr' },
      h('h2', { class: 'sec', dir: rtl ? 'rtl' : 'ltr' }, rtl ? data.heRef : data.ref));
    if (mode === 'both') {
      const len = Math.max(he.length, en.length);
      for (let i = 0; i < len; i++) {
        if (!he[i] && !en[i]) continue;
        sec.append(rowEl({ he: he[i] ? cleanHtml(he[i]) : '', en: en[i] ? cleanHtml(en[i]) : '', i }));
        commOf(comm, data, i).forEach((c, k, list) => {
          const first = k === 0 || list[k - 1].who.en !== c.who.en;
          sec.append(rowEl({ comm: true, i: null,
            he: c.he ? (first ? `<cite>${esc(c.who.he || c.who.en)}</cite> ` : '') + cleanHtml(prepFor(c.who)(c.he)) : '',
            en: c.en ? (first ? `<cite>${esc(c.who.en)}</cite> ` : '') + cleanHtml(c.en) : '' }));
        });
      }
    } else {
      (mode === 'en' ? en : he).forEach((t, i) => {
        if (!t) return;
        sec.append(para(t, mode === 'en' ? 'en' : 'he', i, rtl));
        const list = commOf(comm, data, i);
        if (list.length) sec.append(commBlock(list, mode));
      });
    }
    return { sec, trop, rtl };
  }
  function buildPrint(list, comms) {
    const P = SET.print;
    const mk = !!list[0].mikra;
    const both = SET.lang === 'both' || (mk && mkFmt() === 'side');
    const parts = list.map((d, k) => printSection(d, comms[k]));
    const rtl = parts.length ? parts[0].rtl : true;
    const first = list[0], last = list[list.length - 1];
    const range = list.length > 1 ? `${rtl ? first.heRef : first.ref} – ${rtl ? last.heRef : last.ref}` : (rtl ? first.heRef : first.ref);
    const flowEl = h('div', { class: 'p-flow' + (both ? ' p-both' : (mk || P.cols === '2' ? ' cols2' : '')) + (mk && mkFmt() !== 'side' ? ' mk-solo' : ''), dir: rtl ? 'rtl' : 'ltr' }, parts.map(p => p.sec));
    flowEl.classList.toggle('nonums', !SET.nums);
    $('print').replaceChildren(
      h('h1', { class: 'p-title', dir: rtl ? 'rtl' : 'ltr' }, rtl ? (first.heTitle || first.title) : first.title,
        rtl && first.title ? h('span', { class: 'en' }, first.title) : null),
      flowEl);
    const q = t => '"' + String(t).replace(/["\\]/g, '') + '"';
    $('pstyle').textContent = `@page { size: ${P.paper === 'letter' ? 'letter' : 'A4'} portrait; margin: ${P_MARGIN[P.margin] || P_MARGIN.normal};
      @top-center { content: ${q(range)}; font: 9pt "Frank Ruhl Libre", serif; color: #666; }
      @bottom-center { content: counter(page); font: 9pt system-ui, sans-serif; color: #666; } }
      @page :first { @top-center { content: none; } }
      #print { --pfs: ${P_SIZE[P.size] || P_SIZE.M}; }`;
    return parts.some(p => p.trop);
  }
  async function loadPrintFonts(trop) {
    const fams = [SET.heFont, SET.enFont];
    if (trop) fams.push('Noto Serif Hebrew');
    if (rashiFam()) fams.push(rashiFam());
    await Promise.all(fams.map(f => ensureFont(f).then(() => Promise.all([
      document.fonts.load(`400 12pt "${f}"`, 'אבג abc'), document.fonts.load(`700 12pt "${f}"`, 'אבג abc')])).catch(() => {})));
  }
  // Chrome ignores window.print() once the tap that started it is a few seconds old, and fetching
  // texts, commentaries and fonts can take longer than that. So: get everything ready, then print
  // straight away if the tap is still fresh, otherwise ask for one more tap.
  let printReady = false;
  async function preparePrint() {
    const P = SET.print;
    const list = [S.data];
    const status = $('p-status');
    try {
      let d = S.data;
      for (let k = 0; k < (S.data.mikra ? 0 : P.count) && d.next; k++) {
        status.textContent = `Getting ${k + 2} of ${P.count + 1}…`;
        d = await getText(d.next); list.push(d);
      }
    } catch { status.textContent = `Couldn't get everything; printing ${list.length}.`; }
    const withComm = P.comm && (SET.comm[S.data.title] || []).length;
    const comms = [];
    for (let k = 0; k < list.length; k++) {
      if (withComm) status.textContent = `Getting commentaries ${k + 1} of ${list.length}…`;
      comms.push(withComm ? (list[k] === S.data && S.comm ? S.comm : await loadComm(list[k]).catch(() => null)) : null);
    }
    status.textContent = 'Preparing pages…';
    const trop = buildPrint(list, comms);
    await loadPrintFonts(trop);
  }
  function doPrint() {
    closePrint();
    printReady = false;
    $('p-go').textContent = 'Print';
    try { window.print(); }
    catch { toast('Printing was blocked. Use your browser menu → Print.'); }
  }
  $('p-go').onclick = async () => {
    if (!S.data) return;
    const btn = $('p-go'), status = $('p-status');
    if (printReady) return doPrint();
    btn.disabled = true;
    try {
      await preparePrint();
      const fresh = !navigator.userActivation || navigator.userActivation.isActive;
      if (fresh) { status.textContent = ''; doPrint(); }
      else { printReady = true; btn.textContent = 'Open print window'; status.textContent = 'Ready. Tap once more.'; }
    } catch (e) {
      status.textContent = "Couldn't prepare the pages. Try again, or use your browser's Print (Ctrl+P / ⌘P).";
    } finally { btn.disabled = false; }
  };
  ['p-count', 'p-paper', 'p-cols', 'p-size', 'p-margin', 'p-comm'].forEach(id => $(id).addEventListener('change', resetPrintReady));
  document.querySelectorAll('#pdlg .seg-btn').forEach(b => b.addEventListener('click', resetPrintReady));
  function resetPrintReady() { printReady = false; $('p-go').textContent = 'Print'; $('p-status').textContent = ''; }
  // Printing from the browser's own menu prints the current section with the saved print options.
  window.addEventListener('beforeprint', () => {
    if (!$('print').childElementCount && S.data && !reader.hidden) buildPrint([S.data], [SET.print.comm ? S.comm : null]);
  });
  window.addEventListener('afterprint', () => { $('print').replaceChildren(); });
  function renderCommMenu() {
    const box = $('m-comm');
    if (!S.data) return;
    if (/-/.test(S.data.ref)) { box.replaceChildren(h('p', { class: 'help' }, 'Open a single chapter or daf to show commentaries.')); return; }
    if (!S.commAvail) { box.replaceChildren(h('p', { class: 'help' }, 'Finding commentaries…')); return; }
    if (!S.commAvail.length) { box.replaceChildren(h('p', { class: 'help' }, 'Sefaria has no commentaries linked to this section.')); return; }
    const chosen = SET.comm[S.data.title] || [];
    const list = [...S.commAvail].sort((a, b) => (chosen.includes(b.en) - chosen.includes(a.en)) || b.n - a.n);
    const top = list.slice(0, 12), more = list.slice(12);
    const chip = c => h('button', { class: 'chip-btn', 'aria-pressed': String(chosen.includes(c.en)), onclick: () => toggleComm(c.en) },
      h('span', { class: 'ch-he', lang: 'he' }, c.he || c.en), h('span', { class: 'ch-en' }, c.he ? c.en : ''), h('span', { class: 'ch-n' }, String(c.n)));
    const kids = [h('div', { class: 'chips-row' }, top.map(chip))];
    if (more.length) {
      const sel = h('select', { id: 'm-comm-more', 'aria-label': 'More commentaries' }, h('option', { value: '' }, `More (${more.length})…`),
        more.map(c => h('option', { value: c.en }, `${c.en}${c.he ? ' · ' + c.he : ''} (${c.n})`)));
      sel.onchange = () => { if (sel.value) toggleComm(sel.value); };
      kids.push(sel);
    }
    if (chosen.length) kids.push(h('button', { class: 'linkish', onclick: () => { SET.comm[S.data.title] = []; applySettings(); refreshComm(); } }, 'Hide all'));
    box.replaceChildren(...kids);
  }
  function toggleComm(name) {
    const t = S.data.title;
    const cur = SET.comm[t] || [];
    SET.comm[t] = cur.includes(name) ? cur.filter(x => x !== name) : [...cur, name];
    if (!SET.comm[t].length) delete SET.comm[t];
    applySettings();
    refreshComm();
  }
  async function refreshComm() {
    renderCommMenu();
    const data = S.data, token = S.loadToken;
    $('m-comm-status').textContent = (SET.comm[data.title] || []).length ? 'Loading…' : '';
    let c = null;
    try { c = await loadComm(data); } catch {}
    if (token !== S.loadToken || S.data !== data) return;
    $('m-comm-status').textContent = '';
    S.comm = c;
    rerender();
  }
  bindGroup('m-tapside', 'tapSide');
  document.querySelectorAll('#m-tapzone .seg-btn').forEach(b => b.onclick = () => { SET.tapZone = Number(b.dataset.v); pressGroup('m-tapzone', SET.tapZone); applySettings(); });
  bindGroup('m-ui', 'ui');
  $('m-select').onchange = e => { SET.select = e.target.checked; applySettings(); };
  // Long-press should not pop up the browser's menu while selection is off.
  reader.addEventListener('contextmenu', e => { if (!SET.select) e.preventDefault(); });
  reader.addEventListener('selectstart', e => { if (!SET.select) e.preventDefault(); });
  $('m-wake').onchange = e => { SET.wake = e.target.checked; applySettings(); if (SET.wake) wake(); else if (lock) lock.release().catch(() => {}); };

  // ---- App: install, full screen, daily reminder
  let installEvt = null;
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; updateAppBox(); });
  window.addEventListener('appinstalled', () => { installEvt = null; updateAppBox(); });
  function updateAppBox() {
    const box = $('m-install');
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (standalone()) box.replaceChildren(h('span', { class: 'off-status' }, '✓ Running as an installed app'));
    else if (installEvt) box.replaceChildren(h('button', { class: 'btn', onclick: async () => { try { installEvt.prompt(); await installEvt.userChoice; } catch {} installEvt = null; updateAppBox(); } }, 'Install as an app'));
    else box.replaceChildren(h('span', { class: 'off-status' }, ios ? 'To install: tap Share, then Add to Home Screen.' : 'To install: use your browser menu → Install app, or Add to Home screen.'));
    const fs = $('m-fs');
    fs.hidden = !(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
    fs.textContent = fsEl() ? 'Exit full screen' : 'Full screen';
  }
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  $('m-fs').onclick = async () => {
    const de = document.documentElement;
    try {
      if (fsEl()) { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      await (de.requestFullscreen || de.webkitRequestFullscreen).call(de);
      closeMenu();
      toast('Full screen. Swipe down from the top to exit.');
    } catch (e) {
      toast(`Full screen isn't available here${e && e.name ? ' (' + e.name + ')' : ''}. Try installing the app instead.`);
    }
  };
  const onFs = () => { updateAppBox(); setTimeout(relayout, 150); };
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('webkitfullscreenchange', onFs);
  // A daily calendar reminder: works on any phone or computer, no account or server needed.
  $('m-rem-time').onchange = e => { SET.remTime = e.target.value || '07:30'; applySettings(); };
  $('m-rem-go').onclick = () => {
    const [hh, mm] = (SET.remTime || '07:30').split(':').map(Number);
    const d = new Date(); d.setHours(hh, mm, 0, 0);
    const p2 = n => String(n).padStart(2, '0');
    const local = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}T${p2(hh)}${p2(mm)}00`;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const url = location.origin + location.pathname;
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sefer Reader//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      `UID:sefer-reader-daily@${location.hostname || 'local'}`, `DTSTAMP:${stamp}`, `DTSTART:${local}`, 'DURATION:PT20M', 'RRULE:FREQ=DAILY',
      'SUMMARY:Learn: Sefer Reader', `DESCRIPTION:Time to learn. Open ${url}`, `URL:${url}`,
      'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Time to learn', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'sefer-reader-daily.ics' });
    document.body.append(a); a.click(); a.remove();
    toast('Open the file to add it to your calendar.');
  };
  $('m-ahead').onchange = e => { SET.ahead = Number(e.target.value); applySettings(); };
  $('m-hefont').onchange = e => { V().heFont = e.target.value; applySettings(); relayoutAfterFonts(); };
  $('m-enfont').onchange = e => { SET.enFont = e.target.value; applySettings(); relayoutAfterFonts(); };
  let rangeRAF;
  const onRange = (key, conv) => e => {
    V()[key] = conv(e.target.value); applySettings(); syncControls();
    cancelAnimationFrame(rangeRAF); rangeRAF = requestAnimationFrame(relayout);
  };
  $('m-size').addEventListener('input', onRange('size', Number));
  $('m-lh').addEventListener('input', onRange('lh', v => Math.round(Number(v) * 100) / 100));
  $('m-margin').addEventListener('input', onRange('margin', Number));
  $('m-nums').onchange = e => { SET.nums = e.target.checked; applySettings(); relayout(); };

  // ================= Shnayim Mikra =================
  // The parsha in seven daily portions (the aliyot, Sunday to Shabbat), each shown with its
  // Targum and/or Rashi so the Hebrew can be read twice and the Targum once.
  const DAY_LET = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'שבת'];
  const ALIYAH_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שביעי'];
  const dayLabel = d => (d === 6 ? 'שבת' : 'יום ' + DAY_LET[d]);
  const slug = t => String(t).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'parsha';
  const mkRef = (key, day) => `~m/${key}/${day}`;
  function parseRange(ref) {
    const m = String(ref).match(/^(.+?) (\d+):(\d+)(?:\s*-\s*(?:(\d+):)?(\d+))?$/);
    if (!m) return null;
    const c1 = +m[2], v1 = +m[3];
    return { book: m[1], c1, v1, c2: m[4] ? +m[4] : c1, v2: m[5] ? +m[5] : v1 };
  }
  function rangeLabel(ref) {
    const R = parseRange(ref);
    return R ? `${R.c1}:${R.v1}–${R.c2 !== R.c1 ? R.c2 + ':' : ''}${R.v2}` : ref;
  }
  const doneArr = key => { const a = SET.shn.done[key]; return Array.isArray(a) ? a : (SET.shn.done[key] = [0, 0, 0, 0, 0, 0, 0]); };
  function setDone(key, day, v) {
    doneArr(key)[day] = v ? 1 : 0;
    const keys = Object.keys(SET.shn.done);
    if (keys.length > 8) delete SET.shn.done[keys[0]];
    writeJSON(KEY_SET, SET);
  }

  async function splitEven(ref) {
    const R = parseRange(ref);
    if (!R) return [ref];
    const vs = [];
    for (let c = R.c1; c <= R.c2; c++) {
      const ch = await getText(`${R.book} ${c}`);
      const lo = c === R.c1 ? R.v1 : 1, hi = c === R.c2 ? R.v2 : ch.he.length;
      for (let v = lo; v <= hi; v++) vs.push([c, v]);
    }
    const out = [];
    for (let k = 0; k < 7; k++) {
      const a = vs[Math.floor(k * vs.length / 7)], b = vs[Math.floor((k + 1) * vs.length / 7) - 1];
      if (a && b) out.push(`${R.book} ${a[0]}:${a[1]}-${b[0]}:${b[1]}`);
    }
    return out;
  }
  // Sefaria lists the aliyot as 7 ranges plus the maftir (which repeats the end of the 7th), and a
  // double parsha lists both sets. A special maftir (Chanukah, Rosh Chodesh, Shekalim...) is read from
  // verses outside the parsha altogether, so it is set aside rather than mixed into the breaks.
  // The rest: drop any range inside the one before it, then use the 7 real aliyot as the days, or, if
  // there are more, group neighbouring aliyot (never splitting one). Returns {days, extra}.
  function sevenDays(list, parashaRef) {
    const at = (c, v) => c * 1000 + v;
    const P = parseRange(parashaRef);
    const all = (Array.isArray(list) ? list : []).filter(a => typeof a === 'string').map(a => ({ a, R: parseRange(a) })).filter(x => x.R);
    const inside = x => !P || (x.R.book === P.book && at(x.R.c1, x.R.v1) >= at(P.c1, P.v1) && at(x.R.c2, x.R.v2) <= at(P.c2, P.v2));
    const rs = all.filter(inside), extra = all.filter(x => !inside(x)).map(x => x.a);
    const out = [];
    rs.forEach(x => {
      const p = out[out.length - 1];
      if (p && at(x.R.c1, x.R.v1) >= at(p.R.c1, p.R.v1) && at(x.R.c2, x.R.v2) <= at(p.R.c2, p.R.v2)) return;
      out.push(x);
    });
    if (out.length < 7) return { days: null, extra };
    // The breaks must run forward without overlapping; if not, don't trust them.
    for (let k = 1; k < out.length; k++) if (at(out[k].R.c1, out[k].R.v1) <= at(out[k - 1].R.c2, out[k - 1].R.v2)) return { days: null, extra };
    if (out.length === 7) return { days: out.map(x => x.a), extra };
    const days = [], base = Math.floor(out.length / 7), more = out.length % 7;
    let i = 0;
    for (let d = 0; d < 7; d++) {
      const n = base + (d < more ? 1 : 0), g = out.slice(i, i + n); i += n;
      const f = g[0].R, l = g[g.length - 1].R;
      days.push(`${f.book} ${f.c1}:${f.v1}-${l.c2}:${l.v2}`);
    }
    return { days, extra };
  }
  // This week's (or last week's) parsha with its seven aliyot.
  const getParsha = (week = SET.shn.week) => once(`p:${week}:${diasporaFlag()}`, async () => {
    const items = await getCalendar(week === 'last' ? -7 : 0);
    const it = items.find(i => /parash/i.test((i.title && i.title.en) || ''));
    if (!it) return null;
    const en = (it.displayValue && it.displayValue.en) || '', he = (it.displayValue && it.displayValue.he) || '';
    const sd = sevenDays(it.extraDetails && it.extraDetails.aliyot, it.ref);
    let aliyot = sd.days, approx = false;
    if (!aliyot) { aliyot = await splitEven(it.ref); approx = true; }
    const haf = items.find(i => /haftar/i.test((i.title && i.title.en) || ''));
    return { key: slug(en), en, he, ref: it.ref, heRef: it.heRef || '', aliyot, approx, extra: sd.extra, haf: haf ? haf.ref : '' };
  });

  // Rashi and Onkelos for every pasuk of one chapter: Map(verse index -> {rashi: [{ref, he}], onk}).
  const firstAnchor = l => {
    const ex = Array.isArray(l.anchorRefExpanded) && l.anchorRefExpanded.length ? l.anchorRefExpanded[0] : l.anchorRef;
    const m = String(ex || '').match(/:(\d+)(?:-\d+)?$/);
    return m ? Number(m[1]) - 1 : null;
  };
  const sideTexts = chRef => once('mk:' + chRef, async () => {
    const links = (await getLinks(chRef)) || [];
    const wanted = [], seen = new Set();
    (Array.isArray(links) ? links : []).forEach(l => {
      const idx = l.index_title || '', ct = (l.collectiveTitle && l.collectiveTitle.en) || '', ref = String(l.ref || '');
      const isR = l.category === 'Commentary' && (/^Rashi on /i.test(ref) || ct === 'Rashi' || /^Rashi on /i.test(idx));
      const isO = l.category === 'Targum' && (/^Onkelos /i.test(ref) || /onkelos/i.test(idx + ' ' + ct));
      if ((!isR && !isO) || !ref || seen.has(ref)) return;
      const m = ref.match(/^(.+) (\d+[ab]?(?::\d+(?:-\d+)?)*)$/);
      if (!m) return;
      const parts = m[2].split(':');
      // "Rashi on Genesis 23:1:2" is chapter 23, pasuk 1, comment 2; "Onkelos Genesis 23:1" is pasuk 1.
      let i = parts.length >= 2 ? Number(parts[1].replace(/-.*/, '')) - 1 : null;
      if (i == null || isNaN(i)) i = firstAnchor(l);
      if (i == null || i < 0) return;
      seen.add(ref);
      wanted.push({ l, kind: isR ? 'r' : 'o', i, unit: m[1] + ' ' + parts[0], rest: parts.slice(1) });
    });
    const units = new Map();
    wanted.forEach(w => { if (!units.has(w.unit)) units.set(w.unit, getText(w.unit).catch(() => null)); });
    const texts = new Map();
    await Promise.all([...units].map(async ([u, p]) => texts.set(u, await p)));
    const out = new Map();
    wanted.forEach(w => {
      const t = texts.get(w.unit);
      if (!t) return;
      const he = pickAt(t.heRaw, w.rest).filter(Boolean).join(' ');
      if (!he) return;
      const e = out.get(w.i) || { rashi: [], onk: '' };
      if (w.kind === 'r') e.rashi.push({ ref: w.l.ref, he }); else if (!e.onk) e.onk = he;
      out.set(w.i, e);
    });
    out.forEach(e => e.rashi.sort((a, b) => cmpNums((a.ref.match(/\d+/g) || []).map(Number), (b.ref.match(/\d+/g) || []).map(Number))));
    return out;
  });
  // The pesukim of one day's portion, each with its Rashi and Onkelos.
  async function buildMikraData(aliyahRef) {
    const R = parseRange(aliyahRef);
    if (!R) throw new ApiError('bad_shape');
    const verses = [];
    for (let c = R.c1; c <= R.c2; c++) {
      const chRef = `${R.book} ${c}`;
      const [ch, side] = await Promise.all([getText(chRef), sideTexts(chRef).catch(() => new Map())]);
      const lo = c === R.c1 ? R.v1 : 1, hi = c === R.c2 ? R.v2 : ch.he.length;
      for (let v = lo; v <= hi; v++) {
        const s = side.get(v - 1) || { rashi: [], onk: '' };
        verses.push({ c, v, he: ch.he[v - 1] || '', rashi: s.rashi, onk: s.onk });
      }
    }
    return verses;
  }

  // The rows of one day, laid out according to the chosen format.
  const mkFmt = () => (SET.shn.only ? 'chumash' : SET.shn.fmt);
  function mikraRows(M) {
    const O = SET.shn, rows = [], fmt = mkFmt();
    const hp = v => cleanHtml(prepHe(v.he));
    const pasuk = v => O.twice ? `${hp(v)}<span class="again">${hp(v)}</span>` : hp(v);
    const rashi = v => v.rashi.map(c => cleanHtml(prepComm(c.he))).join(' ');
    const onk = v => (v.onk ? `<span class="onk-t">${cleanHtml(prepHe(v.onk))}</span>` : '');
    const cite = t => `<cite>${t}</cite> `;
    let idx = 0, lastC = null;
    const chapter = c => { if (c !== lastC) { rows.push({ head: true, he: `פרק ${gem(c)}`, en: '', i: null }); lastC = c; } };
    if (fmt === 'separate') {
      M.verses.forEach(v => { chapter(v.c); rows.push({ he: pasuk(v), en: '', num: gem(v.v, false), i: idx++ }); });
      const withT = M.verses.filter(v => v.onk);
      if (withT.length) {
        rows.push({ head: true, he: 'תרגום אונקלוס', en: '', i: null });
        withT.forEach(v => rows.push({ he: `<span class="tg-plain">${cleanHtml(prepHe(v.onk))}</span>`, en: '', num: gem(v.v, false), i: idx++ }));
      }
      return rows;
    }
    M.verses.forEach(v => {
      chapter(v.c);
      const num = gem(v.v, false);
      if (fmt === 'chumash') {
        rows.push({ he: pasuk(v), en: '', num, i: idx++ });
      } else if (fmt === 'targum') {
        rows.push({ he: pasuk(v) + (v.onk ? `<span class="tg">${cleanHtml(prepHe(v.onk))}</span>` : ''), en: '', num, i: idx++ });
      } else if (fmt === 'targum-rashi') {
        rows.push({ he: pasuk(v) + (v.onk ? `<span class="tg">${cleanHtml(prepHe(v.onk))}</span>` : '') + (v.rashi.length ? `<span class="rs">${rashi(v)}</span>` : ''), en: '', num, i: idx++ });
      } else {
        const r = v.rashi.length ? rashi(v) : '', o = onk(v);
        let left = '';
        if (O.left === 'onk') left = o;
        else if (O.left === 'rashi') left = r;
        else if (O.left === 'both') left = (o ? cite('אונקלוס') + o : '') + (r ? (o ? '<br>' : '') + cite('רש״י') + r : '');
        else left = r || (o ? cite('אונקלוס') + o : '');
        rows.push({ he: pasuk(v), en: left, lhe: true, num, i: idx++ });
      }
    });
    return rows;
  }

  async function openMikra(ref, at = 0) {
    const m = ref.match(/^~m\/(.+)\/(\d)$/);
    const token = ++S.loadToken;
    setMode('reader');
    $('st-page').textContent = '…';
    if (!m) { S.loading = false; location.replace('#/shnayim'); return; }
    if (!S.data) showMsg('Opening the reading…');
    S.loading = true;
    const fail = e => { S.loading = false; showError(e, () => openMikra(ref, at), 'this reading'); };
    let P;
    try {
      P = await getParsha(SET.shn.week);
      if (P && P.key !== m[1]) {
        const otherWeek = SET.shn.week === 'last' ? 'this' : 'last';
        const other = await getParsha(otherWeek);
        if (other && other.key === m[1]) { SET.shn.week = otherWeek; applySettings(); P = other; } else P = null;
      }
    } catch (e) { if (token === S.loadToken) fail(e); return; }
    if (token !== S.loadToken) return;
    if (!P) { S.loading = false; location.replace('#/shnayim'); return; }
    const day = Math.min(P.aliyot.length - 1, Math.max(0, Number(m[2])));
    const last = SET.shn.last;
    if (!at && last && last.key === P.key && last.day === day) at = last.frac || 0;
    let verses;
    try { verses = await buildMikraData(P.aliyot[day]); }
    catch (e) { if (token === S.loadToken) fail(e); return; }
    if (token !== S.loadToken) return;
    S.data = { ref, heRef: `${P.he || P.en} · ${dayLabel(day)}`, sectionRef: ref, title: 'Shnayim Mikra', heTitle: 'שניים מקרא', he: [], en: [], next: null, prev: null,
      mikra: { key: P.key, day, parsha: P, range: P.aliyot[day], verses } };
    S.ref = ref; S.sections = []; S.shapeFor = null; S.cur = -1; S.commAvail = null; S.comm = null;
    applyLook();
    document.title = `${P.en} · Shnayim Mikra`;
    document.body.classList.add('is-mikra');
    hideMsg();
    render();
    await waitFonts();
    if (token !== S.loadToken) return;
    layout();
    S.page = Math.min(S.pages - 1, Math.floor((at || 0) * S.pages + 0.0001));
    show(false);
    S.loading = false;
    // Save the rest of the week for offline in the background.
    P.aliyot.forEach((a, d) => { if (d !== day) setTimeout(() => buildMikraData(a).catch(() => {}), 1500 + d * 400); });
  }

  // Options shared by the planner page and the reader menu.
  function shnOptionsEl(after) {
    const O = SET.shn;
    const seg = (label, key, items) => {
      const g = h('div', { class: 'seg-group' });
      items.forEach(([v, t]) => g.append(h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(O[key] === v), onclick: () => { O[key] = v; applySettings(); after(key); } }, t)));
      return h('div', { class: 'opt' }, h('span', { class: 'lbl' }, label), g);
    };
    const sel = (label, key, items) => {
      const s = h('select', { 'aria-label': label }, items.map(([v, t]) => h('option', { value: v }, t)));
      s.value = O[key];
      s.onchange = () => { O[key] = s.value; applySettings(); after(key); };
      return h('div', { class: 'opt' }, h('label', { class: 'lbl' }, label), s);
    };
    const setGroup = (label, key, items) => h('div', { class: 'opt' }, h('span', { class: 'lbl' }, label),
      h('div', { class: 'seg-group' }, items.map(([v, t]) =>
        h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(SET[key] === v), onclick: () => { SET[key] = v; applySettings(); after('font'); } }, t))));
    const rashiFont = h('div', { class: 'mk-rashi-opts' },
      setGroup('Rashi font', 'commFont', [['classic', 'Classic'], ['modern', 'Modern'], ['same', 'Regular']]),
      setGroup('Rashi size', 'commSize', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]),
      setGroup('Vowels in Rashi', 'commVowels', [['off', 'Off'], ['on', 'On']]));
    return h('div', { class: 'opts mk-opts' },
      seg('Parsha', 'week', [['this', 'This week'], ['last', 'Last week']]),
      seg('Location', 'loc', [['auto', 'Auto'], ['diaspora', "Chutz La'aretz"], ['israel', 'Eretz Yisrael']]),
      sel('Text format', 'fmt', [['side', 'Chumash | Rashi (or Targum)'], ['targum', 'Chumash and Targum'], ['targum-rashi', 'Chumash, Targum and Rashi'], ['separate', 'Chumash, then Targum']]),
      O.fmt === 'side' ? sel('Left column', 'left', [['rashi-onk', 'Rashi, or Targum if none'], ['onk', 'Targum Onkelos'], ['rashi', 'Rashi'], ['both', 'Targum and Rashi']]) : null,
      seg('Read each pasuk', 'twice', [[false, 'Once'], [true, 'Twice']]),
      O.fmt !== 'targum' && O.fmt !== 'separate' ? rashiFont : null);
  }

  // ---- The week planner page
  async function renderShnayim() {
    const tok = ++viewToken;
    setMode('lib');
    document.title = 'Shnayim Mikra · Sefer Reader';
    const body = h('div', null, loadingEl("Finding this week's parsha…"));
    setLib(masthead(), crumbs([], 'Shnayim Mikra'), body, foot());
    window.scrollTo(0, 0);
    let P;
    try { P = await getParsha(); }
    catch (e) { if (tok === viewToken) body.replaceChildren(errorEl(e, renderShnayim)); return; }
    if (tok !== viewToken) return;
    if (!P) { body.replaceChildren(h('p', { class: 'res-status' }, "Sefaria didn't list a parsha for this week.")); return; }
    const today = new Date().getDay(), done = doneArr(P.key);
    const days = h('div', { class: 'mk-days' }, P.aliyot.map((a, d) => h('a', { class: 'mk-day' + (d === today && SET.shn.week === 'this' ? ' today' : '') + (done[d] ? ' done' : ''), href: refHash(mkRef(P.key, d)) },
      h('span', { class: 'd-he', lang: 'he' }, dayLabel(d)), h('span', { class: 'd-al', lang: 'he' }, ALIYAH_HE[d] || ''),
      h('span', { class: 'd-rng' }, rangeLabel(a)), h('span', { class: 'd-ck', 'aria-hidden': 'true' }, done[d] ? '✓' : ''))));
    const status = h('span', { class: 'off-status' });
    const dl = h('button', { class: 'btn' }, 'Save the week for offline');
    dl.onclick = async () => {
      dl.disabled = true; let n = 0;
      status.textContent = `Saving 0 of ${P.aliyot.length}…`;
      for (const a of P.aliyot) { try { await buildMikraData(a); } catch {} status.textContent = `Saving ${++n} of ${P.aliyot.length}…`; }
      status.textContent = '✓ The week is saved for offline reading'; dl.disabled = false;
    };
    const lastPos = SET.shn.last, start = lastPos && lastPos.key === P.key ? Math.min(lastPos.day, P.aliyot.length - 1) : 0;
    body.replaceChildren(
      h('div', { class: 'page-head', style: '--c:#3f6fa3' },
        h('div', { class: 'names' }, h('h1', null, 'Shnayim Mikra'), h('span', { class: 'he-name', lang: 'he' }, 'שניים מקרא')),
        h('p', { class: 'desc' }, h('span', { lang: 'he', dir: 'rtl', class: 'mk-parsha' }, `פרשת ${P.he || P.en}`), ` · ${P.en} · ${P.ref}`),
        P.approx ? h('p', { class: 'meta' }, "Sefaria didn't list the aliyot, so the parsha is divided into seven equal parts.") : null,
        h('div', { class: 'actions' },
          h('a', { class: 'btn primary', href: refHash(mkRef(P.key, start)) }, start ? 'Continue ' : 'Read ', h('span', { lang: 'he', dir: 'rtl' }, dayLabel(start))),
          h('a', { class: 'btn', href: '#/dvar' }, "Quick d'var Torah"), dl, status)),
      h('section', { class: 'lib-section' }, h('h2', null, 'The week'), days),
      P.extra && P.extra.length ? h('section', { class: 'lib-section' }, h('h2', null, 'Also read this Shabbat'),
        h('p', { class: 'help' }, "Sefaria lists a special maftir this week. It isn't part of the seven daily portions above."),
        h('div', { class: 'actions' }, P.extra.map(r => h('a', { class: 'btn', href: refHash(r) }, 'Special maftir: ', (parseRange(r) || {}).book || '', ' ', rangeLabel(r))))) : null,
      h('section', { class: 'lib-section' }, h('h2', null, 'Options'), shnOptionsEl(k => { if (k === 'font') return; renderShnayim(); })));
  }

  // ---- Reader menu panel
  function renderMikraMenu() {
    const M = S.data && S.data.mikra;
    if (!M) return;
    const done = doneArr(M.key);
    $('mk-days').replaceChildren(...M.parsha.aliyot.map((a, d) =>
      h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(d === M.day), onclick: () => { closeMenu(); location.hash = refHash(mkRef(M.key, d)); } },
        h('span', { class: 'ch-he', lang: 'he' }, dayLabel(d)), h('span', { class: 'ch-n' }, done[d] ? '✓' : ''))));
    $('mk-opts').replaceChildren(shnOptionsEl(async k => {
      if (k === 'week' || k === 'loc') {
        try { const P = await getParsha(); closeMenu(); location.hash = refHash(mkRef(P.key, Math.min(M.day, P.aliyot.length - 1))); }
        catch { toast("Couldn't load that parsha."); }
      } else { rerender(); renderMikraMenu(); }
    }));
    $('mk-done').textContent = done[M.day] ? 'Done ✓ (undo)' : 'Mark day done';
    $('mk-only').checked = !!SET.shn.only;
  }
  // Previous / next day. Hebrew direction: the next day is on the left, like turning a page.
  function updateMkNav() {
    const M = S.data && S.data.mikra;
    if (!M) return;
    const p = $('mk-prev'), n = $('mk-next');
    p.hidden = M.day <= 0; n.hidden = M.day >= M.parsha.aliyot.length - 1;
    p.textContent = `${dayLabel(M.day - 1)} →`;
    n.textContent = `← ${dayLabel(M.day + 1)}`;
  }
  const goDay = delta => { const M = S.data && S.data.mikra; if (M) location.hash = refHash(mkRef(M.key, M.day + delta)); };
  $('mk-prev').onclick = () => goDay(-1);
  $('mk-next').onclick = () => goDay(1);
  // Quick toggle: just the Chumash, or Chumash with Rashi / Targum.
  function updateQuick() {
    const b = $('mk-quick');
    b.textContent = SET.shn.only ? 'הצג פירוש' : 'חומש בלבד';
    b.setAttribute('aria-pressed', String(!!SET.shn.only));
    b.title = SET.shn.only ? 'Show Rashi / Targum again (C)' : 'Show only the Chumash (C)';
  }
  function toggleOnly() {
    SET.shn.only = !SET.shn.only;
    applySettings(); rerender(); updateQuick();
    if (!$('menu').hidden) renderMikraMenu();
  }
  $('mk-quick').onclick = toggleOnly;
  $('mk-only').onchange = toggleOnly;
  $('mk-done').onclick = () => { const M = S.data.mikra; setDone(M.key, M.day, !doneArr(M.key)[M.day]); renderMikraMenu(); };
  $('mk-smaller').onclick = () => { V().size = Math.max(14, V().size - 2); applySettings(); relayout(); };
  $('mk-bigger').onclick = () => { V().size = Math.min(56, V().size + 2); applySettings(); relayout(); };

  // ================= Quick d'var Torah =================
  // One popular source on the week's parsha for each day (not Rashi, not the Torah text itself).
  // Sefaria ranks the sources on each parsha's topic page: editors curate a handful with a title and
  // blurb, and the rest are ordered by how often they are referenced (a PageRank-style score).
  const PARSHIYOT = [['parashat-bereshit','Genesis 1:1-6:8'],['parashat-noach','Genesis 6:9-11:32'],['parashat-lech-lecha','Genesis 12:1-17:27'],['parashat-vayera','Genesis 18:1-22:24'],['parashat-chayei-sarah','Genesis 23:1-25:18'],['parashat-toldot','Genesis 25:19-28:9'],['parashat-vayetzei','Genesis 28:10-32:3'],['parashat-vayishlach','Genesis 32:4-36:43'],['parashat-vayeshev','Genesis 37:1-40:23'],['parashat-miketz','Genesis 41:1-44:17'],['parashat-vayigash','Genesis 44:18-47:27'],['parashat-vayechi','Genesis 47:28-50:26'],['parashat-shemot','Exodus 1:1-6:1'],['parashat-vaera','Exodus 6:2-9:35'],['parashat-bo','Exodus 10:1-13:16'],['parashat-beshalach','Exodus 13:17-17:16'],['parashat-yitro','Exodus 18:1-20:23'],['parashat-mishpatim','Exodus 21:1-24:18'],['parashat-terumah','Exodus 25:1-27:19'],['parashat-tetzaveh','Exodus 27:20-30:10'],['parashat-ki-tisa','Exodus 30:11-34:35'],['parashat-vayakhel','Exodus 35:1-38:20'],['parashat-pekudei','Exodus 38:21-40:38'],['parashat-vayikra','Leviticus 1:1-5:26'],['parashat-tzav','Leviticus 6:1-8:36'],['parashat-shemini','Leviticus 9:1-11:47'],['parashat-tazria','Leviticus 12:1-13:59'],['parashat-metzora','Leviticus 14:1-15:33'],['parashat-achrei-mot','Leviticus 16:1-18:30'],['parashat-kedoshim','Leviticus 19:1-20:27'],['parashat-emor','Leviticus 21:1-24:23'],['parashat-behar','Leviticus 25:1-26:2'],['parashat-bechukotai','Leviticus 26:3-27:34'],['parashat-bamidbar','Numbers 1:1-4:20'],['parashat-naso','Numbers 4:21-7:89'],['parashat-behaalotcha','Numbers 8:1-12:16'],['parashat-shelach','Numbers 13:1-15:41'],['parashat-korach','Numbers 16:1-18:32'],['parashat-chukat','Numbers 19:1-22:1'],['parashat-balak','Numbers 22:2-25:9'],['parashat-pinchas','Numbers 25:10-30:1'],['parashat-matot','Numbers 30:2-32:42'],['parashat-masei','Numbers 33:1-36:13'],['parashat-devarim','Deuteronomy 1:1-3:22'],['parashat-vaetchanan','Deuteronomy 3:23-7:11'],['parashat-eikev','Deuteronomy 7:12-11:25'],['parashat-reeh','Deuteronomy 11:26-16:17'],['parashat-shoftim','Deuteronomy 16:18-21:9'],['parashat-ki-teitzei','Deuteronomy 21:10-25:19'],['parashat-ki-tavo','Deuteronomy 26:1-29:8'],['parashat-nitzavim','Deuteronomy 29:9-30:20'],['parashat-vayeilech','Deuteronomy 31:1-30'],['parashat-haazinu','Deuteronomy 32:1-52'],['parashat-vzot-haberachah','Deuteronomy 33:1-34:12']];
  const CHUMASH = new Set(['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy']);
  const vAt = (c, v) => c * 1000 + v;
  function parshaTopics(ref) {
    const R = parseRange(ref);
    if (!R) return [];
    return PARSHIYOT.filter(([, r]) => {
      const X = parseRange(r);
      return X && X.book === R.book && vAt(X.c1, X.v1) >= vAt(R.c1, R.v1) && vAt(X.c1, X.v1) <= vAt(R.c2, R.v2);
    }).map(x => x[0]);
  }
  const getTopic = slug => once('topic:' + slug, () => getJSON(`${API}/topics/${slug}?with_refs=1`));
  const getDvar = P => once('dvar:' + P.ref, async () => {
    const slugs = parshaTopics(P.ref);
    if (!slugs.length) return [];
    const tops = await Promise.all(slugs.map(getTopic));
    const hafBook = P.haf ? (P.haf.match(/^(.+?) \d/) || [])[1] : null;
    const seen = new Set(), out = [];
    tops.forEach(t => (t.refs || []).forEach(r => {
      if (r.is_sheet || !r.ref || seen.has(r.ref)) return;
      const title = (r.ref.match(/^(.+?)[ ,]+\d/) || [, r.ref])[1];
      if (CHUMASH.has(title) || /^Rashi on /i.test(title) || title === hafBook) return;
      seen.add(r.ref);
      const o = r.order || {}, d = (r.descriptions && r.descriptions.en) || {};
      out.push({ ref: r.ref, title: d.title || '', blurb: d.prompt || '', curated: !!d.title, cur: (o.curatedPrimacy && o.curatedPrimacy.en) || 0, pr: o.pr || 0, tfidf: o.tfidf || 0 });
    }));
    out.sort((a, b) => (b.curated - a.curated) || (b.cur - a.cur) || (b.pr - a.pr) || (b.tfidf - a.tfidf));
    return out;
  });

  // ---- Filters. Type comes from Sefaria's index for the source (its category and era); length is
  // measured from the text (Hebrew words, or English words / 2.4 when there is no Hebrew).
  const DV_TYPES = [['all', 'All'], ['midrash', 'Midrash'], ['rishonim', 'Rishonim'], ['acharonim', 'Acharonim'], ['other', 'Talmud, Zohar & more']];
  const DV_LENS = [['any', 'Any length'], ['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']];
  const DV_TYPE_LABEL = { midrash: 'Midrash', rishonim: 'Rishonim', acharonim: 'Acharonim', other: 'Talmud, Zohar & more' };
  function classifyIdx(idx) {
    const cats = idx.categories || [], c0 = cats[0], era = idx.era || '';
    if (c0 === 'Midrash') return 'midrash';
    if (['Talmud', 'Mishnah', 'Tosefta', 'Kabbalah', 'Second Temple', 'Reference', 'Liturgy'].includes(c0) || cats.includes('Targum')) return 'other';
    if (era === 'RI' || cats.some(c => /^Rishonim/.test(c))) return 'rishonim';
    if (era === 'AH' || cats.some(c => /^Acharonim/.test(c))) return 'acharonim';
    return 'other';
  }
  // "Midrash Tanchuma, Vayetzei 8:3-4" -> ["Midrash Tanchuma, Vayetzei", "Midrash Tanchuma"]
  function baseTitles(ref) {
    let t = (String(ref).match(/^(.+?)[ ,]+\d/) || [, ref])[1];
    const out = [t];
    while (t.includes(',')) { t = t.slice(0, t.lastIndexOf(',')).trim(); out.push(t); }
    return out;
  }
  const dvType = c => once('dvt:' + c.ref, async () => {
    for (const t of baseTitles(c.ref)) {
      try { const idx = await getIndex(t); if (idx && idx.categories) return classifyIdx(idx); } catch { /* try the shorter title */ }
    }
    return 'other';
  });
  const wc = arr => (arr || []).join(' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const lenBucket = w => (w <= 60 ? 'short' : w <= 200 ? 'medium' : 'long');
  const dvLen = c => once('dvl:' + c.ref, async () => {
    const d = await getText(c.ref);
    const w = wc(d.he) || Math.round(wc(d.en) / 2.4);
    return { words: w, len: lenBucket(w) };
  });
  // Walk the ranked list, checking a few sources at a time, until there are `need` matches.
  async function dvarMatches(list, type, len, need, progress) {
    const out = [], BATCH = 6;
    for (let i = 0; i < list.length && out.length < need; i += BATCH) {
      const batch = list.slice(i, i + BATCH);
      const metas = await Promise.all(batch.map(async c => ({
        type: type !== 'all' ? await dvType(c).catch(() => 'other') : null,
        ...(len !== 'any' ? (await dvLen(c).catch(() => null)) || { len: null } : {}),
      })));
      batch.forEach((c, k) => {
        const m = metas[k];
        if ((type === 'all' || m.type === type) && (len === 'any' || m.len === len)) out.push({ ...c, ...m });
      });
      if (progress) progress(Math.min(i + BATCH, list.length), list.length);
    }
    return out;
  }

  async function renderDvar(params) {
    const tok = ++viewToken;
    setMode('lib');
    document.title = "Quick d'var Torah · Sefer Reader";
    const body = h('div', null, loadingEl("Finding this week's sources…"));
    setLib(masthead(), crumbs([], "Quick d'var Torah"), body, foot());
    window.scrollTo(0, 0);
    let P, list;
    try { P = await getParsha(); list = P ? await getDvar(P) : []; }
    catch (e) { if (tok === viewToken) body.replaceChildren(errorEl(e, () => renderDvar(params))); return; }
    if (tok !== viewToken) return;
    if (!P || !list.length) { body.replaceChildren(h('p', { class: 'res-status' }, "Sefaria doesn't list any popular sources for this parsha.")); return; }
    const F = SET.dvar, n0 = params.get('n');
    const n = n0 != null && /^\d+$/.test(n0) ? Number(n0) : new Date().getDay();
    const setF = (k, v) => { SET.dvar[k] = v; writeJSON(KEY_SET, SET); try { history.replaceState(null, '', '#/dvar'); } catch {} renderDvar(new URLSearchParams()); };
    const group = (label, key, items, hints) => h('div', { class: 'dv-filter' }, h('span', { class: 'lbl' }, label),
      h('div', { class: 'chips-row' }, items.map(([v, t]) => h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(F[key] === v), title: (hints && hints[v]) || null, onclick: () => setF(key, v) }, t))));
    const status = h('p', { class: 'res-status' });
    const result = h('div', null);
    body.replaceChildren(
      h('div', { class: 'page-head', style: '--c:#7a5aa8' },
        h('div', { class: 'names' }, h('h1', null, "Quick d'var Torah"), h('span', { class: 'he-name', lang: 'he' }, 'דבר תורה קצר')),
        h('p', { class: 'desc' }, h('span', { lang: 'he', dir: 'rtl', class: 'mk-parsha' }, `פרשת ${P.he || P.en}`), ` · ${P.en}`),
        h('p', { class: 'meta' }, "A popular source on this week's parsha, not Rashi. Sefaria's editors pick a few for each parsha; the rest are ranked by how often other sources refer to them.")),
      group('Type', 'type', DV_TYPES),
      group('Length', 'len', DV_LENS, { short: 'Up to about 60 words: under a minute', medium: 'About 60 to 200 words', long: 'More than 200 words' }),
      status, result);
    let matches;
    try {
      matches = await dvarMatches(list, F.type, F.len, Math.max(n + 2, 8), (i, total) => { if (tok === viewToken && (F.type !== 'all' || F.len !== 'any')) status.textContent = `Checking sources… ${i} of ${total}`; });
    } catch (e) { if (tok === viewToken) { status.textContent = ''; result.replaceChildren(errorEl(e, () => renderDvar(params))); } return; }
    if (tok !== viewToken) return;
    status.textContent = '';
    if (!matches.length) {
      // Say what IS available, using what was just checked.
      let hint = '';
      if (F.type !== 'all' && F.len !== 'any') {
        const metas = await Promise.all(list.map(async c => ({ type: await dvType(c).catch(() => 'other'), len: ((await dvLen(c).catch(() => null)) || {}).len })));
        if (tok !== viewToken) return;
        const order = ['short', 'medium', 'long'];
        const lens = order.filter(l => metas.some(m => m.type === F.type && m.len === l));
        const types = DV_TYPES.slice(1).filter(([v]) => metas.some(m => m.type === v && m.len === F.len)).map(([, t]) => t);
        hint = ` ${DV_TYPE_LABEL[F.type]} sources on this parsha are ${lens.length ? lens.join(' or ') : 'not available'}.` + (types.length ? ` ${F.len[0].toUpperCase() + F.len.slice(1)} ones are: ${types.join(', ')}.` : '');
      }
      result.replaceChildren(h('p', { class: 'res-status' }, 'No sources on this parsha match those choices.' + hint));
      return;
    }
    const idx = n % matches.length, pick = matches[idx];
    const go = i => { location.hash = '#/dvar?n=' + (((i % matches.length) + matches.length) % matches.length); };
    const days = h('div', { class: 'chips-row' }, DAY_LET.map((d, i) => i >= matches.length ? null :
      h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(i === idx), onclick: () => go(i) }, h('span', { class: 'ch-he', lang: 'he' }, i === 6 ? 'שבת' : 'יום ' + d))));
    const badges = h('div', { class: 'dv-badges' }, pick.curated ? h('span', { class: 'dv-badge' }, "Editor's pick") : h('span', { class: 'dv-badge soft' }, 'Widely referenced'));
    const addBadge = (t, soft = true) => badges.append(h('span', { class: 'dv-badge' + (soft ? ' soft' : '') }, t));
    dvType(pick).then(tp => { if (tok === viewToken) addBadge(DV_TYPE_LABEL[tp]); }).catch(() => {});
    const text = h('div', { class: 'dv-text' }, loadingEl('Loading the source…'));
    result.replaceChildren(
      days,
      h('article', { class: 'dv-card' }, badges,
        h('h2', { class: 'dv-title' }, pick.title || pick.ref),
        pick.blurb ? h('p', { class: 'dv-blurb' }, pick.blurb) : null,
        h('p', { class: 'dv-src' }, h('span', { class: 'dv-ref' }, pick.ref)),
        text,
        h('div', { class: 'actions' },
          h('a', { class: 'btn primary', href: refHash(pick.ref) }, 'Read in the reader'),
          h('button', { class: 'btn', onclick: () => go(idx + 1) }, 'Another source'),
          h('a', { class: 'btn', href: sefariaUrl(pick.ref), target: '_blank', rel: 'noopener' }, 'Open on Sefaria'))),
      h('section', { class: 'lib-section' }, h('h2', null, 'More sources on this parsha'),
        h('div', { class: 'list' }, matches.map((it, i) => i === idx ? null :
          h('a', { class: 'item', href: '#/dvar?n=' + i },
            h('span', { class: 'item-en' }, it.title || it.ref),
            h('span', { class: 'item-he' }, [it.curated ? "editor's pick" : '', it.type && it.type !== 'all' ? DV_TYPE_LABEL[it.type] : '', it.words ? `~${it.words} words` : ''].filter(Boolean).join(' · ')),
            h('span', { class: 'item-desc' }, it.title ? it.ref : ''))))));
    // The source text (the first part; the reader has the rest)
    try {
      const d = await getText(pick.ref);
      if (tok !== viewToken) return;
      const he = d.he, en = d.en, len = Math.max(he.length, en.length), LIM = 8, paras = [];
      const w = wc(he) || Math.round(wc(en) / 2.4);
      addBadge(`~${w} words · ${w <= 60 ? 'short' : w <= 200 ? 'medium' : 'long'}`);
      for (let i = 0; i < len; i++) {
        if (!he[i] && !en[i]) continue;
        paras.push(h('div', { class: 'dv-seg' },
          he[i] ? h('p', { class: 'he', dir: 'rtl', lang: 'he' }, clean(prepComm(he[i]))) : null,
          en[i] ? h('p', { class: 'en', lang: 'en' }, clean(en[i])) : null));
      }
      const kids = paras.slice(0, LIM), rest = paras.slice(LIM);
      if (rest.length) {
        rest.forEach(r => { r.hidden = true; kids.push(r); });
        const more = h('button', { class: 'btn', onclick: () => { rest.forEach(r => { r.hidden = false; }); more.remove(); } }, `Show the rest (${rest.length} more)`);
        kids.push(more);
      }
      text.replaceChildren(...(kids.length ? kids : [h('p', { class: 'res-status' }, 'This source has no text on Sefaria.')]));
    } catch (e) {
      if (tok === viewToken) text.replaceChildren(errorEl(e, () => renderDvar(params)));
    }
  }

  // ================= Router =================
  function route() {
    closeMenu();
    const raw = location.hash.slice(1);
    let hsh;
    try { hsh = decodeURIComponent(raw); } catch { hsh = raw; }
    if (!hsh || hsh === '/') return renderHome();
    if (hsh === '/shnayim') return renderShnayim();
    if (/^\/dvar(\?|$)/.test(raw)) return renderDvar(new URLSearchParams(raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : ''));
    if (/^\/s(\?|$)/.test(raw)) return renderSearch(new URLSearchParams(raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : ''));
    if (hsh.startsWith('/c/')) return renderCategory(raw.slice(3).split('/').map(p => { try { return decodeURIComponent(p); } catch { return p; } }));
    if (hsh.startsWith('/b/')) return renderBook(hsh.slice(3));
    const ref = hsh.replace(/_/g, ' ').trim();
    if (S.data && S.ref === ref && !S.loading) { setMode('reader'); document.body.classList.toggle('is-mikra', !!S.data.mikra); applyLook(); hideMsg(); relayout(); return; }
    const hst = HIST.find(x => x.ref === ref);
    openRef(ref, hst ? hst.frac : 0);
  }
  window.addEventListener('hashchange', route);

  applySettings();
  // Sharing a Sefaria link to the installed app arrives as ?url=… / ?text=…
  (() => {
    const p = new URLSearchParams(location.search);
    const t = ['url', 'text', 'title'].map(k => p.get(k)).filter(Boolean).join(' ');
    if (!t) return;
    const u = parseSefariaUrl(t);
    const hash = u && !u.error ? (u.book ? bookHash(u.book) : refHash(u.ref)) : '#/';
    try { history.replaceState(null, '', location.pathname + hash); } catch {}
    if (!u || u.error) setTimeout(() => toast("That link isn't a Sefaria text."), 800);
  })();
  route();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { if (!reader.hidden && S.data && !S.loading) relayoutAfterFonts(); });
  window.addEventListener('online', () => { if (!libEl.hidden) route(); });
  window.addEventListener('offline', () => { if (!libEl.hidden) route(); });
})();
