#!/usr/bin/env python3
"""Makes the public copy (https://my-lists.github.io) from this app: python3 public/build.py ../my-lists.github.io
Everything about the owner's own sheet, the dashboard and chat is taken out, and My Google Drive (drive.js) is put in.
It stops with an error if a piece it expects has changed, or if any private word is left."""
import re, shutil, sys, pathlib
SRC = pathlib.Path(__file__).resolve().parent.parent; OUT = pathlib.Path(sys.argv[1])
VERSION = 'v1'
s = (SRC / 'index.html').read_text(encoding='utf-8').replace('\r\n', '\n')

def rep(a, b, n=1):
    global s
    assert s.count(a) == n, (s.count(a), a[:90])
    s = s.replace(a, b)

def fn(name, body):  # swap a whole top-level function
    global s
    i = s.index('  function ' + name + '('); eol = s.index('\n', i); line = s[i:eol]
    j = eol if line.rstrip().split(' //')[0].endswith('}') and line.count('{') == line.count('}') else s.index('\n  }\n', i) + 4
    args = line[line.index('(') + 1:line.index(')')]
    s = s[:i] + (('  function %s(%s) { %s }' % (name, args, body)) if body is not None else '') + s[j:]

# server, group and dashboard code: gone, or handed to drive.js
for f in ['adminPage', 'showOwnSheet', 'embedNotice', 'redeem', 'doLogin', 'loginErr', 'signedIn', 'sameWho', 'dropOtherSpaces', 'pwField', 'gpost', 'loadPeople',
          'peoplePicker', 'inviteModal', 'removeModal', 'quitModal', 'deleteGroupAsk', 'editGroupInfo', 'kindLabel', 'movableTo', 'moveList', 'visModal',
          'applyProfile', 'post', 'dropHidden']:
    fn(f, None)
fn('showSignIn', ''); fn('newGroupModal', ''); fn('visPicker', 'return null;'); fn('visLabel', "return '';"); fn('addListsModal', '')
fn('afterProfile', ''); fn('refreshProfile', ''); fn('authLost', ''); fn('logoutModal', '')
fn('gTitle', "return s ? DRV.title(s) : '';"); fn('groupModal', 'DRV.space(s);'); fn('shareListModal', 'DRV.share(l);'); fn('syncNow', 'DRV.sync();')
fn('modeName', "return DRV.isDrive() ? t('My Google Drive') + ' · ' + (prof().email || '') : t('This device only');")
s = re.sub(r"  /\* Different account on this device:.*?\*/\n", '', s, flags=re.S)
s = re.sub(r"  /\* A sign-in answer from the sheet:.*?\*/\n", '', s, flags=re.S)

# settings and first screen
rep("if (!C.token) return EMBED ? t('Open Lists again from the dashboard.') : t('Signed out. Sign in to sync.');\n    if (syncing) return t('Syncing…');", "if (DRV.status()) return DRV.status();")
i = s.index("        sheetMode && C.token ? h('button'"); j = s.index("t('Log out')) : null));", i)
s = s[:i] + "        DRV.isDrive() ? DRV.buttons() : h('button', { type: 'button', class: 'btn', onclick: function () { closeModal(); showSetup(true); } }, t('Change'))));" + s[j + len("t('Log out')) : null));"):]
rep("    var sheetMode = C && C.mode !== 'local';\n", '')
i = s.index('    if (SHARED_URL && FAMILY) {'); j = s.index("    opts.push(h('button', { type: 'button', class: 'opt', onclick: function () {\n        C = { mode: 'local'", i)
s = s[:i] + '    opts.push(DRV.option());\n' + s[j:]
rep("t(FAMILY ? 'Your lists always work offline. Pick where they are also saved.' : 'Your lists always work offline.')", "t('Your lists always work offline. Pick where they are also saved.')")
rep("t('No sign-in. Nothing leaves this device.')", "t('No sign-in. Nothing leaves this device, and nobody else can see your lists.')")
rep("    'Where should your lists live?':", "    'No sign-in. Nothing leaves this device, and nobody else can see your lists.': 'Sin iniciar sesión. Nada sale de este dispositivo y nadie más ve tus listas.',\n    'Sharing': 'Compartir',\n    'Where should your lists live?':")

