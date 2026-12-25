/* Family Lists: "My Google Drive" (Dec 24, 2026). Public link only.
 * Each person's lists are JSON files in their OWN Google Drive (folder "Family Lists"); there is no server.
 *   all file   every list this person owns (appProperties fl=all). Shared with people who get "All my lists".
 *   one file   a copy of a single list (fl=one, lid=list id), made when that list alone is shared.
 * The owner's app keeps the all file and the one files in step. The newest change to each record wins, and a device
 * always re-sends anything the file is missing, so two people saving at the same moment lose nothing.
 * Permission used: drive.file (only files this app made, or files the person picked in Google's window).
 * Sign-in is a page redirect to Google and back; it renews by itself when the app is opened. */
window.FLD = function (F) {
  'use strict';
  var CLIENT = '301639192067-caa2lba9hr6mhmn1p93gj0jrsbqhrk83.apps.googleusercontent.com', PROJECT = '301639192067';
  var SCOPE = 'https://www.googleapis.com/auth/drive.file', API = 'https://www.googleapis.com';
  var HOME = location.origin + location.pathname.replace(/index\.html$/, '');
  var K = { tok: 'fl-drive-tok', seen: 'fl-drive-seen', who: 'fl-drive-who', state: 'fl-drive-state', tried: 'fl-drive-tried', share: 'fl-drive-share', bye: 'fl-drive-bye' };
  var KINDS = ['lists', 'groups', 'items'], OLD = 90 * 864e5;
  var COLORS = ['#7F77DD', '#2bb673', '#f39c34', '#29a3d6', '#c05fb0', '#0f8a8a'];
  var h = F.h, t = F.t, tv = F.tv, C = F.C, D = F.D, U = F.U;
  var files = [], busy = false, again = false, timer = null, need = false;

  F.addEs({
    'My Google Drive': 'Mi Google Drive', 'Sign in with Google. Use your lists on all your devices and share them.': 'Inicia sesión con Google. Usa tus listas en todos tus dispositivos y compártelas.',
    'Someone shared lists with you': 'Alguien compartió listas contigo', 'Sign in with the Google account they shared with, and the lists will show up here.': 'Inicia sesión con la cuenta de Google con la que compartieron, y las listas aparecerán aquí.',
    'Sign in with Google': 'Iniciar sesión con Google', 'Not now': 'Ahora no', 'Going to Google…': 'Abriendo Google…',
    'Google sign-in did not finish. Please try again.': 'No se completó el inicio de sesión con Google. Intenta de nuevo.',
    'Please leave the Google Drive box ticked so your lists can be saved.': 'Deja marcada la casilla de Google Drive para poder guardar tus listas.',
    'Tap to reconnect to Google Drive. Your changes are safe on this device.': 'Toca para reconectar con Google Drive. Tus cambios están guardados en este dispositivo.',
    'Reconnect to Google': 'Reconectar con Google', 'Sign out': 'Cerrar sesión', 'Sign out of Google on this device?': '¿Cerrar la sesión de Google en este dispositivo?',
    'Your lists stay in your Google Drive. Lists other people shared with you leave this device until you sign in again.': 'Tus listas siguen en tu Google Drive. Las listas que otros compartieron contigo salen de este dispositivo hasta que vuelvas a iniciar sesión.',
    'Some changes have not been saved to Google Drive yet. Reconnect first so nothing is lost.': 'Algunos cambios aún no se guardan en Google Drive. Reconecta primero para no perder nada.',
    'My lists': 'Mis listas', '{x}\'s lists': 'Listas de {x}', 'From {x}': 'De {x}',
    'Share "{x}"': 'Compartir "{x}"', 'Their Google email': 'Su correo de Google', 'What to share': 'Qué compartir', 'Only this list': 'Solo esta lista', 'All my lists': 'Todas mis listas',
    'Every list you have now, and new ones you make later.': 'Todas las listas que tienes ahora y las que hagas después.', 'They see "{x}" and nothing else.': 'Ven "{x}" y nada más.',
    'Who can see this list': 'Quién puede ver esta lista', 'Sharing…': 'Compartiendo…', 'Please type a full email address.': 'Escribe un correo completo.', 'That is your own account.': 'Esa es tu propia cuenta.',
    'To share, your lists need to be in your Google Drive. Sign in once and the lists you already made go with you.': 'Para compartir, tus listas deben estar en tu Google Drive. Inicia sesión una vez y las listas que ya hiciste se van contigo.',
    'Google could not share with that address. Check the spelling. It has to be a Google account.': 'Google no pudo compartir con ese correo. Revisa que esté bien escrito. Debe ser una cuenta de Google.',
    'Send {x} this link': 'Envíale este enlace a {x}', 'They open it and sign in with {x}. They only do this once.': 'Lo abre e inicia sesión con {x}. Solo se hace una vez.',
    'Google does not email them, so please send it yourself.': 'Google no les manda correo, así que envíalo tú.',
    'I shared my lists with you. Open this and sign in with Google ({x}):': 'Compartí mis listas contigo. Abre esto e inicia sesión con Google ({x}):',
    'Send with WhatsApp': 'Enviar por WhatsApp', 'Copy link': 'Copiar enlace', 'Copied.': 'Copiado.', 'Done': 'Listo',
    'People I share with': 'Con quién comparto', 'You are not sharing with anyone yet.': 'Aún no compartes con nadie.', 'Tap a person to change what they see, or to stop sharing.': 'Toca a una persona para cambiar lo que ve o dejar de compartir.',
    'leaving, keeping a copy': 'saliendo, con una copia', 'What {x} can see': 'Lo que puede ver {x}', 'Only these lists': 'Solo estas listas', 'Stop sharing': 'Dejar de compartir', 'Send the link again': 'Enviar el enlace otra vez',
    'Pick at least one list, or tap Stop sharing.': 'Elige al menos una lista o toca Dejar de compartir.', 'Stop sharing with {x}?': '¿Dejar de compartir con {x}?',
    'Should they keep a copy of the lists they can see now? Changes after that are not shared.': '¿Se quedan con una copia de las listas que ven ahora? Los cambios después de eso no se comparten.',
    'Stop, no copy': 'Dejar, sin copia', 'Stop, keep a copy': 'Dejar, con copia', 'Stopped sharing with {x}.': 'Ya no compartes con {x}.', 'Saved.': 'Guardado.',
    'These lists belong to {x} ({y}). Anything you add or check off shows up for them too.': 'Estas listas son de {x} ({y}). Lo que agregues o marques también lo ve esa persona.',
    'Leave these lists': 'Salir de estas listas', 'They leave your devices. {x} can share them with you again.': 'Salen de tus dispositivos. {x} puede compartirlas contigo otra vez.',
    'Only the person who owns this list can share it.': 'Solo quien es dueño de esta lista puede compartirla.',
    'One more step': 'Un paso más', 'Google will show the shared lists. Tap them, then tap Select. That lets this app open them.': 'Google mostrará las listas compartidas. Tócalas y luego toca Seleccionar. Así esta app puede abrirlas.',
    'Show me': 'Mostrar', 'Those lists are not shared with {x}. Ask the person who sent the link to share with that address, or sign in with the other account.': 'Esas listas no están compartidas con {x}. Pide a quien envió el enlace que comparta con ese correo, o inicia sesión con la otra cuenta.',
    'Shared lists added.': 'Listas compartidas agregadas.', 'Not connected to Google Drive. Reconnect and try again.': 'Sin conexión con Google Drive. Reconecta e intenta de nuevo.',
    'Saving to Google Drive…': 'Guardando en Google Drive…', 'Could not reach Google Drive. It will try again by itself.': 'No se pudo conectar con Google Drive. Lo intentará de nuevo.', '(copy)': '(copia)'
  });

  function lsGet(k, d) { return F.readJSON(k, d); }
  function lsSet(k, v) { F.writeJSON(k, v); }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function isDrive() { var c = C(); return !!(c && c.mode === 'drive'); }
  function prof() { return F.prof(); }
  function token() { var k = lsGet(K.tok, null); return k && k.exp > Date.now() + 60000 ? k.t : ''; }

  /* ---------- Google sign-in (redirect there and back) ---------- */
  function go(silent) {
    var s = Math.random().toString(36).slice(2) + Date.now().toString(36);
    lsSet(K.state, { s: s, silent: !!silent });
    var hint = prof().email || '';
    var q = { client_id: CLIENT, redirect_uri: HOME, response_type: 'token', scope: SCOPE, state: s, include_granted_scopes: 'false', prompt: silent ? 'none' : (hint ? '' : 'select_account') };
    if (hint) q.login_hint = hint;
    F.saveAll();
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + Object.keys(q).filter(function (k) { return q[k]; }).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&'));
  }
  /* Opening the app with an old sign-in: renew it without asking. At most once every 10 minutes. */
  function renew() {
    if (!isDrive() || token() || !navigator.onLine) return false;
    if (Date.now() - lsGet(K.tried, 0) < 600000) { setNeed(true); return false; }
    lsSet(K.tried, Date.now());
    go(true);
    return true;
  }
  function setNeed(v) { if (need !== v) { need = v; F.render(); F.refreshStatus(); } }
  /* Coming back from Google: the answer is in the address after #. */
  function answer() {
    if (!/[#&](access_token|error)=/.test(location.hash)) return null;
    var q = new URLSearchParams(location.hash.slice(1)), st = lsGet(K.state, null);
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    lsDel(K.state);
    if (!st || q.get('state') !== st.s) return { ok: false, silent: true };
    if (q.get('error')) return { ok: false, silent: st.silent };
    if ((q.get('scope') || '').split(' ').indexOf(SCOPE) === -1) return { ok: false, scope: true };
    lsSet(K.tok, { t: q.get('access_token'), exp: Date.now() + Number(q.get('expires_in') || 3600) * 1000 });
    return { ok: true };
  }

  /* ---------- Drive ---------- */
  function api(path, o) {
    o = o || {};
    var tk = token();
    if (!tk) return Promise.reject(new Error('AUTH'));
    var hd = { Authorization: 'Bearer ' + tk };
    if (o.type) hd['Content-Type'] = o.type; else if (o.body && typeof o.body !== 'string') { hd['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
    return fetch(API + path, { method: o.method || 'GET', headers: hd, body: o.body }).then(function (r) {
      if (r.status === 401) { lsDel(K.tok); throw new Error('AUTH'); }
      if (r.status === 204) return null;
      return r.json().catch(function () { return null; }).then(function (j) {
        if (r.ok) return j;
        var e = new Error('HTTP' + r.status); e.status = r.status; throw e;
      });
    });
  }
  var FF = 'id,name,ownedByMe,md5Checksum,createdTime,appProperties,owners(displayName,emailAddress,permissionId),capabilities(canEdit),permissions(id,emailAddress,displayName,role,deleted)';
  function listFiles() {
    var q = "trashed=false and (appProperties has { key='fl' and value='all' } or appProperties has { key='fl' and value='one' })", out = [];
    function page(p) {
      return api('/drive/v3/files?pageSize=100&fields=' + encodeURIComponent('nextPageToken,files(' + FF + ')') + '&q=' + encodeURIComponent(q) + (p ? '&pageToken=' + encodeURIComponent(p) : '')).then(function (r) {
        out = out.concat(r.files || []);
        return r.nextPageToken ? page(r.nextPageToken) : out;
      });
    }
    return page();
  }
  function getFile(id) { return api('/drive/v3/files/' + id + '?fields=' + encodeURIComponent(FF)); }
  var folderP = null;
  function folder() {
    if (!folderP) folderP = api('/drive/v3/files?fields=files(id)&q=' + encodeURIComponent("trashed=false and 'me' in owners and appProperties has { key='fl' and value='folder' }")).then(function (r) {
      if (r.files && r.files[0]) return r.files[0].id;
      return api('/drive/v3/files?fields=id', { method: 'POST', body: { name: 'Family Lists', mimeType: 'application/vnd.google-apps.folder', appProperties: { fl: 'folder' } } }).then(function (f) { return f.id; });
    }).catch(function (e) { folderP = null; throw e; });
    return folderP;
  }
  function createFile(name, props, body) {
    return folder().then(function (dir) {
      var b = 'fl' + Math.random().toString(36).slice(2);
      var meta = { name: name, mimeType: 'application/json', parents: [dir], appProperties: props, writersCanShare: false };
      return api('/upload/drive/v3/files?uploadType=multipart&fields=' + encodeURIComponent(FF), { method: 'POST', type: 'multipart/related; boundary=' + b,
        body: '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b + '\r\nContent-Type: application/json\r\n\r\n' + body + '\r\n--' + b + '--' });
    });
  }

  /* ---------- records <-> files ---------- */
  function spaceKeyOf(f) { return f.ownedByMe ? 'mine' : 'f_' + f.id; }
  function lidOf(f) { return (f.appProperties || {}).fl === 'one' ? f.appProperties.lid : ''; }
  function inFile(f, kind, r) {
    if (r.sp !== spaceKeyOf(f)) return false;
    var lid = lidOf(f);
    return !lid || (kind === 'lists' ? r.id === lid : r.lid === lid);
  }
  function stale(r) { return r.del && r.u < Date.now() - OLD; }
  function eachRec(f, fn) { KINDS.forEach(function (k) { for (var id in D()[k]) { var r = D()[k][id]; if (inFile(f, k, r) && !stale(r)) fn(k, r); } }); }
  function bodyOf(f) {
    var o = { app: 'family-lists', v: 1, lists: [], groups: [], items: [] };
    eachRec(f, function (k, r) {
      var c;
      if (r.del) c = { id: r.id, lid: r.lid, u: r.u, del: 1 }; else { c = JSON.parse(JSON.stringify(r)); delete c._d; delete c.sp; delete c.vis; }
      o[k].push(c);
    });
    return o;
  }
  function umap(doc) { var m = {}; KINDS.forEach(function (k) { (doc[k] || []).forEach(function (r) { m[r.id] = r.u; }); }); return m; }
  function clean(f, doc) {
    var lid = lidOf(f), out = {};
    KINDS.forEach(function (k) {
      out[k] = (Array.isArray(doc && doc[k]) ? doc[k] : []).filter(function (r) {
        return r && typeof r.id === 'string' && /^[a-z]\w*$/i.test(r.id) && Number(r.u) > 0 && (!lid || (k === 'lists' ? r.id === lid : r.lid === lid));
      }).map(function (r) { r.u = Math.min(Number(r.u), Date.now() + 300000); return r; });
    });
    return out;
  }
  function pull(f, seen) {
    if (seen[f.id] && seen[f.id].md5 === f.md5Checksum) return Promise.resolve();
    return api('/drive/v3/files/' + f.id + '?alt=media').then(function (doc) {
      var d = clean(f, doc);
      F.applyIncoming(d, spaceKeyOf(f));
      seen[f.id] = { md5: f.md5Checksum, u: umap(d) };
    });
  }
  function behind(f, seen) { var m = (seen[f.id] || {}).u || {}, b = false; eachRec(f, function (k, r) { if (!m[r.id] || r.u > m[r.id]) b = true; }); return b; }
  function push(f, seen) {
    if (!f.capabilities || !f.capabilities.canEdit || !behind(f, seen)) return Promise.resolve(false);
    return api('/drive/v3/files/' + f.id + '?fields=md5Checksum').then(function (n) {
      if (n.md5Checksum !== f.md5Checksum) { again = true; return false; } // someone saved just now: read theirs first
      var doc = bodyOf(f);
      return api('/upload/drive/v3/files/' + f.id + '?uploadType=media&fields=md5Checksum', { method: 'PATCH', type: 'application/json', body: JSON.stringify(doc) }).then(function (r) {
        f.md5Checksum = r.md5Checksum;
        seen[f.id] = { md5: r.md5Checksum, u: umap(doc) };
        if ((f.appProperties || {}).fl === 'all' || !f.ownedByMe) settled(doc);
        return true;
      });
    });
  }
  function settled(doc) { KINDS.forEach(function (k) { doc[k].forEach(function (r) { var x = D()[k][r.id]; if (x && x.u === r.u) delete x._d; }); }); }

  function first(name) { return String(name || '').split(/[ @]/)[0] || '?'; }
  function others(f) { return (f.permissions || []).filter(function (p) { return p.role !== 'owner' && !p.deleted && p.emailAddress; }); }
  function mainFile() { return files.filter(function (f) { return f.ownedByMe && f.appProperties.fl === 'all'; }).sort(function (a, b) { return a.createdTime < b.createdTime ? -1 : 1; })[0] || null; }
  function oneFile(lid) { return files.filter(function (f) { return f.ownedByMe && lidOf(f) === lid; })[0] || null; }
  /* The app's idea of who is in what: "My lists" first, then one entry for each file somebody shared with me. */
  function setSpaces() {
    var c = C(), p = c.profile, sp = [];
    var pals = {}; files.forEach(function (f) { if (f.ownedByMe) others(f).forEach(function (x) { pals[x.emailAddress] = 1; }); });
    sp.push({ key: 'mine', kind: 'mine', name: p.name, color: COLORS[0], owner: p.me, n: 1 + Object.keys(pals).length, members: [{ key: p.me, name: p.name }] });
    files.filter(function (f) { return !f.ownedByMe; }).forEach(function (f, i) {
      var o = (f.owners || [])[0] || {};
      sp.push({ key: 'f_' + f.id, kind: f.appProperties.fl, fid: f.id, name: first(o.displayName), email: o.emailAddress || '', color: COLORS[1 + i % 5], owner: o.permissionId || '?', n: 2, members: [{ key: o.permissionId, name: first(o.displayName) }, { key: p.me, name: p.name }] });
    });
    p.spaces = sp;
    var ok = {}; sp.forEach(function (s) { ok[s.key] = 1; });
    KINDS.forEach(function (k) { for (var id in D()[k]) if (!ok[D()[k][id].sp]) delete D()[k][id]; });
  }
  /* The owner stopped sharing but let me keep a copy: copy the lists into mine, then leave the file. */
  function keepCopies(seen) {
    var bye = lsGet(K.bye, {}), mine = files.filter(function (f) { return !f.ownedByMe && f.appProperties['bye_' + prof().me]; });
    return mine.reduce(function (p, f) {
      return p.then(function () {
        if (!bye[f.id]) { copyToMine('f_' + f.id); bye[f.id] = 1; lsSet(K.bye, bye); F.saveAll(); }
        return api('/drive/v3/files/' + f.id + '/permissions/' + prof().me, { method: 'DELETE' }).catch(function (e) { if (e.message === 'AUTH') throw e; });
      }).then(function () { files = files.filter(function (x) { return x !== f; }); delete seen[f.id]; });
    }, Promise.resolve());
  }
  function copyToMine(sp) {
    var d = D(), map = {};
    function add(k, r, ch) { var n = JSON.parse(JSON.stringify(r)); Object.assign(n, ch, { sp: 'mine', u: Date.now(), _d: 1 }); d[k][n.id] = n; }
    Object.keys(d.lists).forEach(function (id) { var l = d.lists[id]; if (l.sp === sp && !l.del) { map[id] = F.uid('l'); add('lists', l, { id: map[id], cby: prof().me, name: l.name + ' ' + t('(copy)'), es: l.es ? l.es + ' ' + t('(copy)') : '' }); } });
    Object.keys(d.groups).forEach(function (id) { var g = d.groups[id]; if (g.sp === sp && !g.del && map[g.lid]) { map[id] = F.uid('g'); add('groups', g, { id: map[id], lid: map[g.lid] }); } });
    Object.keys(d.items).forEach(function (id) { var i = d.items[id]; if (i.sp === sp && !i.del && map[i.lid]) add('items', i, { id: F.uid('i'), lid: map[i.lid], gid: map[i.gid] || '', bk: prof().me }); });
  }

  /* ---------- sync ---------- */
  function sync() {
    if (!isDrive()) return Promise.resolve();
    if (busy) { again = true; return Promise.resolve(); }
    var c = C();
    if (!navigator.onLine) { c.err = 'offline'; F.refreshStatus(); return Promise.resolve(); }
    if (!token()) { setNeed(true); return Promise.resolve(); }
    busy = true; again = false; F.refreshStatus();
    var seen = lsGet(K.seen, {});
    return listFiles().then(function (fs) {
      files = fs;
      if (mainFile()) return;
      var fake = { ownedByMe: true, appProperties: { fl: 'all' } }, doc = bodyOf(fake);
      return createFile('Family Lists - all my lists.json', { fl: 'all' }, JSON.stringify(doc)).then(function (f) { files.push(f); seen[f.id] = { md5: f.md5Checksum, u: umap(doc) }; settled(doc); });
    }).then(function () { return Promise.all(files.map(function (f) { return pull(f, seen); })); })
      .then(function () { return keepCopies(seen); })
      .then(function () {
        setSpaces();
        F.saveAll();
        return files.reduce(function (p, f) { return p.then(function () { return push(f, seen); }); }, Promise.resolve());
      }).then(function () { // tidy: a list deleted over a day ago no longer needs its own shared file
        return Promise.all(files.filter(function (f) { var l = f.ownedByMe && lidOf(f) && D().lists[lidOf(f)]; return l && l.del && l.u < Date.now() - 864e5; })
          .map(function (f) { return api('/drive/v3/files/' + f.id, { method: 'PATCH', body: { trashed: true } }).catch(function () {}); }));
      }).then(function () {
        var keep = {}; files.forEach(function (f) { if (seen[f.id]) keep[f.id] = seen[f.id]; });
        lsSet(K.seen, keep);
        c.lastSync = Date.now(); c.err = ''; need = false;
      }, function (e) {
        lsSet(K.seen, seen);
        if (e.message === 'AUTH') need = true; else c.err = navigator.onLine ? 'server' : 'offline';
      }).then(function () {
        busy = false;
        if (c === C()) { F.saveAll(); F.render(); F.refreshStatus(); }
        if (again) { again = false; clearTimeout(timer); timer = setTimeout(sync, 1200); }
      });
  }
  /* Sharing steps wait for a running sync, then work on fresh information. */
  function ready() {
    if (!token()) { setNeed(true); return Promise.reject(new Error('AUTH')); }
    if (busy) return new Promise(function (ok) { setTimeout(ok, 300); }).then(ready);
    return sync().then(function () { if (need || C().err || !mainFile()) throw new Error(need ? 'AUTH' : 'NET'); });
  }
  function oops(e) { F.toast(e && e.message === 'AUTH' ? t('Not connected to Google Drive. Reconnect and try again.') : t('Could not reach Google Drive. It will try again by itself.'), false); }

  /* ---------- signing in ---------- */
  function signedIn() {
    return api('/drive/v3/about?fields=user(displayName,emailAddress,permissionId)').then(function (r) {
      var u = r.user, who = lsGet(K.who, ''), d = D(), other = who && who !== u.permissionId, nm = first(u.displayName || u.emailAddress);
      KINDS.forEach(function (k) {
        for (var id in d[k]) {
          var x = d[k][id];
          if (x.sp === 'mine' && !other) continue;
          if (x.sp !== 'mine' && x.sp.indexOf('f_') !== 0) { x.sp = 'mine'; x._d = 1; if (k === 'lists') x.cby = u.permissionId; if (k === 'items') { x.bk = u.permissionId; x.by = nm; } continue; } // made with "This device only": they come along
          if (other) delete d[k][id];
        }
      });
      if (other) { lsDel(K.seen); }
      lsSet(K.who, u.permissionId);
      var old = C();
      F.setC({ mode: 'drive', since: {}, lastSync: 0, profile: { kind: 'drive', me: u.permissionId, name: nm, email: u.emailAddress, spaces: old && old.mode === 'drive' && !other ? old.profile.spaces : [{ key: 'mine', kind: 'mine', name: nm, color: COLORS[0], owner: u.permissionId, n: 1, members: [] }] } });
      F.saveAll(); F.render();
      return sync();
    });
  }
  function signInButton(label, sub) {
    return h('button', { type: 'button', class: 'opt', onclick: function (e) { e.currentTarget.disabled = true; e.currentTarget.querySelector('span').textContent = t('Going to Google…'); go(false); } }, h('b', {}, label), h('span', {}, sub));
  }
  function start() {
    var q = new URLSearchParams(location.search).get('share');
    if (q) { lsSet(K.share, q.split(',').filter(function (x) { return /^[\w-]{10,}$/.test(x); }).slice(0, 20)); try { history.replaceState(null, '', location.pathname); } catch (e) {} }
    var a = answer();
    if (a && a.ok) { signedIn().then(accept, function (e) { oops(e); if (!C()) F.showSetup(false); }); return; }
    if (a && !a.silent) F.toast(a.scope ? t('Please leave the Google Drive box ticked so your lists can be saved.') : t('Google sign-in did not finish. Please try again.'), false);
    if (isDrive()) {
      if (token()) sync().then(accept); else if (a) setNeed(true); else renew();
      return;
    }
    if (lsGet(K.share, []).length) return welcome();
    if (!C()) F.showSetup(false);
  }
  function welcome() {
    F.openModal(t('Someone shared lists with you'), [h('p', {}, t('Sign in with the Google account they shared with, and the lists will show up here.')),
      signInButton(t('Sign in with Google'), t('My Google Drive'))], [{ label: t('Not now'), onClick: function () { lsDel(K.share); if (!C()) setTimeout(function () { F.showSetup(false); }, 0); } }], { locked: true, brand: true });
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && isDrive() && !token() && !F.busyTyping()) renew(); });

  /* ---------- opening lists somebody shared with me ---------- */
  function accept() {
    var ids = lsGet(K.share, []);
    if (!ids.length || !isDrive() || need) return;
    Promise.all(ids.map(function (id) { return getFile(id).then(function () { return null; }, function (e) { if (e.message === 'AUTH') throw e; return id; }); })).then(function (miss) {
      miss = miss.filter(Boolean);
      if (!miss.length) return opened(ids);
      F.openModal(t('One more step'), h('p', {}, t('Google will show the shared lists. Tap them, then tap Select. That lets this app open them.')), [
        { label: t('Not now'), onClick: function () { lsDel(K.share); } },
        { label: t('Show me'), kind: 'primary', onClick: function () { pick(miss, ids); } }], { locked: true });
    }).catch(oops);
  }
  function opened(ids) {
    lsDel(K.share);
    return sync().then(function () {
      var s = prof().spaces.filter(function (x) { return ids.indexOf(x.fid) !== -1; })[0];
      if (!s) return;
      var l = Object.keys(D().lists).map(function (id) { return D().lists[id]; }).filter(function (x) { return x.sp === s.key && !x.del; })[0];
      U().space = s.key; U().active = l ? l.id : ''; F.saveAll(); F.render();
      F.toast(t('Shared lists added.'), false);
    });
  }
  function pick(miss, ids) {
    function lib() {
      return new Promise(function (ok, no) {
        if (window.google && google.picker) return ok();
        var s = document.createElement('script');
        s.src = 'https://apis.google.com/js/api.js'; s.onerror = no;
        s.onload = function () { gapi.load('picker', { callback: ok, onerror: no }); };
        document.head.append(s);
      });
    }
    lib().then(function () {
      var view = new google.picker.DocsView(google.picker.ViewId.DOCS).setFileIds(miss.join(','));
      new google.picker.PickerBuilder().setAppId(PROJECT).setOAuthToken(token()).setOrigin(location.origin).setLocale(U().lang === 'es' ? 'es' : 'en')
        .enableFeature(google.picker.Feature.MULTISELECT_ENABLED).enableFeature(google.picker.Feature.NAV_HIDDEN).addView(view)
        .setCallback(function (d) {
          if (d.action === 'picked') opened(ids);
          else if (d.action === 'cancel') F.toast(tv('Those lists are not shared with {x}. Ask the person who sent the link to share with that address, or sign in with the other account.', { x: prof().email }), false);
        }).build().setVisible(true);
    }).catch(oops);
  }

  /* ---------- sharing my lists ---------- */
  function linkFor(ids) { return HOME + '?share=' + ids.join(','); }
  function sendLink(email, ids) {
    var url = linkFor(ids), msg = tv('I shared my lists with you. Open this and sign in with Google ({x}):', { x: email }) + ' ' + url;
    F.openModal(tv('Send {x} this link', { x: first(email) }), [h('p', {}, tv('They open it and sign in with {x}. They only do this once.', { x: email }) + ' ' + t('Google does not email them, so please send it yourself.')),
      h('div', { class: 'databox', style: 'overflow-wrap:anywhere;font-weight:700' }, url)], [
      { label: t('Copy link'), onClick: function () { try { navigator.clipboard.writeText(url).then(function () { F.toast(t('Copied.'), false); }); } catch (e) {} return false; } },
      { label: t('Send with WhatsApp'), kind: 'primary', onClick: function () { window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener'); return false; } },
      { label: t('Done') }], { noFocus: true });
  }
  function ensureOne(l) {
    var f = oneFile(l.id);
    if (f) return Promise.resolve(f);
    var doc = bodyOf({ ownedByMe: true, appProperties: { fl: 'one', lid: l.id } });
    return createFile('Family Lists - ' + l.name.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 60) + '.json', { fl: 'one', lid: l.id }, JSON.stringify(doc)).then(function (n) {
      files.push(n); var seen = lsGet(K.seen, {}); seen[n.id] = { md5: n.md5Checksum, u: umap(doc) }; lsSet(K.seen, seen); return n;
    });
  }
  function byEmail(f, email) { return others(f).filter(function (p) { return p.emailAddress.toLowerCase() === email.toLowerCase(); })[0]; }
  function grant(f, email) {
    var had = byEmail(f, email);
    if (had && had.role === 'writer') return Promise.resolve(false);
    if (had) { // was leaving with a copy: back to normal
      var p = {}; p['bye_' + had.id] = null;
      return api('/drive/v3/files/' + f.id, { method: 'PATCH', body: { appProperties: p } }).then(function () { return api('/drive/v3/files/' + f.id + '/permissions/' + had.id, { method: 'PATCH', body: { role: 'writer' } }); }).then(function () { return false; });
    }
    return api('/drive/v3/files/' + f.id + '/permissions?sendNotificationEmail=false', { method: 'POST', body: { type: 'user', role: 'writer', emailAddress: email } }).then(function () { return true; });
  }
  function revoke(f, email, copy) {
    var p = byEmail(f, email);
    if (!p) return Promise.resolve();
    if (!copy) return api('/drive/v3/files/' + f.id + '/permissions/' + p.id, { method: 'DELETE' });
    var m = {}; m['bye_' + p.id] = '1';
    return api('/drive/v3/files/' + f.id, { method: 'PATCH', body: { appProperties: m } }).then(function () { return api('/drive/v3/files/' + f.id + '/permissions/' + p.id, { method: 'PATCH', body: { role: 'reader' } }); });
  }
  /* want: 'all' or a list of list ids. Adds first, then removes, so nobody loses access half way. */
  function setAccess(email, want) {
    return ready().then(function () {
      if (want === 'all') return [mainFile()];
      return want.reduce(function (p, id) { return p.then(function (a) { return ensureOne(D().lists[id]).then(function (f) { a.push(f); return a; }); }); }, Promise.resolve([]));
    }).then(function (fs) {
      return fs.reduce(function (p, f) { return p.then(function (a) { return grant(f, email).then(function (isNew) { if (isNew) a.push(f.id); return a; }); }); }, Promise.resolve([])).then(function (fresh) {
        var drop = files.filter(function (f) { return f.ownedByMe && fs.indexOf(f) === -1 && byEmail(f, email); });
        return Promise.all(drop.map(function (f) { return revoke(f, email, false); })).then(function () { sync(); return fresh; });
      });
    });
  }
  function radio(name, on, label, sub, fn) {
    return h('label', { class: 'prow' }, h('input', { type: 'radio', name: name, checked: on, onchange: fn }), h('span', { class: 'pn' }, label, sub ? h('span', { class: 'byline' }, sub) : null));
  }
  /* email -> { all: file or null, ones: [files], leaving } */
  function people() {
    var m = {}, main = mainFile();
    files.forEach(function (f) {
      if (!f.ownedByMe) return;
      others(f).forEach(function (p) {
        var x = m[p.emailAddress] = m[p.emailAddress] || { email: p.emailAddress, name: p.displayName || p.emailAddress, all: null, ones: [], leaving: true };
        if (p.role === 'writer') x.leaving = false;
        if (f === main) x.all = f; else if (lidOf(f) && D().lists[lidOf(f)] && !D().lists[lidOf(f)].del) x.ones.push(f);
      });
    });
    return Object.keys(m).sort().map(function (k) { return m[k]; });
  }
  function sees(p) { return p.leaving ? t('leaving, keeping a copy') : p.all ? t('All my lists') : p.ones.map(function (f) { return F.lname(D().lists[lidOf(f)], U().lang); }).join(', '); }
  function personRow(p) { return h('button', { type: 'button', class: 'prow', style: 'width:100%;background:none;border:0;text-align:left;font-family:inherit;color:inherit;font-size:1rem', onclick: function () { personModal(p.email); } }, h('span', { class: 'pn' }, p.name, h('span', { class: 'byline' }, p.email + ' · ' + sees(p))), '›'); }
  function share(l) {
    F.closeMenu();
    if (!l) return;
    if (!isDrive()) {
      F.openModal(tv('Share "{x}"', { x: F.lname(l, U().lang) }), [h('p', {}, t('To share, your lists need to be in your Google Drive. Sign in once and the lists you already made go with you.')), signInButton(t('Sign in with Google'), t('My Google Drive'))], [{ label: t('Not now') }]);
      return;
    }
    if (l.sp !== 'mine') { F.toast(t('Only the person who owns this list can share it.'), false); return; }
    if (!token()) { setNeed(true); return oops(new Error('AUTH')); }
    var fe = F.textField('ds-email', t('Their Google email'), '', 'name@gmail.com'), what = 'one', err = h('p', { class: 'err', role: 'alert' });
    fe.querySelector('input').setAttribute('inputmode', 'email');
    var now = people().filter(function (p) { return p.all || p.ones.some(function (f) { return lidOf(f) === l.id; }); });
    var box = F.openModal(tv('Share "{x}"', { x: F.lname(l, U().lang) }), [fe,
      h('div', { class: 'field' }, h('div', { class: 'lbl' }, t('What to share')), h('div', { class: 'plist' },
        radio('ds-what', true, t('Only this list'), tv('They see "{x}" and nothing else.', { x: F.lname(l, U().lang) }), function () { what = 'one'; }),
        radio('ds-what', false, t('All my lists'), t('Every list you have now, and new ones you make later.'), function () { what = 'all'; }))), err,
      now.length ? h('div', { class: 'field' }, h('div', { class: 'lbl' }, t('Who can see this list')), h('div', { class: 'plist' }, now.map(personRow))) : null], [
      { label: t('Cancel') },
      { label: t('Share'), kind: 'primary', id: 'ds-go', onClick: function () {
          var email = F.val(fe).toLowerCase(), btn = box.querySelector('#ds-go');
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = t('Please type a full email address.'); return false; }
          if (email === prof().email.toLowerCase()) { err.textContent = t('That is your own account.'); return false; }
          err.textContent = ''; btn.disabled = true; btn.textContent = t('Sharing…');
          var had = people().filter(function (p) { return p.email.toLowerCase() === email && !p.leaving; })[0];
          var want = what === 'all' || (had && had.all) ? 'all' : [l.id].concat(had ? had.ones.map(lidOf).filter(function (x) { return x !== l.id; }) : []);
          setAccess(email, want).then(function (fresh) { if (fresh.length) sendLink(email, fresh); else { F.closeModal(); F.toast(t('Saved.'), false); } }, function (e) {
            btn.disabled = false; btn.textContent = t('Share');
            err.textContent = e.status === 400 || e.status === 403 || e.status === 404 ? t('Google could not share with that address. Check the spelling. It has to be a Google account.') : e.message === 'AUTH' ? t('Not connected to Google Drive. Reconnect and try again.') : t('Could not reach Google Drive. It will try again by itself.');
          });
          return false;
      } }]);
  }
  function peopleModal() {
    F.closeMenu();
    var ps = people();
    F.openModal(t('People I share with'), ps.length ? [h('p', {}, t('Tap a person to change what they see, or to stop sharing.')), h('div', { class: 'plist' }, ps.map(personRow))] : h('p', {}, t('You are not sharing with anyone yet.')),
      [{ label: t('Done') }].concat(F.cur() && F.cur().sp === 'mine' ? [{ label: t('Share this list'), kind: 'primary', onClick: function () { setTimeout(function () { share(F.cur()); }, 0); } }] : []), { noFocus: true });
  }
  function personModal(email) {
    var p = people().filter(function (x) { return x.email === email; })[0];
    if (!p) return peopleModal();
    var all = !!p.all, on = {}; p.ones.forEach(function (f) { on[lidOf(f)] = 1; });
    var mine = Object.keys(D().lists).map(function (id) { return D().lists[id]; }).filter(function (l) { return l.sp === 'mine' && !l.del; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var box = h('div', { class: 'plist' }), err = h('p', { class: 'err', role: 'alert' });
    function paint() { F.fill(box, all ? null : mine.map(function (l) { var cb = h('input', { type: 'checkbox', checked: !!on[l.id], onchange: function () { if (cb.checked) on[l.id] = 1; else delete on[l.id]; } }); return h('label', { class: 'prow' }, cb, h('span', { class: 'pn' }, F.lname(l, U().lang))); })); box.hidden = all; }
    paint();
    var m = F.openModal(tv('What {x} can see', { x: p.name }), [h('p', {}, p.email), h('div', { class: 'plist' },
      radio('dp', all, t('All my lists'), t('Every list you have now, and new ones you make later.'), function () { all = true; paint(); }),
      radio('dp', !all, t('Only these lists'), '', function () { all = false; paint(); })), box, err], [
      { label: t('Stop sharing'), kind: 'danger', onClick: function () { setTimeout(function () { stopModal(p); }, 0); } },
      { label: t('Send the link again'), onClick: function () { setTimeout(function () { sendLink(p.email, (p.all ? [p.all] : p.ones).map(function (f) { return f.id; })); }, 0); } },
      { label: t('Cancel') },
      { label: t('Save'), kind: 'primary', id: 'dp-go', onClick: function () {
          var ids = Object.keys(on), btn = m.querySelector('#dp-go');
          if (!all && !ids.length) { err.textContent = t('Pick at least one list, or tap Stop sharing.'); return false; }
          btn.disabled = true; btn.textContent = t('Saving…');
          setAccess(p.email, all ? 'all' : ids).then(function (fresh) { if (fresh.length) sendLink(p.email, fresh); else { F.closeModal(); F.toast(t('Saved.'), false); } }, function (e) { btn.disabled = false; btn.textContent = t('Save'); oops(e); });
          return false;
      } }], { noFocus: true });
  }
  function stopModal(p) {
    function stop(copy) {
      F.toast(t('Saving…'), false);
      ready().then(function () { return Promise.all(files.filter(function (f) { return f.ownedByMe && byEmail(f, p.email); }).map(function (f) { return revoke(f, p.email, copy); })); })
        .then(function () { F.toast(tv('Stopped sharing with {x}.', { x: p.name }), false); return sync(); }).catch(oops);
    }
    F.openModal(tv('Stop sharing with {x}?', { x: p.name }), h('p', {}, t('Should they keep a copy of the lists they can see now? Changes after that are not shared.')), [
      { label: t('Cancel') }, { label: t('Stop, keep a copy'), onClick: function () { stop(true); } }, { label: t('Stop, no copy'), kind: 'danger', onClick: function () { stop(false); } }], { noFocus: true });
  }
  function space(s) {
    if (!s || s.kind === 'mine') return peopleModal();
    F.closeMenu();
    F.openModal(title(s), h('p', {}, tv('These lists belong to {x} ({y}). Anything you add or check off shows up for them too.', { x: s.name, y: s.email })), [
      { label: t('Leave these lists'), kind: 'danger', onClick: function () { setTimeout(function () {
          F.openModal(t('Leave these lists') + '?', h('p', {}, tv('They leave your devices. {x} can share them with you again.', { x: s.name })), [{ label: t('Cancel') },
            { label: t('Leave these lists'), kind: 'danger', onClick: function () { ready().then(function () { return api('/drive/v3/files/' + s.fid + '/permissions/' + prof().me, { method: 'DELETE' }); }).then(sync).catch(oops); } }], { noFocus: true });
        }, 0); } },
      { label: t('Done'), kind: 'primary' }], { noFocus: true });
  }
  function title(s) { return s.kind === 'mine' ? t('My lists') : s.kind === 'all' ? tv('{x}\'s lists', { x: s.name }) : tv('From {x}', { x: s.name }); }

  function status() {
    var c = C();
    if (need) return t('Tap to reconnect to Google Drive. Your changes are safe on this device.');
    if (busy) return t('Saving to Google Drive…');
    if (c.err === 'server') return t('Could not reach Google Drive. It will try again by itself.');
    return '';
  }
  function signOut() {
    if (F.dirty() && !token()) { F.toast(t('Some changes have not been saved to Google Drive yet. Reconnect first so nothing is lost.'), false); return; }
    F.openModal(t('Sign out of Google on this device?'), h('p', {}, t('Your lists stay in your Google Drive. Lists other people shared with you leave this device until you sign in again.')), [
      { label: t('Cancel') }, { label: t('Sign out'), kind: 'danger', onClick: function () {
        (F.dirty() ? sync() : Promise.resolve()).then(function () {
          if (F.dirty()) return oops(new Error('NET'));
          [K.tok, K.seen, K.tried, K.who].forEach(lsDel);
          KINDS.forEach(function (k) { D()[k] = {}; });
          files = []; need = false; F.setC(null); F.saveAll(); location.reload();
        });
      } }], { noFocus: true });
  }
  function buttons() {
    return [token() ? h('button', { type: 'button', class: 'btn', onclick: function () { sync(); } }, t('Sync now')) : h('button', { type: 'button', class: 'btn primary', onclick: function () { go(false); } }, t('Reconnect to Google')),
      h('button', { type: 'button', class: 'btn', onclick: peopleModal }, t('People I share with')), h('button', { type: 'button', class: 'btn danger', onclick: signOut }, t('Sign out'))];
  }
  return { start: start, sync: sync, status: status, buttons: buttons, isDrive: isDrive, title: title, space: space, share: share, people: peopleModal,
    option: function () { return signInButton(t('My Google Drive'), t('Sign in with Google. Use your lists on all your devices and share them.')); },
    listHome: function (key) { var s = F.spaceOf(key); return s && s.kind === 'one' ? 'mine' : key; },
    bar: function () { return isDrive() && need ? h('button', { type: 'button', class: 'shopsw', onclick: function () { go(false); } }, '🔄 ' + t('Tap to reconnect to Google Drive. Your changes are safe on this device.')) : ''; } };
};
