/* ------------------------------ FAMILY LISTS: SHEET SCRIPT ------------------------------
 * Saves the Family Lists app's lists, groups and items in this Google Sheet and keeps
 * every phone in step. Free: uses only this sheet and Google's built-in translator.
 *
 * Sign-in (set ONE of these two):
 *   ACCESS_KEY    your own key; people type it in the app once per phone.
 *   DASHBOARD_URL (our family sheet only) sign in with the Mazatlán Dashboard password.
 *
 * Deploy: Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone.
 * Tabs Lists, Groups, Items and Devices are created on the first sync. Rows are matched by id;
 * the newest change (column u) wins, item by item. Deleted rows are kept with del = 1 so
 * every phone learns about the delete. Column s is when the sheet received the change.
 * ---------------------------------------------------------------------------------------- */

var ACCESS_KEY = 'change-this-key';
var DASHBOARD_URL = '';

var TABS = {
  Lists:   ['id', 'name', 'es', 'shop', 'o', 'u', 'del', 's', 'by'],
  Groups:  ['id', 'lid', 'name', 'es', 'u', 'del', 's', 'by'],
  Items:   ['id', 'lid', 'gid', 'text', 'es', 'done', 'u', 'del', 's', 'by'],
  Devices: ['token', 'user', 'added', 'last']
};
var KIND_TAB = { lists: 'Lists', groups: 'Groups', items: 'Items' };
var NAME_COL = { lists: 'name', groups: 'name', items: 'text' };
var NUM_COLS = { shop: 1, o: 1, u: 1, del: 1, s: 1, done: 1 };
var MAX_TRANSLATE = 60; // per sync, to stay well inside the free daily limit

function doGet() { return json_({ ok: true, app: 'Family Lists' }); }

function doPost(e) {
  var req = {};
  try { req = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'BAD' }); }
  try {
    if (req.action === 'login') return json_(login_(req));
    if (req.action === 'sync') return json_(sync_(req));
    if (req.action === 'logout') return json_(logout_(req));
    return json_({ ok: false, error: 'BAD' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'SERVER' });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ------------------------------ sign-in ------------------------------ */

function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8));
}

function login_(req) {
  var code = String(req.code || '').trim();
  if (!code) return { ok: false, error: 'WRONG' };
  var cache = CacheService.getScriptCache();
  var tries = Number(cache.get('wrong') || 0);
  if (tries >= 20) return { ok: false, error: 'PAUSED', minutes: 30 };
  var ok = false;
  if (DASHBOARD_URL) {
    var r = UrlFetchApp.fetch(DASHBOARD_URL, {
      method: 'post', contentType: 'text/plain', muteHttpExceptions: true, followRedirects: true,
      payload: JSON.stringify({ fl: 'auth', code: code, dev: String(req.dev || '').slice(0, 40) })
    });
    var j = {};
    try { j = JSON.parse(r.getContentText()); } catch (x) { return { ok: false, error: 'SERVER' }; }
    if (j.error === 'PAUSED') return { ok: false, error: 'PAUSED', minutes: j.minutes };
    ok = j.ok === true;
  } else if (ACCESS_KEY && ACCESS_KEY !== 'change-this-key') {
    ok = code === ACCESS_KEY;
  } else {
    return { ok: false, error: 'NOT_SET' };
  }
  if (!ok) { cache.put('wrong', String(tries + 1), 1800); return { ok: false, error: 'WRONG' }; }
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureTabs_(ss);
  ss.getSheetByName('Devices').appendRow([hash_(token), String(req.user || '').slice(0, 60), new Date(), new Date()]);
  return { ok: true, token: token };
}

function tokenOk_(token) {
  if (!token) return false;
  var hsh = hash_(token);
  var cache = CacheService.getScriptCache();
  if (cache.get('tok_' + hsh)) return true;
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Devices');
  if (!sh || sh.getLastRow() < 2) return false;
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (vals[i][0] === hsh) {
      sh.getRange(i + 2, 4).setValue(new Date());
      cache.put('tok_' + hsh, '1', 21600);
      return true;
    }
  }
  return false;
}

function logout_(req) {
  if (!req.token) return { ok: true };
  var hsh = hash_(req.token);
  CacheService.getScriptCache().remove('tok_' + hsh);
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Devices');
  if (!sh || sh.getLastRow() < 2) return { ok: true };
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = vals.length - 1; i >= 0; i--) if (vals[i][0] === hsh) sh.deleteRow(i + 2);
  return { ok: true };
}

/* ------------------------------ tabs ------------------------------ */

function ensureTabs_(ss) {
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
      if (name !== 'Devices') sh.getRange(1, 1, sh.getMaxRows(), TABS[name].length).setNumberFormat('@');
    }
  });
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
}

/* Starting lists: loaded once, only if this sheet has no lists yet (SEED lives in Seed.gs, if present). */
function seedIfEmpty_(ss) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SEEDED') || typeof SEED === 'undefined') return;
  if (ss.getSheetByName('Lists').getLastRow() > 1 || ss.getSheetByName('Items').getLastRow() > 1) { props.setProperty('SEEDED', '1'); return; }
  var now = Date.now();
  ['lists', 'groups', 'items'].forEach(function (k) {
    var cols = TABS[KIND_TAB[k]];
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

function sync_(req) {
  if (!tokenOk_(req.token)) return { ok: false, error: 'AUTH' };
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var props = PropertiesService.getScriptProperties();
    var since = Number(req.since) || 0;
    var recs = req.recs || {};
    var pushing = ['lists', 'groups', 'items'].some(function (k) { return recs[k] && recs[k].length; });
    var lastS = Number(props.getProperty('LAST_S') || 0);
    /* Nothing new on either side: answer without opening the sheet. */
    if (!pushing && lastS && since >= lastS) return { ok: true, now: lastS, lists: [], groups: [], items: [] };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureTabs_(ss);
    seedIfEmpty_(ss);
    lastS = Number(props.getProperty('LAST_S') || 0);
    var now = Math.max(Date.now(), lastS + 1);
    var by = String(req.user || '').slice(0, 60);
    var out = { ok: true };
    var maxS = lastS;
    var translated = 0;

    ['lists', 'groups', 'items'].forEach(function (k) {
      var sh = ss.getSheetByName(KIND_TAB[k]);
      var cols = TABS[KIND_TAB[k]];
      var C = {}; cols.forEach(function (c, i) { C[c] = i; });
      var rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).getValues() : [];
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

    props.setProperty('LAST_S', String(maxS));
    out.now = maxS;
    return out;
  } finally {
    lock.releaseLock();
  }
}
