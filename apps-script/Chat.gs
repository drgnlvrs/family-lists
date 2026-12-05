/* ------------------------- FAMILY LISTS: LIST & ITEM CHAT (Dec 5, 2026) -------------------------
 * Every list in a shared group has a List chat, and every item can have its own item talk.
 * Personal groups (only one member) have no chat. Everyone in the group can use its chats,
 * lists hidden from them with "Who can see this list" included.
 * Live for everyone (CHAT_ADMIN_ONLY = true would make it admin only again).
 *
 * Stored in each group's own sheet (made when first needed):
 *   Chat      one row per message. iid blank = the List chat; otherwise the item's talk.
 *             del: 2 = its item (or list) was deleted; undoing that delete brings the talk back (chatGone_, from sync_).
 *   ChatSeen  how far each person has read each conversation (u) and when (at) -> "Seen" + unread counts.
 * Script property CS_<group> = newest chat change, so phones that are up to date get an answer without the sheet.
 * Photos: Drive "Paraiso Dashboard / Family Lists / Chat photos", private. Each phone gets a photo once (op photo)
 *   and keeps it. The phone sends them already upright, straightened and cropped. No cleanup.
 * Alerts: none, except a message marked Urgent: everyone else in the group gets a push through the dashboard's
 *   notify (flNotify_ in lists_auth.gs, the same one group invites use). The admin account is shared by the family,
 *   so an admin's urgent message also goes to the admin's other devices.
 * One action, chat, with op: pull | send | preview | photo (routed from doPost in Code.gs).
 * ------------------------------------------------------------------------------------------------ */
var CHAT_ADMIN_ONLY = false; // live for everyone since Dec 5, 2026 (true = admin only)
var CHAT_TABS = {
  Chat: ['id', 'lid', 'iid', 'pid', 'by', 'name', 'text', 'ph', 'pd', 'url', 'lt', 'ld', 'li', 'urg', 'ln', 'it', 'at', 's', 'del'],
  ChatSeen: ['c', 'pid', 'name', 'u', 'at', 's']
};
var CHAT_NUM = { urg: 1, at: 1, s: 1, del: 1, u: 1 };

function chat_(who, req) {
  if (CHAT_ADMIN_ONLY && who.kind !== 'admin') return { ok: false, error: 'OFF' };
  var me = chatMe_(who, req);
  if (req.op === 'pull') return chatPull_(who, me, req);
  if (req.op === 'send') return chatSend_(who, me, req);
  if (req.op === 'preview') return chatPreview_(who, req);
  if (req.op === 'photo') return chatPhoto_(who, req);
  return { ok: false, error: 'BAD' };
}

/* The person: their member key + the user name typed at sign-in (the admin account is shared by the family). */
function chatMe_(who, req) {
  var mk = memberKey_(who), u = String(req.user || '').trim().slice(0, 40);
  var name = who.kind === 'admin' ? (u ? u.charAt(0).toUpperCase() + u.slice(1) : 'Admin') : String(who.name || who.uid || '');
  return { key: mk, pid: mk + '~' + u.toLowerCase(), name: name };
}

/* The group, if this person is in it and it is shared (more than one member). Kept 10 minutes per group version. */
function chatGroup_(who, key) {
  key = String(key || '');
  if (!key || !allowed_(who, key)) return null;
  var c = CacheService.getScriptCache(), ck = 'chg_' + pv_() + '_' + key, hit = c.get(ck), o;
  if (hit) o = JSON.parse(hit);
  else {
    var g = groups_().get(key);
    if (!g || g.del) return null;
    o = { key: key, members: membersOf_(g, roster_()) };
    c.put(ck, JSON.stringify(o), 600);
  }
  return o.members.length > 1 ? o : null;
}

