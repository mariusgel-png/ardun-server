'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { Pool } = require('pg');
const pool = new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const empty = () => ({players:{}, log:[], updated:Date.now()});
let state;
try { state = JSON.parse(fs.readFileSync(DATA_FILE,'utf8')); } catch { state = empty(); }
function save(){ const tmp=DATA_FILE+'.tmp'; fs.writeFileSync(tmp,JSON.stringify(state)); fs.renameSync(tmp,DATA_FILE); }
function send(res,code,obj){res.writeHead(code,{'content-type':'application/json; charset=utf-8','access-control-allow-origin':'*'});res.end(JSON.stringify(obj));}
function log(message){state.log.unshift({message,time:Date.now()});state.log=state.log.slice(0,30);state.updated=Date.now();save();}
function safe(p){return String(p||'').replace(/[<>&"]/g,'');}
const html = String.raw`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Die Reiche von Ardun</title><style>
*{box-sizing:border-box}body{margin:0;background:#111827;color:#e5e7eb;font:15px system-ui}header{padding:16px 20px;background:#1f2937;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}h1{font-size:22px;margin:0;color:#f5d58b}.wrap{max-width:1100px;margin:auto;padding:16px}.panel{background:#1f2937;border:1px solid #374151;border-radius:12px;padding:14px;margin-bottom:14px}.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.stats{display:flex;gap:8px;flex-wrap:wrap}.stat{background:#111827;padding:9px 12px;border-radius:8px}.muted{color:#9ca3af}button,input{font:inherit;border:0;border-radius:8px;padding:10px}button{background:#b88a43;color:#171717;font-weight:700;cursor:pointer}button:disabled{opacity:.4;cursor:not-allowed}input{background:#111827;color:white;border:1px solid #4b5563;min-width:0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}.building{background:#111827;border:1px solid #374151;border-radius:10px;padding:12px}.building h3{margin:0 0 8px}.players{display:flex;gap:8px;flex-wrap:wrap}.pill{padding:5px 9px;border-radius:20px;background:#374151}.feed{max-height:190px;overflow:auto}.feed p{margin:6px 0;border-bottom:1px solid #374151;padding-bottom:6px}.hide{display:none}footer{color:#9ca3af;text-align:center;padding:20px}
</style></head><body><header><h1>⚔ Die Reiche von Ardun</h1><div id="who" class="muted">Gemeinsame Welt</div></header><main class="wrap">
<section class="panel" id="login"><h2>Dein Reich betreten</h2><p class="muted">Wähle einen Namen. Deine Freunde treten derselben Welt bei.</p><div class="row"><input id="name" maxlength="18" placeholder="Dein Spielername"><button id="join">Welt betreten</button></div><p id="err" class="muted"></p></section>
<div id="game" class="hide">
<section class="panel"><div class="stats" id="stats"></div><p class="muted">Alle Spieler sehen dieselbe Welt. Aktionen werden direkt mit dem Server synchronisiert.</p></section>
<section class="panel"><h2>Dein Reich ausbauen</h2><div class="grid" id="buildings"></div></section>
<section class="panel"><h2>Spieler in Ardun</h2><div class="players" id="players"></div></section>
<section class="panel"><h2>Chronik</h2><div class="feed" id="feed"></div></section>
</div></main><footer>Die Reiche von Ardun · Multiplayer</footer>
<script>
let me=localStorage.getItem('ardun-player')||'', data=null, busy=false;
const $=id=>document.getElementById(id);
const defs=[['Holzfäller','🪓','holz',30,2],['Steinbruch','⛏️','stein',40,2],['Plantagen','🌾','pflanzen',35,2],['Lagerhaus','🏚️','lager',60,0],['Kaserne','🛡️','kaserne',100,0]];
async function api(url,body){let r=await fetch('/api/'+url,{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});let j=await r.json();if(!r.ok)throw Error(j.error||'Serverfehler');return j}
function render(){if(!data)return;$('login').classList.add('hide');$('game').classList.remove('hide');$('who').textContent='Angemeldet als '+me;
let p=data.players[me];$('stats').innerHTML=['🪵 Holz: '+Math.floor(p.holz),'🪨 Stein: '+Math.floor(p.stein),'🌿 Pflanzen: '+Math.floor(p.pflanzen),'🏰 Gebäude: '+p.buildings.length].map(x=>'<div class="stat">'+x+'</div>').join('');
$('buildings').innerHTML=defs.map(([n,ico,k,c,rate])=>{let count=p.buildings.filter(x=>x.type===n).length;return '<div class="building"><h3>'+ico+' '+n+'</h3><p class="muted">'+(rate?'Produziert '+rate+' '+k+' pro Minute.':'Erweitert dein Reich.')+'</p><p>Kosten: '+c+' Holz</p><p>Gebaut: '+count+'</p><button data-build="'+n+'" '+(p.holz<c?'disabled':'')+'>Bauen</button></div>'}).join('');
$('players').innerHTML=Object.values(data.players).map(x=>'<span class="pill">'+(x.name===me?'👑 ':'')+x.name+' · '+x.buildings.length+' Gebäude</span>').join('');
$('feed').innerHTML=data.log.map(x=>'<p><span class="muted">'+new Date(x.time).toLocaleTimeString('de-DE')+'</span> · '+x.message+'</p>').join('')||'<p class="muted">Noch keine Ereignisse.</p>';
document.querySelectorAll('[data-build]').forEach(b=>b.onclick=()=>act('build',{type:b.dataset.build}));
}
async function refresh(){try{data=await api('state');if(data.players[me])render();else logout()}catch(e){console.error(e)}}
async function act(action,extra){if(busy)return;busy=true;try{await api(action,{name:me,...extra});await refresh()}catch(e){alert(e.message)}finally{busy=false}}
function logout(){localStorage.removeItem('ardun-player');me='';$('game').classList.add('hide');$('login').classList.remove('hide')}
$('join').onclick=async()=>{let n=$('name').value.trim();if(!n)return $('err').textContent='Bitte gib einen Namen ein.';try{me=n;await api('join',{name:n});localStorage.setItem('ardun-player',n);await refresh()}catch(e){$('err').textContent=e.message}};
$('name').value=me; if(me)act('join',{}).then(refresh).catch(()=>logout());setInterval(refresh,2500);
</script></body></html>`;
const defs=[['Holzfäller','🪓','holz',30,2],['Steinbruch','⛏️','stein',40,2],['Plantagen','🌾','pflanzen',35,2],['Lagerhaus','🏚️','lager',60,0],['Kaserne','🛡️','kaserne',100,0]];
function accrue(p){const now=Date.now(),dt=Math.min((now-p.last)/60000,60);for(const b of p.buildings){if(b.type==='Holzfäller')p.holz+=2*dt;if(b.type==='Steinbruch')p.stein+=2*dt;if(b.type==='Plantagen')p.pflanzen+=2*dt;}p.last=now;}
function body(req){return new Promise((resolve,reject)=>{let s='';req.on('data',c=>{s+=c;if(s.length>1e5)reject(Error('Zu groß'))});req.on('end',()=>{try{resolve(JSON.parse(s||'{}'))}catch{reject(Error('Ungültige Daten'))}});req.on('error',reject)})}
const server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type'});return res.end()}
if(u.pathname==='/health')return send(res,200,{ok:true,players:Object.keys(state.players).length});
if(u.pathname==='/') {res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});const parts=[...Array.from({length:6},(_,i)=>fs.readFileSync(path.join(__dirname,'deploy','ardun',`part-${i}.br`))),...['a','b','c','d'].map(x=>fs.readFileSync(path.join(__dirname,'deploy','ardun',`part-6${x}.br`))),...['7','8'].map(i=>fs.readFileSync(path.join(__dirname,'deploy','ardun',`part-${i}.br`)))];let page=zlib.brotliDecompressSync(Buffer.concat(parts)).toString('utf8');page=page.replace(/<style>\\s*#bund[\\s\\S]*?<\\/style>\\s*<script>\\s*\\/\\* ===== Städtebund & Angriffe ===== \\*\\/[\\s\\S]*?<\\/script>/,'');return res.end(page)}
if(!u.pathname.startsWith('/api/')){res.writeHead(404);return res.end('Not found')}
try{let b=req.method==='POST'?await body(req):{},name=safe(b.name).trim();if(u.pathname==='/api/world'&&req.method==='GET'){const q=await pool.query("SELECT state, updated_at FROM public.ardun_world_state WHERE id='world'");const row=q.rows[0];return send(res,200,{state:row?row.state:null,updatedAt:row?new Date(row.updated_at).getTime():0});}if(u.pathname==='/api/world'&&req.method==='POST'){if(!b.state||typeof b.state!=='object'||Array.isArray(b.state)||!b.state.site||!b.state.res||!Array.isArray(b.state.buildings))return send(res,400,{error:'Ungültiger Spielstand.'});const q=await pool.query("INSERT INTO public.ardun_world_state (id,state,updated_at) VALUES ('world',$1::jsonb,NOW()) ON CONFLICT (id) DO UPDATE SET state=EXCLUDED.state,updated_at=NOW() RETURNING updated_at",[JSON.stringify(b.state)]);return send(res,200,{ok:true,updatedAt:new Date(q.rows[0].updated_at).getTime()});}if(u.pathname==='/api/join'&&req.method==='POST'){if(name.length<2||name.length>18) return send(res,400,{error:'Name muss 2–18 Zeichen haben.'});if(!state.players[name]){state.players[name]={name,holz:100,stein:80,pflanzen:50,buildings:[],last:Date.now()};log(name+' hat sein Reich gegründet.')}return send(res,200,{ok:true})}
if(u.pathname==='/api/state'){Object.values(state.players).forEach(accrue);save();return send(res,200,{players:state.players,log:state.log})}
if(!state.players[name])return send(res,401,{error:'Bitte zuerst der Welt beitreten.'});let p=state.players[name];accrue(p);
if(u.pathname==='/api/build'){const d=defs.find(x=>x[0]===b.type);if(!d)return send(res,400,{error:'Unbekanntes Gebäude.'});if(p.holz<d[3])return send(res,400,{error:'Nicht genug Holz.'});if(p.buildings.length>=30)return send(res,400,{error:'Maximal 30 Gebäude.'});p.holz-=d[3];p.buildings.push({type:d[0]});log(name+' hat '+d[0]+' gebaut.');return send(res,200,{ok:true})}
return send(res,404,{error:'Unbekannte Aktion.'});
}catch(e){return send(res,400,{error:e.message||'Fehler'})}});
server.listen(PORT,'0.0.0.0',()=>console.log('Ardun läuft auf '+PORT));
