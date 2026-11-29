/* ------------------------------ FAMILY LISTS: SHEET SCRIPT ------------------------------
 * Keeps the Family Lists app's lists, groups and items in Google Sheets and every phone in step.
 * Free: only Sheets, Drive and Google's built-in translator.
 *
 * Sign-in (set ONE of these two):
 *   ACCESS_KEY    your own key; people type it in the app once per device.
 *   DASHBOARD_URL (Paraiso II) the Mazatlán Dashboard checks who someone is (lists_auth.gs there):
 *                 admin password, owner/Office unit + user ID + password, or the dashboard's Lists button.
 *
 * Spaces = separate sets of lists, each in its own sheet:
 *   admin          this sheet (you and your wife)
 *   u:UNIT         owners of a unit sharing with each other
 *   p:UNIT:UID     an owner's own lists
 *   office         shared by every Office user
 *   op:UID         an Office user's own lists
 * Owner/Office sheets are made on first use inside the "Family Lists" Drive folder (setupFolders, run once).
 * This sheet also holds Devices (signed-in devices), Members (sharing choices) and Spaces (space -> sheet).
 *
 * Co-owner sharing (decided Nov 29, 2026): off by default. An owner's lists are shared (u:UNIT) when they
 * said yes and their co-owner has not said no; otherwise they are their own (p:...). When sharing starts,
 * their own lists are added into the shared ones; when it stops, they get a copy of the shared lists.
 *
 * Deploy: Deploy > Manage deployments > edit > new version (same link). Execute as: Me. Access: Anyone.
 * Rows are matched by id; the newest change (column u) wins, item by item. Deleted rows stay with del = 1.
 * Column s is when the sheet received the change; phones ask for everything newer than their last s.
 * ---------------------------------------------------------------------------------------- */

var ACCESS_KEY = 'change-this-key';
var DASHBOARD_URL = '';

var DATA_TABS = {
  Lists:   ['id', 'name', 'es', 'shop', 'o', 'u', 'del', 's', 'by'],
  Groups:  ['id', 'lid', 'name', 'es', 'u', 'del', 's', 'by'],
  Items:   ['id', 'lid', 'gid', 'text', 'es', 'done', 'u', 'del', 's', 'by']
};
var HOME_TABS = {
  Devices: ['token', 'user', 'added', 'last', 'who'],
  Members: ['key', 'kind', 'unit', 'uid', 'name', 'share', 'offShared', 'offPersonal', 'lastSpace', 'merged', 'updated'],
  Spaces:  ['key', 'sheetId', 'name', 'created']
};
var KIND_TAB = { lists: 'Lists', groups: 'Groups', items: 'Items' };
var NAME_COL = { lists: 'name', groups: 'name', items: 'text' };
var NUM_COLS = { shop: 1, o: 1, u: 1, del: 1, s: 1, done: 1 };
var MAX_TRANSLATE = 60; // per sync, well inside the free daily limit
var STORE_SECTIONS = [['Meat', 'Carne'], ['Produce', 'Frutas'], ['Vegetables', 'Verduras'], ['Dairy', 'Lácteos'], ['Bread', 'Pan'], ['Cereal', 'Cereal'],
  ['Pharmacy', 'Farmacia'], ['Pantry', 'Despensa'], ['Frozen', 'Congelados'], ['Drinks', 'Bebidas'], ['Snacks', 'Botanas'], ['Household', 'Hogar']];

function doGet() { return json_({ ok: true, app: 'Family Lists' }); }

function doPost(e) {
  var req = {};
  try { req = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'BAD' }); }
  try {
    var a = req.action;
    if (a === 'login') return json_(login_(req));
    if (a === 'loginOwner') return json_(loginOwner_(req));
    if (a === 'redeem') return json_(redeem_(req));
    if (a === 'profile') return json_(withWho_(req, function (w) { return profileOut_(w); }));
    if (a === 'setShare') return json_(withWho_(req, function (w) { return setShare_(w, !!req.share); }));
    if (a === 'setOffice') return json_(withWho_(req, function (w) { return setOffice_(w, !!req.shared, !!req.personal); }));
    if (a === 'sync') return json_(withWho_(req, function (w) { return sync_(w, req); }));
    if (a === 'logout') return json_(logout_(req));
    return json_({ ok: false, error: 'BAD' });
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, error: 'SERVER' });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function home_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8));
}

