#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
实验室（Lab）回归：
  - 远端配置下发（toolCards / chat.presets / placeholder / 更新提示）
  - 云端隐藏接口（health / app config / model apply / vip apply / query）
  - 设备高级 API（/doc 自动发现、快捷探测、自定义请求、导出会话）
  - 接口清单
用假 opencode:4096 + 页面内 httpRequest 桩（模拟原生 HttpURLConnection）运行。
"""
import subprocess, time, json, os, sys, threading, re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, 'app/src/main/assets/www')
SHOTS = os.path.join(ROOT, 'screenshots')
CHROME = os.environ.get('CHROMIUM_PATH', '/usr/local/bin/chromium')

LOG = []
SESS_ID = 'ses_lab01'

class FakeOpencode(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type,Authorization')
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
    def do_OPTIONS(self):
        LOG.append(('OPTIONS', self.path)); self.send_response(204); self._cors(); self.send_header('Content-Length', '0'); self.end_headers()
    def do_GET(self):
        LOG.append(('GET', self.path))
        p = self.path.split('?')[0]
        if p == '/':
            return self._send('<html><body>opencode</body></html>', 200, 'text/html')
        if p == '/doc':
            return self._send({
                'openapi': '3.1.0',
                'info': {'title': 'opencode', 'version': 'test'},
                'paths': {
                    '/agent': {'get': {'summary': 'List agents'}},
                    '/project/current': {'get': {'summary': 'Current project'}},
                    '/config': {'get': {'summary': 'Get config'}},
                    '/session': {'get': {'summary': 'List sessions'}},
                    '/session/{id}': {'get': {'summary': 'Get session'}},
                    '/session/{id}/todo': {'get': {'summary': 'Session todo list'}},
                    '/session/{id}/diff': {'get': {'summary': 'Session diff'}},
                    '/session/{id}/share': {'post': {'summary': 'Share session'}},
                    '/session/{id}/unshare': {'post': {'summary': 'Unshare session'}},
                    '/session/{id}/summarize': {'post': {'summary': 'Summarize session'}},
                }
            })
        if p == '/openapi.json':
            return self._send({'error': 'not found'}, 404)
        if p == '/project/current':
            return self._send({'id': 'prj_lab', 'worktree': '/home/dev/demo-project', 'name': 'demo-project'})
        if p == '/agent':
            return self._send([{'name': 'build', 'description': '代码构建 Agent'}, {'name': 'plan', 'description': '规划 Agent'}])
        if p == '/config':
            return self._send({'model': 'test-model', 'apiKey': 'sk-1234567890abcdef', 'theme': 'light'})
        if p == '/session':
            return self._send([{'id': SESS_ID, 'title': '实验室测试会话'}])
        if p == '/session/' + SESS_ID:
            return self._send({'id': SESS_ID, 'title': '实验室测试会话', 'time': {'created': 1, 'updated': 2}})
        if p == '/session/' + SESS_ID + '/message':
            return self._send([])
        if p == '/session/' + SESS_ID + '/todo':
            return self._send([{'id': 't1', 'content': '补单元测试', 'status': 'pending'}])
        if p == '/session/' + SESS_ID + '/diff':
            return self._send([{'file': 'src/main.ts', 'additions': 12, 'deletions': 3}])
        return self._send({'error': 'not found'}, 404)
    def do_POST(self):
        n = int(self.headers.get('Content-Length', '0') or 0)
        raw = self.rfile.read(n) if n else b''
        try: body = json.loads(raw or b'{}')
        except Exception: body = {}
        LOG.append(('POST', self.path, body))
        p = self.path.split('?')[0]
        if p in ('/api/session', '/session'):
            return self._send({'data': {'id': SESS_ID}} if p == '/api/session' else {'id': SESS_ID})
        if p == '/session/' + SESS_ID + '/prompt_async':
            return self._send({'ok': True})
        if p == '/session/' + SESS_ID + '/abort':
            return self._send({'ok': True})
        if p == '/session/' + SESS_ID + '/share':
            return self._send({'share': {'url': 'https://opencode.ai/s/abc123'}})
        if p == '/session/' + SESS_ID + '/unshare':
            return self._send({'ok': True})
        if p == '/session/' + SESS_ID + '/summarize':
            return self._send({'ok': True, 'summary': '这是会话摘要'})
        return self._send({'error': 'not found'}, 404)

srv_oc = ThreadingHTTPServer(('127.0.0.1', 4096), FakeOpencode)
threading.Thread(target=srv_oc.serve_forever, daemon=True).start()
srv_web = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--bind', '127.0.0.1'], cwd=WWW,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)

MOCK_CONFIG = {
    'config': {
        'version': '1.6.5', 'minVersion': '', 'forceUpdate': False,
        'updateMessage': '新增云端推荐工具卡；修复若干问题', 'updateUrl': 'https://www.tetherai.top/',
        'maintenanceMode': False, 'maintenanceMessage': '',
        'toolCards': [{'name': '公司电脑 · OpenCode', 'desc': '192.168.1.88:4096', 'addr': '192.168.1.88:4096', 'tag': '推荐'}],
        'texts': {'addrPlaceholder': '输入电脑 IP:4096 或 6 位隧道码（云端文案）'},
        'chat': {
            'welcome': '你好，这是云端下发的欢迎语。',
            'presets': ['帮我审查当前改动', {'title': '补测试', 'prompt': '给这个项目补单元测试'}],
            'placeholder': '今天想让 AI 做什么？'
        }
    }
}

INIT = r"""
window.__calls=[];
window.__httpLog=[];
function __mockRes(id, obj){
  setTimeout(function(){
    window.__tetherAndroidHttpResult(id, JSON.stringify(Object.assign({ok:true,status:200,statusText:'OK',headers:{},ms:9,body:typeof obj==='string'?obj:JSON.stringify(obj)}, obj&&obj.__raw?{body:obj.__raw}:{})));
  }, 40);
}
window.__reply=(id,status,body,statusText)=>{
  var raw = typeof body === 'string' ? body : JSON.stringify(body);
  setTimeout(function(){
    window.__tetherAndroidHttpResult(id, JSON.stringify({ok:status>=200&&status<400,status:status,statusText:statusText||'OK',headers:{},ms:12,body:raw}));
  }, 50);
};
window.TetherAndroid={
 isAndroid:()=>true, getVersion:()=> '1.6.4-android.4',
 getDeviceInfo:()=>'{}',
 startLanScan:()=>{}, startVoiceInput:()=>{}, stopVoiceInput:()=>{},
 notify:(t,b)=>{ window.__calls.push('notify:'+t); },
 vibrate:(ms)=>{ window.__calls.push('vibrate'); },
 copy:(t)=>{ window.__calls.push('copy:'+t); },
 toast:(t)=>{ window.__calls.push('toast:'+t); },
 setWorking:(on)=>{ window.__calls.push('working:'+on); },
 saveTextFile:(n,c,m)=>{ window.__calls.push('save:'+n+':'+c.length); window.__lastSaved={name:n,content:c,mime:m}; },
 pickFile:()=>{ window.__calls.push('pick'); },
 openUrl:(u)=>{ window.__calls.push('open:'+u); },
 httpRequest:(id,method,url,headersJson,body)=>{
   var headers={}; try{ headers=JSON.parse(headersJson||'{}'); }catch(e){}
   window.__httpLog.push({method:method,url:url,headers:headers,body:body});
   if(url.indexOf('https://tetherai.top/api/tether/health')===0){
     return window.__reply(id,200,{ok:true,uptime:3832496,users:37,total:48,vipCodes:8,vipUsed:3,vipToday:1,savedAt:'2026-12-29T12:54:05.679Z'});
   }
   if(url.indexOf('https://tetherai.top/api/tether/status')===0){
     return window.__reply(id,200,{success:false,count:0});
   }
   if(url.indexOf('https://tetherai.top/api/app/config')===0){
     return window.__reply(id,200,__CFG_LITERAL__);
   }
   if(url.indexOf('/api/tether/model/apply')>=0){
     var b={}; try{b=JSON.parse(body||'{}')}catch(e){}
     if(!b.name) return window.__reply(id,400,{success:false,error:'name_invalid'});
     if(!b.contact) return window.__reply(id,400,{success:false,error:'contact_invalid'});
     if(b.contact==='applied@test.com') return window.__reply(id,409,{success:false,error:'already_applied'});
     return window.__reply(id,200,{success:true});
   }
   if(url.indexOf('/api/tether/vip/apply')>=0){
     var b2={}; try{b2=JSON.parse(body||'{}')}catch(e){}
     if(!b2.name) return window.__reply(id,400,{success:false,error:'name_invalid'});
     if(!b2.contact) return window.__reply(id,400,{success:false,error:'contact_invalid'});
     if(b2.contact==='limit@test.com') return window.__reply(id,429,{success:false,error:'daily_limit'});
     return window.__reply(id,200,{success:true,code:'TETHER-VIP-8888'});
   }
   if(url.indexOf('/api/tether/query')>=0){
     if(!headers.Authorization || headers.Authorization.indexOf('Bearer ')===0 && !headers.Authorization.slice(7)) return window.__reply(id,401,{success:false,error:'未登录'});
     return window.__reply(id,200,{success:true,tools:[{name:'OpenCode'},{name:'deveco-code'}],customTemplates:['修 bug','写测试'],token:'secret-abcdef123',email:'tester@example.com'});
   }
   fetch(url,{method:method,headers:headers,body:(method==='GET'||method==='HEAD')?undefined:body})
     .then(function(r){ return r.text().then(function(t){ window.__tetherAndroidHttpResult(id, JSON.stringify({ok:r.ok,status:r.status,statusText:r.statusText,body:t,ms:6})); }); })
     .catch(function(e){ window.__tetherAndroidHttpResult(id, JSON.stringify({ok:false,status:0,error:String(e),body:'',ms:1})); });
 }
};
window.__MOCK_CONFIG = __CFG_LITERAL__;
"""

errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='zh-CN')
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('pageerror:' + str(e)))
        page.add_init_script(INIT.replace('__CFG_LITERAL__', json.dumps(MOCK_CONFIG, ensure_ascii=False)))
        page.goto('http://127.0.0.1:8765/index.html', wait_until='networkidle')
        page.wait_for_timeout(900)
        if page.locator('#hmShell:not([hidden])').count():
            page.evaluate("document.querySelector('#hmShell [data-act=\"manual-connect\"]').click()")
            page.wait_for_timeout(150)

        # 1) 启动时远端配置已生效
        print('toolcard_visible:', page.is_visible('.remote-tool-card'), '|', page.inner_text('.remote-tool-card').replace('\n', ' / ')[:80])
        print('addr_placeholder:', page.get_attribute('#addrIn', 'placeholder'))
        print('update_banner:', page.inner_text('#banner-update').replace('\n', ' ')[:80])
        page.screenshot(path=os.path.join(SHOTS, '10-lab-remote-config.png'))

        # 2) 打开实验室
        page.click('#burger'); page.wait_for_timeout(300)
        page.click('#androidLabBtn'); page.wait_for_timeout(900)
        health = page.inner_text('#labHealth')
        cfgtext = page.inner_text('#labConfig')
        print('lab_open:', page.is_visible('#labOverlay'), '| health_has_37:', '37' in health, '| vip_stats:', '3 / 8' in health, '| cfg_1.6.5:', '1.6.5' in cfgtext, '| cfg_cards:', '1 张' in cfgtext)
        page.click('#labStatusRefresh'); page.wait_for_timeout(250)
        statustext = page.inner_text('#labStatus').replace('\n', ' / ')
        print('lab_status:', statustext[:100], '| has_json:', 'success' in statustext and 'count' in statustext)
        page.screenshot(path=os.path.join(SHOTS, '11-lab-cloud.png'))

        # 3) 启明模型申请
        page.click('#labModelSubmit'); page.wait_for_timeout(150)
        print('model_empty_msg:', page.inner_text('#labModelMsg'))
        page.fill('#labModelName', '测试同学'); page.fill('#labModelContact', 'model@test.com'); page.fill('#labModelNote', '写代码时排查报错')
        page.click('#labModelSubmit'); page.wait_for_timeout(300)
        print('model_ok_msg:', page.inner_text('#labModelMsg'))
        page.fill('#labModelName', '测试同学'); page.fill('#labModelContact', 'applied@test.com')
        page.click('#labModelSubmit'); page.wait_for_timeout(300)
        print('model_dup_msg:', page.inner_text('#labModelMsg'))

        # 4) VIP 兑换码
        page.fill('#labVipName', '测试同学'); page.fill('#labVipContact', 'vip@test.com'); page.select_option('#labVipSource', '朋友推荐')
        page.click('#labVipSubmit'); page.wait_for_timeout(300)
        print('vip_code:', page.inner_text('#labVipCode'), '| visible:', page.is_visible('#labVipCodeBox'))
        page.click('#labVipCopy'); page.wait_for_timeout(120)
        page.fill('#labVipContact', 'limit@test.com'); page.click('#labVipSubmit'); page.wait_for_timeout(300)
        print('vip_limit_msg:', page.inner_text('#labVipMsg'))

        # 5) 云端账号数据（模拟已登录 token）
        page.evaluate("localStorage.setItem('tether-web-token', JSON.stringify({token:'test-token-123',email:'tester@example.com'}))")
        page.click('#labCloudQuery'); page.wait_for_timeout(300)
        cloud_text = page.inner_text('#labCloudData')
        print('cloud_query_ok:', '2 个' in cloud_text, '2 条' in cloud_text or '2 条' in cloud_text.replace(' ', ''), '| masked_token:', 'sec••••123' in cloud_text, '| leakhidden:', 'secret-abcdef123' not in cloud_text)
        page.screenshot(path=os.path.join(SHOTS, '12-lab-cloud-result.png'))
        page.evaluate("document.getElementById('labOverlay').querySelector('.lab-body').scrollTop = 99999"); page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(SHOTS, '12b-lab-cloud-bottom.png'))

        # 6) 切到设备 API：先关闭实验室去连接假 opencode
        page.click('#labClose'); page.wait_for_timeout(200)
        # 清掉远端推荐卡占位影响，直接手动填地址
        page.fill('#addrIn', '127.0.0.1:4096')
        page.click('#connBtn')
        page.wait_for_selector('#welcome:not([hidden])', timeout=8000)
        page.wait_for_timeout(600)
        probe = page.evaluate("window.__tetherProbe")
        print('probe:', probe.get('base'), probe.get('sessionId'))
        # 远端欢迎语/快捷指令在欢迎页生效
        print('remote_welcome:', page.inner_text('#remoteWelcomeBanner'), '| presets:', page.locator('.remote-preset').count(), '| prompt_ph:', page.get_attribute('#promptIn', 'placeholder'))
        page.screenshot(path=os.path.join(SHOTS, '13-lab-remote-welcome.png'))
        page.click('.remote-preset'); page.wait_for_timeout(150)
        print('preset_filled:', page.input_value('#promptIn'))

        # 通过对话顶栏的实验室按钮打开
        page.click('#hmChatBar [data-act="chat-lab"]'); page.wait_for_timeout(400)
        page.click('.lab-tab[data-lab-tab="device"]'); page.wait_for_timeout(300)
        print('dev_base:', page.input_value('#labDevBase'), '| dev_sid:', page.input_value('#labDevSid'))

        # 快捷探测：当前项目
        page.locator('#labQuick .lab-quick').nth(0).click(); page.wait_for_timeout(400)
        print('resp_project:', 'demo-project' in page.inner_text('#labResp'), '| meta:', page.inner_text('#labRespMeta'))
        # 配置脱敏
        page.locator('#labQuick .lab-quick').nth(3).click(); page.wait_for_timeout(400)
        cfg_resp = page.inner_text('#labResp')
        print('resp_config_masked:', 'sk-••••def' in cfg_resp, '| leakhidden:', 'sk-1234567890abcdef' not in cfg_resp)
        # 会话 Todo
        page.locator('#labQuick .lab-quick').nth(5).click(); page.wait_for_timeout(400)
        print('resp_todo:', '补单元测试' in page.inner_text('#labResp'))
        # 分享会话
        page.locator('#labQuick .lab-quick').nth(7).click(); page.wait_for_timeout(400)
        print('resp_share:', 'opencode.ai/s/abc123' in page.inner_text('#labResp'))

        # /doc 自动发现
        page.click('#labDocFetch'); page.wait_for_timeout(600)
        n_docs = page.locator('#labDocList .lab-doc-item').count()
        print('doc_items:', n_docs)
        page.fill('#labDocSearch', 'todo'); page.wait_for_timeout(250)
        print('doc_filtered:', page.locator('#labDocList .lab-doc-item').count(), '|', page.inner_text('#labDocList .lab-doc-item').replace('\n', ' ')[:90])
        # 点击过滤后第一条 GET 的“调用”
        page.locator('#labDocList [data-doc-idx]').first.click(); page.wait_for_timeout(400)
        print('doc_call_todo:', '补单元测试' in page.inner_text('#labResp'))
        # 找 share 这条（先清空搜索）并点“填入”
        page.fill('#labDocSearch', 'share'); page.wait_for_timeout(250)
        page.locator('#labDocList [data-doc-idx]').first.click(); page.wait_for_timeout(250)
        print('fill_custom:', page.input_value('#labReqMethod'), page.input_value('#labReqPath'))
        page.click('#labReqSend'); page.wait_for_timeout(400)
        print('custom_send_share:', 'opencode.ai/s/abc123' in page.inner_text('#labResp'))
        # 非法 JSON
        page.fill('#labReqPath', '/session/{id}/todo'); page.fill('#labReqBody', '{bad json')
        page.click('#labReqSend'); page.wait_for_timeout(200)
        print('bad_json_guard:', '不是合法 JSON' in page.inner_text('#labResp'))
        # 导出会话
        page.click('#labDevExport'); page.wait_for_timeout(500)
        saved = page.evaluate("window.__lastSaved")
        print('export_session:', saved and saved.get('name'), '|', (saved or {}).get('content', '')[:60].replace('\n', ' '))
        page.evaluate("document.getElementById('labOverlay').querySelector('.lab-body').scrollTop = 0"); page.wait_for_timeout(2400)  # 等提示胶囊收起再截图
        page.screenshot(path=os.path.join(SHOTS, '14-lab-device.png'))

        # 7) 接口清单 + 返回键
        page.click('.lab-tab[data-lab-tab="notes"]'); page.wait_for_timeout(300)
        notes = page.inner_text('#labNotes')
        print('notes_ok:', '/api/app/config' in notes, '网页端未使用' in notes, '/doc' in notes)
        page.screenshot(path=os.path.join(SHOTS, '15-lab-notes.png'))
        consumed = page.evaluate("window.__tetherAndroidBack()")
        page.wait_for_timeout(200)
        print('back_closes_lab:', consumed is True, '| lab_hidden:', page.evaluate("document.getElementById('labOverlay').hidden"))

        # 记录到的云端请求
        http_log = page.evaluate("window.__httpLog")
        cloud_reqs = [(x['method'], x['url'].split('tetherai.top')[-1], x['body'] or '') for x in http_log if 'tetherai.top' in x['url']]
        print('cloud_requests:', json.dumps(cloud_reqs, ensure_ascii=False)[:600])
        b.close()
finally:
    srv_oc.shutdown()
    srv_web.terminate()
print('errors:', errors)