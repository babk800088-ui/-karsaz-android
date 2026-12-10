import { bazaarRoute, getBazaarEntitlement } from "./bazaar.js";
const DAY=86400000,TRIAL_DAYS=7;
const BAZAAR_REDIRECT_URI="https://karsaz-license-api.babak800088.workers.dev/v1/bazaar/oauth/callback";
function randomState(){return [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,"0")).join("")}
function b64url(bytes){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"")}
async function stateKey(env){return crypto.subtle.importKey("raw",new TextEncoder().encode(env.BAZAAR_CLIENT_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"])}
async function createOAuthState(env){const payload=String(Date.now())+"."+randomState(),bytes=new TextEncoder().encode(payload),key=await stateKey(env),sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,bytes));return b64url(bytes)+"."+b64url(sig)}
async function diagnoseOAuthState(env,state){try{if(!env.BAZAAR_CLIENT_SECRET)return "secret_missing";if(typeof state!=="string"||state.length>512)return "state_invalid_length";const parts=state.split(".");if(parts.length!==2)return "state_parts_invalid";const decode=s=>{let v=String(s).replace(/ /g,"+").replace(/-/g,"+").replace(/_/g,"/");if(!/^[A-Za-z0-9+/]*={0,2}$/.test(v))throw new Error("invalid_base64_chars");v=v.replace(/=+$/,"");if(v.length%4===1)throw new Error("invalid_base64_length");const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",out=new Uint8Array(Math.floor(v.length*6/8));let acc=0,bits=0,j=0;for(const ch of v){const n=alphabet.indexOf(ch);if(n<0)throw new Error("invalid_base64_chars");acc=(acc<<6)|n;bits+=6;if(bits>=8){bits-=8;out[j++]=(acc>>bits)&255;}}return out;};let payload,sig;try{payload=decode(parts[0]);sig=decode(parts[1])}catch{return "state_base64_invalid"}if(sig.length!==32)return "signature_length_invalid";const key=await stateKey(env);if(!await crypto.subtle.verify("HMAC",key,sig,payload))return "signature_mismatch";const value=new TextDecoder().decode(payload),i=value.indexOf(".");if(i<1)return "payload_invalid";const issued=Number(value.slice(0,i)),nonce=value.slice(i+1),age=Date.now()-issued;if(!Number.isFinite(issued)||!/^[a-f0-9]{64}$/.test(nonce))return "payload_invalid";if(age< -60000)return "state_from_future";if(age>30*60*1000)return "state_expired";return "ok"}catch{return "diagnostic_exception"}}
async function verifyOAuthState(env,state){return (await diagnoseOAuthState(env,state))==="ok"}
async function oauthSelfTest(env){try{if(!env.BAZAAR_CLIENT_ID||!env.BAZAAR_CLIENT_SECRET)return false;const sample=await createOAuthState(env);return await verifyOAuthState(env,sample)}catch{return false}}
async function tokenCipherKey(env){
 const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.BAZAAR_CLIENT_SECRET),"HKDF",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:new TextEncoder().encode("karsaz-bazaar-token-v1"),info:new TextEncoder().encode("refresh-token-encryption")},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function encryptToken(env,value){
 const key=await tokenCipherKey(env),iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(value));
 return JSON.stringify({iv:[...iv],data:[...new Uint8Array(ciphertext)]});
}
async function bazaarConnect(env){
 if(!env.BAZAAR_CLIENT_ID||!env.BAZAAR_CLIENT_SECRET)return reply({ok:false,error:"bazaar_oauth_not_configured"},503);
 const state=await createOAuthState(env);
 const u=new URL("https://pardakht.cafebazaar.ir/devapi/v2/auth/authorize/");
 u.searchParams.set("response_type","code");u.searchParams.set("access_type","offline");
 u.searchParams.set("redirect_uri",BAZAAR_REDIRECT_URI);u.searchParams.set("client_id",env.BAZAAR_CLIENT_ID);
 u.searchParams.set("scope","androidpublisher");u.searchParams.set("state",state);
 return reply({ok:true,authorizationUrl:u.toString(),expiresInSeconds:1800});
}
async function bazaarCallback(request,env,url){
 const code=url.searchParams.get("code"),state=url.searchParams.get("state");
 if(url.searchParams.has("error"))return new Response("اتصال کافه‌بازار لغو یا رد شد. می‌توانید این صفحه را ببندید.",{status:400,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
 if(!code||!state||code.length>2048||state.length>256)return new Response("درخواست بازگشت نامعتبر است.",{status:400});
 const now=Date.now();
 const stateCheck=await diagnoseOAuthState(env,state);if(stateCheck!=="ok"){const messages={secret_missing:"کلید محرمانه OAuth روی سرور تنظیم نیست.",state_invalid_length:"طول پارامتر امنیتی نامعتبر است.",state_parts_invalid:"ساختار پارامتر امنیتی نامعتبر است.",state_base64_invalid:"کدگذاری پارامتر امنیتی خراب شده است.",signature_length_invalid:"طول امضای امنیتی نامعتبر است.",signature_mismatch:"امضای امنیتی با کلید فعلی سرور مطابقت ندارد؛ احتمالاً کلید OAuth تغییر کرده یا نسخه‌های متفاوت سرور درگیر هستند.",payload_invalid:"محتوای پارامتر امنیتی نامعتبر است.",state_from_future:"زمان ایجاد کد امنیتی معتبر نیست.",state_expired:"کد امنیتی منقضی شده است.",diagnostic_exception:"بررسی امنیتی سرور با خطا روبه‌رو شد."};return new Response((messages[stateCheck]||"کد امنیتی نامعتبر است.")+" کد تشخیصی: "+stateCheck,{status:400,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});}
 const form=new URLSearchParams({grant_type:"authorization_code",code,client_id:env.BAZAAR_CLIENT_ID,client_secret:env.BAZAAR_CLIENT_SECRET,redirect_uri:BAZAAR_REDIRECT_URI});
 const response=await fetch("https://pardakht.cafebazaar.ir/devapi/v2/auth/token/",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form.toString()});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data?.access_token||!data?.refresh_token)return new Response("دریافت مجوز از کافه‌بازار موفق نبود. اتصال را دوباره انجام دهید.",{status:502,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
 const encrypted=await encryptToken(env,JSON.stringify({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:now+(Number(data.expires_in)||3600)*1000}));
 await env.DB.prepare("INSERT INTO bazaar_oauth_tokens(id,encrypted_tokens,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET encrypted_tokens=excluded.encrypted_tokens,updated_at=excluded.updated_at").bind(encrypted,now).run();
 return new Response("اتصال کافه‌بازار با موفقیت برقرار شد. این صفحه را می‌توانید ببندید.",{status:200,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
}

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Max-Age":"86400"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}})}
async function digest(value){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function randomKey(){return "KAR-"+[...crypto.getRandomValues(new Uint8Array(24))].map(x=>x.toString(16).padStart(2,"0")).join("").toUpperCase()}
function validDevice(id){return typeof id==="string"&&/^[a-fA-F0-9-]{16,80}$/.test(id)}
async function status(request,env){
 const id=new URL(request.url).searchParams.get("deviceId");if(!validDevice(id))return reply({ok:false,error:"invalid_device"},400);
 const now=Date.now(),a=await env.DB.prepare("SELECT l.id,l.status,l.expires_at FROM activations a JOIN licenses l ON l.id=a.license_id WHERE a.device_id=? AND l.status='active' LIMIT 1").bind(id).first();
 if(a&&(!a.expires_at||a.expires_at>now)){await env.DB.prepare("UPDATE activations SET last_seen=? WHERE device_id=?").bind(now,id).run();return reply({ok:true,status:"active",expiresAt:a.expires_at||null,serverTime:now})}
 const sub=await getBazaarEntitlement(env,id);
 if(sub)return reply({ok:true,status:"active",source:"bazaar",...sub,serverTime:now});
 let t=await env.DB.prepare("SELECT started_at,expires_at FROM trials WHERE device_id=?").bind(id).first();
 if(!t){
  const end=now+TRIAL_DAYS*DAY;
  await env.DB.prepare("INSERT INTO trials(device_id,started_at,expires_at,last_seen) VALUES(?,?,?,?) ON CONFLICT(device_id) DO NOTHING").bind(id,now,end,now).run();
  t=await env.DB.prepare("SELECT started_at,expires_at FROM trials WHERE device_id=?").bind(id).first();
 }
 await env.DB.prepare("UPDATE trials SET last_seen=? WHERE device_id=?").bind(now,id).run();
 return t.expires_at>now?reply({ok:true,status:"trial",expiresAt:t.expires_at,serverTime:now,trialDays:TRIAL_DAYS}):reply({ok:true,status:"expired",expiresAt:t.expires_at,serverTime:now})
}
async function activate(request,env){
 let body;try{body=await request.json()}catch{return reply({ok:false,error:"invalid_json"},400)}
 const {deviceId,licenseKey}=body||{};if(!validDevice(deviceId)||typeof licenseKey!=="string"||licenseKey.length<20||licenseKey.length>100)return reply({ok:false,error:"invalid_input"},400);
 const hash=await digest(licenseKey.trim().toUpperCase()),now=Date.now();
 const l=await env.DB.prepare("SELECT id,status,max_devices,expires_at FROM licenses WHERE key_hash=?").bind(hash).first();
 if(l&&l.status==="active"&&(!l.expires_at||l.expires_at>now)){
  const old=await env.DB.prepare("SELECT id FROM activations WHERE license_id=? AND device_id=?").bind(l.id,deviceId).first();
  if(!old){const n=await env.DB.prepare("SELECT COUNT(*) AS n FROM activations WHERE license_id=?").bind(l.id).first();if((n?.n||0)>=l.max_devices)return reply({ok:false,error:"device_limit"},403);await env.DB.prepare("INSERT INTO activations(license_id,device_id,activated_at,last_seen) VALUES(?,?,?,?)").bind(l.id,deviceId,now,now).run()}
  else await env.DB.prepare("UPDATE activations SET last_seen=? WHERE id=?").bind(now,old.id).run();
  return reply({ok:true,status:"active",expiresAt:l.expires_at||null,serverTime:now})
 }
 const trialKey=await env.DB.prepare("SELECT id,used_at FROM trial_keys WHERE key_hash=?").bind(hash).first();
 if(!trialKey||trialKey.used_at)return reply({ok:false,error:"invalid_or_used_key"},403);
 const previous=await env.DB.prepare("SELECT expires_at FROM trials WHERE device_id=?").bind(deviceId).first();
 if(previous)return reply({ok:false,error:"trial_already_used"},403);
 const end=now+TRIAL_DAYS*DAY;
 const claimed=await env.DB.prepare("UPDATE trial_keys SET used_at=?,device_id=? WHERE id=? AND used_at IS NULL").bind(now,deviceId,trialKey.id).run();
 if((claimed.meta?.changes||0)!==1)return reply({ok:false,error:"invalid_or_used_key"},403);
 await env.DB.prepare("INSERT INTO trials(device_id,started_at,expires_at,last_seen) VALUES(?,?,?,?)").bind(deviceId,now,end,now).run();
 return reply({ok:true,status:"trial",expiresAt:end,serverTime:now,trialDays:TRIAL_DAYS})
}
async function admin(request,env,url){
 if(!env.ADMIN_SECRET||request.headers.get("Authorization")!=="Bearer "+env.ADMIN_SECRET)return reply({ok:false,error:"unauthorized"},401);
 if(request.method==="POST"&&url.pathname==="/admin/trials"){
  const key=randomKey(),hash=await digest(key),now=Date.now();
  const r=await env.DB.prepare("INSERT INTO trial_keys(key_hash,created_at) VALUES(?,?)").bind(hash,now).run();
  return reply({ok:true,trialId:r.meta.last_row_id,trialKey:key,trialDays:TRIAL_DAYS},201)
 }
 if(request.method==="POST"&&url.pathname==="/admin/licenses"){
  let b;try{b=await request.json()}catch{return reply({ok:false,error:"invalid_json"},400)}
  const max=Math.max(1,Math.min(10,Number(b?.maxDevices)||1)),days=b?.days==null?null:Math.max(1,Math.min(3650,Number(b.days)||1)),key=randomKey(),hash=await digest(key),now=Date.now(),expires=days?now+days*DAY:null;
  const r=await env.DB.prepare("INSERT INTO licenses(key_hash,status,max_devices,created_at,expires_at) VALUES(?,'active',?,?,?)").bind(hash,max,now,expires).run();
  return reply({ok:true,licenseId:r.meta.last_row_id,licenseKey:key,maxDevices:max,expiresAt:expires},201)
 }
 const m=url.pathname.match(/^\/admin\/licenses\/(\d+)\/revoke$/);if(request.method==="POST"&&m){await env.DB.prepare("UPDATE licenses SET status='revoked' WHERE id=?").bind(Number(m[1])).run();return reply({ok:true,status:"revoked"})}
 return reply({ok:false,error:"not_found"},404)
}
export default {async fetch(request,env){const u=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});try{const bazaarResponse=await bazaarRoute(request,env,u);if(bazaarResponse)return bazaarResponse;if(request.method==="GET"&&u.pathname==="/v1/bazaar/connect")return await bazaarConnect(env);
if(request.method==="GET"&&u.pathname==="/v1/bazaar/oauth/diagnostic")return reply({ok:true,worker:"karsaz-oauth-diagnostic-v1",clientIdConfigured:!!env.BAZAAR_CLIENT_ID,clientSecretConfigured:!!env.BAZAAR_CLIENT_SECRET,redirectUri:BAZAAR_REDIRECT_URI,selfTest:await oauthSelfTest(env)});if(request.method==="GET"&&u.pathname==="/v1/bazaar/oauth/callback")return await bazaarCallback(request,env,u);
if(request.method==="GET"&&u.pathname==="/v1/status")return await status(request,env);if(request.method==="POST"&&u.pathname==="/v1/activate")return await activate(request,env);if(u.pathname.startsWith("/admin/"))return await admin(request,env,u);return reply({ok:false,error:"not_found"},404)}catch(e){return reply({ok:false,error:"server_error"},500)}}};