/* ------------------------------ sign-in ------------------------------ */

function askDashboard_(body) {
  var r = UrlFetchApp.fetch(DASHBOARD_URL, {
    method: 'post', contentType: 'text/plain', muteHttpExceptions: true, followRedirects: true, payload: JSON.stringify(body)
  });
  try { return JSON.parse(r.getContentText()); } catch (x) { return { ok: false, error: 'SERVER' }; }
}
function signedIn_(who, user) {
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var ss = home_();
  ensureHome_(ss);
  ss.getSheetByName('Devices').appendRow([hash_(token), String(user || who.name || who.kind).slice(0, 60), new Date(), new Date(), JSON.stringify(who)]);
  var p = profile_(who);
  return { ok: true, token: token, profile: p };
}
function badLogin_(j) {
  if (j && j.error === 'PAUSED') return { ok: false, error: 'PAUSED', minutes: j.minutes };
  return { ok: false, error: (j && j.error) || 'WRONG' };
}

function login_(req) {
  var code = String(req.code || '').trim();
  if (!code) return { ok: false, error: 'WRONG' };
  var cache = CacheService.getScriptCache();
  var tries = Number(cache.get('wrong') || 0);
  if (tries >= 20) return { ok: false, error: 'PAUSED', minutes: 30 };
  var ok = false;
  if (DASHBOARD_URL) {
    var j = askDashboard_({ fl: 'auth', code: code, dev: String(req.dev || '').slice(0, 40) });
    if (j.error === 'PAUSED') return badLogin_(j);
    ok = j.ok === true;
  } else if (ACCESS_KEY && ACCESS_KEY !== 'change-this-key') {
    ok = code === ACCESS_KEY;
  } else return { ok: false, error: 'NOT_SET' };
  if (!ok) { cache.put('wrong', String(tries + 1), 1800); return { ok: false, error: 'WRONG' }; }
  return signedIn_({ kind: 'admin' }, req.user);
}

function loginOwner_(req) {
  if (!DASHBOARD_URL) return { ok: false, error: 'NOT_SET' };
  var j = askDashboard_({ fl: 'owner', unit: String(req.unit || '').slice(0, 12), user: String(req.user || '').slice(0, 30),
    code: String(req.code || ''), dev: String(req.dev || '').slice(0, 40) });
  if (!j.ok || !j.who) return badLogin_(j);
  return signedIn_(j.who, req.user);
}

function redeem_(req) {
  if (!DASHBOARD_URL) return { ok: false, error: 'NOT_SET' };
  var j = askDashboard_({ fl: 'redeem', h: String(req.h || '') });
  if (!j.ok || !j.who) return badLogin_(j);
  return signedIn_(j.who, '');
}

/* The token's account. Old admin devices (before Nov 29, 2026) have no "who": they are admin. */
function whoOf_(token) {
  if (!token) return null;
  var hsh = hash_(token);
  var cache = CacheService.getScriptCache();
  var hit = cache.get('who_' + hsh);
  if (hit) return JSON.parse(hit);
  var sh = home_().getSheetByName('Devices');
  if (!sh || sh.getLastRow() < 2) return null;
  var cols = Math.max(4, Math.min(5, sh.getLastColumn()));
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, cols).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (vals[i][0] === hsh) {
      var who = { kind: 'admin' };
      try { if (vals[i][4]) who = JSON.parse(vals[i][4]); } catch (x) {}
      sh.getRange(i + 2, 4).setValue(new Date());
      cache.put('who_' + hsh, JSON.stringify(who), 21600);
      return who;
    }
  }
  return null;
}
function withWho_(req, fn) {
  var who = whoOf_(req.token);
  if (!who) return { ok: false, error: 'AUTH' };
  return fn(who);
}

function logout_(req) {
  if (!req.token) return { ok: true };
  var hsh = hash_(req.token);
  CacheService.getScriptCache().remove('who_' + hsh);
  var sh = home_().getSheetByName('Devices');
  if (!sh || sh.getLastRow() < 2) return { ok: true };
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = vals.length - 1; i >= 0; i--) if (vals[i][0] === hsh) sh.deleteRow(i + 2);
  return { ok: true };
}

/* ------------------------------ tabs and sheets ------------------------------ */