# menus
rep("mayEdit && C && C.token && C.mode !== 'local' ? h('button', { type: 'button', role: 'menuitem', class: 'mi', onclick: function () { shareListModal(l); } }", "mayEdit ? h('button', { type: 'button', role: 'menuitem', class: 'mi', onclick: function () { shareListModal(l); } }")
rep("mayEdit && isShared(spaceOf(l.sp)) ? h('button', { type: 'button', role: 'menuitem', class: 'mi', onclick: function () { visModal(l); } }, h('span', { class: 'tick' }, '🔒'), t('Who can see this list')) : null,", '')
i = s.index("      cs && C && C.token ? [h('div', { class: 'mdiv' }),"); j = s.index("t('List Groups (admin)')) : null] : null);", i)
s = s[:i] + "      DRV.isDrive() ? [h('div', { class: 'mdiv' }), h('button', { type: 'button', role: 'menuitem', class: 'mi', onclick: function () { DRV.people(); } }, h('span', { class: 'tick' }, '👥'), t('People I share with'))] : null);" + s[j + len("t('List Groups (admin)')) : null] : null);"):]
rep("t('Group info')", "t('Sharing')", 2)
rep("var sps = spaces(), spSel = null, start = spKey || homeSpace(),", "var sps = spaces().filter(function (x) { return x.kind !== 'one'; }), spSel = null, start = DRV.listHome(spKey || homeSpace()),")
rep("vp = isShared(s) ? visPicker(s, '') : null;", "vp = null;")
rep("C.mode !== 'local' && C.token && !C.lastSync", "C.mode === 'drive' && !C.lastSync")
rep("C && C.token && C.mode !== 'local' ? h('button', { type: 'button', class: 'btn primary', onclick: function () { addListsModal(cs); } }, '📋 ' + t('Add an existing list')) : null,", '')
rep("      l ? h('button', { type: 'button', id: 'shopsw'", "      DRV.bar(),\n      l ? h('button', { type: 'button', id: 'shopsw'")
rep("(C && C.mode === 'local' ? 'local' : 'admin')", "'local'")
rep("if (!D[k][id].sp) D[k][id].sp = 'admin'", "if (!D[k][id].sp) D[k][id].sp = 'local'")
s = re.sub(r"  if \(C && C\.mode === 'shared'\).*?\n  if \(C && typeof C\.since.*?\n  if \(C && !C\.profile\).*?\n", '', s, flags=re.S)

