/* ============================================================
   TeTher 网页端 · app.js（零依赖 · DeepSeek 式布局）
   首次：填地址连接 → 之后：左侧会话历史（按时间分组）+ 欢迎页大输入框
   发出第一条消息后输入框落到底部，进入对话线程。

   协议（与 App / tether-pc 桥对齐）：
     建会话  POST /api/session {agent:'build'} → {data:{id}}；回落 POST /session
     发指令  POST /session/:id/prompt_async；回落 POST /session/:id/message
     收消息  GET /session/:id/message → [{id,role,parts,time}]
     中断    POST /session/:id/abort
   地址：完整 URL / IP:PORT / 6 位隧道码（→ tetherai.top/nwct/opencode/码）
   ============================================================ */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  var S = {
    base: '', sessionId: '', online: false, awaiting: false,
    pollTimer: null, pollDelay: 1200, failCount: 0,
    messages: [], localSeq: 0, pendingLocal: [],
    sessions: [], renderedIds: {}, detailOpen: {},
    composer: null,   // 输入框组件根节点（在 welcomeSlot / threadSlot 之间移动）
    demo: false       // 演示模式：请求全部由页面内的假后端应答
  };

  var el = {
    side: $('#side'), sideMask: $('#sideMask'), sideClose: $('#sideClose'), burger: $('#burger'),
    connText: $('#connText'), cdot: $('#cdot'), connChange: $('#connChange'),
    connectPanel: $('#connectPanel'), addrIn: $('#addrIn'), connBtn: $('#connBtn'), connHint: $('#connHint'),
    demoBtn: $('#demoBtn'), demoBadge: $('#demoBadge'),
    savedConns: $('#savedConns'),
    accountBtn: $('#accountBtn'), accountAv: $('#accountAv'), accountTxt: $('#accountTxt'),
    loginModal: $('#loginModal'), accountModal: $('#accountModal'),
    loginEmail: $('#loginEmail'), loginPass: $('#loginPass'), loginBtn: $('#loginBtn'),
    capImg: $('#capImg'), capIn: $('#capIn'), mailRow: $('#mailRow'),
    mailCodeIn: $('#mailCodeIn'), sendCodeBtn: $('#sendCodeBtn'), registerBtn: $('#registerBtn'),
    hwLoginBtn: $('#hwLoginBtn'), hwLoginTxt: $('#hwLoginTxt'), hwNote: $('#hwNote'),
    hwPanel: $('#hwPanel'), hwOpen: $('#hwOpen'), hwWaitTxt: $('#hwWaitTxt'), hwFallback: $('#hwFallback'),
    accEmail: $('#accEmail'), accBound: $('#accBound'), accCloud: $('#accCloud'), accBackend: $('#accBackend'),
    syncPushBtn: $('#syncPushBtn'), syncPullBtn: $('#syncPullBtn'), logoutBtn: $('#logoutBtn'),
    welcome: $('#welcome'), welcomeSlot: $('#welcomeSlot'),
    thread: $('#thread'), threadSlot: $('#threadSlot'), chatLog: $('#chatLog'), dock: $('#dock'),
    topStatus: $('#topStatus'), histGroups: $('#histGroups'), newSessBtn: $('#newSessBtn'),
    composerTpl: $('#composerTpl')
  };

  var LS_ADDR = 'tether-web-addr';
  var LS_SESS = 'tether-web-sessions';

  function ICO(name, size) {
    return '<svg class="ic" width="' + size + '" height="' + size + '" aria-hidden="true">'
      + '<use href="#i-' + name + '"/></svg>';
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function shortId(id) { return String(id).slice(-6); }

  /* ---------- 存储 ---------- */
  function loadSessions() {
    try { return (JSON.parse(localStorage.getItem(LS_SESS) || '{}')[S.base]) || []; }
    catch (e) { return []; }
  }
  function saveSessions() {
    try {
      var all = {};
      try { all = JSON.parse(localStorage.getItem(LS_SESS) || '{}'); } catch (e) {}
      all[S.base] = S.sessions.slice(0, 50);
      localStorage.setItem(LS_SESS, JSON.stringify(all));
    } catch (e) {}
  }

  /* ---------- 地址 ---------- */
  function normalizeAddr(raw) {
    var s = (raw || '').trim();
    if (!s) return null;
    if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
    if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) return 'http://' + s;
    if (/^[a-zA-Z0-9.\-]+:\d{2,5}$/.test(s)) return 'http://' + s;
    if (/^[a-z0-9]{4,10}$/i.test(s)) return 'https://tetherai.top/nwct/opencode/' + s.toLowerCase();
    return null;
  }
  function mixedContentWarn(url) {
    if (location.protocol !== 'https:') return '';
    if (/^https:/i.test(url)) return '';
    if (/^http:\/\/(127\.0\.0\.1|localhost)(:|\/)/i.test(url)) return '';
    return '当前页面是 HTTPS，无法请求 HTTP 地址（浏览器限制）。请用隧道码。';
  }
  function shortAddr(url) {
    var m = String(url).match(/^(?:https?:\/\/)?([^\/]+)/i);
    return m ? m[1] : url;
  }

  /* ---------- 状态 ---------- */
  function setStatus(kind, text) {
    el.cdot.className = 'wa-dot ' + kind;
    el.connText.textContent = text;
    el.topStatus.textContent = S.online ? shortAddr(S.base) : '';
  }
  function setHint(kind, html) {
    el.connHint.className = 'ds-hint' + (kind ? ' ' + kind : '');
    el.connHint.innerHTML = html || '';
  }

  /* ---------- 视图 ---------- */
  function showView(v) { // 'connect' | 'welcome' | 'thread'
    el.connectPanel.hidden = v !== 'connect';
    el.welcome.hidden = v !== 'welcome';
    el.thread.hidden = v !== 'thread';
    el.dock.hidden = v !== 'thread';
    placeComposer(v);
  }
  function currentView() {
    if (!el.connectPanel.hidden) return 'connect';
    if (!el.welcome.hidden) return 'welcome';
    return 'thread';
  }
  function placeComposer(v) {
    if (!S.composer) return;
    if (v === 'welcome' && el.welcomeSlot && S.composer.parentElement !== el.welcomeSlot) {
      el.welcomeSlot.appendChild(S.composer);
    } else if (v === 'thread' && S.composer.parentElement !== el.threadSlot) {
      el.threadSlot.appendChild(S.composer);
    }
  }

  /* ============================================================
     演示模式（后门）：页面内自带一个假 opencode，零网络零安装。
     接口形状与真实后端完全一致，所以走的是同一套渲染路径。
     打开方式：连接页按钮，或 URL 加 ?demo=1
     ============================================================ */
  var DEMO = { sessions: {}, seq: 0 };

  function demoMarkdown(q) {
    var short = q.length > 26 ? q.slice(0, 26) + '…' : (q || '你的请求');
    return '## 已完成\n\n' +
      '针对「' + short + '」，我改了 3 个文件并补了测试。\n\n' +
      '**改动内容**\n\n' +
      '- `utils/format.ts` — 抽出日期与数字格式化\n' +
      '- `utils/parse.ts` — 收敛所有字符串解析入口\n' +
      '- `utils/index.ts` — 只做导出，对外 API 不变\n\n' +
      '```ts\n' +
      '// utils/format.ts\n' +
      'export function formatDate(d: Date, locale = \'zh-CN\'): string {\n' +
      '  return new Intl.DateTimeFormat(locale, {\n' +
      '    year: \'numeric\', month: \'2-digit\', day: \'2-digit\'\n' +
      '  }).format(d)\n' +
      '}\n' +
      '```\n\n' +
      '**验证**：`npm test` 全绿，12 个用例通过。\n\n' +
      '> 这是演示模式的模拟回复。连接你自己的电脑后，这里会是 opencode 的真实输出。';
  }

  function demoNewSession() {
    var id = 'demo' + (++DEMO.seq).toString(36) + Date.now().toString(36).slice(-4);
    DEMO.sessions[id] = { messages: [], startedAt: 0, aborted: false, q: '' };
    return id;
  }

  function demoMessages(sid) {
    var st = DEMO.sessions[sid];
    if (!st) return [];
    var out = st.messages.slice();
    if (!st.startedAt || st.aborted) return out;
    var t = Date.now() - st.startedAt;
    var now = Date.now();
    var a = out[out.length - 1];
    if (!a || a.role !== 'assistant') return out;
    a.parts = [];
    if (t > 500) a.parts.push({ type: 'reasoning', text: '收到请求：' + st.q + '\n先看清目标再动手：\n1) 定位相关文件\n2) 读取现有实现\n3) 改动并验证', time: { start: st.startedAt, end: st.startedAt + Math.min(t, 2300) } });
    if (t > 2500) a.parts.push({ type: 'tool-invocation', tool: 'read', state: 'ok', input: { filePath: 'utils/index.ts' } });
    if (t > 3300) a.parts.push({ type: 'tool-invocation', tool: 'grep', state: 'ok', input: { filePath: 'utils/**/*.ts' } });
    if (t > 4100) a.parts.push({ type: 'tool-invocation', tool: 'write', state: 'ok', input: { filePath: 'utils/format.ts' }, output: '18 lines written' });
    if (t > 5000) a.parts.push({ type: 'text', text: demoMarkdown(st.q) });
    a.time = { start: st.startedAt, end: t > 6600 ? st.startedAt + 6600 : 0 };
    return out;
  }

  function demoApi(method, path, body) {
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        var m;
        if (method === 'POST' && (path === '/api/session' || path === '/session')) {
          return resolve(path === '/api/session' ? { data: { id: demoNewSession() } } : { id: demoNewSession() });
        }
        if ((m = path.match(/^\/session\/([^/]+)\/prompt_async$/)) && method === 'POST') {
          var st = DEMO.sessions[decodeURIComponent(m[1])];
          if (!st) { var e1 = new Error('HTTP 404'); e1.status = 404; return reject(e1); }
          var text = textOfMsg(body || {}).trim();
          st.q = text.split('\n')[0].slice(0, 40);
          st.aborted = false;
          st.messages.push({ id: 'u' + Date.now().toString(36), role: 'user', parts: [{ type: 'text', text: text }], time: { start: Date.now(), end: Date.now() } });
          st.messages.push({ id: 'a' + Date.now().toString(36), role: 'assistant', parts: [], time: { start: 0, end: 0 } });
          st.startedAt = Date.now();
          return resolve({ ok: true });
        }
        if ((m = path.match(/^\/session\/([^/]+)\/message$/)) && method === 'GET') {
          return resolve(demoMessages(decodeURIComponent(m[1])));
        }
        if ((m = path.match(/^\/session\/([^/]+)\/abort$/)) && method === 'POST') {
          var st2 = DEMO.sessions[decodeURIComponent(m[1])];
          if (st2) st2.aborted = true;
          return resolve({ ok: true });
        }
        reject(new Error('演示模式不认识这个接口：' + path));
      }, 60);
    });
  }

  function enterDemo(silent) {
    S.demo = true;
    S.base = 'demo';
    S.sessionId = '';
    S.messages = [];
    S.renderedIds = {};
    S.pendingLocal = [];
    S.online = true;
    S.failCount = 0;
    S.sessions = [];
    el.demoBadge.hidden = false;
    el.connBtn.disabled = false;
    el.addrIn.value = '演示模式（浏览器内模拟）';
    setStatus('on', '演示模式');
    setHint('ok', '已进入演示模式，随便发一条消息试试。');
    showView('welcome');
    createSession().then(function (id) {
      S.sessionId = id;
      setStatus('on', '演示模式 · ' + shortId(id));
      rememberSession(id, '');
    });
  }

  /* ---------- API ---------- */
  function api(method, path, body) {
    if (S.demo) return demoApi(method, path, body);
    var opt = { method: method, headers: { 'Content-Type': 'application/json' } };
    if (body !== undefined) opt.body = JSON.stringify(body);
    return fetch(S.base + path, opt).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  function createSession() {
    return api('POST', '/api/session', { agent: 'build' }).catch(function () {
      return api('POST', '/session', {});
    }).then(function (j) {
      var id = j && (j.data && j.data.id || j.id || j.sessionID);
      if (!id) throw new Error('服务未返回会话 ID');
      return String(id);
    });
  }

  /* ---------- 连接 ---------- */
  function connect(silent) {
    var url = normalizeAddr(el.addrIn.value);
    if (!url) { setHint('err', '地址格式认不出来。试试 <code>192.168.1.5:4096</code>、6 位隧道码，或完整 http(s) 地址。'); return; }
    S.demo = false;
    el.demoBadge.hidden = true;
    S.base = url;
    el.addrIn.value = url;
    try { localStorage.setItem(LS_ADDR, url); } catch (e) {}

    var mixed = mixedContentWarn(url);
    if (mixed) { setStatus('off', '无法连接'); setHint('err', mixed); return; }

    setStatus('busy', '连接中…');
    setHint('', '');
    el.connBtn.disabled = true;

    fetch(url + '/', { mode: 'no-cors' }).then(function () {
      return createSession();
    }).then(function (id) {
      el.connBtn.disabled = false;
      S.sessionId = id;
      S.online = true;
      S.failCount = 0;
      S.messages = [];
      S.renderedIds = {};
      S.pendingLocal = [];
      setStatus('on', '已连接 · ' + shortId(id));
      if (!silent) setHint('ok', '连接成功。');
      rememberConn(url, '');
      S.sessions = loadSessions();
      showView('welcome');
      refreshHistory();
      rememberSession(id, '');
    }).catch(function (e) {
      el.connBtn.disabled = false;
      setStatus('off', '未连接');
      showView('connect');
      if (e instanceof TypeError) {
        setHint('err', '连不上，或被浏览器跨域拦截。局域网直连需 opencode 以 <code>--hostname 0.0.0.0 --cors ' +
          esc(location.origin) + '</code> 启动；最稳的是 App「内网穿透」的 <b>6 位隧道码</b>。');
      } else {
        setHint('err', '服务可达但接口异常：' + esc(e.message) + '。');
      }
    });
  }

  function openConnect() {
    S.online = false;
    S.demo = false;
    stopPoll();
    el.demoBadge.hidden = true;
    setStatus('off', '未连接');
    try { el.addrIn.value = localStorage.getItem(LS_ADDR) || ''; } catch (e) { el.addrIn.value = ''; }
    showView('connect');
  }

  /* ---------- 会话（按时间分组） ---------- */
  function rememberSession(id, title) {
    var found = null;
    for (var i = 0; i < S.sessions.length; i++) if (S.sessions[i].id === id) found = S.sessions[i];
    if (!found) { found = { id: id, title: title || '', ts: Date.now() }; S.sessions.unshift(found); }
    if (title) found.title = title;
    found.ts = Date.now();
    saveSessions();
    renderHistory();
  }

  function groupOf(ts) {
    var day = 86400000;
    var d = Date.now() - ts;
    if (d < day) return '今天';
    if (d < 7 * day) return '7 天内';
    if (d < 30 * day) return '30 天内';
    return '更早';
  }

  function renderHistory() {
    var nav = el.histGroups;
    nav.innerHTML = '';
    if (!S.sessions.length) {
      var empty = document.createElement('div');
      empty.className = 'ds-empty';
      empty.textContent = '还没有会话，开一个吧';
      nav.appendChild(empty);
      return;
    }
    var order = ['今天', '7 天内', '30 天内', '更早'];
    var groups = {};
    order.forEach(function (g) { groups[g] = []; });
    S.sessions.forEach(function (s) { groups[groupOf(s.ts)].push(s); });
    order.forEach(function (g) {
      if (!groups[g].length) return;
      var t = document.createElement('div');
      t.className = 'ds-group-title';
      t.textContent = g;
      nav.appendChild(t);
      groups[g].forEach(function (s) {
        var item = document.createElement('div');
        item.className = 'ds-item' + (s.id === S.sessionId ? ' on' : '');
        var name = document.createElement('span');
        name.className = 'ds-item-name';
        name.textContent = s.title || ('会话 ' + shortId(s.id));
        var del = document.createElement('button');
        del.className = 'ds-item-del';
        del.innerHTML = '<svg class="ic" width="13" height="13" aria-hidden="true"><use href="#i-trash"/></svg>';
        del.title = '从列表移除';
        del.addEventListener('click', function (e) {
          e.stopPropagation();
          S.sessions = S.sessions.filter(function (x) { return x.id !== s.id; });
          saveSessions();
          renderHistory();
        });
        item.appendChild(name);
        item.appendChild(del);
        item.addEventListener('click', function () {
          closeSide();
          if (s.id !== S.sessionId) switchSession(s.id);
        });
        nav.appendChild(item);
      });
    });
  }

  function switchSession(id) {
    if (!S.online || id === S.sessionId) return;
    S.sessionId = id;
    S.messages = [];
    S.renderedIds = {};
    S.pendingLocal = [];
    logIn().innerHTML = '';
    setStatus('on', '已连接 · ' + shortId(id));
    renderHistory();
    refreshHistory();
  }

  function newSession() {
    if (!S.online) return;
    createSession().then(function (id) {
      S.sessionId = id;
      S.messages = [];
      S.renderedIds = {};
      S.pendingLocal = [];
      logIn().innerHTML = '';
      setStatus('on', '已连接 · ' + shortId(id));
      rememberSession(id, '');
      showView('welcome');
      refreshHistory();
    }).catch(function (e) { setHint('err', '新建会话失败：' + esc(e.message)); });
  }

  /* ---------- 渲染 ---------- */
  function logIn() {
    var w = el.chatLog.querySelector('.ds-log-in');
    if (!w) { w = document.createElement('div'); w.className = 'ds-log-in'; el.chatLog.appendChild(w); }
    return w;
  }

  function highlight(codeText) {
    var t = esc(codeText);
    var re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|(^|\n)\s*#[^\n]*)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\b(function|return|if|else|for|while|import|export|from|const|let|var|class|new|await|async|def|fn|pub|use|struct|impl|type|interface|enum|switch|case|break|continue|try|catch|throw|typeof|instanceof|not|and|or|True|False|None|null|undefined|true|false|void|public|private|static|extends|super|this|self)\b|\b(\d+(?:\.\d+)?)\b/g;
    return t.replace(re, function (m, com, str, kw, num) {
      if (com) return '<span class="tk-com">' + com + '</span>';
      if (str) return '<span class="tk-str">' + str + '</span>';
      if (kw) return '<span class="tk-kw">' + kw + '</span>';
      if (num) return '<span class="tk-num">' + num + '</span>';
      return m;
    });
  }

  function renderInline(text) {
    var t = esc(text);
    t = t.replace(/`([^`\n]+)`/g, '<code class="inline">$1</code>');
    t = t.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    return t;
  }

  function mdToHtml(src) {
    var lines = src.replace(/\r\n/g, '\n').split('\n');
    var out = [], i = 0;
    while (i < lines.length) {
      var line = lines[i];
      if (/^\s*```/.test(line)) {
        var lang = line.replace(/^\s*```/, '').trim() || 'code';
        i++;
        var buf = [];
        while (i < lines.length && !/^\s*```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        out.push(codeBlockHtml(lang, buf.join('\n')));
        continue;
      }
      if (/^#{1,3}\s/.test(line)) {
        out.push('<h3>' + renderInline(line.replace(/^#+\s*/, '')) + '</h3>');
        i++; continue;
      }
      if (/^\s*([-*])\s/.test(line)) {
        var items = [];
        while (i < lines.length && /^\s*([-*])\s/.test(lines[i])) {
          items.push('<li>' + renderInline(lines[i].replace(/^\s*[-*]\s*/, '')) + '</li>');
          i++;
        }
        out.push('<ul>' + items.join('') + '</ul>');
        continue;
      }
      if (/^\s*$/.test(line)) { i++; continue; }
      var para = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^\s*```/.test(lines[i]) && !/^#{1,3}\s/.test(lines[i]) && !/^\s*([-*])\s/.test(lines[i])) {
        para.push(esc(lines[i]));
        i++;
      }
      out.push('<p>' + renderInline(para.join('<br>')) + '</p>');
    }
    return out.join('');
  }

  function codeBlockHtml(lang, code) {
    var id = 'cb' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    setTimeout(function () {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () { copyText(code, b); });
    }, 0);
    return '<div class="codeblock"><div class="codeblock-head"><span>' + esc(lang) + '</span>' +
      '<button class="code-copy" id="' + id + '" type="button">' +'<svg class="ic" width="13" height="13" aria-hidden="true"><use href="#i-copy"/></svg>复制</button></div>' +
      '<pre>' + highlight(code) + '</pre></div>';
  }

  function copyText(text, btn) {
    var done = function () {
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(function () { btn.textContent = old; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, done);
    } else {
      var ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (_e) {}
      document.body.removeChild(ta); done();
    }
  }

  function partHtml(part, msgId, idx) {
    if (part.type === 'reasoning') {
      var dur = '';
      if (part.time && part.time.end && part.time.start) dur = ' · ' + ((part.time.end - part.time.start) / 1000).toFixed(1) + 's';
      var key = msgId + ':' + idx + ':open';
      var isOpen = !!S.detailOpen[key];
      return '<details class="think"' + (isOpen ? ' open' : '') + ' data-think="' + esc(key) + '">' +
        '<summary>' + ICO('bulb', 13) + '思考' + dur + '</summary><div class="think-body">' + esc(part.text || '') + '</div></details>';
    }
    if (part.type === 'text') return mdToHtml(part.text || '');
    if (part.type === 'tool' || part.type === 'tool-invocation') {
      var name = part.tool || part.toolName || part.name || 'tool';
      var st = part.state || (part.output ? 'ok' : 'run');
      var stText = st === 'ok' ? '完成' : (st === 'run' || st === 'pending' ? '运行中' : st);
      var inp = part.input || part.args || {};
      var target = inp && (inp.filePath || inp.file_path) ? ' ' + (inp.filePath || inp.file_path)
        : (typeof inp.command === 'string' ? ' ' + inp.command.slice(0, 60) : '');
      return '<div class="tool-line">' + ICO('wrench', 13) + '<span class="t-name">' + esc(name) + '</span>' +
        '<span>' + esc(target) + '</span><span class="t-state">' + esc(stText) + '</span></div>';
    }
    if (part.type === 'file') {
      return '<div class="tool-line"><span class="t-name">文件</span><span>' + esc(part.filename || part.file || '') + '</span></div>';
    }
    return '';
  }

  function fillBody(body, msg) {
    body.innerHTML = '';
    (msg.parts || []).forEach(function (p, idx) {
      var html = partHtml(p, msg.id, idx);
      if (html) body.insertAdjacentHTML('beforeend', html);
    });
    body.querySelectorAll('[data-think]').forEach(function (d) {
      d.addEventListener('toggle', function () {
        S.detailOpen[d.getAttribute('data-think')] = d.open;
      });
    });
  }

  function textOfMsg(m) {
    return ((m.parts || [])).filter(function (p) { return p && typeof p.text === 'string'; })
      .map(function (p) { return p.text; }).join('\n');
  }

  function mergeMessages(incoming) {
    if (!Array.isArray(incoming)) return;
    incoming.forEach(function (m) {
      if (!m || !m.id) return;
      var found = null;
      for (var i = 0; i < S.messages.length; i++) if (S.messages[i].id === m.id) found = S.messages[i];
      if (found) {
        found.parts = m.parts || found.parts;
        found.time = m.time || found.time;
        return;
      }
      if (m.role === 'user' && S.pendingLocal && S.pendingLocal.length &&
          S.pendingLocal[0] === textOfMsg(m)) {
        S.pendingLocal.shift();
        S.renderedIds[m.id] = JSON.stringify(m.parts && m.parts.length) + ':1';
        return;
      }
      S.messages.push(m);
    });
    renderDelta();
  }

  function renderDelta() {
    if (S.messages.length > 0 && currentView() === 'welcome') showView('thread');
    if (currentView() !== 'thread') return;
    var box = logIn();
    var changed = false;
    S.messages.forEach(function (m) {
      var sig = JSON.stringify(m.parts && m.parts.length) + ':' + (m.time && m.time.end ? 1 : 0);
      if (S.renderedIds[m.id] === sig) return;
      var prev = S.renderedIds[m.id] !== undefined;
      S.renderedIds[m.id] = sig;
      changed = true;
      var exist = box.querySelector('[data-mid="' + (window.CSS && CSS.escape ? CSS.escape(m.id) : m.id) + '"]');
      if (exist && prev) {
        fillBody(exist.querySelector('.msg-body'), m);
      } else if (!exist) {
        var div = document.createElement('div');
        div.className = 'msg ' + (m.role === 'user' ? 'user' : 'assistant');
        div.dataset.mid = m.id;
        if (m.role === 'user') {
          var b = document.createElement('div');
          b.className = 'msg-bubble';
          b.textContent = textOfMsg(m);
          div.appendChild(b);
        } else {
          var head = document.createElement('div');
          head.className = 'msg-head';
          var av = document.createElement('span');
          av.className = 'msg-avatar';
          av.innerHTML = '<svg class="ic" width="13" height="13" aria-hidden="true"><use href="#i-chat"/></svg>';
          var nm = document.createElement('span');
          nm.className = 'msg-name';
          nm.textContent = 'TeTher';
          head.appendChild(av); head.appendChild(nm);
          var body = document.createElement('div');
          body.className = 'msg-body';
          div.appendChild(head);
          div.appendChild(body);
          fillBody(body, m);
        }
        box.appendChild(div);
      }
    });
    if (changed) el.chatLog.scrollTop = el.chatLog.scrollHeight;
  }

  function appendLocalUser(text) {
    var id = 'local-' + (++S.localSeq);
    if (!S.pendingLocal) S.pendingLocal = [];
    S.pendingLocal.push(text);
    S.messages.push({ id: id, role: 'user', parts: [{ type: 'text', text: text }], time: { start: Date.now(), end: Date.now() } });
    renderDelta();
  }

  function sysLine(text, hint) {
    if (currentView() !== 'thread') showView('thread');
    var d = document.createElement('div');
    d.className = 'sysline';
    d.textContent = text;
    if (hint) {
      var h = document.createElement('span');
      h.className = 'hint';
      h.textContent = hint;
      d.appendChild(h);
    }
    logIn().appendChild(d);
    el.chatLog.scrollTop = el.chatLog.scrollHeight;
  }

  /* ---------- 历史 / 轮询 ---------- */
  function refreshHistory() {
    if (!S.sessionId) return;
    api('GET', '/session/' + encodeURIComponent(S.sessionId) + '/message').then(function (list) {
      mergeMessages(list || []);
      // 历史为空保持欢迎页；有内容已在 renderDelta 中切到线程
    }).catch(function () {});
  }

  function startPoll() {
    stopPoll();
    S.pollTimer = setInterval(function () {
      if (!S.online || !S.sessionId) return;
      api('GET', '/session/' + encodeURIComponent(S.sessionId) + '/message').then(function (list) {
        S.failCount = 0;
        mergeMessages(list || []);
        if (S.awaiting && isSettled()) finishAwait();
      }).catch(function () {
        S.failCount++;
        if (S.failCount >= 4) {
          if (S.awaiting) finishAwait();
          disconnect('连接中断', '连续多次拉取消息失败，请重新连接。');
        }
      });
    }, S.pollDelay);
  }
  function stopPoll() {
    if (S.pollTimer) { clearInterval(S.pollTimer); S.pollTimer = null; }
  }

  function isSettled() {
    var lastA = null;
    for (var i = S.messages.length - 1; i >= 0; i--) {
      if (S.messages[i].role === 'assistant') { lastA = S.messages[i]; break; }
    }
    if (!lastA) return false;
    var hasText = (lastA.parts || []).some(function (p) { return p.type === 'text'; });
    return hasText && lastA.time && lastA.time.end > 0;
  }

  function disconnect(msg, hint) {
    S.online = false;
    S.sessionId = '';
    stopPoll();
    setStatus('off', msg || '未连接');
    setHint('err', hint || '');
    showView('connect');
  }

  /* ---------- 输入组件 ---------- */
  function buildComposer() {
    S.composer = el.composerTpl.content.firstElementChild.cloneNode(true);
    var ta = S.composer.querySelector('#promptIn');
    var sendBtn = S.composer.querySelector('#sendBtn');
    var abortBtn = S.composer.querySelector('#abortBtn');

    function autosize() {
      ta.style.height = 'auto';
      ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
    }
    ta.addEventListener('input', autosize);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
    sendBtn.addEventListener('click', send);
    abortBtn.addEventListener('click', abort);
    renderTemplates();
  }

  /* ============================================================
     账号 · 云同步 · 快捷指令 · 连接列表
     接口对齐线上真实服务端（cloud-sync-server-v2.js，端口 3012）：
       POST /auth/register {email,password} → {success,token,email}
       POST /auth/login    {email,password} → {success,token,email}
       GET  /auth/me       Bearer           → {success,email,linked}
       POST /sync   Bearer {tools,customTemplates}
       GET  /query  Bearer                  → {success,tools,customTemplates}
       GET  /auth/huawei/url?state=         → {success,url}
       登录后 sync/query 会自动合并「本账号 + 已关联的鸿蒙账号」的数据，
       所以手机端同步过的内容，网页端登录即可见。
     ============================================================ */
  var LS_API = 'tether-web-api';
  var LS_TOKEN = 'tether-web-token';
  var LS_TOOLS = 'tether-web-tools';
  var LS_TPLS = 'tether-web-templates';

  var A = { token: '', email: '', linked: 0, huawei: false, busy: false };

  function isLocalPreview() {
    return /^(127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0)$/.test(location.hostname);
  }

  var PROD_API = 'https://tetherai.top/api/tether';
  var apiOverride = '';   // 本地后端探不通时，回落到线上正式接口

  function apiBase() {
    if (apiOverride) return apiOverride;
    var q = new URLSearchParams(location.search).get('api');
    if (q) { try { localStorage.setItem(LS_API, q); } catch (e) {} return q.replace(/\/+$/, ''); }
    var saved = '';
    try { saved = localStorage.getItem(LS_API) || ''; } catch (e) {}
    if (saved) return saved.replace(/\/+$/, '');
    // 本地预览（127.0.0.1 / localhost）自动指向本地后端，无需手写 ?api=
    if (isLocalPreview()) return 'http://' + location.hostname + ':3092/api/tether';
    return '/api/tether';
  }

  // 启动时探一次：本地预览若没有本地后端，自动改用线上接口，
  // 这样在电脑上直接打开预览页也能登录（不必先起后端）
  function resolveBackend() {
    if (!isLocalPreview()) return Promise.resolve();
    var local = 'http://' + location.hostname + ':3092/api/tether';
    return new Promise(function (resolve) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; apiOverride = PROD_API; resolve(); } }, 1200);
      fetch(local + '/health').then(function (r) {
        if (done) return;
        done = true; clearTimeout(t);
        if (!r.ok) apiOverride = PROD_API;
        resolve();
      }).catch(function () {
        if (done) return;
        done = true; clearTimeout(t);
        apiOverride = PROD_API;   // 本地没后端 → 用线上
        resolve();
      });
    });
  }

  function lsGet(key, dflt) {
    try { var v = localStorage.getItem(key); return v === null ? dflt : JSON.parse(v); }
    catch (e) { return dflt; }
  }
  function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }

  // 服务端错误用 HTTP 4xx + {error:'中文原因'}，所以这里不因非 2xx 抛错，
  // 而是把 body 与 status 一起返回，让调用方按 error 给准确提示。
  function authApi(path, body, method, token) {
    var opt = { method: method || 'POST', headers: { 'Content-Type': 'application/json' } };
    if (token) opt.headers['Authorization'] = 'Bearer ' + token;
    if (body !== undefined) opt.body = JSON.stringify(body);
    return fetch(apiBase() + path, opt).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = JSON.parse(t); } catch (e) {}
        if (j === null) {
          var e = new Error(r.status === 404
            ? '这个地址上没有后端接口（HTTP 404）。本地预览请用 app.html?api=http://127.0.0.1:3092/api/tether。'
            : ('HTTP ' + r.status));
          e.status = r.status;
          throw e;
        }
        j._status = r.status;
        return j;
      });
    });
  }

  /* ---------- 人机验证 + 注册模式 + 发送验证码 ---------- */
  var capId = null;

  function loadCaptcha() {
    authApi('/auth/captcha', undefined, 'GET').then(function (c) {
      if (!c || !c.success) return;
      capId = c.id;
      if (el.capImg) el.capImg.innerHTML = c.svg;
      if (el.capIn) el.capIn.value = '';
    }).catch(function () {});
  }

  /* ---------- 注册模式 + 邮箱验证码（对外注册要验邮箱，与启明页同一套逻辑） ---------- */
  var authMode = 'login';

  function setMode(m) {
    authMode = m;
    if (el.mailRow) el.mailRow.hidden = (m !== 'register');
    if (el.loginBtn) el.loginBtn.className = 'ds-mode-btn' + (m === 'login' ? ' on' : '');
    if (el.registerBtn) el.registerBtn.className = 'ds-mode-btn' + (m === 'register' ? ' on' : '');
    loadCaptcha();
  }

  function sendMailCode() {
    var email = (el.loginEmail.value || '').trim();
    var capT = el.capIn ? el.capIn.value : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setModalHint('loginHint', 'err', '请先填写正确的邮箱'); return; }
    if (!capT) { setModalHint('loginHint', 'err', '请先输入人机验证字符'); return; }
    el.sendCodeBtn.disabled = true;
    setModalHint('loginHint', '', '验证码发送中…');
    authApi('/auth/email-code', { email: email, captchaId: capId, captchaText: capT }).then(function (j) {
      el.sendCodeBtn.disabled = false;
      if (j.success) {
        setModalHint('loginHint', 'ok', '验证码已发送到 ' + email + '，10 分钟内有效');
        var n = 60;
        var tm = setInterval(function () {
          n--;
          el.sendCodeBtn.textContent = n + 's';
          if (n <= 0) { clearInterval(tm); el.sendCodeBtn.disabled = false; el.sendCodeBtn.textContent = '发送验证码'; }
        }, 1000);
        return;
      }
      if (j.error === 'captcha_wrong') loadCaptcha();
      var em = {
        captcha_wrong: '人机验证不对，已刷新，请重填',
        email_invalid: '邮箱格式不对',
        code_cooldown: '发送太频繁，请稍等一会儿再点',
        smtp_not_configured: '邮件服务未配置，暂时无法发送',
        send_failed: '发送失败，请稍后重试'
      };
      setModalHint('loginHint', 'err', em[j.error] || ('发送失败：' + (j.error || '未知')));
    }).catch(function (e) {
      el.sendCodeBtn.disabled = false;
      setModalHint('loginHint', 'err', e.message || '网络异常');
    });
  }

  function register() {
    var email = (el.loginEmail.value || '').trim();
    var pass = el.loginPass.value || '';
    var mailC = el.mailCodeIn ? el.mailCodeIn.value : '';
    if (!email) { setModalHint('loginHint', 'err', '请填邮箱'); return; }
    if (pass.length < 6) { setModalHint('loginHint', 'err', '密码至少 6 位'); return; }
    if (!mailC) { setModalHint('loginHint', 'err', '请先点「发送验证码」，把收到的 6 位数字填这里'); return; }
    el.loginBtn.disabled = true;
    setModalHint('loginHint', '', '注册中…');
    authApi('/auth/register', { email: email, password: pass, mailCode: mailC }).then(function (j) {
      el.loginBtn.disabled = false;
      if (j.success && j.token) {
        setSession(j, email);
        el.loginPass.value = '';
        if (el.mailCodeIn) el.mailCodeIn.value = '';
        closeModal('login');
        openModal('account');
        return;
      }
      var em = {
        '该邮箱已注册，请直接登录': '该邮箱已注册，点「登 录」即可',
        mail_code_required: '请先发送并填写邮箱验证码',
        mail_code_wrong: '邮箱验证码不对，请检查',
        mail_code_too_many: '验证码错误次数过多，请重新发送'
      };
      setModalHint('loginHint', 'err', em[j.error] || (j.error || '注册失败'));
      loadCaptcha();
    }).catch(function (e) {
      el.loginBtn.disabled = false;
      setModalHint('loginHint', 'err', e.message || '网络异常');
    });
  }


  /* ---------- 本地：连接列表 / 快捷指令 ---------- */
  function loadTools() { return lsGet(LS_TOOLS, []); }
  function saveTools(list) { lsSet(LS_TOOLS, list.slice(0, 60)); renderSavedConns(); }

  // 与 App 完全一致的 SyncTool 结构，保证两端互相读得懂
  function connToTool(addr, label) {
    var name = (label || addr || '').trim() || '未命名连接';
    return {
      id: 'web_' + String(addr || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 28),
      toolType: 'Opencode',
      toolName: name,
      displayName: name,
      address: addr || '',
      authToken: '',
      connectionMode: 'SSE',
      description: '来自 TeTher 网页端',
      directory: '/',
      meta: JSON.stringify({ from: 'web', at: Date.now() })
    };
  }

  function rememberConn(addr, label) {
    if (!addr) return;
    var list = loadTools();
    var found = null;
    for (var i = 0; i < list.length; i++) if (list[i].address === addr) found = list[i];
    if (found) { if (label) { found.toolName = label; found.displayName = label; } }
    else list.unshift(connToTool(addr, label));
    saveTools(list);
  }

  function renderSavedConns() {
    var box = el.savedConns;
    if (!box) return;
    box.innerHTML = '';
    var list = loadTools().filter(function (t) { return t.address; });
    if (!list.length) { box.hidden = true; return; }
    box.hidden = false;
    var t = document.createElement('div');
    t.className = 'ds-saved-title';
    t.textContent = '已保存的连接';
    box.appendChild(t);
    list.slice(0, 6).forEach(function (tool) {
      var b = document.createElement('button');
      b.className = 'ds-saved-item';
      b.type = 'button';
      var n = document.createElement('span');
      n.className = 'n';
      n.textContent = tool.displayName || tool.toolName || tool.address;
      var a = document.createElement('span');
      a.className = 'a';
      a.textContent = tool.address;
      b.appendChild(n); b.appendChild(a);
      b.addEventListener('click', function () {
        el.addrIn.value = tool.address;
        connect(false);
      });
      box.appendChild(b);
    });
  }

  function loadTpls() { var a = lsGet(LS_TPLS, []); return Array.isArray(a) ? a : []; }
  function saveTpls(list) { lsSet(LS_TPLS, list.slice(0, 40)); renderTemplates(); }

  function renderTemplates() {
    if (!S.composer) return;
    var row = S.composer.querySelector('#tplRow');
    if (!row) return;
    var list = loadTpls();
    row.innerHTML = '';
    if (!list.length) { row.hidden = true; return; }
    row.hidden = false;
    list.forEach(function (text, idx) {
      var chip = document.createElement('span');
      chip.className = 'ds-tpl';
      var t = document.createElement('span');
      t.className = 't';
      t.textContent = text;
      t.title = text;
      var d = document.createElement('button');
      d.className = 'd';
      d.type = 'button';
      d.title = '删除这条指令';
      d.innerHTML = '<svg class="ic" width="11" height="11" aria-hidden="true"><use href="#i-x"/></svg>';
      d.addEventListener('click', function (e) {
        e.stopPropagation();
        var cur = loadTpls(); cur.splice(idx, 1); saveTpls(cur);
      });
      chip.appendChild(t); chip.appendChild(d);
      chip.addEventListener('click', function () {
        var ta = S.composer.querySelector('#promptIn');
        ta.value = text; ta.focus();
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
      });
      row.appendChild(chip);
    });
    var add = document.createElement('button');
    add.className = 'ds-tpl ds-tpl-add';
    add.type = 'button';
    add.textContent = '＋ 存为快捷指令';
    add.addEventListener('click', function () {
      var ta = S.composer.querySelector('#promptIn');
      var v = (ta.value || '').trim();
      if (!v) { ta.focus(); return; }
      var cur = loadTpls();
      if (cur.indexOf(v) < 0) cur.push(v.slice(0, 120));
      saveTpls(cur);
    });
    row.appendChild(add);
  }

  /* ---------- 账号展示 ---------- */
  function displayName() {
    if (!A.email) return '';
    if (A.huawei || /@huawei\.local$/.test(A.email)) return '华为账号';
    return A.email;
  }

  function renderAccount() {
    if (!el.accountTxt) return;
    if (A.token) {
      var n = displayName();
      el.accountTxt.textContent = n;
      el.accountAv.textContent = n.charAt(0);
      el.accountAv.className = 'ds-account-av';
    } else {
      el.accountTxt.textContent = '登录 / 注册';
      el.accountAv.textContent = '?';
      el.accountAv.className = 'ds-account-av guest';
    }
  }

  function setSession(j, fallbackEmail) {
    A.token = j.token;
    A.email = j.email || fallbackEmail || '';
    A.huawei = !!j.huawei || /@huawei\.local$/.test(A.email);
    lsSet(LS_TOKEN, { token: A.token, email: A.email, huawei: A.huawei });
    renderAccount();
  }

  function openModal(which) {
    var m = which === 'login' ? el.loginModal : el.accountModal;
    if (!m) return;
    if (which === 'account') fillAccountModal();
    if (which === 'login') { checkBackend(); hwPrefetch(); setMode('login'); }
    m.hidden = false;
  }
  function closeModal(which) {
    var m = which === 'login' ? el.loginModal : el.accountModal;
    if (m) m.hidden = true;
    if (which === 'login' && typeof hwStopPoll === 'function') hwStopPoll();
  }

  function checkBackend() {
    if (S.backendOk !== undefined) return;
    S.backendOk = null;
    fetch(apiBase() + '/health').then(function (r) { S.backendOk = r.ok; }).catch(function () { S.backendOk = false; })
      .then(function () {
        if (S.backendOk === false && el.hwNote) {
          hwNoteSet('err', '连不上后端（' + apiBase() + '）。本地预览请用 app.html?api=http://127.0.0.1:3092/api/tether；部署后无需参数。');
        }
      });
  }

  function fillAccountModal() {
    el.accEmail.textContent = displayName() || '—';
    el.accBound.textContent = A.linked > 0
      ? ('已关联 ' + A.linked + ' 个设备账号')
      : '未关联（在 App 登录并同步一次即可自动关联）';
    el.accCloud.textContent = '查询中…';
    if (el.accBackend) el.accBackend.textContent = apiBase();
    authApi('/query', undefined, 'GET', A.token).then(function (j) {
      if (!j || j.success === false) { el.accCloud.textContent = '读取失败'; return; }
      el.accCloud.textContent = (j.tools || []).length + ' 个连接 · ' + (j.customTemplates || []).length + ' 条快捷指令';
    }).catch(function () { el.accCloud.textContent = '读取失败'; });
  }

  /* ---------- 邮箱登录 / 注册（注册要邮箱验证码，与启明页一致） ---------- */
  function login() {
    var email = (el.loginEmail.value || '').trim();
    var pass = el.loginPass.value || '';
    var capT = el.capIn ? el.capIn.value : '';
    if (!email) { setModalHint('loginHint', 'err', '请填邮箱'); return; }
    if (pass.length < 6) { setModalHint('loginHint', 'err', '密码至少 6 位'); return; }
    if (!capT) { setModalHint('loginHint', 'err', '请输入人机验证字符'); loadCaptcha(); return; }
    el.loginBtn.disabled = true;
    setModalHint('loginHint', '', '登录中…');

    authApi('/auth/login', { email: email, password: pass, captchaId: capId, captchaText: capT })
      .then(function (j) {
        el.loginBtn.disabled = false;
        if (j.success && j.token) {
          setSession(j, email);
          el.loginPass.value = '';
          if (el.capIn) el.capIn.value = '';
          closeModal('login');
          openModal('account');
          return;
        }
        // 未注册 → 切到注册模式（要邮箱验证码）
        if (j._status === 404 || /未注册/.test(j.error || '')) {
          setMode('register');
          setModalHint('loginHint', '', '该邮箱还没注册：先点「发送验证码」，把邮件里的 6 位数字填上，再点「注 册」。');
          return;
        }
        setModalHint('loginHint', 'err', j.error || '登录失败');
        loadCaptcha();
      }).catch(function (e) {
        el.loginBtn.disabled = false;
        setModalHint('loginHint', 'err', e instanceof TypeError
          ? ('连不上服务器（' + apiBase() + '）')
          : (e.message || '网络异常'));
        loadCaptcha();
      });
  }

  function logout() {
    if (A.token) authApi('/auth/logout', { token: A.token }).catch(function () {});
    A.token = ''; A.email = ''; A.linked = 0; A.huawei = false;
    try { localStorage.removeItem(LS_TOKEN); } catch (e) {}
    renderAccount();
    closeModal('account');
  }

  function restoreSession() {
    var s = lsGet(LS_TOKEN, null);
    if (!s || !s.token) return;
    A.token = s.token; A.email = s.email || ''; A.huawei = !!s.huawei;
    renderAccount();
    authApi('/auth/me', undefined, 'GET', A.token).then(function (j) {
      if (!j || j.success === false) { logout(); return; }
      A.email = j.email || A.email;
      A.linked = (j.linked || []).length;
      A.huawei = /@huawei\.local$/.test(A.email);
      lsSet(LS_TOKEN, { token: A.token, email: A.email, huawei: A.huawei });
      renderAccount();
    }).catch(function () {});
  }

  /* ---------- 云同步 ---------- */
  function mergeTools(local, remote) {
    var out = remote.slice();
    local.forEach(function (t) {
      var hit = false;
      for (var i = 0; i < out.length; i++) if (out[i].id && out[i].id === t.id) hit = true;
      if (!hit) out.push(t);
    });
    return out;
  }
  function mergeTpls(local, remote) {
    var out = remote.slice();
    local.forEach(function (t) { if (out.indexOf(t) < 0) out.push(t); });
    return out;
  }

  function syncPush() {
    if (!A.token) return;
    el.syncPushBtn.disabled = true;
    setModalHint('syncHint', '', '同步中…');
    authApi('/query', undefined, 'GET', A.token).then(function (j) {
      var merged = mergeTools(loadTools(), (j && j.tools) || []);
      var tpls = mergeTpls(loadTpls(), (j && j.customTemplates) || []);
      return authApi('/sync', { tools: merged, customTemplates: tpls }, 'POST', A.token);
    }).then(function (r) {
      el.syncPushBtn.disabled = false;
      if (!r || r.success === false) { setModalHint('syncHint', 'err', '同步失败：' + ((r && r.error) || '未知')); return; }
      setModalHint('syncHint', 'ok', '已同步到云端。手机端下次同步即可看到。');
      fillAccountModal();
    }).catch(function (e) {
      el.syncPushBtn.disabled = false;
      setModalHint('syncHint', 'err', '同步失败：' + (e.message || '网络异常'));
    });
  }

  function syncPull() {
    if (!A.token) return;
    el.syncPullBtn.disabled = true;
    setModalHint('syncHint', '', '取回中…');
    authApi('/query', undefined, 'GET', A.token).then(function (j) {
      el.syncPullBtn.disabled = false;
      if (!j || j.success === false) { setModalHint('syncHint', 'err', '取回失败'); return; }
      saveTools(mergeTools(loadTools(), j.tools || []));
      saveTpls(mergeTpls(loadTpls(), j.customTemplates || []));
      setModalHint('syncHint', 'ok', '已取回云端数据。');
      fillAccountModal();
    }).catch(function (e) {
      el.syncPullBtn.disabled = false;
      setModalHint('syncHint', 'err', '取回失败：' + (e.message || '网络异常'));
    });
  }

  function setModalHint(id, cls, text) {
    var h = document.getElementById(id);
    if (!h) return;
    h.className = 'ds-modal-hint' + (cls ? ' ' + cls : '');
    h.textContent = text || '';
  }

  /* ---------- 华为账号网页授权 ---------- */
  var HW_STATE_KEY = 'tether-web-hw-state';

  function hwNoteSet(cls, text) {
    if (!el.hwNote) return;
    el.hwNote.className = 'ds-hw-note' + (cls ? ' ' + cls : '');
    el.hwNote.textContent = text;
  }

  var hwPollTimer = null;
  var hwPollSid = '';
  var hwPre = null;   // 预取的设备码：打开登录框时就取好，点按钮时可同步开窗（不被拦截）
  var hwWin = null;   // 华为授权窗口引用：登录成功后要把它关掉

  // 轻量顶部提示
  function toast(text) {
    var d = document.createElement('div');
    d.className = 'ds-toast';
    d.textContent = text;
    document.body.appendChild(d);
    setTimeout(function () { d.classList.add('on'); }, 20);
    setTimeout(function () { d.classList.remove('on'); setTimeout(function () { d.remove(); }, 300); }, 3200);
  }

  // 提前向华为申请一个设备码，这样用户点「华为账号登录」时能立刻同步打开窗口
  function hwPrefetch() {
    if (hwPre && Date.now() < hwPre.expiresAt - 5000) return;
    authApi('/auth/huawei/device', undefined, 'GET').then(function (j) {
      if (j && j.success) {
        hwPre = {
          sid: j.sid, verifyUrl: j.verifyUrl, interval: Number(j.interval || 3),
          expiresAt: Date.now() + (Number(j.scanExpiresIn) || 120) * 1000
        };
      }
    }).catch(function () {});
  }

  function hwStopPoll() {
    if (hwPollTimer) { clearTimeout(hwPollTimer); hwPollTimer = null; }
    hwPollSid = '';
  }

  function hwShowPanel(show) {
    if (el.hwPanel) el.hwPanel.hidden = !show;
  }

  function hwFmtCode(c) {
    var t = String(c || '');
    if (t.length > 4) return t.slice(0, 4) + '-' + t.slice(4);
    return t || '--------';
  }

  // 华为「扫码/设备码授权」：服务端拿设备码 → 用户去华为页确认 → 服务端轮询取 openID。
  // 这条链路不需要回调地址，所以不用在 AGC 里登记 redirect_uri。
  function hwOpenPanel(url, sid, interval, blocked) {
    hwShowPanel(true);
    if (el.hwWaitTxt) el.hwWaitTxt.textContent = '等待华为授权…';
    if (el.hwFallback) el.hwFallback.hidden = !blocked;
    if (el.hwOpen) {
      el.hwOpen.onclick = function () {
        var w2 = window.open(url, 'huawei-auth', 'width=520,height=740');
        if (w2) hwWin = w2; else location.href = url;
      };
    }
    hwPollStart(sid, interval);
  }

  function huaweiLogin() {
    if (!el.hwLoginBtn) return;
    hwStopPoll();
    hwShowPanel(false);

    // 首选：用打开登录框时就预取好的地址，在本轮点击里同步开窗（浏览器不会拦）
    if (hwPre && Date.now() < hwPre.expiresAt - 5000) {
      var pre = hwPre;
      hwPre = null;
      var win0 = null;
      try { win0 = window.open(pre.verifyUrl, 'huawei-auth', 'width=520,height=740,menubar=no,toolbar=no,location=yes,resizable=yes,scrollbars=yes'); } catch (e) {}
      hwWin = win0 || null;
      setTimeout(hwPrefetch, 800);   // 顺手备下一个
      if (win0 && !win0.closed) {
        hwNoteSet('', '已打开华为登录页，登录并点「授权并登录」即可。');
        hwOpenPanel(pre.verifyUrl, pre.sid, pre.interval, false);
      } else {
        hwNoteSet('err', '弹窗被拦截了。点下面按钮打开华为登录页。');
        hwOpenPanel(pre.verifyUrl, pre.sid, pre.interval, true);
      }
      return;
    }

    // 兜底：现场申请（异步，开不了同步窗，给手动按钮）
    el.hwLoginBtn.disabled = true;
    hwNoteSet('', '正在打开华为登录页…');
    var win = null;
    try { win = window.open('', 'huawei-auth', 'width=520,height=740,menubar=no,toolbar=no,location=yes,resizable=yes,scrollbars=yes'); } catch (e) {}
    hwWin = win || null;

    authApi('/auth/huawei/device', undefined, 'GET').then(function (j) {
      el.hwLoginBtn.disabled = false;
      if (!j || !j.success) {
        if (win) { try { win.close(); } catch (e) {} }
        var ec = (j && j.error) || '';
        if (ec === 'not_configured') {
          hwNoteSet('err', '服务端尚未配置华为账号（缺 HUAWEI_CLIENT_ID / HUAWEI_CLIENT_SECRET）。');
        } else if (ec === 'not found') {
          hwNoteSet('err', '当前服务端版本较旧，还没有扫码授权接口。');
        } else {
          hwNoteSet('err', '获取授权失败：' + (ec || '未知错误'));
        }
        return;
      }
      var url = j.verifyUrl;
      var blocked = true;
      if (win && !win.closed) {
        win.location.href = url;
        blocked = false;
        hwNoteSet('', '已打开华为登录页，登录并点「授权并登录」即可。');
      } else {
        hwNoteSet('err', '弹窗被拦截了。点下面按钮打开华为登录页。');
      }
      setTimeout(hwPrefetch, 800);
      hwOpenPanel(url, j.sid, Number(j.interval || 3), blocked);
    }).catch(function (e) {
      el.hwLoginBtn.disabled = false;
      if (win) { try { win.close(); } catch (e2) {} }
      hwNoteSet('err', e instanceof TypeError ? ('连不上服务器（' + apiBase() + '）') : ('打开华为登录页失败：' + e.message));
    });
  }

  function hwPollStart(sid, interval) {
    hwPollSid = sid;
    var iv = Math.max(2, interval || 3) * 1000;
    var tries = 0;
    (function loop() {
      if (hwPollSid !== sid) return;
      if (tries++ > 200) { hwNoteSet('err', '授权超时，请重新点击华为账号登录。'); hwShowPanel(false); return; }
      authApi('/auth/huawei/device/poll?sid=' + encodeURIComponent(sid), undefined, 'GET').then(function (j) {
        if (hwPollSid !== sid) return;
        if (j && j.success && j.token) {
          hwStopPoll();
          try { if (hwWin && !hwWin.closed) hwWin.close(); } catch (e) {}
          hwWin = null;
          if (el.hwWaitTxt) el.hwWaitTxt.textContent = '授权成功，正在登录…';
          hwShowPanel(false);
          hwPre = null;
          setTimeout(hwPrefetch, 800);
          setSession(j);
          closeModal('login');
          toast('华为账号登录成功');
          openModal('account');
          return;
        }
        if (j && j.pending) { hwPollTimer = setTimeout(loop, iv); return; }
        var ec = (j && j.error) || '';
        if (ec === 'session_expired') {
          hwNoteSet('err', '授权码已过期，请重新点击华为账号登录。');
        } else if (ec === 'no_openid') {
          hwNoteSet('err', '华为未返回账号标识，请重试。');
        } else {
          hwNoteSet('err', '授权失败：' + (ec || '未知错误') + '，请重试。');
        }
        hwShowPanel(false);
      }).catch(function () {
        if (hwPollSid !== sid) return;
        hwPollTimer = setTimeout(loop, iv * 1.5);
      });
    })();
  }

  window.addEventListener('message', function (ev) {
    if (ev.origin !== location.origin) return;
    var d = ev.data;
    if (!d || typeof d !== 'object' || !('token' in d)) return;
    handleHwResult(d);
  });


  function send() {
    var ta = S.composer.querySelector('#promptIn');
    var sendBtn = S.composer.querySelector('#sendBtn');
    var abortBtn = S.composer.querySelector('#abortBtn');
    var text = ta.value.trim();
    if (!text || !S.online || S.awaiting) return;
    ta.value = '';
    ta.style.height = 'auto';
    appendLocalUser(text);
    rememberSession(S.sessionId, text.split('\n')[0].slice(0, 24));
    S.awaiting = true;
    sendBtn.hidden = true;
    abortBtn.hidden = false;
    var w = document.createElement('div');
    w.className = 'waiting';
    w.id = 'waitLine';
    w.textContent = '工作中';
    logIn().appendChild(w);
    el.chatLog.scrollTop = el.chatLog.scrollHeight;
    api('POST', '/session/' + encodeURIComponent(S.sessionId) + '/prompt_async',
      { role: 'user', parts: [{ type: 'text', text: text }] }
    ).catch(function (e) {
      if (e.status === 404 || e.status === 405) {
        return api('POST', '/session/' + encodeURIComponent(S.sessionId) + '/message',
          { role: 'user', parts: [{ type: 'text', text: text }] });
      }
      throw e;
    }).catch(function (e) {
      finishAwait();
      sysLine('发送失败：' + (e.message || '网络异常'), '检查连接后重试。');
    });
    startPoll();
  }

  function finishAwait() {
    S.awaiting = false;
    var sendBtn = S.composer.querySelector('#sendBtn');
    var abortBtn = S.composer.querySelector('#abortBtn');
    sendBtn.hidden = false;
    abortBtn.hidden = true;
    var w = document.getElementById('waitLine');
    if (w) w.remove();
  }

  function abort() {
    if (!S.sessionId) return;
    api('POST', '/session/' + encodeURIComponent(S.sessionId) + '/abort').catch(function () {});
    finishAwait();
  }

  /* ---------- 侧栏抽屉（移动端） ---------- */
  function openSide() { el.side.classList.add('open'); el.sideMask.hidden = false; }
  function closeSide() { el.side.classList.remove('open'); el.sideMask.hidden = true; }
  el.burger.addEventListener('click', openSide);
  el.sideClose.addEventListener('click', closeSide);
  el.sideMask.addEventListener('click', closeSide);

  el.connBtn.addEventListener('click', function () { connect(false); });
  el.addrIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') connect(false); });
  el.connChange.addEventListener('click', openConnect);
  el.newSessBtn.addEventListener('click', newSession);
  if (el.demoBtn) el.demoBtn.addEventListener('click', function () { enterDemo(false); });

  /* ---------- 账号相关事件 ---------- */
  if (el.accountBtn) el.accountBtn.addEventListener('click', function () {
    openModal(A.token ? 'account' : 'login');
  });
  if (el.loginBtn) el.loginBtn.addEventListener('click', function () {
    if (authMode !== 'login') { setMode('login'); return; }
    login();
  });
  if (el.registerBtn) el.registerBtn.addEventListener('click', function () {
    if (authMode !== 'register') { setMode('register'); return; }
    register();
  });
  if (el.sendCodeBtn) el.sendCodeBtn.addEventListener('click', sendMailCode);
  if (el.hwLoginBtn) el.hwLoginBtn.addEventListener('click', huaweiLogin);
  if (el.loginPass) el.loginPass.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { if (authMode === 'register') register(); else login(); }
  });
  if (el.loginEmail) el.loginEmail.addEventListener('keydown', function (e) { if (e.key === 'Enter') el.loginPass.focus(); });
  if (el.syncPushBtn) el.syncPushBtn.addEventListener('click', syncPush);
  if (el.syncPullBtn) el.syncPullBtn.addEventListener('click', syncPull);
  if (el.logoutBtn) el.logoutBtn.addEventListener('click', logout);
  $$('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { closeModal(b.getAttribute('data-close')); });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeModal('login'); closeModal('account'); }
  });

  /* ---------- 启动 ---------- */
  (function boot() {
    buildComposer();
    resolveBackend().then(bootAfterBackend);
  })();

  function bootAfterBackend() {
    var qs = new URLSearchParams(location.search);
    // 后门：?demo=1 直接进演示模式（不走任何网络）
    if (qs.get('demo') === '1') { enterDemo(true); return; }
    var pre = qs.get('addr');
    if (pre) el.addrIn.value = pre;
    else { try { el.addrIn.value = localStorage.getItem(LS_ADDR) || ''; } catch (e) {} }
    // 整页跳转授权回来后，从 hash 里取会话令牌
    var hwHash = (location.hash || '').match(/hwauth=([^&]+)/);
    if (hwHash) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      var tk = decodeURIComponent(hwHash[1]);
      A.token = tk;
      authApi('/auth/me', undefined, 'GET', tk).then(function (j) {
        if (!j || j.success === false) { A.token = ''; renderAccount(); return; }
        A.email = j.email || '';
        A.huawei = /@huawei\.local$/.test(A.email);
        A.linked = (j.linked || []).length;
        lsSet(LS_TOKEN, { token: A.token, email: A.email, huawei: A.huawei });
        renderAccount();
        openModal('account');
      }).catch(function () {});
    }
    showView('connect');
    renderSavedConns();
    renderAccount();
    restoreSession();
    if (el.addrIn.value.trim()) connect(true); // 静默重连，失败则停留在连接页
  }
})();
