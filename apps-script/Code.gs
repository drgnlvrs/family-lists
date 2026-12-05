/* ------------------------------ FAMILY LISTS: SHEET SCRIPT ------------------------------
 * Keeps the Family Lists app's lists, sections and items in Google Sheets and every phone in step.
 * Free: only Sheets, Drive and Google's built-in translator.
 *
 * Sign-in (set ONE of these two):
 *   ACCESS_KEY    your own key; people type it in the app once per device.
 *   DASHBOARD_URL (Paraiso II) the Mazatlán Dashboard checks who someone is (lists_auth.gs there):
 *                 admin password, owner/Office unit + user ID + password, or the dashboard's Lists button.
 *                 DASH_SECRET (same value as FL_KEY in the dashboard's lists_auth.gs) lets this script ask the
 *                 dashboard for the people list and send invite messages (chat + push).
 *
 * LIST GROUPS (Nov 29, 2026). A group = one set of lists in its own sheet (tab ListGroups = the registry).
 *   personal  every admin, owner and Office user gets one ("Joe's"), created on first use.
 *             Keys: admin (our family sheet), p:UNIT:UID (owner), op:UID (Office user). The owner can share it.
 *   shared    made by a person (one each; admins any number). Key g:<id>. Older u:UNIT unit-shared lists became one.
 *   office    key office: everyone in the Office automatically (minus anyone who quit) + anyone an admin adds; owned by admin.
 * Rules: the creator owns a group (admins own admin groups and Office). Invites add people right away (dashboard chat
 * message + push). Anyone can quit (not the owner). The owner or an admin can remove anyone, choosing whether the
 * person keeps a copy. Deleting a shared group gives every remaining member a copy in their personal group.
 * In a shared group the list's creator picks who sees it (Lists column vis: blank = everyone). Items show who added
 * them (by); only the adder (bk) and the group owner can edit or delete an item - anyone who sees it can check it.
 * Every group change goes in tab GroupLog (when, who, what). Admins see everything (adminGroups).
 *
 * LIST & ITEM CHAT (Dec 5, 2026): Chat.gs (a second file in this project). Action chat; sync_ tells it when items or
 * lists are deleted or brought back (chatGone_), so an item's talk goes with the item.
 *
 * Deploy: Deploy > Manage deployments > edit > new version (same link). Execute as: Me. Access: Anyone.
 * Rows are matched by id; the newest change (column u) wins, item by item. Deleted rows stay with del = 1.
 * Column s is when the sheet received the change; phones ask for everything newer than their last s.
 * ---------------------------------------------------------------------------------------- */

var ACCESS_KEY = 'change-this-key';
var DASHBOARD_URL = '';
var DASH_SECRET = '';

var DATA_TABS = {
  Lists:   ['id', 'name', 'es', 'shop', 'o', 'u', 'del', 's', 'by', 'cby', 'vis', 'tip'],
  Groups:  ['id', 'lid', 'name', 'es', 'u', 'del', 's', 'by'],
  Items:   ['id', 'lid', 'gid', 'text', 'es', 'done', 'u', 'del', 's', 'by', 'bk']
};
var HOME_TABS = {
  Devices: ['token', 'user', 'added', 'last', 'who'],
  Members: ['key', 'kind', 'unit', 'uid', 'name', 'share', 'offShared', 'offPersonal', 'lastSpace', 'merged', 'updated'],
  Spaces:  ['key', 'sheetId', 'name', 'created'],
  ListGroups: ['key', 'name', 'kind', 'owner', 'members', 'quit', 'purpose', 'color', 'created', 'by', 'del', 'delAt'],
  GroupLog: ['at', 'byKey', 'byName', 'action', 'group', 'groupName', 'target', 'detail']
};
var KIND_TAB = { lists: 'Lists', groups: 'Groups', items: 'Items' };
var NAME_COL = { lists: 'name', groups: 'name', items: 'text' };
var NUM_COLS = { shop: 1, o: 1, u: 1, del: 1, s: 1, done: 1, tip: 1 };
var MAX_TRANSLATE = 60; // per sync, well inside the free daily limit
var STORE_SECTIONS = [['Meat', 'Carne'], ['Produce', 'Frutas'], ['Vegetables', 'Verduras'], ['Dairy', 'Lácteos'], ['Bread', 'Pan'], ['Cereal', 'Cereal'],
  ['Pharmacy', 'Farmacia'], ['Pantry', 'Despensa'], ['Frozen', 'Congelados'], ['Drinks', 'Bebidas'], ['Snacks', 'Botanas'], ['Household', 'Hogar']];
