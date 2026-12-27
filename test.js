const test=require('node:test'),assert=require('node:assert/strict')
const {deliver,points,next}=require('./game')
const {spawn}=require('node:child_process')
const WS=require('ws')
test('legal balls, extras, innings and points',()=>{
 let b=deliver(null,'Wd')
 b=deliver(b,'Nb');assert.equal(b.legalBalls,0)
 for(let i=0;i<6;i++)b=deliver(b,1)
 assert.equal(b.overRuns,8);assert.equal(b.overs,'1.0');assert.equal(b.runRate,8)
 assert.equal(points('0-5',5),10);assert.equal(points('11+',6),3);assert.equal(points('0-5',11),0)
 for(let i=0;i<10;i++)b=deliver(b,'W')
 assert.equal(b.end,true);assert.equal(deliver(b,1).target,9)
})
test('contract and 50-client delivery',{timeout:20000},async t=>{
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,DB_PATH:':memory:',PORT:'3791',GROQ_API_KEY:''}})
 t.after(()=>child.kill())
 await require('node:events').once(child.stdout,'data')
 let token=''
 async function api(path,body,status=200){
 const r=await fetch('http://localhost:3791/api/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined})
 assert.equal(r.status,status,path);return r.json()
 }
 const m='matches/demo/'
 assert.deepEqual(await api('health'),{status:'ok'})
 const user={email:'test@example.org',name:'Alice',password:'testing123',role:'admin'}
 assert.equal((await api('auth/signup',user)).user.role,'fan')
 token=(await api('auth/login',user)).token
 await api(m+'simulate',{},403)
 const b=(await api('matches')).matches[0].last
 const pick={...next(b),bucket:'6-10'}
 await api(m+'predictions',pick);await api(m+'predictions',pick,409)
 await api(m+'predictions',{...pick,over:b.over},409)
 assert.equal((await api(m+'leaderboard')).leaderboard[0].name,'Alice')
 await api(m+'chat',{text:'idiot'},422)
 for(let i=0;i<4;i++)await api(m+'chat',{text:'Great shot'})
 await api(m+'chat',{text:'sixth'},429)
 assert.match((await api(m+'ask',{question:'Who is the top scorer?'})).answer,/leads/)
 assert.match((await api(m+'ask',{question:'who will win?'})).answer,/can’t/)
 assert.deepEqual((await api(m+'balls?since='+(b.seq-2))).balls.map(x=>x.seq),[b.seq-1,b.seq])
 const clients=Array.from({length:50},()=>new WS('ws://localhost:3791/ws?matchId=demo&since='+(b.seq-2)))
 t.after(()=>clients.forEach(c=>c.terminate()))
 const delays=await Promise.all(clients.map(c=>new Promise((resolve,reject)=>{
 let seq=b.seq-2
 c.on('error',reject)
 c.on('message',raw=>{
 const x=JSON.parse(raw)
 if(x.type!=='ball')return
 if(x.seq!==++seq)return reject(Error('Replay gap'))
 if(seq===b.seq+2)resolve(Date.now()-x.time)
 })
 })))
 console.log('Worst final ball delay, localhost:',Math.max(...delays),'ms')
 assert.ok(Math.max(...delays)<1000)
})