function ensureTabs_(ss, tabs) {
  Object.keys(tabs).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, tabs[name].length).setValues([tabs[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
      if (name !== 'Devices') sh.getRange(1, 1, sh.getMaxRows(), tabs[name].length).setNumberFormat('@');
    } else if (sh.getLastColumn() < tabs[name].length) {
      sh.getRange(1, 1, 1, tabs[name].length).setValues([tabs[name]]).setFontWeight('bold'); // new columns added later
    }
  });
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
}
function ensureHome_(ss) { ensureTabs_(ss, DATA_TABS); ensureTabs_(ss, HOME_TABS); }

function rows_(sh, ncol) { return sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, ncol).getValues() : []; }

/* Which sheet holds a space; owner/Office sheets are created the first time they are needed. */
function spaceSheet_(key, label) {
  if (key === 'admin') { var h = home_(); ensureHome_(h); return h; }
  var sp = home_().getSheetByName('Spaces');
  var vals = rows_(sp, 4);
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]) === key) return SpreadsheetApp.openById(String(vals[i][1]));
  var name = 'Family Lists - ' + (label || key);
  var ss = SpreadsheetApp.create(name);
  ensureTabs_(ss, DATA_TABS);
  var folder = PropertiesService.getScriptProperties().getProperty('LISTS_FOLDER');
  if (folder) { try { DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(folder)); } catch (x) { console.error(x); } }
  sp.appendRow([key, ss.getId(), name, new Date()]);
  return ss;
}
function lastSKey_(key) { return key === 'admin' ? 'LAST_S' : 'LAST_S_' + key; }

/* Starting lists for our own sheet: loaded once, only if it is empty (SEED, if present, at the end of this file). */
function seedIfEmpty_(ss) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SEEDED') || typeof SEED === 'undefined') return;
  if (ss.getSheetByName('Lists').getLastRow() > 1 || ss.getSheetByName('Items').getLastRow() > 1) { props.setProperty('SEEDED', '1'); return; }
  var now = Date.now();
  ['lists', 'groups', 'items'].forEach(function (k) {
    var cols = DATA_TABS[KIND_TAB[k]];
    var rows = (SEED[k] || []).map(function (r) {
      var row = cols.map(function (c, i) { return r[i] === undefined ? '' : String(r[i]); });
      row[cols.indexOf('s')] = String(now);
      return row;
    });
    if (rows.length) ss.getSheetByName(KIND_TAB[k]).getRange(2, 1, rows.length, cols.length).setValues(rows);
  });
  props.setProperty('SEEDED', '1');
  props.setProperty('LAST_S', String(now));
}

/* ------------------------------ copying lists between spaces ------------------------------ */

function newId_(p) { return p + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 8); }
function readSpace_(ss) {
  var out = {};
  ['lists', 'groups', 'items'].forEach(function (k) {
    var cols = DATA_TABS[KIND_TAB[k]];
    out[k] = rows_(ss.getSheetByName(KIND_TAB[k]), cols.length).map(function (r) { return fromRow_(cols, r); });
  });
  return out;
}
function appendRecs_(ss, k, recs) {
  if (!recs.length) return;
  var cols = DATA_TABS[KIND_TAB[k]], sh = ss.getSheetByName(KIND_TAB[k]);
  var rows = recs.map(function (r) { return toRow_(cols, r); });
  var start = sh.getLastRow() + 1;
  if (start + rows.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), start + rows.length - sh.getMaxRows() + 50);
  sh.getRange(start, 1, rows.length, cols.length).setNumberFormat('@').setValues(rows);
}
function bump_(key, now) { PropertiesService.getScriptProperties().setProperty(lastSKey_(key), String(now)); }

/* Adds every live list of one space into another with new ids. An empty list whose name the target
   already has is skipped (no second empty Shopping list). */
