package top.tetherai.android;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * TeTher 安卓移植版 · 主 Activity
 *
 * 移植策略：
 *   - 官方网页端（app.html + assets/app.js + assets/app.css）原样放在 assets/www 下，
 *     作为 WebView 的 UI 与协议层（app.js 一行未改）。
 *   - 鸿蒙版中依赖系统能力的功能，用 Android 原生能力在本类 + WebBridge + LanDiscovery
 *     + WorkService 中补齐：局域网发现（UDP 30140）、语音输入（SpeechRecognizer）、
 *     通知/震动/前台保活、.tether 导入导出（SAF）、剪贴板、返回键。
 */
public class MainActivity extends Activity {

    public static final String VERSION_NAME = "1.6.4-android.4";
    public static final int VERSION_CODE = 1624;

    private static final String TAG = "TeTherPort";
    private static final String START_URL = "file:///android_asset/www/index.html";

    private static final int REQ_AUDIO = 2001;
    private static final int REQ_NOTIFICATIONS = 2002;
    private static final int REQ_SAVE = 2101;
    private static final int REQ_OPEN = 2102;

    private WebView webView;
    private SpeechRecognizer speechRecognizer;
    private boolean pendingVoiceStart = false;
    private String pendingFileName = "tether-backup.tether";
    private String pendingFileContent = null;
    private boolean taskWorking = false;
    private boolean backgroundKeepAlive = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(0xFFFFFFFF);
        window.setNavigationBarColor(0xFFFFFFFF);
        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        window.getDecorView().setSystemUiVisibility(flags);