var COLORS = ['#2c8a8f', '#c05fb0', '#e2832f', '#3f7fd0', '#2bb673', '#7F77DD', '#d14b4b', '#b8912f'];

function doGet() { return json_({ ok: true, app: 'Family Lists' }); }

function doPost(e) {
  var req = {};
  try { req = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'BAD' }); }
  try {
    var a = req.action;
    if (a === 'login') return json_(login_(req));
    if (a === 'loginOwner') return json_(loginOwner_(req));
    if (a === 'redeem') return json_(redeem_(req));
    if (a === 'logout') return json_(logout_(req));
    var fn = {
      profile: function (w) { return profileOut_(w); },
      sync: function (w) { return sync_(w, req); },
      people: function (w) { return peopleOut_(w); },
      groupCreate: function (w) { return groupCreate_(w, req); },
      groupInvite: function (w) { return groupInvite_(w, req); },
      groupRemove: function (w) { return groupRemove_(w, req); },
      groupQuit: function (w) { return groupQuit_(w, req); },
      groupEdit: function (w) { return groupEdit_(w, req); },
      groupDelete: function (w) { return groupDelete_(w, req); },
      adminGroups: function (w) { return adminGroups_(w); },
      chat: function (w) { return typeof chat_ === 'function' ? chat_(w, req) : { ok: false, error: 'OFF' }; } // Chat.gs
    }[a];
    if (fn) return json_(withWho_(req, fn));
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
function props_() { return PropertiesService.getScriptProperties(); }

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
      if (name !== 'Devices' && name !== 'GroupLog') sh.getRange(1, 1, sh.getMaxRows(), tabs[name].length).setNumberFormat('@');
    } else if (sh.getLastColumn() < tabs[name].length) {
      sh.getRange(1, 1, 1, tabs[name].length).setValues([tabs[name]]).setFontWeight('bold'); // new columns added later
    }
  });
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
}
function ensureHome_(ss) {
  var c = CacheService.getScriptCache();
  if (c.get('homeTabs2')) return;
  ensureTabs_(ss, DATA_TABS); ensureTabs_(ss, HOME_TABS);
  c.put('homeTabs2', '1', 21600);
}

function rows_(sh, ncol) { return sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, ncol).getValues() : []; }

/* Which sheet holds a group; group sheets are created the first time they are needed (Drive: Paraiso Dashboard / Family Lists). */
function spaceSheet_(key, label) {
  if (key === 'admin') { var h = home_(); ensureHome_(h); return h; }
  var sp = home_().getSheetByName('Spaces');
  var vals = rows_(sp, 4);
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]) === key) {
    var ss0 = SpreadsheetApp.openById(String(vals[i][1]));
    var c = CacheService.getScriptCache();
    if (!c.get('tabs_' + key)) { ensureTabs_(ss0, DATA_TABS); c.put('tabs_' + key, '1', 21600); } // newer columns (cby, vis, tip, bk)
    return ss0;
  }
  var name = 'Family Lists - ' + (label || key);
  var ss = SpreadsheetApp.create(name);
  ensureTabs_(ss, DATA_TABS);
  var folder = props_().getProperty('LISTS_FOLDER');
  if (folder) { try { DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(folder)); } catch (x) { console.error(x); } }
  sp.appendRow([key, ss.getId(), name, new Date()]);
  return ss;
}
function hasSheet_(key) {
  if (key === 'admin') return true;
  return rows_(home_().getSheetByName('Spaces'), 1).some(function (r) { return String(r[0]) === key; });
}
function lastSKey_(key) { return key === 'admin' ? 'LAST_S' : 'LAST_S_' + key; }