function copyInto_(fromSS, toSS, toKey, by) {
  var src = readSpace_(fromSS), dst = readSpace_(toSS);
  var now = Date.now(), have = {}, maxO = 0;
  dst.lists.forEach(function (l) { if (!l.del) { have[String(l.name).toLowerCase()] = 1; maxO = Math.max(maxO, Number(l.o) || 0); } });
  var L = [], G = [], I = [], lmap = {}, gmap = {};
  src.lists.forEach(function (l) {
    if (l.del) return;
    var items = src.items.filter(function (i) { return i.lid === l.id && !i.del; });
    if (!items.length && have[String(l.name).toLowerCase()]) return;
    lmap[l.id] = newId_('l');
    L.push({ id: lmap[l.id], name: l.name, es: l.es, shop: l.shop, o: ++maxO, u: now, del: 0, s: now, by: by });
  });
  src.groups.forEach(function (g) {
    if (g.del || !lmap[g.lid]) return;
    gmap[g.id] = newId_('g');
    G.push({ id: gmap[g.id], lid: lmap[g.lid], name: g.name, es: g.es, u: now, del: 0, s: now, by: by });
  });
  src.items.forEach(function (i) {
    if (i.del || !lmap[i.lid]) return;
    I.push({ id: newId_('i'), lid: lmap[i.lid], gid: gmap[i.gid] || '', text: i.text, es: i.es, done: i.done, u: now, del: 0, s: now, by: by });
  });
  appendRecs_(toSS, 'lists', L); appendRecs_(toSS, 'groups', G); appendRecs_(toSS, 'items', I);
  bump_(toKey, now);
}
/* Marks everything in a space deleted (phones learn about it at their next sync). */
function clearSpace_(ss, key) {
  var now = Date.now();
  ['lists', 'groups', 'items'].forEach(function (k) {
    var cols = DATA_TABS[KIND_TAB[k]], sh = ss.getSheetByName(KIND_TAB[k]);
    var rows = rows_(sh, cols.length), changed = false, D = cols.indexOf('del'), U = cols.indexOf('u'), S = cols.indexOf('s');
    rows.forEach(function (r) { if (!Number(r[D])) { r[D] = '1'; r[U] = String(now); r[S] = String(now); changed = true; } });
    if (changed) sh.getRange(2, 1, rows.length, cols.length).setNumberFormat('@').setValues(rows.map(function (r) { return r.map(String); }));
  });
  bump_(key, now);
}
/* A brand-new owner/Office space starts with one empty Shopping list with the store sections. */
function starterIfNew_(ss, key) {
  if (ss.getSheetByName('Lists').getLastRow() > 1) return;
  var now = Date.now(), lid = newId_('l');
  appendRecs_(ss, 'lists', [{ id: lid, name: 'Shopping', es: 'Compras', shop: 1, o: 1, u: now, del: 0, s: now, by: '' }]);
  appendRecs_(ss, 'groups', STORE_SECTIONS.map(function (p) { return { id: newId_('g'), lid: lid, name: p[0], es: p[1], u: now, del: 0, s: now, by: '' }; }));
  bump_(key, now);
}

/* ------------------------------ members, sharing, Office ------------------------------ */

function memberKey_(who) { return who.kind === 'office' ? 'f:' + who.uid : 'o:' + who.unit + ':' + who.uid; }
function members_() {
  var sh = home_().getSheetByName('Members'), cols = HOME_TABS.Members;
  var list = rows_(sh, cols.length).map(function (r, i) { var o = fromRow_(cols, r); o.row = i + 2; return o; });
  return { sh: sh, list: list, get: function (k) { for (var i = 0; i < list.length; i++) if (list[i].key === k) return list[i]; return null; } };
}
function saveMember_(M, m) {
  var cols = HOME_TABS.Members;
  m.updated = new Date().toISOString();
  var row = cols.map(function (c) { return m[c] === undefined || m[c] === null ? '' : String(m[c]); });
  if (m.row) M.sh.getRange(m.row, 1, 1, cols.length).setNumberFormat('@').setValues([row]);
  else { M.sh.appendRow(row); m.row = M.sh.getLastRow(); M.list.push(m); }
}
function memberFor_(M, who) {
  var k = memberKey_(who), m = M.get(k);
  if (!m) { m = { key: k, kind: who.kind, unit: who.unit, uid: who.uid, name: who.name, share: '', offShared: '', offPersonal: '', lastSpace: '', merged: '' }; saveMember_(M, m); }
  else if (m.name !== who.name) { m.name = who.name; saveMember_(M, m); }
  return m;
}

/* Works out which spaces this account uses, moves lists when sharing starts or stops, and says what
   the app should ask. Runs at sign-in, on every "profile" call and after a sharing/Office change. */
