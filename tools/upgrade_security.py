from pathlib import Path
import os
p=Path("app/src/main/assets/index.html")
s=p.read_text(encoding="utf-8")
api=os.environ.get("KARSAZ_LICENSE_API_URL","").strip().rstrip("/")
if api and not api.startswith(("https://","http://")):
    api="https://"+api
css="""
<style id="karsaz-license-style">
#karsazLicenseGate{position:fixed;inset:0;z-index:2147483000;background:#0b1220;color:#f8fafc;display:flex;align-items:center;justify-content:center;padding:22px;font-family:inherit}
#karsazLicenseGate .license-card{width:min(100%,420px);background:#172235;border:1px solid #334155;border-radius:18px;padding:24px;box-shadow:0 18px 60px #0008}
#karsazLicenseGate h2{margin:0 0 12px;font-size:22px}
#karsazLicenseGate p{line-height:1.9;color:#cbd5e1}
#karsazLicenseGate input{box-sizing:border-box;width:100%;padding:13px;border-radius:10px;border:1px solid #64748b;background:#0f172a;color:white;font-size:16px;direction:ltr;margin:8px 0}
#karsazLicenseGate button{width:100%;padding:13px;border:0;border-radius:10px;background:#16a34a;color:white;font-weight:700;font-size:16px;margin-top:10px}
#karsazLicenseGate button.secondary{background:#334155}
#karsazLicenseGate .license-error{color:#fca5a5;min-height:24px}
#karsazLicenseGate[hidden]{display:none}
#karsazTrialNotice{position:fixed;top:0;left:0;right:0;z-index:2147482000;background:#fff7d6;color:#713f12;border-bottom:1px solid #facc15;padding:10px 14px;text-align:center;font-size:14px;font-weight:700;line-height:1.7;box-shadow:0 2px 8px #0002}
#karsazTrialNotice[hidden]{display:none}
</style>
"""
markup="""
<div id="karsazLicenseGate"><div class="license-card">
<h2>فعال‌سازی کارساز</h2><p id="karsazLicenseMessage">در حال بررسی مجوز این دستگاه...</p>
<p id="karsazLicenseExpiry"></p><input id="karsazLicenseKey" type="text" autocomplete="off" placeholder="کد آزمایشی یا خرید" aria-label="کد فعال‌سازی" hidden>
<button id="karsazActivateButton" hidden>فعال‌سازی</button><button id="karsazRetryButton" class="secondary" hidden>تلاش دوباره</button>
<p id="karsazLicenseError" class="license-error" role="alert"></p></div></div>
<div id="karsazTrialNotice" hidden role="status" aria-live="polite"></div>
"""
script=r"""
<script id="karsaz-license-client">
(()=>{
 const API=__API__;
 const notice=document.getElementById('karsazTrialNotice');
 const gate=document.getElementById('karsazLicenseGate'),msg=document.getElementById('karsazLicenseMessage'),expiry=document.getElementById('karsazLicenseExpiry'),key=document.getElementById('karsazLicenseKey'),activate=document.getElementById('karsazActivateButton'),retry=document.getElementById('karsazRetryButton'),error=document.getElementById('karsazLicenseError');
 const device=()=>window.AndroidBridge&&AndroidBridge.getDeviceId?AndroidBridge.getDeviceId():'';
 const fmt=t=>{try{return new Date(t).toLocaleDateString('fa-IR')}catch(e){return ''}};
 function showError(t){error.textContent=t||'ارتباط با سامانه فعال‌سازی برقرار نشد.';retry.hidden=false}
 function unlock(d){msg.textContent=d.status==='trial'?'نسخه آزمایشی کارساز فعال است.':'کارساز با موفقیت فعال شد.';expiry.textContent=d.expiresAt?'اعتبار تا: '+fmt(d.expiresAt):'مجوز دائمی';if(d.status==='trial'&&d.expiresAt){const left=Math.max(0,Math.ceil((new Date(d.expiresAt).getTime()-Date.now())/86400000));notice.textContent='نسخه آزمایشی کارساز | '+(left>0?left+' روز باقی مانده':'کمتر از یک روز باقی مانده')+' | پایان مهلت: '+fmt(d.expiresAt);notice.hidden=false}else{notice.hidden=true}setTimeout(()=>{gate.hidden=true},700)}
 async function request(path,body){let d;if(window.AndroidBridge&&AndroidBridge.requestLicense){const raw=AndroidBridge.requestLicense(API,path,body?JSON.stringify(body):'');try{d=JSON.parse(raw)}catch(e){throw new Error('invalid_server_response')}}else{const o=body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{method:'GET'};const r=await fetch(API+path,o);d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'request_failed')}if(!d.ok)throw new Error((d.error||'request_failed')+(d.detail?':'+d.detail:''));return d}
 async function check(){error.textContent='';retry.hidden=true;key.hidden=true;activate.hidden=true;if(!API){msg.textContent='سامانه فعال‌سازی هنوز به سرور متصل نشده است.';showError('این نسخه برای عرضه آماده نیست؛ نشانی سرور باید در تنظیمات ساخت ثبت شود.');return}
 const id=device();if(!id){msg.textContent='شناسه امن دستگاه در دسترس نیست.';showError('این برنامه باید در نسخه اندروید اجرا شود.');return}
 msg.textContent='در حال بررسی مجوز...';try{const d=await request('/v1/status?deviceId='+encodeURIComponent(id));if(d.status==='trial'||d.status==='active'){unlock(d);return}if(d.status==='expired'){msg.textContent='مهلت آزمایشی این دستگاه به پایان رسیده است. کد اشتراک را وارد کنید.';key.placeholder='کد اشتراک';key.hidden=false;activate.hidden=false;expiry.textContent=d.expiresAt?'پایان مهلت: '+fmt(d.expiresAt):'';return}msg.textContent='سرور فعال‌سازی هنوز به نسخه جدید به‌روزرسانی نشده است. لطفاً بعداً دوباره تلاش کنید.';showError('شروع خودکار آزمایش ۷روزه در نسخه جدید سرور فعال می‌شود.')}
 catch(e){showError(e.message==='network_error'?'ارتباط مستقیم با سرور برقرار نشد؛ اینترنت گوشی یا دسترسی شبکه را بررسی کن.':e.message==='invalid_request'?'نشانی سرور فعال‌سازی معتبر نیست.':'بررسی مجوز انجام نشد: '+e.message)}}
 activate.addEventListener('click',async()=>{const licenseKey=key.value.trim();if(!licenseKey){showError('کد فعال‌سازی را وارد کنید.');return}activate.disabled=true;error.textContent='';try{const d=await request('/v1/activate',{deviceId:device(),licenseKey});if(d.status==='active')unlock(d)}catch(e){showError(e.message==='device_limit'?'این مجوز روی تعداد دستگاه مجاز فعال شده است.':e.message==='trial_already_used'?'مهلت آزمایشی قبلاً روی این دستگاه استفاده شده است.':'کد نامعتبر است، قبلاً استفاده شده یا اعتبار آن پایان یافته.')}finally{activate.disabled=false}});
 retry.addEventListener('click',check);check();
})();
</script>
""".replace("__API__",repr(api))
if 'id="karsazLicenseGate"' not in s:
 if "</head>" not in s or "<body" not in s or "</body>" not in s: raise SystemExit("Unexpected HTML layout; license gate was not injected.")
 s=s.replace("</head>",css+"\n</head>",1)
 i=s.lower().rfind("</body>")
 s=s[:i]+markup+"\n"+script+"\n"+s[i:]
p.write_text(s,encoding="utf-8")
print("License gate injected; API configured:",bool(api))