/* Starting lists for our own sheet: loaded once, only if it is empty (SEED, if present, at the end of this file). */
function seedIfEmpty_(ss) {
  var props = props_();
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

/* ------------------------------ copying lists between groups ------------------------------ */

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
function bump_(key, now) { props_().setProperty(lastSKey_(key), String(now)); }

/* Adds the live lists of one group into another with new ids. keep(list) picks which (default all).
   An empty list whose name the target already has is skipped (no second empty Shopping list). */
function copyInto_(fromSS, toSS, toKey, by, byKey, keep) {
  var src = readSpace_(fromSS), dst = readSpace_(toSS);
  var now = Date.now(), have = {}, maxO = 0;
  dst.lists.forEach(function (l) { if (!l.del) { have[String(l.name).toLowerCase()] = 1; maxO = Math.max(maxO, Number(l.o) || 0); } });
  var L = [], G = [], I = [], lmap = {}, gmap = {};
  src.lists.forEach(function (l) {
    if (l.del || (keep && !keep(l))) return;
    var items = src.items.filter(function (i) { return i.lid === l.id && !i.del; });
    if (!items.length && have[String(l.name).toLowerCase()]) return;
    lmap[l.id] = newId_('l');
    L.push({ id: lmap[l.id], name: l.name, es: l.es, shop: l.shop, o: ++maxO, u: now, del: 0, s: now, by: by, cby: byKey || '', vis: '', tip: 0 });
  });
  src.groups.forEach(function (g) {
    if (g.del || !lmap[g.lid]) return;
    gmap[g.id] = newId_('g');
    G.push({ id: gmap[g.id], lid: lmap[g.lid], name: g.name, es: g.es, u: now, del: 0, s: now, by: by });
  });
  src.items.forEach(function (i) {
    if (i.del || !lmap[i.lid]) return;
    I.push({ id: newId_('i'), lid: lmap[i.lid], gid: gmap[i.gid] || '', text: i.text, es: i.es, done: i.done, u: now, del: 0, s: now, by: i.by, bk: byKey || '' });
  });
  appendRecs_(toSS, 'lists', L); appendRecs_(toSS, 'groups', G); appendRecs_(toSS, 'items', I);
  if (L.length) bump_(toKey, now);
  return L.length;
}
/* A brand-new personal group starts with one empty Shopping list (store sections + a link to the Quick guide). */
function starterIfNew_(ss, key, byKey) {
  if (ss.getSheetByName('Lists').getLastRow() > 1) return;
  var now = Date.now(), lid = newId_('l');
  appendRecs_(ss, 'lists', [{ id: lid, name: 'Shopping', es: 'Compras', shop: 1, o: 1, u: now, del: 0, s: now, by: '', cby: byKey || '', vis: '', tip: 1 }]);
  appendRecs_(ss, 'groups', STORE_SECTIONS.map(function (p) { return { id: newId_('g'), lid: lid, name: p[0], es: p[1], u: now, del: 0, s: now, by: '' }; }));
  bump_(key, now);
}

/* ------------------------------ people ------------------------------ */

/* Member keys: admin | o:UNIT:UID (owner, co-owner) | f:UID (Office user). */
function memberKey_(who) { return who.kind === 'admin' ? 'admin' : who.kind === 'office' ? 'f:' + who.uid : 'o:' + who.unit + ':' + who.uid; }
function memberKeyOr_(who) { return memberKey_(who); }
function personalKey_(mk) {
  if (mk === 'admin') return 'admin';
  if (mk.indexOf('f:') === 0) return 'op:' + mk.slice(2);
  return 'p:' + mk.slice(2);
}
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
  var nm = who.kind === 'admin' ? 'Admin' : (who.name || who.uid || '');
  if (!m) { m = { key: k, kind: who.kind, unit: who.unit || '', uid: who.uid || '', name: nm, share: '', offShared: '', offPersonal: '', lastSpace: '', merged: '' }; saveMember_(M, m); }
  else if (m.name !== nm) { m.name = nm; saveMember_(M, m); }
  return m;
}

/* Everyone who can use Lists (admins, owners incl. co-owners, Office; never guests), from the dashboard.
   Kept 10 minutes. Without the dashboard: only people who have signed in here (Members tab). */
function roster_(fresh) {
  var c = CacheService.getScriptCache();
  var hit = !fresh && c.get('roster');
  if (hit) return JSON.parse(hit);
  var list = null;
  if (DASHBOARD_URL && DASH_SECRET) {
    try {
      var j = askDashboard_({ fl: 'people', key: DASH_SECRET });
      if (j && j.ok && Array.isArray(j.people)) list = j.people.map(function (p) {
        var kind = p.kind === 'office' ? 'office' : 'owner';
        return { key: kind === 'office' ? 'f:' + p.uid : 'o:' + p.unit + ':' + p.uid, kind: kind, unit: p.unit, uid: p.uid, name: p.name || p.uid, lang: p.lang || 'en' };
      });
    } catch (x) { console.error(x); }
  }
  if (!list) list = members_().list.filter(function (m) { return m.kind !== 'admin'; })
    .map(function (m) { return { key: m.key, kind: m.kind, unit: m.unit, uid: m.uid, name: m.name, lang: 'en' }; });
  list.unshift({ key: 'admin', kind: 'admin', unit: '', uid: '', name: 'Admin', lang: 'en' });
  c.put('roster', JSON.stringify(list), 600);
  return list;
}
function rosterMap_(R) { var o = {}; (R || roster_()).forEach(function (p) { o[p.key] = p; }); return o; }
function nameOf_(k, RM, M) {
  if (k === 'admin') return 'Admin';
  if (RM && RM[k]) return RM[k].name;
  var m = M && M.get(k);
  if (m && m.name) return m.name;
  return k.split(':').pop();
}
function unitOf_(k) { return k.indexOf('o:') === 0 ? k.split(':')[1] : k.indexOf('f:') === 0 ? 'Office' : k === 'admin' ? '103A' : ''; }