# guide
i = s.index('  var HOW = ['); j = s.index("    ['Everything else', 'Todo lo demás', [", i)
s = s[:i] + '''  var HOW = [
    ['Sharing', 'Compartir', [
      ['Sharing needs My Google Drive. Your lists stay in your Drive, and you choose who sees them.', 'Para compartir necesitas Mi Google Drive. Tus listas siguen en tu Drive y tú eliges quién las ve.'],
      ['Share only one list, or all your lists. "All my lists" includes lists you make later.', 'Comparte solo una lista o todas. "Todas mis listas" incluye las que hagas después.'],
      ['You send the person a link. They sign in with their own Google account, one time.', 'Tú le envías un enlace a la persona. Inicia sesión con su propia cuenta de Google, una sola vez.'],
      ['Change what someone sees, or stop sharing, in Lists ▾ → People I share with.', 'Cambia lo que alguien ve, o deja de compartir, en Listas ▾ → Con quién comparto.'],
      ['Anyone who can see a list can add items and check things off. Only you and the person who added an item can change or remove it.', 'Quien ve una lista puede agregar y marcar artículos. Solo tú y quien agregó un artículo pueden cambiarlo o quitarlo.'],
      ['Changes show up for others within a couple of minutes, or right away when they open the app.', 'Los cambios les llegan a los demás en un par de minutos, o al abrir la app.']]],
''' + s[j:]
rep("    var solo = !FAMILY && (!C || C.mode === 'local');", "    var solo = !DRV.isDrive();")
a = "['👥', '#c05fb0', 'Your groups',"; i = s.index(a); s = s[:i] + s[s.index("\n", i) + 5:]
a = "['🤝', '#7F77DD', 'Share',"; i = s.index(a); j = s.index('\n', i)
s = s[:i] + "['🤝', '#7F77DD', 'Share', 'Open a list, tap Lists ▾ > Share this list, and type their Google email. Share just that list or all of them, and change it any time.', 'Comparte', 'Abre una lista, toca Listas ▾ > Compartir esta lista y escribe su correo de Google. Comparte solo esa o todas, y cámbialo cuando quieras.']," + s[j:]
rep("Lists ▾ shows every list you can see, by group.", "Lists ▾ shows every list you can see."); rep("Listas ▾ muestra cada lista que puedes ver, por grupo.", "Listas ▾ muestra cada lista que puedes ver.")
i = s.index("'The globe switches everything; each section has its own EN/ES too. Spanish names fill in by themselves.'"); j = s.index('\n', i)
s = s[:i] + "'The globe switches everything; each section has its own EN/ES too. Tap an item, or Edit on a section, to type its Spanish name.', 'Inglés o español', 'El globo cambia todo; cada sección tiene su EN/ES. Toca un artículo, o Editar en una sección, para escribir su nombre en español.']" + s[j:]

# start-up and private bits
i = s.index("  /* Dashboard admin:"); j = s.index("  window.addEventListener('online'", i)
s = s[:i] + '  DRV.start();\n' + s[j:]
rep("  render();\n\n  /* ---------- start up ---------- */", '''  Object.assign(window.FL, { saveAll: function () { saveData(); saveUI(); saveConn(); }, setC: function (c) { C = c; }, dirty: dirtyCount, textField: textField, val: val, showSetup: showSetup,
    applyIncoming: applyIncoming, refreshStatus: refreshStatus, busyTyping: function () { var a = document.activeElement; return !!(modalEl || draft || (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && a.type !== 'checkbox')); } });
  DRV = window.FLD(window.FL);
  render();

  /* ---------- start up ---------- */''')
rep("  var draft = '';\n", "  var draft = '', DRV = null; // DRV: My Google Drive (drive.js)\n")
s = re.sub(r"  /\* The shared sheet's web app link.*?\n  var SHARED_URL = .*?\n", '', s)
i = s.index('  /* EMBED: shown inside'); j = s.index("  /* D: every list,", i); s = s[:i] + '  var EMBED = false;\n' + s[j:]
i = s.index('  /* PUBLIC link = no'); j = s.index('  function saveData()', i); s = s[:i] + s[j:]
s = re.sub(r"  if \(EMBED && !localStorage.*?\n  \}\n", '', s, flags=re.S)
s = re.sub(r"^\s*@media \([^\n]*\{ html\.embed [^\n]*\n", '', s, flags=re.M)
i = s.index('  /* ===== Paradise look'); j = s.index('  .xbtn.nox, html.embed', i); s = s[:i] + s[j:]
s = s.replace('.xbtn.nox, html.embed .xbtn.nox', '.xbtn.nox')
s = re.sub(r"^  html\.embed [^\n]*\{[^{}]*\}[^\n]*\n", '', s, flags=re.M)
BAD = re.compile(r"paraiso|dashboard|mazatl|\bpanel\b|\badmin\b|\boffice\b|oficina|google sheet|hoja|drgnlvrs|script\.google|sheet script|embed", re.I)
def entries(m):  # drop Spanish entries that only the private app uses
    q = r"'(?:[^'\\]|\\.)*'"
    return re.sub('(' + q + r'): (' + q + r'),?[ ]?', lambda e: '' if BAD.search(e.group(0)) else e.group(0), m.group(0))
