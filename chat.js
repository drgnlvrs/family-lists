/* ===== List & Item Chat (Dec 5, 2026) - for everyone who uses Lists (admin-only switch: CHAT_ADMIN_ONLY in apps-script/Chat.gs).
 * Every list in a shared group has a List chat, and every item can have its own item talk (personal lists: no chat).
 * Uses the app's own helpers (window.FL from index.html: h, t, modals, toast, post, records) - nothing written twice.
 * Hooks the app calls (window.FLC): chatBtn (top bar), bubble (each item), listUnread + chatOnly + newMsgsLabel (Lists menu),
 * after (every redraw), poll (after every list sync), on + QUICK + HOW (Info guide, only where chat is on).
 * Data: kept on the device (localStorage fl-chat-v1, photos in Cache Storage fl-chat-photos) and in the group's sheet.
 *   pull  every 4 s while a chat is open (that group + who's typing), otherwise after list syncs (all shared groups, 45 s apart).
 *   send  through an outbox, so messages written offline go out when the connection is back.
 * Unread counts: Lists button (dashboard, by message to the dashboard page; installed app icon where the phone supports it),
 * each list (lists with new messages go to the top of Lists), the Chat button, the List chat / Item chats tabs, each item.
 * Alerts: none, except messages marked Urgent (push from the server). Search: the list chat + all its item talks. ===== */
