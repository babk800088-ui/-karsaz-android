const API="https://pardakht.cafebazaar.ir/devapi/v2";
const PACKAGE="ir.karsaz.app.v30";
const PRODUCTS=new Set(["karsaz_monthly_30d","karsaz_yearly_365d"]);
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type,Authorization","Cache-Control":"no-store"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8"}});
const sha=async s=>{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")};
async function key(env){const m=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.BAZAAR_CLIENT_SECRET),"HKDF",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:new TextEncoder().encode("karsaz-bazaar-token-v1"),info:new TextEncoder().encode("refresh-token-encryption")},m,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])}
async function decrypt(env,packed){const p=JSON.parse(packed),k=await key(env);const b=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(p.iv)},k,new Uint8Array(p.data));return JSON.parse(new TextDecoder().decode(b))}
async function encrypt(env,value){const k=await key(env),iv=crypto.getRandomValues(new Uint8Array(12));const b=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,new TextEncoder().encode(JSON.stringify(value)));return JSON.stringify({iv:[...iv],data:[...new Uint8Array(b)]})}
export async function getBazaarEntitlement(env,deviceId){const row=await env.DB.prepare("SELECT token_hash,subscription_id,expires_at,auto_renewing,encrypted_purchase_token FROM bazaar_subscriptions WHERE device_id=? ORDER BY expires_at DESC LIMIT 1").bind(deviceId).first();if(!row)return null;let expiry=row.expires_at,paymentState=1,auto=!!row.auto_renewing;try{const purchaseToken=await decrypt(env,row.encrypted_purchase_token);const p="/api/applications/"+encodeURIComponent(PACKAGE)+"/subscriptions/"+encodeURIComponent(row.subscription_id)+"/purchases/"+encodeURIComponent(purchaseToken)+"/";const d=await bazaarGet(env,p);expiry=Number(d.expiryTimeMillis||d.expiry_time_millis||0);paymentState=Number(d.paymentState??d.payment_state??1);auto=d.autoRenewing===true||d.auto_renewing===true;await env.DB.prepare("UPDATE bazaar_subscriptions SET expires_at=?,payment_state=?,auto_renewing=?,updated_at=? WHERE token_hash=?").bind(expiry,paymentState,auto?1:0,Date.now(),row.token_hash).run();}catch(e){if(expiry<=Date.now())return null;}if(expiry<=Date.now()||paymentState===0)return null;return {subscriptionId:row.subscription_id,expiresAt:expiry,autoRenewing:auto};}
async function tokens(env){const row=await env.DB.prepare("SELECT encrypted_tokens FROM bazaar_oauth_tokens WHERE id=1").first();if(!row)throw new Error("bazaar_not_connected");let t=await decrypt(env,row.encrypted_tokens);if(!t.access_token||!t.refresh_token)throw new Error("invalid_stored_token");if(!t.expires_at||t.expires_at<Date.now()+60000){const form=new URLSearchParams({grant_type:"refresh_token",client_id:env.BAZAAR_CLIENT_ID,client_secret:env.BAZAAR_CLIENT_SECRET,refresh_token:t.refresh_token});const r=await fetch(API+"/auth/token/",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form});const d=await r.json().catch(()=>null);if(!r.ok||!d?.access_token)throw new Error("bazaar_token_refresh_failed");t={access_token:d.access_token,refresh_token:d.refresh_token||t.refresh_token,expires_at:Date.now()+(Number(d.expires_in)||3600)*1000};await env.DB.prepare("UPDATE bazaar_oauth_tokens SET encrypted_tokens=?,updated_at=? WHERE id=1").bind(await encrypt(env,t),Date.now()).run()}return t.access_token}
async function bazaarGet(env,path){const access=await tokens(env);const u=new URL(API+path);u.searchParams.set("access_token",access);const r=await fetch(u.toString(),{headers:{Accept:"application/json"}});const d=await r.json().catch(()=>null);if(!r.ok||!d)throw new Error("bazaar_validation_failed");return d}
function validDevice(s){return typeof s==="string"&&/^[a-fA-F0-9-]{16,80}$/.test(s)}
export async function bazaarRoute(request,env,url){
 if(request.method==="POST"&&url.pathname==="/v1/bazaar/verify"){
  let b;try{b=await request.json()}catch{return json({ok:false,error:"invalid_json"},400)}
  const {deviceId,subscriptionId,purchaseToken}=b||{};
  if(!validDevice(deviceId)||!PRODUCTS.has(subscriptionId)||typeof purchaseToken!=="string"||purchaseToken.length<8||purchaseToken.length>4096)return json({ok:false,error:"invalid_input"},400);
  try{
   const tokenHash=await sha(purchaseToken);
   const existing=await env.DB.prepare("SELECT device_id FROM bazaar_subscriptions WHERE token_hash=?").bind(tokenHash).first();
   if(existing&&existing.device_id!==deviceId)return json({ok:false,error:"purchase_bound_to_another_device"},403);
   const p="/api/applications/"+encodeURIComponent(PACKAGE)+"/subscriptions/"+encodeURIComponent(subscriptionId)+"/purchases/"+encodeURIComponent(purchaseToken)+"/";
   const d=await bazaarGet(env,p);
   const expiry=Number(d.expiryTimeMillis||d.expiry_time_millis||0);
   const paymentState=Number(d.paymentState??d.payment_state??1);
   const active=expiry>Date.now()&&paymentState!==0;
   if(!active)return json({ok:false,status:"inactive",expiresAt:expiry||null},403);
   const now=Date.now();
   await env.DB.prepare("INSERT INTO bazaar_subscriptions(token_hash,device_id,subscription_id,expires_at,payment_state,auto_renewing,order_id,encrypted_purchase_token,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET expires_at=excluded.expires_at,payment_state=excluded.payment_state,auto_renewing=excluded.auto_renewing,order_id=excluded.order_id,encrypted_purchase_token=excluded.encrypted_purchase_token,updated_at=excluded.updated_at").bind(tokenHash,deviceId,subscriptionId,expiry,paymentState,d.autoRenewing===true||d.auto_renewing===true?1:0,String(d.orderId||d.order_id||""),await encrypt(env,purchaseToken),now).run();
   return json({ok:true,status:"active",subscriptionId,expiresAt:expiry,autoRenewing:d.autoRenewing===true||d.auto_renewing===true,serverTime:now});
  }catch(e){return json({ok:false,error:e.message==="bazaar_not_connected"?"bazaar_not_connected":"verification_unavailable"},503)}
 }
 if(request.method==="GET"&&url.pathname==="/v1/bazaar/status"){
  const deviceId=url.searchParams.get("deviceId");if(!validDevice(deviceId))return json({ok:false,error:"invalid_device"},400);
  const entitlement=await getBazaarEntitlement(env,deviceId);
  if(!entitlement)return json({ok:true,status:"inactive",serverTime:Date.now()});
  return json({ok:true,status:"active",...entitlement,serverTime:Date.now()});
 }
 return null;
}
