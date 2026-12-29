package top.tetherai.android;

import android.content.Context;
import android.net.DhcpInfo;
import android.net.wifi.WifiManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * 局域网电脑发现 —— 复刻 TeTher 鸿蒙版“同一 Wi-Fi 自动发现”的底层协议。
 *
 * 协议来自 tether-pc.exe 的反编译（/tmp 内嵌 tether-pc.js）：
 *   UDP 30140
 *   手机 -> 广播 "TETHER_PAIR_PING"
 *   电脑 -> 单播 "TETHER_PAIR_PONG:tether-pc-v1"
 *
 * 电脑端只回 PONG，不暴露 opencode 端口，因此发现主机后再探测 4096/4097。
 * 注：真正的“一键配对”还会向 30140 发送
 *   "TETHER_PAIR_TOKEN:<token>:<agent>"
 * 让电脑端连上 broker；token 需要登录 TeTher 云端账号生成，离线移植版未内置该账号体系，
 * 这里只发现并直连局域网 opencode（与网页端输入 IP:4096 等价，但省去手输 IP）。
 */
final class LanDiscovery {

    interface Callback {
        void onResult(String json);
    }

    private static final int PAIR_PORT = 30140;
    private static final int[] PROBE_PORTS = new int[]{4096, 4097};

    private LanDiscovery() {
    }

    static void scan(final Context context, final Callback callback) {
        new Thread(() -> {
            Set<String> hosts = new LinkedHashSet<>();
            DatagramSocket socket = null;
            WifiManager.MulticastLock lock = null;
            try {
                WifiManager wm = (WifiManager) context.getApplicationContext()
                        .getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    lock = wm.createMulticastLock("tether-lan");
                    lock.setReferenceCounted(false);
                    try {
                        lock.acquire();
                    } catch (Exception ignored) {
                    }
                }

                socket = new DatagramSocket();
                socket.setBroadcast(true);
                socket.setSoTimeout(300);

                byte[] ping = "TETHER_PAIR_PING".getBytes(StandardCharsets.US_ASCII);
                Set<InetAddress> targets = new HashSet<>();
                try {
                    targets.add(InetAddress.getByName("255.255.255.255"));
                } catch (Exception ignored) {
                }
                if (wm != null) {
                    try {
                        DhcpInfo d = wm.getDhcpInfo();
                        if (d != null && d.ipAddress != 0) {
                            int bcast = (d.ipAddress & d.netmask) | ~d.netmask;
                            targets.add(intToAddress(bcast));
                        }
                    } catch (Exception ignored) {
                    }
                }
                try {
                    for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                        if (!nif.isUp() || nif.isLoopback()) continue;
                        for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                            if (ia.getBroadcast() != null) targets.add(ia.getBroadcast());
                        }
                    }
                } catch (Exception ignored) {
                }

                for (InetAddress target : targets) {
                    try {
                        socket.send(new DatagramPacket(ping, ping.length, target, PAIR_PORT));
                    } catch (Exception ignored) {
                    }
                }

                long deadline = System.currentTimeMillis() + 2200;
                byte[] buf = new byte[256];
                while (System.currentTimeMillis() < deadline) {
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    try {
                        socket.receive(p);
                        String text = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8).trim();
                        if (text.startsWith("TETHER_PAIR_PONG")) {
                            hosts.add(p.getAddress().getHostAddress());
                        }
                    } catch (SocketTimeoutException ignored) {
                    } catch (Exception ignored) {
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (socket != null) {
                    try {
                        socket.close();
                    } catch (Exception ignored) {
                    }
                }
                if (lock != null) {
                    try {
                        lock.release();
                    } catch (Exception ignored) {
                    }
                }
            }

            JSONArray arr = new JSONArray();
            for (String host : hosts) {
                try {
                    JSONArray ports = new JSONArray();
                    for (int port : PROBE_PORTS) {
                        if (canConnect(host, port, 280)) ports.put(port);
                    }
                    JSONObject item = new JSONObject();
                    item.put("host", host);
                    item.put("ports", ports);
                    arr.put(item);
                } catch (Exception ignored) {
                }
            }
            try {
                JSONObject res = new JSONObject();
                res.put("ok", true);
                res.put("hosts", arr);
                callback.onResult(res.toString());
            } catch (Exception ignored) {
            }
        }, "tether-lan-scan").start();
    }

    private static InetAddress intToAddress(int addr) {
        try {
            byte[] bytes = new byte[]{
                    (byte) (addr & 0xff),
                    (byte) ((addr >> 8) & 0xff),
                    (byte) ((addr >> 16) & 0xff),
                    (byte) ((addr >> 24) & 0xff)
            };
            return InetAddress.getByAddress(bytes);
        } catch (Exception e) {
            return null;
        }
    }

    private static boolean canConnect(String host, int port, int timeoutMs) {
        Socket s = new Socket();
        try {
            s.connect(new InetSocketAddress(host, port), timeoutMs);
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            try {
                s.close();
            } catch (Exception ignored) {
            }
        }
    }
}