/* Creator Desk core: parsing, statistics, planning, licensing. No DOM, no network. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;
  var PUBLIC_KEY = { kty: 'EC', crv: 'P-256', x: 'OPpFYNG-io0UyU37f4cHoHs4uS1feusI6B3U1AXxI-8', y: 'Mb0TaCxmJvswkp_nj4FVfoHsjYOqiyw0AC0vujnjTEk' };

  /* ---------- reading files ---------- */
  function parseCSV(text) {
    text = String(text).replace(/^\uFEFF/, '');
    var delim = ',', best = 0, told = /^sep=(.)\r?\n/i.exec(text);
    if (told) { delim = told[1]; text = text.slice(told[0].length); }
    else {
      /* the separator is the one that splits the most lines into the same number of columns */
      var top = text.slice(0, 20000).replace(/"[^"]*"/g, '').split(/\r\n|\r|\n/).filter(function (l) { return l.trim(); }).slice(0, 12);
      [',', ';', '\t'].forEach(function (d) {
        var seen = {}, score = 0;
        top.forEach(function (l) { var n = l.split(d).length; if (n > 1) seen[n] = (seen[n] || 0) + 1; });
        Object.keys(seen).forEach(function (n) { score = Math.max(score, seen[n] * 100 + Number(n)); });
        if (score > best) { best = score; delim = d; }
      });
    }
    var rows = [], row = [], cell = '', q = false, i = 0, c;
    for (; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
    return rows;
  }

  /* Excel saves CSV in several encodings; guess from the bytes instead of showing broken letters */
  function decode(bytes) {
    var u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), i, odd = 0, even = 0, n = Math.min(u.length, 400);
    if (u[0] === 0xFF && u[1] === 0xFE) return new TextDecoder('utf-16le').decode(u);
    if (u[0] === 0xFE && u[1] === 0xFF) return new TextDecoder('utf-16be').decode(u);
    for (i = 0; i < n; i++) if (!u[i]) { if (i % 2) odd++; else even++; }
    if (odd > n / 5) return new TextDecoder('utf-16le').decode(u);
    if (even > n / 5) return new TextDecoder('utf-16be').decode(u);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (e) { return new TextDecoder('windows-1252').decode(u); }
  }

  async function readZip(buffer) {
    var v = new DataView(buffer), n = v.byteLength, e = -1, i;
    for (i = n - 22; i >= Math.max(0, n - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('This ZIP file could not be read.');
    var count = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true), out = [];
    for (i = 0; i < count; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      var method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true);
      var nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      var name = new TextDecoder().decode(new Uint8Array(buffer, p + 46, nl));
      p += 46 + nl + xl + cl;
      if (!/\.csv$/i.test(name) || full > 50e6) continue;
      var start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
      var raw = new Uint8Array(buffer, start, size), text;
      if (method === 0) text = decode(raw);
      else if (method === 8) {
        var s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        text = decode(await new Response(s).arrayBuffer());
      } else continue;
      out.push({ name: name, text: text });
    }
    return out;
  }

  /* ---------- columns ---------- */
  var FIELDS = [
    { key: 'title', label: 'Title or caption', need: true, names: ['video title', 'title', 'caption', 'description', 'post title', 'post text', 'name', 'content title', 'content'] },
    { key: 'date', label: 'Publish date', need: true, names: ['video publish time', 'publish time', 'publish date', 'published', 'post time', 'posted', 'post date', 'date posted', 'upload date', 'published at', 'date', 'time'] },
    { key: 'views', label: 'Views', need: true, names: ['views', 'total views', 'video views', 'view count', 'plays', 'impressions total', 'impressions', 'reach'] },
    { key: 'type', label: 'Post type', names: ['post type', 'media type', 'content type', 'type'] },
    { key: 'duration', label: 'Length', names: ['duration', 'duration (sec)', 'duration (seconds)', 'video length', 'length', 'length (seconds)'] },
    { key: 'likes', label: 'Likes', names: ['likes', 'total likes', 'like count', 'reactions', 'likes and reactions'] },
    { key: 'comments', label: 'Comments', names: ['comments', 'total comments', 'comments added', 'comment count'] },
    { key: 'shares', label: 'Shares', names: ['shares', 'total shares', 'share count'] },
    { key: 'saves', label: 'Saves', names: ['saves', 'total saves', 'favorites', 'total favorites', 'saved'] },
    { key: 'impressions', label: 'Impressions', names: ['impressions', 'thumbnail impressions'] },
    { key: 'ctr', label: 'Click-through rate', names: ['impressions click-through rate (%)', 'thumbnail click-through rate (%)', 'thumbnail click-through rate', 'click-through rate (%)', 'click-through rate', 'ctr', 'ctr (%)'] },
    { key: 'subs', label: 'New followers', names: ['subscribers', 'subscribers gained', 'follows', 'new followers', 'followers gained'] },
    { key: 'url', label: 'Link', names: ['permalink', 'video link', 'link', 'url', 'post link', 'video url'] },
    { key: 'extId', label: 'Post ID', names: ['content', 'video', 'external video id', 'video id', 'post id', 'id'] }
  ];
  /* invisible characters (soft hyphen, zero width, word joiner, a stray BOM) are not part
     of a column name or a title: a real published export carried 23 soft hyphens in its header */
  var INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;
  function norm(s) { return String(s || '').replace(INVISIBLE, '').trim().toLowerCase().replace(/\s+/g, ' '); }

  function detectMapping(headers) {
    var h = headers.map(norm), map = {}, used = {};
    FIELDS.forEach(function (f) {
      for (var i = 0; i < f.names.length; i++) {
        var at = h.indexOf(f.names[i]);
        if (at >= 0 && !used[at]) { map[f.key] = at; used[at] = 1; return; }
      }
    });
    /* when the caption column is blank on a row, a second caption-like column can stand in */
    ['description', 'caption', 'post text', 'post title', 'title'].some(function (n) { var at = h.indexOf(n); if (at >= 0 && at !== map.title && !used[at]) { map.title2 = at; return true; } });
    return map;
  }

  /* some files start with a report name or notes; the headings are the row that names the most columns we know */
  function headerRow(rows) {
    var at = 0, best = 0;
    rows.slice(0, 12).forEach(function (r, i) { var m = detectMapping(r), n = Object.keys(m).length + (m.views !== undefined ? 1 : 0) + (m.date !== undefined ? 1 : 0); if (n > best) { best = n; at = i; } });
    return best > 1 ? at : 0;
  }

  function guessPlatform(headers, filename, body) {
    var h = headers.map(norm).join('|'), f = norm(filename), at = detectMapping(headers).url, links = at === undefined ? '' : (body || []).slice(0, 5).map(function (r) { return r[at] || ''; }).join(' ');
    var site = /https?:\/\/(?:[a-z]+\.)?(youtube|youtu\.be|tiktok|instagram|facebook|fb)\b/i.exec(links);
    if (site) return { y: 'YouTube', t: 'TikTok', i: 'Instagram', f: 'Facebook' }[site[1][0].toLowerCase()];
    if (/youtube/.test(f) || /video publish time|watch time \(hours\)|(impressions|thumbnail) click-through/.test(h)) return 'YouTube';
    if (/tiktok/.test(f) || (/post time/.test(h) && /total (likes|views)/.test(h))) return 'TikTok';
    if (/facebook/.test(f) || /(^|\|)page (id|name)(\||$)/.test(h)) return 'Facebook';
    if (/instagram|insta/.test(f) || /account username|permalink/.test(h)) return 'Instagram';
    return 'Other';
  }

  /* ---------- values ---------- */
  function parseNum(s) {
    if (s === null || s === undefined) return null;
    s = String(s).trim().replace(/[%\s\u00a0$€£]/g, '');
    if (!s || /^[-–—]+$/.test(s) || /^n\/?a$/i.test(s)) return null;
    var m = /^(-?[\d.,]+)([kmb])?$/i.exec(s);
    if (!m) return null;
    var t = m[1], mult = m[2] ? { k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()] : 1;
    if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, '');
    else if (/^-?\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
    else t = t.replace(/,/g, '');
    var x = Number(t) * mult;
    return isFinite(x) ? x : null;
  }
  /* whole-number columns: 1.234 is one thousand two hundred and thirty-four, not one and a bit */
  function parseCount(s) {
    var t = String(s === null || s === undefined ? '' : s).replace(/[\s\u00a0\u202f'’]/g, '');
    return parseNum(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
  }
  function parseDuration(s) {
    s = String(s === null || s === undefined ? '' : s).trim();
    if (!s) return null;
    if (/^\d+(:\d{1,2}){1,2}$/.test(s)) return s.split(':').reduce(function (a, b) { return a * 60 + Number(b); }, 0);
    var m = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/i.exec(s);
    if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
    var n = parseNum(s);
    return n === null || n < 0 ? null : n;
  }
  var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function mk(y, mo, d, hh, mi) {
    if (y < 100) y += 2000;
    var t = new Date(y, mo, d, hh || 0, mi || 0);
    if (t.getMonth() !== mo || t.getDate() !== d || y < 2004 || y > 2100) return null;
    return t.getTime();
  }
  /* returns {t, hasTime} or null. dayFirst decides 03/04/2026. */
  function parseDate(s, dayFirst, now) {
    s = String(s || '').trim();
    if (!s) return null;
    var tm = /(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([ap]\.?m\b\.?)?/i.exec(s), hh = 0, mi = 0, has = false;
    if (tm) {
      hh = +tm[1]; mi = +tm[2]; has = true;
      if (tm[3]) { hh = hh % 12 + (/^p/i.test(tm[3]) ? 12 : 0); }
      if (hh > 23 || mi > 59) return null;
    }
    var m, t = null;
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) {
      if (has && /(Z|[+-]\d{2}:?\d{2})$/.test(s)) { var iso = Date.parse(s.replace(' ', 'T')); if (isFinite(iso)) return { t: iso, hasTime: true }; }
      t = mk(+m[1], +m[2] - 1, +m[3], hh, mi);
    } else if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/.exec(s))) {
      t = dayFirst ? mk(+m[3], +m[2] - 1, +m[1], hh, mi) : mk(+m[3], +m[1] - 1, +m[2], hh, mi);
    } else {
      /* the clock is already read; take it out so 14 in 14:30 is never mistaken for a day */
      var w = (tm ? s.replace(tm[0], ' ') : s).replace(/([A-Za-z])[-\/.](?=\d)|(\d)[-\/.](?=[A-Za-z])/g, '$1$2 '), mo, d, y;
      var known = function (x) { return x && MONTHS[x.slice(0, 3).toLowerCase()] !== undefined; };
      var c = /^\D*(\d{4})\s+([A-Za-z]{3,9})\s+(\d{1,2})(?!\d)/.exec(w), b = /(?:^|\D)(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([A-Za-z]{3,9})\.?,?(?:\s*(\d{4}|\d{2})(?!\d))?/.exec(w), a = /([A-Za-z]{3,9})\.?\s+(\d{1,2})(?!\d)(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/.exec(w);
      if (c && known(c[2])) { y = c[1]; mo = c[2]; d = +c[3]; }
      else if (b && known(b[2])) { mo = b[2]; d = +b[1]; y = b[3]; }
      else if (a && known(a[1])) { mo = a[1]; d = +a[2]; y = a[3]; }
      else return null;
      mo = MONTHS[mo.slice(0, 3).toLowerCase()];
      if (y) t = mk(+y, mo, d, hh, mi);
      else {
        /* no year given: the most recent such day that is not in the future (29 February needs a leap year) */
        var n = new Date(now || Date.now()), back = 0;
        for (; back < 9; back++) { t = mk(n.getFullYear() - back, mo, d, hh, mi); if (t !== null && t <= n.getTime() + DAY) break; t = null; }
      }
    }
    return t === null ? null : { t: t, hasTime: has };
  }
  /* 'mdy', 'dmy', or 'unclear' when every slash date could be either */
  function dateOrder(values) {
    var slash = 0, dmy = false, mdy = false;
    values.forEach(function (s) {
      var m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/.exec(String(s || '').trim());
      if (!m) return;
      slash++;
      if (+m[1] > 12) dmy = true;
      if (+m[2] > 12) mdy = true;
    });
    if (!slash) return 'none';
    if (dmy && !mdy) return 'dmy';
    if (mdy && !dmy) return 'mdy';
    return 'unclear';
  }

  function toPosts(rows, map, opts) {
    var posts = [], skipped = [], now = opts.asOf || Date.now();
    rows.forEach(function (r, i) {
      var get = function (k) { return map[k] === undefined || map[k] === null || map[k] < 0 ? '' : (r[map[k]] || ''); };
      var title = String(get('title')).trim() || String(get('title2')).trim(), views = parseCount(get('views')), d = parseDate(get('date'), opts.dayFirst, now);
      var first = norm(r[0]);
      if (first === 'total' || first === 'totals' || norm(title) === 'total') return;
      /* a stand-in caption is only right when the file HAS a caption column and this row's is empty.
         With no caption column at all, every row would become a captionless post - which is what a
         real TikTok Overview.csv (daily account totals, no title column) did: 7 'posts ready', one
         click from the creator's data. */
      var hasTitleCol = [map.title, map.title2].some(function (c) { return typeof c === 'number' && c >= 0; }); /* the column picker stores -1 for "none" */
      var noTitle = hasTitleCol && !title && views !== null && views >= 0 && !!d;
      /* a post with no caption still has views and a date: keep it under a plain name, and keep it out of the caption tests */
      if (noTitle) title = 'No caption (' + (String(get('type')).trim() || 'post') + ')';
      if (!title || views === null || views < 0 || !d) {
        /* Name the real reason, and carry the views the row holds so the screen can say what is not
           counted. Meta emits rows with full engagement numbers and no caption, date, id or link at
           all - its own Data comment reads "An error occurred while computing metadata for content
           with ID ...". Reporting those as "no title" told a creator the wrong thing about a total
           that was 7.7% low on a real export. */
        skipped.push({
          row: i + 2,
          why: !title && !d ? 'no details from the platform'
            : views === null || views < 0 ? 'no view count'
            : !d ? 'date not readable'
            : 'no title',
          views: views === null || views < 0 ? 0 : views
        });
        return;
      }
      posts.push({
        platform: opts.platform, type: String(get('type')).trim().slice(0, 40), title: title.slice(0, 500), date: d.t, hasTime: d.hasTime, views: views,
        duration: parseDuration(get('duration')), likes: parseCount(get('likes')), comments: parseCount(get('comments')),
        shares: parseCount(get('shares')), saves: parseCount(get('saves')), impressions: parseCount(get('impressions')),
        ctr: parseNum(get('ctr')), subs: parseCount(get('subs')), url: String(get('url')).trim(), extId: String(get('extId')).trim(), asOf: now
      });
      if (noTitle) posts[posts.length - 1].noTitle = true;
    });
    /* an ID or link is only trusted if it can really tell two posts apart */
    var drop = {};
    ['extId', 'url'].forEach(function (k) {
      var by = {}, bad = false;
      posts.forEach(function (p) {
        var v = p[k];
        if (!v) return;
        if (k === 'extId' ? v.length < 8 || /^[\d.,]+e[+-]?\d+$/i.test(v) : !/^https?:\/\//i.test(v)) { p[k] = ''; return; }
        if (by[v] && (by[v].title !== p.title || by[v].date !== p.date)) bad = true;
        by[v] = p;
      });
      if (bad) drop[k] = 1;
    });
    /* a file in the daily view lists one post on several rows, each with one day's views: say so instead of guessing.
       Read BEFORE a repeated id is thrown away. When the file still carries a publish-date column the ids survive and
       this already worked; when the only date column is the per-day date, every id was blanked first and the warning
       could not fire at all. */
    var seen = {}, repeats = {};
    posts.forEach(function (p) { var k = p.extId ? 'i|' + p.extId : p.url ? 'u|' + linkKey(p.url) : ''; if (!k) return; var was = seen[k];
      /* the SAME post on a second row, not two different posts sharing a junk id: the title must match too */
      if (was === undefined) seen[k] = p; else if (was.title === p.title && was.views !== p.views) repeats[k] = 1; });
    ['extId', 'url'].forEach(function (k) { if (drop[k]) posts.forEach(function (p) { p[k] = ''; }); });
    var nth = {};
    posts.forEach(function (p) { if (p.url || p.extId) return; var t = dayKey(p); nth[t] = (nth[t] || 0) + 1; p.nth = nth[t]; });
    return { posts: posts, skipped: skipped, repeats: Object.keys(repeats).length };
  }
  function dayKey(p) { return p.platform + '|' + norm(p.title) + '|' + new Date(p.date).toDateString(); }

  /* the part of a link that stays the same when a handle changes or tracking is added */
  function linkKey(u) {
    var m = /tiktok\.com\/.*?\/(?:video|photo)\/(\d+)/i.exec(u) || /youtu\.be\/([\w-]{11})/i.exec(u) || /youtube\.com\/(?:shorts\/|live\/|embed\/|watch\?(?:[^#]*&)?v=)([\w-]{11})/i.exec(u) || /instagram\.com\/(?:[^\/]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i.exec(u);
    if (m) return m[1];
    /* any other link: drop only the known tracking parts, because ?p=2 can be a different post */
    var h = u.indexOf('#'), hash = h < 0 ? '' : u.slice(h), base = h < 0 ? u : u.slice(0, h), q = base.indexOf('?'), path = (q < 0 ? base : base.slice(0, q)).replace(/\/$/, '');
    var keep = q < 0 ? [] : base.slice(q + 1).split('&').filter(function (x) { return x && !/^(utm_\w+|si|igsh|igshid|s|lang|fbclid|gclid|ref_src|ref_url|feature|mibextid|__tn__|__cft__.*)(=|$)/i.test(x); });
    return path + (keep.length ? '?' + keep.join('&') : '') + (hash.length > 1 ? hash : '');
  }

  /* Add new posts and refresh known ones, whatever order the files arrive in. The record with clearly more views
     wins, because the other file covers a shorter period. When the views are close, the newer file wins. The other
     record only fills gaps, and not even that when its views are under half: its likes belong to another period. */
  var NUMS = ['views', 'duration', 'likes', 'comments', 'shares', 'saves', 'impressions', 'ctr', 'subs'], WORDS = ['url', 'extId', 'type'];
  function merge(oldPosts, fresh) {
    var out = oldPosts.slice(), at = {}, added = 0, updated = 0, kept = 0, older = 0;
    function put(k, i) { if (at[k] === undefined) at[k] = i; }
    function index(p, i) {
      if (p.url) put('u|' + p.platform + '|' + linkKey(p.url), i);
      if (p.extId) put('i|' + p.platform + '|' + p.extId, i);
      put('d|' + dayKey(p) + '|' + (p.nth || 1), i);
    }
    function find(p) {
      var i = p.url ? at['u|' + p.platform + '|' + linkKey(p.url)] : undefined;
      if (i === undefined && p.extId) {
        i = at['i|' + p.platform + '|' + p.extId];
        /* the same ID on a different title and a different day is a reused ID, not the same post */
        if (i !== undefined && norm(out[i].title) !== norm(p.title) && new Date(out[i].date).toDateString() !== new Date(p.date).toDateString()) i = undefined;
      }
      if (i !== undefined) return i;
      i = at['d|' + dayKey(p) + '|' + (p.nth || 1)];
      if (i === undefined) return -1;
      var q = out[i];
      return (p.url && q.url && linkKey(p.url) !== linkKey(q.url)) || (p.extId && q.extId && p.extId !== q.extId) ? -1 : i;
    }
    out.forEach(index);
    fresh.forEach(function (p) {
      var i = find(p);
      if (i < 0) { added++; out.push(p); index(p, out.length - 1); return; }
      var q = out[i], far = Math.min(p.views, q.views) < Math.max(p.views, q.views) * 0.95, apart = Math.min(p.views, q.views) < Math.max(p.views, q.views) * 0.5, main = far ? (p.views > q.views ? p : q) : p.asOf < q.asOf ? q : p, other = main === q ? p : q, m = Object.assign({}, main);
      if (main === p) updated++; else if (far) kept++; else older++;
      NUMS.forEach(function (k) { if (apart && k !== 'duration') { if (m[k] === undefined) m[k] = null; return; } if (m[k] === null || m[k] === undefined) m[k] = other[k] === undefined ? null : other[k]; });
      WORDS.forEach(function (k) { if (!m[k]) m[k] = other[k] || ''; });
      if (q.nth) m.nth = q.nth;
      out[i] = m; index(m, i);
    });
    return { posts: out, added: added, updated: updated, kept: kept, older: older };
  }

  /* ---------- statistics ---------- */
  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function quantile(a, q) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; }), p = (s.length - 1) * q, l = Math.floor(p);
    return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (p - l);
  }
  function format(p) {
    var t = String(p.type || '').toLowerCase();
    if (p.platform === 'Instagram' || p.platform === 'Facebook') {
      var kind = /reel/.test(t) ? 'Reels' : /stor(y|ies)/.test(t) ? 'stories' : /carousel|album|multi/.test(t) ? 'carousels' : /photo|image|picture/.test(t) ? 'photos' : /live/.test(t) ? 'live videos' : /video/.test(t) ? 'videos' : /text|status/.test(t) ? 'text posts' : /link/.test(t) ? 'link posts' : '';
      return p.platform + (kind ? ' ' + kind : '');
    }
    if (p.platform !== 'YouTube') return p.platform;
    if (/^shorts?$/.test(t)) return 'YouTube Shorts';
    if (p.duration === null || p.duration === undefined) return 'YouTube';
    return p.duration <= 180 ? 'YouTube Shorts' : 'YouTube videos';
  }
  var MATURE_DAYS = 7, NEAR = 20, MIN_NEAR = 5;

  /* multiple = this post's views / the median of the posts published around it, same format */
  function score(posts) {
    var groups = {}, out = [];
    posts.forEach(function (p) {
      var q = Object.assign({}, p, { format: format(p), mature: (p.asOf - p.date) >= MATURE_DAYS * DAY, multiple: null, normal: null });
      out.push(q);
      if (q.mature) (groups[q.format] = groups[q.format] || []).push(q);
    });
    Object.keys(groups).forEach(function (g) {
      var a = groups[g].sort(function (x, y) { return x.date - y.date; });
      a.forEach(function (p, i) {
        var lo = Math.max(0, i - NEAR / 2), hi = Math.min(a.length, lo + NEAR + 1);
        lo = Math.max(0, hi - NEAR - 1);
        var near = [];
        for (var j = lo; j < hi; j++) if (j !== i) near.push(a[j].views);
        if (near.length < MIN_NEAR) return;
        p.normal = median(near);
        if (p.normal > 0) p.multiple = p.views / p.normal;
      });
    });
    return out;
  }

  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function ranks(v) {
    var ix = v.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return a[0] - b[0]; }), r = new Array(v.length), i = 0;
    while (i < ix.length) {
      var j = i; while (j + 1 < ix.length && ix[j + 1][0] === ix[i][0]) j++;
      for (var k = i; k <= j; k++) r[ix[k][1]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return r;
  }
  /* two-sided permutation test on the rank sum */
  function permTest(values, flags, rounds) {
    var r = ranks(values), n = r.length, k = 0, obs = 0, i;
    for (i = 0; i < n; i++) if (flags[i]) { k++; obs += r[i]; }
    var mean = k * (n + 1) / 2, dev = Math.abs(obs - mean) - 1e-9, rand = rng(n * 7919 + k), hits = 0, pool = r.slice();
    for (var t = 0; t < rounds; t++) {
      var s = 0;
      for (i = 0; i < k; i++) { var j = i + Math.floor(rand() * (n - i)), x = pool[i]; pool[i] = pool[j]; pool[j] = x; s += pool[i]; }
      if (Math.abs(s - mean) >= dev) hits++;
    }
    return (hits + 1) / (rounds + 1);
  }

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var STOP = {};
  ('a an and are as at be but by can did do does for from get got had has have he her here him his how i if in into is it its just me my no not of on or our out she so than that the their them then there these they this to too up us was we were what when where which who why will with you your vs via all any new more most best ever first one two three day days part video shorts short reel reels fyp foryou viral about after before over only very really make made making try tried need want using use every these those really thing things way').split(' ').forEach(function (w) { STOP[w] = 1; });
  function words(t) {
    return norm(t).replace(/https?:\S+/g, ' ').replace(/[’']/g, '').split(/[^\p{L}\p{N}]+/u).filter(function (w) { return w.length > 2 && !STOP[w] && !/^\d+$/.test(w); });
  }
  function lengthBucket(p) {
    var d = p.duration;
    if (d === null || d === undefined) return null;
    var b = [[15, 'under 15 seconds'], [30, '15 to 30 seconds'], [60, '30 to 60 seconds'], [180, '1 to 3 minutes'], [480, '3 to 8 minutes'], [900, '8 to 15 minutes'], [1800, '15 to 30 minutes'], [Infinity, 'over 30 minutes']];
    for (var i = 0; i < b.length; i++) if (d < b[i][0] || (d === 180 && b[i][0] === 180)) return b[i][1];
  }
  function daypart(p) {
    if (!p.hasTime) return null;
    var h = new Date(p.date).getHours();
    return h < 5 ? 'late at night (midnight to 5am)' : h < 9 ? 'early morning (5 to 9am)' : h < 12 ? 'late morning (9am to noon)' : h < 17 ? 'afternoon (noon to 5pm)' : h < 21 ? 'evening (5 to 9pm)' : 'night (9pm to midnight)';
  }
  var MIN_GROUP = 5;

  function findings(scored) {
    var use = scored.filter(function (p) { return p.multiple !== null; }), tests = [];
    if (use.length < 12) return { list: [], tested: 0, usable: use.length };
    var vals = use.map(function (p) { return p.multiple; });
    function add(kind, value, label, flags) {
      var a = [], b = [];
      flags.forEach(function (f, i) { (f ? a : b).push(vals[i]); });
      if (a.length < MIN_GROUP || b.length < MIN_GROUP) return;
      var mb = median(b), ma = median(a);
      if (!mb || !ma) return;
      tests.push({ kind: kind, value: value, label: label, n: a.length, rest: b.length, ratio: ma / mb, with: ma, without: mb, flags: flags });
    }
    function each(kind, fn, label) {
      var seen = {};
      use.forEach(function (p) { var v = fn(p); if (v !== null && v !== undefined) seen[v] = 1; });
      Object.keys(seen).forEach(function (v) { add(kind, v, label(v), use.map(function (p) { return String(fn(p)) === v; })); });
    }
    each('length', lengthBucket, function (v) { return 'Posts ' + v + ' long'; });
    each('day', function (p) { return DAYS[new Date(p.date).getDay()]; }, function (v) { return 'Posting on ' + v; });
    each('time', daypart, function (v) { return 'Posting ' + v; });
    var cap = function (p) { return p.noTitle ? '' : p.title; };
    add('title', 'question', 'Titles that ask a question', use.map(function (p) { return /\?/.test(cap(p)); }));
    add('title', 'number', 'Titles with a number', use.map(function (p) { return /\d/.test(cap(p)); }));
    add('title', 'howto', 'Titles that start with “How”', use.map(function (p) { return /^how\b/i.test(cap(p)); }));
    add('title', 'short', 'Titles of 40 characters or fewer', use.map(function (p) { return !p.noTitle && p.title.length <= 40; }));
    add('title', 'personal', 'Titles that say “I” or “my”', use.map(function (p) { return /\b(i|my|i'm|i’m)\b/i.test(cap(p)); }));
    var seen = {}, sets = use.map(function (p) {
      var w = words(cap(p)), s = {};
      w.forEach(function (x, i) { s[x] = 1; if (i) s[w[i - 1] + ' ' + x] = 1; });
      Object.keys(s).forEach(function (x) { seen[x] = (seen[x] || 0) + 1; });
      return s;
    });
    var topicKeys = {};
    Object.keys(seen).filter(function (x) { return seen[x] >= MIN_GROUP && seen[x] <= use.length * 0.6; })
      .sort(function (a, b) { return b.split(' ').length - a.split(' ').length || seen[b] - seen[a] || (a < b ? -1 : 1); })
      .slice(0, 40).forEach(function (x) {
        var flags = sets.map(function (s) { return !!s[x]; }), sig = flags.map(Number).join('');
        if (topicKeys[sig]) return;
        topicKeys[sig] = 1;
        add('topic', x, 'Posts about “' + x + '”', flags);
      });
    tests.forEach(function (t) { t.p = permTest(vals, t.flags, 4000); delete t.flags; });
    /* Benjamini-Hochberg: testing many patterns at once finds flukes, so the bar rises with the count */
    tests.sort(function (a, b) { return a.p - b.p; });
    var m = tests.length, q = 1;
    for (var i = m - 1; i >= 0; i--) { q = Math.min(q, tests[i].p * m / (i + 1)); tests[i].q = q; }
    tests.forEach(function (t) {
      var big = t.ratio >= 1.2 || t.ratio <= 1 / 1.2;
      t.level = big && t.q <= 0.05 ? 'solid' : big && t.p <= 0.01 ? 'early' : 'none';
    });
    var list = tests.filter(function (t) { return t.level !== 'none'; }).sort(function (a, b) {
      return (a.level === 'solid' ? 0 : 1) - (b.level === 'solid' ? 0 : 1) || Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio));
    });
    return { list: list, tested: m, usable: use.length };
  }

  /* ---------- plan ---------- */
  var ANGLES = [
    ['Go deeper', 'Take the one part people reacted to and give it a whole post.'],
    ['Answer the comments', 'Open its comments, pick the question asked most, and answer it.'],
    ['Beginner version', 'Same topic for someone who has never tried it.'],
    ['What went wrong', 'The mistakes or failed attempts behind the original.'],
    ['The update', 'What changed since you posted it, or how it turned out.'],
    ['The other side', 'The strongest case against what you said, taken seriously.']
  ];
  function winner(list, kind) { return list.filter(function (f) { return f.kind === kind && f.ratio > 1; })[0] || null; }
  function breakouts(scored, n) {
    return scored.filter(function (p) { return p.multiple !== null && p.multiple >= 1.5; }).sort(function (a, b) { return b.multiple - a.multiple; }).slice(0, n || 10);
  }
  function plan(scored, found, start, count, perWeek) {
    var hits = breakouts(scored, 6);
    if (!hits.length) hits = scored.filter(function (p) { return p.multiple !== null; }).sort(function (a, b) { return b.multiple - a.multiple; }).slice(0, 3);
    if (!hits.length) return [];
    var len = winner(found.list, 'length'), day = winner(found.list, 'day'), time = winner(found.list, 'time'), topic = winner(found.list, 'topic');
    var title = found.list.filter(function (f) { return f.kind === 'title' && f.ratio > 1; })[0];
    var hour = time ? { late: 1, early: 7, 'late ': 10, afternoon: 14, evening: 18, night: 21 }[/^late at/.test(time.value) ? 'late' : /^early/.test(time.value) ? 'early' : /^late m/.test(time.value) ? 'late ' : time.value.split(' ')[0]] : null;
    var step = 7 / perWeek, s0 = new Date(start); s0.setHours(0, 0, 0, 0);
    if (day) while (DAYS[s0.getDay()] !== day.value) s0.setDate(s0.getDate() + 1);
    var out = [], fits = function (h) { return len && scored.filter(function (p) { return p.format === h.format && lengthBucket(p) === len.value; }).length >= 3; };
    for (var i = 0; i < count; i++) {
      var h = hits[i % hits.length], a = ANGLES[(i + Math.floor(i / hits.length)) % ANGLES.length], d = new Date(s0);
      d.setDate(d.getDate() + Math.round(i * step));
      if (hour !== null) d.setHours(hour);
      out.push({
        id: 'p' + d.getTime() + '-' + i, date: d.getTime(), hasTime: hour !== null, status: 'Idea', title: '',
        angle: a[0], angleNote: a[1], from: h.title, fromMultiple: h.multiple, platform: h.platform, format: h.format,
        length: fits(h) ? len.value : (lengthBucket(h) || ''), topic: topic ? topic.value : '', titleTip: title ? title.label : ''
      });
    }
    return out;
  }
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1'); }
  function ics(items, now) {
    var p2 = function (n) { return ('0' + n).slice(-2); };
    var day = function (d) { return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()); };
    /* lines wrap at 75 bytes; count bytes and never cut a letter or emoji in half */
    var fold = function (l) { var o = '', n = 0; Array.from(l).forEach(function (c) { var u = c.codePointAt(0), b = u < 128 ? 1 : u < 2048 ? 2 : u < 65536 ? 3 : 4; if (n + b > 72) { o += '\r\n '; n = 1; } o += c; n += b; }); return o; };
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Northclerk//Creator Desk//EN'];
    items.forEach(function (it) {
      var d = new Date(it.date), n = new Date(it.date); n.setDate(n.getDate() + 1);
      L.push('BEGIN:VEVENT', 'UID:' + it.id + '@creator-desk', 'DTSTAMP:' + new Date(now || Date.now()).toISOString().replace(/[-:]|\.\d+/g, ''));
      if (it.hasTime) L.push('DTSTART:' + day(d) + 'T' + p2(d.getHours()) + p2(d.getMinutes()) + '00', 'DURATION:PT30M');
      else L.push('DTSTART;VALUE=DATE:' + day(d), 'DTEND;VALUE=DATE:' + day(n));
      L.push('SUMMARY:' + icsEscape('Post: ' + (it.title || it.angle + ' on “' + it.from + '”')), 'DESCRIPTION:' + icsEscape(it.angleNote + (it.length ? '\nLength: ' + it.length : '')), 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  /* ---------- selling ---------- */
  function recent(scored, fmt, n) {
    return scored.filter(function (p) { return p.mature && (!fmt || p.format === fmt); }).sort(function (a, b) { return b.date - a.date; }).slice(0, n || 10);
  }
  function stats(scored, fmt) {
    var r = recent(scored, fmt, 10), v = r.map(function (p) { return p.views; });
    var eng = r.filter(function (p) { return p.views > 0 && p.likes !== null; }).map(function (p) { return ((p.likes || 0) + (p.comments || 0) + (p.shares || 0) + (p.saves || 0)) / p.views; });
    var hasShares = r.some(function (p) { return p.shares !== null; }), hasSaves = r.some(function (p) { return p.saves !== null; });
    return { n: r.length, low: quantile(v, 0.25), mid: median(v), high: quantile(v, 0.75), engagement: eng.length ? median(eng) : null, engagementOf: 'likes and comments' + (hasShares ? ', shares' : '') + (hasSaves ? ', saves' : '') };
  }
  /* round to a price people quote, but never under the least you said you would take */
  function niceRound(x, least) { var s = x < 100 ? 5 : x < 1000 ? 10 : 50, r = Math.max(s, Math.round(x / s) * s); return r < least ? Math.ceil(least / s) * s : r; }
  function rate(st, o) {
    if (!st.n || !st.mid) return null;
    var up = 1 + (o.usage ? o.usagePct / 100 : 0) + (o.exclusive ? o.exclusivePct / 100 : 0) + (o.rush ? o.rushPct / 100 : 0);
    var f = function (v) { return niceRound(Math.max(v / 1000 * o.cpm * up, o.floor * up), o.floor * up); };
    return { low: f(st.low), mid: f(st.mid), high: f(st.high) };
  }
  function compact(n) {
    if (n === null || n === undefined) return '–';
    if (n >= 999500) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 9999.5) return Math.round(n / 1e3) + 'K';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(Math.round(n));
  }
  /* "10 TikTok posts", "3 YouTube Shorts", "1 Instagram photo" */
  function countOf(n, fmt) {
    var own = /(shorts|videos|reels|stories|carousels|photos|posts)$/i.test(fmt);
    if (!own) return n + ' ' + fmt + (n === 1 ? ' post' : ' posts');
    return n + ' ' + (n === 1 ? fmt.replace(/ies$/, 'y').replace(/s$/, '') : fmt);
  }
  function sentence(s) { s = String(s).trim(); return /[.!?…]["”’')]*$/.test(s) ? s : s + '.'; }
  function pitch(o) {
    var L = [];
    L.push('Subject: ' + (o.idea ? o.idea + ' with ' + o.brand : o.brand + ' + ' + o.channel), '');
    L.push('Hi ' + (o.contact || o.brand + ' team') + ',', '');
    L.push('I run ' + o.channel + (o.niche ? ', where I post about ' + o.niche : '') + '.' + (o.why ? ' ' + sentence(o.why) : ''), '');
    if (o.idea) L.push('I would like to make this with you: ' + sentence(o.idea), '');
    if (o.stats && o.stats.n) {
      var st = o.stats, few = st.n < 5;
      L.push((st.n === 1 ? 'My most recent ' + countOf(1, o.format).slice(2) + ' got ' + compact(st.mid) + ' views.' : few ? 'My last ' + countOf(st.n, o.format) + ' got around ' + compact(st.mid) + ' views each.' : 'My last ' + countOf(st.n, o.format) + ' typically get ' + compact(st.mid) + ' views (middle half: ' + compact(st.low) + ' to ' + compact(st.high) + ').') + (o.stats.engagement !== null ? ' Typical engagement is ' + (o.stats.engagement * 100).toFixed(1) + '% (' + o.stats.engagementOf + ', divided by views).' : ''));
      if (o.best) L.push('One that did well: “' + o.best.title + '”, ' + compact(o.best.views) + ' views' + (/^https?:\/\//.test(o.best.url) ? ' (' + o.best.url + ')' : '') + '.');
      L.push('');
    }
    if (o.price) L.push('For one post, my rate is $' + o.price.toLocaleString('en-US') + '. My media kit is attached.', '');
    else L.push('My media kit is attached.', '');
    L.push('Is this something you would like to try? If someone else handles creator work, I would be grateful if you could point me to them.', '', 'Thanks,', o.name || o.channel);
    return L.join('\n');
  }
  function aiBrief(scored, found, profile) {
    var L = ['You are helping me plan content for my channel. Use only the facts below. Do not invent numbers about my channel.', ''];
    L.push('CHANNEL: ' + (profile.channel || 'my channel') + (profile.niche ? ' (' + profile.niche + ')' : ''));
    var top = scored.filter(function (p) { return p.multiple !== null; }).sort(function (a, b) { return b.multiple - a.multiple; });
    L.push('', 'POSTS THAT BEAT MY NORMAL (1.0x = what my posts around that time usually got):');
    top.slice(0, 12).forEach(function (p) { L.push('- ' + p.multiple.toFixed(1) + 'x, ' + compact(p.views) + ' views, ' + p.format + ': ' + p.title.replace(/\s+/g, ' ').slice(0, 160)); });
    L.push('', 'POSTS THAT FELL SHORT:');
    top.slice(-Math.min(8, Math.floor(top.length / 2))).reverse().forEach(function (p) { L.push('- ' + p.multiple.toFixed(1) + 'x, ' + p.format + ': ' + p.title.replace(/\s+/g, ' ').slice(0, 160)); });
    L.push('', 'PATTERNS IN MY NUMBERS:');
    if (!found.list.length) L.push('- None strong enough to trust yet.');
    found.list.slice(0, 10).forEach(function (f) { L.push('- ' + f.label + ': ' + f.ratio.toFixed(1) + 'x the rest (' + f.n + ' posts, ' + (f.level === 'solid' ? 'solid' : 'early sign, may be luck') + ')'); });
    L.push('', 'YOUR JOB:', '1. In three sentences, say what my audience seems to come for.', '2. Give me 10 post ideas that build on what worked. For each: a title in my style, the first line I should say, and which post above it builds on.', '3. Name one thing to stop doing, and the evidence for it.', '4. Tell me which single idea to make first and why.');
    return L.join('\n');
  }

  /* ---------- saved data: check every field before it is used ---------- */
  var STAGES = ['To pitch', 'Pitched', 'Talking', 'Agreed', 'Delivered', 'Paid', 'No'], STATUS = ['Idea', 'Making it', 'Posted'];
  function blank() {
    return { posts: [], plan: [], deals: [], key: '', profile: { channel: '', name: '', niche: '', email: '', followers: '', about: '' }, rate: { cpm: 25, floor: 50, usage: false, usagePct: 30, exclusive: false, exclusivePct: 25, rush: false, rushPct: 20 }, ref: '', lastBackup: 0 };
  }
  /* returns {state, bad}: bad counts what had to be thrown away. A backup with bad > 0 is refused. */
  function clean(o) {
    var b = blank(), bad = 0;
    var num = function (x) { return typeof x === 'number' && isFinite(x); }, str = function (x) { return typeof x === 'string'; }, when = function (x) { return num(x) && Math.abs(x) < 8e15; };
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { state: b, bad: 1 };
    var list = function (k, ok) { if (o[k] === undefined) return; if (!Array.isArray(o[k])) { bad++; return; } o[k].forEach(function (x) { if (x && typeof x === 'object' && ok(x)) b[k].push(x); else bad++; }); };
    list('posts', function (p) { return str(p.platform) && str(p.title) && when(p.date) && num(p.views) && p.views >= 0 && when(p.asOf) && NUMS.every(function (n) { return p[n] === null || p[n] === undefined || num(p[n]); }) && WORDS.every(function (w) { return p[w] === undefined || str(p[w]); }); });
    b.posts = b.posts.map(function (p) { p = Object.assign({}, p); NUMS.forEach(function (n) { if (p[n] === undefined) p[n] = null; }); WORDS.forEach(function (w) { p[w] = p[w] || ''; }); return p; });
    list('plan', function (p) { return str(p.id) && when(p.date) && STATUS.indexOf(p.status) >= 0 && num(p.fromMultiple) && ['title', 'angle', 'angleNote', 'from', 'format'].every(function (k) { return str(p[k]); }) && ['length', 'topic', 'titleTip', 'platform'].every(function (k) { return p[k] === undefined || str(p[k]); }); });
    list('deals', function (d) { return str(d.id) && str(d.brand) && STAGES.indexOf(d.stage) >= 0 && num(d.amount) && (d.next === null || d.next === undefined || when(d.next)) && (d.note === undefined || str(d.note)); });
    b.deals = b.deals.map(function (d) { return d.amount < 0 ? Object.assign({}, d, { amount: 0 }) : d; });
    ['profile', 'rate'].forEach(function (g) {
      if (o[g] === undefined) return;
      if (!o[g] || typeof o[g] !== 'object') { bad++; return; }
      Object.keys(b[g]).forEach(function (k) { var v = o[g][k]; if (v === undefined) return; if (typeof v === typeof b[g][k] && (typeof v !== 'number' || (isFinite(v) && v >= 0))) b[g][k] = v; else bad++; });
    });
    ['key', 'ref'].forEach(function (k) { if (o[k] === undefined) return; if (str(o[k])) b[k] = o[k]; else bad++; });
    if (o.lastBackup !== undefined) { if (when(o.lastBackup)) b.lastBackup = o.lastBackup; else bad++; }
    return { state: b, bad: bad };
  }

  /* ---------- licence keys: signed offline, checked offline ---------- */
  function b64d(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  async function checkKey(key, pub) {
    try {
      var m = /CD1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/.exec(String(key).replace(/\s+/g, ''));
      if (!m) return null;
      var k = await crypto.subtle.importKey('jwk', pub || PUBLIC_KEY, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      var ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, b64d(m[2]), new TextEncoder().encode('CD1.' + m[1]));
      if (!ok) return null;
      var o = JSON.parse(new TextDecoder().decode(b64d(m[1])));
      return o.p === 'creator-desk' ? o : null;
    } catch (e) { return null; }
  }

  /* ---------- made-up sample channel ---------- */
  function sample(now) {
    var r = rng(20261223), out = [], T = {
      bread: ['No knead bread for total beginners', 'I baked sourdough bread for 30 days', 'Why is my bread dense?', '3 bread mistakes I made for years', 'Same day focaccia bread', 'My cheapest sandwich bread', 'How to shape bread without flour everywhere', 'Bread in a cold oven, does it work?', 'Rye bread for people who hate rye', 'I fixed my flat bread'],
      soup: ['Lentil soup from the pantry', 'Tomato soup, 5 ingredients', 'Chicken soup when you are sick', 'Freezer soup starter packs', 'Miso soup in 10 minutes', 'Roasted squash soup', 'White bean soup and toast'],
      kit: ['The only 4 knives I use', 'Cheap pan vs expensive pan', 'Kitchen tour of a tiny rental', 'How I store spices', 'Is an air fryer worth it?', 'What I keep in my freezer'],
      snack: ['Crispy chickpeas', 'Burnt butter popcorn', 'Two minute flatbread snack', 'Pickled onions', 'Garlic toast upgrade', 'Yogurt dip for everything', 'Hot honey', 'Green sauce']
    };
    function push(platform, title, daysAgo, hour, dur, base, mult) {
      var d = new Date(now - daysAgo * DAY); d.setHours(hour, 0, 0, 0);
      var v = Math.round(base * mult * Math.exp((r() - 0.5) * 0.9));
      out.push({ platform: platform, title: title, date: d.getTime(), hasTime: true, views: v, duration: dur, likes: Math.round(v * (0.035 + r() * 0.03)), comments: Math.round(v * (0.003 + r() * 0.004)), shares: platform === 'YouTube' ? null : Math.round(v * 0.006 * (1 + r())), saves: platform === 'YouTube' ? null : Math.round(v * 0.012 * (1 + r())), impressions: null, ctr: null, subs: null, url: '', extId: 'sample-' + out.length, asOf: now });
    }
    var all = [];
    Object.keys(T).forEach(function (k) { T[k].forEach(function (t) { all.push([k, t]); }); });
    for (var i = 0; i < 31; i++) {
      var a = all[(i * 13) % all.length], days = 10 + i * 7, dur = [312, 540, 655, 410, 980][Math.floor(r() * 5)];
      push('YouTube', a[1], days, 12 + Math.floor(r() * 8), dur, 2100 - i * 28, (a[0] === 'bread' ? 2.6 : 1) * (dur > 480 ? 1.25 : 0.95) * (i === 6 ? 3.2 : 1));
    }
    for (i = 0; i < 44; i++) {
      var b = all[(i * 7 + 3) % all.length], hr = [8, 13, 18, 19, 21][Math.floor(r() * 5)], du = [12, 22, 27, 41, 55][Math.floor(r() * 5)];
      push('TikTok', b[1] + (i % 3 ? '' : ' #cooking'), 9 + i * 4, hr, du, 3400 - i * 22, (b[0] === 'bread' ? 2.2 : 1) * (hr === 18 || hr === 19 ? 1.7 : 0.9) * (i === 9 ? 4 : 1));
    }
    return out;
  }

  return {
    FIELDS: FIELDS, DAYS: DAYS, PUBLIC_KEY: PUBLIC_KEY, parseCSV: parseCSV, readZip: readZip, detectMapping: detectMapping, guessPlatform: guessPlatform,
    parseNum: parseNum, parseDuration: parseDuration, parseDate: parseDate, dateOrder: dateOrder, toPosts: toPosts, merge: merge, parseCount: parseCount, decode: decode, headerRow: headerRow, countOf: countOf, clean: clean, blank: blank, STAGES: STAGES, STATUS: STATUS, format: format,
    median: median, quantile: quantile, score: score, findings: findings, permTest: permTest, breakouts: breakouts, plan: plan, ics: ics, stats: stats, recent: recent,
    rate: rate, pitch: pitch, aiBrief: aiBrief, checkKey: checkKey, sample: sample, compact: compact, words: words, lengthBucket: lengthBucket
  };
});