function profile_(who) {
  if (who.kind === 'admin') {
    var ssA = spaceSheet_('admin'); seedIfEmpty_(ssA);
    return remember_(who, { kind: 'admin', spaces: [{ key: 'admin' }] });
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var M = members_(), m = memberFor_(M, who);
    if (who.kind === 'office') {
      if (m.offShared === '' && m.offPersonal === '') return remember_(who, { kind: 'office', name: who.name, need: 'office', spaces: [] });
      var sp = [];
      if (m.offShared === 'yes') sp.push({ key: 'office', label: 'Shared Office', es: 'Oficina compartida' });
      if (m.offPersonal === 'yes') sp.push({ key: 'op:' + who.uid, label: 'Personal', es: 'Personal' });
      sp.forEach(function (s) { starterIfNew_(spaceSheet_(s.key, s.key === 'office' ? 'Office (shared)' : 'Office - ' + who.name), s.key); });
      return remember_(who, { kind: 'office', name: who.name, offShared: m.offShared === 'yes', offPersonal: m.offPersonal === 'yes', spaces: sp });
    }
    // owner
    var co = (who.co || [])[0] || null;
    var c = co ? M.get('o:' + who.unit + ':' + co.uid) : null;
    var coShare = c ? c.share : '';
    var out = { kind: 'owner', name: who.name, unit: who.unit, share: m.share === 'yes', coName: co ? co.name : '', coShare: coShare };
    if (m.share === '') { out.need = 'share'; out.spaces = []; return remember_(who, out); }
    var unitKey = 'u:' + who.unit, mineKey = 'p:' + who.unit + ':' + who.uid;
    var shared = m.share === 'yes' && coShare !== 'no';
    var key = shared ? unitKey : mineKey;
    if (m.share === 'yes' && !shared) out.warn = 'COWAIT'; // they want to share, the co-owner said no
    if (m.lastSpace !== key) {
      if (key === unitKey) {
        var unitSS = spaceSheet_(unitKey, 'Unit ' + who.unit + ' (shared)');
        if (m.lastSpace === mineKey) copyInto_(spaceSheet_(mineKey, who.unit + ' - ' + who.name), unitSS, unitKey, who.name);
      } else if (m.lastSpace === unitKey) {
        var mine = spaceSheet_(mineKey, who.unit + ' - ' + who.name);
        clearSpace_(mine, mineKey);
        copyInto_(spaceSheet_(unitKey, 'Unit ' + who.unit + ' (shared)'), mine, mineKey, who.name);
      }
      m.lastSpace = key; saveMember_(M, m);
    }
    starterIfNew_(spaceSheet_(key, key === unitKey ? 'Unit ' + who.unit + ' (shared)' : who.unit + ' - ' + who.name), key);
    out.spaces = [{ key: key }];
    return remember_(who, out);
  } finally { lock.releaseLock(); }
}
/* The spaces this account may sync, kept a few minutes so syncs don't re-read Members. */
function remember_(who, p) {
  CacheService.getScriptCache().put('sp_' + memberKeyOr_(who), JSON.stringify(p.spaces.map(function (s) { return s.key; })), 600);
  return p;
}
function memberKeyOr_(who) { return who.kind === 'admin' ? 'admin' : memberKey_(who); }
function allowed_(who, key) {
  var hit = CacheService.getScriptCache().get('sp_' + memberKeyOr_(who));
  var list = hit ? JSON.parse(hit) : profile_(who).spaces.map(function (s) { return s.key; });
  return list.indexOf(key) !== -1;
}
function profileOut_(who) { return { ok: true, profile: profile_(who) }; }

function setShare_(who, yes) {
  if (who.kind !== 'owner') return { ok: false, error: 'BAD' };
  var M = members_(), m = memberFor_(M, who);
  m.share = yes ? 'yes' : 'no'; saveMember_(M, m);
  return profileOut_(who);
}
function setOffice_(who, shared, personal) {
  if (who.kind !== 'office') return { ok: false, error: 'BAD' };
  if (!shared && !personal) return { ok: false, error: 'PICK' };
  var M = members_(), m = memberFor_(M, who);
  m.offShared = shared ? 'yes' : 'no'; m.offPersonal = personal ? 'yes' : 'no'; saveMember_(M, m);
  return profileOut_(who);
}

/* ------------------------------ sync ------------------------------ */

function toRow_(cols, rec) {
  return cols.map(function (c) {
    var v = rec[c];
    if (v === undefined || v === null) v = NUM_COLS[c] ? 0 : '';
    if (v === true) v = 1;
    if (v === false) v = 0;
    return String(v);
  });
}
function fromRow_(cols, row) {
  var o = {};
  cols.forEach(function (c, i) { o[c] = NUM_COLS[c] ? (Number(row[i]) || 0) : String(row[i]); });
  return o;
}

