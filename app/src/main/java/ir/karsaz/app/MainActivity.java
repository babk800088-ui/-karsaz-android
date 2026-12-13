package ir.karsaz.app;

import androidx.activity.ComponentActivity;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ValueCallback;
import android.webkit.JavascriptInterface;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.util.Base64;
import android.widget.Toast;
import android.print.PrintAttributes;
import android.print.PrintManager;
import java.io.OutputStream;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends ComponentActivity {
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int CREATE_FILE_REQUEST = 1002;
    private byte[] pendingFileBytes;
    private BazaarBilling bazaarBilling;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);
        bazaarBilling = new BazaarBilling(this, new BazaarBilling.Listener() {
            @Override public void onMessage(String message) {
                Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show();
            }
            @Override public void onEntitlement(boolean active, String subscriptionId, long expiresAt) {
                if (active) { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('karsaz-subscription-status',{detail:{active:true,product:'" + subscriptionId + "',expiresAt:" + expiresAt + "}}));", null); webView.postDelayed(() -> webView.reload(), 500); }
            }
        });
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        webView.addJavascriptInterface(new AppBridge(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                // Core app access is free; subscription is optional and only unlocks paid benefits.
                view.evaluateJavascript("(function(){var g=document.getElementById('karsazLicenseGate');if(g)g.remove();var n=document.getElementById('karsazTrialNotice');if(n)n.remove();})();", null);
                installSubscriptionPanel();
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try { startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST); }
                catch (Exception e) { filePathCallback = null; return false; }
                return true;
            }
        });
        webView.loadUrl("file:///android_asset/index.html");
    }

    private class AppBridge {
        @JavascriptInterface public void subscribe(String productId) {
            if (bazaarBilling != null) bazaarBilling.subscribe(productId);
        }
        @JavascriptInterface public void restoreSubscriptions() {
            if (bazaarBilling != null) bazaarBilling.restoreSubscriptions();
        }
        @JavascriptInterface public String getDeviceId() {
            String id = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
            return id == null ? "" : id;
        }

        @JavascriptInterface public String requestLicense(String baseUrl, String path, String body) {
            HttpURLConnection connection = null;
            try {
                URL base = new URL(baseUrl);
                if (!"https".equalsIgnoreCase(base.getProtocol()) ||
                    !"karsaz-license-api.babak800088.workers.dev".equalsIgnoreCase(base.getHost()) ||
                    path == null || !path.startsWith("/") || path.startsWith("//")) {
                    return "{\"ok\":false,\"error\":\"invalid_request\"}";
                }
                URL target = new URL(baseUrl.replaceAll("/+$", "") + path);
                connection = (HttpURLConnection) target.openConnection();
                connection.setRequestMethod(body == null || body.isEmpty() ? "GET" : "POST");
                connection.setConnectTimeout(12000);
                connection.setReadTimeout(12000);
                connection.setUseCaches(false);
                connection.setRequestProperty("Accept", "application/json");
                if (body != null && !body.isEmpty()) {
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    try (OutputStream out = connection.getOutputStream()) {
                        out.write(body.getBytes(StandardCharsets.UTF_8));
                    }
                }
                int status = connection.getResponseCode();
                InputStream stream = status >= 200 && status < 400 ? connection.getInputStream() : connection.getErrorStream();
                if (stream == null) return "{\"ok\":false,\"error\":\"http_" + status + "\"}";
                StringBuilder response = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) response.append(line);
                }
                return response.toString();
            } catch (Exception e) {
                String detail = e.getClass().getSimpleName();
                return "{\"ok\":false,\"error\":\"network_error\",\"detail\":\"" + detail + "\"}";
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
        @JavascriptInterface public void saveFile(String name, String mime, String base64) {
            runOnUiThread(() -> {
                try {
                    pendingFileBytes = Base64.decode(base64, Base64.DEFAULT);
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType(mime == null ? "application/octet-stream" : mime);
                    intent.putExtra(Intent.EXTRA_TITLE, name == null ? "karsaz-export" : name.replaceAll("[^A-Za-z0-9._-]", "_"));
                    startActivityForResult(intent, CREATE_FILE_REQUEST);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "آماده‌سازی فایل ناموفق بود", Toast.LENGTH_LONG).show();
                }
            });
        }
        @JavascriptInterface public void printPage() {
            runOnUiThread(() -> {
                try {
                    PrintManager manager = (PrintManager) getSystemService(PRINT_SERVICE);
                    manager.print("گزارش کارساز", webView.createPrintDocumentAdapter("گزارش کارساز"), new PrintAttributes.Builder().build());
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "چاپ در این دستگاه در دسترس نیست", Toast.LENGTH_LONG).show();
                }
            });
        }
    }

    private void installSubscriptionPanel() {
        String script = "(function(){if(document.getElementById('karsaz-subscription-launcher'))return;var b=document.createElement('button');b.id='karsaz-subscription-launcher';b.textContent='خرید / تمدید اشتراک';b.style.cssText='position:fixed;z-index:2147483646;bottom:12px;left:12px;border:0;border-radius:24px;padding:12px 18px;background:#1769aa;color:#fff;font:bold 14px sans-serif;box-shadow:0 3px 12px #0005';var p=document.createElement('div');p.id='karsaz-subscription-panel';p.style.cssText='display:none;position:fixed;z-index:2147483647;inset:0;background:#0008;align-items:center;justify-content:center;padding:20px;direction:rtl;font-family:sans-serif';p.innerHTML='<div style=\"background:white;color:#222;border-radius:16px;padding:20px;width:min(340px,100%);box-shadow:0 8px 32px #0005\"><h3 style=\"margin:0 0 8px\">اشتراک کارساز</h3><p style=\"font-size:13px;color:#555\">برای استفاده بدون محدودیت، یکی از اشتراک‌ها را انتخاب کن.</p><button id=\"karsaz-month\" style=\"width:100%;padding:13px;margin:6px 0;border:0;border-radius:10px;background:#1769aa;color:white;font-size:15px\">اشتراک ماهانه — ۹۹ هزار تومان</button><button id=\"karsaz-year\" style=\"width:100%;padding:13px;margin:6px 0;border:0;border-radius:10px;background:#1769aa;color:white;font-size:15px\">اشتراک سالانه — ۹۹۰ هزار تومان</button><button id=\"karsaz-restore\" style=\"width:100%;padding:11px;margin-top:8px;border:1px solid #bbb;border-radius:10px;background:white;color:#222\">بازیابی خرید قبلی</button><button id=\"karsaz-close\" style=\"width:100%;padding:9px;margin-top:5px;border:0;background:transparent;color:#555\">بستن</button></div>';document.body.appendChild(p);document.body.appendChild(b);b.onclick=function(){p.style.display='flex'};p.onclick=function(e){if(e.target===p)p.style.display='none'};document.getElementById('karsaz-close').onclick=function(){p.style.display='none'};document.getElementById('karsaz-month').onclick=function(){AndroidBridge.subscribe('karsaz_monthly_30d')};document.getElementById('karsaz-year').onclick=function(){AndroidBridge.subscribe('karsaz_yearly_365d')};document.getElementById('karsaz-restore').onclick=function(){AndroidBridge.restoreSubscriptions()};})();";
        webView.evaluateJavascript(script, null);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && filePathCallback != null) {
            filePathCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            filePathCallback = null;
        } else if (requestCode == CREATE_FILE_REQUEST) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingFileBytes != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    if (out != null) out.write(pendingFileBytes);
                    Toast.makeText(this, "فایل ذخیره شد", Toast.LENGTH_LONG).show();
                } catch (Exception e) {
                    Toast.makeText(this, "ذخیره فایل ناموفق بود", Toast.LENGTH_LONG).show();
                }
            }
            pendingFileBytes = null;
        }
    }

    @Override protected void onDestroy() {
        if (bazaarBilling != null) bazaarBilling.close();
        if (webView != null) webView.destroy();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}