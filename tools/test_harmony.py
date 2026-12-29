#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
v3 鸿蒙功能层回归（harmony.js / harmony.css）：
  1. 首页工具卡片（默认 OpenCode / deveco-code）+ 在线探测
  2. 编辑工具（显示名称、地址、认证信息眼睛显隐、HTTP / WebSocket、图标）
  3. 设置（主题、沉浸光感、非局域网、后台运行调用原生桥、性能）
  4. 穿透地址管理（免费 2 条上限 → 提示开 Pro）
  5. 兑换 VIP（空码 / 无效码 / 成功，POST /api/tether/vip/redeem，body 含 code+deviceId）
  6. PRO 后穿透地址不限条数 + 徽章
  7. 工具卡片连接假 opencode：认证头注入、对话顶栏、工具耗时、表格、搜索
  8. 返回键：对话 → 首页 → 对话；编辑当前工具回填；新增/删除工具
用假 opencode:4097 + 页面内 TetherAndroid 桩运行。
"""
import subprocess, time, json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, 'app/src/main/assets/www')
SHOTS = os.path.join(ROOT, 'screenshots')
CHROME = os.environ.get('CHROMIUM_PATH', '/usr/local/bin/chromium')
PORT = 8766
SESS_ID = 'ses_h1'
AUTH_SEEN = set()
POSTED = {'ok': False}
CREATED = {'n': 0}

class FakeOpencode(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-API-Key')
    def _send(self, obj, code=200, ctype='application/json'):
        if isinstance(obj, (dict, list)):
            b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        else:
            b = str(obj).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self._cors()
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)
    def _record_auth(self):
        a = self.headers.get('Authorization')
        if a: AUTH_SEEN.add(a)
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.send_header('Content-Length', '0'); self.end_headers()
    def do_GET(self):
        self._record_auth()
        p = self.path.split('?')[0]
        if p == '/':
            return self._send('<html><body>opencode test</body></html>', 200, 'text/html')
        if p.startswith('/session/') and p.endswith('/message'):
            sid = p.split('/')[2]
            if sid != SESS_ID or not POSTED['ok']:
                return self._send([])
            return self._send([
                {'id': 'm_user1', 'role': 'user', 'time': {'start': 1, 'end': 1},
                 'parts': [{'type': 'text', 'text': '给我结果表格'}]},
                {'id': 'm_asst1', 'role': 'assistant', 'time': {'start': 2, 'end': 3},
                 'parts': [
                     {'type': 'reasoning', 'text': '先读取文件，再整理表格。', 'time': {'start': 1000, 'end': 2300}},
                     {'type': 'tool', 'tool': 'read',
                      'state': {'status': 'completed', 'input': {'filePath': 'src/app.ts'}, 'time': {'start': 1000, 'end': 1236}},
                      'input': {'filePath': 'src/app.ts'}},
                     {'type': 'text', 'text': '结果如下：\n\n| 文件 | 状态 | 耗时 |\n| --- | --- | --- |\n| src/app.ts | 通过 | 236ms |\n| src/main.ts | 通过 | 12ms |'}
                 ]}
            ])
        return self._send({'error': 'not found'}, 404)
    def do_POST(self):
        self._record_auth()
        n = int(self.headers.get('Content-Length', '0') or 0)
        raw = self.rfile.read(n) if n else b''
        try: body = json.loads(raw or b'{}')
        except Exception: body = {}
        p = self.path.split('?')[0]
        if p == '/api/session':
            CREATED['n'] += 1
            sid = SESS_ID if CREATED['n'] == 1 else 'ses_h%d' % (CREATED['n'])
            return self._send({'data': {'id': sid}})
        if p == '/session':
            CREATED['n'] += 1
            sid = SESS_ID if CREATED['n'] == 1 else 'ses_h%d' % (CREATED['n'])
            return self._send({'id': sid})
        if p.startswith('/session/') and p.endswith('/prompt_async'):
            POSTED['ok'] = True
            return self._send({'ok': True})
        if p == '/session/' + SESS_ID + '/message':
            POSTED['ok'] = True
            return self._send({'ok': True})
        return self._send({'error': 'not found'}, 404)

srv_oc = ThreadingHTTPServer(('127.0.0.1', 4097), FakeOpencode)
threading.Thread(target=srv_oc.serve_forever, daemon=True).start()
srv_web = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=WWW,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)

INIT = r"""
window.__calls=[]; window.__httpLog=[]; window.__bgCalls=[]; window.__openUrls=[];
window.__reply=(id,status,body)=>{
  var raw = typeof body === 'string' ? body : JSON.stringify(body);
  setTimeout(function(){
    window.__tetherAndroidHttpResult(id, JSON.stringify({ok:status>=200&&status<400,status:status,statusText:'OK',headers:{},ms:11,body:raw}));
  }, 40);
};
window.TetherAndroid={
 isAndroid:()=>true,
 getVersion:()=> '1.6.4-android.4',
 getDeviceInfo:()=> JSON.stringify({model:'Test Phone', android:'14', sdk:34}),
 setBackgroundRun:(on)=>{ window.__bgCalls.push(!!on); window.__calls.push('bg:'+!!on); },
 startLanScan:()=>{ setTimeout(function(){ window.__tetherAndroidLan({hosts:[{host:'192.168.1.23',ports:[4096]}]}); }, 90); },
 startVoiceInput:()=>{}, stopVoiceInput:()=>{},
 notify:(t,b)=>{ window.__calls.push('notify:'+t); },
 vibrate:()=>{ window.__calls.push('vibrate'); },
 copy:(t)=>{ window.__calls.push('copy:'+t); },
 toast:(t)=>{ window.__calls.push('toast:'+t); },
 setWorking:(on)=>{ window.__calls.push('working:'+on); },
 saveTextFile:()=>{ window.__calls.push('save'); },
 pickFile:()=>{ window.__calls.push('pick'); },
 openUrl:(u)=>{ window.__openUrls.push(u); window.__calls.push('open:'+u); },
 httpRequest:(id,method,url,headersJson,body)=>{
   var headers={}; try{ headers=JSON.parse(headersJson||'{}'); }catch(e){}
   window.__httpLog.push({method:method,url:url,headers:headers,body:body});
   if(url.indexOf('https://tetherai.top/api/tether/auth/huawei/device/poll')>=0){
     window.__hwPoll = (window.__hwPoll || 0) + 1;
     if(window.__hwPoll < 2) return window.__reply(id,200,{success:false,pending:true});
     return window.__reply(id,200,{success:true,token:'hw-token-123',email:'user@huawei.local'});
   }
   if(url.indexOf('https://tetherai.top/api/tether/auth/huawei/device')>=0){
     return window.__reply(id,200,{success:true,sid:'hw-sid-1',userCode:'E28YQPZ3',verifyUrl:'https://oauth-login1.cloud.huawei.com/oauth2/v3/device?user_code=E28YQPZ3',interval:2,expiresIn:1800,scanExpiresIn:120});
   }
   if(url.indexOf('https://tetherai.top/api/tether/status')>=0){
     return window.__reply(id,200,{success:false,count:0});
   }
   if(url.indexOf('https://tetherai.top/api/tether/vip/redeem')>=0){
     var b={}; try{ b=JSON.parse(body||'{}'); }catch(e){}
     if(!b.code) return window.__reply(id,400,{success:false,error:'empty'});
     if(b.code==='TETHER-VIP-8888') return window.__reply(id,200,{success:true,plan:'pro',permanent:true,sync:true});
     return window.__reply(id,200,{success:false,error:'invalid'});
   }
   if(url.indexOf('https://tetherai.top/api/tether/vip/apply')>=0){
     var b2={}; try{ b2=JSON.parse(body||'{}'); }catch(e){}
     if(!b2.name) return window.__reply(id,400,{success:false,error:'name_invalid'});
     if(!b2.contact) return window.__reply(id,400,{success:false,error:'contact_invalid'});
     return window.__reply(id,200,{success:true,code:'TETHER-VIP-8888'});
   }
   if(url.indexOf('https://tetherai.top/api/tether/health')>=0){
     return window.__reply(id,200,{ok:true,uptime:1000,users:37,total:48,vipCodes:8,vipUsed:4,vipToday:1});
   }
   if(url.indexOf('https://tetherai.top/api/app/config')>=0){
     return window.__reply(id,200,{config:{version:'1.6.3',toolCards:[],chat:{welcome:'',presets:[],placeholder:''}}});
   }
   if(url.indexOf('/api/tether/query')>=0){
     return window.__reply(id,200,{success:true,tools:[],customTemplates:[]});
   }
   fetch(url,{method:method,headers:headers,body:(method==='GET'||method==='HEAD')?undefined:body})
     .then(function(r){ return r.text().then(function(t){ window.__tetherAndroidHttpResult(id, JSON.stringify({ok:r.ok,status:r.status,statusText:r.statusText,body:t,ms:6})); }); })
     .catch(function(e){ window.__tetherAndroidHttpResult(id, JSON.stringify({ok:false,status:0,error:String(e),body:'',ms:1})); });
 }
};
"""

errors = []
results = {}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='zh-CN')
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('pageerror:' + str(e)))
        page.add_init_script(INIT)
        page.goto(f'http://127.0.0.1:{PORT}/index.html', wait_until='domcontentloaded')
        page.wait_for_selector('#hmShell', timeout=5000)
        page.wait_for_timeout(1200)

        # 1) 首页
        results['home_visible'] = page.is_visible('#hmShell')
        results['home_tools'] = page.locator('.hm-tool-card').count()
        results['home_names'] = page.locator('.hm-tool-card b').all_inner_texts()
        results['home_title'] = page.inner_text('.hm-head-brand').replace('\n', ' ')
        page.screenshot(path=os.path.join(SHOTS, '16-harmony-home.png'))

        # 2) 编辑工具
        page.click('[data-act="edit-tool"][data-id="hm_deveco"]')
        page.wait_for_timeout(250)
        results['edit_title'] = page.inner_text('.hm-head-title')
        page.fill('#hmEditName', 'deveco-code')
        page.fill('#hmEditDisplay', 'Harmony 电脑')
        page.fill('#hmEditAddr', '127.0.0.1:4097')
        page.fill('#hmEditAuth', 'sk-harmony-123')
        results['auth_type_before'] = page.get_attribute('#hmEditAuth', 'type')
        page.click('[data-act="toggle-auth-eye"]')
        results['auth_type_after'] = page.get_attribute('#hmEditAuth', 'type')
        page.click('[data-act="edit-icon"][data-val="harmony"]')
        page.fill('#hmEditDesc', 'HarmonyOS 的 CLI 编程工具')
        # 先切 WebSocket 看提示与选中态，再切回 HTTP
        page.click('[data-act="edit-mode"][data-val="WebSocket"]')
        results['ws_on'] = page.locator('#hmEditMode button.on').inner_text()
        results['ws_hint'] = 'WebSocket' in page.inner_text('#hmEditModeHint')
        page.click('[data-act="edit-mode"][data-val="HTTP"]')
        results['http_on'] = page.locator('#hmEditMode button.on').inner_text()
        page.screenshot(path=os.path.join(SHOTS, '17-harmony-edit.png'))
        page.click('[data-act="save-tool"]')
        page.wait_for_timeout(300)
        results['home_after_save'] = page.inner_text('.hm-tool-list').replace('\n', ' / ')[:120]
        saved_tool = page.evaluate("JSON.parse(localStorage.getItem('tether-web-tools')).find(t=>t.id==='hm_deveco')")
        results['saved_tool'] = {k: saved_tool.get(k) for k in ('toolName', 'displayName', 'address', 'authToken', 'connectionMode', 'description')}
        try:
            page.wait_for_function("document.querySelector('.hm-status[data-status-id=\"hm_deveco\"]').textContent==='在线'", timeout=4000)
            results['probe_status'] = page.inner_text('.hm-status[data-status-id="hm_deveco"]')
        except Exception:
            results['probe_status'] = page.inner_text('.hm-status[data-status-id="hm_deveco"]')

        # 2b) 新增 + 删除工具
        page.click('[data-act="new-tool"]')
        page.wait_for_timeout(200)
        page.fill('#hmEditName', 'temp-tool')
        page.fill('#hmEditAddr', '192.168.1.50:4096')
        page.click('[data-act="save-tool"]')
        page.wait_for_timeout(250)
        results['after_add_count'] = page.locator('.hm-tool-card').count()
        temp_id = page.evaluate("JSON.parse(localStorage.getItem('tether-web-tools')).find(t=>t.toolName==='temp-tool').id")
        page.evaluate(f"document.querySelector('[data-act=\"edit-tool\"][data-id=\"{temp_id}\"]').click()")
        page.wait_for_timeout(150)
        page.click('#hmEditDelete')
        page.wait_for_timeout(120)
        results['delete_confirm_text'] = page.inner_text('#hmEditDelete')
        page.click('#hmEditDelete')
        page.wait_for_timeout(200)
        results['after_delete_count'] = page.locator('.hm-tool-card').count()

        # 3) 局域网发现
        page.click('[data-act="lan-discover"]')
        page.wait_for_timeout(350)
        results['lan_result'] = page.inner_text('#hmLanBox').replace('\n', ' / ')
        results['lan_item_addr'] = page.get_attribute('.hm-lan-item[data-addr]', 'data-addr')

        # 4) 设置
        page.click('[data-act="open-settings"]')
        page.wait_for_timeout(250)
        results['settings_version'] = '1.6.4-android.4' in page.inner_text('.hm-settings')
        results['bg_on_default'] = page.locator('[data-act="toggle-setting"][data-key="backgroundRun"]').get_attribute('aria-checked')
        page.click('[data-act="set-theme"][data-val="dark"]')
        page.wait_for_timeout(200)
        results['theme_dark'] = page.evaluate("document.documentElement.getAttribute('data-hm-theme')")
        page.click('[data-act="toggle-setting"][data-key="backgroundRun"]')
        page.wait_for_timeout(120)
        bg_off = page.evaluate("window.__bgCalls.slice()")
        page.click('[data-act="toggle-setting"][data-key="backgroundRun"]')
        page.wait_for_timeout(120)
        bg_on = page.evaluate("window.__bgCalls.slice()")
        results['bg_calls'] = [bg_off[-1] if bg_off else None, bg_on[-1] if bg_on else None]
        page.click('[data-act="toggle-setting"][data-key="nonLan"]')
        page.wait_for_timeout(150)
        results['nonlan_tip'] = 'Tailscale' in page.inner_text('.hm-settings')
        page.click('[data-act="toggle-setting"][data-key="immersive"]')
        page.wait_for_timeout(100)
        results['immersive_off'] = page.evaluate("document.body.classList.contains('hm-immersive')")
        page.click('[data-act="toggle-setting"][data-key="immersive"]')
        page.wait_for_timeout(100)
        results['immersive_on'] = page.evaluate("document.body.classList.contains('hm-immersive')")
        page.click('[data-act="set-perf"][data-val="saver"]')
        page.wait_for_timeout(120)
        results['saver_on'] = page.evaluate("document.body.classList.contains('hm-saver')")
        page.click('[data-act="set-perf"][data-val="smooth"]')
        page.wait_for_timeout(120)
        page.screenshot(path=os.path.join(SHOTS, '18-harmony-settings-dark.png'))
        page.click('[data-act="set-theme"][data-val="light"]')
        page.wait_for_timeout(150)

        # 4b) 华为账号设备码登录
        results['hw_row_visible'] = page.locator('[data-act="open-huawei"]').count() >= 1
        page.click('[data-act="open-huawei"]')
        page.wait_for_timeout(200)
        results['hw_title'] = page.inner_text('.hm-head-title')
        page.click('#hwStartBtn')
        page.wait_for_function("document.getElementById('hwUserCode') && document.getElementById('hwUserCode').textContent.indexOf('E28Y')>=0", timeout=3000)
        results['hw_code'] = page.inner_text('#hwUserCode')
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(SHOTS, '24-harmony-huawei-code.png'))
        page.click('[data-act="hw-copy"]')
        page.wait_for_timeout(120)
        results['hw_copy'] = page.evaluate("window.__calls.filter(x=>x.indexOf('copy:')===0).slice(-1)[0] || ''")
        page.click('[data-act="hw-open"]')
        page.wait_for_timeout(120)
        results['hw_open'] = page.evaluate("window.__openUrls.slice(-1)[0] || ''")
        page.wait_for_function("localStorage.getItem('tether-web-token') && JSON.parse(localStorage.getItem('tether-web-token')).token==='hw-token-123'", timeout=7000)
        page.wait_for_timeout(250)
        results['hw_logged_text'] = page.inner_text('.hm-settings')
        results['hw_poll_count'] = page.evaluate('window.__hwPoll || 0')
        results['hw_token'] = page.evaluate("JSON.parse(localStorage.getItem('tether-web-token'))")
        page.screenshot(path=os.path.join(SHOTS, '24b-harmony-huawei-login.png'))
        page.click('[data-act="hw-logout"]')
        page.wait_for_timeout(220)
        results['hw_after_logout'] = page.evaluate("localStorage.getItem('tether-web-token')") is None
        results['hw_start_back'] = page.locator('#hwStartBtn').count() == 1
        page.click('[data-act="nav-back"]')  # 回设置
        page.wait_for_timeout(200)

        # 5) 穿透地址管理（免费 2 条上限）
        page.click('[data-act="open-tunnels"]')
        page.wait_for_timeout(200)
        results['tunnels_empty'] = page.is_visible('.hm-empty')
        page.click('[data-act="tunnel-add"]')
        page.wait_for_timeout(150)
        page.fill('#hmTunnelName', '家里电脑 · Cloudflare')
        page.fill('#hmTunnelUrl', 'https://home.trycloudflare.com')
        page.click('[data-act="tunnel-save"]')
        page.wait_for_timeout(200)
        page.click('[data-act="tunnel-add"]')
        page.wait_for_timeout(150)
        page.fill('#hmTunnelName', '公司 frp')
        page.fill('#hmTunnelUrl', 'https://frp.example.com:7000')
        page.click('[data-act="tunnel-save"]')
        page.wait_for_timeout(200)
        results['tunnels_count_free'] = page.locator('.hm-tunnel-card').count()
        results['free_limit_card'] = '免费版最多保存 2 条' in page.inner_text('.hm-tunnels')
        results['add_btn_hidden_at_limit'] = page.locator('[data-act="tunnel-add"]').count() == 0
        page.screenshot(path=os.path.join(SHOTS, '20-harmony-tunnels-free.png'))

        # 6) 兑换 VIP
        page.click('[data-act="nav-back"]')  # 回设置
        page.wait_for_timeout(200)
        page.click('.hm-row-click[data-act="open-redeem"]')
        page.wait_for_timeout(250)
        results['redeem_title'] = page.inner_text('.hm-head-title')
        page.wait_for_function("document.getElementById('hmRedeemStock') && document.getElementById('hmRedeemStock').textContent.indexOf('兑换码 8')>=0", timeout=3000)
        results['redeem_stock'] = page.inner_text('#hmRedeemStock')
        page.click('#hmRedeemBtn')
        page.wait_for_timeout(150)
        results['redeem_empty'] = page.inner_text('#hmRedeemMsg')
        page.fill('#hmRedeemCode', 'WRONG-CODE')
        page.click('#hmRedeemBtn')
        page.wait_for_timeout(300)
        results['redeem_invalid'] = page.inner_text('#hmRedeemMsg')
        page.fill('#hmRedeemCode', 'TETHER-VIP-8888')
        page.screenshot(path=os.path.join(SHOTS, '19-harmony-redeem-before.png'))
        page.click('#hmRedeemBtn')
        page.wait_for_timeout(400)
        results['redeem_ok'] = page.inner_text('#hmRedeemMsg')
        results['vip_state_text'] = page.inner_text('#hmVipState')
        vip_store = page.evaluate("JSON.parse(localStorage.getItem('hm-vip'))")
        results['vip_store'] = {k: vip_store.get(k) for k in ('active', 'plan', 'permanent', 'sync', 'codeTail')}
        results['pro_badges_visible'] = page.locator('.hm-pro-badge:not([hidden])').count()
        redeem_reqs = [(x['method'], x['url'], x['body']) for x in page.evaluate("window.__httpLog") if 'vip/redeem' in x['url']]
        results['redeem_req_count'] = len(redeem_reqs)
        results['redeem_req_body'] = json.loads(redeem_reqs[-1][2]) if redeem_reqs else {}
        page.wait_for_timeout(2600)  # 等底部 toast 收起再截图
        page.screenshot(path=os.path.join(SHOTS, '19-harmony-redeem.png'))

        # 6b) PRO 后穿透地址不限条数
        page.click('[data-act="nav-back"]')  # 回设置
        page.wait_for_timeout(180)
        page.click('.hm-row-click[data-act="open-tunnels"]')
        page.wait_for_timeout(220)
        results['pro_tunnels_hint'] = 'PRO 会员不限条数' in page.inner_text('.hm-tunnels')
        results['limit_card_gone'] = page.locator('.hm-limit-card').count() == 0
        page.click('[data-act="tunnel-add"]')
        page.wait_for_timeout(150)
        page.fill('#hmTunnelName', '第三条 · ngrok')
        page.fill('#hmTunnelUrl', 'https://demo.ngrok.app')
        page.click('[data-act="tunnel-save"]')
        page.wait_for_timeout(220)
        results['tunnels_count_pro'] = page.locator('.hm-tunnel-card').count()
        # 教程按钮打开外部链接
        url_before = len(page.evaluate("window.__openUrls"))
        page.locator('[data-act="open-tutorial"]').first.click()
        page.wait_for_timeout(120)
        opened = page.evaluate("window.__openUrls")
        results['tutorial_opened'] = opened[-1] if len(opened) > url_before else ''
        page.screenshot(path=os.path.join(SHOTS, '20-harmony-tunnels-pro.png'))

        # 7) 点卡片连接假 opencode
        page.click('[data-act="nav-back"]')  # 回设置
        page.wait_for_timeout(150)
        page.click('[data-act="nav-back"]')  # 回首页
        page.wait_for_timeout(2600)  # 等 toast 收起，截图更干净
        page.screenshot(path=os.path.join(SHOTS, '16b-harmony-home-pro.png'))
        page.click('.hm-tool-card[data-id="hm_deveco"]')
        try:
            page.wait_for_selector('#welcome:not([hidden])', timeout=8000)
        except Exception:
            print('DEBUG connect:', json.dumps(page.evaluate("({shellHidden:document.getElementById('hmShell').hidden, addr:document.getElementById('addrIn').value, hint:(document.getElementById('connHint')||{}).textContent, probe:window.__tetherProbe, hintClass:(document.getElementById('connHint')||{}).className})"), ensure_ascii=False))
            print('DEBUG httpLog:', page.evaluate('window.__httpLog'))
            print('DEBUG calls:', page.evaluate('window.__calls'))
            page.screenshot(path='/tmp/harmony-debug.png')
            raise
        page.wait_for_timeout(700)
        results['shell_hidden_after_connect'] = page.evaluate("document.getElementById('hmShell').hidden")
        results['chatbar_visible'] = page.is_visible('#hmChatBar')
        results['chat_title'] = page.inner_text('#hmChatTitle')
        results['topbar_hidden_when_chatting'] = not page.is_visible('.ds-top')
        results['probe_base'] = page.evaluate("window.__tetherProbe.base")
        results['auth_seen'] = sorted(AUTH_SEEN)
        results['chatbar_pro_visible'] = page.locator('#hmChatBar .hm-pro-badge:not([hidden])').count()
        page.screenshot(path=os.path.join(SHOTS, '21-harmony-welcome.png'))

        # 8) 发送消息 → 表格 + 工具耗时
        page.fill('#promptIn', '给我结果表格')
        page.click('#sendBtn')
        try:
            page.wait_for_selector('.hm-table', timeout=9000)
        except Exception:
            pass
        page.wait_for_timeout(500)
        results['table_count'] = page.locator('.hm-table').count()
        results['table_text'] = page.inner_text('.hm-table').replace('\n', ' / ') if page.locator('.hm-table').count() else ''
        results['tool_duration'] = page.inner_text('.hm-t-dur') if page.locator('.hm-t-dur').count() else ''
        results['tool_state'] = page.inner_text('.tool-line .t-state') if page.locator('.tool-line .t-state').count() else ''
        results['reasoning_summary'] = page.inner_text('.think summary') if page.locator('.think summary').count() else ''
        page.screenshot(path=os.path.join(SHOTS, '22-harmony-chat-table.png'))

        # 9) 搜索
        page.click('#hmChatBar [data-act="chat-search"]')
        page.wait_for_timeout(150)
        page.fill('#hmSearchIn', '结果')
        page.wait_for_timeout(200)
        results['search_items'] = page.locator('.hm-search-item').count()
        results['search_has_mark'] = page.locator('.hm-search-item mark').count() > 0
        page.screenshot(path=os.path.join(SHOTS, '23-harmony-search.png'))
        page.locator('.hm-search-item').first.click()
        page.wait_for_timeout(150)
        results['search_closed'] = page.evaluate("document.getElementById('hmSearch').hidden")

        # 10) 返回键链路：对话 → 首页 → 对话
        results['back1'] = page.evaluate("window.__tetherAndroidBack()")
        page.wait_for_timeout(200)
        results['shell_after_back1'] = page.is_visible('#hmShell')
        results['back2'] = page.evaluate("window.__tetherAndroidBack()")
        page.wait_for_timeout(200)
        results['shell_after_back2_hidden'] = page.evaluate("document.getElementById('hmShell').hidden")
        results['chatbar_after_back2'] = page.is_visible('#hmChatBar')

        # 11) 对话顶栏“编辑当前工具”回填
        page.click('#hmChatBar [data-act="chat-edit"]')
        page.wait_for_timeout(220)
        results['edit_current_name'] = page.input_value('#hmEditName')
        results['edit_current_addr'] = page.input_value('#hmEditAddr')
        results['edit_current_auth'] = page.input_value('#hmEditAuth')
        page.click('[data-act="nav-back"]')
        page.wait_for_timeout(220)
        results['back_from_edit_to_chat'] = page.evaluate("document.getElementById('hmShell').hidden") and page.is_visible('#hmChatBar')

        # 12) 新建会话按钮（顶栏清空）
        page.click('#hmChatBar [data-act="chat-clear"]')
        page.wait_for_timeout(400)
        results['after_new_session_welcome'] = page.is_visible('#welcome')

        b.close()
finally:
    srv_oc.shutdown()
    srv_web.terminate()

print(json.dumps(results, ensure_ascii=False, indent=2))
print('errors:', errors)

ok = True
checks = {
    'home_visible': results.get('home_visible') is True,
    'home_tools': results.get('home_tools') == 2,
    'saved_tool': results.get('saved_tool', {}).get('displayName') == 'Harmony 电脑' and results.get('saved_tool', {}).get('authToken') == 'sk-harmony-123' and results.get('saved_tool', {}).get('connectionMode') == 'HTTP',
    'auth_eye': results.get('auth_type_before') == 'password' and results.get('auth_type_after') == 'text',
    'probe_status': results.get('probe_status') == '在线',
    'add_del': results.get('after_add_count') == 3 and results.get('after_delete_count') == 2,
    'lan': '192.168.1.23:4096' in results.get('lan_result', '') and results.get('lan_item_addr') == '192.168.1.23:4096',
    'settings': results.get('settings_version') is True and results.get('theme_dark') == 'dark' and results.get('bg_calls') == [False, True] and results.get('nonlan_tip') is True and results.get('immersive_off') is False and results.get('immersive_on') is True and results.get('saver_on') is True,
    'huawei_login': results.get('hw_title') == '华为账号' and 'E28Y-QPZ3' == results.get('hw_code') and results.get('hw_copy') == 'copy:E28YQPZ3' and 'oauth-login1.cloud.huawei.com' in results.get('hw_open','') and results.get('hw_token',{}).get('token') == 'hw-token-123' and results.get('hw_token',{}).get('huawei') is True and '华为账号' in results.get('hw_logged_text','') and results.get('hw_poll_count',0) >= 2 and results.get('hw_after_logout') is True and results.get('hw_start_back') is True,
    'redeem_stock': '兑换码 8' in results.get('redeem_stock','') and '已使用 4' in results.get('redeem_stock','') and '今日领取 1' in results.get('redeem_stock',''),
    'tunnels_free': results.get('tunnels_count_free') == 2 and results.get('free_limit_card') is True and results.get('add_btn_hidden_at_limit') is True,
    'redeem': results.get('redeem_empty') == '请输入兑换码' and '兑换码无效' in results.get('redeem_invalid', '') and '兑换成功' in results.get('redeem_ok', '') and results.get('vip_store', {}).get('active') is True and results.get('pro_badges_visible', 0) >= 1,
    'redeem_body': results.get('redeem_req_body', {}).get('code') == 'TETHER-VIP-8888' and str(results.get('redeem_req_body', {}).get('deviceId', '')).startswith('and-'),
    'tunnels_pro': results.get('pro_tunnels_hint') is True and results.get('limit_card_gone') is True and results.get('tunnels_count_pro') == 3,
    'chat': results.get('shell_hidden_after_connect') is True and results.get('chatbar_visible') is True and results.get('chat_title') == 'Harmony 电脑' and results.get('probe_base') == 'http://127.0.0.1:4097',
    'auth_header': any('sk-harmony-123' in a and a.startswith('Bearer ') for a in results.get('auth_seen', [])),
    'table': results.get('table_count', 0) >= 1 and 'src/app.ts' in results.get('table_text', '') and '236ms' in results.get('table_text', ''),
    'tool_duration': results.get('tool_duration') == '236ms' and results.get('tool_state') == '完成',
    'search': results.get('search_items', 0) >= 1 and results.get('search_has_mark') is True and results.get('search_closed') is True,
    'back': results.get('back1') is True and results.get('shell_after_back1') is True and results.get('back2') is True and results.get('shell_after_back2_hidden') is True and results.get('chatbar_after_back2') is True,
    'edit_current': results.get('edit_current_name') == 'deveco-code' and results.get('edit_current_addr') == '127.0.0.1:4097' and results.get('edit_current_auth') == 'sk-harmony-123',
    'back_from_edit_to_chat': results.get('back_from_edit_to_chat') is True,
    'new_session': results.get('after_new_session_welcome') is True,
    'no_pageerror': len(errors) == 0,
}
print('CHECKS:', json.dumps(checks, ensure_ascii=False))
for k, v in checks.items():
    if not v:
        ok = False
        print('FAILED:', k)
print('RESULT:', 'PASS' if ok else 'FAIL')
sys.exit(0 if ok else 1)