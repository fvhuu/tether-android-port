import subprocess, time, json, os, sys, threading, re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW=os.path.join(ROOT,'app/src/main/assets/www')
SHOTS=os.path.join(ROOT,'screenshots')
LOG=[]
SESS={}
LOCK=threading.Lock()

class FakeOpencode(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*a): pass
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin','*')
        self.send_header('Access-Control-Allow-Methods','GET,POST,OPTIONS')
        self.send_header('Access-Control-Allow-Headers','Content-Type,Authorization')
    def _json(self,obj,code=200):
        b=json.dumps(obj).encode()
        self.send_response(code); self.send_header('Content-Type','application/json'); self._cors()
        self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self):
        LOG.append(('OPTIONS',self.path)); self.send_response(204); self._cors(); self.send_header('Content-Length','0'); self.end_headers()
    def do_GET(self):
        LOG.append(('GET',self.path))
        if self.path=='/' or self.path=='':
            b=b'<html><body>opencode</body></html>'
            self.send_response(200); self.send_header('Content-Type','text/html'); self._cors(); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b); return
        m=re.match(r'^/session/([^/]+)/message$',self.path)
        if m:
            with LOCK: msgs=json.loads(json.dumps(SESS.get(m.group(1),[])))
            return self._json(msgs)
        return self._json({'error':'not found'},404)
    def do_POST(self):
        n=int(self.headers.get('Content-Length','0') or 0)
        raw=self.rfile.read(n) if n else b''
        try: body=json.loads(raw or b'{}')
        except Exception: body={}
        LOG.append(('POST',self.path,body))
        if self.path in ('/api/session','/session'):
            sid='ses_test01'
            with LOCK: SESS.setdefault(sid,[])
            return self._json({'data':{'id':sid}} if self.path=='/api/session' else {'id':sid})
        m=re.match(r'^/session/([^/]+)/prompt_async$',self.path)
        if m:
            sid=m.group(1)
            text=''
            for p in body.get('parts',[]):
                if isinstance(p,dict) and p.get('type')=='text': text=p.get('text','')
            now=int(time.time()*1000)
            with LOCK:
                msgs=SESS.setdefault(sid,[])
                msgs.append({'id':'u1','role':'user','parts':[{'type':'text','text':text}],'time':{'start':now,'end':now}})
                msgs.append({'id':'a1','role':'assistant','parts':[],'time':{'start':now,'end':0}})
            def finish():
                time.sleep(1.2)
                with LOCK:
                    a=SESS[sid][-1]
                    a['parts']=[
                      {'type':'reasoning','text':'先看目录结构，再定位入口文件。','time':{'start':now,'end':now+700}},
                      {'type':'tool-invocation','tool':'bash','state':'ok','input':{'command':'ls -la'},'output':'README.md\nsrc\n'},
                      {'type':'text','text':'## 已完成\n\n- 找到 `README.md` 和 `src/`\n- 项目入口在 `src/main.ts`\n\n```ts\nconsole.log("hello tether");\n```'}
                    ]
                    a['time']={'start':now,'end':int(time.time()*1000)}
            threading.Thread(target=finish,daemon=True).start()
            return self._json({'ok':True})
        m=re.match(r'^/session/([^/]+)/abort$',self.path)
        if m: return self._json({'ok':True})
        return self._json({'error':'not found'},404)

