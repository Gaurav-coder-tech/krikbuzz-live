const http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto')
const {WebSocketServer}=require('ws')
const {deliver,next,points,buckets}=require('./game')
const {abusive,comment,answer}=require('./ai')
const db=new (require('node:sqlite').DatabaseSync)(process.env.DB_PATH||'match.db')
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt TEXT,hash TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS predictions(uid INTEGER,round INTEGER,innings INTEGER,over INTEGER,bucket TEXT,points INTEGER,PRIMARY KEY(uid,round,innings,over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,uid INTEGER,text TEXT,time INTEGER);`)
const sql=q=>db.prepare(q)
const digest=t=>crypto.createHash('sha256').update(t).digest('hex')
const hash=async(p,s)=>(await require('node:util').promisify(crypto.scrypt)(p,s,64)).toString('hex')
const hub=new WebSocketServer({noServer:true,maxPayload:2048})
function broadcast(msg){
 const data=JSON.stringify(msg)
 for(const c of hub.clients)if(c.readyState===1){
 if(c.bufferedAmount>4e6)c.terminate()
 else c.send(data)
 }
}
let last=JSON.parse(sql('SELECT data FROM balls ORDER BY seq DESC LIMIT 1').get()?.data||'null')
const history=seq=>sql('SELECT data FROM balls WHERE seq>? ORDER BY seq').all(seq).map(r=>JSON.parse(r.data))
const board=()=>sql('SELECT uid as userId,name,coalesce(sum(points),0) as points FROM predictions JOIN users ON users.id=uid GROUP BY uid ORDER BY points DESC,uid LIMIT 100').all()
function tick(seed=false){
 const b=deliver(last)
 db.exec('BEGIN IMMEDIATE')
 try{
 sql('INSERT INTO balls VALUES(?,?)').run(b.seq,JSON.stringify(b))
 if(b.overEnd||b.end)for(const bucket of buckets)
 sql('UPDATE predictions SET points=? WHERE round=? AND innings=? AND over=? AND bucket=?').run(points(bucket,b.overRuns),b.round,b.innings,b.over,bucket)
 db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
 last=b
 broadcast(b)
 if(b.overEnd||b.end)broadcast({type:'leaderboard',leaderboard:board()})
 if(!seed)comment(b).then(line=>{
 if(!line)return
 b.commentary=line
 sql('UPDATE balls SET data=? WHERE seq=?').run(JSON.stringify(b),b.seq)
 broadcast({type:'commentary',seq:b.seq,commentary:line})
 })
}
if(!last)for(let i=0;i<18;i++)tick(true)
setInterval(tick,2500)
const valid=n=>Number.isSafeInteger(n)&&n>=0
const limits=new Map()
function limit(id,max,ms){
 const now=Date.now(),times=(limits.get(id)||[]).filter(t=>now-t<ms)
 if(times.length>=max)return true
 times.push(now);limits.set(id,times);return false
}
setInterval(()=>{for(const [k,v] of limits)if(v.at(-1)<Date.now()-60000)limits.delete(k)},60000)
async function handle(req,res){
 function send(data,status=200){
 res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
 res.end(JSON.stringify(data))
 }
 const fail=(code,error)=>send({error},code)
 const url=new URL(req.url,'http://localhost'),path=url.pathname
 const get=req.method==='GET'
 if(get&&['/','/index.html','/style.css','/client.js','/sw.js'].includes(path)){
 res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html; charset=utf-8','Cache-Control':'no-cache'})
 return res.end(fs.readFileSync(path==='/'?'index.html':path.slice(1)))
 }
 if(get&&path==='/api/health')return send({status:'ok'})
 if(get&&path==='/api/matches')return send({matches:[{id:'demo',name:'India vs Australia',status:'live',last,next:next(last),aiConfigured:!!process.env.GROQ_API_KEY}]})
 let body={}
 if(!get){
 if(req.method!=='POST')return fail(405,'Method not allowed')
 let raw=''
 req.setEncoding('utf8')
 for await(const chunk of req){raw+=chunk;if(raw.length>8192)return fail(413,'Request too large')}
 try{body=JSON.parse(raw||'{}')||{}}catch{return fail(400,'Invalid JSON')}
 }
 if(!get&&['/api/auth/signup','/api/auth/login'].includes(path)){
 const email=String(body.email||'').trim().toLowerCase(),password=body.password,name=String(body.name||'').trim()
 if(!/^\S+@\S+\.\S+$/.test(email)||typeof password!=='string'||password.length<6||password.length>256)return fail(400,'Enter a valid email and password of at least 6 characters')
 if(limit('auth'+email,12,60000))return fail(429,'Try again in a minute')
 if(path.endsWith('signup')){
 if(!name||name.length>40)return fail(400,'Use a name of 1–40 characters')
 const salt=crypto.randomBytes(16).toString('hex')
 const result=sql('INSERT OR IGNORE INTO users(email,name,salt,hash,role) VALUES(?,?,?,?,?)').run(email,name,salt,await hash(password,salt),'fan')
 if(!result.changes)return fail(409,'Email already registered')
 }
 const row=sql('SELECT * FROM users WHERE email=?').get(email)
 if(!row||!crypto.timingSafeEqual(Buffer.from(row.hash),Buffer.from(await hash(password,row.salt))))return fail(401,'Invalid credentials')
 const token=crypto.randomBytes(32).toString('hex')
 sql('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),row.id,Date.now()+604800000)
 return send({token,user:{id:row.id,email,name:row.name,role:row.role}})
 }
 if(!path.startsWith('/api/matches/demo/'))return fail(404,'Match not found')
 const route=path.slice('/api/matches/demo/'.length)
 if(get&&route==='balls'){
 const since=Number(url.searchParams.get('since')||0)
 return valid(since)?send({balls:history(since)}):fail(400,'Invalid sequence')
 }
 if(get&&route==='leaderboard')return send({leaderboard:board()})
 if(get&&route==='chat')return send({messages:sql('SELECT chat.id,name,text,time FROM chat JOIN users ON uid=users.id ORDER BY chat.id DESC LIMIT 60').all().reverse()})
 const token=/^Bearer (.+)$/i.exec(req.headers.authorization||'')?.[1]||''
 const user=sql('SELECT users.* FROM sessions JOIN users ON uid=users.id WHERE token=? AND expires>?').get(digest(token),Date.now())
 if(!get&&route==='ask'){
 const q=String(body.question||'').trim()
 if(!q||q.length>250)return fail(400,'Ask a short question')
 if(limit('ask'+(user?.id||req.socket.remoteAddress),15,10000))return fail(429,'Please slow down')
 const snapshot=last
 return send({answer:await answer(q,snapshot),seq:snapshot.seq})
 }
 if(!user)return fail(401,'Please sign in first')
 if(get&&route==='predictions')return send({predictions:sql('SELECT * FROM predictions WHERE uid=? ORDER BY rowid DESC LIMIT 10').all(user.id)})
 if(get)return fail(404,'Unknown route')
 if(route==='simulate'){
 if(user.role!=='admin')return fail(403,'Admin only')
 tick();return send(last)
 }
 if(route==='predictions'){
 const n=next(last)
 if(!buckets.includes(body.bucket))return fail(400,'Invalid bucket')
 if(body.innings!==n.innings||body.over!==n.over||(body.round!=null&&body.round!==n.round))return fail(409,'Over locked. Predict the next over.')
 const result=sql('INSERT OR IGNORE INTO predictions VALUES(?,?,?,?,?,NULL)').run(user.id,n.round,n.innings,n.over,body.bucket)
 if(!result.changes)return fail(409,'Already predicted')
 broadcast({type:'leaderboard',leaderboard:board()})
 return send({...n,bucket:body.bucket})
 }
 if(route==='chat'){
 const text=String(body.text||'').trim()
 if(!text||text.length>280)return fail(400,'Enter 1–280 characters')
 if(limit('chat'+user.id,5,10000))return fail(429,'Limit of 5 messages per 10 seconds')
 if(await abusive(text))return fail(422,'Please keep chat respectful')
 const time=Date.now(),id=sql('INSERT INTO chat(uid,text,time) VALUES(?,?,?)').run(user.id,text,time).lastInsertRowid
 const msg={type:'chat',id,name:user.name,time,text}
 broadcast(msg);return send(msg)
 }
 fail(404,'Unknown route')
}
const server=http.createServer((req,res)=>handle(req,res).catch(e=>{console.error(e);if(!res.headersSent)res.writeHead(500);res.end('{"error":"Server error"}')}))
server.on('upgrade',(req,socket,head)=>{
 const url=new URL(req.url,'http://localhost'),since=Number(url.searchParams.get('since')||0)
 if(url.pathname!=='/ws'||url.searchParams.get('matchId')!=='demo'||!valid(since))return socket.destroy()
 hub.handleUpgrade(req,socket,head,c=>{
 c.on('error',()=>c.terminate())
 // Replay synchronously in the same event-loop turn as registration.
 for(const row of sql('SELECT data FROM balls WHERE seq>? ORDER BY seq').iterate(since))c.send(row.data)
 c.alive=true;c.on('pong',()=>c.alive=true)
 })
})
setInterval(()=>{for(const c of hub.clients){if(!c.alive)c.terminate();else{c.alive=false;c.ping()}}},20000)
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('Krikbuzz Live ready'))