(function () {
  var F = window.FL;
  if (!F) return;
  var h = F.h, t = F.t, tv = F.tv;
  var SKEY = 'fl-chat-v1' + (F.embed ? '-e' : ''), PC = 'fl-chat-photos', EMO_URL = 'https://paraiso2.github.io/emoji/emoji.json';
  /* ST.sp[group] = { since, m: {id: message}, seen: {"lid|iid|pid": read mark} }; q = outbox; my/qs = my read marks (kept / to send) */
  var ST = F.readJSON(SKEY, null) || {};
  ['sp', 'my', 'qs'].forEach(function (k) { if (!ST[k] || typeof ST[k] !== 'object') ST[k] = {}; });
  if (!Array.isArray(ST.q)) ST.q = [];
  function save() { F.writeJSON(SKEY, ST); }
  var S = { open: false, side: false, sp: '', lid: '', iid: '', tab: 'list', from: '', q: null, f: 'all', fold: {}, typers: [], drafts: {}, urg: false, ph: null };
  var el = null, IX = null, ver = 0, sig = '', ftKey = '', typedAt = 0, lastBg = 0, busy = false, sending = false, off = false;
  var PURL = {}, PBLOB = {}, PWANT = {};

  /* ---------- who / where ---------- */
  function on() { var C = F.C(); return !!(C && C.token && C.mode !== 'local'); }
  function chatSp(key) { if (!on()) return null; var s = F.spaceOf(key); return F.isShared(s) ? s : null; }
  function user() { var C = F.C(); return String((C && C.user) || '').trim(); }
  function PID() { return F.me() + '~' + user().toLowerCase(); }
  function myName() { var u = user(); return F.prof().admin ? (u ? u.charAt(0).toUpperCase() + u.slice(1) : 'Admin') : (F.prof().name || u); }
  function cv(lid, iid) { return lid + '|' + (iid || ''); }
  function lang() { return F.U().lang === 'es' ? 'es-MX' : 'en-US'; }
  function list(lid) { var l = F.D().lists[lid]; return l && !l.del ? l : null; }
  function item(iid) { var i = F.D().items[iid]; return i && !i.del ? i : null; }
  function alive(m) {
    if (m.del) return false;
    var D = F.D(), l = D.lists[m.lid], i = m.iid && D.items[m.iid];
    return !(l && l.del) && !(i && i.del); // its list or item deleted on this device: its talk goes too
  }
  function msgs(sp, lid, iid) {
    var s = ST.sp[sp], out = [];
    if (!s) return out;
    for (var id in s.m) { var m = s.m[id]; if (m.lid === lid && (iid === undefined || (m.iid || '') === iid) && alive(m)) out.push(m); }
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  function upto(sp, c) {
    var a = ST.my[sp + '|' + c] || 0, s = ST.sp[sp], r = s && s.seen[c + '|' + PID()];
    return r && r.u > a ? r.u : a;
  }
  function listName(sp, lid) { var l = list(lid); if (l) return F.lname(l, F.U().lang); var x = (idx().sp[sp] || {})[lid]; return x ? x.ln : ''; }
  function itemName(iid, m) { var i = item(iid); return i ? F.iname(i, F.U().lang) : (m && m.it) || ''; }

  /* ---------- unread counts (rebuilt only when something changed) ---------- */
  function idx() {
    if (IX) return IX;
    IX = { tot: 0, sp: {}, key: '' };
    var pid = PID(), keys = [];
    Object.keys(ST.sp).forEach(function (sp) {
      if (!chatSp(sp)) return;
      var L = IX.sp[sp] = {}, ms = ST.sp[sp].m, up = {};
      for (var id in ms) {
        var m = ms[id];
        if (!alive(m)) continue;
        var c = cv(m.lid, m.iid);
        if (!(c in up)) up[c] = upto(sp, c);
        var x = L[m.lid] || (L[m.lid] = { n: 0, lnn: 0, inn: 0, cnt: 0, it: {}, ln: '', lnAt: 0 }), un = m.pid !== pid && m.at > up[c] ? 1 : 0;
        if (m.at > x.lnAt) { x.lnAt = m.at; x.ln = m.ln; }
        x.cnt++; x.n += un; IX.tot += un;
        if (m.iid) {
          var it = x.it[m.iid] || (x.it[m.iid] = { n: 0, t: 0, last: null });
          it.t++; it.n += un; x.inn += un;
          if (!it.last || m.at > it.last.at) it.last = m;
        } else x.lnn += un;
      }
      Object.keys(L).forEach(function (lid) {
        var x = L[lid]; keys.push(sp + lid + x.n + '.' + x.cnt);
        Object.keys(x.it).forEach(function (i) { keys.push(i + x.it[i].n + '.' + x.it[i].t); });
      });
    });
    IX.key = keys.join(',');
    return IX;
  }
  function stat(sp, lid) { return (idx().sp[sp] || {})[lid] || null; }
  function listUnread(lid, sp) { var x = chatSp(sp) && stat(sp, lid); return x ? x.n : 0; }
  var lastB = -1;
  function publish() { // Lists button on the dashboard + the installed app's icon
    var n = on() ? idx().tot : 0;
    if (n === lastB) return;
    lastB = n;
    if (F.embed && window.parent !== window) try { window.parent.postMessage({ fl: 'unread', n: n }, '*'); } catch (e) {}
    try { if (navigator.setAppBadge) { if (n) navigator.setAppBadge(n); else navigator.clearAppBadge(); } } catch (e) {}
  }
  function changed() {
    ver++;
    var k0 = IX ? IX.key : null; IX = null;
    if (k0 !== idx().key) F.render(); // list badges changed: redraw (render calls after -> paint)
    else if (S.open) paint();
    else publish();
  }

  /* ---------- server ---------- */
  function call(b) { var C = F.C(); b.action = 'chat'; b.token = C.token; b.user = user(); return F.post(C.url, b); }
  function openConv() { return S.open && S.q === null && (S.iid || S.tab === 'list') ? cv(S.lid, S.iid) : ''; }
  function pull(only) {
    if (!on() || busy || off || !navigator.onLine) return;
    var keys = only && S.open ? [S.sp] : F.spaces().filter(F.isShared).map(function (s) { return s.key; });
    if (!keys.length) return;
    if (!only) { if (Date.now() - lastBg < 45000) return; lastBg = Date.now(); }
    var spaces = {}, seen = [], c = openConv();
    keys.forEach(function (k) { spaces[k] = (ST.sp[k] || {}).since || 0; });
    Object.keys(ST.qs).forEach(function (k) { var p = k.split('|'); if (spaces.hasOwnProperty(p[0])) seen.push({ sp: p[0], c: p[1] + '|' + p[2], u: ST.qs[k] }); });
    var o = c && spaces.hasOwnProperty(S.sp) ? { sp: S.sp, c: c } : null;
    busy = true;
    call({ op: 'pull', spaces: spaces, seen: seen, open: o, typing: o && Date.now() - typedAt < 4500 ? o : null }).then(function (r) {
      busy = false;
      if (!r || !r.ok) { if (r && r.error === 'OFF') off = true; return; }
      seen.forEach(function (x) { var k = x.sp + '|' + x.c; if (ST.qs[k] === x.u) delete ST.qs[k]; });
      Object.keys(r.sp || {}).forEach(function (k) {
        var x = r.sp[k];
        if (x.gone) { delete ST.sp[k]; return; }
        var s = ST.sp[k] || (ST.sp[k] = { since: 0, m: {}, seen: {} });
        (x.msgs || []).forEach(function (m) { s.m[m.id] = m; });
        (x.seen || []).forEach(function (y) { s.seen[y.c + '|' + y.pid] = y; });
        if (x.now > s.since) s.since = x.now;
      });
      var ty = (r.typers || []).join('|'), was = S.typers.join('|');
      S.typers = r.typers || [];
      if (got(r) || ty !== was) { save(); changed(); }
    }, function () { busy = false; });
    flush();
  }
  function got(r) { return Object.keys(r.sp || {}).some(function (k) { var x = r.sp[k]; return x.gone || (x.msgs && x.msgs.length) || (x.seen && x.seen.length); }); }
  function b64(blob) { return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); }; fr.readAsDataURL(blob); }); }
  function flush() {
    if (sending || !ST.q.length || !navigator.onLine || !on()) return;
    sending = true;
    var q = ST.q[0], s = ST.sp[q.sp], lm = s && s.m[q.id];
    (q.ph ? (PBLOB[q.id] ? Promise.resolve(PBLOB[q.id]) : photoGet(q.id)) : Promise.resolve(null)).then(function (blob) {
      if (q.ph && !blob) return { ok: false, error: 'BAD' }; // the photo is gone from this device
      var m = { id: q.id, lid: q.lid, iid: q.iid, text: q.text, urg: q.urg, ln: q.ln, it: q.it, at: q.at };
      if (!blob) return call({ op: 'send', sp: q.sp, m: m });
      return b64(blob).then(function (d) { m.ph = { b64: d, type: blob.type || 'image/jpeg', w: q.ph[0], h: q.ph[1] }; return call({ op: 'send', sp: q.sp, m: m }); });
    }).then(function (r) {
      sending = false;
      if (r && r.ok) {
        ST.q.shift();
        if (lm) { delete lm._p; lm.s = r.s; if (r.ph) lm.ph = r.ph; }
        save(); changed();
        if (lm && lm.url) call({ op: 'preview', sp: q.sp, id: q.id }).then(function (p) { if (p && p.ok) { lm.lt = p.lt; lm.ld = p.ld; lm.li = p.li; save(); changed(); } }, function () {});
        flush();
      } else if (r && r.error && r.error !== 'AUTH' && r.error !== 'SERVER') { // can't be sent: keep it, marked
        ST.q.shift(); if (lm) { delete lm._p; lm._f = 1; } save(); changed(); flush();
      }
    }, function () { sending = false; });
  }

  /* ---------- photos: kept on the device; others' photos come from the server once ---------- */
  function pkey(id) { return new URL('chat-photo/' + id, location.href).href; }
  function photoPut(id, blob) {
    if (!window.caches) return Promise.resolve();
    return caches.open(PC).then(function (c) { return c.put(pkey(id), new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } })); }).catch(function () {});
  }
  function photoGet(id) {
    if (!window.caches) return Promise.resolve(null);
    return caches.open(PC).then(function (c) { return c.match(pkey(id)); }).then(function (r) { return r ? r.blob() : null; }).catch(function () { return null; });
  }
  function photoUrl(sp, m) {
    if (PURL[m.id]) return PURL[m.id];
    if (PWANT[m.id] && Date.now() - PWANT[m.id] < 30000) return null;
    PWANT[m.id] = Date.now();
    photoGet(m.id).then(function (b) {
      if (b || !m.ph || m.ph === 'local' || !navigator.onLine) return b;
      return call({ op: 'photo', sp: sp, id: m.id }).then(function (r) {
        if (!r || !r.ok) return null;
        var bin = atob(r.b64), u = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        var blob = new Blob([u], { type: r.type || 'image/jpeg' });
        return photoPut(m.id, blob).then(function () { return blob; });
      });
    }).then(function (b) { if (b) { PURL[m.id] = URL.createObjectURL(b); sig = ''; if (S.open) paintBody(); } }, function () {});
    return null;
  }
  function viewer(src) {
    var v = h('div', { class: 'cht-view', role: 'dialog', 'aria-modal': 'true', onclick: function (e) { if (e.target === v) v.remove(); } },
      h('img', { src: src, alt: t('Photo') }), h('button', { type: 'button', class: 'cht-hb', 'aria-label': t('Close'), onclick: function () { v.remove(); } }, sv('x', 22)));
    document.body.append(v);
  }

  /* ---------- small pieces ---------- */
  var SV = { back: '<path d="M15 18l-6-6 6-6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    cam: '<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4 4 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>' };
  function sv(n, z) { var s = document.createElement('span'); s.style.display = 'inline-flex'; s.innerHTML = '<svg viewBox="0 0 24 24" width="' + (z || 20) + '" height="' + (z || 20) + '" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SV[n] + '</svg>'; return s; }
  function badge(n) { return n ? h('span', { class: 'cbadge' }, n > 99 ? '99+' : n) : null; }
  function tm(ms) { return new Date(ms).toLocaleTimeString(lang(), { hour: 'numeric', minute: '2-digit' }); }
  function dayKey(ms) { var d = new Date(ms); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function dayName(ms) {
    var k = dayKey(ms);
    if (k === dayKey(Date.now())) return t('Today');
    if (k === dayKey(Date.now() - 864e5)) return t('Yesterday');
    return new Date(ms).toLocaleDateString(lang(), { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function shortDate(ms) { return dayKey(ms) === dayKey(Date.now()) ? tm(ms) : new Date(ms).toLocaleDateString(lang(), { month: 'short', day: 'numeric' }); }
  function people(s) {
    var o = ((s && s.members) || []).filter(function (m) { return m.key !== F.me(); }).map(function (m) { return m.name; });
    if (!o.length) return t('Just you');
    if (o.length === 1) return tv('You and {x}', { x: o[0] });
    if (o.length === 2) return tv('You, {x} and {y}', { x: o[0], y: o[1] });
    return tv('You and {n} others', { n: o.length });
  }
  function fold(s) { return String(s || '').split('').map(function (c) { var d = c.normalize('NFD').charAt(0).toLowerCase(); return d.length === 1 ? d : c; }).join(''); }
  function hl(s, q) { // text with the search matches marked
    if (!q) return [s];
    var f = fold(s), out = [], at = 0, i;
    while ((i = f.indexOf(q, at)) !== -1) { if (i > at) out.push(s.slice(at, i)); out.push(h('mark', {}, s.slice(i, i + q.length))); at = i + q.length; }
    if (at < s.length) out.push(s.slice(at));
    return out;
  }
  var URLRE = /(https?:\/\/[^\s<>"]+)/gi;
  function rich(text, q) { // clickable links + marked matches
    var out = [];
    String(text || '').split(URLRE).forEach(function (p, i) {
      if (!p) return;
      if (i % 2) {
        var u = p.replace(/[).,!?]+$/, ''), short = u.replace(/^https?:\/\/(www\.)?/i, '');
        out.push(h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, short.length > 38 ? short.slice(0, 36) + '…' : short));
        if (p.length > u.length) out.push(p.slice(u.length));
      } else out.push.apply(out, hl(p, q));
    });
    return out;
  }
  function seenOf(sp, c) { // others' read marks for a conversation
    var s = ST.sp[sp], out = [], pre = c + '|', me = PID();
    if (s) for (var k in s.seen) if (k.indexOf(pre) === 0 && s.seen[k].pid !== me) out.push(s.seen[k]);
    return out;
  }

  /* ---------- open / close / layout ---------- */
  function wide() { return window.innerWidth >= 760; }
  function app() { return document.querySelector('.app'); }
  function openChat(sp, lid, iid, from) {
    if (!chatSp(sp)) return;
    F.closeMenu(); F.closeModal();
    var c = F.cur();
    Object.assign(S, { open: true, sp: sp, lid: lid, iid: iid || '', tab: iid ? 'items' : 'list', from: from || '', q: null, f: 'all', fold: {}, flash: '' });
    S.side = wide() && !!(c && c.id === lid);
    if (!el) el = h('section', { class: 'cht', role: 'region', 'aria-label': t('Chat') });
    app().append(el);
    sig = ''; ftKey = '';
    F.render(); // draws the list (and, through after(), the chat)
    pull(true);
    clearInterval(S.tmr);
    S.tmr = setInterval(function () { if (!S.open) return clearInterval(S.tmr); if (document.visibilityState === 'visible') pull(true); }, 4000);
  }
  function closeChat(quiet) {
    stopMic();
    S.open = false; S.side = false; clearInterval(S.tmr);
    if (el) el.remove();
    el = null; ftKey = '';
    var a = app(); if (a) a.classList.remove('cw');
    if (quiet) setTimeout(F.render, 0); else F.render();
  }
  function back() {
    if (S.q !== null) S.q = null;
    else if (S.iid && (S.side || S.from !== 'bubble')) { S.iid = ''; S.tab = 'items'; }
    else return closeChat();
    sig = ''; paint();
  }
  function after(l) { // every redraw of the list
    if (!S.open) return publish();
    if (S.side && (!l || l.id !== S.lid)) { // another list picked while the chat is beside it: follow it (or close)
      if (l && chatSp(l.sp)) Object.assign(S, { sp: l.sp, lid: l.id, iid: '', tab: 'list', q: null, fold: {} });
      else return closeChat(true);
    }
    if (!chatSp(S.sp) || (!list(S.lid) && !stat(S.sp, S.lid))) return closeChat(true);
    if (S.iid && !item(S.iid) && F.D().items[S.iid]) { S.iid = ''; S.tab = 'items'; } // that item was just deleted
    IX = null; sig = ''; paint();
  }
  window.addEventListener('resize', function () {
    if (!S.open) return;
    var c = F.cur(), side = wide() && !!(c && c.id === S.lid);
    if (side !== S.side) { S.side = side; F.render(); }
  });

  /* ---------- drawing the chat ---------- */
  function markRead() { // the open conversation is on screen: everything in it is read
    var c = openConv();
    if (!c || document.visibilityState !== 'visible') return false;
    var ms = msgs(S.sp, S.lid, S.iid), me = PID(), last = 0;
    ms.forEach(function (m) { if (m.pid !== me && m.at > last) last = m.at; });
    if (!last || last <= upto(S.sp, c)) return false;
    ST.my[S.sp + '|' + c] = last; ST.qs[S.sp + '|' + c] = last; save();
    return true;
  }
  function paint() {
    if (!S.open || !el) return;
    var a = app();
    el.className = 'cht ' + (S.side ? 'side' : 'full');
    if (a) a.classList.toggle('cw', S.side);
    if (markRead()) { IX = null; setTimeout(F.render, 0); } // list badges drop
    var keepHd = S.q !== null && el.querySelector('.cht-srch');
    if (!keepHd) paintHd();
    paintPin();
    var c = openConv();
    if (c !== ftKey) { paintFt(c); ftKey = c; }
    paintBody();
    publish();
  }
  function paintHd() {
    var s = F.spaceOf(S.sp), x = stat(S.sp, S.lid) || { lnn: 0, inn: 0 }, hd = el.querySelector('.cht-hd') || h('div', { class: 'cht-hd' });
    var showBack = !S.side || S.iid || S.q !== null, title, sub;
    if (S.q !== null) { title = t('Search'); sub = listName(S.sp, S.lid) + ' · ' + t('Updates as you type'); }
    else if (S.iid) { title = itemName(S.iid, (x.it && x.it[S.iid] || {}).last); sub = t('Item talk') + ' · ' + people(s); }
    else { title = listName(S.sp, S.lid) + ' · ' + t('Chat'); sub = (s ? F.gTitle(s) + ' · ' : '') + people(s); }
    fill(hd, h('div', { class: 'cht-r1' },
        showBack ? h('button', { type: 'button', class: 'cht-hb bk', 'aria-label': t('Back'), onclick: back }, sv('back', 24)) : h('span', { 'aria-hidden': 'true', style: 'font-size:1.4rem' }, '🌅'),
        h('div', { class: 'cht-ttl' }, h('b', {}, title), h('span', {}, sub)),
        S.q === null ? h('button', { type: 'button', class: 'cht-hb', 'aria-label': t('Search this chat'), onclick: function () { S.q = ''; sig = ''; paint(); var i = el.querySelector('.cht-srch input'); if (i) i.focus(); } }, sv('search')) : null,
        S.side ? h('button', { type: 'button', class: 'cht-hb', 'aria-label': t('Hide chat'), title: t('Hide chat'), onclick: function () { closeChat(); } }, sv('x')) : null),
      S.q !== null ? [h('div', { class: 'cht-srch' }, h('input', { type: 'search', value: S.q, placeholder: '🔍 ' + t('Search this list\'s chats'), 'aria-label': t('Search this chat'),
          oninput: function (e) { S.q = e.target.value; paintBody(); } })),
        h('div', { class: 'cht-flt', role: 'group' }, [['all', 'All'], ['list', 'List chat'], ['items', 'Item chats'], ['photos', 'Photos'], ['links', 'Links']].map(function (f) {
          return h('button', { type: 'button', 'aria-pressed': S.f === f[0] ? 'true' : 'false', onclick: function (e) {
            S.f = f[0]; e.currentTarget.parentNode.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); }); paintBody(); } }, t(f[1]));
        }))]
      : !S.iid ? h('div', { class: 'cht-tabs', role: 'tablist' },
        h('button', { type: 'button', role: 'tab', 'aria-pressed': S.tab === 'list' ? 'true' : 'false', onclick: function () { S.tab = 'list'; paint(); } }, '💬 ' + t('List chat'), badge(x.lnn)),
        h('button', { type: 'button', role: 'tab', 'aria-pressed': S.tab === 'items' ? 'true' : 'false', onclick: function () { S.tab = 'items'; paint(); } }, '🧩 ' + t('Item chats'), badge(x.inn))) : null);
    if (!hd.parentNode) el.prepend(hd);
  }
  function fill(n) { F.fill.apply(null, arguments); return n; }
  function paintPin() {
    var old = el.querySelector('.cht-pin');
    if (!S.iid || S.q !== null) { if (old) old.remove(); return; }
    var it = item(S.iid), g = it && it.gid && F.D().groups[it.gid], x = stat(S.sp, S.lid), last = x && x.it[S.iid] && x.it[S.iid].last;
    var pin = h('div', { class: 'cht-pin' },
      h('span', { class: 'bx' + (it && it.done ? ' on' : ''), 'aria-hidden': 'true' }, it && it.done ? '✓' : ''),
      h('span', { class: 'nm' }, h('b', {}, itemName(S.iid, last)),
        h('span', {}, (g && !g.del ? F.gname(g, F.U().lang) : t('No section')) + (it && it.by ? ' · ' + t('added by') + ' ' + it.by : '') + ' · 📌 ' + t('item talk'))),
      it ? h('button', { type: 'button', onclick: seeInList }, t('See in list')) : null);
    if (old) old.replaceWith(pin); else el.querySelector('.cht-hd').after(pin);
  }
  function seeInList() {
    var iid = S.iid, lid = S.lid, sp = S.sp;
    if (!S.side) closeChat();
    var c = F.cur(); if (!c || c.id !== lid) F.show(lid, sp);
    setTimeout(function () {
      var r = document.querySelector('#content .item[data-iid="' + iid + '"]');
      if (!r) return F.toast(F.U().shop[lid] ? F.t('That item is checked. Turn off Shopping mode to see it.') : t('That item is checked and hidden. Tap the eye on its section to show it.'), false);
      r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('flash');
      setTimeout(function () { r.classList.remove('flash'); }, 3400);
    }, 60);
  }
  function paintBody() {
    var body = el.querySelector('.cht-body');
    if (!body) { body = h('div', { class: 'cht-body', 'aria-live': 'polite' }); el.querySelector('.cht-qr') ? el.querySelector('.cht-qr').before(body) : el.append(body); }
    var mode = S.q !== null ? 'q' : S.iid ? 'i' : S.tab;
    var k = [mode, S.lid, S.iid, S.q, S.f, ver, S.typers.join(), JSON.stringify(S.fold), F.U().lang].join('~');
    if (k === sig) return;
    var fresh = sig.split('~').slice(0, 3).join('~') !== k.split('~').slice(0, 3).join('~');
    var atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 60;
    sig = k;
    if (mode === 'q') fill(body, searchNodes());
    else if (mode === 'items') fill(body, itemRows());
    else fill(body, convNodes());
    if (S.flash) {
      var f = body.querySelector('#cm-' + S.flash); S.flash = '';
      if (f) { f.scrollIntoView({ block: 'center' }); f.classList.add('flash'); setTimeout(function () { f.classList.remove('flash'); }, 3400); }
    } else if (mode !== 'q' && mode !== 'items' && (fresh || atEnd)) body.scrollTop = body.scrollHeight;
    else if (fresh) body.scrollTop = 0;
  }
  function convNodes() {
    var ms = msgs(S.sp, S.lid, S.iid), c = cv(S.lid, S.iid), out = [], days = [], by = {};
    ms.forEach(function (m) { var k = dayKey(m.at); if (!by[k]) { by[k] = []; days.push(k); } by[k].push(m); });
    var me = PID(), mine = ms.filter(function (m) { return m.pid === me && !m._p && !m._f; }), lastMine = mine[mine.length - 1];
    var seen = lastMine ? seenOf(S.sp, c).filter(function (r) { return r.u >= lastMine.at; }) : [];
    days.forEach(function (k, i) {
      var open = S.fold.hasOwnProperty(k) ? S.fold[k] : (k === dayKey(Date.now()) || i === days.length - 1);
      out.push(h('button', { type: 'button', class: 'cht-day', 'aria-expanded': open ? 'true' : 'false', onclick: function () { S.fold[k] = !open; paintBody(); } },
        dayName(by[k][0].at) + (open ? ' ▾' : ' ▸ (' + by[k].length + ')')));
      if (open) by[k].forEach(function (m) { out.push(msgNode(m, m === lastMine ? seen : null)); });
    });
    if (S.typers.length) out.push(h('div', { class: 'cht-typ' }, h('span', { class: 'cht-av' }, S.typers[0].charAt(0).toUpperCase()),
      h('span', { class: 'bb', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', {}, tv('{x} is typing…', { x: S.typers.join(', ') }))));
    if (!ms.length) out.push(h('div', { class: 'cht-empty' }, S.iid ? t('No messages about this item yet. Start the talk below 👇') : t('No messages yet. Say hi 👋')));
    return out;
  }
  function msgNode(m, seen, q) {
    var mine = m.pid === PID(), pd = String(m.pd || '').split(','), src = m.ph ? photoUrl(S.sp, m) : null;
    var photo = m.ph ? h('button', { type: 'button', class: 'cht-img' + (src ? '' : ' wait'), 'aria-label': t('Open photo full screen'), onclick: function () { if (src) viewer(src); } },
      src ? h('img', { src: src, alt: t('Photo'), width: pd[0] || null, height: pd[1] || null, loading: 'lazy' }) : '📷 ' + t('Loading photo…')) : null;
    var card = m.url && (m.lt || m.ld) ? h('a', { class: 'cht-card', href: m.url, target: '_blank', rel: 'noopener noreferrer' },
      m.li ? h('img', { src: m.li, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('i'), h('span', {}, h('b', {}, m.lt || m.ld), h('span', {}, m.ld + ' · ' + t('tap to open')))) : null;
    var bub = h('div', { class: 'cht-bub' + (photo ? ' ph' : '') }, m.urg ? h('span', { class: 'cht-urg' }, '❗ ' + t('Urgent')) : null, photo,
      m.text ? (photo ? h('div', { class: 'cap' }, rich(m.text, q)) : rich(m.text, q)) : null, card);
    var status = m._f ? '⚠️ ' + t('Not sent') : m._p ? '🕓 ' + t('Sending…') : seen && seen.length ? null : '✓ ' + t('Sent');
    if (mine) return h('div', { class: 'cht-m me', id: 'cm-' + m.id }, bub,
      h('div', { class: 'cht-meta' }, tm(m.at), ' · ', status || h('span', { class: 'sn' }, '✓✓ ' + t('Seen') + ' ' + tm(Math.min.apply(null, seen.map(function (r) { return r.at; }))) + (seen.length > 1 ? ' · ' + seen.length : ''))));
    return h('div', { class: 'cht-m', id: 'cm-' + m.id }, h('span', { class: 'cht-av', 'aria-hidden': 'true' }, String(m.name || '?').charAt(0).toUpperCase()),
      h('div', { class: 'cht-col' }, bub, h('div', { class: 'cht-meta' }, (m.name || '') + ' · ' + tm(m.at))));
  }
  function preview(m) { return (m.pid === PID() ? t('You') : m.name) + ': ' + (m.text || '📷 ' + t('Photo')); }
  function itemRows() {
    var x = stat(S.sp, S.lid), ids = x ? Object.keys(x.it) : [], D = F.D();
    ids.sort(function (a, b) { return x.it[b].last.at - x.it[a].last.at; });
    var out = [h('div', { class: 'cht-hint' }, t('Tap “+ talk” next to any item to start a talk about it.'))];
    if (!ids.length) out.push(h('div', { class: 'cht-empty' }, t('No item talks yet.')));
    ids.forEach(function (iid) {
      var s = x.it[iid], it = item(iid), g = it && it.gid && D.groups[it.gid];
      out.push(h('button', { type: 'button', class: 'cht-row', onclick: function () { S.iid = iid; S.from = 'tab'; sig = ''; paint(); } },
        h('span', { class: 'rt' }, h('span', { class: 'r1' }, h('b', {}, '🧩 ' + itemName(iid, s.last)), h('span', { class: 'dt' }, shortDate(s.last.at))),
          h('span', { class: 'sec' }, g && !g.del ? F.gname(g, F.U().lang) : t('No section')), h('span', { class: 'pv' }, preview(s.last))),
        badge(s.n)));
    });
    return out;
  }
  function searchNodes() {
    var q = fold(S.q.trim()), f = S.f, all = msgs(S.sp, S.lid);
    var hits = all.filter(function (m) {
      if ((f === 'list' && m.iid) || (f === 'items' && !m.iid) || (f === 'photos' && !m.ph) || (f === 'links' && !m.url)) return false;
      if (!q) return f === 'photos' || f === 'links';
      return fold((m.text || '') + ' ' + (m.lt || '') + ' ' + (m.iid ? itemName(m.iid, m) : '')).indexOf(q) !== -1;
    }).reverse();
    if (!q && f !== 'photos' && f !== 'links') return [h('div', { class: 'cht-empty' }, t('Type to search this list\'s chat and all its item talks.'))];
    var out = [h('div', { class: 'cht-hint' }, hits.length === 1 ? t('1 match in this list') : tv('{n} matches in this list', { n: hits.length }))];
    hits.slice(0, 200).forEach(function (m) {
      out.push(h('button', { type: 'button', class: 'cht-row', onclick: function () { jump(m); } },
        h('span', { class: 'rt' }, h('span', { class: 'r1' }, h('b', {}, m.iid ? hl('🧩 ' + itemName(m.iid, m), q) : '💬 ' + t('List chat')), h('span', { class: 'dt' }, (m.pid === PID() ? t('You') : m.name) + ' · ' + shortDate(m.at))),
          h('span', { class: 'pv full' }, m.ph ? '📷 ' : '', m.text ? hl(m.text, q) : t('Photo'))),
        h('span', { class: 'go' }, t('Jump to') + ' ›')));
    });
    return out;
  }
  function jump(m) {
    Object.assign(S, { q: null, iid: m.iid || '', tab: m.iid ? 'items' : 'list', from: 'tab', flash: m.id });
    S.fold[dayKey(m.at)] = true; sig = ''; paint();
  }

  /* ---------- writing: quick replies, Urgent, photo, emoji, voice-to-text, send ---------- */
  var QR = [['👍 Sounds good', '👍 Me parece bien'], ['On it!', '¡En eso estoy!'], ['Thanks! 🙏', '¡Gracias! 🙏'], ['📅 When?', '📅 ¿Cuándo?']];
  function paintFt(c) {
    stopMic();
    ['.cht-qr', '.cht-ft'].forEach(function (s) { var o = el.querySelector(s); if (o) o.remove(); });
    if (!c) return;
    var es = F.U().lang === 'es';
    var urg = h('button', { type: 'button', class: 'urg', 'aria-pressed': S.urg ? 'true' : 'false', title: t('Urgent sends a notification to everyone in the group'),
      onclick: function () { S.urg = !S.urg; urg.setAttribute('aria-pressed', S.urg ? 'true' : 'false'); snd.classList.toggle('urg', S.urg); if (S.urg) F.toast(t('Urgent is on: everyone else in the group gets a notification for your next message.'), false); } }, '❗ ' + t('Urgent'));
    var qr = h('div', { class: 'cht-qr' }, urg, QR.map(function (r) { return h('button', { type: 'button', onclick: function () { send(es ? r[1] : r[0]); } }, es ? r[1] : r[0]); }));
    var ta = h('textarea', { id: 'cht-tx', rows: '1', placeholder: S.iid ? t('About this item…') : t('Message the list'), 'aria-label': t('Message'),
      oninput: function () { grow(); S.drafts[c] = ta.value; typedAt = Date.now(); },
      onkeydown: function (e) { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); send(); } } });
    ta.value = S.drafts[c] || '';
    function grow() { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 4, 150) + 'px'; }
    var file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: function () { var f0 = file.files[0]; file.value = ''; if (f0) pickPhoto(f0); } });
    var mic = h('button', { type: 'button', class: 'cht-ib', 'aria-label': t('Voice to text'), title: t('Voice to text'), onclick: function () { voice(mic, ta, grow); } }, sv('mic'));
    var snd = h('button', { type: 'button', class: 'cht-ib snd' + (S.urg ? ' urg' : ''), 'aria-label': t('Send'), onclick: function () { send(); } }, sv('send'));
    var ft = h('div', { class: 'cht-ft' }, h('div', { class: 'cht-phw-slot' }),
      h('div', { class: 'cht-in' },
        h('button', { type: 'button', class: 'cht-ib', 'aria-label': t('Add a photo'), title: t('Add a photo'), onclick: function () { file.click(); } }, sv('cam')), file,
        h('div', { class: 'cht-tb' }, ta, h('button', { type: 'button', class: 'emo', 'aria-label': t('Emojis'), onclick: function () { emoji(ft, ta, grow); } }, sv('smile', 22))),
        mic, snd));
    el.append(qr, ft);
    paintPh();
    setTimeout(grow, 0);
  }
  function pickPhoto(file) {
    var slot = el && el.querySelector('.cht-phw-slot');
    if (slot) fill(slot, h('div', { class: 'cht-phw' }, h('span', {}, '📷 ' + t('Getting the photo ready…'))));
    window.FLP.prep(file).then(function (p) { setPh(p); }, function () { S.ph = null; paintPh(); F.toast(t('That photo could not be opened.'), false); });
  }
  function setPh(p) { if (S.ph && S.ph.url) URL.revokeObjectURL(S.ph.url); S.ph = p; if (p) p.url = URL.createObjectURL(p.blob); paintPh(); }
  function paintPh() {
    var slot = el && el.querySelector('.cht-phw-slot');
    if (!slot) return;
    if (!S.ph) return fill(slot);
    fill(slot, h('div', { class: 'cht-phw' }, h('img', { src: S.ph.url, alt: t('Photo') }), h('span', {}, t('Photo ready. Add a note if you like, then send.')),
      h('button', { type: 'button', 'aria-label': t('Turn'), onclick: function () { window.FLP.turn(S.ph.blob).then(setPh); } }, '↻ ' + t('Turn')),
      h('button', { type: 'button', 'aria-label': t('Remove photo'), onclick: function () { setPh(null); } }, '✕')));
  }
  function send(text) {
    if (!S.open) return;
    var c = openConv(), ta = el.querySelector('#cht-tx'), quick = text != null;
    text = String(quick ? text : (ta ? ta.value : '')).trim();
    var ph = quick ? null : S.ph;
    if (!c || (!text && !ph)) return;
    var s = ST.sp[S.sp] || (ST.sp[S.sp] = { since: 0, m: {}, seen: {} }), id = F.uid('m'), l = list(S.lid), it = S.iid ? item(S.iid) : null, x = stat(S.sp, S.lid);
    var m = { id: id, lid: S.lid, iid: S.iid, pid: PID(), by: F.me(), name: myName(), text: text, ph: ph ? 'local' : '', pd: ph ? ph.w + ',' + ph.h : '',
      url: ((text.match(URLRE) || [''])[0]).replace(/[).,!?]+$/, ''), lt: '', ld: '', li: '', urg: S.urg ? 1 : 0,
      ln: l ? l.name : (x ? x.ln : ''), it: it ? it.text : (S.iid && x && x.it[S.iid] ? x.it[S.iid].last.it : ''), at: Date.now(), s: 0, del: 0, _p: 1 };
    s.m[id] = m;
    ST.q.push({ sp: S.sp, id: id, lid: m.lid, iid: m.iid, text: text, urg: m.urg, ln: m.ln, it: m.it, at: m.at, ph: ph ? [ph.w, ph.h] : null });
    if (ph) { PBLOB[id] = ph.blob; PURL[id] = ph.url; photoPut(id, ph.blob); S.ph = null; }
    if (!quick && ta) { ta.value = ''; ta.style.height = 'auto'; S.drafts[c] = ''; }
    if (S.urg) { S.urg = false; ftKey = ''; }
    paintPh();
    save(); sig = ''; changed(); flush();
    var b = el && el.querySelector('.cht-body'); if (b) b.scrollTop = b.scrollHeight;
  }
  /* Voice to text: the phone's or browser's own free speech typing (nothing is recorded or sent as audio). */
  var REC = null;
  function stopMic() { if (REC) { try { REC.stop(); } catch (e) {} REC = null; } }
  function voice(btn, ta, grow) {
    var R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return F.toast(t('Voice typing isn\'t available here. Tap the microphone on your keyboard instead.'), false);
    if (REC) return stopMic();
    var r = new R(), base = ta.value ? ta.value.replace(/\s*$/, ' ') : '';
    r.lang = lang(); r.interimResults = true; r.continuous = false;
    r.onresult = function (e) { var s = ''; for (var i = 0; i < e.results.length; i++) s += e.results[i][0].transcript; ta.value = base + s; grow(); S.drafts[openConv()] = ta.value; typedAt = Date.now(); };
    r.onend = function () { REC = null; btn.classList.remove('on'); };
    r.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') F.toast(t('The microphone is blocked here. Allow it, or tap the microphone on your keyboard instead.'), false); };
    REC = r; btn.classList.add('on');
    try { r.start(); } catch (e) { REC = null; btn.classList.remove('on'); }
  }
  /* Emojis: the dashboard chat's full list (English + Spanish search words), loaded the first time; recently used first. */
  var EMO = null;
  function emoji(ft, ta, grow) {
    var old = ft.querySelector('.cht-emo'); if (old) return old.remove();
    var recent = F.readJSON('fl-emo', ['👍', '❤️', '😂', '🙏', '🎉', '✅', '😊', '👀']);
    var grid = h('div', { class: 'eg' }), q = h('input', { type: 'search', placeholder: '🔍 ' + t('Search emojis'), 'aria-label': t('Search emojis'), oninput: draw });
    var pan = h('div', { class: 'cht-emo', role: 'dialog', 'aria-label': t('Emojis') }, q, grid);
    function btn(e) { return h('button', { type: 'button', class: 'e', onclick: function () { pick(e); } }, e); }
    function pick(e) {
      var a = ta.selectionStart == null ? ta.value.length : ta.selectionStart, b = ta.selectionEnd == null ? a : ta.selectionEnd;
      ta.value = ta.value.slice(0, a) + e + ta.value.slice(b); ta.selectionStart = ta.selectionEnd = a + e.length; grow();
      S.drafts[openConv()] = ta.value;
      recent = [e].concat(recent.filter(function (x) { return x !== e; })).slice(0, 24); F.writeJSON('fl-emo', recent);
    }
    var CATS = ['Smileys & people', 'Animals & nature', 'Food & drink', 'Activities', 'Travel & places', 'Objects', 'Symbols', 'Flags'];
    function draw() {
      var s = fold(q.value.trim());
      if (!EMO) return fill(grid, h('div', { class: 'es' }, t('Recently used')), recent.map(btn), h('div', { class: 'cht-hint' }, t('Loading…')));
      if (s) return fill(grid, EMO.filter(function (x) { return fold(x[2] + ' ' + x[3]).indexOf(s) !== -1; }).slice(0, 160).map(function (x) { return btn(x[1]); }));
      fill(grid, h('div', { class: 'es' }, t('Recently used')), recent.map(btn), CATS.map(function (c, i) {
        return [h('div', { class: 'es' }, t(c)), EMO.filter(function (x) { return x[0] === i; }).map(function (x) { return btn(x[1]); })];
      }));
    }
    ft.append(pan); draw();
    if (!EMO) fetch(EMO_URL).then(function (r) { return r.json(); }).then(function (j) { EMO = j.e || []; }, function () {
      EMO = [];
      ['😀😃😄😁😆😅🤣😂🙂😉😊😍🥰😘😎🤩🥳🤔😮😢😭😡👍👎👏🙌💪👋🙏❤️', '🐢🐬🐳🦀🌴🌺🌸🌞🌊🌈', '🌮🌯🥑🍕🍔🍺🍹🍷☕🍰', '⚽🏓🎾🏊🎉🎶🎸🎣', '✈️🚗🚕🚌🏖️🏝️⛱️🛳️🏠🌇', '💡📱🔑🛒🎁📅🔧🧹', '✅❌⭐💯❗❓🔥✨'].forEach(function (g, i) {
        (g.match(/\p{Extended_Pictographic}️?/gu) || []).forEach(function (e) { EMO.push([i, e, '', '']); });
      });
    }).then(function () { if (pan.isConnected) draw(); });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var v = document.querySelector('.cht-view'), em = document.querySelector('.cht-emo');
    if (v) v.remove(); else if (em) em.remove();
  });

  /* ---------- hooks for the list ---------- */
  function chatBtn(l) {
    if (!l || !chatSp(l.sp)) return null;
    if (S.open && S.side && S.lid === l.id) return h('button', { type: 'button', class: 'chatbtn', onclick: function () { closeChat(); } }, '✕ ' + t('Hide chat'));
    var n = listUnread(l.id, l.sp);
    return h('button', { type: 'button', class: 'chatbtn', 'aria-label': t('Chat') + (n ? ' · ' + tv('{n} new', { n: n }) : ''), onclick: function () { openChat(l.sp, l.id, '', 'btn'); } }, '💬 ' + t('Chat'), badge(n));
  }
  function bubble(l, it) {
    if (!chatSp(l.sp)) return null;
    var x = stat(l.sp, l.id), s = x && x.it[it.id], name = F.iname(it, F.U().lang);
    var go = function () { openChat(l.sp, l.id, it.id, 'bubble'); };
    if (S.open && S.lid === l.id && S.iid === it.id) return h('button', { type: 'button', class: 'tbub on', onclick: go }, t('Talking'));
    if (s && s.n) return h('button', { type: 'button', class: 'tbub new', 'aria-label': tv('Open the talk about {x}', { x: name }) + ', ' + tv('{n} new', { n: s.n }), onclick: go }, '💬 ' + tv('{n} new', { n: s.n }));
    if (s) return h('button', { type: 'button', class: 'tbub', 'aria-label': tv('Open the talk about {x}', { x: name }), onclick: go }, '💬 ' + s.t);
    return h('button', { type: 'button', class: 'tbub add', 'aria-label': tv('Start a talk about {x}', { x: name }), onclick: go }, '+ ' + t('talk'));
  }
  function chatOnly(sp) { // lists hidden from me ("Who can see this list") still have chats I can use
    if (!chatSp(sp)) return [];
    var L = idx().sp[sp] || {};
    return Object.keys(L).filter(function (lid) { return !F.D().lists[lid]; }).map(function (lid) {
      return h('button', { type: 'button', role: 'menuitem', class: 'mi', onclick: function () { openChat(sp, lid, '', 'menu'); } },
        h('span', { class: 'tick' }, '💬'), h('span', { class: 'mname' }, L[lid].ln + ' · ' + t('chat only')), L[lid].n ? h('span', { class: 'ubadge' }, '💬 ' + L[lid].n) : null);
    });
  }

  /* ---------- Info guide (shown only where chat is on) ---------- */
  var QUICK = [['💬', '#d9603a', 'Chat about a list', 'On a shared list, tap 💬 Chat (under the list name). List chat is for the whole list; Item chats are talks about one item each.', 'Chatea sobre una lista', 'En una lista compartida toca 💬 Chat (bajo el nombre). El chat de la lista es para toda la lista; los chats de artículos son pláticas sobre un artículo.'],
    ['🧩', '#7d3570', 'Talk about one item', 'Tap “+ talk” next to an item to start its own talk. The bubble shows how many messages it has, or how many are new.', 'Platica de un artículo', 'Toca “+ plática” junto a un artículo para empezar su propia plática. La burbuja muestra cuántos mensajes tiene o cuántos son nuevos.'],
    ['❗', '#c0392b', 'Urgent', 'Chats don\'t send notifications. Turn on ❗ Urgent before sending and everyone else in the group gets one.', 'Urgente', 'Los chats no mandan notificaciones. Activa ❗ Urgente antes de enviar y todos los demás del grupo reciben una.']];
  var HOW = [['List & item chats', 'Chats de listas y artículos', [
    ['Every list in a shared group has its own List chat, and every item can have its own talk. Personal lists have no chat.', 'Cada lista de un grupo compartido tiene su chat, y cada artículo puede tener su propia plática. Las listas personales no tienen chat.'],
    ['Everyone in the group can see and use its chats, even for lists that are hidden from them.', 'Todos en el grupo pueden ver y usar sus chats, aun de listas que no pueden ver.'],
    ['Send text, emojis 😊, photos 📷 and links (they get a preview card). The 🎤 button types what you say using your phone\'s or browser\'s free speech typing; nothing is recorded.', 'Envía texto, emojis 😊, fotos 📷 y enlaces (salen con vista previa). El botón 🎤 escribe lo que dices con el dictado gratis de tu teléfono o navegador; nada se graba.'],
    ['Every message shows its time; yours show ✓✓ Seen with the time someone read it, and you see when someone is typing. Older days fold up; tap a day to open it.', 'Cada mensaje muestra su hora; los tuyos muestran ✓✓ Visto con la hora en que lo leyeron, y ves cuando alguien escribe. Los días anteriores se pliegan; toca un día para abrirlo.'],
    ['Photos are saved upright, straightened and cropped, in the group owner\'s Google Drive and on each device.', 'Las fotos se guardan derechas, enderezadas y recortadas, en el Google Drive del dueño y en cada dispositivo.'],
    ['🔍 searches the list chat and all of that list\'s item talks as you type. Filter by List chat, Item chats, Photos or Links, then tap a result to jump to it.', '🔍 busca en el chat de la lista y en todas sus pláticas de artículos mientras escribes. Filtra por chat de la lista, chats de artículos, fotos o enlaces, y toca un resultado para ir a él.'],
    ['No notifications, only counts: on the Lists button, on each list (lists with new messages go to the top of Lists ▾), on 💬 Chat, on the tabs and on each item. ❗ Urgent messages also send a notification.', 'Sin notificaciones, solo números: en el botón Listas, en cada lista (las que tienen mensajes nuevos suben en Listas ▾), en 💬 Chat, en las pestañas y en cada artículo. Los mensajes ❗ Urgentes también mandan notificación.'],
    ['Deleting an item deletes its talk too (Undo brings both back).', 'Al borrar un artículo se borra su plática (Deshacer regresa los dos).'],
    ['On a computer or tablet the list moves to the left and the chat opens on the right; Hide chat puts the list back.', 'En computadora o tableta la lista pasa a la izquierda y el chat se abre a la derecha; Ocultar chat regresa la lista.']]]];

  F.addEs({
    'Chat': 'Chat', 'Hide chat': 'Ocultar chat', 'List chat': 'Chat de la lista', 'Item chats': 'Chats de artículos', 'Item talk': 'Plática del artículo', 'item talk': 'plática del artículo',
    'talk': 'plática', 'Talking': 'Platicando', '{n} new': '{n} nuevos', 'New messages': 'Mensajes nuevos', 'chat only': 'solo chat',
    'Today': 'Hoy', 'Yesterday': 'Ayer', 'Search': 'Buscar', 'Updates as you type': 'Se actualiza mientras escribes', 'Search this chat': 'Buscar en este chat',
    'Search this list\'s chats': 'Buscar en los chats de esta lista', 'All': 'Todo', 'Photos': 'Fotos', 'Links': 'Enlaces', 'Photo': 'Foto',
    'Just you': 'Solo tú', 'You and {x}': 'Tú y {x}', 'You, {x} and {y}': 'Tú, {x} y {y}', 'You and {n} others': 'Tú y {n} más',
    'See in list': 'Ver en la lista', 'That item is checked and hidden. Tap the eye on its section to show it.': 'Ese artículo está marcado y oculto. Toca el ojo de su sección para mostrarlo.',
    '{x} is typing…': '{x} está escribiendo…', 'No messages about this item yet. Start the talk below 👇': 'Aún no hay mensajes de este artículo. Empieza la plática abajo 👇',
    'No messages yet. Say hi 👋': 'Aún no hay mensajes. Saluda 👋', 'Open photo full screen': 'Abrir la foto en pantalla completa', 'Loading photo…': 'Cargando foto…',
    'tap to open': 'toca para abrir', 'Urgent': 'Urgente', 'Not sent': 'No se envió', 'Sending…': 'Enviando…', 'Sent': 'Enviado', 'Seen': 'Visto',
    'Tap “+ talk” next to any item to start a talk about it.': 'Toca “+ plática” junto a cualquier artículo para platicar de él.', 'No item talks yet.': 'Aún no hay pláticas de artículos.',
    'Type to search this list\'s chat and all its item talks.': 'Escribe para buscar en el chat de esta lista y en todas sus pláticas.',
    '1 match in this list': '1 resultado en esta lista', '{n} matches in this list': '{n} resultados en esta lista', 'Jump to': 'Ir a',
    'Urgent sends a notification to everyone in the group': 'Urgente manda una notificación a todos en el grupo',
    'Urgent is on: everyone else in the group gets a notification for your next message.': 'Urgente activado: todos los demás del grupo reciben una notificación de tu siguiente mensaje.',
    'About this item…': 'Sobre este artículo…', 'Message the list': 'Escribe a la lista', 'Message': 'Mensaje', 'Voice to text': 'Dictar', 'Send': 'Enviar',
    'Add a photo': 'Agregar una foto', 'Emojis': 'Emojis', 'Getting the photo ready…': 'Preparando la foto…', 'That photo could not be opened.': 'No se pudo abrir esa foto.',
    'Photo ready. Add a note if you like, then send.': 'Foto lista. Agrega una nota si quieres y envía.', 'Turn': 'Girar', 'Remove photo': 'Quitar foto',
    'Voice typing isn\'t available here. Tap the microphone on your keyboard instead.': 'El dictado no está disponible aquí. Mejor toca el micrófono de tu teclado.',
    'The microphone is blocked here. Allow it, or tap the microphone on your keyboard instead.': 'El micrófono está bloqueado aquí. Permítelo o toca el micrófono de tu teclado.',
    'Search emojis': 'Buscar emojis', 'Recently used': 'Usados recientemente', 'Smileys & people': 'Caras y personas', 'Animals & nature': 'Animales y naturaleza',
    'Food & drink': 'Comida y bebida', 'Activities': 'Actividades', 'Travel & places': 'Viajes y lugares', 'Objects': 'Objetos', 'Symbols': 'Símbolos', 'Flags': 'Banderas',
    'Open the talk about {x}': 'Abrir la plática de {x}', 'Start a talk about {x}': 'Empezar una plática de {x}'
  });

  window.FLC = { on: on, chatBtn: chatBtn, bubble: bubble, listUnread: listUnread, chatOnly: chatOnly, after: after, QUICK: QUICK, HOW: HOW,
    newMsgsLabel: function () { return '💬 ' + t('New messages'); }, poll: function () { pull(false); } };
  F.render(); // show the Chat button and item bubbles now that chat is loaded
  setTimeout(function () { pull(false); flush(); }, 2500);
  window.addEventListener('online', flush);
})();