function chatSheet_(key) {
  var ss = spaceSheet_(key), c = CacheService.getScriptCache();
  if (!c.get('ctab_' + key)) { ensureTabs_(ss, CHAT_TABS); c.put('ctab_' + key, '1', 21600); }
  return ss;
}
function chatRead_(sh, cols) {
  return rows_(sh, cols.length).map(function (r) {
    var o = {}; cols.forEach(function (c, i) { o[c] = CHAT_NUM[c] ? (Number(r[i]) || 0) : String(r[i]); }); return o;
  });
}
function chatWrite_(sh, cols, list) {
  if (!list.length) return;
  var vals = list.map(function (o) { return cols.map(function (c) { return o[c] === undefined || o[c] === null ? '' : String(o[c]); }); });
  sh.getRange(2, 1, vals.length, cols.length).setNumberFormat('@').setValues(vals);
}
/* Newest chat change for a group (always moves forward). */
function chatBump_(key) {
  var p = props_(), now = Math.max(Date.now(), Number(p.getProperty('CS_' + key) || 0) + 1);
  p.setProperty('CS_' + key, String(now));
  return now;
}

/* ---------- pull: new messages + read marks for each group asked, typing for the open conversation ---------- */
function chatPull_(who, me, req) {
  var out = { ok: true, sp: {} }, sps = req.spaces || {}, P = props_();
  var seen = {};
  (req.seen || []).slice(0, 200).forEach(function (x) { if (x && x.sp && x.c) (seen[x.sp] = seen[x.sp] || []).push(x); });
  Object.keys(sps).slice(0, 25).forEach(function (key) {
    if (!chatGroup_(who, key)) { out.sp[key] = { gone: 1 }; return; }
    if (seen[key]) chatSeenSave_(key, me, seen[key]);
    var since = Number(sps[key]) || 0, cs = Number(P.getProperty('CS_' + key) || 0);
    if (!cs || since >= cs) { out.sp[key] = { now: cs, msgs: [], seen: [] }; return; }
    var ss = chatSheet_(key), f = function (r) { return r.s > since; };
    var msgs = chatRead_(ss.getSheetByName('Chat'), CHAT_TABS.Chat).filter(f);
    msgs.forEach(function (m) { if (Number(m.del) === 1) m.text = ''; });
    out.sp[key] = { now: cs, msgs: msgs, seen: chatRead_(ss.getSheetByName('ChatSeen'), CHAT_TABS.ChatSeen).filter(f) };
  });
  var o = req.open, ty = req.typing;
  if (ty && ty.sp && ty.c && chatGroup_(who, ty.sp)) chatTyping_(ty.sp, ty.c, me);
  if (o && o.sp && o.c && sps.hasOwnProperty(o.sp)) out.typers = chatTypers_(o.sp, o.c, me);
  return out;
}

function chatSeenSave_(key, me, list) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = chatSheet_(key).getSheetByName('ChatSeen'), cols = CHAT_TABS.ChatSeen, rows = chatRead_(sh, cols), now = 0;
    list.forEach(function (x) {
      var c = String(x.c).slice(0, 90), u = Number(x.u) || 0, r = null;
      for (var i = 0; i < rows.length; i++) if (rows[i].c === c && rows[i].pid === me.pid) { r = rows[i]; break; }
      if (r && r.u >= u) return;
      if (!now) now = chatBump_(key);
      if (!r) { r = { c: c, pid: me.pid }; rows.push(r); }
      r.name = me.name; r.u = u; r.at = Date.now(); r.s = now;
    });
    if (now) chatWrite_(sh, cols, rows);
  } finally { lock.releaseLock(); }
}

/* Typing: kept a few seconds in the cache, never in the sheet. */
function chatTyKey_(sp, c) { return 'cty_' + String(sp + '_' + c).replace(/[^A-Za-z0-9_:|-]/g, '').slice(0, 200); }
function chatTyping_(sp, c, me) {
  var cache = CacheService.getScriptCache(), k = chatTyKey_(sp, c), o = {}, now = Date.now();
  try { o = JSON.parse(cache.get(k) || '{}'); } catch (x) {}
  Object.keys(o).forEach(function (p) { if (now - o[p][1] > 8000) delete o[p]; });
  o[me.pid] = [me.name, now];
  cache.put(k, JSON.stringify(o), 20);
}
function chatTypers_(sp, c, me) {
  var o = {}, now = Date.now();
  try { o = JSON.parse(CacheService.getScriptCache().get(chatTyKey_(sp, c)) || '{}'); } catch (x) {}
  return Object.keys(o).filter(function (p) { return p !== me.pid && now - o[p][1] < 7000; }).map(function (p) { return o[p][0]; });
}

