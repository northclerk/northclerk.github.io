/* Creator Desk interface. Everything stays in this browser: the page's own rules (CSP) block network calls. */
(function () {
  'use strict';
  var C = window.Core, DAY = 86400000, KEY = 'creator-desk-v1', PRICE = 29;
  var MAIL = 'michaelwichmann9+hello@gmail.com', PAY = 'https://www.paypal.com/ncp/payment/8VTE27SP6WHTS', /* PayPal page: the price is set there too */
    PAY_ON = true; /* false = order by email */

  /* ---------- state ---------- */
  /* Several copies can be open at once (two tabs, or the sample on the sales page), so every save carries a
     number. A copy that is behind loads the newer data instead of writing over it. The key is stored apart. */
  var REV = 'creator-desk-rev', KEYK = 'creator-desk-key', blank = C.blank;
  /* ---------- how long a partner's click counts ---------- */
  /* A partner's code sits in this browser. REF_DAYS is how long one click counts for; 0 = for ever.
     The date of the click is kept for each code separately, so clicking another partner's link later
     cannot extend an earlier partner's window, and clicking the same one again starts it afresh.
     REF_FROM is the day this went live: a code stored before that, or carried in from a backup, has no
     date of its own and is counted from that day, never from whenever the browser is next opened.
     If the code this browser saved has run out but a newer partner's click has not, the newer one counts. */
  var REF_DAYS = 90, REF_FROM = 1798070400000 /* 2026-12-24 */, REFK = 'creator-desk-ref', REFAT = 'creator-desk-ref-at';
  function refDates() { var m = null; try { m = JSON.parse(localStorage.getItem(REFAT) || '{}'); } catch (e) { /* private mode, or damaged */ } return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
  function refSeen(code) { var m = refDates(); m[code] = Date.now(); var o = {}; Object.keys(m).filter(function (k) { return typeof m[k] === 'number' && isFinite(m[k]); }).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 5).forEach(function (k) { o[k] = m[k]; }); try { localStorage.setItem(REFK, code); localStorage.setItem(REFAT, JSON.stringify(o)); } catch (e) { /* private mode */ } }
  function refLive(code, m) { if (!code) return ''; if (!REF_DAYS) return code; var at = typeof m[code] === 'number' && isFinite(m[code]) ? m[code] : REF_FROM; return Date.now() - at > REF_DAYS * DAY ? '' : code; }
  function refNow(saved) {
    var m = refDates(), here = '';
    try { here = localStorage.getItem(REFK) || ''; } catch (e) { /* private mode */ }
    /* the newest click wins: this key is rewritten on every partner link click; the saved copy only fills in */
    return refLive(here, m) || refLive(saved, m);
  }
  var S = blank(), licence = null, demo = false, real = null, tab = 'start', cache = null, storageOK = true, rev = '', undo = null;
  function get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function read() {
    var raw = get(KEY), c = { state: blank(), bad: 0 };
    if (raw) {
      try { c = C.clean(JSON.parse(raw)); } catch (e) { c.bad = 1; }
      if (c.bad) try { localStorage.setItem(KEY + '-damaged', raw); } catch (e) { /* nothing more to do */ }
    }
    if (c.bad) damaged = true;
    c.state.key = get(KEYK); c.state.ref = c.state.ref || get('creator-desk-ref'); rev = get(REV);
    return c.state;
  }
  var damaged = false;
  /* a partner may share a link straight to the app */
  try { var pr = new URLSearchParams(location.search).get('ref'); if (pr && /^[A-Za-z0-9-]{2,24}$/.test(pr)) refSeen(pr.toUpperCase()); } catch (e) { /* private mode */ }
  S = read();
  try { localStorage.setItem('creator-desk-test', '1'); localStorage.removeItem('creator-desk-test'); } catch (e) { storageOK = false; }
  function mine() { return demo ? real : S; }
  /* true when newer data was loaded from another open copy */
  function sync() {
    if (!storageOK) return false; /* nothing is being stored, so what is on screen is the only copy */
    if (get(REV) === rev && get(KEYK) === mine().key) return false;
    var fresh = read(); undo = null; cache = null;
    if (demo) real = fresh; else S = fresh;
    return true;
  }
  function save() {
    cache = null;
    if (demo) return true;
    if (storageOK && get(REV) !== rev) { sync(); render(); toast('Creator Desk was changed in another tab, so that newer copy was loaded. Please make your last change again.'); return false; }
    var was = storageOK;
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.assign({}, S, { key: '' })));
      var r = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem(REV, r); rev = r; storageOK = true;
      if (navigator.storage && navigator.storage.persist && !save.asked) { save.asked = true; navigator.storage.persist().catch(function () { /* optional */ }); }
    } catch (e) { storageOK = false; }
    if (was !== storageOK) banner();
    return storageOK;
  }
  var UNSAVED = ' It is not saved: your browser refused. Download a backup before you close the page.';
  function told(ok, m) { toast(ok ? m : m + UNSAVED); }
  window.addEventListener('storage', function (e) { if (e.key !== null && e.key !== REV && e.key !== KEYK) return; if (sync()) C.checkKey(mine().key).then(function (o) { licence = o; if (!demo) render(); }); });
  function data() { if (!cache) { var s = C.score(S.posts); cache = { s: s, f: C.findings(s) }; } return cache; }
  function open() { return demo || !!licence; }

  /* ---------- tiny DOM helper; text is always text, never HTML ---------- */
  function h(tag, a) {
    var el = document.createElement(tag), i;
    if (a) Object.keys(a).forEach(function (k) {
      var v = a[k];
      if (v === null || v === undefined || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value' || k === 'checked' || k === 'selected') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (i = 2; i < arguments.length; i++) put(el, arguments[i]);
    return el;
  }
  function put(el, c) { if (c === null || c === undefined || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { put(el, x); }); else el.appendChild(c.nodeType ? c : document.createTextNode(String(c))); }
  var $ = function (id) { return document.getElementById(id); };
  var tt; function toast(m) { var t = $('toast'); t.textContent = m; t.className = 'on'; clearTimeout(tt); tt = setTimeout(function () { t.className = ''; }, Math.max(4200, m.length * 70)); }
  function btn(label, fn, cls, more) { return h('button', Object.assign({ type: 'button', class: 'btn ' + (cls || ''), onclick: fn }, more || {}), label); }
  var uid = 0;
  function field(label, input, hint) { input.id = input.id || 'f' + (++uid); return h('div', { class: 'field' }, h('label', { for: input.id }, label), input, hint ? h('p', { class: 'hint' }, hint) : null); }
  function text(o, k, ph, type) { return h('input', { type: type || 'text', value: o[k] || '', placeholder: ph, oninput: function () { o[k] = this.value; save(); } }); }
  function num(o, k, min, after) { return h('input', { type: 'number', min: min, step: 'any', inputmode: 'decimal', value: String(o[k]), onchange: function () { var v = Number(this.value); if (!(v >= min)) { v = o[k]; this.value = v; } o[k] = v; save(); if (after) after(); } }); }
  function pick(list, val, fn) { return h('select', { onchange: function () { fn(this.value); } }, list.map(function (x) { var v = Array.isArray(x) ? x : [x, x]; return h('option', { value: v[0], selected: String(v[0]) === String(val) }, v[1]); })); }
  function download(name, body, type) { var u = URL.createObjectURL(new Blob([body], { type: type })), a = h('a', { href: u, download: name }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); }
  async function copy(t, what) {
    try { await navigator.clipboard.writeText(t); toast(what + ' copied.'); }
    catch (e) { var x = h('textarea', { class: 'offscreen' }); x.value = t; document.body.appendChild(x); x.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e2) { /* fall through */ } x.remove(); toast(ok ? what + ' copied.' : 'Copy was blocked. Select the text and copy it by hand.'); }
  }
  var fmtDate = function (t, y) { return new Date(t).toLocaleDateString('en-US', y ? { month: 'short', day: 'numeric', year: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' }); };
  var iso = function (t) { var d = new Date(t); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  var fromIso = function (s, keep) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) return null; var k = keep ? new Date(keep) : null; return new Date(+m[1], m[2] - 1, +m[3], k ? k.getHours() : 0, k ? k.getMinutes() : 0).getTime(); };
  var X = function (m) { return m >= 10 ? Math.round(m) + 'x' : m.toFixed(1) + 'x'; };
  function mult(m) { return m === null ? h('span', { class: 'mult none', title: 'Too new, or too few posts around it to compare' }, '–') : h('span', { class: 'mult ' + (m >= 1.5 ? 'hi' : m < 0.67 ? 'lo' : 'mid') }, X(m)); }

  /* ---------- frame ---------- */
  var TABS = [['start', 'Your posts'], ['works', 'What works'], ['plan', 'Plan'], ['pitch', 'Get paid'], ['deals', 'Deals']];
  function go(t, focus) { tab = t; if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t); render(); window.scrollTo(0, 0); if (focus !== false) $('main').focus({ preventScroll: true }); }
  function render() {
    var nav = $('tabs'); nav.textContent = '';
    TABS.forEach(function (t) { nav.appendChild(h('button', { type: 'button', 'aria-current': t[0] === tab ? 'page' : null, onclick: function () { go(t[0]); } }, t[1])); });
    var l = $('licence'); l.textContent = '';
    put(l, licence ? h('button', { type: 'button', class: 'chip own', onclick: function () { go('settings'); } }, 'Owner: ' + licence.n) : btn('Buy once, $' + PRICE, function () { go('buy'); }, 'small primary'));
    banner();
    var m = $('main'); m.textContent = '';
    ({ start: vStart, works: vWorks, plan: vPlan, pitch: vPitch, deals: vDeals, buy: vBuy, settings: vSettings }[tab] || vStart)(m);
  }
  function banner() {
    var b = $('banner'); b.textContent = '';
    if (!storageOK && !demo) b.appendChild(h('div', { class: 'demo warn', role: 'alert' }, h('span', null, h('b', null, 'Your browser is not saving your work.'), ' Private browsing, blocked site data or a full disk can cause this. Download a backup before you close the page.'), btn('Download a backup', backup, 'small')));
    if (demo) b.appendChild(h('div', { class: 'demo' }, h('span', null, h('b', null, 'Made-up sample channel.'), ' Every feature is switched on so you can look around.'), btn('Use my own posts', leaveDemo, 'small')));
  }
  function head(m, title, sub) { m.appendChild(h('div', { class: 'head' }, h('h1', null, title), sub ? h('p', null, sub) : null)); }
  function lock(m, what) {
    m.appendChild(h('div', { class: 'lock' }, h('h2', null, what), h('p', null, 'This part comes with the $' + PRICE + ' version. You pay once and keep it. You can try it now on the sample channel.'), h('div', { class: 'row' }, btn('Buy once, $' + PRICE, function () { go('buy'); }, 'primary'), btn('Try it on the sample', enterDemo))));
  }
  function empty(m, line) { m.appendChild(h('div', { class: 'empty' }, h('p', null, line), h('div', { class: 'row' }, btn('Add my posts', function () { go('start'); }, 'primary'), demo ? null : btn('Try the sample channel', enterDemo)))); }
  function enterDemo() {
    if (demo) return;
    real = S; demo = true; S = blank(); S.posts = C.sample(Date.now()); fresh();
    S.profile = { channel: 'Tiny Kitchen (sample)', name: 'Sam', niche: 'cooking in a small kitchen', email: 'sam@example.com', followers: 'YouTube 4,200, TikTok 9,800', about: 'Simple bread and pantry cooking from a very small kitchen.' };
    S.plan = C.plan(data().s, data().f, Date.now() + DAY, 8, 2);
    S.deals = [{ id: 'd1', brand: 'Example Pan Co.', stage: 'Pitched', amount: 150, next: Date.now() - DAY, note: 'Sent the skillet idea' }, { id: 'd2', brand: 'Sample Flour Mill', stage: 'Agreed', amount: 220, next: Date.now() + 5 * DAY, note: 'Draft due Friday' }];
    go('works');
  }
  /* nothing worked out for one channel may show up for the other */
  function fresh() { cache = null; undo = null; pf = null; filter = ''; pit = { brand: '', contact: '', why: '', idea: '', price: '' }; }
  function exitDemo() { if (!demo) return; demo = false; S = real || blank(); real = null; fresh(); sync(); }
  function leaveDemo() { exitDemo(); go('start'); }

  /* ---------- 1. posts ---------- */
  function vStart(m) {
    head(m, S.posts.length ? 'Your posts' : 'Start with your own numbers', S.posts.length ? null : 'Add the stats file your platform gives you. It is read on this device and never uploaded.');
    var file = h('input', { type: 'file', accept: '.csv,.zip,.tsv,.txt,text/csv,application/zip', multiple: true, class: 'offscreen', id: 'file', onchange: function () { var picked = Array.from(this.files); this.value = ''; take(picked); } });
    var drop = h('label', { class: 'drop' + (S.posts.length ? ' slim' : ''), for: 'file' }, file, h('b', null, S.posts.length ? 'Add or refresh a stats file' : 'Choose your stats file'), h('span', null, 'or drop it here. CSV, or the ZIP from YouTube.'));
    ['dragenter', 'dragover'].forEach(function (e) { drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.add('over'); }); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (ev) { ev.preventDefault(); drop.classList.remove('over'); take(Array.from(ev.dataTransfer.files)); });
    m.appendChild(drop);
    m.appendChild(h('div', { class: 'row gap' }, btn('Paste a table instead', pasteDialog), S.posts.length || demo ? null : btn('Try the sample channel', enterDemo), S.posts.length ? btn('See what works', function () { go('works'); }, 'primary') : null));
    m.appendChild(h('details', { class: 'help', open: !S.posts.length }, h('summary', null, 'Where do I get my stats file?'),
      h('dl', null,
        h('dt', null, 'YouTube'), h('dd', null, 'On a computer, open YouTube Studio, then Insights (called Analytics until recently), then Advanced mode. Choose a long date range such as Lifetime, and export the current view as CSV. Add the ZIP here as it is. YouTube caps one download at 500 rows.'),
        h('dt', null, 'TikTok'), h('dd', null, 'On a computer (TikTok only offers the download on its website), open TikTok Studio, then Analytics, or go to tiktok.com/analytics. Business accounts use Business Suite, then Analytics. First time? Open Analytics once in the TikTok phone app and tap Turn on (you need at least one public post). Pick a date range of up to 365 days, click Download Data on the right, and choose CSV if it asks. Add the file that lists your posts one by one, not Overview, which holds daily account totals. We have not yet tested TikTok\'s own file, so if it does not load, use a sheet with a title, a date and views for each post.'),
        h('dt', null, 'Instagram and Facebook'), h('dd', null, 'On a computer, open Meta Business Suite, then Insights, then Content, and look for Export data. Pick Instagram or Facebook; if you see Data view, set Data view to Lifetime. Download the CSV. If the export limits the dates, add one file for each period. These buttons may look different on your screen and Meta charges for some exports, so if you do not see Export data, a hand-made sheet with a title, a date and views for each post works too.'),
        h('dt', null, 'Anything else'), h('dd', null, 'Any spreadsheet works if it has a title, a date and a view count for each post. You match the columns on the next screen.')),
      h('p', { class: 'hint' }, 'Platforms move these buttons around. If yours looks different, a hand-made sheet of your last 30 posts works too.')));
    if (S.posts.length && !demo) m.appendChild(h('p', { class: 'hint' }, S.lastBackup ? 'Last backup: ' + fmtDate(S.lastBackup, 1) + '. ' : 'You have not made a backup yet. ', Date.now() - S.lastBackup > 7 * DAY ? 'Your data is only in this browser, and some browsers delete it when you do not visit for a week. ' : '', h('button', { type: 'button', class: 'link', onclick: backup }, 'Download a backup')));
    if (S.posts.length) table(m);
  }
  var sortBy = 'date', filter = '';
  function table(m) {
    var d = data().s, q = filter.toLowerCase(), list = d.filter(function (p) { return !q || p.title.toLowerCase().indexOf(q) >= 0; });
    list.sort(function (a, b) { return sortBy === 'date' ? b.date - a.date : sortBy === 'views' ? b.views - a.views : (b.multiple === null ? -1 : b.multiple) - (a.multiple === null ? -1 : a.multiple); });
    var search = h('input', { type: 'search', placeholder: 'Find a post', value: filter, 'aria-label': 'Find a post', oninput: function () { filter = this.value; var at = this.selectionStart; box.replaceWith(box = build()); this.focus(); this.setSelectionRange(at, at); } });
    var box;
    function build() {
      var q2 = filter.toLowerCase(), L = d.filter(function (p) { return !q2 || p.title.toLowerCase().indexOf(q2) >= 0; });
      L.sort(function (a, b) { return sortBy === 'date' ? b.date - a.date : sortBy === 'views' ? b.views - a.views : (b.multiple === null ? -1 : b.multiple) - (a.multiple === null ? -1 : a.multiple); });
      return h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Post'), h('th', null, 'Where'), h('th', null, 'Date'), h('th', { class: 'n' }, 'Views'), h('th', { class: 'n' }, 'Against normal'), h('th', null, h('span', { class: 'offscreen' }, 'Remove')))),
        h('tbody', null, L.slice(0, 300).map(function (p) { return h('tr', null, h('td', { class: 't' }, p.title), h('td', null, p.format), h('td', { class: 'nw' }, fmtDate(p.date, 1)), h('td', { class: 'n' }, p.views.toLocaleString('en-US')), h('td', { class: 'n' }, mult(p.multiple)), h('td', null, h('button', { type: 'button', class: 'link', 'aria-label': 'Remove ' + p.title, onclick: function () { removePost(p); } }, 'Remove'))); }))), L.length > 300 ? h('p', { class: 'hint' }, 'Showing 300 of ' + L.length + '. Search to find others.') : null);
    }
    box = build();
    m.appendChild(h('div', { class: 'tools' }, h('h2', null, S.posts.length === 1 ? '1 post' : S.posts.length + ' posts'), undo ? btn('Undo: ' + undo.what, undoLast, 'small') : null, search, h('label', { class: 'inline' }, 'Sort by ', pick([['date', 'Newest'], ['multiple', 'Against normal'], ['views', 'Views']], sortBy, function (v) { sortBy = v; box.replaceWith(box = build()); }))));
    m.appendChild(box);
    m.appendChild(h('p', { class: 'hint' }, '“Against normal” compares a post with the typical views of the posts published around it on the same platform. If your file says which posts are Shorts, Reels or photos, each kind is compared with its own kind. 2.0x means twice your normal. Posts under 7 days old are not compared yet.'));
  }
  function removePost(p) {
    if (sync()) { render(); return toast('Your posts were changed in another tab. The newer list is loaded.'); }
    var k = JSON.stringify([p.platform, p.title, p.date, p.views, p.url, p.extId]), before = S.posts, hit = -1;
    before.forEach(function (x, i) { if (hit < 0 && JSON.stringify([x.platform, x.title, x.date, x.views, x.url, x.extId]) === k) hit = i; });
    if (hit < 0) return;
    S.posts = before.filter(function (x, i) { return i !== hit; });
    var ok = save(); undo = { posts: before, what: 'removed post' }; render(); told(ok, 'Post removed. Press Undo to bring it back.');
  }
  function undoLast() {
    if (!undo) return;
    var was = undo;
    if (sync()) { render(); return toast('Your posts were changed in another tab since then, so there is nothing to undo here.'); }
    S.posts = was.posts; var ok = save(); undo = null; render(); told(ok, 'Undone.');
  }
  async function take(files) {
    if (demo) leaveDemo();
    var queue = [], wrong = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      try {
        if (f.size > 60e6) throw new Error('That file is over 60 MB.');
        if (/\.zip$/i.test(f.name)) {
          var z = await C.readZip(await f.arrayBuffer()), best = z.filter(function (x) { return /table data/i.test(x.name); });
          (best.length ? best : z).forEach(function (x) { queue.push({ name: f.name + ' / ' + x.name, text: x.text, asOf: f.lastModified }); });
          if (!z.length) throw new Error('There is no CSV inside ' + f.name + '.');
        } else if (/\.(xlsx?|numbers)$/i.test(f.name)) throw new Error(f.name + ' is a spreadsheet file. Open it and save it as CSV, or copy the cells and use “Paste a table”.');
        else queue.push({ name: f.name, text: C.decode(await f.arrayBuffer()), asOf: f.lastModified });
      } catch (e) { wrong.push(e.message || f.name + ' could not be read.'); }
    }
    if (wrong.length) toast(wrong.join(' '));
    next(queue);
  }
  function next(queue) { var q = queue.shift(); if (q) mapDialog(q, function () { next(queue); }); }
  function dialog(title, body, actions, onclose) {
    var d = h('dialog', { 'aria-label': title }, h('h2', null, title), body, h('div', { class: 'row end' }, actions(function () { d.close(); })));
    d.addEventListener('close', function () { d.remove(); if (onclose) onclose(); });
    document.body.appendChild(d); d.showModal(); return d;
  }
  function pasteDialog() {
    var a = h('textarea', { rows: 9, placeholder: 'Title\tDate\tViews\nMy first video\t2026-05-01\t1200' });
    dialog('Paste a table', field('Copy the cells from your spreadsheet, headings included', a), function (close) {
      return [btn('Cancel', close), btn('Continue', function () { var t = a.value; if (!t.trim()) return toast('Paste some rows first.'); close(); if (demo) leaveDemo(); next([{ name: 'Pasted table', text: t, asOf: Date.now() }]); }, 'primary')];
    });
  }
  function mapDialog(q, done) {
    var rows = C.parseCSV(q.text);
    if (rows.length < 2) { toast(q.name + ' has no rows to read.'); return done(); }
    var top = C.headerRow(rows), hd = rows[top], body = rows.slice(top + 1), map = C.detectMapping(hd), plat = C.guessPlatform(hd, q.name, body);
    var asOf = Math.min(q.asOf || Date.now(), Date.now()), out = h('div', { class: 'preview', 'aria-live': 'polite' }), dOrder = 'mdy', orderBox = h('div');
    function order() { var o = map.date >= 0 ? C.dateOrder(body.map(function (r) { return r[map.date]; })) : 'none'; dOrder = o === 'dmy' ? 'dmy' : 'mdy'; orderBox.textContent = ''; if (o === 'unclear') orderBox.appendChild(field('Your dates could be read two ways', pick([['mdy', 'Month first (12/31/2026)'], ['dmy', 'Day first (31/12/2026)']], dOrder, function (v) { dOrder = v; show(); }), 'Pick the one your file uses.')); }
    var res; function show() {
      res = C.toPosts(body, map, { platform: plat, dayFirst: dOrder === 'dmy', asOf: asOf }); out.textContent = '';
      var s = res.skipped, sv = s.reduce(function (a, x) { return a + (x.views || 0); }, 0);
      put(out, [h('p', null, h('b', null, res.posts.length + ' posts ready.'), s.length ? ' ' + s.length + (s.length === 1 ? ' row' : ' rows') + ' will be skipped: ' + Object.entries(s.reduce(function (a, x) { a[x.why] = (a[x.why] || 0) + 1; return a; }, {})).map(function (e) { return e[1] + ' with ' + e[0]; }).join(', ') + '.' + (sv > 0 && res.posts.length ? (s.length === 1 ? ' It holds ' : ' They hold ') + sv.toLocaleString('en-US') + ' views, which are not counted below.' : '') : ''), h('ul', null, res.posts.slice(0, 3).map(function (p) { return h('li', null, h('span', { class: 't' }, p.title), ' ', h('span', { class: 'mut' }, fmtDate(p.date, 1) + ', ' + p.views.toLocaleString('en-US') + ' views')); }))]);
      if (res.repeats) out.appendChild(h('p', { class: 'note' }, res.repeats + (res.repeats === 1 ? ' post appears' : ' posts appear') + ' on more than one row with different views. The file probably has one row per day, so the views here would be too low. Export it again with Data view set to Lifetime.'));
      if (add) add.disabled = !res.posts.length;
    }
    var opts = [[-1, 'Not in my file']].concat(hd.map(function (x, i) { return [i, x || 'Column ' + (i + 1)]; }));
    var need = h('div', { class: 'grid2' }), extra = h('div', { class: 'grid2' });
    C.FIELDS.forEach(function (f) { (f.need ? need : extra).appendChild(field(f.label, pick(opts, map[f.key] === undefined ? -1 : map[f.key], function (v) { map[f.key] = +v; if (f.key === 'date') order(); show(); }))); });
    need.appendChild(field('Platform', pick(['YouTube', 'TikTok', 'Instagram', 'Facebook', 'Other'], plat, function (v) { plat = v; show(); })));
    var add; order();
    dialog('Check the columns', h('div', null, h('p', { class: 'mut' }, q.name), need, orderBox, h('details', null, h('summary', null, 'More columns (post type, length, likes, link and so on)'), extra), out), function (close) {
      add = btn('Add these posts', function () {
        sync(); var before = S.posts, g = C.merge(before, res.posts); S.posts = g.posts; var ok = save(); undo = { posts: before, what: 'last import' }; close();
        told(ok, g.added + ' added, ' + g.updated + ' updated.' + (g.kept ? ' ' + g.kept + ' kept their higher view count, because this file shows fewer. It may cover a shorter period.' : '') + (g.older ? ' ' + g.older + ' were already newer here.' : '')); go('start', false);
      }, 'primary');
      return [btn('Skip this file', close), add];
    }, done);
    show();
  }

  /* ---------- 2. what works ---------- */
  function chart(s) {
    var P = s.filter(function (p) { return p.multiple !== null; }).sort(function (a, b) { return a.date - b.date; }).slice(-60), W = 760, H = 230, L = 34, B = 24, NS = 'http://www.w3.org/2000/svg';
    if (P.length < 2) return null;
    var e = function (t, a, x) { var n = document.createElementNS(NS, t); Object.keys(a).forEach(function (k) { n.setAttribute(k, a[k]); }); if (x) n.textContent = x; return n; };
    var top = Math.max(2, Math.min(10, Math.max.apply(null, P.map(function (p) { return p.multiple; })))), y = function (v) { return H - B - (H - B - 12) * Math.min(v, top) / top; }, bw = (W - L) / P.length;
    var g = e('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Your last ' + P.length + ' comparable posts, each against your normal' });
    [1, top > 4 ? Math.round(top / 2) : 2].concat(top > 4 ? [Math.floor(top)] : []).forEach(function (v) { g.appendChild(e('line', { x1: L, x2: W, y1: y(v), y2: y(v), class: v === 1 ? 'base' : 'gl' })); g.appendChild(e('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, v + 'x')); });
    P.forEach(function (p, i) { var r = e('rect', { x: L + i * bw + bw * 0.15, y: y(p.multiple), width: bw * 0.7, height: Math.max(1, H - B - y(p.multiple)), rx: Math.min(3, bw / 5), class: p.multiple >= 1.5 ? 'hi' : 'bar' }); r.appendChild(e('title', {}, p.title + '\n' + X(p.multiple) + ' your normal, ' + p.views.toLocaleString('en-US') + ' views, ' + fmtDate(p.date, 1))); g.appendChild(r); });
    g.appendChild(e('text', { x: L, y: H - 6 }, fmtDate(P[0].date, 1))); g.appendChild(e('text', { x: W, y: H - 6, 'text-anchor': 'end' }, fmtDate(P[P.length - 1].date, 1)));
    return h('figure', { class: 'chart' }, h('div', { class: 'scroll' }, g), h('figcaption', null, 'Your last ' + P.length + ' comparable posts, oldest to newest. The line at 1x is your normal. ', h('span', { class: 'key' }), ' beat it by half or more.'));
  }
  function findingCard(f) {
    var up = f.ratio > 1;
    return h('li', { class: 'find ' + f.level }, h('div', { class: 'big ' + (up ? 'hi' : 'lo') }, X(f.ratio)), h('div', null, h('h3', null, f.label), h('p', null, up ? 'These usually beat the rest of your posts.' : 'These usually fall behind the rest of your posts.', ' ', h('span', { class: 'mut' }, f.n + ' posts against ' + f.rest + ' others.'))), h('span', { class: 'chip ' + f.level }, f.level === 'solid' ? 'Solid' : 'Early sign'));
  }
  function split(l) { var a = l.filter(function (f) { return f.level === 'solid'; }).length, b = l.length - a; return [a ? a + ' solid' : '', b ? b + (b === 1 ? ' early sign' : ' early signs') + ' that may be luck' : ''].filter(Boolean).join(' and '); }
  function vWorks(m) {
    var d = data(), hits = C.breakouts(d.s, open() ? 12 : 3), f = d.f;
    head(m, 'What works for you', null);
    if (!S.posts.length) return empty(m, 'Add your posts and this page shows which ones beat your normal, and what they have in common.');
    var usable = d.s.filter(function (p) { return p.multiple !== null; }).length;
    if (!usable) return m.appendChild(h('div', { class: 'empty' }, h('p', null, 'There are not enough posts to compare yet. It takes at least 6 posts in the same format that are more than 7 days old.')));
    put(m, chart(d.s));
    m.appendChild(h('h2', null, 'Patterns'));
    if (f.usable < 12) m.appendChild(h('p', { class: 'note' }, 'You have ' + f.usable + ' comparable posts. Patterns need at least 12, and get reliable at about 40.'));
    else if (!f.list.length) m.appendChild(h('p', { class: 'note' }, 'Nothing stands out yet. ' + f.tested + ' patterns were checked and none was clear enough to show you. That is a real answer: your views do not depend much on day, length or topic so far. Look at the breakout posts below instead.'));
    else {
      m.appendChild(h('ul', { class: 'finds' }, f.list.slice(0, open() ? 12 : 1).map(findingCard)));
      if (!open() && f.list.length > 1) m.appendChild(h('div', { class: 'lock thin' }, h('p', null, h('b', null, (f.list.length - 1) + ' more ' + (f.list.length === 2 ? 'pattern' : 'patterns') + ' found in your posts: ' + split(f.list.slice(1)) + '.'), ' They unlock with the $' + PRICE + ' version, paid once.'), btn('Buy once, $' + PRICE, function () { go('buy'); }, 'primary small')));
      m.appendChild(h('details', { class: 'help' }, h('summary', null, 'How sure is this?'), h('p', null, f.tested + ' patterns were checked across ' + f.usable + ' posts. When you check that many, some look good by luck, so “Solid” has to clear a higher bar the more patterns are checked. We tested it on made-up channels where nothing really worked. Between 1 in 20 and 1 in 10 still showed a “Solid” pattern, and between 1 in 7 and 1 in 3 showed at least an “Early sign”. So treat an early sign as something to try, not something you know.'), h('p', null, 'A pattern is not proof of a cause. Posts on Tuesday may do well because of what you post on Tuesdays.')));
    }
    m.appendChild(h('h2', null, 'Your breakout posts'));
    if (!hits.length) m.appendChild(h('p', { class: 'note' }, 'No post has beaten your normal by half or more yet.'));
    else m.appendChild(h('ol', { class: 'hits' }, hits.map(function (p) { return h('li', null, mult(p.multiple), h('div', null, h('b', { class: 't' }, p.title), h('span', { class: 'mut' }, p.views.toLocaleString('en-US') + ' views, normal was about ' + C.compact(p.normal) + '. ' + p.format + ', ' + fmtDate(p.date, 1)))); })));
    if (!open()) return lock(m, 'Turn this into your next posts');
    m.appendChild(h('div', { class: 'card ai' }, h('h2', null, 'Ask your AI, with your real numbers'), h('p', null, 'This writes a brief with your best posts, your weak ones and your patterns. Paste it into ChatGPT, Claude or Gemini, whichever you already use, and it answers about your channel instead of giving generic tips.'), h('div', { class: 'row' }, btn('Copy the brief', function () { copy(C.aiBrief(d.s, f, S.profile), 'Brief'); }, 'primary'), btn('Plan my next posts', function () { go('plan'); }))));
  }

  /* ---------- 3. plan ---------- */
  var perWeek = 2, weeks = 4;
  function vPlan(m) {
    head(m, 'Your next posts', 'Each slot builds on something that already worked for you.');
    if (!S.posts.length) return empty(m, 'Add your posts first, so the plan has something to build on.');
    if (!open()) return lock(m, 'Plan the next posts from the ones that worked');
    m.appendChild(h('div', { class: 'tools' }, h('label', { class: 'inline' }, 'Posts a week ', pick([1, 2, 3, 4, 5, 7], perWeek, function (v) { perWeek = +v; })), h('label', { class: 'inline' }, 'For ', pick([[2, '2 weeks'], [4, '4 weeks'], [8, '8 weeks']], weeks, function (v) { weeks = +v; })), btn(S.plan.length ? 'Make a new plan' : 'Make my plan', function () {
      if (S.plan.some(function (p) { return p.title || p.status !== 'Idea'; }) && !confirm('Replace the ideas you have not started? Posts with a title or a status stay.')) return;
      var keep = S.plan.filter(function (p) { return p.title || p.status !== 'Idea'; }), fresh = C.plan(data().s, data().f, Date.now() + DAY, perWeek * weeks, perWeek), days = {};
      keep.forEach(function (p) { days[iso(p.date)] = 1; });
      fresh = fresh.filter(function (p) { return !days[iso(p.date)]; }).map(function (p, i) { p.id += '-' + Date.now().toString(36) + i; return p; });
      if (!fresh.length && !keep.length) return toast('There are not enough comparable posts to plan from yet.');
      S.plan = keep.concat(fresh); save(); render();
    }, 'primary'), S.plan.length ? btn('Add to my calendar', function () { download('creator-desk-plan.ics', C.ics(S.plan.filter(function (p) { return p.status !== 'Posted'; })), 'text/calendar'); toast('Open the file to add these to your calendar.'); }) : null));
    if (!S.plan.length) return m.appendChild(h('p', { class: 'note' }, 'Pick how often you post, then make the plan. You can change everything in it.'));
    S.plan.sort(function (a, b) { return a.date - b.date; });
    m.appendChild(h('ol', { class: 'plan' }, S.plan.map(function (p) {
      return h('li', { class: p.status === 'Posted' ? 'done' : '' },
        h('div', { class: 'when' }, h('b', null, fmtDate(p.date)), p.hasTime ? h('span', null, new Date(p.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) : null),
        h('div', { class: 'what' }, h('h3', null, p.angle), h('p', null, p.angleNote), h('p', { class: 'mut' }, 'Builds on “', h('span', { class: 't' }, p.from), '” (' + X(p.fromMultiple) + ' your normal, ' + p.format + ').'),
          h('input', { type: 'text', 'aria-label': 'Working title', placeholder: 'Your working title', value: p.title, oninput: function () { p.title = this.value; save(); } }),
          h('p', { class: 'hint' }, [p.length ? 'Length that suits you: ' + p.length + '. ' : '', p.titleTip ? p.titleTip + ' have done well for you.' : ''])),
        h('div', { class: 'ctl' }, h('input', { type: 'date', 'aria-label': 'Date', value: iso(p.date), onchange: function () { var t = fromIso(this.value, p.date); if (t) { p.date = t; save(); render(); } } }), h('span', null, pick(C.STATUS, p.status, function (v) { p.status = v; save(); render(); })), h('button', { type: 'button', class: 'link', onclick: function () { S.plan = S.plan.filter(function (x) { return x !== p; }); save(); render(); } }, 'Remove')));
    })));
  }

  /* ---------- 4. get paid ---------- */
  var pf = null, pit = { brand: '', contact: '', why: '', idea: '', price: '' };
  function vPitch(m) {
    head(m, 'Get paid by brands', 'Your price, your media kit and your pitch, all from the same real numbers.');
    if (!S.posts.length) return empty(m, 'Add your posts first. Brands ask for real numbers, and these pages use yours.');
    if (!open()) return lock(m, 'Set a price, make a media kit, write the pitch');
    var s = data().s, fs = {}; s.forEach(function (p) { if (p.mature) fs[p.format] = (fs[p.format] || 0) + 1; });
    var names = Object.keys(fs).sort(function (a, b) { return fs[b] - fs[a]; });
    if (!names.length) return m.appendChild(h('p', { class: 'note' }, 'All your posts are under 7 days old. Come back when a few have settled.'));
    if (names.indexOf(pf) < 0) pf = names[0];
    var R = S.rate, st = C.stats(s, pf), out = h('div', { class: 'price', 'aria-live': 'polite' }), kit = h('div'), mail = h('textarea', { rows: 17, 'aria-label': 'Your pitch email' }), r;
    var best = C.breakouts(s.filter(function (p) { return p.format === pf; }), 1)[0] || C.recent(s, pf, 10).sort(function (a, b) { return b.views - a.views; })[0];
    function money(x) { return '$' + x.toLocaleString('en-US'); }
    function redo() {
      r = C.rate(st, R); out.textContent = '';
      put(out, [h('p', { class: 'lead' }, 'Ask for ', h('b', null, r ? money(r.mid) : '–'), ' for one post'), h('p', null, r ? 'Room to move: ' + money(r.low) + ' to ' + money(r.high) + '. ' : '', h('span', { class: 'mut' }, 'From your last ' + C.countOf(st.n, pf) + ': ' + (st.n < 5 ? 'around ' + C.compact(st.mid) + ' views. That is very few posts to set a price from.' : 'typically ' + C.compact(st.mid) + ' views, middle half ' + C.compact(st.low) + ' to ' + C.compact(st.high) + '.')))]);
      kit.textContent = ''; kit.appendChild(mediaKit(st)); write();
    }
    function write() { mail.value = C.pitch({ brand: pit.brand || '[brand]', contact: pit.contact, why: pit.why, idea: pit.idea, channel: S.profile.channel || '[your channel]', niche: S.profile.niche, name: S.profile.name, stats: st, format: pf, best: best, price: pit.price ? Number(pit.price) : r ? r.mid : null }); }
    function tick(k, pk, label) { return h('div', { class: 'tick' }, h('label', null, h('input', { type: 'checkbox', checked: R[k], onchange: function () { R[k] = this.checked; save(); redo(); } }), ' ' + label), h('span', null, '+', num(R, pk, 0, redo), '%')); }
    m.appendChild(h('section', { class: 'card' }, h('h2', null, '1. Your price'), names.length > 1 ? field('Which format', pick(names, pf, function (v) { pf = v; render(); })) : null,
      h('div', { class: 'grid2' }, field('What 1,000 views are worth to you ($)', num(R, 'cpm', 1, redo), '$25 is a starting point we picked, not a market rate. Raise it if brands say yes quickly.'), field('Never charge less than ($)', num(R, 'floor', 0, redo), 'Your time counts even on a slow post.')),
      tick('usage', 'usagePct', 'They want to run it as an ad'), tick('exclusive', 'exclusivePct', 'They want you to skip competing brands'), tick('rush', 'rushPct', 'They want it fast'), out));
    var pr = S.profile, w = function (k, ph) { var i = text(pr, k, ph); i.addEventListener('input', function () { redo(); }); return i; };
    m.appendChild(h('section', { class: 'card' }, h('h2', null, '2. Your media kit'), h('div', { class: 'grid2' }, field('Channel name', w('channel', 'Tiny Kitchen')), field('Your name', w('name', 'Sam Lee')), field('What you post about', w('niche', 'cooking in a small kitchen')), field('Email for brands', w('email', 'you@example.com')), field('Followers', w('followers', 'YouTube 4,200, TikTok 9,800'))), field('One or two sentences about you', w('about', 'What you make and who watches')), kit, h('div', { class: 'row' }, btn('Save as PDF', function () { if (!pr.channel) return toast('Add your channel name first.'); var t = document.title; document.title = pr.channel + ' media kit'; document.body.classList.add('printing'); var end = function () { document.body.classList.remove('printing'); document.title = t; }; window.addEventListener('afterprint', end, { once: true }); window.print(); }, 'primary'), h('span', { class: 'hint' }, 'In the print window, choose “Save as PDF”.'))));
    var pw = function (k, ph) { return h('input', { type: k === 'price' ? 'number' : 'text', min: 0, value: pit[k], placeholder: ph, oninput: function () { if (k === 'price' && Number(this.value) < 0) this.value = ''; pit[k] = this.value; write(); } }); };
    m.appendChild(h('section', { class: 'card' }, h('h2', null, '3. Your pitch'), h('div', { class: 'grid2' }, field('Brand', pw('brand', 'Example Pan Co.')), field('Person, if you know it', pw('contact', 'Dana')), field('The post you would make', pw('idea', 'A week of dinners in one pan')), field('Price ($), if different', pw('price', r ? String(r.mid) : '')), field('Why them, in one true sentence', pw('why', 'I have cooked with your skillet for two years'))), mail, h('div', { class: 'row' }, btn('Copy the pitch', function () { copy(mail.value, 'Pitch'); }, 'primary'), btn('Track this deal', function () {
      if (!pit.brand.trim()) return toast('Add the brand name first.');
      if (!demo) sync();
      S.deals.push({ id: 'd' + Date.now(), brand: pit.brand.trim(), stage: 'Pitched', amount: pit.price ? Number(pit.price) : r ? r.mid : 0, next: Date.now() + 5 * DAY, note: pit.idea }); told(save(), pit.brand + ' added to Deals. Follow-up is set for 5 days from now.');
    }))));
    redo();
  }
  function mediaKit(st) {
    var p = S.profile, s = data().s, best = C.recent(s, pf, 30).sort(function (a, b) { return b.views - a.views; }).slice(0, 3);
    var cell = function (v, l) { return h('div', null, h('b', null, v), h('span', null, l)); };
    return h('article', { class: 'kit', id: 'kit' }, h('header', null, h('h2', null, p.channel || 'Your channel'), h('p', null, p.niche || 'What you post about')), p.about ? h('p', { class: 'about' }, p.about) : null,
      h('div', { class: 'nums' }, cell(C.compact(st.mid), 'typical views, last ' + C.countOf(st.n, pf)), st.n < 5 ? null : cell(C.compact(st.low) + ' to ' + C.compact(st.high), 'middle half of those posts'), st.engagement !== null ? cell((st.engagement * 100).toFixed(1) + '%', 'engagement by views (' + st.engagementOf + ')') : null),
      p.followers ? h('p', { class: 'fol' }, h('b', null, 'Followers: '), p.followers) : null,
      h('h3', null, 'Recent posts people watched most'), h('ul', null, best.map(function (b) { return h('li', null, h('span', { class: 't' }, b.title), h('b', null, C.compact(b.views) + ' views')); })),
      h('footer', null, [p.name, p.email].filter(Boolean).join(', '), h('span', null, 'Numbers from ' + fmtDate(Math.min.apply(null, C.recent(s, pf, 30).map(function (x) { return x.asOf; })), 1))));
  }

  /* ---------- 5. deals ---------- */
  var STAGES = C.STAGES;
  function vDeals(m) {
    head(m, 'Deals', 'Who you pitched, what they said, and who to chase today.');
    if (!open()) return lock(m, 'Keep every brand conversation in one place');
    var now = Date.now(), live = S.deals.filter(function (d) { return d.stage !== 'Paid' && d.stage !== 'No'; }), sum = function (f) { return S.deals.filter(f).reduce(function (a, d) { return a + (Number(d.amount) || 0); }, 0); };
    var due = live.filter(function (d) { return d.next && iso(d.next) <= iso(now); });
    m.appendChild(h('div', { class: 'nums plain' }, h('div', null, h('b', null, '$' + sum(function (d) { return d.stage === 'Paid'; }).toLocaleString('en-US')), h('span', null, 'paid')), h('div', null, h('b', null, '$' + sum(function (d) { return d.stage === 'Agreed' || d.stage === 'Delivered'; }).toLocaleString('en-US')), h('span', null, 'agreed, not paid yet')), h('div', null, h('b', null, String(due.length)), h('span', null, 'to follow up today'))));
    m.appendChild(h('div', { class: 'row gap' }, btn('Add a brand', function () { S.deals.push({ id: 'd' + now, brand: '', stage: 'To pitch', amount: 0, next: now, note: '' }); save(); render(); var i = document.querySelectorAll('.deal input[type=text]'); if (i.length) i[0].focus(); }, 'primary')));
    if (!S.deals.length) return m.appendChild(h('p', { class: 'note' }, 'No brands yet. Add one, or start from “Get paid” and press “Track this deal”.'));
    var ord = S.deals.slice().sort(function (a, b) { return (a.brand ? 1 : 0) - (b.brand ? 1 : 0) || STAGES.indexOf(a.stage) / 9 + (a.stage === 'Paid' || a.stage === 'No' ? 9 : 0) - STAGES.indexOf(b.stage) / 9 - (b.stage === 'Paid' || b.stage === 'No' ? 9 : 0) || (a.next || 0) - (b.next || 0); });
    m.appendChild(h('ul', { class: 'deals' }, ord.map(function (d) {
      var late = due.indexOf(d) >= 0;
      return h('li', { class: 'deal' + (late ? ' late' : '') }, field('Brand', text(d, 'brand', 'Brand name')), field('Stage', pick(STAGES, d.stage, function (v) { d.stage = v; save(); render(); })), field('Amount ($)', num(d, 'amount', 0)), field(late ? 'Follow up now' : 'Follow up on', h('input', { type: 'date', value: d.next ? iso(d.next) : '', onchange: function () { d.next = fromIso(this.value); save(); render(); } })), field('Notes', text(d, 'note', 'What was said')), h('button', { type: 'button', class: 'link', onclick: function () { if (confirm('Delete ' + (d.brand || 'this brand') + '?')) { S.deals = S.deals.filter(function (x) { return x !== d; }); save(); render(); } } }, 'Delete'));
    })));
  }

  /* ---------- buy and settings ---------- */
  function keep(k) { try { localStorage.setItem(KEYK, k); return true; } catch (e) { storageOK = false; return false; } }
  function keyBox() {
    var i = h('textarea', { rows: 3, placeholder: 'CD1.…', spellcheck: 'false', autocomplete: 'off' });
    return h('div', null, field('Your key', i), btn('Unlock', async function () {
      var o = await C.checkKey(i.value);
      if (!o) return toast('That key did not work. Copy the whole line from your email, starting with CD1.');
      exitDemo(); sync();
      S.key = i.value.replace(/\s+/g, ''); licence = o; var ok = keep(S.key);
      /* the sale is done and PayPal has the record, so this browser stops carrying the partner's code */
      S.ref = ''; save(); try { localStorage.removeItem('creator-desk-ref'); localStorage.removeItem('creator-desk-ref-at'); } catch (e) { /* private mode */ }
      told(ok, 'Unlocked. Thank you, ' + o.n + '.'); go(S.posts.length ? 'works' : 'start');
    }, 'primary'));
  }
  function vBuy(m) {
    var ref = refNow(S.ref || (real && real.ref) || '');
    head(m, 'Buy it once. Keep it.', null);
    m.appendChild(h('div', { class: 'two' }, h('section', { class: 'card' }, h('p', { class: 'cost' }, h('b', null, '$' + PRICE), ' one payment, no subscription'), h('ul', { class: 'ticks' }, ['Every pattern in your posts, not only the first', 'Plans built from your own best posts', 'Price calculator, media kit and pitch writer', 'Deal tracker with follow-up dates', 'Updates to Creator Desk at no extra charge'].map(function (x) { return h('li', null, x); })),
      h('ol', { class: 'steps' }, PAY_ON ? h('li', null, 'Pay $' + PRICE + ' by card, PayPal or Venmo on PayPal\u2019s page.', ref ? [' Type ', h('b', null, ref), ' in the Partner code box.'] : '') : h('li', null, 'Order by email. The button writes the message for you.'),
        h('li', null, (PAY_ON ? 'We email your key within one business day, to the address you pay with. It is not instant.' : 'We reply within one business day with a payment link for $' + PRICE + '. Once you have paid, we email your key.') + ' If we cannot get you a working key, you get your money back.'), h('li', null, 'Paste the key here. It works offline and does not expire.')),
      PAY_ON ? h('a', { class: 'btn primary wide', href: PAY, target: '_blank', rel: 'noopener' }, 'Pay $' + PRICE) : h('a', { class: 'btn primary wide', target: '_top', href: 'mailto:' + MAIL.replace('+', '%2B') + '?subject=' + encodeURIComponent('Creator Desk order') + '&body=' + encodeURIComponent('I would like to buy Creator Desk ($' + PRICE + ', one payment).\r\n\r\nName for the key: \r\n' + (ref ? 'Partner code: ' + ref + '\r\n' : '')) }, 'Order by email, $' + PRICE), PAY_ON ? null : h('p', { class: 'hint' }, 'If no email window opens, write to ' + MAIL + ' and say you want Creator Desk' + (ref ? ' (code ' + ref + ')' : '') + '.'),
      h('p', { class: 'hint' }, 'Try everything on the sample channel before you pay.')), h('section', { class: 'card' }, h('h2', null, 'I have a key'), keyBox())));
  }
  function vSettings(m) {
    head(m, 'Your copy', null);
    m.appendChild(h('section', { class: 'card' }, h('h2', null, 'Backup'), h('p', null, 'Your data lives only in this browser. Clearing the browser deletes it, and Safari can delete it after 7 days without a visit. Keep a backup. It is also how you move to another device.'), h('div', { class: 'row' }, btn('Download a backup', backup, 'primary'), restoreBtn())));
    m.appendChild(h('section', { class: 'card' }, h('h2', null, 'Licence'), licence ? h('p', null, 'Owned by ' + licence.n + (licence.d ? ', since ' + licence.d : '') + '.') : keyBox()));
    m.appendChild(h('section', { class: 'card' }, h('h2', null, 'Start over'), h('p', null, 'Deletes posts, plans and deals from this browser. Your key stays.'), btn('Delete my data', function () { if (demo) return toast('This is the sample. Switch to your own posts first.'); if (confirm('Delete all posts, plans and deals from this browser? This cannot be undone.')) { sync(); var k = S.key, r = S.ref; S = blank(); S.key = k; S.ref = r; fresh(); told(save(), 'Your data was deleted. Your key is still here.'); go('start'); } }, 'danger')));
  }
  function backup() { if (demo) return toast('This is the sample. Switch to your own posts first.'); download('creator-desk-backup-' + iso(Date.now()) + '.json', JSON.stringify(S), 'application/json'); if (!sync()) { S.lastBackup = Date.now(); save(); } if (tab === 'start') render(); }
  function restoreBtn() {
    var i = h('input', { type: 'file', accept: '.json,application/json', class: 'offscreen', onchange: async function () {
      var f = this.files[0], c;
      this.value = '';
      if (!f) return;
      try { c = C.clean(JSON.parse(C.decode(await f.arrayBuffer()))); } catch (e) { c = { bad: 1 }; }
      if (c.bad) return toast('That file is not a complete Creator Desk backup, so nothing was changed.');
      sync(); var have = mine();
      if ((have.posts.length || have.deals.length || have.plan.length) && !confirm('Replace what is in this browser with the backup?')) return;
      exitDemo(); var k = S.key, o = c.state.key ? await C.checkKey(c.state.key) : null;
      S = c.state; S.key = o ? S.key : k; licence = S.key ? await C.checkKey(S.key) : null; if (o) keep(S.key);
      fresh(); told(save(), 'Backup restored.'); go('start');
    } });
    return h('span', null, i, btn('Restore a backup', function () { i.click(); }));
  }

  /* ---------- start ---------- */
  document.querySelector('.top').appendChild(h('button', { type: 'button', class: 'gear', 'aria-label': 'Backup and settings', title: 'Backup and settings', onclick: function () { go('settings'); } }, 'Backup'));
  window.addEventListener('hashchange', function () { var t = location.hash.slice(1); if (t === 'sample') enterDemo(); else if (t && t !== tab) go(t); });
  window.addEventListener('dragover', function (e) { e.preventDefault(); }); window.addEventListener('drop', function (e) { e.preventDefault(); });
  (async function () {
    licence = S.key ? await C.checkKey(S.key) : null;
    var t = location.hash.slice(1);
    if (t === 'sample') enterDemo(); else { tab = ['works', 'plan', 'pitch', 'deals', 'buy', 'settings'].indexOf(t) >= 0 ? t : 'start'; render(); }
    if (damaged) toast('Part of your saved data was damaged and could not be opened. The rest is here. If something is missing, restore your last backup.');
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () { /* works without it */ });
  })();
})();