/* ------------------------------ groups registry ------------------------------ */

function pv_() { return Number(props_().getProperty('PV') || 1); }
function pvBump_() { props_().setProperty('PV', String(pv_() + 1)); }
function arr_(s) { try { var a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : []; } catch (x) { return []; } }
function groups_() {
  var ss = home_(); ensureHome_(ss);
  var sh = ss.getSheetByName('ListGroups'), cols = HOME_TABS.ListGroups;
  var list = rows_(sh, cols.length).map(function (r, i) {
    var g = {}; cols.forEach(function (c, j) { g[c] = String(r[j]); });
    g.members = arr_(g.members); g.quit = arr_(g.quit); g.del = g.del === '1'; g.row = i + 2; return g;
  });
  return { sh: sh, list: list, get: function (k) { for (var i = 0; i < list.length; i++) if (list[i].key === k) return list[i]; return null; } };
}
function saveGroup_(GS, g) {
  var cols = HOME_TABS.ListGroups;
  var row = cols.map(function (c) {
    var v = g[c];
    if (c === 'members' || c === 'quit') return JSON.stringify(v || []);
    if (c === 'del') return v ? '1' : '';
    return v === undefined || v === null ? '' : String(v);
  });
  if (g.row) GS.sh.getRange(g.row, 1, 1, cols.length).setNumberFormat('@').setValues([row]);
  else { GS.sh.appendRow(row); g.row = GS.sh.getLastRow(); GS.list.push(g); GS.sh.getRange(g.row, 1, 1, cols.length).setNumberFormat('@').setValues([row]); }
}
function colorFor_(k) { var h = 0; for (var i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0; return COLORS[h % COLORS.length]; }
/* Everyone in a group right now. Office = every Office user (minus quit) + people added + admin. */
function membersOf_(g, R) {
  var out = {}, add = function (k) { if (k && g.quit.indexOf(k) === -1) out[k] = 1; };
  out[g.owner] = 1;
  g.members.forEach(add);
  if (g.kind === 'office') (R || roster_()).forEach(function (p) { if (p.kind === 'office') add(p.key); });
  return Object.keys(out);
}
function logIt_(byKey, byName, action, g, target, detail) {
  try {
    home_().getSheetByName('GroupLog').appendRow([new Date(), byKey, byName, action, g ? g.key : '', g ? g.name : '', target || '', detail || '']);
  } catch (x) { console.error(x); }
}

/* One time (Nov 29, 2026): the admin group, the Office group, and any unit-shared lists (u:UNIT) as shared groups. */
function migrateGroups_(GS, M) {
  if (props_().getProperty('GROUPS_V2')) return;
  var now = new Date().toISOString();
  if (!GS.get('admin')) saveGroup_(GS, { key: 'admin', name: 'Admin', kind: 'personal', owner: 'admin', members: [], quit: [], purpose: '', color: '#2c8a8f', created: now, by: 'admin' });
  if (!GS.get('office')) {
    var quit = M.list.filter(function (m) { return m.kind === 'office' && m.offShared === 'no'; }).map(function (m) { return m.key; });
    saveGroup_(GS, { key: 'office', name: 'Office', kind: 'office', owner: 'admin', members: [], quit: quit, purpose: '', color: '#3f7fd0', created: now, by: 'admin' });
  }
  var spaces = rows_(home_().getSheetByName('Spaces'), 1).map(function (r) { return String(r[0]); });
  spaces.filter(function (k) { return k.indexOf('u:') === 0 && !GS.get(k); }).forEach(function (k) {
    var unit = k.slice(2), sharers = M.list.filter(function (m) { return m.kind === 'owner' && m.unit === unit && m.share === 'yes'; });
    if (!sharers.length) return;
    saveGroup_(GS, { key: k, name: 'Unit ' + unit, kind: 'shared', owner: sharers[0].key, members: sharers.map(function (m) { return m.key; }),
      quit: [], purpose: '', color: colorFor_(k), created: now, by: sharers[0].key });
    logIt_('system', 'System', 'Created group', GS.get(k), '', 'From the unit\'s shared lists');
  });
  props_().setProperty('GROUPS_V2', '1');
}

/* This account's groups (and its personal group, made on first use), for the app. */
function profile_(who) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var M = members_(), m = memberFor_(M, who), me = m.key, GS = groups_();
    migrateGroups_(GS, M);
    var pk = personalKey_(me), pg = GS.get(pk);
    if (!pg) {
      var fresh = !hasSheet_(pk);
      pg = { key: pk, name: m.name, kind: 'personal', owner: me, members: [], quit: [], purpose: '', color: colorFor_(pk), created: new Date().toISOString(), by: me };
      saveGroup_(GS, pg); pvBump_();
      var ss = spaceSheet_(pk, who.kind === 'office' ? 'Office - ' + m.name : (m.unit + ' - ' + m.name));
      if (fresh) starterIfNew_(ss, pk, me);
      logIt_(me, m.name, 'Created group', pg, '', 'Personal group');
    } else if (pk !== 'admin' && pg.name !== m.name) { pg.name = m.name; saveGroup_(GS, pg); }
    if (pk === 'admin') seedIfEmpty_(spaceSheet_('admin'));
    var R = roster_(), RM = rosterMap_(R);
    var mine = GS.list.filter(function (g) { return !g.del && membersOf_(g, R).indexOf(me) !== -1; });
    var rank = { personal: 0, shared: 1, office: 2 };
    mine.sort(function (a, b) {
      if (a.key === pk) return -1; if (b.key === pk) return 1;
      return (rank[a.kind] - rank[b.kind]) || String(a.name).localeCompare(String(b.name));
    });
    var spaces = mine.map(function (g) { return groupOut_(g, R, RM, M); });
    var owned = GS.list.filter(function (g) { return !g.del && g.kind === 'shared' && g.owner === me; }).length;
    var p = { kind: who.kind, me: me, name: m.name, unit: who.unit || '', admin: who.kind === 'admin', canCreate: who.kind === 'admin' || owned < 1,
      spaces: spaces, pv: pv_() };
    CacheService.getScriptCache().put('sp_' + p.pv + '_' + me, JSON.stringify(spaces.map(function (s) { return s.key; })), 600);
    return p;
  } finally { lock.releaseLock(); }
}
function groupOut_(g, R, RM, M) {
  var mem = membersOf_(g, R).map(function (k) { return { key: k, name: nameOf_(k, RM, M), unit: unitOf_(k) }; });
  mem.sort(function (a, b) { return (a.key === g.owner ? -1 : b.key === g.owner ? 1 : 0) || String(a.unit + a.name).localeCompare(String(b.unit + b.name)); });
  return { key: g.key, name: g.kind === 'personal' ? nameOf_(g.owner, RM, M) : g.name, kind: g.kind, color: g.color || colorFor_(g.key), purpose: g.purpose,
    owner: g.owner, ownerName: nameOf_(g.owner, RM, M), members: mem, n: mem.length };
}
function allowed_(who, key) {
  var me = memberKey_(who), hit = CacheService.getScriptCache().get('sp_' + pv_() + '_' + me);
  var list = hit ? JSON.parse(hit) : profile_(who).spaces.map(function (s) { return s.key; });
  return list.indexOf(key) !== -1;
}
function profileOut_(who) { return { ok: true, profile: profile_(who) }; }
function peopleOut_(who) {
  return { ok: true, people: roster_().map(function (p) { return { key: p.key, name: p.name, unit: unitOf_(p.key), kind: p.kind }; }) };
}

