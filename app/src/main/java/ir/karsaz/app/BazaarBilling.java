package ir.karsaz.app;

import android.app.Activity;
import android.provider.Settings;
import android.util.Log;
import android.widget.Toast;

import androidx.activity.ComponentActivity;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import ir.cafebazaar.poolakey.Connection;
import ir.cafebazaar.poolakey.Payment;
import ir.cafebazaar.poolakey.callback.ConnectionCallback;
import ir.cafebazaar.poolakey.callback.PurchaseQueryCallback;
import ir.cafebazaar.poolakey.config.PaymentConfiguration;
import ir.cafebazaar.poolakey.config.SecurityCheck;
import ir.cafebazaar.poolakey.entity.PurchaseInfo;
import ir.cafebazaar.poolakey.request.PurchaseRequest;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;

final class BazaarBilling {
    private static final String TAG = "KarsazBazaar";
    private static final String API = "https://karsaz-license-api.babak800088.workers.dev";
    private static final String MONTHLY = "karsaz_monthly_30d";
    private static final String YEARLY = "karsaz_yearly_365d";

    interface Listener {
        void onMessage(String message);
        void onEntitlement(boolean active, String subscriptionId, long expiresAt);
    }

    private final ComponentActivity activity;
    private final Listener listener;
    private final String deviceId;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Payment payment;
    private Connection connection;

    BazaarBilling(ComponentActivity activity, Listener listener) {
        this.activity = activity;
        this.listener = listener;
        String id = Settings.Secure.getString(activity.getContentResolver(), Settings.Secure.ANDROID_ID);
        this.deviceId = id == null ? "" : id;
        // Bazaar recommends server-side REST validation instead of trusting local signature checks.
        PaymentConfiguration config = new PaymentConfiguration(SecurityCheck.Disable.INSTANCE);
        this.payment = new Payment(activity, config);
        connect();
    }

    private void connect() {
        connection = payment.connect(callback -> {
            callback.connectionSucceed(() -> {
                restoreSubscriptions();
                return Unit.INSTANCE;
            });
            callback.connectionFailed(error -> {
                message("اتصال به سرویس پرداخت کافه‌بازار برقرار نشد.");
                Log.e(TAG, "Poolakey connection failed", error);
                return Unit.INSTANCE;
            });
            callback.disconnected(() -> {
                Log.w(TAG, "Poolakey disconnected");
                return Unit.INSTANCE;
            });
            return Unit.INSTANCE;
        });
    }

    void subscribe(String productId) {
        if (!MONTHLY.equals(productId) && !YEARLY.equals(productId)) {
            message("شناسه اشتراک معتبر نیست.");
            return;
        }
        if (connection == null || connection.getState() != ir.cafebazaar.poolakey.ConnectionState.Connected.INSTANCE) {
            message("هنوز به کافه‌بازار متصل نشده‌ایم. چند لحظه بعد دوباره تلاش کن.");
            return;
        }
        PurchaseRequest request = new PurchaseRequest(productId, deviceId, null);
        payment.subscribeProduct(activity.getActivityResultRegistry(), request, callback -> {
            callback.purchaseFlowBegan(() -> {
                message("در حال انتقال به صفحه پرداخت کافه‌بازار...");
                return Unit.INSTANCE;
            });
            callback.purchaseSucceed(info -> {
                verifyPurchase(info);
                return Unit.INSTANCE;
            });
            callback.purchaseCanceled(() -> {
                message("خرید لغو شد.");
                return Unit.INSTANCE;
            });
            callback.purchaseFailed(error -> {
                Log.e(TAG, "Subscription purchase failed", error);
                message("خرید ناموفق بود. لطفاً دوباره تلاش کن.");
                return Unit.INSTANCE;
            });
            callback.failedToBeginFlow(error -> {
                Log.e(TAG, "Could not start subscription flow", error);
                message("باز کردن صفحه پرداخت کافه‌بازار ممکن نشد.");
                return Unit.INSTANCE;
            });
            return Unit.INSTANCE;
        });
    }

    void restoreSubscriptions() {
        if (connection == null || connection.getState() != ir.cafebazaar.poolakey.ConnectionState.Connected.INSTANCE) return;
        payment.getSubscribedProducts(callback -> {
            callback.querySucceed(purchases -> {
                if (purchases == null || purchases.isEmpty()) {
                    fetchStatus();
                    return Unit.INSTANCE;
                }
                for (PurchaseInfo purchase : purchases) {
                    if (MONTHLY.equals(purchase.getProductId()) || YEARLY.equals(purchase.getProductId())) {
                        verifyPurchase(purchase);
                    }
                }
                return Unit.INSTANCE;
            });
            callback.queryFailed(error -> {
                Log.e(TAG, "Could not restore subscriptions", error);
                fetchStatus();
                return Unit.INSTANCE;
            });
            return Unit.INSTANCE;
        });
    }

    private void verifyPurchase(PurchaseInfo purchase) {
        io.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(API + "/v1/bazaar/verify");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(15000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setRequestProperty("Accept", "application/json");
                JSONObject body = new JSONObject();
                body.put("deviceId", deviceId);
                body.put("subscriptionId", purchase.getProductId());
                body.put("purchaseToken", purchase.getPurchaseToken());
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
                int status = conn.getResponseCode();
                InputStream stream = status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream();
                String response = read(stream);
                JSONObject result = new JSONObject(response);
                if (status >= 200 && status < 300 && result.optBoolean("ok")) {
                    long expiry = result.optLong("expiresAt", 0);
                    String sku = result.optString("subscriptionId", purchase.getProductId());
                    activity.runOnUiThread(() -> {
                        listener.onEntitlement(true, sku, expiry);
                        message("اشتراک کارساز با موفقیت فعال شد.");
                    });
                } else {
                    activity.runOnUiThread(() -> {
                        listener.onEntitlement(false, "", 0);
                        message("خرید دریافت شد، اما تأیید آن از کافه‌بازار موفق نبود. بعداً بازیابی را امتحان کن.");
                    });
                }
            } catch (Exception e) {
                Log.e(TAG, "Server verification failed", e);
                activity.runOnUiThread(() -> message("اتصال برای تأیید خرید برقرار نشد. اینترنت را بررسی کن و بازیابی اشتراک را بزن."));
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private void fetchStatus() {
        io.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(API + "/v1/bazaar/status?deviceId=" + deviceId);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(12000);
                JSONObject result = new JSONObject(read(conn.getInputStream()));
                boolean active = "active".equals(result.optString("status"));
                activity.runOnUiThread(() -> listener.onEntitlement(active,
                    result.optString("subscriptionId", ""), result.optLong("expiresAt", 0)));
            } catch (Exception e) {
                Log.w(TAG, "Subscription status unavailable", e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private static String read(InputStream stream) throws Exception {
        if (stream == null) return "{}";
        StringBuilder text = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) text.append(line);
        }
        return text.toString();
    }

    private void message(String text) {
        activity.runOnUiThread(() -> listener.onMessage(text));
    }

    void close() {
        if (connection != null) connection.disconnect();
        io.shutdown();
    }
}