i = s.index('  var UI = { es: {'); j = s.index('\n  } };', i); block = re.sub(r"^    '.*$", entries, s[i:j], flags=re.M)
block = '\n'.join(x for x in block.split('\n') if x.strip()); block += '' if block.rstrip().endswith(',') else ''
s = s[:i] + block + s[j:]
s = re.sub(r"^\s*/\*[^\n]*(?:the sheet|dashboard|Dashboard)[^\n]*\*/\n", '', s, flags=re.M)
s = s.replace(', like the dashboard', '')
s = s.replace("  var EMBED = false;\n", '').replace("      EMBED ? null : (isInstalled()", "      (isInstalled()").replace(" embed: EMBED,", '').replace("    post: post, uid: uid,", "    uid: uid,")
s = re.sub(r"  /\* C: where data lives.*?\*/\n", '  /* C: where lists are saved. null = not chosen yet. mode: local (this device) | drive (My Google Drive, drive.js). */\n', s, flags=re.S)
s = re.sub(r"^\s*// list rows in the dash[^\n]*\n", '', s, flags=re.M)
s = re.sub(r"  /\* -+ list groups \(.*?\*/\n", '  /* ---------- spaces: my own lists, and one for each file somebody shared with me (see drive.js) ---------- */\n', s, flags=re.S)
fn('amBoss', None)
s = s.replace('  /* ---------- admin: List Groups page ---------- */\n', '').replace('  /* ---------- sync with the Google Sheet (one space at a time) ---------- */\n', '')
rep('<link rel="stylesheet" href="chat.css">\n', '')
rep('<script src="chat-photo.js"></script>\n<script src="chat.js"></script>\n', '')
rep('<script>\n', '<script src="drive.js"></script>\n<script>\n')
rep('<title>Family Lists</title>', '<title>Family Lists</title>\n<meta name="description" content="Free shopping, to-do and other lists. Works offline, saves to your own Google Drive, and shares with the people you choose.">')
rep("      dataBox,\n", "      dataBox, h('p', { class: 'ds' }, h('a', { href: 'privacy.html', target: '_blank', rel: 'noopener' }, t('Privacy')), ' · %s'),\n" % VERSION)
rep("    'Sharing': 'Compartir',\n", "    'Sharing': 'Compartir', 'Privacy': 'Privacidad',\n")

sw = (SRC / 'sw.js').read_text()
sw = re.sub(r"var VERSION = .*", "var VERSION = 'ml-%s';" % VERSION, sw)
sw = sw.replace(" 'apps-script/Code.gs',\n  'chat.js', 'chat.css', 'chat-photo.js'];", " 'drive.js', 'privacy.html'];").replace(" && k !== 'fl-chat-photos'; /* chat photos kept across updates */", ';')
man = (SRC / 'manifest.webmanifest').read_text().replace('sync to a Google Sheet', 'can save to your own Google Drive').replace('Shopping, meds and to-do', 'Shopping, to-do and other')
out = {'index.html': s, 'sw.js': sw, 'manifest.webmanifest': man, 'drive.js': (SRC / 'public/drive.js').read_text(), 'privacy.html': (SRC / 'public/privacy.html').read_text(),
       'README.md': '# Family Lists\n\nA free list app that works offline: https://my-lists.github.io/\n\nLists stay on the device, or in each person\'s own Google Drive. There is no server.\nThese files are generated; `drive.js` has the Google Drive saving and sharing.\n'}
left = [(n, l.strip()[:150]) for n, x in out.items() for l in x.split('\n') if BAD.search(l)]
if left: print(*left, sep='\n'); sys.exit('private words left: %d' % len(left))
for n, x in out.items(): (OUT / n).write_text(x, encoding='utf-8')
for n in ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon-48.png']: shutil.copy(SRC / n, OUT / n)
print('built', VERSION, len(s))