function sync_(who, req) {
  var key = String(req.space || 'admin');
  if (!allowed_(who, key)) return { ok: false, error: 'SPACE' };
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var props = PropertiesService.getScriptProperties();
    var since = Number(req.since) || 0;
    var recs = req.recs || {};
    var pushing = ['lists', 'groups', 'items'].some(function (k) { return recs[k] && recs[k].length; });
    var lastS = Number(props.getProperty(lastSKey_(key)) || 0);
    /* Nothing new on either side: answer without opening the sheet. */
    if (!pushing && lastS && since >= lastS) return { ok: true, space: key, now: lastS, lists: [], groups: [], items: [] };

    var ss = spaceSheet_(key);
    if (key === 'admin') seedIfEmpty_(ss);
    lastS = Number(props.getProperty(lastSKey_(key)) || 0);
    var now = Math.max(Date.now(), lastS + 1);
    var by = String(req.user || who.name || '').slice(0, 60);
    var out = { ok: true, space: key };
    var maxS = lastS;
    var translated = 0;

    ['lists', 'groups', 'items'].forEach(function (k) {
      var sh = ss.getSheetByName(KIND_TAB[k]);
      var cols = DATA_TABS[KIND_TAB[k]];
      var C = {}; cols.forEach(function (c, i) { C[c] = i; });
      var rows = rows_(sh, cols.length);
      var idx = {};
      rows.forEach(function (r, i) { idx[String(r[C.id])] = i; });
      var changed = false;

      (recs[k] || []).forEach(function (rec) {
        if (!rec || !rec.id) return;
        var i = idx[rec.id];
        if (i !== undefined && !(Number(rec.u) > Number(rows[i][C.u]))) return; // the sheet already has this or newer
        var row = toRow_(cols, rec);
        row[C.s] = String(now);
        if (!rec.by) row[C.by] = by;
        if (i === undefined) { idx[rec.id] = rows.length; rows.push(row); } else rows[i] = row;
        changed = true;
      });

      /* Fill in missing Spanish names (new items, or items added offline). */
      var nameCol = C[NAME_COL[k]];
      rows.forEach(function (row) {
        if (translated >= MAX_TRANSLATE) return;
        if (Number(row[C.del]) || String(row[C.es]).trim() || !String(row[nameCol]).trim()) return;
        try {
          var es = LanguageApp.translate(String(row[nameCol]), 'en', 'es');
          if (!es) return;
          row[C.es] = es;
          row[C.u] = String(Number(row[C.u]) + 1); // just newer than the change it completes, so later edits still win
          row[C.s] = String(now);
          translated++;
          changed = true;
        } catch (x) { translated = MAX_TRANSLATE; }
      });

      if (changed && rows.length) {
        if (rows.length + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 101 - sh.getMaxRows());
        var str = rows.map(function (r) { return r.map(function (v) { return String(v); }); });
        sh.getRange(2, 1, str.length, cols.length).setNumberFormat('@').setValues(str);
      }
      out[k] = rows.filter(function (r) { var s = Number(r[C.s]) || 0; if (s > maxS) maxS = s; return s > since; })
        .map(function (r) { return fromRow_(cols, r); });
    });

    props.setProperty(lastSKey_(key), String(maxS));
    out.now = maxS;
    return out;
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Drive folders (run once from the editor: setupFolders) ----------------
 * Creates "Paraiso Dashboard" with a "Family Lists" subfolder in My Drive, moves the dashboard's
 * data sheet into Paraiso Dashboard and this sheet into Family Lists. Safe to run again.
 * Owner/Office sheets are created inside Family Lists (folder id kept in LISTS_FOLDER). */
var DASHBOARD_SHEET_ID = '';
function folderNamed_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function setupFolders() {
  var top = folderNamed_(DriveApp.getRootFolder(), 'Paraiso Dashboard');
  var lists = folderNamed_(top, 'Family Lists');
  if (DASHBOARD_SHEET_ID) DriveApp.getFileById(DASHBOARD_SHEET_ID).moveTo(top);
  DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).moveTo(lists);
  var p = PropertiesService.getScriptProperties();
  p.setProperty('DASH_FOLDER', top.getId());
  p.setProperty('LISTS_FOLDER', lists.getId());
  console.log('Done: ' + top.getUrl());
}
