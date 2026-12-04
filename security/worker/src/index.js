const DAY=86400000,TRIAL_DAYS=7;
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Max-Age":"86400"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}})}
async function digest(value){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function randomKey(){return "KAR-"+[...crypto.getRandomValues(new Uint8Array(24))].map(x=>x.toString(16).padStart(2,"0")).join("").toUpperCase()}
function validDevice(id){return typeof id==="string"&&/^[a-fA-F0-9-]{16,80}$/.test(id)}
async function status(request,env){
 const id=new URL(request.url).searchParams.get("deviceId");if(!validDevice(id))return reply({ok:false,error:"invalid_device"},400);
 const now=Date.now(),a=await env.DB.prepare("SELECT l.id,l.status,l.expires_at FROM activations a JOIN licenses l ON l.id=a.license_id WHERE a.device_id=? AND l.status='active' LIMIT 1").bind(id).first();
 if(a&&(!a.expires_at||a.expires_at>now)){await env.DB.prepare("UPDATE activations SET last_seen=? WHERE device_id=?").bind(now,id).run();return reply({ok:true,status:"active",expiresAt:a.expires_at||null,serverTime:now})}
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
export default {async fetch(request,env){const u=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});try{if(request.method==="GET"&&u.pathname==="/v1/status")return await status(request,env);if(request.method==="POST"&&u.pathname==="/v1/activate")return await activate(request,env);if(u.pathname.startsWith("/admin/"))return await admin(request,env,u);return reply({ok:false,error:"not_found"},404)}catch(e){return reply({ok:false,error:"server_error"},500)}}};
