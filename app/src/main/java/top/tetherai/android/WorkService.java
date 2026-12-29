package top.tetherai.android;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * AI 任务执行期间的前台保活服务。
 *  - 显示“TeTher 正在执行任务”常驻通知，提升进程优先级
 *  - 持有 Partial WakeLock，尽量让 WebView 的轮询/SSE 在锁屏后继续跑完，
 *    这样任务完成后可以发出通知（对应鸿蒙版的“任务完成推送到手机”）。
 *  - 任务结束（DOM 里的 .waiting 消失）后由 JS 调用 setWorking(false) 停止。
 */
public class WorkService extends Service {

    private static final String CHANNEL_ID = "tether_working";
    private static final int NOTIFICATION_ID = 1002;

    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "任务进行中",
                    NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("AI 编程任务运行或开启后台运行时保持连接");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }

        Intent i = new Intent(this, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 1, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat_tether)
                .setContentTitle("TeTher 正在后台保持连接")
                .setContentText("切换应用时保持会话；任务完成后会通知你")
                .setOngoing(true)
                .setContentIntent(pi);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            b.setColor(0xFF16A34A);
        }
        Notification notification = b.build();

        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            // 极端情况下（后台启动限制等）退化为普通前台调用，至少不崩溃
            try {
                startForeground(NOTIFICATION_ID, notification);
            } catch (Exception ignored) {
            }
        }

        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tether:working");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(15 * 60 * 1000L); // 最长 15 分钟兜底，任务结束后主动释放
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {
        }
        wakeLock = null;
        try {
            stopForeground(true);
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}