/* ---------- send one message (safe to repeat: the same id is saved once) ---------- */
function chatFind_(sh, id) {
  var rows = chatRead_(sh, CHAT_TABS.Chat);
  for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return { row: i + 2, m: rows[i], all: rows };
  return { row: 0, m: null, all: rows };
}
function chatSend_(who, me, req) {
  var key = String(req.sp || ''), g = chatGroup_(who, key);
  if (!g) return { ok: false, error: 'SPACE' };
  var m = req.m || {}, id = String(m.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  var text = String(m.text || '').slice(0, 4000);
  if (!id || !m.lid || (!text.trim() && !(m.ph && m.ph.b64))) return { ok: false, error: 'BAD' };
  var sh = chatSheet_(key).getSheetByName('Chat');
  var had = chatFind_(sh, id).m;
  if (had) return { ok: true, s: had.s, ph: had.ph };
  var ph = '', pd = '';
  if (m.ph && m.ph.b64) {
    var type = /^image\/(jpeg|png|webp)$/.test(String(m.ph.type)) ? String(m.ph.type) : 'image/jpeg';
    var bytes = Utilities.base64Decode(String(m.ph.b64));
    if (bytes.length > 8 * 1024 * 1024) return { ok: false, error: 'BIG' };
    var file = chatFolder_().createFile(Utilities.newBlob(bytes, type, 'chat-' + id + (type === 'image/png' ? '.png' : type === 'image/webp' ? '.webp' : '.jpg')));
    ph = file.getId(); pd = (Number(m.ph.w) || 0) + ',' + (Number(m.ph.h) || 0);
  }
  var url = (text.match(/https?:\/\/[^\s<>"]+/i) || [''])[0].replace(/[).,!?]+$/, '');
  var row, now;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    now = chatBump_(key);
    row = { id: id, lid: String(m.lid).slice(0, 40), iid: String(m.iid || '').slice(0, 40), pid: me.pid, by: me.key, name: me.name, text: text,
      ph: ph, pd: pd, url: url.slice(0, 600), lt: '', ld: '', li: '', urg: m.urg ? 1 : 0, ln: String(m.ln || '').slice(0, 80), it: String(m.it || '').slice(0, 120),
      at: Number(m.at) || now, s: now, del: 0 };
    sh.appendRow(CHAT_TABS.Chat.map(function (c) { return String(row[c]); }));
  } finally { lock.releaseLock(); }
  if (row.urg) chatUrgent_(g, me, row);
  return { ok: true, s: now, ph: ph };
}

function chatFolder_() {
  var p = props_(), id = p.getProperty('CHAT_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (x) {} }
  var lf = p.getProperty('LISTS_FOLDER'), parent;
  try { parent = lf ? DriveApp.getFolderById(lf) : DriveApp.getFileById(home_().getId()).getParents().next(); } catch (x) { parent = DriveApp.getRootFolder(); }
  var f = folderNamed_(parent, 'Chat photos');
  p.setProperty('CHAT_FOLDER', f.getId());
  return f;
}

/* Urgent: a push to everyone else in the group (only admin while CHAT_ADMIN_ONLY). Never stops the message. */
function chatUrgent_(g, me, row) {
  if (!DASHBOARD_URL || !DASH_SECRET) return;
  var to = g.members.filter(function (k) { return k !== me.key || k === 'admin'; });
  if (CHAT_ADMIN_ONLY) to = to.filter(function (k) { return k === 'admin'; });
  if (!to.length) return;
  try {
    var RM = rosterMap_(), where = row.it ? row.ln + ' › ' + row.it : row.ln, body = row.text || '📷';
    askDashboard_({ fl: 'notify', key: DASH_SECRET, to: to.map(function (k) { return { key: k, uid: (RM[k] || {}).uid || '' }; }),
      en: '❗ Urgent · ' + me.name + ' in "' + where + '": ' + body, es: '❗ Urgente · ' + me.name + ' en "' + where + '": ' + body });
  } catch (x) { console.error(x); }
}

/* ---------- link preview card: the page's title, site and picture, saved on the message ---------- */
function chatPreview_(who, req) {
  var key = String(req.sp || '');
  if (!chatGroup_(who, key)) return { ok: false, error: 'SPACE' };
  var sh = chatSheet_(key).getSheetByName('Chat'), f = chatFind_(sh, String(req.id || ''));
  if (!f.m || !f.m.url) return { ok: false, error: 'BAD' };
  if (f.m.lt || f.m.ld) return { ok: true, lt: f.m.lt, ld: f.m.ld, li: f.m.li };
  var url = f.m.url, ld = (url.match(/^https?:\/\/([^\/?#]+)/i) || ['', ''])[1].replace(/^www\./, ''), lt = '', li = '';
  try {
    var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) FamilyLists/1.0', 'Accept-Language': 'en,es;q=0.8' } });
    var html = r.getResponseCode() < 400 ? r.getContentText().slice(0, 300000) : '';
    var meta = function (p) {
      var a = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + p + '["\'][^>]*content=["\']([^"\']+)', 'i')) ||
              html.match(new RegExp('<meta[^>]+content=["\']([^"\']+)["\'][^>]*(?:property|name)=["\']' + p + '["\']', 'i'));
      return a ? a[1] : '';
    };
    lt = meta('og:title') || ((html.match(/<title[^>]*>([^<]*)<\/title>/i) || ['', ''])[1]);
    li = meta('og:image');
    lt = lt.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (li && !/^https:\/\//i.test(li)) li = /^\/\//.test(li) ? 'https:' + li : '';
  } catch (x) { console.error(x); }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var cols = CHAT_TABS.Chat, g = chatFind_(sh, f.m.id);
    if (g.row) {
      g.m.lt = lt || ld; g.m.ld = ld; g.m.li = li.slice(0, 600); g.m.s = chatBump_(key);
      sh.getRange(g.row, 1, 1, cols.length).setNumberFormat('@').setValues([cols.map(function (c) { return String(g.m[c]); })]);
    }
  } finally { lock.releaseLock(); }
  return { ok: true, lt: lt || ld, ld: ld, li: li };
}

/* ---------- one photo, for a phone that doesn't have it yet ---------- */
function chatPhoto_(who, req) {
  var key = String(req.sp || '');
  if (!chatGroup_(who, key)) return { ok: false, error: 'SPACE' };
  var f = chatFind_(chatSheet_(key).getSheetByName('Chat'), String(req.id || ''));
  if (!f.m || !f.m.ph || Number(f.m.del)) return { ok: false, error: 'GONE' };
  var blob = DriveApp.getFileById(f.m.ph).getBlob();
  return { ok: true, type: blob.getContentType(), b64: Utilities.base64Encode(blob.getBytes()) };
}

/* ---------- called by sync_ (Code.gs): items or lists deleted / brought back ---------- */
function chatGone_(ss, key, flips) {
  var sh = ss.getSheetByName('Chat');
  if (!sh || sh.getLastRow() < 2) return;
  var cols = CHAT_TABS.Chat, rows = chatRead_(sh, cols), now = 0;
  rows.forEach(function (m) {
    var f = m.iid && flips.items.hasOwnProperty(m.iid) ? flips.items[m.iid] : flips.lists.hasOwnProperty(m.lid) ? flips.lists[m.lid] : null;
    if (f === null) return;
    var d = f ? (m.del === 1 ? 1 : 2) : (m.del === 2 ? 0 : m.del);
    if (d === m.del) return;
    if (!now) now = chatBump_(key);
    m.del = d; m.s = now;
  });
  if (now) chatWrite_(sh, cols, rows);
}
