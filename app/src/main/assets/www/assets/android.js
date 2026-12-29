/* ============================================================
   TeTher 安卓移植层 · android.js
   在原网页端（app.js）之上做“只加不改”的增强：
     - 局域网电脑发现（UDP 30140 TETHER_PAIR_PING/PONG + 端口探测）
     - 语音输入（Android SpeechRecognizer）
     - 任务完成通知 / 震动 / 前台保活
     - .tether 本机数据导出与导入（SAF）
     - 代码块一键复制走原生剪贴板
     - 返回键先关弹窗/侧栏
   原网页端 app.js 一行未改，方便后续跟随官网升级。
   ============================================================ */
(function () {
  'use strict';

  var B = window.TetherAndroid;
  if (!B || typeof B.isAndroid !== 'function' || !B.isAndroid()) return;

  // 网页端部署在官网同源下，apiBase() 默认走相对路径 /api/tether；
  // 安卓版页面是 file://，必须显式指向线上云端接口，登录/注册/云同步才能用。
  try {
    if (!localStorage.getItem('tether-web-api')) {
      localStorage.setItem('tether-web-api', 'https://tetherai.top/api/tether');
    }
  } catch (e) {}

  // 页面里的 window.open（华为账号授权页）在 WebView 里没法弹新窗口，
  // 统一交给系统浏览器打开；返回一个“已打开”的伪窗口对象让网页端继续轮询授权结果。
  try {
    window.open = function (url) {
      if (!url) return null;
      try { B.openUrl(String(url)); } catch (e) {}
      return {
        closed: false,
        close: function () {},
        focus: function () {},
        location: { href: String(url) }
      };
    };
  } catch (e) {}

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  /* ============================================================
     逆向得到的新能力支撑层
       1) 记录当前连接的 base 与 sessionId（app.js 的 S 是私有的）
       2) nativeFetch：走 Android 原生 HttpURLConnection，绕过 CORS，
          用来调官网页面上“藏着”的云端接口和 opencode 的高级 API
     ============================================================ */
  var probe = { base: '', sessionId: '', lastUrl: '', lastMethod: '' };
  window.__tetherProbe = probe;

  function trackRequest(url, method) {
    if (!url) return;
    probe.lastUrl = url;
    probe.lastMethod = method || 'GET';
    var m = url.match(/^(.*)\/session\/([^\/?#]+)\/(message|prompt_async|abort)(?:[?#].*)?$/);
    if (m) {
      probe.base = m[1];
      probe.sessionId = decodeURIComponent(m[2]);
      return;
    }
    m = url.match(/^(.*)\/api\/session(?:\?.*)?$/);
    if (m) { probe.base = m[1]; return; }
    m = url.match(/^(.*)\/session\/([^\/?#]+)(?:[?#].*)?$/);
    if (m) {
      probe.base = m[1];
      probe.sessionId = decodeURIComponent(m[2]);
    }
  }

  try {
    var origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function (input, init) {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var method = (init && init.method) || (input && input.method) || 'GET';
        trackRequest(url, method);
        // 鸿蒙版「编辑工具 → 认证信息」：给当前工具的同源请求自动带上 Authorization / X-API-Key。
        // no-cors 探活请求不能加自定义头，跳过。
        try {
          if (typeof window.__tetherAuthHeadersFor === 'function' && !(init && init.mode === 'no-cors')) {
            var extra = window.__tetherAuthHeadersFor(url);
            if (extra && Object.keys(extra).length) {
              var nextInit = {};
              if (init) for (var k in init) nextInit[k] = init[k];
              var merged = {};
              var hs = (init && init.headers) || (input && input.headers) || {};
              try {
                if (typeof Headers !== 'undefined' && hs instanceof Headers) hs.forEach(function (v, kk) { merged[kk] = v; });
                else if (Array.isArray(hs)) hs.forEach(function (pair) { merged[pair[0]] = pair[1]; });
                else for (var hk in hs) merged[hk] = hs[hk];
              } catch (e0) {}
              for (var ek in extra) merged[ek] = extra[ek];
              nextInit.headers = merged;
              init = nextInit;
            }
          }
        } catch (e1) {}
        var p = origFetch.apply(this, init === undefined ? arguments : [input, init]);
        var m = url.match(/^(.*)\/api\/session(?:\?.*)?$/);
        if (m && p && typeof p.then === 'function') {
          try {
            p.then(function (resp) {
              if (!resp || typeof resp.clone !== 'function') return;
              resp.clone().json().then(function (j) {
                var id = j && ((j.data && j.data.id) || j.id || j.sessionID);
                if (id) {
                  probe.base = m[1];
                  probe.sessionId = String(id);
                }
              }).catch(function () {});
            }).catch(function () {});
          } catch (e) {}
        }
        return p;
      };
    }
  } catch (e) {}

  var pendingNative = {};
  var nativeSeq = 0;
  window.__tetherAndroidHttpResult = function (reqId, jsonStr) {
    var resolve = pendingNative[reqId];
    if (!resolve) return;
    delete pendingNative[reqId];
    var res;
    try { res = JSON.parse(jsonStr); }
    catch (e) { res = { ok: false, status: 0, error: '原生 HTTP 返回格式错误', body: '' }; }
    resolve(res);
  };

  function nativeFetch(url, opts) {
    opts = opts || {};
    var method = String(opts.method || 'GET').toUpperCase();
    var headers = opts.headers || {};
    var body = opts.body == null ? null : String(opts.body);
    return new Promise(function (resolve, reject) {
      if (B && typeof B.httpRequest === 'function') {
        var id = 'r' + (++nativeSeq);
        pendingNative[id] = resolve;
        try {
          B.httpRequest(id, method, url, JSON.stringify(headers), body);
        } catch (e) {
          delete pendingNative[id];
          reject(e);
          return;
        }
        setTimeout(function () {
          if (pendingNative[id]) {
            delete pendingNative[id];
            resolve({ ok: false, status: 0, error: '请求超时（20s）', body: '', ms: 20000 });
          }
        }, 20000);
        return;
      }
      // 没有原生桥时（桌面预览/测试桩）退回普通 fetch
      fetch(url, { method: method, headers: headers, body: (method === 'GET' || method === 'HEAD') ? undefined : body })
        .then(function (r) {
          return r.text().then(function (t) {
            resolve({ ok: r.ok, status: r.status, statusText: r.statusText, body: t, ms: 0 });
          });
        })
        .catch(function (e) { resolve({ ok: false, status: 0, error: String(e), body: '', ms: 0 }); });
    });
  }

  window.TetherPort = {
    probe: probe,
    nativeFetch: nativeFetch,
    toast: toast,
    getBase: function () { return probe.base || (function () { try { return localStorage.getItem('tether-web-addr') || ''; } catch (e) { return ''; } })(); },
    getSessionId: function () { return probe.sessionId || ''; }
  };

  function onReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
    else fn();
  }

  var toastTimer = null;
  var toastEl = null;
  function toast(text) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'android-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    // 连续调用时复用同一个胶囊，避免多条提示叠在一起
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('on');
    }, 2200);
  }

  /* ---------------- 1. 顶栏徽标 / 版本 ---------------- */
  function mountBadges() {
    var top = $('.ds-top');
    var spacer = $('.ds-top .ds-spacer');
    if (top && spacer && !$('.ds-android-badge')) {
      var badge = document.createElement('span');
      badge.className = 'ds-android-badge';
      badge.textContent = 'ANDROID 移植版';
      badge.title = '打开实验室：网页端未暴露的接口';
      badge.style.cursor = 'pointer';
      badge.addEventListener('click', function () {
        if (typeof window.__tetherOpenLab === 'function') window.__tetherOpenLab();
      });
      top.insertBefore(badge, spacer);
    }
    var foot = $('.ds-side-foot');
    if (foot && !$('.android-ver')) {
      var ver = document.createElement('div');
      ver.className = 'android-ver';
      ver.style.cssText = 'margin-top:10px;font-size:11px;color:var(--faint);text-align:center;';
      var v = '';
      try { v = B.getVersion(); } catch (e) {}
      ver.textContent = 'Android 移植版 ' + (v || '');
      foot.appendChild(ver);
    }
  }

  /* ---------------- 2. 外链跳系统浏览器 ---------------- */
  function mountLinks() {
    $$('a[href="index.html"]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        try { B.openUrl('https://www.tetherai.top/'); } catch (err) {}
      });
    });
  }

  /* ---------------- 3. 局域网发现 ---------------- */
  function mountLan() {
    var ways = $('.ds-ways');
    if (!ways || $('#lanBtn')) return;

    var wrap = document.createElement('div');
    wrap.className = 'android-lan';

    var btn = document.createElement('button');
    btn.id = 'lanBtn';
    btn.className = 'android-lan-btn';
    btn.type = 'button';
    btn.innerHTML = '<span class="sp"></span><span class="txt">发现局域网电脑（同一 Wi-Fi）</span>';

    var list = document.createElement('div');
    list.id = 'lanList';
    list.className = 'android-lan-list';

    wrap.appendChild(btn);
    wrap.appendChild(list);
    ways.parentNode.insertBefore(wrap, ways);

    var reset = function (label) {
      btn.disabled = false;
      btn.classList.remove('loading');
      $('.txt', btn).textContent = label || '重新搜索局域网电脑';
    };

    btn.addEventListener('click', function () {
      list.innerHTML = '';
      btn.disabled = true;
      btn.classList.add('loading');
      $('.txt', btn).textContent = '正在搜索局域网中的电脑…';
      try { B.startLanScan(); } catch (e) {
        reset('发现局域网电脑（同一 Wi-Fi）');
        list.innerHTML = '<div class="android-lan-empty">无法发起局域网搜索：' + (e.message || e) + '</div>';
        return;
      }
      // 原生活动最多等 3 秒，这里再兜一层，避免按钮一直转
      setTimeout(function () {
        if (!btn.disabled) return;
        reset();
        if (!list.children.length) {
          list.innerHTML = '<div class="android-lan-empty">没有发现电脑。请确认：① 电脑端 TeTher 已启动；② 手机和电脑在同一个 Wi-Fi；③ 路由器没有开启“AP 隔离”。也可以直接输入 <code>电脑IP:4096</code>。</div>';
        }
      }, 5000);
    });

    // 把安卓版特有的连接方式写在最上面
    var firstP = ways.querySelector('p');
    if (firstP) {
      var tip = document.createElement('p');
      tip.innerHTML = '<b>安卓版</b> — 同一 Wi-Fi 点上方「发现局域网电脑」；跨网络填 App/电脑端生成的 <b>6 位隧道码</b>。';
      ways.insertBefore(tip, firstP);
    }
    // 网页端里“本机 / 本页地址”的说明对手机不适用，去掉误导
    $$('p', ways).forEach(function (p) {
      if (/本机/.test(p.textContent || '') && /127\.0\.0\.1/.test(p.textContent || '')) p.remove();
      if (/--cors 本页地址/.test(p.textContent || '')) {
        p.innerHTML = '<b>局域网</b> — 同一 Wi-Fi：<code>电脑IP:4096</code>（电脑上 opencode 需以 <code>--hostname 0.0.0.0 --cors *</code> 启动）。';
      }
    });
  }

  window.__tetherAndroidLan = function (res) {
    var btn = $('#lanBtn');
    var list = $('#lanList');
    if (!btn || !list) return;
    btn.disabled = false;
    btn.classList.remove('loading');
    $('.txt', btn).textContent = '重新搜索局域网电脑';

    var hosts = (res && res.hosts) || [];
    list.innerHTML = '';
    if (!hosts.length) {
      list.innerHTML = '<div class="android-lan-empty">没有发现电脑。请确认：① 电脑端 TeTher 已启动；② 手机和电脑在同一个 Wi-Fi；③ 路由器没有开启“AP 隔离”。也可以直接输入 <code>电脑IP:4096</code>。</div>';
      return;
    }

    var anyNoPort = false;
    hosts.forEach(function (item) {
      var host = typeof item === 'string' ? item : item.host;
      var ports = (item && item.ports) || [];
      if (!ports.length) {
        anyNoPort = true;
        var nb = document.createElement('button');
        nb.type = 'button';
        nb.className = 'android-lan-item android-lan-item-muted';
        var nip = document.createElement('span');
        nip.className = 'ip';
        nip.textContent = host;
        var ntag = document.createElement('span');
        ntag.className = 'tag';
        ntag.textContent = '已发现电脑端 · 未开放 4096';
        nb.appendChild(nip);
        nb.appendChild(ntag);
        nb.addEventListener('click', function () {
          toast('这台电脑只发现了 TeTher 电脑端：opencode 默认只监听 127.0.0.1。请用 6 位隧道码，或在电脑上以 --hostname 0.0.0.0 --cors * 重启 opencode。');
        });
        list.appendChild(nb);
        return;
      }
      ports.forEach(function (port) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'android-lan-item';
        var ip = document.createElement('span');
        ip.className = 'ip';
        ip.textContent = host + ':' + port;
        var tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = port === 4097 ? 'zcode · 点此连接' : 'opencode · 点此连接';
        b.appendChild(ip);
        b.appendChild(tag);
        b.addEventListener('click', function () {
          var addr = $('#addrIn');
          if (!addr) return;
          addr.value = host + ':' + port;
          addr.dispatchEvent(new Event('input', { bubbles: true }));
          var connBtn = $('#connBtn');
          if (connBtn) connBtn.click();
        });
        list.appendChild(b);
      });
    });
    if (anyNoPort) {
      var note = document.createElement('div');
      note.className = 'android-lan-empty';
      note.innerHTML = '电脑端已启动但 opencode 未对局域网开放（它默认只监听 127.0.0.1）。可改用 <b>6 位隧道码</b>，或在电脑上以 <code>opencode serve --hostname 0.0.0.0 --cors *</code> 重启。';
      list.appendChild(note);
    }
  };

  /* ---------------- 4. 语音输入 ---------------- */
  function mountMic() {
    var composer = $('.ds-composer');
    if (!composer || $('#micBtn')) return;
    var bar = $('.ds-box-bar', composer);
    if (!bar) return;

    var mic = document.createElement('button');
    mic.id = 'micBtn';
    mic.className = 'ds-round ds-round-mic';
    mic.type = 'button';
    mic.title = '语音输入';
    mic.setAttribute('aria-label', '语音输入');
    mic.innerHTML = '<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/></svg>';

    mic.addEventListener('click', function () {
      if (mic.classList.contains('rec')) {
        try { B.stopVoiceInput(); } catch (e) {}
        mic.classList.remove('rec');
        return;
      }
      mic.classList.add('rec');
      try {
        B.startVoiceInput();
      } catch (e) {
        mic.classList.remove('rec');
        toast('无法启动语音输入：' + (e.message || e));
      }
    });

    bar.insertBefore(mic, bar.querySelector('#abortBtn'));
  }

  window.__tetherAndroidVoice = function (text) {
    var mic = $('#micBtn');
    if (mic) mic.classList.remove('rec');
    var ta = $('#promptIn');
    if (!ta) return;
    var cur = ta.value || '';
    var joiner = cur && !/\s$/.test(cur) ? ' ' : '';
    ta.value = cur + joiner + text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
  };

  window.__tetherAndroidVoiceError = function (msg) {
    var mic = $('#micBtn');
    if (mic) mic.classList.remove('rec');
    toast(msg || '没有听清，请再试一次');
  };

  /* ---------------- 5. .tether 导出 / 导入 ---------------- */
  function collectTetherData() {
    var data = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (/^tether[-_]/.test(k)) data[k] = localStorage.getItem(k);
    }
    return data;
  }

  function mountBackupTools() {
    [['#loginModal .ds-modal-box', 'login'], ['#accountModal .ds-modal-box', 'account']].forEach(function (pair) {
      var box = $(pair[0]);
      if (!box || $('.android-tools', box)) return;
      var tools = document.createElement('div');
      tools.className = 'android-tools';
      tools.innerHTML =
        '<div class="android-tools-title">本机数据备份（导出连接、会话与快捷指令为 .tether）</div>' +
        '<div class="android-tools-row">' +
        '<button class="android-tools-btn and-export-btn" type="button">导出 .tether</button>' +
        '<button class="android-tools-btn and-import-btn" type="button">导入 .tether</button>' +
        '</div>';
      var anchor = pair[1] === 'account' ? $('#logoutBtn', box) : null;
      if (anchor) box.insertBefore(tools, anchor);
      else box.appendChild(tools);

      $('.and-export-btn', tools).addEventListener('click', function () {
        var payload = {
          format: 'tether-backup',
          version: 1,
          app: 'tether-android-port',
          exportedAt: new Date().toISOString(),
          data: collectTetherData()
        };
        var d = new Date();
        var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' +
          String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
        try {
          B.saveTextFile('tether-backup-' + stamp + '.tether', JSON.stringify(payload, null, 2), 'application/json');
        } catch (e) { toast('导出失败：' + (e.message || e)); }
      });

      $('.and-import-btn', tools).addEventListener('click', function () {
        try { B.pickFile(); } catch (e) { toast('无法打开文件选择器：' + (e.message || e)); }
      });
    });
  }

  window.__tetherAndroidFileContent = function (name, text) {
    try {
      var j = JSON.parse(text);
      var data = (j && j.data && typeof j.data === 'object') ? j.data : j;
      if (!data || typeof data !== 'object') throw new Error('文件格式不对');
      var n = 0;
      Object.keys(data).forEach(function (k) {
        if (/^tether[-_]/.test(k) && typeof data[k] === 'string') {
          localStorage.setItem(k, data[k]);
          n++;
        }
      });
      if (!n) throw new Error('没有可导入的 TeTher 数据');
      toast('已导入 ' + n + ' 项，正在刷新…');
      setTimeout(function () { location.reload(); }, 900);
    } catch (e) {
      toast('导入失败：' + (e.message || '文件格式不对'));
    }
  };

  /* ---------------- 6. 代码块复制走原生剪贴板 ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    var btn = t && t.closest ? t.closest('.code-copy') : null;
    if (!btn) return;
    var block = btn.closest('.codeblock');
    var pre = block && block.querySelector('pre');
    if (!pre) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    try { B.copy(pre.innerText || pre.textContent || ''); } catch (err) {}
    var old = btn.textContent;
    btn.textContent = '已复制';
    setTimeout(function () { btn.textContent = old || '复制'; }, 1400);
  }, true);

  /* ---------------- 7. 任务完成通知 + 前台保活 ---------------- */
  function mountTaskObserver() {
    var logEl = $('#chatLog');
    if (!logEl || !window.MutationObserver) return;
    var wasWorking = false;
    var aborted = false;

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('#abortBtn')) aborted = true;
    }, true);

    new MutationObserver(function () {
      var waiting = !!logEl.querySelector('.waiting');
      if (waiting && !wasWorking) {
        wasWorking = true;
        aborted = false;
        try { B.setWorking(true); } catch (e) {}
      } else if (!waiting && wasWorking) {
        wasWorking = false;
        try { B.setWorking(false); } catch (e) {}
        var failed = false;
        var lines = logEl.querySelectorAll('.sysline');
        if (lines.length) {
          var last = lines[lines.length - 1];
          if (/失败|中断|错误/.test(last.textContent || '')) failed = true;
        }
        if (!aborted && !failed) {
          try {
            B.notify('TeTher 任务完成', 'AI 已完成回复，点开查看');
            B.vibrate(120);
          } catch (e) {}
        }
      }
    }).observe(logEl, { childList: true, subtree: true });
  }

  /* ---------------- 8. 返回键 ---------------- */
  window.__tetherAndroidBack = function () {
    try {
      var lab = document.getElementById('labOverlay');
      if (lab && !lab.hidden && typeof window.__tetherCloseLab === 'function') {
        window.__tetherCloseLab();
        return true;
      }
      var openModal = document.querySelector('.ds-modal:not([hidden])');
      if (openModal) {
        var close = openModal.querySelector('[data-close]');
        if (close) { close.click(); return true; }
      }
      var side = $('#side');
      if (side && side.classList.contains('open')) {
        var mask = $('#sideMask');
        if (mask) mask.click();
        return true;
      }
      var mic = $('#micBtn');
      if (mic && mic.classList.contains('rec')) {
        try { B.stopVoiceInput(); } catch (e) {}
        mic.classList.remove('rec');
        return true;
      }
      if (typeof window.__tetherHarmonyBack === 'function' && window.__tetherHarmonyBack()) {
        return true;
      }
    } catch (e) {}
    return false;
  };

  window.__tetherAndroidOnResume = function () {
    // 回到前台时如果之前的轮询因后台被挂起，主动触发一次刷新：
    // 通过点击“当前会话”不可行（state 私有可能切走），这里仅恢复任务条的显示。
    var logEl = $('#chatLog');
    if (logEl) {
      var waiting = !!logEl.querySelector('.waiting');
      try { B.setWorking(waiting); } catch (e) {}
    }
  };

  window.__tetherAndroidToast = function (msg) { toast(msg || ''); };

  onReady(function () {
    mountBadges();
    mountLinks();
    mountLan();
    mountBackupTools();
    mountTaskObserver();
    if (typeof window.__tetherInitLab === 'function') window.__tetherInitLab();
    // 输入框组件（#composerTpl 的克隆）在连接页时还没挂进 DOM，
    // 等它第一次被放到欢迎页 / 对话页时再挂语音按钮。
    mountMic();
    var micTimer = setInterval(function () {
      if ($('#micBtn')) { clearInterval(micTimer); return; }
      mountMic();
    }, 250);
  });
})();