/* ------------------------------ group actions ------------------------------ */

function withGroups_(who, fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  var out;
  try {
    var M = members_(), m = memberFor_(M, who), GS = groups_();
    migrateGroups_(GS, M);
    out = fn({ M: M, me: m.key, meName: m.name, GS: GS, R: roster_(), admin: who.kind === 'admin' });
  } finally { lock.releaseLock(); }
  if (out && out.ok) { out.profile = profile_(who); }
  return out;
}
function boss_(X, g) { return g.owner === X.me || X.admin; }

function groupCreate_(who, req) {
  return withGroups_(who, function (X) {
    var name = String(req.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return { ok: false, error: 'NAME' };
    if (!X.admin && X.GS.list.some(function (g) { return !g.del && g.kind === 'shared' && g.owner === X.me; })) return { ok: false, error: 'ONE' };
    var key = newId_('g:');
    var g = { key: key, name: name, kind: 'shared', owner: X.me, members: [], quit: [], purpose: String(req.purpose || '').trim().slice(0, 300),
      color: COLORS[X.GS.list.length % COLORS.length], created: new Date().toISOString(), by: X.me };
    saveGroup_(X.GS, g); pvBump_();
    spaceSheet_(key, 'Group - ' + name);
    logIt_(X.me, X.meName, 'Created group', g, '', g.purpose ? 'Purpose: ' + g.purpose : '');
    var added = addMembers_(X, g, req.members || []);
    return { ok: true, key: key, added: added };
  });
}
function addMembers_(X, g, keys) {
  var RM = rosterMap_(X.R), cur = membersOf_(g, X.R), added = [];
  (keys || []).forEach(function (k) {
    k = String(k);
    if (!RM[k] || cur.indexOf(k) !== -1) return;
    var qi = g.quit.indexOf(k); if (qi !== -1) g.quit.splice(qi, 1);
    if (!(g.kind === 'office' && RM[k].kind === 'office')) g.members.push(k);
    cur.push(k); added.push(k);
  });
  if (!added.length) return [];
  saveGroup_(X.GS, g); pvBump_();
  added.forEach(function (k) { logIt_(X.me, X.meName, 'Added', g, nameOf_(k, RM, X.M) + ' (' + unitOf_(k) + ')', ''); });
  notifyAdded_(X, g, added, RM);
  return added;
}
/* Invite message: dashboard chat + push (dashboard lists_auth.gs flNotify_). Never stops the invite. */
function notifyAdded_(X, g, keys, RM) {
  if (!DASHBOARD_URL || !DASH_SECRET) return;
  var gname = g.kind === 'personal' ? (X.meName + '\'s') : g.name;
  var gnameEs = g.kind === 'personal' ? ('De ' + X.meName) : g.kind === 'office' ? 'Oficina' : g.name;
  try {
    askDashboard_({ fl: 'notify', key: DASH_SECRET, to: keys.map(function (k) { return { key: k, uid: (RM[k] || {}).uid || '' }; }),
      en: '📝 ' + X.meName + ' added you to the list group "' + gname + '". Open 📝 Lists to see its lists.',
      es: '📝 ' + X.meName + ' te agregó al grupo de listas "' + gnameEs + '". Abre 📝 Listas para ver sus listas.' });
  } catch (x) { console.error(x); }
}
function groupInvite_(who, req) {
  return withGroups_(who, function (X) {
    var g = X.GS.get(String(req.space || ''));
    if (!g || g.del) return { ok: false, error: 'GONE' };
    if (!boss_(X, g)) return { ok: false, error: 'OWNER' };
    var added = addMembers_(X, g, req.members || []);
    return { ok: true, added: added };
  });
}
/* Lists one person can see in a group: visible to all, picked for them, or made by them. */
function seesList_(l, k, g) { var v = String(l.vis || ''); return !v || l.cby === k || g.owner === k || (',' + v + ',').indexOf(',' + k + ',') !== -1; }
function copyToPersonal_(X, g, k) {
  var pk = personalKey_(k);
  if (!X.GS.get(pk)) saveGroup_(X.GS, { key: pk, name: nameOf_(k, rosterMap_(X.R), X.M), kind: 'personal', owner: k, members: [], quit: [], purpose: '', color: colorFor_(pk), created: new Date().toISOString(), by: k });
  return copyInto_(spaceSheet_(g.key), spaceSheet_(pk, unitOf_(k) + ' - ' + nameOf_(k, rosterMap_(X.R), X.M)), pk, nameOf_(k, rosterMap_(X.R), X.M), k,
    function (l) { return seesList_(l, k, g); });
}
function dropMember_(X, g, k) {
  var i = g.members.indexOf(k); if (i !== -1) g.members.splice(i, 1);
  if (g.kind === 'office' && g.quit.indexOf(k) === -1 && (rosterMap_(X.R)[k] || {}).kind === 'office') g.quit.push(k);
}
function groupRemove_(who, req) {
  return withGroups_(who, function (X) {
    var g = X.GS.get(String(req.space || '')), k = String(req.member || '');
    if (!g || g.del) return { ok: false, error: 'GONE' };
    if (!boss_(X, g)) return { ok: false, error: 'OWNER' };
    if (k === g.owner || membersOf_(g, X.R).indexOf(k) === -1) return { ok: false, error: 'BAD' };
    var n = req.keep ? copyToPersonal_(X, g, k) : 0;
    dropMember_(X, g, k); saveGroup_(X.GS, g); pvBump_();
    logIt_(X.me, X.meName, 'Removed', g, nameOf_(k, rosterMap_(X.R), X.M) + ' (' + unitOf_(k) + ')', req.keep ? 'Kept a copy (' + n + ' lists)' : 'No copy');
    return { ok: true, copied: n };
  });
}
function groupQuit_(who, req) {
  return withGroups_(who, function (X) {
    var g = X.GS.get(String(req.space || ''));
    if (!g || g.del) return { ok: false, error: 'GONE' };
    if (g.owner === X.me) return { ok: false, error: 'OWNER' };
    if (membersOf_(g, X.R).indexOf(X.me) === -1) return { ok: false, error: 'BAD' };
    dropMember_(X, g, X.me); saveGroup_(X.GS, g); pvBump_();
    logIt_(X.me, X.meName, 'Quit', g, X.meName, '');
    return { ok: true };
  });
}
function groupEdit_(who, req) {
  return withGroups_(who, function (X) {
    var g = X.GS.get(String(req.space || ''));
    if (!g || g.del) return { ok: false, error: 'GONE' };
    if (!boss_(X, g)) return { ok: false, error: 'OWNER' };
    var ch = [];
    if (req.purpose !== undefined) { var p = String(req.purpose || '').trim().slice(0, 300); if (p !== g.purpose) { ch.push('Purpose: "' + g.purpose + '" → "' + p + '"'); g.purpose = p; } }
    if (req.name !== undefined && g.kind === 'shared') { var nm = String(req.name || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (nm && nm !== g.name) { ch.push('Name: "' + g.name + '" → "' + nm + '"'); g.name = nm; } }
    if (req.color !== undefined && COLORS.indexOf(String(req.color)) !== -1 && req.color !== g.color) { ch.push('Color'); g.color = String(req.color); }
    if (!ch.length) return { ok: true };
    saveGroup_(X.GS, g); pvBump_();
    logIt_(X.me, X.meName, 'Edited', g, '', ch.join('; '));
    return { ok: true };
  });
}
function groupDelete_(who, req) {
  return withGroups_(who, function (X) {
    var g = X.GS.get(String(req.space || ''));
    if (!g || g.del) return { ok: false, error: 'GONE' };
    if (!boss_(X, g)) return { ok: false, error: 'OWNER' };
    if (g.kind !== 'shared') return { ok: false, error: 'KIND' };
    var mem = membersOf_(g, X.R), RM = rosterMap_(X.R), got = [];
    mem.forEach(function (k) { var n = copyToPersonal_(X, g, k); if (n) got.push(nameOf_(k, RM, X.M) + ' (' + n + ')'); });
    g.del = true; g.delAt = new Date().toISOString(); saveGroup_(X.GS, g); pvBump_();
    logIt_(X.me, X.meName, 'Deleted group', g, '', got.length ? 'Copies to: ' + got.join(', ') : 'No lists to copy');
    return { ok: true };
  });
}

/* Admin "List Groups" page: every group, owner, members, lists, purpose + the full history. */
function adminGroups_(who) {
  if (who.kind !== 'admin') return { ok: false, error: 'ADMIN' };
  var M = members_(), GS = groups_();
  migrateGroups_(GS, M);
  var R = roster_(true), RM = rosterMap_(R);
  var groups = GS.list.filter(function (g) { return !g.del; }).map(function (g) {
    var o = groupOut_(g, R, RM, M), lists = [];
    if (hasSheet_(g.key)) {
      try {
        var d = readSpace_(spaceSheet_(g.key)), cnt = {};
        d.items.forEach(function (i) { if (!i.del) { cnt[i.lid] = cnt[i.lid] || [0, 0]; cnt[i.lid][0]++; if (!i.done) cnt[i.lid][1]++; } });
        lists = d.lists.filter(function (l) { return !l.del; }).map(function (l) {
          var c = cnt[l.id] || [0, 0];
          return { name: l.name, by: l.cby ? nameOf_(l.cby, RM, M) : '', vis: l.vis ? String(l.vis).split(',').map(function (k) { return nameOf_(k, RM, M); }) : null, items: c[0], open: c[1] };
        });
      } catch (x) { console.error(x); }
    }
    o.lists = lists; o.created = g.created; o.createdBy = nameOf_(g.by, RM, M);
    return o;
  });
  var lsh = home_().getSheetByName('GroupLog');
  var log = rows_(lsh, 8).map(function (r) {
    return { at: r[0] instanceof Date ? r[0].getTime() : Number(new Date(r[0])) || 0, by: String(r[2]), action: String(r[3]), group: String(r[5]), target: String(r[6]), detail: String(r[7]) };
  }).reverse();
  return { ok: true, groups: groups, log: log };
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
  var me = memberKey_(who);
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var props = props_();
    var since = Number(req.since) || 0;
    var recs = req.recs || {};
    var pushing = ['lists', 'groups', 'items'].some(function (k) { return recs[k] && recs[k].length; });
    var lastS = Number(props.getProperty(lastSKey_(key)) || 0);
    var vkey = 'vis_' + key + '_' + me;
    /* Nothing new on either side: answer without opening the sheet. */
    if (!pushing && lastS && since >= lastS) {
      var hitV = CacheService.getScriptCache().get(vkey);
      if (hitV) return { ok: true, space: key, now: lastS, lists: [], groups: [], items: [], vis: JSON.parse(hitV), pv: pv_() };
    }

    var g = groups_().get(key) || { key: key, owner: key === 'admin' ? 'admin' : '', kind: 'personal' };
    var boss = g.owner === me;
    var ss = spaceSheet_(key);
    if (key === 'admin') seedIfEmpty_(ss);
    lastS = Number(props.getProperty(lastSKey_(key)) || 0);
    var now = Math.max(Date.now(), lastS + 1);
    var by = String(req.user || who.name || (who.kind === 'admin' ? 'Admin' : '')).slice(0, 60);
    var out = { ok: true, space: key, pv: pv_() };
    var maxS = lastS;
    var translated = 0;
    var visMoved = {}, visible = {};
    var flips = { lists: {}, items: {} }; // deleted or brought back -> their chats follow (Chat.gs)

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
        if (k === 'lists') {
          if (i === undefined) { row[C.cby] = me; row[C.tip] = '0'; row[C.by] = by; }
          else {
            var old = rows[i], owner = old[C.cby] === me || boss || !old[C.cby];
            row[C.cby] = old[C.cby]; row[C.tip] = old[C.tip]; row[C.by] = old[C.by];
            if (!owner) ['name', 'es', 'del', 'vis', 'shop'].forEach(function (f) { row[C[f]] = old[C[f]]; }); // only order may change
            if (String(row[C.vis]) !== String(old[C.vis])) visMoved[rec.id] = 1;
          }
        } else if (k === 'items') {
          if (i === undefined) { row[C.bk] = me; row[C.by] = by; }
          else {
            var oi = rows[i], mayEdit = oi[C.bk] === me || boss || !oi[C.bk];
            row[C.bk] = oi[C.bk]; row[C.by] = oi[C.by];
            if (!mayEdit) { var d = row[C.done], uu = row[C.u]; row = oi.slice(); row[C.done] = d; row[C.u] = uu; row[C.s] = String(now); } // anyone may check it off
          }
        } else if (!rec.by) row[C.by] = by;
        if (i !== undefined && flips[k] && !Number(rows[i][C.del]) !== !Number(row[C.del])) flips[k][rec.id] = Number(row[C.del]) ? 1 : 0;
        if (i === undefined) { idx[rec.id] = rows.length; rows.push(row); } else rows[i] = row;
        changed = true;
      });

      if (k === 'lists') rows.forEach(function (r) {
        if (Number(r[C.del])) return;
        if (seesList_({ vis: r[C.vis], cby: r[C.cby] }, me, g)) visible[String(r[C.id])] = 1;
      });
      /* A list's "who can see it" changed: send it again with everything in it, so newly added people get it. */
      if (k !== 'lists' && Object.keys(visMoved).length) rows.forEach(function (r) { if (visMoved[String(r[C.lid])]) { r[C.s] = String(now); changed = true; } });
      if (k === 'lists') rows.forEach(function (r) { if (visMoved[String(r[C.id])]) r[C.s] = String(now); });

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
      var lidCol = k === 'lists' ? C.id : C.lid;
      out[k] = rows.filter(function (r) {
        var s = Number(r[C.s]) || 0; if (s > maxS) maxS = s;
        return s > since && (visible[String(r[lidCol])] || (k === 'lists' && Number(r[C.del])));
      }).map(function (r) { return fromRow_(cols, r); });
    });

    if ((Object.keys(flips.items).length || Object.keys(flips.lists).length) && typeof chatGone_ === 'function') {
      try { chatGone_(ss, key, flips); } catch (x) { console.error(x); }
    }
    props.setProperty(lastSKey_(key), String(maxS));
    out.now = maxS;
    out.vis = Object.keys(visible);
    CacheService.getScriptCache().put(vkey, JSON.stringify(out.vis), 21600);
    return out;
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Drive folders (run once from the editor: setupFolders) ----------------
 * Creates "Paraiso Dashboard" with a "Family Lists" subfolder in My Drive, moves the dashboard's
 * data sheet into Paraiso Dashboard and this sheet into Family Lists. Safe to run again.
 * Group sheets are created inside Family Lists (folder id kept in LISTS_FOLDER). */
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
  var p = props_();
  p.setProperty('DASH_FOLDER', top.getId());
  p.setProperty('LISTS_FOLDER', lists.getId());
  console.log('Done: ' + top.getUrl());
}
