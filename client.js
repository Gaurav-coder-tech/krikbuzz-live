const $=id=>document.getElementById(id)
const base='/api/matches/demo/'
let session=JSON.parse(localStorage.session||'null'),balls=JSON.parse(localStorage.recent||'[]'),picks=[],socket,timer,signup=false,alerts=false
function toast(msg){
 $('toast').textContent=msg;$('toast').hidden=false
 clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4100)
}
async function api(route,data){
 const res=await fetch(route.startsWith('/')?route:base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(session?.token||'')},body:data?JSON.stringify(data):undefined})
 const result=await res.json()
 if(!res.ok){if(res.status===401&&session)logout();throw Error(result.error)}
 return result
}
function el(tag,text,cls=''){
 const node=document.createElement(tag);node.className=cls;node.textContent=text;return node
}
const badge=b=>el('i',b.event,b.event==='W'?'out':b.runs>=4?'boundary':'')
function target(){
 const b=balls.at(-1)
 if(!b)return null
 return b.end?{round:b.round+Number(b.innings===2),innings:3-b.innings,over:1}:{round:b.round,innings:b.innings,over:b.over+1}
}
function bets(){
 const n=target()
 if(!n)return
 const pick=picks.find(p=>p.round===n.round&&p.innings===n.innings&&p.over===n.over)
 $('prompt').textContent=(n.innings===1?'India':'Australia')+' · Over '+n.over+' · How many runs?'
 for(const btn of $('bets').children){
 btn.disabled=!!pick
 btn.classList.toggle('selected',btn.textContent===pick?.bucket)
 }
 const scored=picks.find(p=>p.points!=null)
 $('pick').textContent=(pick?'Locked · ':'')+(scored?'Last result +'+scored.points+' pts':'Correct +10 · Adjacent +3')
}
function render(){
 const b=balls.at(-1);if(!b)return
 $('round').textContent='· #'+b.round
 $('team').textContent=b.team+' · Innings '+b.innings
 $('score').textContent=b.total+'/'+b.wickets
 $('rate').textContent=b.overs+' overs  ·  RR '+b.runRate.toFixed(2)
 $('chase').textContent=b.end?(b.innings===1?'Innings complete':b.total>=b.target?'Australia win':b.total===b.target-1?'Tie':'India win'):b.target?'Need '+(b.target-b.total)+' off '+(120-b.legalBalls):''
 $('strip').replaceChildren(...balls.filter(x=>x.over===b.over&&x.innings===b.innings&&x.round===b.round).map(badge))
 $('feed').replaceChildren(...balls.slice().reverse().map(x=>{
 const row=el('div','','row')
 row.append(el('small',x.team.slice(0,3).toUpperCase()+' '+x.overs),badge(x),el('span',x.commentary))
 return row
 }))
 bets();localStorage.recent=JSON.stringify(balls)
}
function board(rows){
 $('board').replaceChildren(...rows.map((r,i)=>{
 const row=el('div','','row');row.append(el('small',i+1),el('b',r.name),el('strong',r.points+' pts','push'));return row
 }))
 if(!rows.length)$('board').textContent='Be the first to predict.'
}
function chat(m){
 if($('msg'+m.id))return
 const row=el('div','');row.id='msg'+m.id;row.append(el('b',m.name+' '),document.createTextNode(m.text))
 const box=$('chat');if(!box.children.length)box.textContent=''
 box.append(row);if(box.children.length>60)box.firstChild.remove()
 box.scrollTop=box.scrollHeight
}
async function refresh(){
 $('auth').textContent=session?session.user.name+' · Sign out':'Sign in'
 if(session)try{picks=(await api('predictions')).predictions}catch(e){toast(e.message)}
 bets()
}
function connect(){
 const since=balls.at(-1)?.seq||0
 socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws?matchId=demo&since='+since)
 socket.onopen=async()=>{
 $('status').textContent='● LIVE'
 refresh()
 try{
 board((await api('leaderboard')).leaderboard)
 const {messages}=await api('chat')
 if(!messages.length&&!$('chat').children.length)$('chat').textContent='Start the conversation.'
 messages.forEach(chat)
 }catch(e){toast(e.message)}
 }
 socket.onclose=()=>{$('status').textContent='Reconnecting…';setTimeout(start,1300)}
 socket.onmessage=e=>{
 const m=JSON.parse(e.data)
 if(m.type==='ball'){
 const seq=balls.at(-1)?.seq||0
 if(m.seq<=seq)return
 if(seq&&m.seq!==seq+1)return socket.close()
 balls.push(m);balls=balls.slice(-30);render()
 if(m.event==='W'&&alerts&&Date.now()-m.time<5000){
 toast(m.commentary)
 if(window.Notification?.permission==='granted')try{new Notification('Wicket!',{body:m.commentary})}catch{}
 }
 }else if(m.type==='commentary'){
 const b=balls.find(b=>b.seq===m.seq);if(b){b.commentary=m.commentary;render()}
 }else if(m.type==='chat')chat(m)
 else if(m.type==='leaderboard'){board(m.leaderboard);refresh()}
 }
}
async function start(){
 try{
 const match=(await api('/api/matches')).matches[0]
 $('mode').textContent=match.aiConfigured?'Groq · Current innings':'Local answers · Current innings'
 if(!balls.length||balls.at(-1).seq>match.last.seq){
 const recent=await api('balls?since='+Math.max(0,match.last.seq-30))
 balls=recent.balls;render()
 }
 connect()
 }catch{$('status').textContent='Offline · retrying';setTimeout(start,2500)}
}
function logout(){delete localStorage.session;session=null;picks=[];refresh()}
$('auth').onclick=()=>session?logout():$('modal').showModal()
$('close').onclick=()=>$('modal').close()
$('switch').onclick=()=>{
 signup=!signup;$('nameLabel').hidden=!signup;$('username').required=signup
 $('heading').textContent=signup?'Create account':'Sign in'
 $('switch').textContent=signup?'Sign in':'Create account';$('loginError').textContent=''
}
$('login').onsubmit=async e=>{
 e.preventDefault()
 try{
 session=await api('/api/auth/'+(signup?'signup':'login'),{email:$('email').value,password:$('password').value,name:$('username').value})
 localStorage.session=JSON.stringify(session);$('password').value='';$('modal').close();refresh()
 }catch(err){$('loginError').textContent=err.message}
}
for(const btn of $('bets').children)btn.onclick=async()=>{
 if(!session)return $('modal').showModal()
 if(!target())return
 try{const pick=await api('predictions',{...target(),bucket:btn.textContent});picks.unshift(pick);bets();toast('Prediction locked')}catch(e){toast(e.message)}
}
$('talk').onsubmit=async e=>{
 e.preventDefault();if(!session)return $('modal').showModal()
 const input=$('talk').firstElementChild
 try{chat(await api('chat',{text:input.value}));input.value=''}catch(err){toast(err.message)}
}
$('ask').onsubmit=async e=>{
 e.preventDefault();$('answer').textContent='Checking the scorebook…'
 try{const r=await api('ask',{question:$('ask').firstElementChild.value});$('answer').textContent=r.answer+' · Ball #'+r.seq}catch(err){$('answer').textContent=err.message}
}
const Voice=window.SpeechRecognition||window.webkitSpeechRecognition
if(Voice){
 $('voice').hidden=false
 $('voice').onclick=()=>{
 const voice=new Voice();voice.lang='en-IN'
 voice.onresult=e=>{$('ask').firstElementChild.value=e.results[0][0].transcript;$('ask').requestSubmit()}
 voice.onerror=()=>toast('Voice unavailable. Type your question.')
 voice.start();toast('Listening…')
 }
}
$('notify').onclick=async()=>{
 alerts=!alerts;$('notify').textContent=alerts?'Alerts on ✓':'Wicket alerts'
 if(alerts&&window.Notification?.permission==='default')await Notification.requestPermission()
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{})
render();start()