        webView = new WebView(this);
        webView.setBackgroundColor(0xFFFFFFFF);
        webView.setLongClickable(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        // 本地 file:// 页面需要访问 http://192.168.x.x:4096（局域网 opencode）
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(true);
        s.setUserAgentString(s.getUserAgentString() + " TeTherAndroid/" + VERSION_NAME);

        webView.addJavascriptInterface(new WebBridge(), "TetherAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl().toString());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(url);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                Log.d(TAG, "[web] " + cm.message() + " @" + cm.sourceId() + ":" + cm.lineNumber());
                return true;
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture,
                                          android.os.Message resultMsg) {
                // 网页端里的 window.open（华为账号授权页等）交给系统浏览器
                try {
                    String url = view.getHitTestResult() != null ? view.getHitTestResult().getExtra() : null;
                    if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                        openExternal(url);
                    }
                } catch (Exception ignored) {
                }
                return true; // 不在 WebView 里新建窗口
            }
        });

        setContentView(webView);

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
    }

    private boolean handleNavigation(String url) {
        if (url == null) return true;
        if (url.startsWith("file:///android_asset/")) return false;
        if (url.startsWith("http://") || url.startsWith("https://")) {
            openExternal(url);
        }
        return true;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            callJs("window.__tetherAndroidOnResume&&window.__tetherAndroidOnResume()");
        }
    }

    @Override
    protected void onPause() {
        // 故意不调用 webView.onPause()：任务执行中切到后台，SSE/轮询仍需继续，
        // 这样 WorkService 保活期间才能在主线程回调里发出“任务完成”通知。
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        stopVoiceInput();
        try {
            stopService(new Intent(this, WorkService.class));
        } catch (Exception ignored) {
        }
        if (webView != null) {
            webView.removeJavascriptInterface("TetherAndroid");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(window.__tetherAndroidBack&&window.__tetherAndroidBack())===true",
                value -> {
                    if (!"true".equals(value)) {
                        // 没有消费返回键（没有打开的弹窗/侧栏），交给系统退出
                        finish();
                    }
                });
    }

    /* ======================= 供 JS 调用的原生能力 ======================= */

    void callJs(final String script) {
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(script, null);
        });
    }

    void toast(final String text) {
        runOnUiThread(() -> Toast.makeText(this, text == null ? "" : text, Toast.LENGTH_SHORT).show());
    }

    void copyToClipboard(final String text) {
        runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("TeTher", text == null ? "" : text));
                toast("已复制");
            } catch (Exception e) {
                toast("复制失败");
            }
        });
    }

    void vibrate(final int ms) {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(Math.max(10, Math.min(ms, 1000)),
                        VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(Math.max(10, Math.min(ms, 1000)));
            }
        } catch (Exception ignored) {
        }
    }

    void openExternal(final String url) {
        runOnUiThread(() -> {
            try {
                if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) return;
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception e) {
                toast("没有可用的浏览器");
            }
        });
    }

    void startLanScan() {
        LanDiscovery.scan(this, json -> callJs("window.__tetherAndroidLan&&window.__tetherAndroidLan("
                + JSONObject.quote(json) + ")"));
    }

    /* ---------------- 语音输入 ---------------- */

    void startVoiceInput() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingVoiceStart = true;
            runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO));
            return;
        }
        startVoiceInternal();
    }

    private void startVoiceInternal() {
        runOnUiThread(() -> {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(this)) {
                    voiceError("此设备没有可用的语音识别服务（可安装/启用系统语音服务后重试）");
                    return;
                }
                stopVoiceInternal();
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onPartialResults(Bundle partialResults) {}

                    @Override
                    public void onEvent(int eventType, Bundle params) {}

                    @Override
                    public void onError(int error) {
                        String msg;
                        switch (error) {
                            case SpeechRecognizer.ERROR_NO_MATCH:
                            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                                msg = "没有听清，请再试一次";
                                break;
                            case SpeechRecognizer.ERROR_AUDIO:
                                msg = "麦克风不可用";
                                break;
                            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                                msg = "没有麦克风权限";
                                break;
                            case SpeechRecognizer.ERROR_NETWORK:
                            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                            case SpeechRecognizer.ERROR_SERVER:
                                msg = "语音识别服务不可用，请检查网络或系统语音服务";
                                break;
                            default:
                                msg = "语音识别失败（" + error + "）";
                        }
                        voiceError(msg);
                    }

                    @Override
                    public void onResults(Bundle results) {
                        ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        String text = (list != null && !list.isEmpty()) ? list.get(0) : "";
                        if (text == null || text.trim().isEmpty()) {
                            voiceError("没有听清，请再试一次");
                            return;
                        }
                        callJs("window.__tetherAndroidVoice&&window.__tetherAndroidVoice("
                                + JSONObject.quote(text.trim()) + ")");
                        stopVoiceInternal();
                    }
                });

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "zh-CN");
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "请说话…");
                speechRecognizer.startListening(intent);
            } catch (Exception e) {
                voiceError("无法启动语音识别：" + e.getMessage());
            }
        });
    }

    void stopVoiceInput() {
        runOnUiThread(this::stopVoiceInternal);
    }

    private void stopVoiceInternal() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.stopListening();
                speechRecognizer.cancel();
                speechRecognizer.destroy();
            } catch (Exception ignored) {
            }
            speechRecognizer = null;
        }
    }

    private void voiceError(String msg) {
        callJs("window.__tetherAndroidVoiceError&&window.__tetherAndroidVoiceError("
                + JSONObject.quote(msg) + ")");
        stopVoiceInternal();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_AUDIO) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingVoiceStart) {
                pendingVoiceStart = false;
                if (granted) startVoiceInternal();
                else voiceError("需要麦克风权限才能语音输入");
            }
        }
    }

    /* ---------------- 通知 / 前台保活 ---------------- */

    void sendTaskNotification(final String title, final String body) {
        runOnUiThread(() -> {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                String channelId = "tether_task";
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    NotificationChannel ch = new NotificationChannel(channelId, "任务通知",
                            NotificationManager.IMPORTANCE_HIGH);
                    ch.setDescription("AI 编程任务完成提醒");
                    nm.createNotificationChannel(ch);
                }
                Intent i = new Intent(this, MainActivity.class);
                i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent pi = PendingIntent.getActivity(this, 0, i,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

                Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        ? new Notification.Builder(this, channelId)
                        : new Notification.Builder(this);
                b.setSmallIcon(R.drawable.ic_stat_tether)
                        .setContentTitle(title == null ? "TeTher" : title)
                        .setContentText(body == null ? "" : body)
                        .setAutoCancel(true)
                        .setContentIntent(pi)
                        .setTicker(body == null ? "" : body);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    b.setColor(0xFF16A34A);
                }
                nm.notify(1001, b.build());
            } catch (Exception e) {
                Log.w(TAG, "notify failed: " + e);
            }
        });
    }

    private void ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            runOnUiThread(() -> requestPermissions(
                    new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATIONS));
        }
    }

    /** 前台保活服务：任务执行期间或用户开启「后台运行」时常驻。 */
    private void syncKeepAliveService() {
        try {
            Intent svc = new Intent(this, WorkService.class);
            if (taskWorking || backgroundKeepAlive) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(svc);
                else startService(svc);
            } else {
                stopService(svc);
            }
        } catch (Exception e) {
            Log.w(TAG, "syncKeepAliveService failed: " + e);
        }
    }

    void setWorking(final boolean working) {
        taskWorking = working;
        if (working) ensureNotificationPermission();
        syncKeepAliveService();
    }

    /** 鸿蒙版「设置 → 后台运行」：切换应用时继续保持连接。 */
    void setBackgroundRun(final boolean on) {
        backgroundKeepAlive = on;
        // 首次启动的静默同步不主动弹权限框；任务开始或用户手动开启时会申请通知权限。
        syncKeepAliveService();
    }

    boolean isBackgroundRun() {
        return backgroundKeepAlive;
    }

    /* ---------------- .tether 导入导出（SAF） ---------------- */

    void saveTextFile(final String name, final String content, final String mime) {
        runOnUiThread(() -> {
            try {
                pendingFileName = sanitizeFileName(name);
                pendingFileContent = content == null ? "" : content;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                i.putExtra(Intent.EXTRA_TITLE, pendingFileName);
                startActivityForResult(i, REQ_SAVE);
            } catch (Exception e) {
                toast("系统没有可用的文件保存器");
            }
        });
    }

    void pickFile() {
        runOnUiThread(() -> {
            try {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                startActivityForResult(i, REQ_OPEN);
            } catch (Exception e) {
                toast("系统没有可用的文件选择器");
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri = data.getData();

        if (requestCode == REQ_SAVE) {
            try (OutputStream os = getContentResolver().openOutputStream(uri, "wt")) {
                if (os == null) throw new Exception("无法写入");
                os.write((pendingFileContent == null ? "" : pendingFileContent).getBytes(StandardCharsets.UTF_8));
                os.flush();
                toast("已导出：" + pendingFileName);
            } catch (Exception e) {
                toast("保存失败：" + e.getMessage());
            } finally {
                pendingFileContent = null;
            }
        } else if (requestCode == REQ_OPEN) {
            try (InputStream is = getContentResolver().openInputStream(uri);
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                if (is == null) throw new Exception("无法读取");
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
                String text = new String(bos.toByteArray(), StandardCharsets.UTF_8);
                String name = uri.getLastPathSegment() == null ? "backup.tether" : uri.getLastPathSegment();
                callJs("window.__tetherAndroidFileContent&&window.__tetherAndroidFileContent("
                        + JSONObject.quote(name) + "," + JSONObject.quote(text) + ")");
            } catch (Exception e) {
                toast("读取失败：" + e.getMessage());
            }
        }
    }

    private static String sanitizeFileName(String name) {
        if (name == null || name.trim().isEmpty()) return "tether-backup.tether";
        String s = name.replace('/', '_').replace('\\', '_').replace('\0', '_');
        if (!s.endsWith(".tether")) s = s + ".tether";
        return s;
    }

    /* ======================= 原生 HTTP（绕过 CORS） ======================= */

    /**
     * 供移植层的“实验室”调用云端隐藏接口与 opencode 高级 API。
     * WebView 里的页面来自 file://，直接 fetch 有 CORS 限制；HttpURLConnection 没有。
     * 只在 http/https 内工作，返回 {ok,status,statusText,body,headers,ms,error}。
     */
    void nativeHttpRequest(final String reqId, final String method, final String url,
                           final String headersJson, final String body) {
        new Thread(() -> {
            long t0 = System.currentTimeMillis();
            JSONObject res = new JSONObject();
            HttpURLConnection conn = null;
            try {
                if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
                    throw new Exception("仅支持 http/https 地址");
                }
                String m = (method == null || method.trim().isEmpty()) ? "GET" : method.trim().toUpperCase();
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setRequestMethod(m);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(15000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("Accept", "application/json, text/plain, */*");
                conn.setRequestProperty("User-Agent", "TeTherAndroid/" + VERSION_NAME);

                if (headersJson != null && !headersJson.trim().isEmpty()) {
                    JSONObject h = new JSONObject(headersJson);
                    Iterator<String> it = h.keys();
                    while (it.hasNext()) {
                        String k = it.next();
                        String v = h.optString(k, "");
                        if (k != null && !k.isEmpty()) conn.setRequestProperty(k, v);
                    }
                }

                if (!"GET".equals(m) && !"HEAD".equals(m) && body != null) {
                    conn.setDoOutput(true);
                    byte[] out = body.getBytes(StandardCharsets.UTF_8);
                    conn.setFixedLengthStreamingMode(out.length);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(out);
                        os.flush();
                    }
                }

                int code = conn.getResponseCode();
                InputStream is = (code >= 400) ? conn.getErrorStream() : conn.getInputStream();
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                if (is != null) {
                    try (InputStream in = is) {
                        byte[] buf = new byte[8192];
                        int n;
                        int total = 0;
                        while ((n = in.read(buf)) > 0) {
                            bos.write(buf, 0, n);
                            total += n;
                            if (total > 1024 * 1024) break; // 最多 1MB，防止异常大响应
                        }
                    }
                }
                String text = new String(bos.toByteArray(), StandardCharsets.UTF_8);

                res.put("ok", code >= 200 && code < 400);
                res.put("status", code);
                res.put("statusText", conn.getResponseMessage() == null ? "" : conn.getResponseMessage());
                res.put("body", text);
                res.put("ms", System.currentTimeMillis() - t0);

                JSONObject hs = new JSONObject();
                Map<String, List<String>> headerFields = conn.getHeaderFields();
                if (headerFields != null) {
                    for (Map.Entry<String, List<String>> e : headerFields.entrySet()) {
                        if (e.getKey() == null || e.getValue() == null) continue;
                        hs.put(e.getKey(), android.text.TextUtils.join(", ", e.getValue()));
                    }
                }
                res.put("headers", hs);
            } catch (Exception e) {
                try {
                    res.put("ok", false);
                    res.put("status", 0);
                    res.put("error", e.toString());
                    res.put("body", "");
                    res.put("ms", System.currentTimeMillis() - t0);
                } catch (Exception ignored) {
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
            callJs("window.__tetherAndroidHttpResult&&window.__tetherAndroidHttpResult("
                    + JSONObject.quote(reqId) + "," + JSONObject.quote(res.toString()) + ")");
        }, "tether-http").start();
    }

    /* ======================= JS Bridge ======================= */

    private class WebBridge {
        @JavascriptInterface
        public boolean isAndroid() {
            return true;
        }

        @JavascriptInterface
        public String getVersion() {
            return VERSION_NAME;
        }

        @JavascriptInterface
        public String getDeviceInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("model", Build.MANUFACTURER + " " + Build.MODEL);
                o.put("android", Build.VERSION.RELEASE);
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("app", VERSION_NAME);
                return o.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void startLanScan() {
            MainActivity.this.startLanScan();
        }

        @JavascriptInterface
        public void startVoiceInput() {
            MainActivity.this.startVoiceInput();
        }

        @JavascriptInterface
        public void stopVoiceInput() {
            MainActivity.this.stopVoiceInput();
        }

        @JavascriptInterface
        public void notify(String title, String body) {
            MainActivity.this.sendTaskNotification(title, body);
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            MainActivity.this.vibrate(ms);
        }

        @JavascriptInterface
        public void copy(String text) {
            MainActivity.this.copyToClipboard(text);
        }

        @JavascriptInterface
        public void toast(String text) {
            MainActivity.this.toast(text);
        }

        @JavascriptInterface
        public void setWorking(boolean on) {
            MainActivity.this.setWorking(on);
        }

        @JavascriptInterface
        public void setBackgroundRun(boolean on) {
            MainActivity.this.setBackgroundRun(on);
        }

        @JavascriptInterface
        public boolean isBackgroundRun() {
            return MainActivity.this.isBackgroundRun();
        }

        @JavascriptInterface
        public void saveTextFile(String name, String content, String mime) {
            MainActivity.this.saveTextFile(name, content, mime);
        }

        @JavascriptInterface
        public void pickFile() {
            MainActivity.this.pickFile();
        }

        @JavascriptInterface
        public void openUrl(String url) {
            MainActivity.this.openExternal(url);
        }

        @JavascriptInterface
        public void httpRequest(String reqId, String method, String url, String headersJson, String body) {
            MainActivity.this.nativeHttpRequest(reqId, method, url, headersJson, body);
        }
    }
}