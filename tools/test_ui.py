import subprocess, time, json, os, sys
from playwright.sync_api import sync_playwright

ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW=os.path.join(ROOT,'app/src/main/assets/www')
SHOTS=os.path.join(ROOT,'screenshots')
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','--bind','127.0.0.1'],cwd=WWW,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.0)
errors=[]
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/local/bin/chromium'), args=['--no-sandbox'])
        ctx=browser.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='zh-CN')
        page=ctx.new_page()
        page.on('console', lambda m: errors.append('console:'+m.type+':'+m.text) if m.type=='error' else None)
        page.on('pageerror', lambda e: errors.append('pageerror:'+str(e)))
        page.add_init_script("""
          window.__calls=[];
          window.TetherAndroid={
            isAndroid:()=>true,
            getVersion:()=> '1.6.1-android.1',
            getDeviceInfo:()=>JSON.stringify({model:'Test',android:'14'}),
            startLanScan:()=>{ window.__calls.push('lan'); setTimeout(()=>window.__tetherAndroidLan({ok:true,hosts:[{host:'192.168.1.23',ports:[4096]}]}),350); },
            startVoiceInput:()=>{ window.__calls.push('voice'); setTimeout(()=>window.__tetherAndroidVoice('帮我检查一下登录接口的错误处理'),250); },
            stopVoiceInput:()=>{ window.__calls.push('voice-stop'); },
            notify:(t,b)=>{ window.__calls.push('notify:'+t+'|'+b); },
            vibrate:(ms)=>{ window.__calls.push('vibrate:'+ms); },
            copy:(t)=>{ window.__calls.push('copy:'+t.length); },
            toast:(t)=>{ window.__calls.push('toast:'+t); },
            setWorking:(on)=>{ window.__calls.push('working:'+on); },
            saveTextFile:(n,c,m)=>{ window.__calls.push('save:'+n+':'+c.length); },
            pickFile:()=>{ window.__calls.push('pick'); },
            openUrl:(u)=>{ window.__calls.push('open:'+u); }
          };
        """)
        page.goto('http://127.0.0.1:8765/index.html', wait_until='networkidle')
        page.wait_for_timeout(500)
        if page.locator('#hmShell:not([hidden])').count():
            page.evaluate("document.querySelector('#hmShell [data-act=\"manual-connect\"]').click()")
            page.wait_for_timeout(150)
        page.screenshot(path=os.path.join(SHOTS,'01-connect.png'))
        # LAN scan
        page.click('#lanBtn')
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(SHOTS,'02-lan-found.png'))
        lan_visible = page.is_visible('.android-lan-item')
        lan_text = page.inner_text('.android-lan-item') if lan_visible else ''
        # demo mode
        page.click('#demoBtn')
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(SHOTS,'03-welcome.png'))
        page.click('#micBtn')
        page.wait_for_timeout(500)
        ta_val = page.input_value('#promptIn')
        page.click('#sendBtn')
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(SHOTS,'04-working.png'))
        # toggle sidebar while working? wait for completion
        page.wait_for_timeout(6500)
        page.screenshot(path=os.path.join(SHOTS,'05-done.png'))
        # check code copy
        page.click('.code-copy')
        page.wait_for_timeout(200)
        # open sidebar
        page.click('#hmChatBar [data-act="chat-menu"]')
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(SHOTS,'06-sidebar.png'))
        # close via back handler test
        back=page.evaluate("window.__tetherAndroidBack()")
        page.wait_for_timeout(200)
        # reopen sidebar and open account modal
        page.click('#hmChatBar [data-act="chat-menu"]')
        page.wait_for_timeout(300)
        page.click('#accountBtn')
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(SHOTS,'07-account-modal.png'))
        # export click (should call native save)
        page.click('#loginModal .and-export-btn')
        page.wait_for_timeout(200)
        # import click (should call native pick)
        page.click('#loginModal .and-import-btn')
        page.wait_for_timeout(200)
        calls_before=page.evaluate("window.__calls.slice()")
        print('calls_before_reload',json.dumps(calls_before,ensure_ascii=False))
        print('api_base_seed', page.evaluate("localStorage.getItem('tether-web-api')"))
        print('captcha_len', page.evaluate("(document.querySelector('#capImg')||{}).innerHTML?.length||0"))
        # test import callback: writes localStorage and reloads; do after screenshots
        backup_json = json.dumps({'format':'tether-backup','data':{'tether-web-addr':'http://192.168.1.50:4096','tether-web-templates':'["修 bug","写测试"]'}})
        page.evaluate("([n,t])=>{window.__tetherAndroidFileContent(n,t)}", ['x.tether', backup_json])
        page.wait_for_timeout(1300)
        imported_addr = page.evaluate("localStorage.getItem('tether-web-addr')")
        imported_tpls = page.evaluate("localStorage.getItem('tether-web-templates')")
        print('imported', imported_addr, imported_tpls)
        calls=page.evaluate("window.__calls")
        print('lan_visible',lan_visible,'lan_text',lan_text)
        print('ta_val',ta_val)
        print('back_consumed_sidebar',back)
        print('calls_after_reload',json.dumps(calls,ensure_ascii=False))
        browser.close()
finally:
    srv.terminate()
print('errors',errors)
