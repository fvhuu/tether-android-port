/* ============================================================
   TeTher 安卓移植版 · 实验室 Lab（lab.js）
   逆向官网/网页端后新增的功能层：
     [云端接口]
       - GET  /api/tether/health           公开状态面板（users / total / VIP 统计 / uptime）
       - GET  /api/app/config              App 远端配置（toolCards / texts / chat / 维护 / 强更）
       - POST /api/tether/model/apply      启明模型体验申请（官网首页表单）
       - POST /api/tether/vip/apply        每日 VIP 兑换码（vip.html）
       - GET  /api/tether/query            已登录账号的云端数据只读查看
     [设备 API]
       - 读取 opencode /doc（OpenAPI）并自动列出全部接口
       - 快捷调用 /project/current、/agent、/session、/config、/session/{id}/todo、
         diff、share、unshare、summarize
       - 自定义请求（GET/POST/PATCH/DELETE）
       - 导出当前会话 JSON
     [接口清单] 记录逆向结论与“网页端是否使用”
   ============================================================ */
(function () {
  'use strict';

  var B = window.TetherAndroid;
  var P = window.TetherPort;
  if (!B || typeof B.isAndroid !== 'function' || !B.isAndroid() || !P) return;

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  var CLOUD = 'https://tetherai.top';
  var API = CLOUD + '/api/tether';
  var CFG_URL = CLOUD + '/api/app/config';

  var lab = null;
  var lastConfig = null;
  var chatObserver = null;
  function ensureChatApplied() {
    if (!lastConfig) return;
    var chat = lastChat || {};
    var ta = $('#promptIn');
    if (ta && typeof chat.placeholder === 'string' && chat.placeholder && ta.placeholder !== chat.placeholder) {
      ta.placeholder = chat.placeholder;
    }
    var win = $('.ds-welcome-in');
    if (win) {
      var needWelcome = typeof chat.welcome === 'string' && chat.welcome.trim() && !document.getElementById('remoteWelcomeBanner');
      var needPresets = Array.isArray(chat.presets) && chat.presets.length && !document.getElementById('remotePresets');
      if (needWelcome || needPresets) applyRemoteConfig(lastConfig);
    }
  }
  function watchChatDom() {
    if (chatObserver || typeof MutationObserver === 'undefined') return;
    chatObserver = new MutationObserver(function () { ensureChatApplied(); });
    chatObserver.observe(document.body, { childList: true, subtree: true });
  }
  var lastChat = {};
  var docEntries = [];
  var docLoaded = false;
  var lastRespText = '';
  var reqSeq = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function parseJson(t) {
    try { return JSON.parse(t); } catch (e) { return null; }
  }
  function nf(url, opts) { return P.nativeFetch(url, opts || {}); }
  function toast(m) { P.toast(m); }
  function short(s, n) { s = String(s == null ? '' : s); n = n || 6; return s.length > n ? s.slice(-n) : s; }

  function getToken() {
    try {
      var t = JSON.parse(localStorage.getItem('tether-web-token') || 'null');
      return (t && t.token) || '';
    } catch (e) { return ''; }
  }

  function getBase() {
    var b = (P.probe && P.probe.base) || '';
    if (!b) { try { b = localStorage.getItem('tether-web-addr') || ''; } catch (e) {} }
    return String(b || '').replace(/\/+$/, '');
  }
  function getSessionId() {
    if (P.probe && P.probe.sessionId) return P.probe.sessionId;
    var v = ($('#labDevSid') && $('#labDevSid').value || '').trim();
    return v;
  }

  function kv(rows) {
    return rows.map(function (r) {
      return '<div class="lab-kv-row"><span>' + esc(r[0]) + '</span><b class="' + (r[2] || '') + '">' + (r[3] ? r[1] : esc(r[1])) + '</b></div>';
    }).join('');
  }

  function fmtUptime(sec) {
    sec = Number(sec) || 0;
    var d = Math.floor(sec / 86400);
    var h = Math.floor((sec % 86400) / 3600);
    var m = Math.floor((sec % 3600) / 60);
    if (d > 0) return d + ' 天 ' + h + ' 小时 ' + m + ' 分';
    if (h > 0) return h + ' 小时 ' + m + ' 分';
    return m + ' 分 ' + Math.floor(sec % 60) + ' 秒';
  }

  function maskSecrets(v, depth) {
    depth = depth || 0;
    if (depth > 7) return '[…]';
    if (Array.isArray(v)) return v.slice(0, 80).map(function (x) { return maskSecrets(x, depth + 1); });
    if (v && typeof v === 'object') {
      var o = {};
      Object.keys(v).forEach(function (k) {
        var val = v[k];
        if (typeof val === 'string' && val && /(api[-_]?key|token|secret|password|authorization|credential)/i.test(k)) {
          o[k] = val.length <= 8 ? '••••' : val.slice(0, 3) + '••••' + val.slice(-3);
        } else {
          o[k] = maskSecrets(val, depth + 1);
        }
      });
      return o;
    }
    return v;
  }

  /* ============================================================
     1. 远端 App 配置 (GET /api/app/config)
     ============================================================ */
  function showTopBanner(key, html, kind, actionLabel, actionUrl) {
    var main = $('.ds-main');
    if (!main) return;
    var id = 'banner-' + key;
    var b = document.getElementById(id);
    if (!b) {
      b = document.createElement('div');
      b.id = id;
      b.className = 'android-remote-banner' + (kind ? ' ' + kind : '');
      var top = $('.ds-top', main);
      if (top && top.parentNode === main) main.insertBefore(b, top.nextSibling);
      else main.insertBefore(b, main.firstChild);
    }
    b.innerHTML = '<div>' + html + '</div>';
    var oldBtn = $('button', b);
    if (oldBtn) oldBtn.remove();
    if (actionLabel && actionUrl) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = actionLabel;
      btn.addEventListener('click', function () { try { B.openUrl(actionUrl); } catch (e) {} });
      b.appendChild(btn);
    }
  }
  function removeTopBanner(key) {
    var b = document.getElementById('banner-' + key);
    if (b) b.remove();
  }

  function cmpVer(a, b) {
    function parts(x) { return String(x || '').split(/[^0-9]+/).filter(Boolean).map(Number); }
    var pa = parts(a), pb = parts(b);
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      var x = pa[i] || 0, y = pb[i] || 0;
      if (x > y) return 1;
      if (x < y) return -1;
    }
    return 0;
  }

  function fillPrompt(text) {
    var ta = $('#promptIn');
    if (!ta) return;
    ta.value = text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
  }

  function normCard(c, i) {
    if (typeof c === 'string') return { title: c, desc: '', addr: '', tag: '推荐' };
    c = c || {};
    return {
      title: String(c.title || c.name || c.label || ('推荐工具 ' + (i + 1))),
      desc: String(c.desc || c.description || c.subtitle || c.note || ''),
      addr: String(c.url || c.addr || c.address || c.endpoint || c.code || ''),
      link: String(c.href || c.link || ''),
      tag: String(c.tag || c.badge || c.agent || '推荐')
    };
  }

  function renderToolCards(cards) {
    var anchor = $('.ds-ways');
    if (!anchor) return;
    var box = document.getElementById('remoteToolCards');
    if (!cards || !cards.length) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.id = 'remoteToolCards';
      anchor.parentNode.insertBefore(box, anchor);
    }
    box.innerHTML = '<div class="remote-tools-title">云端推荐工具</div>';
    cards.forEach(function (raw, i) {
      var c = normCard(raw, i);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'remote-tool-card';
      var av = c.title.trim().charAt(0).toUpperCase() || 'T';
      b.innerHTML = '<span class="remote-tool-av">' + esc(av) + '</span>' +
        '<span class="remote-tool-main"><span class="remote-tool-name">' + esc(c.title) +
        (c.tag ? '<em>' + esc(c.tag) + '</em>' : '') + '</span>' +
        '<span class="remote-tool-desc">' + esc(c.desc || c.addr || '来自 /api/app/config 的 toolCards') + '</span></span>';
      b.addEventListener('click', function () {
        if (c.addr) {
          var addr = $('#addrIn');
          if (!addr) return;
          addr.value = c.addr;
          addr.dispatchEvent(new Event('input', { bubbles: true }));
          var cb = $('#connBtn');
          if (cb) cb.click();
          if (typeof window.__tetherCloseLab === 'function') window.__tetherCloseLab();
        } else if (c.link) {
          try { B.openUrl(c.link); } catch (e) {}
        } else {
          toast('该推荐工具卡没有提供地址');
        }
      });
      box.appendChild(b);
    });
  }

  function applyRemoteConfig(cfg) {
    if (!cfg) return;
    lastConfig = cfg;
    var chat = (cfg.chat && typeof cfg.chat === 'object') ? cfg.chat : {};
    lastChat = chat;

    // 输入框 placeholder（组件可能还没挂进 DOM，由定时器兜底）
    var ta = $('#promptIn');
    if (ta && typeof chat.placeholder === 'string' && chat.placeholder) ta.placeholder = chat.placeholder;

    // 欢迎语 + 快捷指令
    var win = $('.ds-welcome-in');
    if (win) {
      var wb = document.getElementById('remoteWelcomeBanner');
      if (typeof chat.welcome === 'string' && chat.welcome.trim()) {
        if (!wb) {
          wb = document.createElement('div');
          wb.id = 'remoteWelcomeBanner';
          var h2 = $('h2', win);
          if (h2 && h2.nextSibling) win.insertBefore(wb, h2.nextSibling);
          else win.appendChild(wb);
        }
        wb.textContent = chat.welcome.trim();
        wb.hidden = false;
      } else if (wb) {
        wb.hidden = true;
      }

      var pr = document.getElementById('remotePresets');
      var list = Array.isArray(chat.presets) ? chat.presets : [];
      if (list.length) {
        if (!pr) {
          pr = document.createElement('div');
          pr.id = 'remotePresets';
          var slot = document.getElementById('welcomeSlot');
          if (slot && slot.parentNode === win) win.insertBefore(pr, slot);
          else win.appendChild(pr);
        }
        pr.innerHTML = '';
        list.forEach(function (p) {
          var label = '', text = '';
          if (typeof p === 'string') { label = p; text = p; }
          else if (p && typeof p === 'object') {
            label = String(p.title || p.label || p.name || p.prompt || p.text || '快捷指令');
            text = String(p.prompt || p.text || p.content || p.value || label);
          }
          if (!text) return;
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'remote-preset';
          b.textContent = label.length > 22 ? label.slice(0, 22) + '…' : label;
          b.addEventListener('click', function () { fillPrompt(text); });
          pr.appendChild(b);
        });
        pr.hidden = false;
      } else if (pr) {
        pr.hidden = true;
      }
    }

    // 推荐工具卡
    renderToolCards(Array.isArray(cfg.toolCards) ? cfg.toolCards : []);

    // 维护公告
    if (cfg.maintenanceMode) {
      showTopBanner('maintenance', '<b>服务维护中</b>' + (cfg.maintenanceMessage ? '：' + esc(cfg.maintenanceMessage) : '，部分云端功能可能不可用。'), 'warn');
    } else {
      removeTopBanner('maintenance');
    }

    // 版本 / 强更提示
    try {
      var cur = B.getVersion ? String(B.getVersion()) : '';
      var remoteVer = String(cfg.version || '');
      var hasUpdate = remoteVer && cmpVer(remoteVer, cur) > 0;
      if (cfg.forceUpdate || (cfg.minVersion && cmpVer(cur, cfg.minVersion) < 0)) hasUpdate = true;
      if (hasUpdate) {
        var txt = '<b>发现新版本 v' + esc(remoteVer || '') + '</b>' + (cfg.updateMessage ? '：' + esc(String(cfg.updateMessage).split('\n')[0]) : '');
        showTopBanner('update', txt, cfg.forceUpdate ? 'warn' : 'info', cfg.updateUrl ? '查看更新' : '', cfg.updateUrl || '');
      } else {
        removeTopBanner('update');
      }
    } catch (e) {}

    // texts 字典：只应用已知键，其余保留在配置里
    if (cfg.texts && typeof cfg.texts === 'object') {
      var addr = $('#addrIn');
      if (addr) {
        var ph = cfg.texts.addrPlaceholder || cfg.texts.addressPlaceholder;
        if (typeof ph === 'string' && ph) addr.placeholder = ph;
      }
      var h1 = $('.ds-connect h1');
      if (h1 && typeof cfg.texts.connectTitle === 'string' && cfg.texts.connectTitle) h1.textContent = cfg.texts.connectTitle;
    }
    window.__tetherRemoteConfig = cfg;

    // app.js 在进入欢迎页/对话页时才把输入框组件挂进 DOM，启动时 #promptIn 并不存在。
    // 用 MutationObserver 等它出现后补上云端 placeholder，保证不会丢文案。
    watchChatDom();
  }

  function renderConfigKv(cfg) {
    var box = $('#labConfig');
    if (!box) return;
    var chat = cfg.chat || {};
    var textsN = (cfg.texts && typeof cfg.texts === 'object') ? Object.keys(cfg.texts).length : 0;
    var tcN = Array.isArray(cfg.toolCards) ? cfg.toolCards.length : 0;
    var prN = Array.isArray(chat.presets) ? chat.presets.length : 0;
    var rows = [
      ['线上配置版本', (cfg.version || '—'), (cfg.version ? 'lab-ok' : 'lab-muted')],
      ['最低版本 minVersion', cfg.minVersion || '（未设置）'],
      ['强制更新 forceUpdate', cfg.forceUpdate ? '是' : '否', cfg.forceUpdate ? 'lab-warn' : ''],
      ['维护模式 maintenanceMode', cfg.maintenanceMode ? '开启' : '关闭', cfg.maintenanceMode ? 'lab-warn' : 'lab-ok'],
      ['维护公告', cfg.maintenanceMessage || '—'],
      ['更新地址 updateUrl', cfg.updateUrl || '—'],
      ['更新说明 updateMessage', cfg.updateMessage ? String(cfg.updateMessage).slice(0, 80) : '—'],
      ['推荐工具卡 toolCards', tcN + ' 张'],
      ['界面文案 texts', textsN + ' 条'],
      ['欢迎语 chat.welcome', chat.welcome || '—'],
      ['快捷指令 chat.presets', prN + ' 条'],
      ['输入提示 chat.placeholder', chat.placeholder || '—']
    ];
    box.innerHTML = kv(rows);
  }

  function loadConfig(apply, silent) {
    var box = $('#labConfig');
    if (box) box.innerHTML = '<span class="lab-muted">加载中…</span>';
    return nf(CFG_URL, { method: 'GET' }).then(function (r) {
      var j = parseJson(r.body);
      var cfg = j && (j.config || j);
      if (r.ok && cfg) {
        if (box) renderConfigKv(cfg);
        if (apply) {
          applyRemoteConfig(cfg);
          if (!silent) toast('已拉取并应用云端配置');
        }
        return cfg;
      }
      if (box) box.innerHTML = '<span class="lab-muted lab-err">拉取失败：' + esc(r.error || ('HTTP ' + r.status)) + '</span>';
      return null;
    });
  }

  /* ============================================================
     2. 云端接口：health / model/apply / vip/apply / query
     ============================================================ */
  function loadHealth() {
    var box = $('#labHealth');
    if (!box) return;
    box.innerHTML = '<span class="lab-muted">加载中…</span>';
    nf(API + '/health', { method: 'GET' }).then(function (r) {
      var j = parseJson(r.body);
      if (!r.ok || !j) {
        box.innerHTML = '<span class="lab-muted lab-err">请求失败：' + esc(r.error || ('HTTP ' + r.status)) + '</span>';
        return;
      }
      var rows = [
        ['服务状态', j.ok ? '正常' : '异常', j.ok ? 'lab-ok' : 'lab-err'],
        ['注册用户 users', j.users != null ? j.users : '—'],
        ['累计记录 total', j.total != null ? j.total : '—'],
        ['VIP 码已用 / 总数', (j.vipUsed != null ? j.vipUsed : '—') + ' / ' + (j.vipCodes != null ? j.vipCodes : '—')],
        ['今日领取 vipToday', j.vipToday != null ? j.vipToday : '—'],
        ['运行时长 uptime', fmtUptime(j.uptime)],
        ['快照时间 savedAt', j.savedAt ? new Date(j.savedAt).toLocaleString('zh-CN', { hour12: false }) : '—']
      ];
      box.innerHTML = kv(rows);
    });
  }

  function loadStatus() {
    var box = $('#labStatus');
    if (!box) return;
    box.innerHTML = '<span class="lab-muted">加载中…</span>';
    nf(API + '/status', { method: 'GET' }).then(function (r) {
      var j = parseJson(r.body);
      if (!r.ok || !j) {
        box.innerHTML = '<span class="lab-muted lab-err">请求失败：' + esc(r.error || ('HTTP ' + r.status)) + '</span>';
        return;
      }
      var rows = [
        ['HTTP 状态', r.status],
        ['success', String(j.success)],
        ['count', j.count != null ? String(j.count) : '—'],
        ['原始 JSON', JSON.stringify(j)]
      ];
      box.innerHTML = kv(rows);
    });
  }

  function postJson(url, body, token) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    return nf(url, { method: 'POST', headers: headers, body: JSON.stringify(body) });
  }

  var MODEL_ERR = {
    name_invalid: '请填写称呼（30 字以内）',
    contact_invalid: '请填写有效的联系方式',
    already_applied: '这个联系方式已经申请过啦，我们会尽快联系你',
    too_frequent: '提交太频繁了，请稍后再试'
  };
  var VIP_ERR = {
    name_invalid: '请填写称呼（30 字以内）',
    contact_invalid: '请填写有效的联系方式（手机号或邮箱）',
    already_today: '这个联系方式今天已经领过啦，明天再来～',
    too_frequent: '提交太频繁了，请一小时后再试',
    daily_limit: '今日名额已发完，明天再来～'
  };

  function submitModel() {
    var name = ($('#labModelName').value || '').trim();
    var contact = ($('#labModelContact').value || '').trim();
    var note = ($('#labModelNote').value || '').trim();
    var msg = $('#labModelMsg');
    var btn = $('#labModelSubmit');
    msg.className = 'lab-msg';
    if (!name) { msg.className = 'lab-msg err'; msg.textContent = '请填写称呼'; return; }
    if (!contact) { msg.className = 'lab-msg err'; msg.textContent = '请填写联系方式'; return; }
    btn.disabled = true; btn.textContent = '提交中…';
    postJson(API + '/model/apply', { name: name, contact: contact, note: note }).then(function (r) {
      var d = parseJson(r.body) || {};
      if (d.success) {
        msg.className = 'lab-msg ok';
        msg.textContent = '申请已提交，我们会通过你留下的联系方式通知你。';
        $('#labModelName').value = ''; $('#labModelContact').value = ''; $('#labModelNote').value = '';
      } else {
        msg.className = 'lab-msg err';
        msg.textContent = MODEL_ERR[d.error] || d.error || r.error || ('提交失败（HTTP ' + r.status + '）');
      }
    }).catch(function (e) {
      msg.className = 'lab-msg err'; msg.textContent = '网络异常：' + (e.message || e);
    }).then(function () {
      btn.disabled = false; btn.textContent = '提交申请';
    });
  }

  function submitVip() {
    var name = ($('#labVipName').value || '').trim();
    var contact = ($('#labVipContact').value || '').trim();
    var source = $('#labVipSource').value || '';
    var msg = $('#labVipMsg');
    var btn = $('#labVipSubmit');
    var box = $('#labVipCodeBox');
    msg.className = 'lab-msg'; msg.textContent = '';
    box.hidden = true;
    if (!name) { msg.className = 'lab-msg err'; msg.textContent = '请填写称呼'; return; }
    if (!contact) { msg.className = 'lab-msg err'; msg.textContent = '请填写联系方式'; return; }
    btn.disabled = true; btn.textContent = '提交中…';
    postJson(API + '/vip/apply', { name: name, contact: contact, source: source }).then(function (r) {
      var d = parseJson(r.body) || {};
      if (d.success && d.code) {
        $('#labVipCode').textContent = d.code;
        box.hidden = false;
        msg.className = 'lab-msg ok';
        msg.textContent = '领取成功，兑换码已生成';
        $('#labVipCopy').textContent = '复制兑换码';
      } else {
        msg.className = 'lab-msg err';
        msg.textContent = VIP_ERR[d.error] || d.error || r.error || ('领取失败（HTTP ' + r.status + '）');
      }
    }).catch(function (e) {
      msg.className = 'lab-msg err'; msg.textContent = '网络异常：' + (e.message || e);
    }).then(function () {
      btn.disabled = false; btn.textContent = '领 取 兑 换 码';
    });
  }

  function queryCloudData() {
    var box = $('#labCloudData');
    if (!box) return;
    var tk = getToken();
    if (!tk) {
      box.innerHTML = '<span class="lab-muted">未检测到登录 token。请先关闭实验室，在侧栏「登录 / 注册」登录 TeTher 账号。</span>';
      return;
    }
    box.innerHTML = '<span class="lab-muted">读取中…</span>';
    nf(API + '/query', { method: 'GET', headers: { Authorization: 'Bearer ' + tk } }).then(function (r) {
      var j = parseJson(r.body);
      if (!r.ok || !j) {
        box.innerHTML = '<span class="lab-muted lab-err">请求失败：' + esc(r.error || ('HTTP ' + r.status)) + '</span>';
        return;
      }
      if (j.success === false) {
        box.innerHTML = '<span class="lab-muted lab-err">' + esc(j.error || '接口返回失败（token 可能已过期）') + '</span>';
        return;
      }
      var tools = Array.isArray(j.tools) ? j.tools : (j.tools ? [j.tools] : []);
      var tpls = Array.isArray(j.customTemplates) ? j.customTemplates : [];
      var rows = [
        ['success', String(j.success), j.success ? 'lab-ok' : ''],
        ['云端工具 tools', tools.length + ' 个'],
        ['云端快捷指令 customTemplates', tpls.length + ' 条'],
        ['返回字段', Object.keys(j).filter(function (k) { return k !== '_status'; }).join(', ')]
      ];
      var raw = JSON.stringify(maskSecrets(j), null, 2);
      if (raw.length > 2600) raw = raw.slice(0, 2600) + '\n…（已截断）';
      box.innerHTML = kv(rows) + '<pre class="lab-pre" style="max-height:150px">' + esc(raw) + '</pre>';
    }).catch(function (e) {
      box.innerHTML = '<span class="lab-muted lab-err">网络异常：' + esc(e.message || e) + '</span>';
    });
  }

  /* ============================================================
     3. 设备 API（opencode 高级接口 / OpenAPI 发现 / 自定义请求）
     ============================================================ */
  var QUICK = [
    { label: '当前项目', method: 'GET', path: '/project/current' },
    { label: 'Agent 列表', method: 'GET', path: '/agent' },
    { label: '会话列表', method: 'GET', path: '/session' },
    { label: '配置（脱敏）', method: 'GET', path: '/config' },
    { label: '当前会话详情', method: 'GET', path: '/session/{id}' },
    { label: '会话 Todo', method: 'GET', path: '/session/{id}/todo' },
    { label: '会话变更 Diff', method: 'GET', path: '/session/{id}/diff' },
    { label: '分享会话', method: 'POST', path: '/session/{id}/share', body: '{}' },
    { label: '取消分享', method: 'POST', path: '/session/{id}/unshare', body: '{}' },
    { label: '生成摘要', method: 'POST', path: '/session/{id}/summarize', body: '{}', note: '可能触发模型调用' }
  ];

  function setRespLoading(label) {
    var meta = $('#labRespMeta');
    var pre = $('#labResp');
    if (meta) { meta.className = 'lab-api'; meta.textContent = label + ' …'; }
    if (pre) pre.textContent = '请求中…';
  }

  function showResp(r, text, label, ms) {
    var meta = $('#labRespMeta');
    var pre = $('#labResp');
    lastRespText = text || '';
    var ok = r && r.status >= 200 && r.status < 400;
    if (meta) {
      meta.className = 'lab-api ' + (ok ? 'lab-ok' : 'lab-err');
      meta.textContent = (r && r.status ? (r.status + ' ' + (r.statusText || '')) : (r && r.error ? r.error : 'ERR')) + ' · ' + ms + 'ms · ' + label;
    }
    if (pre) pre.textContent = lastRespText || '（空响应）';
  }

  function resolveDevPath(path) {
    var sid = getSessionId();
    if (!sid) return String(path || '');
    return String(path || '').replace(/\{id\}/g, encodeURIComponent(sid)).replace(/\<id\>/g, encodeURIComponent(sid));
  }

  function doDeviceRequest(method, path, bodyText, label) {
    var base = getBase();
    if (!base) {
      showResp({ status: 0, error: '未连接' }, '没有可用的 opencode 地址。请先连接电脑，或在「当前连接」里手动填写地址。', (method || 'GET') + ' ' + path, 0);
      toast('请先填写设备地址');
      return Promise.resolve({ ok: false });
    }
    method = String(method || 'GET').toUpperCase();
    var p = resolveDevPath(path);
    if (p.indexOf('{id}') >= 0) {
      toast('这个接口需要会话 ID，请先打开一个会话或填写会话 ID');
      return Promise.resolve({ ok: false });
    }
    var url = base + (p.charAt(0) === '/' ? p : '/' + p);
    var headers = {};
    var body = null;
    if (method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
      body = (bodyText == null || String(bodyText).trim() === '') ? '{}' : String(bodyText);
    }
    var lbl = method + ' ' + p;
    setRespLoading(lbl);
    var t0 = Date.now();
    return nf(url, { method: method, headers: headers, body: body }).then(function (r) {
      var ms = (r && r.ms) || (Date.now() - t0);
      var j = parseJson(r.body);
      var out;
      if (j !== null) {
        try { out = JSON.stringify(maskSecrets(j), null, 2); } catch (e) { out = String(r.body || ''); }
      } else {
        out = String(r.body || r.error || '');
      }
      if (out.length > 14000) out = out.slice(0, 14000) + '\n…（已截断）';
      showResp(r, out, lbl, ms);
      try { var pre = $('#labResp'); if (pre && pre.scrollIntoView) pre.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      return { ok: !!(r && r.ok), status: r && r.status, body: r && r.body };
    }).catch(function (e) {
      showResp({ status: 0, error: String(e) }, '请求异常：' + (e.message || e), lbl, Date.now() - t0);
      return { ok: false };
    });
  }

  function renderDocList() {
    var box = $('#labDocList');
    if (!box) return;
    var kw = (($('#labDocSearch') && $('#labDocSearch').value) || '').trim().toLowerCase();
    var list = docEntries.filter(function (e) {
      if (!kw) return true;
      return e.path.toLowerCase().indexOf(kw) >= 0 || e.method.toLowerCase().indexOf(kw) >= 0 || (e.summary || '').toLowerCase().indexOf(kw) >= 0;
    });
    if (!list.length) {
      box.innerHTML = '<span class="lab-muted">没有匹配的接口。</span>';
      return;
    }
    var html = '';
    list.forEach(function (e) {
      var idx = docEntries.indexOf(e);
      var resolved = resolveDevPath(e.path);
      html += '<div class="lab-doc-item">' +
        '<span class="lab-m ' + e.method.toLowerCase() + '">' + esc(e.method) + '</span>' +
        '<div class="lab-doc-info"><div class="lab-doc-path">' + esc(resolved) + '</div>' +
        (e.summary ? '<div class="lab-doc-sum">' + esc(e.summary) + '</div>' : '') + '</div>' +
        '<button class="lab-btn lab-btn-sm" data-doc-idx="' + idx + '">' + (e.method === 'GET' ? '调用' : '填入') + '</button>' +
        '</div>';
    });
    box.innerHTML = html;
  }

  function fetchDoc() {
    var box = $('#labDocList');
    if (box) box.innerHTML = '<span class="lab-muted">读取 /doc …</span>';
    function tryUrl(path) {
      return doDeviceRequest('GET', path, null, 'GET ' + path).then(function (res) {
        if (!res || !res.ok) return null;
        var j = parseJson(res.body);
        if (j && j.paths && typeof j.paths === 'object') return { j: j, path: path };
        return null;
      });
    }
    tryUrl('/doc').then(function (r) {
      return r || tryUrl('/openapi.json');
    }).then(function (r) {
      if (!r) {
        if (box) box.innerHTML = '<span class="lab-muted">这个 opencode 版本没有返回 OpenAPI 文档（/doc、/openapi.json 都不可用）。仍可使用上方「快捷探测」和下方「自定义请求」。</span>';
        return;
      }
      var paths = r.j.paths;
      docEntries = [];
      Object.keys(paths).forEach(function (p) {
        var methods = paths[p] || {};
        Object.keys(methods).forEach(function (m) {
          if (['get', 'post', 'put', 'patch', 'delete'].indexOf(m.toLowerCase()) < 0) return;
          var info = methods[m] || {};
          docEntries.push({
            path: p,
            method: m.toUpperCase(),
            summary: String(info.summary || info.description || info.operationId || '').replace(/\s+/g, ' ').slice(0, 130)
          });
        });
      });
      docEntries.sort(function (a, b) { return a.path < b.path ? -1 : (a.path > b.path ? 1 : 0); });
      docLoaded = true;
      renderDocList();
      var meta = $('#labRespMeta');
      if (meta) { meta.className = 'lab-api lab-ok'; meta.textContent = '已读取 ' + r.path + ' · 共 ' + docEntries.length + ' 个接口'; }
    });
  }

  function exportSession() {
    var sid = getSessionId();
    var base = getBase();
    if (!base) { toast('没有可用的设备地址'); return; }
    if (!sid) { toast('没有当前会话 ID'); return; }
    toast('正在导出会话…');
    nf(base + '/session/' + encodeURIComponent(sid), { method: 'GET' }).then(function (r) {
      if (!r.ok) { toast('导出失败：' + (r.error || ('HTTP ' + r.status))); return; }
      try {
        var fn = String(sid).replace(/[^A-Za-z0-9_-]/g, '').slice(-14) || 'current';
        B.saveTextFile('tether-session-' + fn + '.json', r.body || '', 'application/json');
      } catch (e) {
        toast('导出失败：' + (e.message || e));
      }
    });
  }

  function initQuickButtons() {
    var box = $('#labQuick');
    if (!box || box.getAttribute('data-ready') === '1') return;
    box.setAttribute('data-ready', '1');
    QUICK.forEach(function (q, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'lab-quick' + (q.method === 'GET' ? '' : ' post');
      b.innerHTML = '<span class="m">' + q.method + '</span>' + esc(q.label) + (q.note ? '<em>' + esc(q.note) + '</em>' : '');
      b.title = q.method + ' ' + q.path;
      b.addEventListener('click', function () {
        if (q.path.indexOf('{id}') >= 0) {
          var sidEl = $('#labDevSid');
          if (sidEl && sidEl.value.trim() && sidEl.value.trim() !== (P.probe.sessionId || '')) {
            P.probe.sessionId = sidEl.value.trim();
          }
        }
        doDeviceRequest(q.method, q.path, q.body || null);
      });
      box.appendChild(b);
    });
  }

  function fillDeviceInputs(force) {
    var baseEl = $('#labDevBase'), sidEl = $('#labDevSid');
    if (!baseEl || !sidEl) return;
    if (force || !baseEl.value) baseEl.value = getBase();
    if (force || !sidEl.value) sidEl.value = getSessionId();
    var hint = $('#labDevHint');
    if (hint) {
      var b = getBase(), s = getSessionId();
      hint.textContent = b ? ('当前：' + b + (s ? ' · 会话 ' + (s.length <= 18 ? s : short(s, 10)) : ' · 还没有会话 ID')) : '未检测到连接。可手动填写 opencode 地址，例如 http://192.168.1.5:4096';
    }
  }

  /* ============================================================
     4. 构建实验室 UI
     ============================================================ */
  function buildLab() {
    if (lab) return lab;
    var ov = document.createElement('div');
    ov.className = 'lab-overlay';
    ov.id = 'labOverlay';
    ov.hidden = true;
    ov.innerHTML =
      '<div class="lab-sheet">' +
        '<div class="lab-head">' +
          '<div class="lab-head-title"><b>实验室</b><span>网页端未暴露的接口 · 移植版新增</span></div>' +
          '<button class="lab-close" id="labClose" type="button" aria-label="关闭">✕</button>' +
        '</div>' +
        '<div class="lab-tabs">' +
          '<button class="lab-tab on" type="button" data-lab-tab="cloud">云端接口</button>' +
          '<button class="lab-tab" type="button" data-lab-tab="device">设备 API</button>' +
          '<button class="lab-tab" type="button" data-lab-tab="notes">接口清单</button>' +
        '</div>' +
        '<div class="lab-body">' +
          /* ---------- 云端 ---------- */
          '<section class="lab-pane" id="labPaneCloud">' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>后端运行状态</b><button class="lab-btn lab-btn-sm" id="labHealthRefresh" type="button">刷新</button></div>' +
              '<div class="lab-api">GET /api/tether/health</div>' +
              '<div id="labHealth" class="lab-kv"><span class="lab-muted">点击刷新获取…</span></div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>隐藏状态接口</b><span class="lab-tag warn">新发现</span><button class="lab-btn lab-btn-sm" id="labStatusRefresh" type="button">查询</button></div>' +
              '<div class="lab-api">GET /api/tether/status</div>' +
              '<div id="labStatus" class="lab-kv"><span class="lab-muted">点击查询获取…</span></div>' +
              '<div class="lab-hint">实测 GET 返回 {success:false,count:0}，对 code / sid / id / token / email 等参数无变化；POST 为 404。仅展示原始字段，不猜测业务含义。</div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>远端 App 配置</b><span class="lab-tag">网页端未使用</span></div>' +
              '<div class="lab-api">GET /api/app/config</div>' +
              '<div id="labConfig" class="lab-kv"><span class="lab-muted">加载中…</span></div>' +
              '<div class="lab-row">' +
                '<button class="lab-btn" id="labCfgFetch" type="button">重新拉取</button>' +
                '<button class="lab-btn lab-btn-primary lab-grow" id="labCfgApply" type="button">拉取并应用到界面</button>' +
              '</div>' +
              '<div class="lab-hint">可下发：维护公告、强更提示、欢迎语、快捷指令、输入框提示、推荐工具卡（toolCards）。</div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>申请体验启明模型</b><span class="lab-tag">官网表单接口</span></div>' +
              '<div class="lab-api">POST /api/tether/model/apply</div>' +
              '<input id="labModelName" class="lab-input" maxlength="30" placeholder="怎么称呼你（必填）">' +
              '<input id="labModelContact" class="lab-input" maxlength="60" placeholder="联系方式：手机号或邮箱（必填）">' +
              '<input id="labModelNote" class="lab-input" maxlength="200" placeholder="想用它做什么（选填），例如：写代码时排查报错">' +
              '<button class="lab-btn lab-btn-primary lab-block" id="labModelSubmit" type="button">提交申请</button>' +
              '<div id="labModelMsg" class="lab-msg"></div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>每日 VIP 兑换码</b><span class="lab-tag">官网 vip.html 接口</span></div>' +
              '<div class="lab-api">POST /api/tether/vip/apply</div>' +
              '<input id="labVipName" class="lab-input" maxlength="30" placeholder="怎么称呼你（必填）">' +
              '<input id="labVipContact" class="lab-input" maxlength="60" placeholder="手机号或邮箱（必填，用于核对领取记录）">' +
              '<select id="labVipSource" class="lab-input">' +
                '<option value="">从哪里了解到 TeTher（选填）</option>' +
                '<option value="华为应用市场">华为应用市场</option>' +
                '<option value="朋友推荐">朋友推荐</option>' +
                '<option value="小红书/抖音/B站">小红书 / 抖音 / B站</option>' +
                '<option value="搜索">搜索引擎</option>' +
                '<option value="其他">其他</option>' +
              '</select>' +
              '<button class="lab-btn lab-btn-primary lab-block" id="labVipSubmit" type="button">领 取 兑 换 码</button>' +
              '<div id="labVipMsg" class="lab-msg"></div>' +
              '<div id="labVipCodeBox" class="lab-code-box" hidden>' +
                '<div class="lab-code-label">你的兑换码</div>' +
                '<div class="lab-code" id="labVipCode"></div>' +
                '<button class="lab-btn lab-btn-sm" id="labVipCopy" type="button">复制兑换码</button>' +
                '<div class="lab-hint" style="margin-top:8px">每个兑换码仅可使用一次；在鸿蒙版 App「设置 → 兑换 VIP」使用，本移植版已新增同款兑换入口。</div>' +
                '<button class="lab-btn lab-btn-sm" id="labVipRedeemNow" type="button" style="margin-top:8px">去「设置 → 兑换 VIP」兑换</button>' +
              '</div>' +
              '<div class="lab-hint">同一联系方式每日限领一次，频繁提交会被临时限制。</div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>账号云数据（只读）</b><span class="lab-tag">需要登录</span></div>' +
              '<div class="lab-api">GET /api/tether/query · Bearer</div>' +
              '<div id="labCloudData" class="lab-kv"><span class="lab-muted">登录后可查看云端 tools 与 customTemplates 原始结构。</span></div>' +
              '<button class="lab-btn" id="labCloudQuery" type="button">读取云端数据</button>' +
            '</div>' +
          '</section>' +

          /* ---------- 设备 ---------- */
          '<section class="lab-pane" id="labPaneDevice" hidden>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>当前连接</b><span class="lab-tag">可手动覆盖</span></div>' +
              '<label class="lab-label" for="labDevBase">opencode 地址</label>' +
              '<input id="labDevBase" class="lab-input" spellcheck="false" placeholder="http://192.168.1.5:4096">' +
              '<label class="lab-label" for="labDevSid">会话 ID</label>' +
              '<input id="labDevSid" class="lab-input" spellcheck="false" placeholder="ses_…（连接后自动识别）">' +
              '<div class="lab-row">' +
                '<button class="lab-btn" id="labDevSave" type="button">使用此地址</button>' +
                '<button class="lab-btn lab-grow" id="labDevExport" type="button">导出当前会话 JSON</button>' +
              '</div>' +
              '<div class="lab-hint" id="labDevHint"></div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>快捷探测</b><span class="lab-tag">网页端没有的 API</span></div>' +
              '<div class="lab-grid" id="labQuick"></div>' +
              '<div class="lab-hint">这些是 opencode serve 自带、但 TeTher 网页端没有调用的接口；不同版本可能部分不可用。</div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>OpenAPI 自动发现</b><span class="lab-tag">/doc</span></div>' +
              '<div class="lab-row">' +
                '<button class="lab-btn lab-btn-primary" id="labDocFetch" type="button">读取 /doc</button>' +
                '<input id="labDocSearch" class="lab-input lab-grow" placeholder="筛选路径，如 session / agent" style="margin-bottom:0">' +
              '</div>' +
              '<div id="labDocList" class="lab-doc-list"><span class="lab-muted">读取 opencode 的 OpenAPI 文档后，这里会列出它的全部接口，可直接调用。</span></div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>自定义请求</b><span class="lab-tag warn">谨慎使用</span></div>' +
              '<div class="lab-row">' +
                '<select id="labReqMethod" class="lab-input lab-method"><option>GET</option><option>POST</option><option>PUT</option><option>DELETE</option></select>' +
                '<input id="labReqPath" class="lab-input lab-grow" spellcheck="false" placeholder="/session/{id}/todo">' +
              '</div>' +
              '<textarea id="labReqBody" class="lab-input lab-textarea" rows="2" placeholder=\'请求体 JSON（GET 可留空），例如 {"agent":"build"}\'></textarea>' +
              '<button class="lab-btn lab-btn-primary lab-block" id="labReqSend" type="button">发送请求</button>' +
              '<div class="lab-hint">{id} 会自动替换为当前会话 ID；响应中的 key/token/secret 等字段已自动脱敏。</div>' +
            '</div>' +
            '<div class="lab-card">' +
              '<div class="lab-card-head"><b>响应</b><span id="labRespMeta" class="lab-api">—</span></div>' +
              '<pre id="labResp" class="lab-pre">—</pre>' +
              '<button class="lab-btn lab-btn-sm" id="labRespCopy" type="button">复制响应</button>' +
            '</div>' +
          '</section>' +

          /* ---------- 接口清单 ---------- */
          '<section class="lab-pane" id="labPaneNotes" hidden>' +
            '<div class="lab-notes" id="labNotes"></div>' +
          '</section>' +
        '</div>' +
      '</div>';

    document.body.appendChild(ov);
    lab = ov;

    var NOTES = [
      ['GET', '/api/app/config', '云端 · 网页端未使用', '官网 site.js 只取了 version / updateMessage 来渲染更新日志；返回里还有 minVersion、forceUpdate、updateUrl、maintenanceMode、maintenanceMessage、<b>toolCards[]</b>、<b>texts{}</b>、<b>chat{welcome,presets,placeholder}</b>。这些是给 App 的远端配置字段，本移植已用来下发维护公告、欢迎语、快捷指令、输入框提示和推荐工具卡。'],
      ['GET', '/api/tether/health', '云端 · 未在 UI 展示', '网页端只判断请求是否成功，没有展示字段。实际返回 ok、uptime、users、total、vipCodes、vipUsed、vipToday、savedAt；v4 已在「兑换 VIP」页展示兑换码统计，实验室展示完整运行状态面板。'],
      ['GET', '/api/tether/status', '云端 · 新发现隐藏接口', 'GET 无鉴权返回 200 {success:false,count:0}；对 code / sid / id / token / user / email / platform / deviceId 等参数返回值均不变；POST 404，OPTIONS 204 且 CORS 与其它云端接口一致。业务含义未确认，v4 实验室仅展示原始字段。'],
      ['POST', '/api/tether/model/apply', '云端 · 官网表单', '官网首页「申请体验启明模型」的提交接口，body：{name, contact, note}；错误码 name_invalid / contact_invalid / already_applied / too_frequent。'],
      ['POST', '/api/tether/vip/apply', '云端 · vip.html', '官网「兑换 VIP」页面接口，body：{name, contact, source}；成功返回 {success:true, code}；错误码 name_invalid / contact_invalid / already_today / too_frequent / daily_limit。兑换码在鸿蒙版「设置 → 兑换 VIP」使用。'],
      ['POST', '/api/tether/vip/redeem', '云端 · 鸿蒙端专属', 'v2 日志与鸿蒙端功能说明提到的兑换码开通接口。空 body → 400 {success:false,error:"empty"}；只带无效 code → 200 {success:false,error:"invalid"}；请求体至少需要 code，可附 deviceId。本移植已做进「设置 → 兑换 VIP」，但回归只用页面桩模拟成功，未提交任何真实兑换码。'],
      ['GET', '/api/tether/query', '云端 · 登录后', 'Bearer token 拉取云同步数据：{success, tools, customTemplates}；网页端只拿来做合并，不展示原始 JSON。'],
      ['POST', '/api/tether/sync', '云端 · 登录后', 'Bearer token 推送 {tools, customTemplates}。'],
      ['POST', '/api/tether/auth/register', '云端 · 账号', '注册：{email, password, mailCode}。'],
      ['POST', '/api/tether/auth/login', '云端 · 账号', '登录：{email, password, captchaId, captchaText}。'],
      ['GET', '/api/tether/auth/captcha', '云端 · 账号', '图形验证码（SVG / 题目）。'],
      ['POST', '/api/tether/auth/email-code', '云端 · 账号', '发送邮箱验证码：{email, captchaId, captchaText}。'],
      ['GET', '/api/tether/auth/me', '云端 · 账号', 'Bearer：返回 {success, email, linked}。'],
      ['GET', '/api/tether/auth/huawei/device', '云端 · 华为授权', '实测返回 {success:true,sid,userCode,verifyUrl,interval,expiresIn,scanExpiresIn}；verifyUrl 指向 oauth-login1.cloud.huawei.com/oauth2/v3/device?user_code=…，配合 /auth/huawei/device/poll?sid= 轮询，pending 时继续、成功返回 token。v4 已在「设置 → 华为账号登录」做成设备码授权页。'],
      ['GET', '/api/tether/auth/huawei/url', '云端 · 华为授权（未使用）', '返回华为 OAuth authorize 地址：client_id=6917611075001168390（与应用市场 appId 相同）、redirect_uri 指向 /api/tether/auth/huawei/callback、scope=openid profile email；网页端实际走设备码流程，未调用此接口。'],
      ['GET', '/doc', '设备 · 网页端未调用', 'opencode 自带的 OpenAPI 文档。读取后可看到全部接口：/agent、/project/current、/session、/session/{id}/todo、diff、share、unshare、summarize、fork 等（以实际版本为准）。'],
      ['GET', '/project/current', '设备 · 网页端未调用', '当前 opencode 项目（路径、名称等）。'],
      ['GET', '/agent', '设备 · 网页端未调用', '可用 Agent 列表。'],
      ['GET', '/session', '设备 · 网页端未调用', '列出电脑端全部会话（网页端只维护本地缓存的历史）。'],
      ['GET', '/session/{id}/todo', '设备 · 网页端未调用', '当前会话的 Todo 列表。'],
      ['GET', '/session/{id}/diff', '设备 · 网页端未调用', '当前会话对项目文件产生的 diff。'],
      ['POST', '/session/{id}/share', '设备 · 网页端未调用', '生成会话分享链接；/unshare 取消分享。'],
      ['POST', '/session/{id}/summarize', '设备 · 网页端未调用', '让模型总结当前会话（可能消耗额度）。']
    ];
    var notesBox = $('#labNotes', ov);
    if (notesBox) {
      notesBox.innerHTML = NOTES.map(function (n) {
        var cls = n[1].indexOf('/api/') === 0 || n[1].indexOf('/auth/') >= 0 ? '' : '';
        return '<div class="lab-note"><div class="lab-note-top"><span class="lab-m ' + n[0].toLowerCase() + '">' + n[0] + '</span><code>' + esc(n[1]) + '</code><span class="lab-tag' + (n[2].indexOf('未') >= 0 ? '' : ' warn') + '">' + esc(n[2]) + '</span></div><p>' + n[3] + '</p></div>';
      }).join('') +
      '<div class="lab-hint" style="padding:4px 2px 8px">以上仅来自官网公开页面、app.js / site.js / index.html / vip.html 与公开无鉴权接口的实际返回；未探测任何管理后台或需要越权的接口。</div>';
    }

    /* ---- 事件 ---- */
    $('#labClose', ov).addEventListener('click', closeLab);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeLab(); });
    $$('.lab-tab', ov).forEach(function (t) {
      t.addEventListener('click', function () { switchTab(t.getAttribute('data-lab-tab')); });
    });

    // 云端
    $('#labHealthRefresh', ov).addEventListener('click', loadHealth);
    $('#labStatusRefresh', ov).addEventListener('click', loadStatus);
    $('#labCfgFetch', ov).addEventListener('click', function () { loadConfig(false); });
    $('#labCfgApply', ov).addEventListener('click', function () { loadConfig(true); });
    $('#labModelSubmit', ov).addEventListener('click', submitModel);
    $('#labVipSubmit', ov).addEventListener('click', submitVip);
    var vipRedeemBtn = $('#labVipRedeemNow', ov);
    if (vipRedeemBtn) vipRedeemBtn.addEventListener('click', function () {
      if (typeof window.__tetherCloseLab === 'function') window.__tetherCloseLab();
      if (typeof window.__tetherOpenRedeem === 'function') window.__tetherOpenRedeem();
    });
    $('#labVipCopy', ov).addEventListener('click', function () {
      var code = $('#labVipCode', ov).textContent || '';
      if (!code) return;
      try { B.copy(code); } catch (e) {}
      var b = $('#labVipCopy', ov);
      b.textContent = '已复制 ✓';
      setTimeout(function () { b.textContent = '复制兑换码'; }, 1600);
    });
    $('#labCloudQuery', ov).addEventListener('click', queryCloudData);

    // 设备
    initQuickButtons();
    $('#labDevSave', ov).addEventListener('click', function () {
      var b = ($('#labDevBase', ov).value || '').trim();
      if (b) {
        if (/^[A-Za-z0-9]{4,10}$/.test(b)) b = CLOUD + '/nwct/opencode/' + b;
        else if (!/^https?:\/\//i.test(b)) b = 'http://' + b;
        b = b.replace(/\/+$/, '');
        P.probe.base = b;
      }
      var sid = ($('#labDevSid', ov).value || '').trim();
      if (sid) P.probe.sessionId = sid;
      fillDeviceInputs(false);
      toast('已更新实验室上下文');
    });
    $('#labDevExport', ov).addEventListener('click', exportSession);
    $('#labDocFetch', ov).addEventListener('click', fetchDoc);
    $('#labDocSearch', ov).addEventListener('input', function () { if (docLoaded) renderDocList(); });
    $('#labDocList', ov).addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-doc-idx]') : null;
      if (!b) return;
      var item = docEntries[Number(b.getAttribute('data-doc-idx'))];
      if (!item) return;
      if (item.method === 'GET') {
        if (item.path.indexOf('{id}') >= 0 && !getSessionId()) { toast('这个接口需要会话 ID，请先填写'); return; }
        doDeviceRequest('GET', item.path, null);
      } else {
        if (item.method === 'PATCH') {
          $('#labReqMethod', ov).value = 'POST';
          toast('原生 HTTP 不支持 PATCH，已用 POST 填入，请按需调整');
        } else {
          $('#labReqMethod', ov).value = item.method;
          toast('已填入自定义请求，可修改请求体后发送');
        }
        $('#labReqPath', ov).value = item.path;
        $('#labReqBody', ov).value = '{}';
        try { $('#labReqPath', ov).scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) {}
      }
    });
    $('#labReqSend', ov).addEventListener('click', function () {
      var method = $('#labReqMethod', ov).value;
      var path = ($('#labReqPath', ov).value || '').trim();
      var body = $('#labReqBody', ov).value || '';
      if (!path) { toast('请填写请求路径，例如 /session/{id}/todo'); return; }
      if (path.charAt(0) !== '/') path = '/' + path;
      if (method !== 'GET' && method !== 'HEAD' && body.trim() !== '') {
        if (parseJson(body) === null) { showResp({ status: 0, error: 'JSON 错误' }, '请求体不是合法 JSON，请检查引号与逗号。', method + ' ' + path, 0); return; }
      }
      doDeviceRequest(method, path, body);
    });
    $('#labRespCopy', ov).addEventListener('click', function () {
      if (!lastRespText) return;
      try { B.copy(lastRespText); } catch (e) {}
    });

    return ov;
  }

  function switchTab(name) {
    if (!lab) return;
    $$('.lab-tab', lab).forEach(function (t) { t.classList.toggle('on', t.getAttribute('data-lab-tab') === name); });
    var map = { cloud: 'labPaneCloud', device: 'labPaneDevice', notes: 'labPaneNotes' };
    Object.keys(map).forEach(function (k) {
      var p = document.getElementById(map[k]);
      if (p) p.hidden = (k !== name);
    });
    if (name === 'device') {
      initQuickButtons();
      fillDeviceInputs(true);
    }
    var body = $('.lab-body', lab);
    if (body) body.scrollTop = 0;
  }

  function refreshCloud() {
    loadHealth();
    loadConfig(false);
    queryCloudData();
  }

  function openLab(tab) {
    buildLab();
    lab.hidden = false;
    switchTab(tab || 'cloud');
    refreshCloud();
  }

  function closeLab() {
    if (lab) lab.hidden = true;
  }

  window.__tetherOpenLab = openLab;
  window.__tetherCloseLab = closeLab;

  /* ============================================================
     5. 入口与启动
     ============================================================ */
  function mountLabEntry() {
    var foot = $('.ds-side-foot');
    var acc = $('#accountBtn');
    if (foot && !$('#androidLabBtn')) {
      var b = document.createElement('button');
      b.id = 'androidLabBtn';
      b.type = 'button';
      b.className = 'android-lab-btn';
      b.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2v6.3L4.6 18a2 2 0 0 0 1.8 3h11.2a2 2 0 0 0 1.8-3L14 8.3V2"/><path d="M8.5 2h7"/><path d="M7 15h10"/></svg>' +
        '<span>实验室 · 隐藏 API</span><em>NEW</em>';
      b.addEventListener('click', function () {
        // 打开实验室前先关掉侧栏，避免两层遮罩叠在一起
        var mask = $('#sideMask');
        if (mask && !mask.hidden) mask.click();
        openLab('cloud');
      });
      if (acc && acc.parentNode === foot) foot.insertBefore(b, acc);
      else foot.appendChild(b);
    }
  }

  window.__tetherInitLab = function () {
    mountLabEntry();
    buildLab();
    // 启动时静默拉一次远端配置并应用（失败不影响正常使用）
    loadConfig(true, true).catch(function () {});
    // 输入框组件会在 welcome / thread 之间移动，定时兜底补上远端 placeholder
    setInterval(function () {
      var ta = $('#promptIn');
      if (ta && lastChat && typeof lastChat.placeholder === 'string' && lastChat.placeholder && ta.placeholder !== lastChat.placeholder) {
        ta.placeholder = lastChat.placeholder;
      }
    }, 800);
  };
})();