srv_oc=ThreadingHTTPServer(('127.0.0.1',4096),FakeOpencode)
threading.Thread(target=srv_oc.serve_forever,daemon=True).start()
srv_web=subprocess.Popen([sys.executable,'-m','http.server','8765','--bind','127.0.0.1'],cwd=WWW,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(0.8)

INIT="""
window.__calls=[];
window.TetherAndroid={
 isAndroid:()=>true, getVersion:()=> '1.6.1-android.1',
 startLanScan:()=>{}, startVoiceInput:()=>{}, stopVoiceInput:()=>{},
 notify:(t,b)=>{ window.__calls.push('notify:'+t); },
 vibrate:(ms)=>{ window.__calls.push('vibrate'); },
 copy:(t)=>{ window.__calls.push('copy'); }, toast:(t)=>{ window.__calls.push('toast:'+t); },
 setWorking:(on)=>{ window.__calls.push('working:'+on); },
 saveTextFile:()=>{}, pickFile:()=>{}, openUrl:(u)=>{ window.__calls.push('open:'+u); }
};
"""
errors=[]
try:
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/local/bin/chromium'), args=['--no-sandbox'])
        ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,locale='zh-CN')
        page=ctx.new_page()
        page.on('pageerror',lambda e: errors.append('pageerror:'+str(e)))
        page.add_init_script(INIT)
        page.goto('http://127.0.0.1:8765/index.html',wait_until='networkidle')
        if page.locator('#hmShell:not([hidden])').count():
            page.evaluate("document.querySelector('#hmShell [data-act=\"manual-connect\"]').click()")
            page.wait_for_timeout(150)
        page.fill('#addrIn','127.0.0.1:4096')
        page.click('#connBtn')
        page.wait_for_selector('#welcome:not([hidden])',timeout=8000)
        print('connected_status:',page.inner_text('#connText'))
        page.fill('#promptIn','帮我看看这个项目')
        page.click('#sendBtn')
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(SHOTS,'08-real-connect-working.png'))
        page.wait_for_timeout(1800)
        page.wait_for_timeout(2500)
        page.screenshot(path=os.path.join(SHOTS,'09-real-connect-done.png'))
        calls=page.evaluate('window.__calls.slice()')
        body=page.inner_text('#chatLog')
        print('calls:',calls)
        print('has_done_text:', '已完成' in body, '| has_tool:', 'bash' in body, '| has_code:', 'console.log' in body)
        print('requests:',[(x[0],x[1]) for x in LOG][:12])
        # abort path: second prompt then abort -> should not notify again
        before=calls.count('notify:TeTher 任务完成')
        page.fill('#promptIn','再来一次')
        page.click('#sendBtn')
        page.wait_for_timeout(300)
        page.click('#abortBtn')
        page.wait_for_timeout(1800)
        calls2=page.evaluate('window.__calls.slice()')
        print('abort_notify_ok:', calls2.count('notify:TeTher 任务完成')==before, '| working_flags:', [c for c in calls2 if c.startswith('working')])
        # tunnel code path via intercepted https origin
        ctx2=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,locale='zh-CN')
        page2=ctx2.new_page()
        page2.add_init_script(INIT)
        tunnel_hits=[]
        def route_handler(route, request):
            tunnel_hits.append((request.method, request.url))
            u=request.url
            if request.method=='OPTIONS':
                return route.fulfill(status=204, headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,GET,OPTIONS','Access-Control-Allow-Headers':'Content-Type'})
            if request.method=='POST' and (u.endswith('/api/session') or u.endswith('/session')):
                return route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}, body=json.dumps({'data':{'id':'ses_tunnel'}}))
            if request.method=='GET' and request.url.endswith('/session/ses_tunnel/message'):
                return route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}, body='[]')
            if request.method=='GET':
                return route.fulfill(status=200, content_type='text/html', headers={'Access-Control-Allow-Origin':'*'}, body='<html>tunnel</html>')
            return route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}, body='{"ok":true}')
        page2.route(re.compile(r'https://tetherai\.top/nwct/opencode/ab12cd.*'), route_handler)
        page2.goto('http://127.0.0.1:8765/index.html',wait_until='networkidle')
        if page2.locator('#hmShell:not([hidden])').count():
            page2.evaluate("document.querySelector('#hmShell [data-act=\"manual-connect\"]').click()")
            page2.wait_for_timeout(150)
        page2.fill('#addrIn','ab12cd')
        page2.click('#connBtn')
        page2.wait_for_timeout(1500)
        print('tunnel_status:',page2.inner_text('#connText'), '| tunnel_saved_base:', page2.evaluate("localStorage.getItem('tether-web-addr')"))
        print('tunnel_hits:',[(m,u.split('nwct/opencode/')[-1]) for m,u in tunnel_hits][:6])
        b.close()
finally:
    srv_oc.shutdown()
    srv_web.terminate()
print('errors:',errors)
