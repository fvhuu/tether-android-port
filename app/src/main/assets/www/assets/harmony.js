/* ============================================================
   TeTher 安卓移植版 · 鸿蒙功能层 harmony.js
   把鸿蒙版 App 的原生能力搬到 WebView 之上：
     - 工具卡片首页 / 编辑工具（认证信息、HTTP / WebSocket）
     - 设置（主题、沉浸光感、非局域网连接、后台运行、性能）
     - 内网穿透地址管理（免费 2 条，Pro 不限）
     - 兑换 VIP（POST /api/tether/vip/redeem，鸿蒙端同款接口）
     - 对话增强（顶部搜索 / 编辑 / 清空、切换会话、表格渲染、工具耗时）
   不改官方 app.js；数据继续兼容 tether-web-tools，可随账号云同步。
   ============================================================ */
(function () {
  'use strict';

  var B = window.TetherAndroid;
  if (!B || typeof B.isAndroid !== 'function' || !B.isAndroid()) return;

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  var API = 'https://tetherai.top/api/tether';
  var LS_TOOLS = 'tether-web-tools';
  var LS_SETTINGS = 'hm-settings';
  var LS_VIP = 'hm-vip';
  var LS_TUNNELS = 'hm-tunnels';
  var LS_DEVICE = 'hm-device-id';
  var LS_CURRENT = 'hm-current-tool';

  var APP_VERSION = (function () {
    try { return (typeof B.getVersion === 'function' && B.getVersion()) || '1.6.4-android.4'; }
    catch (e) { return '1.6.4-android.4'; }
  })();

  var ICO = {
    back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
    add: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    gear: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    menu: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>',
    eye: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.5 10.5 0 0 1 12 19c-7 0-11-7-11-7a19 19 0 0 1 4.22-5.06"/><path d="M9.9 4.24A10 10 0 0 1 12 5c7 0 11 7 11 7a19 19 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>'
  };

  var ICON_OPTIONS = {
    code: '</>', harmony: 'H', terminal: '>_', cloud: '☁', rocket: '🚀', server: '▤', star: '★', bolt: '⚡'
  };

  /* ---------------- 存储 ---------------- */
  function loadJson(key, dflt) {
    try { var v = localStorage.getItem(key); return v == null ? dflt : JSON.parse(v); }
    catch (e) { return dflt; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function loadText(key, dflt) {
    try { var v = localStorage.getItem(key); return v == null ? dflt : v; } catch (e) { return dflt; }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function toast(msg) {
    if (typeof window.__tetherAndroidToast === 'function') window.__tetherAndroidToast(String(msg || ''));
  }

  /* ---------------- 设置 ---------------- */
  function defaultSettings() {
    return { theme: 'auto', immersive: true, nonLan: false, backgroundRun: true, performance: 'smooth' };
  }
  function loadSettings() {
    var s = loadJson(LS_SETTINGS, {}) || {};
    var d = defaultSettings();
    Object.keys(d).forEach(function (k) { if (s[k] === undefined) s[k] = d[k]; });
    return s;
  }
  function saveSettings(s) { saveJson(LS_SETTINGS, s); }

  function applySettings() {
    var s = loadSettings();
    var actual = s.theme;
    if (actual === 'auto') {
      var dark = false;
      try { dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) {}
      actual = dark ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-hm-theme', actual);
    document.documentElement.setAttribute('data-hm-theme-pref', s.theme);
    document.body.classList.toggle('hm-immersive', !!s.immersive && s.performance !== 'saver');
    document.body.classList.toggle('hm-saver', s.performance === 'saver');
    document.body.classList.toggle('hm-nonlan', !!s.nonLan);
    try {
      if (typeof B.setBackgroundRun === 'function') B.setBackgroundRun(!!s.backgroundRun);
    } catch (e) {}
  }
  try {
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onScheme = function () { if (loadSettings().theme === 'auto') applySettings(); };
      if (mq.addEventListener) mq.addEventListener('change', onScheme);
      else if (mq.addListener) mq.addListener(onScheme);
    }
  } catch (e) {}

  /* ---------------- 工具（兼容网页端 SyncTool 结构） ---------------- */
  function defaultTools() {
    return [
      {
        id: 'hm_opencode', toolType: 'Opencode', toolName: 'OpenCode', displayName: 'OpenCode',
        address: '', authToken: '', connectionMode: 'HTTP', description: 'OpenCode 编程工具',
        directory: '/', meta: JSON.stringify({ icon: 'code', from: 'harmony' })
      },
      {
        id: 'hm_deveco', toolType: 'Opencode', toolName: 'deveco-code', displayName: 'deveco-code',
        address: '', authToken: '', connectionMode: 'HTTP', description: 'HarmonyOS 的 CLI 编程工具',
        directory: '/', meta: JSON.stringify({ icon: 'harmony', from: 'harmony' })
      }
    ];
  }
  function loadTools() {
    var arr = loadJson(LS_TOOLS, []);
    return Array.isArray(arr) ? arr : [];
  }
  function saveTools(arr) {
    try { localStorage.setItem(LS_TOOLS, JSON.stringify((arr || []).slice(0, 60))); } catch (e) {}
  }
  function ensureSeeded() {
    var arr = loadTools();
    if (!arr.length) { arr = defaultTools(); saveTools(arr); }
  }
  function metaOf(t) {
    try { return JSON.parse(t.meta || '{}') || {}; } catch (e) { return {}; }
  }
  function setMeta(t, patch) {
    var m = metaOf(t);
    Object.keys(patch).forEach(function (k) { m[k] = patch[k]; });
    t.meta = JSON.stringify(m);
  }
  function findTool(id) {
    var arr = loadTools();
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  function displayOf(t) { return (t && (t.displayName || t.toolName || t.address)) || '未命名工具'; }
  function toolIcon(t) {
    var m = metaOf(t);
    return ICON_OPTIONS[m.icon] || ICON_OPTIONS.code;
  }
  function cleanDisplayName(t) {
    var s = displayOf(t);
    return String(s).slice(0, 24);
  }

  // 鸿蒙版地址既可能是 http(s)://、host:port、6 位隧道码，也可能是 ws(s)://（WebSocket 模式）
  function normalizeHttpBase(address) {
    var a = String(address || '').trim();
    if (!a) return '';
    if (/^ws:\/\//i.test(a)) a = 'http://' + a.slice(5);
    else if (/^wss:\/\//i.test(a)) a = 'https://' + a.slice(6);
    else if (!/^https?:\/\//i.test(a)) {
      if (/^[A-Za-z0-9]{4,10}$/.test(a)) return 'https://tetherai.top/nwct/opencode/' + a;
      a = 'http://' + a;
    }
    return a.replace(/\/+$/, '');
  }
  function isTunnelCode(a) { return /^[A-Za-z0-9]{4,10}$/.test(String(a || '').trim()); }

  function currentTool() {
    var id = loadText(LS_CURRENT, '');
    if (id) { var t = findTool(id); if (t) return t; }
    var base = '';
    try { base = (window.__tetherProbe && window.__tetherProbe.base) || ''; } catch (e) {}
    if (!base) base = normalizeHttpBase(loadText('tether-web-addr', ''));
    if (!base) return null;
    var arr = loadTools();
    for (var i = 0; i < arr.length; i++) {
      if (normalizeHttpBase(arr[i].address) === base.replace(/\/+$/, '')) return arr[i];
    }
    return null;
  }
  function findToolByBase(base) {
    base = String(base || '').replace(/\/+$/, '');
    if (!base) return null;
    var arr = loadTools();
    for (var i = 0; i < arr.length; i++) {
      if (normalizeHttpBase(arr[i].address) === base) return arr[i];
    }
    return null;
  }

  /* ---------------- VIP 会员状态 ---------------- */
  function loadVip() {
    var v = loadJson(LS_VIP, null);
    if (!v || typeof v !== 'object') return null;
    return v.active ? v : null;
  }
  function isPro() { return !!loadVip(); }
  function vipSync() {
    var v = loadVip();
    if (!v) return false;
    return !!(v.sync || v.syncSubscription || v.subscriptionSync);
  }
  function setVipActive(resp, code) {
    var j = resp || {};
    var info = {
      active: true,
      at: Date.now(),
      codeTail: String(code || '').slice(-4),
      plan: j.plan || j.type || j.vipPlan || 'pro',
      permanent: j.permanent !== false,
      expiresAt: j.expiresAt || j.expireAt || j.vipExpireAt || j.expiredAt || '',
      sync: !!(j.sync || j.syncSubscription || j.subscription || j.hasSync),
      raw: j
    };
    saveJson(LS_VIP, info);
    paintVipBadges();
    return info;
  }
  var paintingAccount = false;
  function paintVipBadges() {
    var v = loadVip();
    $$('.hm-pro-badge').forEach(function (b) { b.hidden = !v; });
    $$('.hm-sync-badge').forEach(function (b) { b.hidden = !vipSync(); });
    var sideTxt = $('#accountTxt');
    if (sideTxt && !paintingAccount) {
      paintingAccount = true;
      try {
        var cur = (sideTxt.textContent || '').trim();
        var base = cur.replace(/\s*·\s*PRO\s*$/, '');
        var isLoginPrompt = /^登录|注册$/.test(base);
        var want = (v && base && !isLoginPrompt) ? (base + ' · PRO') : base;
        if (want !== cur) sideTxt.textContent = want;  // 避免 MutationObserver 自触发死循环
      } finally { paintingAccount = false; }
    }
  }
  function observeAccountText() {
    var sideTxt = $('#accountTxt');
    if (!sideTxt || !window.MutationObserver) return;
    new MutationObserver(function () {
      if (!paintingAccount) paintVipBadges();
    }).observe(sideTxt, { childList: true, characterData: true, subtree: true });
  }

  /* ---------------- 穿透地址 ---------------- */
  function loadTunnels() {
    var arr = loadJson(LS_TUNNELS, []);
    return Array.isArray(arr) ? arr : [];
  }
  function saveTunnels(arr) { saveJson(LS_TUNNELS, arr.slice(0, 50)); }
  var TUNNEL_LIMIT_FREE = 2;
  var TUTORIALS = [
    { name: 'Cloudflare Tunnel', desc: '免费把本机端口映射到 trycloudflare.com 或自有域名', url: 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/' },
    { name: 'frp', desc: '自建公网服务器做内网穿透，适合长期使用', url: 'https://github.com/fatedier/frp' },
    { name: 'ngrok', desc: '一条命令生成公网 HTTPS 地址，调试方便', url: 'https://ngrok.com/docs' }
  ];

  /* ---------------- 原生 HTTP ---------------- */
  function nf(url, opts) {
    if (window.TetherPort && typeof window.TetherPort.nativeFetch === 'function') {
      return window.TetherPort.nativeFetch(url, opts || {});
    }
    return fetch(url, opts || {}).then(function (r) {
      return r.text().then(function (t) { return { ok: r.ok, status: r.status, body: t, ms: 0 }; });
    });
  }
  function parseJson(s) { try { return JSON.parse(s); } catch (e) { return null; } }

  function deviceId() {
    var id = loadText(LS_DEVICE, '');
    if (id) return id;
    var rnd = '';
    try {
      if (window.crypto && crypto.getRandomValues) {
        var a = new Uint8Array(8); crypto.getRandomValues(a);
        for (var i = 0; i < a.length; i++) rnd += ('0' + a[i].toString(16)).slice(-2);
      }
    } catch (e) {}
    if (!rnd) rnd = Math.random().toString(36).slice(2, 12);
    id = 'and-' + rnd;
    try { localStorage.setItem(LS_DEVICE, id); } catch (e) {}
    return id;
  }

  /* ---------------- 壳 DOM ---------------- */
  var shell = document.createElement('div');
  shell.id = 'hmShell';
  shell.className = 'hm-shell';
  shell.hidden = true;
  shell.innerHTML = '<div class="hm-page" id="hmPage"></div>';
  document.body.appendChild(shell);
  var pageEl = $('#hmPage');

  var navStack = [{ page: 'home' }];
  var shellFromChat = false;
  var editState = { id: null, icon: 'code', mode: 'HTTP', confirmDelete: false, draft: null };
  var redeemUi = { msg: '', kind: '', busy: false };
  var hwState = { sid: '', userCode: '', verifyUrl: '', interval: 3, scanExpiresIn: 120, msg: '', kind: '', busy: false, timer: null, expiresAt: 0 };
  var tunnelEditingId = null;
  var tunnelConfirmDelete = '';

  function top(route) { return navStack[navStack.length - 1] || route || { page: 'home' }; }
  function go(route) { navStack.push(route); render(); }
  function replace(route) { navStack[navStack.length - 1] = route; render(); }
  function back() {
    if (navStack.length > 1) { navStack.pop(); render(); }
    else hideShell();
  }

  function showShell() {
    shell.hidden = false;
    document.body.classList.add('hm-shell-open');
    updateChatbar();
  }
  function hideShell() {
    shell.hidden = true;
    document.body.classList.remove('hm-shell-open');
    updateChatbar();
  }
  function openHome(fromChat) {
    shellFromChat = !!fromChat;
    navStack = [{ page: 'home' }];
    showShell();
    render();
    paintVipBadges();
  }
  window.__tetherOpenRedeem = function () {
    navStack = [{ page: 'home' }, { page: 'redeem' }];
    redeemUi = { msg: '', kind: '', busy: false };
    showShell();
    render();
  };

  /* ---------------- 页面头 ---------------- */
  function head(title, opts) {
    opts = opts || {};
    return '<header class="hm-head">' +
      (opts.back === false
        ? '<div class="hm-head-brand"><span class="hm-logo-mark">&gt;</span><span>TeTher</span></div>'
        : '<button class="hm-icon-btn" type="button" data-act="nav-back" aria-label="返回">' + ICO.back + '</button><span class="hm-head-title">' + esc(title) + '</span>') +
      '<span class="hm-head-spacer"></span>' +
      (opts.right || '') +
      '</header>';
  }

  /* ---------------- 首页 ---------------- */
  function statusHtml(t) {
    var a = String(t.address || '').trim();
    if (!a) return '<span class="hm-status off" data-status-id="' + esc(t.id) + '">未配置</span>';
    if (isTunnelCode(a)) return '<span class="hm-status neutral" data-status-id="' + esc(t.id) + '">隧道码</span>';
    return '<span class="hm-status checking" data-status-id="' + esc(t.id) + '">检测中…</span>';
  }

  function toolCardHtml(t) {
    var meta = metaOf(t);
    var proto = String(t.connectionMode || 'HTTP').toUpperCase();
    if (proto === 'SSE') proto = 'HTTP';
    var desc = t.description || (t.toolType === 'Opencode' ? 'OpenCode 编程工具' : '');
    var addr = String(t.address || '').trim();
    var addrText = addr ? (isTunnelCode(addr) ? '隧道码 ' + addr : addr) : '未配置地址，点击编辑';
    return '<div class="hm-tool-wrap" data-tool-id="' + esc(t.id) + '">' +
      '<button class="hm-tool-swipe" type="button" data-act="delete-tool" data-id="' + esc(t.id) + '">删除</button>' +
      '<div class="hm-tool-card" data-act="open-tool" data-id="' + esc(t.id) + '">' +
        '<div class="hm-tool-ic hm-ic-' + esc(meta.icon || 'code') + '">' + esc(toolIcon(t)) + '</div>' +
        '<div class="hm-tool-main">' +
          '<div class="hm-tool-top"><b>' + esc(cleanDisplayName(t)) + '</b>' + statusHtml(t) + '</div>' +
          '<div class="hm-tool-desc">' + esc(desc || '点击连接') + '</div>' +
          '<div class="hm-tool-meta">' + esc(t.toolType || 'Opencode') + ' · ' + esc(proto) + ' · ' + esc(addrText) + '</div>' +
        '</div>' +
        '<button class="hm-tool-edit" type="button" data-act="edit-tool" data-id="' + esc(t.id) + '" aria-label="编辑工具">' + ICO.edit + '</button>' +
      '</div></div>';
  }

  function renderHome() {
    var tools = loadTools();
    var vip = loadVip();
    var html = head('TeTher', {
      back: false,
      right: '<button class="hm-icon-btn" type="button" data-act="new-tool" aria-label="新增工具">' + ICO.add + '</button>' +
        '<button class="hm-icon-btn" type="button" data-act="open-settings" aria-label="设置">' + ICO.gear + '</button>'
    });
    html += '<div class="hm-home-top">' +
      '<div class="hm-home-badges">' +
        '<span class="hm-pro-badge hm-badge-pro"' + (vip ? '' : ' hidden') + '>PRO</span>' +
        '<span class="hm-sync-badge hm-badge-sync"' + (vipSync() ? '' : ' hidden') + '>SYNC</span>' +
        '<span class="hm-home-count">' + tools.length + ' 个工具</span>' +
      '</div>' +
      '<div class="hm-home-tagline">远程连接电脑上的 AI 编程工具</div>' +
    '</div>';
    html += '<div class="hm-tool-list" id="hmTools">' + tools.map(toolCardHtml).join('') + '</div>';
    html += '<div class="hm-quick-grid">' +
      '<button class="hm-quick-btn" type="button" data-act="lan-discover"><span>📡</span>局域网发现</button>' +
      '<button class="hm-quick-btn" type="button" data-act="manual-connect"><span>🔗</span>手动连接 / 隧道码</button>' +
      '<button class="hm-quick-btn" type="button" data-act="open-tunnels"><span>🌐</span>穿透地址</button>' +
      '<button class="hm-quick-btn" type="button" data-act="open-redeem"><span>👑</span>兑换 VIP</button>' +
      '<button class="hm-quick-btn hm-quick-wide" type="button" data-act="open-lab"><span>🧪</span>Android 实验室 · 隐藏接口与设备 API</button>' +
    '</div>';
    html += '<div id="hmLanBox" class="hm-lan-box" hidden></div>';
    html += '<div class="hm-home-foot">TeTher 安卓移植版 v' + esc(APP_VERSION) + ' · 非官方技术验证</div>';
    return html;
  }

  function probeOnline(base) {
    return new Promise(function (resolve) {
      var done = false;
      var finish = function (ok) { if (!done) { done = true; clearTimeout(to); resolve(ok); } };
      var to = setTimeout(function () { finish(false); }, 2600);
      try {
        fetch(base + '/', { mode: 'no-cors', cache: 'no-store' })
          .then(function () { finish(true); })
          .catch(function () { finish(false); });
      } catch (e) { finish(false); }
    });
  }
  function probeToolCards() {
    $$('.hm-status[data-status-id]').forEach(function (el) {
      var t = findTool(el.getAttribute('data-status-id'));
      if (!t) return;
      var a = String(t.address || '').trim();
      if (!a || isTunnelCode(a)) return;
      var base = normalizeHttpBase(a);
      probeOnline(base).then(function (ok) {
        if (!document.body.contains(el)) return;
        el.textContent = ok ? '在线' : '离线';
        el.className = 'hm-status ' + (ok ? 'online' : 'off');
      });
    });
  }

  /* ---------------- 编辑工具 ---------------- */
  function renderEdit(route) {
    var tool = route.id ? findTool(route.id) : null;
    if (route.id && !tool) { navStack.pop(); return render(); }
    var t = tool || route.draft || {
      toolName: '', displayName: '', address: '', authToken: '',
      connectionMode: 'HTTP', description: '', toolType: 'Opencode'
    };
    if (route.initial) {
      editState = { id: route.id || null, icon: route.icon || metaOf(t).icon || 'code', mode: t.connectionMode || 'HTTP', confirmDelete: false, draft: t };
    }
    var icon = editState.icon || metaOf(t).icon || 'code';
    var mode = editState.mode || t.connectionMode || 'HTTP';
    if (String(mode).toUpperCase() === 'SSE') mode = 'HTTP';
    var isNew = !route.id;
    var html = head(isNew ? '新增工具' : '编辑工具');
    html += '<div class="hm-form">' +
      '<label class="hm-label" for="hmEditName">工具名称（系统识别）</label>' +
      '<input class="hm-input" id="hmEditName" maxlength="40" spellcheck="false" placeholder="例如 OpenCode / deveco-code" value="' + esc(t.toolName || '') + '">' +
      '<label class="hm-label" for="hmEditDisplay">显示名称</label>' +
      '<input class="hm-input" id="hmEditDisplay" maxlength="40" spellcheck="false" placeholder="显示在首页卡片上" value="' + esc(t.displayName || '') + '">' +
      '<label class="hm-label" for="hmEditAddr">工具地址</label>' +
      '<input class="hm-input" id="hmEditAddr" maxlength="300" spellcheck="false" autocomplete="off" placeholder="http://192.168.2.10:4096 或 6 位隧道码" value="' + esc(t.address || '') + '">' +
      '<label class="hm-label" for="hmEditAuth">认证信息（可选）</label>' +
      '<div class="hm-input-wrap">' +
        '<input class="hm-input hm-input-eye" id="hmEditAuth" type="password" maxlength="300" spellcheck="false" autocomplete="off" placeholder="Token / API Key" value="' + esc(t.authToken || '') + '">' +
        '<button class="hm-eye-btn" type="button" data-act="toggle-auth-eye" aria-label="显示或隐藏认证信息">' + ICO.eye + '</button>' +
      '</div>' +
      '<label class="hm-label">连接方式</label>' +
      '<div class="hm-seg" id="hmEditMode">' +
        '<button type="button" class="' + (mode === 'HTTP' ? 'on' : '') + '" data-act="edit-mode" data-val="HTTP">HTTP</button>' +
        '<button type="button" class="' + (mode === 'WebSocket' ? 'on' : '') + '" data-act="edit-mode" data-val="WebSocket">WebSocket</button>' +
      '</div>' +
      '<div class="hm-hint" id="hmEditModeHint">' + (mode === 'WebSocket'
        ? 'WebSocket 模式：保存 ws(s):// 地址；对话时自动转换为 http(s):// 走 opencode 兼容接口。'
        : 'HTTP 模式：直连 opencode / tether-pc 隧道，推荐。') + '</div>' +
      '<label class="hm-label" for="hmEditDesc">描述（可选）</label>' +
      '<input class="hm-input" id="hmEditDesc" maxlength="80" placeholder="例如 HarmonyOS 的 CLI 编程工具" value="' + esc(t.description || '') + '">' +
      '<label class="hm-label">工具图标</label>' +
      '<div class="hm-icon-row" id="hmEditIcons">' +
        Object.keys(ICON_OPTIONS).map(function (k) {
          return '<button type="button" class="hm-icon-opt' + (k === icon ? ' on' : '') + '" data-act="edit-icon" data-val="' + k + '" title="' + k + '">' + esc(ICON_OPTIONS[k]) + '</button>';
        }).join('') +
      '</div>' +
      '<div class="hm-msg" id="hmEditMsg"></div>' +
      '<button class="hm-btn hm-btn-primary hm-btn-block" type="button" data-act="save-tool">保存工具</button>' +
      (isNew ? '' : '<button class="hm-btn hm-btn-danger hm-btn-block" id="hmEditDelete" type="button" data-act="delete-tool-confirm">删除工具</button>') +
      '<div class="hm-form-foot">工具保存在本机 tether-web-tools，账号云同步会与网页端 / 鸿蒙端合并。</div>' +
    '</div>';
    return html;
  }

  function saveEditForm() {
    var name = ($('#hmEditName') && $('#hmEditName').value || '').trim();
    var disp = ($('#hmEditDisplay') && $('#hmEditDisplay').value || '').trim();
    var addr = ($('#hmEditAddr') && $('#hmEditAddr').value || '').trim();
    var auth = ($('#hmEditAuth') && $('#hmEditAuth').value || '').trim();
    var desc = ($('#hmEditDesc') && $('#hmEditDesc').value || '').trim();
    var msg = $('#hmEditMsg');
    function err(t) { if (msg) { msg.className = 'hm-msg err'; msg.textContent = t; } toast(t); }
    if (!name) return err('请填写工具名称');
    if (!addr) return err('请填写工具地址');
    var arr = loadTools();
    var id = editState.id;
    var tool = null;
    if (id) { for (var i = 0; i < arr.length; i++) if (arr[i].id === id) { tool = arr[i]; break; } }
    if (!tool) {
      id = 'hm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      tool = { id: id, toolType: 'Opencode', directory: '/' };
      arr.unshift(tool);
    }
    tool.toolName = name;
    tool.displayName = disp || name;
    tool.address = addr;
    tool.authToken = auth;
    tool.connectionMode = editState.mode || 'HTTP';
    tool.description = desc;
    tool.toolType = tool.toolType || 'Opencode';
    setMeta(tool, { icon: editState.icon || 'code', from: 'harmony' });
    saveTools(arr);
    toast('已保存工具');
    navStack = [{ page: 'home' }];
    render();
  }

  function deleteTool(id) {
    var arr = loadTools().filter(function (t) { return t.id !== id; });
    saveTools(arr);
    navStack = [{ page: 'home' }];
    render();
    toast('已删除工具');
  }

  /* ---------------- 设置 ---------------- */
  function deviceInfo() {
    try {
      if (typeof B.getDeviceInfo === 'function') return JSON.parse(B.getDeviceInfo() || '{}') || {};
    } catch (e) {}
    return {};
  }
  function accountInfo() {
    var t = loadJson('tether-web-token', null);
    if (t && t.token) {
      return { email: t.email || '已登录', token: t.token, huawei: !!t.huawei };
    }
    return null;
  }
  function accountName(acc) {
    if (!acc) return '';
    if (acc.huawei || /@huawei\.local$/.test(String(acc.email || ''))) return '华为账号';
    return acc.email || '已登录';
  }

  function renderSettings() {
    var s = loadSettings();
    var v = loadVip();
    var acc = accountInfo();
    var di = deviceInfo();
    var themes = [['auto', '自动'], ['dark', '深色'], ['minimal', '极简'], ['light', '浅色']];
    var html = head('设置');
    html += '<div class="hm-settings">';
    html += '<section class="hm-sec"><h4>外观</h4>' +
      '<div class="hm-sec-card">' +
        '<div class="hm-row hm-row-stack">' +
          '<span class="hm-row-k">主题</span>' +
          '<div class="hm-seg hm-seg-4" id="hmThemeSeg">' +
            themes.map(function (x) {
              return '<button type="button" class="' + (s.theme === x[0] ? 'on' : '') + '" data-act="set-theme" data-val="' + x[0] + '">' + x[1] + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="hm-row">' +
          '<div class="hm-row-txt"><span class="hm-row-k">沉浸光感</span><span class="hm-row-sub">' + (s.immersive ? 'HarmonyOS 原生视觉材质效果已启用' : '已关闭，界面更省电') + '</span></div>' +
          '<button class="hm-switch' + (s.immersive ? ' on' : '') + '" type="button" role="switch" aria-checked="' + (s.immersive ? 'true' : 'false') + '" data-act="toggle-setting" data-key="immersive"></button>' +
        '</div>' +
      '</div></section>';

    html += '<section class="hm-sec"><h4>网络</h4>' +
      '<div class="hm-sec-card">' +
        '<div class="hm-row">' +
          '<div class="hm-row-txt"><span class="hm-row-k">非局域网连接</span><span class="hm-row-sub">通过 Tailscale / ZeroTier 等远程组网访问</span></div>' +
          '<button class="hm-switch' + (s.nonLan ? ' on' : '') + '" type="button" role="switch" aria-checked="' + (s.nonLan ? 'true' : 'false') + '" data-act="toggle-setting" data-key="nonLan"></button>' +
        '</div>' +
      '</div>' +
      (s.nonLan ? '<div class="hm-tip-box">已开启远程组网说明：先在同一虚拟局域网内安装并登录 Tailscale / ZeroTier，再把电脑的 100.x / 10.x 组网地址填入工具地址即可直连；手机系统需保持 VPN 连接。</div>' : '') +
    '</section>';

    html += '<section class="hm-sec"><h4>后台</h4>' +
      '<div class="hm-sec-card">' +
        '<div class="hm-row">' +
          '<div class="hm-row-txt"><span class="hm-row-k">后台运行</span><span class="hm-row-sub">切换应用时继续保持连接</span></div>' +
          '<button class="hm-switch' + (s.backgroundRun ? ' on' : '') + '" type="button" role="switch" aria-checked="' + (s.backgroundRun ? 'true' : 'false') + '" data-act="toggle-setting" data-key="backgroundRun"></button>' +
        '</div>' +
      '</div>' +
    '</section>';

    html += '<section class="hm-sec"><h4>性能</h4>' +
      '<div class="hm-sec-card">' +
        '<div class="hm-row hm-row-stack">' +
          '<span class="hm-row-k">流畅度</span>' +
          '<div class="hm-seg" id="hmPerfSeg">' +
            '<button type="button" class="' + (s.performance !== 'saver' ? 'on' : '') + '" data-act="set-perf" data-val="smooth">流畅</button>' +
            '<button type="button" class="' + (s.performance === 'saver' ? 'on' : '') + '" data-act="set-perf" data-val="saver">省电</button>' +
          '</div>' +
          '<span class="hm-row-sub">' + (s.performance === 'saver' ? '省电：关闭沉浸光感动效，减少后台探测' : '流畅：保留沉浸光感与全部动效') + '</span>' +
        '</div>' +
      '</div>' +
    '</section>';

    html += '<section class="hm-sec"><h4>账号与会员</h4>' +
      '<div class="hm-sec-card">' +
        '<div class="hm-row">' +
          '<div class="hm-row-txt"><span class="hm-row-k">' + (acc ? esc(accountName(acc)) : '未登录') + '</span><span class="hm-row-sub">' + (acc ? '云端连接与快捷指令可同步' : '登录后可同步工具卡与快捷指令') + '</span></div>' +
          '<div class="hm-row-badges"><span class="hm-pro-badge hm-badge-pro"' + (v ? '' : ' hidden') + '>PRO</span><span class="hm-sync-badge hm-badge-sync"' + (vipSync() ? '' : ' hidden') + '>SYNC</span></div>' +
        '</div>' +
        '<div class="hm-row hm-row-click" data-act="open-huawei"><div class="hm-row-txt"><span class="hm-row-k">' + (acc ? '华为账号 · 已登录' : '华为账号登录') + '</span><span class="hm-row-sub">' + (acc ? esc(accountName(acc)) + ' · 点击查看或退出' : '鸿蒙同源设备码授权，免邮箱密码') + '</span></div><span class="hm-chev">' + ICO.chev + '</span></div>' +
        '<div class="hm-row hm-row-click" data-act="open-redeem"><div class="hm-row-txt"><span class="hm-row-k">兑换 VIP</span><span class="hm-row-sub">' + (v ? 'PRO 会员已开通（尾号 ' + esc(v.codeTail || '----') + '）' : '官网领码，App 内直接兑换') + '</span></div><span class="hm-chev">' + ICO.chev + '</span></div>' +
        '<div class="hm-row hm-row-click" data-act="open-tunnels"><div class="hm-row-txt"><span class="hm-row-k">内网穿透地址管理</span><span class="hm-row-sub">免费 ' + loadTunnels().filter(function (x) { return x && x.url; }).length + ' / ' + (isPro() ? '不限' : TUNNEL_LIMIT_FREE) + ' 条，保存公网地址一键填入</span></div><span class="hm-chev">' + ICO.chev + '</span></div>' +
        '<div class="hm-row hm-row-click" data-act="open-account"><div class="hm-row-txt"><span class="hm-row-k">账号与云同步</span><span class="hm-row-sub">工具卡与快捷指令随账号同步</span></div><span class="hm-chev">' + ICO.chev + '</span></div>' +
      '</div>' +
    '</section>';

    html += '<section class="hm-sec"><h4>关于</h4>' +
      '<div class="hm-sec-card">' +
        '<div class="hm-row"><span class="hm-row-k">当前版本</span><span class="hm-row-v">' + esc(APP_VERSION) + '</span></div>' +
        (di.model ? '<div class="hm-row"><span class="hm-row-k">设备</span><span class="hm-row-v">' + esc(di.model) + ' · Android ' + esc(di.android || '') + '</span></div>' : '') +
        '<div class="hm-row"><span class="hm-row-k">项目</span><span class="hm-row-v">非官方 Android 移植</span></div>' +
      '</div>' +
      '<div class="hm-home-foot">版本号读取自安装包 · 仅供技术验证</div>' +
    '</section>';
    html += '</div>';
    return html;
  }

  /* ---------------- 华为账号 · 鸿蒙设备码授权 ---------------- */
  function hwStopPoll() {
    if (hwState.timer) { clearTimeout(hwState.timer); hwState.timer = null; }
  }
  function hwReset() {
    hwStopPoll();
    hwState = { sid: '', userCode: '', verifyUrl: '', interval: 3, scanExpiresIn: 120, msg: '', kind: '', busy: false, timer: null, expiresAt: 0 };
  }
  function hwFmtCode(c) {
    var t = String(c || '');
    return t.length > 4 ? t.slice(0, 4) + '-' + t.slice(4) : (t || '--------');
  }
  function hwErrText(j, r) {
    var ec = j && (j.error || j.code);
    if (ec === 'not_configured') return '服务端尚未配置华为账号（缺 HUAWEI_CLIENT_ID / HUAWEI_CLIENT_SECRET）。';
    if (ec === 'not found') return '当前服务端版本较旧，还没有设备码授权接口。';
    if (ec === 'expired') return '设备码已过期，请重新获取。';
    if (ec === 'slow_down') return '轮询过快，请稍后再试…';
    if (ec === 'access_denied') return '你已取消华为授权。';
    if (ec) return '授权失败：' + ec;
    return '请求失败：' + (r && (r.error || ('HTTP ' + r.status)) || '网络异常');
  }
  function renderHuawei() {
    var acc = accountInfo();
    var html = head('华为账号');
    html += '<div class="hm-settings">';
    if (acc) {
      html += '<section class="hm-sec"><h4>已登录</h4>' +
        '<div class="hm-sec-card">' +
          '<div class="hm-row">' +
            '<div class="hm-row-txt"><span class="hm-row-k">' + esc(accountName(acc)) + '</span><span class="hm-row-sub">已通过华为设备码授权登录，工具卡与快捷指令可云同步</span></div>' +
            '<span class="hm-badge-sync hm-sync-badge"' + (vipSync() ? '' : ' hidden') + '>SYNC</span>' +
          '</div>' +
          '<button class="hm-btn hm-btn-danger hm-btn-block" type="button" data-act="hw-logout">退出登录</button>' +
          '<div class="hm-hint">退出后仅清除本机登录令牌，不会删除云端同步的工具卡与快捷指令。</div>' +
        '</div>' +
      '</section>';
    } else {
      html += '<section class="hm-sec"><h4>设备码授权登录</h4>' +
        '<div class="hm-sec-card hm-hw-card">' +
          (hwState.sid
            ? '<span class="hm-label">华为设备码</span>' +
              '<div class="hm-hw-code" id="hwUserCode">' + esc(hwFmtCode(hwState.userCode)) + '</div>' +
              '<div class="hm-row hm-hw-actions">' +
                '<button class="hm-btn" type="button" data-act="hw-copy">复制设备码</button>' +
                '<button class="hm-btn hm-btn-primary" type="button" data-act="hw-open">打开华为授权页</button>' +
              '</div>'
            : '<button class="hm-btn hm-btn-primary hm-btn-block" id="hwStartBtn" type="button" data-act="hw-start"' + (hwState.busy ? ' disabled' : '') + '>' + (hwState.busy ? '正在获取设备码…' : '获取设备码并登录') + '</button>') +
          '<div class="hm-msg ' + esc(hwState.kind || '') + '" id="hwMsg">' + esc(hwState.msg || '') + '</div>' +
          '<div class="hm-hint">调用鸿蒙版同源登录链路：<code>GET /api/tether/auth/huawei/device</code> 获取设备码，再到华为授权页确认，客户端轮询 <code>/auth/huawei/device/poll?sid=</code> 获取登录令牌。回归测试使用页面桩，不会访问真实华为账号。</div>' +
        '</div>' +
      '</section>';
    }
    html += '</div>';
    return html;
  }
  function hwStart() {
    if (hwState.busy) return;
    hwReset();
    hwState.busy = true;
    hwState.msg = '正在获取设备码…';
    render();
    nf(API + '/auth/huawei/device', { method: 'GET' }).then(function (r) {
      hwState.busy = false;
      var j = parseJson(r.body);
      if (!r.ok || !j || !j.success) {
        hwState.kind = 'err';
        hwState.msg = hwErrText(j, r);
        render();
        return;
      }
      if (!j.sid || !j.userCode || !j.verifyUrl) {
        hwState.kind = 'err';
        hwState.msg = '服务端返回的设备码信息不完整。';
        render();
        return;
      }
      hwState.sid = String(j.sid);
      hwState.userCode = String(j.userCode);
      hwState.verifyUrl = String(j.verifyUrl);
      hwState.interval = Math.max(2, Number(j.interval || 3));
      hwState.scanExpiresIn = Number(j.scanExpiresIn || 120);
      hwState.expiresAt = Date.now() + hwState.scanExpiresIn * 1000;
      hwState.kind = 'ok';
      hwState.msg = '设备码已生成，点「打开华为授权页」完成授权后会自动登录。';
      render();
      hwPoll();
    }).catch(function (e) {
      hwState.busy = false;
      hwState.kind = 'err';
      hwState.msg = '网络异常：' + (e && e.message || e);
      render();
    });
  }
  function hwPoll() {
    if (!hwState.sid) return;
    if (Date.now() > hwState.expiresAt) {
      hwStopPoll();
      hwState.sid = '';
      hwState.kind = 'err';
      hwState.msg = '设备码已过期，请重新获取。';
      render();
      return;
    }
    var sid = hwState.sid;
    nf(API + '/auth/huawei/device/poll?sid=' + encodeURIComponent(sid), { method: 'GET' }).then(function (r) {
      if (hwState.sid !== sid) return;
      var j = parseJson(r.body);
      if (j && j.success && j.token) {
        hwStopPoll();
        var email = j.email || '华为账号';
        try { localStorage.setItem('tether-web-token', JSON.stringify({ token: j.token, email: email, huawei: true })); } catch (e) {}
        hwState.sid = '';
        hwState.kind = 'ok';
        hwState.msg = '授权成功，已登录：' + email;
        toast('华为账号登录成功');
        render();
        return;
      }
      if (j && j.pending) {
        hwState.msg = '等待华为授权…（设备码 ' + hwFmtCode(hwState.userCode) + '）';
        var m = $('#hwMsg');
        if (m) { m.className = 'hm-msg'; m.textContent = hwState.msg; }
        hwState.timer = setTimeout(hwPoll, Math.max(2, hwState.interval) * 1000);
        return;
      }
      var ec = j && (j.error || j.code);
      if (ec === 'slow_down') {
        hwState.timer = setTimeout(hwPoll, Math.max(2, hwState.interval) * 1000);
        return;
      }
      hwStopPoll();
      hwState.sid = '';
      hwState.kind = 'err';
      hwState.msg = hwErrText(j, r);
      render();
    }).catch(function (e) {
      if (hwState.sid !== sid) return;
      hwState.timer = setTimeout(hwPoll, Math.max(2, hwState.interval) * 1000);
      hwState.msg = '网络抖动，正在重试…';
      var m2 = $('#hwMsg');
      if (m2) { m2.className = 'hm-msg'; m2.textContent = hwState.msg; }
    });
  }
  function hwOpen() {
    if (!hwState.verifyUrl) { toast('请先获取设备码'); return; }
    try { B.openUrl(hwState.verifyUrl); } catch (e) { toast('无法打开华为授权页'); }
  }
  function hwCopy() {
    if (!hwState.userCode) return;
    try { B.copy(hwState.userCode); toast('已复制设备码：' + hwState.userCode); } catch (e) { toast('复制失败'); }
  }
  function hwLogout() {
    try { localStorage.removeItem('tether-web-token'); } catch (e) {}
    hwReset();
    toast('已退出登录');
    render();
  }

  /* ---------------- 兑换 VIP ---------------- */
  var REDEEM_ERR = {
    empty: '请输入兑换码',
    invalid: '兑换码无效，请核对后重试',
    used: '这个兑换码已被使用',
    expired: '兑换码已过期',
    disabled: '该兑换码已被停用',
    not_found: '兑换接口不可用（HTTP 404）',
    too_frequent: '操作太频繁，请稍后再试',
    server_error: '服务器开小差了，请稍后再试'
  };
  function redeemErrText(d) {
    var code = d && (d.error || d.code || d.reason);
    if (!code) return (d && (d.message || d.msg)) || '兑换失败，请稍后再试';
    return REDEEM_ERR[code] || d.message || String(code);
  }

  function renderRedeem() {
    var v = loadVip();
    var html = head('兑换 VIP');
    html += '<div class="hm-redeem">' +
      '<div class="hm-vip-hero">' +
        '<div class="hm-vip-crown">👑</div>' +
        '<h3>TeTher Pro 会员</h3>' +
        '<p class="hm-vip-perks">内网穿透地址不限条数 · 云同步订阅 · PRO / SYNC 专属徽章</p>' +
        '<div class="hm-vip-state" id="hmVipState">' + (v
          ? '已开通 · 尾号 ' + esc(v.codeTail || '----') + (v.permanent ? ' · 永久' : '') + (v.expiresAt ? ' · 到期 ' + esc(String(v.expiresAt).slice(0, 10)) : '')
          : '当前未开通 PRO 会员') + '</div>' +
      '</div>' +
      '<div class="hm-redeem-stock" id="hmRedeemStock">正在查询云端统计…</div>' +
      '<div class="hm-sec-card hm-redeem-card">' +
        '<label class="hm-label" for="hmRedeemCode">兑换码</label>' +
        '<input class="hm-input" id="hmRedeemCode" maxlength="80" spellcheck="false" autocomplete="off" placeholder="输入官网领取的兑换码" value="">' +
        '<button class="hm-btn hm-btn-primary hm-btn-block" id="hmRedeemBtn" type="button" data-act="redeem-submit">立即兑换</button>' +
        '<div class="hm-msg ' + esc(redeemUi.kind || '') + '" id="hmRedeemMsg">' + esc(redeemUi.msg || '') + '</div>' +
        '<div class="hm-hint">鸿蒙客户端同款接口：<code>POST /api/tether/vip/redeem</code>。每个兑换码仅可使用一次；本移植不会向官网自动提交任何信息。</div>' +
      '</div>' +
      '<div class="hm-row hm-row-click hm-sec-card hm-redeem-link" data-act="open-vip-page">' +
        '<div class="hm-row-txt"><span class="hm-row-k">还没有兑换码？</span><span class="hm-row-sub">去官网「兑换 VIP」填写信息领取</span></div><span class="hm-chev">' + ICO.chev + '</span>' +
      '</div>' +
      '<div class="hm-home-foot">PRO 徽章会显示在首页与设置页；会员状态保存在本机。</div>' +
    '</div>';
    return html;
  }

  function loadRedeemStock() {
    var el = $('#hmRedeemStock');
    if (!el) return;
    nf(API + '/health', { method: 'GET' }).then(function (r) {
      var j = parseJson(r.body);
      if (!r.ok || !j || j.ok === false) { el.textContent = '云端统计暂不可用'; return; }
      var parts = [];
      if (j.vipCodes != null) parts.push('兑换码 ' + j.vipCodes);
      if (j.vipUsed != null) parts.push('已使用 ' + j.vipUsed);
      if (j.vipToday != null) parts.push('今日领取 ' + j.vipToday);
      el.innerHTML = '<span class="hm-stock-dot"></span>云端统计：' + esc(parts.join(' · ') || '暂无数据');
    }).catch(function () { el.textContent = '云端统计暂不可用'; });
  }

  function submitRedeem() {
    if (redeemUi.busy) return;
    var inp = $('#hmRedeemCode');
    var msg = $('#hmRedeemMsg');
    var btn = $('#hmRedeemBtn');
    var code = (inp && inp.value || '').trim();
    function show(kind, text) {
      redeemUi.kind = kind; redeemUi.msg = text;
      if (msg) { msg.className = 'hm-msg ' + kind; msg.textContent = text; }
    }
    if (!code) { show('err', REDEEM_ERR.empty); toast(REDEEM_ERR.empty); return; }
    redeemUi.busy = true;
    if (btn) { btn.disabled = true; btn.textContent = '兑换中…'; }
    show('', '正在兑换…');
    nf(API + '/vip/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, deviceId: deviceId() })
    }).then(function (r) {
      redeemUi.busy = false;
      if (btn) { btn.disabled = false; btn.textContent = '立即兑换'; }
      var j = parseJson(r.body);
      if (r.status === 404 || (j && j.error === 'not found')) { show('err', REDEEM_ERR.not_found); return; }
      if (j && j.success) {
        var info = setVipActive(j, code);
        var stateEl = $('#hmVipState');
        if (stateEl) stateEl.textContent = '已开通 · 尾号 ' + info.codeTail + (info.permanent ? ' · 永久' : '');
        show('ok', '兑换成功，PRO 会员已开通！' + (info.permanent ? '（永久有效）' : ''));
        if (inp) inp.value = '';
        toast('兑换成功，已开通 PRO 会员');
        render(); // 让设置页/首页徽章同步刷新
        var m2 = $('#hmRedeemMsg'); if (m2) { m2.className = 'hm-msg ok'; m2.textContent = '兑换成功，PRO 会员已开通！' + (info.permanent ? '（永久有效）' : ''); }
        return;
      }
      if (!r.ok && !j) { show('err', '请求失败（HTTP ' + r.status + '）：' + (r.error || '网络异常')); return; }
      if (!j) { show('err', '服务器返回格式异常'); return; }
      var text = redeemErrText(j);
      show('err', text);
      toast(text);
    }).catch(function (e) {
      redeemUi.busy = false;
      if (btn) { btn.disabled = false; btn.textContent = '立即兑换'; }
      show('err', '网络异常：' + (e && e.message || e));
    });
  }

  /* ---------------- 穿透地址页 ---------------- */
  function renderTunnels() {
    var list = loadTunnels().filter(function (x) { return x && x.url; });
    var pro = isPro();
    var html = head('内网穿透地址');
    html += '<div class="hm-tunnels">' +
      '<div class="hm-hint hm-tunnel-top">保存自建公网地址（Cloudflare Tunnel / frp / ngrok 等），点「使用」直接填入连接。免费版最多 ' + TUNNEL_LIMIT_FREE + ' 条，' +
        (pro ? '<b>PRO 会员不限条数</b>。' : 'Pro 会员不限条数。') + '</div>';

    if (tunnelEditingId) {
      var cur = tunnelEditingId === 'new' ? { name: '', url: '' } : (list.filter(function (x) { return x.id === tunnelEditingId; })[0] || { name: '', url: '' });
      html += '<div class="hm-sec-card hm-tunnel-form">' +
        '<label class="hm-label" for="hmTunnelName">地址名称</label>' +
        '<input class="hm-input" id="hmTunnelName" maxlength="40" placeholder="例如 家里电脑 · Cloudflare" value="' + esc(cur.name || '') + '">' +
        '<label class="hm-label" for="hmTunnelUrl">公网地址</label>' +
        '<input class="hm-input" id="hmTunnelUrl" maxlength="300" spellcheck="false" placeholder="https://tether.example.com 或 https://xxx.trycloudflare.com" value="' + esc(cur.url || '') + '">' +
        '<div class="hm-row hm-tunnel-form-actions">' +
          '<button class="hm-btn" type="button" data-act="tunnel-cancel">取消</button>' +
          '<button class="hm-btn hm-btn-primary" type="button" data-act="tunnel-save">保存地址</button>' +
        '</div>' +
        '<div class="hm-hint">电脑端需运行 <code>tether-pc.exe</code> 并连上隧道，或把本地 opencode 端口通过上述工具暴露到公网。</div>' +
      '</div>';
    } else {
      if (list.length) {
        html += '<div class="hm-tunnel-list">' + list.map(function (x) {
          return '<div class="hm-tunnel-card">' +
            '<div class="hm-tunnel-ic">🌐</div>' +
            '<div class="hm-tunnel-main"><b>' + esc(x.name || x.url) + '</b><span>' + esc(x.url) + '</span></div>' +
            '<div class="hm-tunnel-acts">' +
              '<button class="hm-mini-btn primary" type="button" data-act="tunnel-use" data-id="' + esc(x.id) + '">使用</button>' +
              '<button class="hm-mini-btn" type="button" data-act="tunnel-edit" data-id="' + esc(x.id) + '">改</button>' +
              '<button class="hm-mini-btn danger" type="button" data-act="tunnel-del" data-id="' + esc(x.id) + '">' + (tunnelConfirmDelete === x.id ? '确认?' : '删') + '</button>' +
            '</div></div>';
        }).join('') + '</div>';
      } else {
        html += '<div class="hm-empty"><div class="hm-empty-ic">🌐</div><b>还没有保存穿透地址</b><span>点下方「新增地址」保存你的公网地址，之后可一键填入连接。</span></div>';
      }
      if (!pro && list.length >= TUNNEL_LIMIT_FREE) {
        html += '<div class="hm-limit-card"><b>免费版最多保存 ' + TUNNEL_LIMIT_FREE + ' 条地址</b><span>开通 Pro 会员即可不限条数，并解锁 PRO / SYNC 徽章与云同步订阅。</span><button class="hm-btn hm-btn-primary" type="button" data-act="open-redeem">兑换 VIP · 解锁不限条数</button></div>';
      } else {
        html += '<button class="hm-btn hm-btn-primary hm-btn-block" type="button" data-act="tunnel-add">＋ 新增地址</button>';
      }
    }

    html += '<section class="hm-sec hm-tutorials"><h4>自建穿透教程</h4><div class="hm-sec-card">' +
      TUTORIALS.map(function (t) {
        return '<div class="hm-row hm-row-click" data-act="open-tutorial" data-url="' + esc(t.url) + '">' +
          '<div class="hm-row-txt"><span class="hm-row-k">' + esc(t.name) + '</span><span class="hm-row-sub">' + esc(t.desc) + '</span></div><span class="hm-chev">' + ICO.chev + '</span></div>';
      }).join('') +
    '</div></section>';
    html += '</div>';
    return html;
  }

  /* ---------------- 路由渲染 ---------------- */
  function render() {
    var route = top();
    var html = '';
    if (route.page === 'edit') html = renderEdit(route);
    else if (route.page === 'settings') html = renderSettings();
    else if (route.page === 'redeem') html = renderRedeem();
    else if (route.page === 'tunnels') html = renderTunnels();
    else if (route.page === 'huawei') html = renderHuawei();
    else html = renderHome();
    if (route.page !== 'huawei') hwStopPoll();
    pageEl.innerHTML = html;
    pageEl.scrollTop = 0;
    if (route.page === 'home') {
      probeToolCards();
      bindSwipe();
    }
    if (route.page === 'redeem') loadRedeemStock();
    paintVipBadges();
    updateChatbar();
  }

  /* ---------------- 滑动删除 ---------------- */
  function bindSwipe() {
    $$('.hm-tool-wrap').forEach(function (wrap) {
      var card = wrap.querySelector('.hm-tool-card');
      if (!card || card.getAttribute('data-swipe') === '1') return;
      card.setAttribute('data-swipe', '1');
      var sx = 0, sy = 0, dx = 0, active = false, axis = '';
      card.addEventListener('touchstart', function (e) {
        if (!e.touches || e.touches.length !== 1) return;
        sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; active = true; axis = '';
        card.style.transition = 'none';
      }, { passive: true });
      card.addEventListener('touchmove', function (e) {
        if (!active || !e.touches || e.touches.length !== 1) return;
        var x = e.touches[0].clientX - sx, y = e.touches[0].clientY - sy;
        if (!axis) axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
        if (axis !== 'x') return;
        dx = Math.max(-96, Math.min(0, x));
        card.style.transform = 'translateX(' + dx + 'px)';
      }, { passive: true });
      card.addEventListener('touchend', function () {
        if (!active) return;
        active = false;
        card.style.transition = '';
        if (dx < -48) { wrap.classList.add('swiped'); card.style.transform = ''; }
        else { wrap.classList.remove('swiped'); card.style.transform = ''; }
      });
    });
  }

  /* ---------------- 交互事件（事件委托） ---------------- */
  pageEl.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    var id = el.getAttribute('data-id');

    if (act === 'nav-back') { back(); return; }
    if (act === 'new-tool') {
      editState = { id: null, icon: 'code', mode: 'HTTP', confirmDelete: false, draft: null };
      go({ page: 'edit', id: null, icon: 'code' });
      return;
    }
    if (act === 'open-settings') { go({ page: 'settings' }); return; }
    if (act === 'open-lab') { var lb = $('.ds-android-badge'); if (lb) lb.click(); else toast('实验室入口尚未挂载'); return; }
    if (act === 'open-redeem') { redeemUi = { msg: '', kind: '', busy: false }; go({ page: 'redeem' }); return; }
    if (act === 'open-tunnels') { tunnelEditingId = null; go({ page: 'tunnels' }); return; }
    if (act === 'open-vip-page') {
      try { B.openUrl('https://www.tetherai.top/vip.html'); } catch (err) {}
      return;
    }
    if (act === 'open-tutorial') {
      try { B.openUrl(el.getAttribute('data-url')); } catch (err) {}
      return;
    }
    if (act === 'open-account') {
      hideShell();
      var accBtn = $('#accountBtn');
      if (accBtn) accBtn.click();
      return;
    }
    if (act === 'open-huawei') {
      hwReset();
      go({ page: 'huawei' });
      return;
    }
    if (act === 'hw-start') { hwStart(); return; }
    if (act === 'hw-open') { hwOpen(); return; }
    if (act === 'hw-copy') { hwCopy(); return; }
    if (act === 'hw-logout') { hwLogout(); return; }
    if (act === 'manual-connect') { hideShell(); return; }
    if (act === 'lan-discover') {
      var box = $('#hmLanBox');
      if (box) {
        box.hidden = false;
        box.innerHTML = '<div class="hm-lan-title">正在搜索同一 Wi-Fi 的电脑…</div>';
      }
      try { B.startLanScan(); } catch (err) { if (box) box.innerHTML = '<div class="hm-lan-empty">无法启动局域网发现</div>'; }
      return;
    }
    if (act === 'open-tool') {
      var t = findTool(id);
      if (!t) return;
      openTool(t);
      return;
    }
    if (act === 'edit-tool') {
      e.stopPropagation();
      var te = findTool(id);
      if (!te) return;
      editState = { id: id, icon: metaOf(te).icon || 'code', mode: String(te.connectionMode || 'HTTP').toUpperCase() === 'SSE' ? 'HTTP' : (te.connectionMode || 'HTTP'), confirmDelete: false, draft: null };
      go({ page: 'edit', id: id });
      return;
    }
    if (act === 'delete-tool') {
      var arr = loadTools();
      var left = arr.filter(function (x) { return x.id !== id; });
      saveTools(left);
      render();
      toast('已删除工具');
      return;
    }
    if (act === 'edit-mode') {
      editState.mode = el.getAttribute('data-val') || 'HTTP';
      var seg = $('#hmEditMode'); if (seg) $$('button', seg).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-val') === editState.mode); });
      var hint = $('#hmEditModeHint');
      if (hint) hint.textContent = editState.mode === 'WebSocket'
        ? 'WebSocket 模式：保存 ws(s):// 地址；对话时自动转换为 http(s):// 走 opencode 兼容接口。'
        : 'HTTP 模式：直连 opencode / tether-pc 隧道，推荐。';
      return;
    }
    if (act === 'edit-icon') {
      editState.icon = el.getAttribute('data-val') || 'code';
      var row = $('#hmEditIcons');
      if (row) $$('button', row).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-val') === editState.icon); });
      return;
    }
    if (act === 'toggle-auth-eye') {
      var inp = $('#hmEditAuth');
      if (!inp) return;
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      el.innerHTML = show ? ICO.eyeOff : ICO.eye;
      return;
    }
    if (act === 'save-tool') { saveEditForm(); return; }
    if (act === 'delete-tool-confirm') {
      if (!editState.id) return;
      if (!editState.confirmDelete) {
        editState.confirmDelete = true;
        el.textContent = '再点一次确认删除';
        return;
      }
      deleteTool(editState.id);
      return;
    }
    if (act === 'set-theme') {
      var s = loadSettings(); s.theme = el.getAttribute('data-val') || 'auto'; saveSettings(s); applySettings(); render();
      toast('主题已切换：' + ({ auto: '自动', dark: '深色', minimal: '极简', light: '浅色' })[s.theme]);
      return;
    }
    if (act === 'toggle-setting') {
      var key = el.getAttribute('data-key');
      var s2 = loadSettings(); s2[key] = !s2[key]; saveSettings(s2); applySettings(); render();
      if (key === 'backgroundRun') {
        toast(s2.backgroundRun ? '已开启后台运行：切换应用时保持连接' : '已关闭后台运行');
      } else if (key === 'nonLan') {
        toast(s2.nonLan ? '已开启非局域网连接说明：请先用 Tailscale / ZeroTier 组网' : '已关闭非局域网连接说明');
      } else if (key === 'immersive') {
        toast(s2.immersive ? '沉浸光感已开启' : '沉浸光感已关闭');
      }
      return;
    }
    if (act === 'set-perf') {
      var s3 = loadSettings(); s3.performance = el.getAttribute('data-val') || 'smooth'; saveSettings(s3); applySettings(); render();
      toast(s3.performance === 'saver' ? '已切换到省电模式' : '已切换到流畅模式');
      return;
    }
    if (act === 'redeem-submit') { submitRedeem(); return; }
    if (act === 'tunnel-add') {
      if (!isPro() && loadTunnels().filter(function (x) { return x && x.url; }).length >= TUNNEL_LIMIT_FREE) {
        toast('免费版最多保存 ' + TUNNEL_LIMIT_FREE + ' 条，开通 Pro 不限条数');
        return;
      }
      tunnelEditingId = 'new';
      render();
      return;
    }
    if (act === 'tunnel-edit') { tunnelEditingId = id; tunnelConfirmDelete = ''; render(); return; }
    if (act === 'tunnel-cancel') { tunnelEditingId = null; render(); return; }
    if (act === 'tunnel-save') {
      var name = ($('#hmTunnelName') && $('#hmTunnelName').value || '').trim();
      var url = ($('#hmTunnelUrl') && $('#hmTunnelUrl').value || '').trim();
      if (!name) { toast('请填写地址名称'); return; }
      if (!url) { toast('请填写公网地址'); return; }
      var arr = loadTunnels();
      if (tunnelEditingId === 'new') {
        if (!isPro() && arr.filter(function (x) { return x && x.url; }).length >= TUNNEL_LIMIT_FREE) { toast('免费版最多保存 ' + TUNNEL_LIMIT_FREE + ' 条，开通 Pro 不限条数'); tunnelEditingId = null; render(); return; }
        arr.push({ id: 'tun_' + Date.now().toString(36), name: name, url: url });
      } else {
        var found = false;
        arr.forEach(function (x) { if (x.id === tunnelEditingId) { x.name = name; x.url = url; found = true; } });
        if (!found) arr.push({ id: 'tun_' + Date.now().toString(36), name: name, url: url });
      }
      saveTunnels(arr);
      tunnelEditingId = null;
      render();
      toast('已保存穿透地址');
      return;
    }
    if (act === 'tunnel-use') {
      var tl = loadTunnels().filter(function (x) { return x.id === id; })[0];
      if (!tl || !tl.url) return;
      connectWithAddress(normalizeHttpBase(tl.url), null);
      return;
    }
    if (act === 'tunnel-del') {
      if (tunnelConfirmDelete !== id) { tunnelConfirmDelete = id; render(); return; }
      saveTunnels(loadTunnels().filter(function (x) { return x.id !== id; }));
      tunnelConfirmDelete = '';
      render();
      toast('已删除地址');
      return;
    }
  });

  /* ---------------- 连接动作 ---------------- */
  function connectWithAddress(addr, toolId) {
    if (toolId) { try { localStorage.setItem(LS_CURRENT, toolId); } catch (e) {} }
    else { try { localStorage.removeItem(LS_CURRENT); } catch (e) {} }
    hideShell();
    var inp = $('#addrIn');
    if (!inp) return;
    inp.value = addr;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    var btn = $('#connBtn');
    if (btn) btn.click();
  }
  function openTool(t) {
    if (!t || !String(t.address || '').trim()) {
      toast('请先编辑工具并填写地址');
      editState = { id: t ? t.id : null, icon: metaOf(t || {}).icon || 'code', mode: (t && t.connectionMode) || 'HTTP', confirmDelete: false, draft: null };
      go({ page: 'edit', id: t ? t.id : null, icon: editState.icon });
      return;
    }
    connectWithAddress(normalizeHttpBase(t.address), t.id);
  }

  /* ---------------- 局域网发现结果（接管 android.js 的全局回调） ---------------- */
  var origLan = window.__tetherAndroidLan;
  window.__tetherAndroidLan = function (res) {
    try { if (typeof origLan === 'function') origLan(res); } catch (e) {}
    try { renderHmLan(res); } catch (e) {}
  };
  function renderHmLan(res) {
    var box = $('#hmLanBox');
    if (!box) return;
    var hosts = (res && res.hosts) || [];
    box.hidden = false;
    if (!hosts.length) {
      box.innerHTML = '<div class="hm-lan-title">局域网发现结果</div><div class="hm-lan-empty">没有发现电脑。请确认电脑端 TeTher 已启动，且手机与电脑处于同一 Wi-Fi（路由器未开启 AP 隔离）。</div>';
      return;
    }
    var items = [];
    hosts.forEach(function (h) {
      var host = typeof h === 'string' ? h : h.host;
      var ports = (h && h.ports) || [];
      if (!ports.length) {
        items.push('<button type="button" class="hm-lan-item muted" data-act="lan-item" data-addr=""><b>' + esc(host) + '</b><span>已发现电脑端 · opencode 未开放 4096</span></button>');
      } else {
        ports.forEach(function (p) {
          items.push('<button type="button" class="hm-lan-item" data-act="lan-item" data-addr="' + esc(host + ':' + p) + '"><b>' + esc(host + ':' + p) + '</b><span>' + (p === 4097 ? 'zcode · 点此连接' : 'opencode · 点此连接') + '</span></button>');
        });
      }
    });
    box.innerHTML = '<div class="hm-lan-title">局域网发现结果</div><div class="hm-lan-list">' + items.join('') + '</div>';
  }
  pageEl.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act="lan-item"]') : null;
    if (!el) return;
    var addr = el.getAttribute('data-addr') || '';
    if (!addr) { toast('电脑端已发现但 opencode 未开放 4096，请改用 6 位隧道码'); return; }
    // 把发现的地址作为新工具或直接连接
    connectWithAddress(addr, null);
  });

  /* ---------------- 对话顶栏 ---------------- */
  var chatbar = document.createElement('div');
  chatbar.id = 'hmChatBar';
  chatbar.className = 'hm-chatbar';
  chatbar.hidden = true;
  chatbar.innerHTML = '<button class="hm-icon-btn hm-chat-menu" type="button" data-act="chat-menu" aria-label="会话列表">' + ICO.menu + '</button>' +
    '<button class="hm-icon-btn" type="button" data-act="chat-back" aria-label="返回工具">' + ICO.back + '</button>' +
    '<span class="hm-chat-title" id="hmChatTitle">对话</span>' +
    '<span class="hm-chat-pro hm-pro-badge hm-badge-pro" hidden>PRO</span>' +
    '<span class="hm-head-spacer"></span>' +
    '<button class="hm-icon-btn hm-chat-lab" type="button" data-act="chat-lab" aria-label="实验室" title="Android 实验室">🧪</button>' +
    '<button class="hm-icon-btn" type="button" data-act="chat-search" aria-label="搜索对话">' + ICO.search + '</button>' +
    '<button class="hm-icon-btn" type="button" data-act="chat-edit" aria-label="编辑当前工具">' + ICO.edit + '</button>' +
    '<button class="hm-icon-btn" type="button" data-act="chat-clear" aria-label="开始新会话">' + ICO.trash + '</button>';
  var mainEl = $('.ds-main');
  if (mainEl) mainEl.insertBefore(chatbar, mainEl.firstChild);

  chatbar.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'chat-menu') { var burger = $('#burger'); if (burger) burger.click(); return; }
    if (act === 'chat-back') { openHome(true); return; }
    if (act === 'chat-search') { openSearch(); return; }
    if (act === 'chat-lab') { var lb2 = $('.ds-android-badge'); if (lb2) lb2.click(); return; }
    if (act === 'chat-edit') {
      var cur = currentTool();
      if (cur) {
        editState = { id: cur.id, icon: metaOf(cur).icon || 'code', mode: String(cur.connectionMode || 'HTTP').toUpperCase() === 'SSE' ? 'HTTP' : (cur.connectionMode || 'HTTP'), confirmDelete: false, draft: null };
        shellFromChat = true;
        navStack = [{ page: 'edit', id: cur.id }];
        showShell(); render();
      } else {
        var base = '';
        try { base = (window.__tetherProbe && window.__tetherProbe.base) || ''; } catch (err) {}
        var draft = { toolName: base ? base.replace(/^https?:\/\//, '') : '', displayName: '当前电脑', address: base, authToken: '', connectionMode: 'HTTP', description: '从当前对话创建', toolType: 'Opencode' };
        editState = { id: null, icon: 'code', mode: 'HTTP', confirmDelete: false, draft: draft };
        shellFromChat = true;
        navStack = [{ page: 'edit', id: null, icon: 'code', draft: draft }];
        showShell(); render();
      }
      return;
    }
    if (act === 'chat-clear') {
      var ns = $('#newSessBtn');
      if (ns) { ns.click(); toast('已开始新会话'); }
      return;
    }
  });

  function updateChatbar() {
    if (!chatbar) return;
    var welcome = $('#welcome'), thread = $('#thread');
    var online = (welcome && !welcome.hidden) || (thread && !thread.hidden);
    var show = !!online && shell.hidden;
    chatbar.hidden = !show;
    document.body.classList.toggle('hm-chatting', show);
    if (show) {
      var t = currentTool();
      var title = t ? cleanDisplayName(t) : '对话';
      var titleEl = $('#hmChatTitle');
      if (titleEl) titleEl.textContent = title;
      var p = $('.hm-chat-pro', chatbar);
      if (p) p.hidden = !isPro();
    }
  }

  /* ---------------- 对话搜索 ---------------- */
  var searchEl = document.createElement('div');
  searchEl.id = 'hmSearch';
  searchEl.className = 'hm-search';
  searchEl.hidden = true;
  searchEl.innerHTML = '<div class="hm-search-panel">' +
    '<div class="hm-search-head">' +
      '<input id="hmSearchIn" class="hm-input hm-search-input" placeholder="搜索当前对话…" autocomplete="off">' +
      '<button class="hm-mini-btn" type="button" data-act="search-close">取消</button>' +
    '</div>' +
    '<div class="hm-search-res" id="hmSearchRes"><div class="hm-hint">输入关键词，搜索当前会话中的消息。</div></div>' +
  '</div>';
  document.body.appendChild(searchEl);
  function openSearch() {
    searchEl.hidden = false;
    var inp = $('#hmSearchIn'); if (inp) { inp.value = ''; inp.focus(); }
    var res = $('#hmSearchRes'); if (res) res.innerHTML = '<div class="hm-hint">输入关键词，搜索当前会话中的消息。</div>';
  }
  function closeSearch() { searchEl.hidden = true; }
  function runSearch(q) {
    var res = $('#hmSearchRes');
    if (!res) return;
    q = String(q || '').trim();
    if (!q) { res.innerHTML = '<div class="hm-hint">输入关键词，搜索当前会话中的消息。</div>'; return; }
    var msgs = $$('#chatLog .msg');
    var hits = [];
    msgs.forEach(function (m, idx) {
      var txt = (m.textContent || '').replace(/\s+/g, ' ').trim();
      var pos = txt.toLowerCase().indexOf(q.toLowerCase());
      if (pos >= 0) {
        var start = Math.max(0, pos - 32);
        var snip = (start > 0 ? '…' : '') + txt.slice(start, start + q.length + 70) + (start + q.length + 70 < txt.length ? '…' : '');
        hits.push({ idx: idx, html: esc(snip).replace(new RegExp(escRe(q), 'ig'), function (m0) { return '<mark>' + esc(m0) + '</mark>'; }) });
      }
    });
    if (!hits.length) { res.innerHTML = '<div class="hm-hint">没有找到包含「' + esc(q) + '」的消息。</div>'; return; }
    res.innerHTML = '<div class="hm-hint">找到 ' + hits.length + ' 条消息</div>' + hits.map(function (h) {
      return '<button type="button" class="hm-search-item" data-act="search-hit" data-idx="' + h.idx + '">' + h.html + '</button>';
    }).join('');
  }
  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  searchEl.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'hmSearchIn') runSearch(e.target.value);
  });
  searchEl.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'search-close') { closeSearch(); return; }
    if (act === 'search-hit') {
      var idx = Number(el.getAttribute('data-idx'));
      var msg = $$('#chatLog .msg')[idx];
      if (msg) {
        try { msg.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) {}
        msg.classList.add('hm-hit');
        setTimeout(function () { msg.classList.remove('hm-hit'); }, 1600);
      }
      closeSearch();
      return;
    }
  });
  searchEl.addEventListener('click', function (e) { if (e.target === searchEl) closeSearch(); });

  /* ---------------- 对话增强：工具耗时 + 表格 ---------------- */
  var toolTimes = {};
  function recordToolTimes(list) {
    if (!Array.isArray(list)) return;
    list.forEach(function (m) {
      (m && m.parts || []).forEach(function (p) {
        if (!p || (p.type !== 'tool' && p.type !== 'tool-invocation')) return;
        var name = p.tool || p.toolName || p.name || 'tool';
        var st = p.state && typeof p.state === 'object' ? p.state : null;
        var inp = p.input || p.args || (st && st.input) || {};
        var target = (inp && (inp.filePath || inp.file_path)) ? String(inp.filePath || inp.file_path) : (typeof inp.command === 'string' ? inp.command.slice(0, 60) : '');
        var tm = (st && st.time) || p.time || (p.metadata && p.metadata.time) || {};
        var ms = null;
        if (tm && tm.start && tm.end) ms = Math.max(0, Number(tm.end) - Number(tm.start));
        else if (p.duration != null) ms = Number(p.duration);
        else if (st && st.duration != null) ms = Number(st.duration);
        if (ms != null && isFinite(ms)) toolTimes[name + '|' + target] = ms;
      });
    });
  }
  function fmtMs(ms) {
    if (ms == null) return '';
    if (ms < 1000) return Math.round(ms) + 'ms';
    return (ms / 1000).toFixed(1) + 's';
  }
  function enhanceChat() {
    var log = $('#chatLog');
    if (!log) return;
    // 1) 工具耗时
    $$('.tool-line', log).forEach(function (line) {
      if (line.getAttribute('data-hm-done') === '1') return;
      var nameEl = line.querySelector('.t-name');
      if (!nameEl) return;
      var name = (nameEl.textContent || '').trim();
      var spans = line.querySelectorAll('span');
      var target = '';
      for (var i = 0; i < spans.length; i++) {
        if (spans[i] === nameEl) { if (spans[i + 1]) target = (spans[i + 1].textContent || '').trim(); break; }
      }
      var stateEl = line.querySelector('.t-state');
      if (stateEl && /\[object Object\]/.test(stateEl.textContent || '')) {
        stateEl.textContent = '完成';
      }
      var ms = toolTimes[name + '|' + target];
      if (ms == null) {
        // 容错：只按工具名找
        Object.keys(toolTimes).some(function (k) {
          if (k.indexOf(name + '|') === 0) { ms = toolTimes[k]; return true; }
          return false;
        });
      }
      if (ms != null) {
        var d = document.createElement('span');
        d.className = 'hm-t-dur t-state';
        d.textContent = fmtMs(ms);
        line.appendChild(d);
      }
      line.setAttribute('data-hm-done', '1');
    });
    // 2) Markdown 表格降级渲染：把带 | 和分隔线的段落转成 <table>
    $$('.msg-body p', log).forEach(function (p) {
      if (p.getAttribute('data-hm-table') === '1') return;
      var raw = p.textContent || '';
      if (raw.indexOf('|') < 0 || !/\|\s*:?-{2,}/.test(raw)) return;
      var lines = raw.split(/\n|<br\s*\/?>/i).map(function (s) { return s.trim(); }).filter(function (s) { return s; });
      if (lines.length < 2) return;
      var rows = [], sepIdx = -1;
      lines.forEach(function (ln) { if (/\|?\s*:?-{2,}/.test(ln) && /^[|\s:\-]+$/.test(ln)) sepIdx = rows.length; rows.push(ln); });
      if (sepIdx < 0 || rows.length < 2) return;
      function cells(ln) {
        var t = ln.trim();
        if (t.charAt(0) === '|') t = t.slice(1);
        if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
        return t.split('|').map(function (c) { return c.trim(); });
      }
      var html = '<table class="hm-table">';
      rows.forEach(function (ln, ri) {
        if (ri === sepIdx) return;
        var tag = ri < sepIdx ? 'th' : 'td';
        html += '<tr>' + cells(ln).map(function (c) { return '<' + tag + '>' + esc(c) + '</' + tag + '>'; }).join('') + '</tr>';
      });
      html += '</table>';
      p.setAttribute('data-hm-table', '1');
      p.innerHTML = html;
      p.classList.add('hm-table-wrap');
    });
  }
  var chatTimer = null;
  function scheduleEnhance() {
    if (chatTimer) return;
    chatTimer = setTimeout(function () { chatTimer = null; enhanceChat(); }, 80);
  }

  // 包装 fetch：记录 tool 耗时，并顺手解析 /auth/me 里的会员字段
  (function wrapFetch() {
    var prev = window.fetch;
    if (typeof prev !== 'function') return;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var p = prev.apply(this, arguments);
      try {
        if (p && typeof p.then === 'function' && /\/message(?:\?|$)/.test(url)) {
          p.then(function (resp) {
            if (!resp || typeof resp.clone !== 'function') return;
            resp.clone().json().then(recordToolTimes).catch(function () {});
          }).catch(function () {});
        }
        if (p && typeof p.then === 'function' && /\/auth\/me(?:\?|$)/.test(url)) {
          p.then(function (resp) {
            if (!resp || typeof resp.clone !== 'function') return;
            resp.clone().json().then(function (j) {
              if (!j || j.success === false) return;
              if (j.vip === true || j.pro === true || j.plan === 'pro' || j.vipStatus === 'pro' || j.isVip === true) {
                setVipActive({ plan: 'pro', permanent: true, sync: !!(j.sync || j.syncSubscription) }, '');
              }
            }).catch(function () {});
          }).catch(function () {});
        }
      } catch (e) {}
      return p;
    };
  })();

  /* ---------------- 认证头注入接口（供 android.js 调用） ---------------- */
  window.__tetherAuthHeadersFor = function (url) {
    try {
      if (!url || !/^https?:\/\//i.test(url)) return null;
      var t = currentTool();
      if (t && t.authToken) {
        var base = normalizeHttpBase(t.address);
        if (!url || url.indexOf(base) !== 0) t = findToolByBase(url.match(/^https?:\/\/[^\/]+/i) && url.match(/^https?:\/\/[^\/]+/i)[0]);
      }
      if (!t) {
        var origin = url.match(/^https?:\/\/[^\/]+/i);
        if (origin) t = findToolByBase(origin[0]);
      }
      if (!t || !t.authToken) return null;
      var tok = String(t.authToken).trim();
      if (!tok) return null;
      if (/^(Bearer|Basic)\s+/i.test(tok)) return { 'Authorization': tok };
      if (tok.indexOf(':') > 0) {
        try { return { 'Authorization': 'Basic ' + btoa(tok) }; } catch (e) {}
      }
      return { 'Authorization': 'Bearer ' + tok, 'X-API-Key': tok };
    } catch (e) { return null; }
  };

  /* ---------------- 返回键 ---------------- */
  window.__tetherHarmonyBack = function () {
    if (!searchEl.hidden) { closeSearch(); return true; }
    if (!shell.hidden) {
      if (navStack.length > 1) { navStack.pop(); render(); return true; }
      if (shellFromChat) { hideShell(); shellFromChat = false; return true; }
      return false;
    }
    if (chatbar && !chatbar.hidden) { openHome(true); return true; }
    return false;
  };

  /* ---------------- DOM 观察：chatbar 显隐 ---------------- */
  function observeViews() {
    var connect = $('#connectPanel'), welcome = $('#welcome'), thread = $('#thread');
    if (!window.MutationObserver) return;
    var ob = new MutationObserver(function () { updateChatbar(); scheduleEnhance(); });
    [connect, welcome, thread].forEach(function (n) { if (n) ob.observe(n, { attributes: true, attributeFilter: ['hidden', 'class'] }); });
    var log = $('#chatLog');
    if (log) {
      new MutationObserver(function () { scheduleEnhance(); }).observe(log, { childList: true, subtree: true });
    }
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    ensureSeeded();
    applySettings();
    paintVipBadges();
    observeAccountText();
    observeViews();
    render();          // 预渲染首页，后续直接显示
    updateChatbar();
    openHome(false);   // 鸿蒙风工具卡片首页作为首屏
    scheduleEnhance();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
