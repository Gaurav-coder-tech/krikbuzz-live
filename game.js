const buckets=['0-5','6-10','11+']
const teams=['India','Australia']
const players=['Rohit Gill Kohli Iyer Rahul Hardik Jadeja Axar Kuldeep Bumrah Siraj','Head Warner Marsh Smith Maxwell Inglis Stoinis Cummins Starc Zampa Hazlewood'].map(s=>s.split(' '))
function points(bucket,runs){
 return [10,3,0][Math.abs(buckets.indexOf(bucket)-(runs<=5?0:runs<=10?1:2))]
}
function next(b){
 if(!b)return {round:1,innings:1,over:1}
 if(b.end)return {round:b.round+(b.innings===2?1:0),innings:3-b.innings,over:1}
 return {round:b.round,innings:b.innings,over:b.over+1}
}
function deliver(last,event=[0,0,0,1,1,1,2,2,3,4,4,6,'W','Wd','Nb',1,0,1,2,0][Math.floor(Math.random()*20)]){
 const fresh=!last||last.end
 const n=fresh?next(last):{round:last.round,innings:last.innings,over:Math.floor(last.legalBalls/6)+1}
 const prev=fresh?{}:last
 const target=fresh?(n.innings===2?last.total+1:null):prev.target
 const legal=!['Wd','Nb'].includes(event),runs=legal?Number(event)||0:1
 const legalBalls=(prev.legalBalls||0)+Number(legal)
 const wickets=(prev.wickets||0)+Number(event==='W'), total=(prev.total||0)+runs
 const overRuns=(prev.over===n.over?prev.overRuns:0)+runs
 const overEnd=legal&&legalBalls%6===0
 const end=wickets===10||legalBalls===120||Boolean(target&&total>=target)
 let [a,b]=prev.pair||[0,1]
 const batter=players[n.innings-1][a], scores={...prev.scores}
 scores[batter]=(scores[batter]||0)+(legal?runs:0)
 if(event==='W')a=wickets+1
 if(legal&&runs%2)[a,b]=[b,a]
 if(overEnd)[a,b]=[b,a]
 const commentary=batter+({'W':' is out!','Wd':' watches a wide go by.','Nb':' gets an extra from a no-ball.',0:' plays a dot ball.',4:' finds the boundary for four!',6:' clears the rope for six!'}[event]||' takes '+runs+(runs===1?' run.':' runs.'))
 return {type:'ball',seq:(last?.seq||0)+1,...n,team:teams[n.innings-1],event,batter,runs,legal,legalBalls,total,wickets,overRuns,overEnd,end,target,scores,pair:[a,b],overs:Math.floor(legalBalls/6)+'.'+legalBalls%6,runRate:legalBalls?+(total*6/legalBalls).toFixed(2):0,commentary,time:Date.now()}
}
module.exports={points,buckets,next,deliver}
