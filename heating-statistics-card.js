(()=>{
const D=86400000,H=3600000,colors=['#ffab40','#48c6ff'],names=['Földszint','Emelet'];
const num=x=>typeof x==='number'&&isFinite(x),fmt=x=>num(x)?x.toFixed(1).replace('.',',')+' °C':'—';
const duration=x=>{if(x==null)return '—';let m=Math.round(x/60000);if(m>0&&m%60===0)return m/60+' óra';return (m>=60?Math.floor(m/60)+' óra ':'')+m%60+' perc'};
function midnight(now,i){let d=new Date(now);return +new Date(d.getFullYear(),d.getMonth(),d.getDate()+i)}
function demand(s,external){
 let v=external?s?.state:s?.attributes?.hvac_action;
 if(!s||['unknown','unavailable'].includes(s.state))return null;
 return (external?['on']:['heating']).includes(v)?true:(external?['off']:['idle','off']).includes(v)?false:null
}
function intervals(rows,start,end,read){
 let a=[];
 rows.forEach((s,i)=>{
 let l=Math.max(start,Date.parse(s.last_updated)),r=Math.min(end,rows[i+1]?Date.parse(rows[i+1].last_updated):end);
 if(r>l){let v=read(s),prev=a.at(-1);if(prev&&prev[1]===l&&prev[2]===v)prev[1]=r;else a.push([l,r,v])}
 });return a
}
function estimateHeat(series){
 const filled=[],estimated=[];
 for(let i=0;i<series.length;i++){
  let [l,r,v]=series[i];
  const before=series[i-1],after=series[i+1];
  if(v==null&&r>l&&r-l<10*60000&&before?.[1]===l&&after?.[0]===r&&typeof before[2]==='boolean'&&before[2]===after[2]){
   v=before[2];estimated.push([l,r]);
  }
  const prev=filled.at(-1);
  if(prev&&prev[1]===l&&prev[2]===v)prev[1]=r;else filled.push([l,r,v]);
 }
 return {filled,estimated};
}
function estimatedDuration(gaps,a,b){
 let end=a,total=0;
 for(const [from,to] of gaps.map(([l,r])=>[Math.max(a,l),Math.min(b,r)]).filter(([l,r])=>r>l).sort((x,y)=>x[0]-y[0])){
  total+=Math.max(0,to-Math.max(from,end));end=Math.max(end,to);
 }
 return total;
}
function summary(z,a,b){
 let active=[],totals=[],observedTotals=[],starts=[],valid=true;
 for(let series of z){
 let known=0,total=0,n=0,prev=null;
 for(let [l,r,v] of series){
 if(l>=a&&l<b&&prev===false&&v===true)n++;
 prev=v;l=Math.max(l,a);r=Math.min(r,b);
 if(r<=l||v==null)continue;
 known+=r-l;if(v){active.push([l,r]);total+=r-l}
 }
 let ok=known>=b-a-1&&known>0;valid=valid&&ok;totals.push(ok?total:null);observedTotals.push(known>0?total:null);starts.push(ok?n:null)
 }
 let right=a,sum=0;
 for(let [l,r] of active.sort((x,y)=>x[0]-y[0])){sum+=Math.max(0,r-Math.max(right,l));right=Math.max(right,r)}
 return {totals,observedTotals,starts,sum:valid?sum:null,observedSum:observedTotals.some(num)?sum:null}
}
function representativeAverage(series,a,b){
 let total=0,known=0;
 for(const [l,r,v] of series){
  const ms=Math.max(0,Math.min(b,r)-Math.max(a,l));
  if(num(v)&&ms>0){total+=v*ms;known+=ms}
 }
 return known>0&&known>=(b-a)*.95?total/known:null;
}
function equivalentHeatingDays(heat,outdoor,indoor,targets,a,b,previousBounds){
 const profile=(left,right)=>({
  time:summary(heat,left,right).sum,
  outside:representativeAverage(outdoor,left,right),
  inside:indoor.map(series=>representativeAverage(series,left,right)),
  targets:targets.map(series=>representativeAverage(series,left,right))
 });
 const current=profile(a,b);
 const complete=p=>[p.time,p.outside,...p.inside,...p.targets].every(num);
 if(b-a<4*H||!complete(current))return {current,matches:[]};
 const matches=[];
 for(const [left,right] of previousBounds){
  if(Math.abs((right-left)-(b-a))>60000)continue;
  const sample=profile(left,right);
  if(complete(sample)&&Math.abs(sample.outside-current.outside)<=1&&sample.inside.every((v,i)=>Math.abs(v-current.inside[i])<=.5)&&sample.targets.every((v,i)=>Math.abs(v-current.targets[i])<=.5))matches.push({...sample,a:left,b:right});
 }
 return {current,matches};
}
function dateKey(t){let d=new Date(t);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function merged(z,a,b){
 const edges=[...new Set([a,b,...z.flatMap(seq=>seq.flatMap(([l,r])=>[l,r])).filter(t=>t>a&&t<b)])].sort((a,b)=>a-b);
 let idx=[0,0],out=[];
 for(let k=1;k<edges.length;k++){
 let l=edges[k-1],r=edges[k],v=z.map((seq,i)=>{
 while(seq[idx[i]]&&seq[idx[i]][1]<=l)idx[i]++;
 let p=seq[idx[i]];return p&&p[0]<=l?p[2]:null});
 let value=v.includes(true)?true:v.includes(null)?null:false;
 if(out.length&&out.at(-1)[2]===value)out.at(-1)[1]=r;else out.push([l,r,value])
 }return out
}
function curve(pts){
 let part='M'+pts[0].join(',');
 for(let k=1;k<pts.length;k++){
 let [a,b]=pts[k-1],[u,v]=pts[k],m=(u-a)/3;
 const slope=t=>{let p=pts[t-1],q=pts[t],r=pts[t+1];if(!p||!r)return 0;
 let f=(q[1]-p[1])/(q[0]-p[0]),g=(r[1]-q[1])/(r[0]-q[0]);return f*g>0?2*f*g/(f+g):0};
 part+='C'+[a+m,b+m*slope(k-1),u-m,v-m*slope(k),u,v].join(',')
 }
 return part}
function afterHeat(signals,temps,dayStart,end){
 const done=[];let current=null;
 for(let k=1;k<signals.length;k++){
  const [off,until,on]=signals[k];
  if(on!==false||signals[k-1][2]!==true||signals[k-1][1]!==off||off<dayStart||off>=end)continue;
  const limit=Math.min(until,off+2*H,end);
  let base,peak,at=off,covered=off;
  for(const [l,r,v] of temps){
   if(r<=off)continue;
   if(l>=limit)break;
   if(l>covered||!num(v))break;
   if(base==null)base=peak=v;
   if(v>peak){peak=v;at=l}
   covered=Math.min(r,limit);
  }
  if(base==null||covered<limit)continue;
  const result={gain:peak-base,off,at,base,peak};
  if(limit===off+2*H||signals[k+1]?.[2]===true)done.push(result);
  else if(until===end)current=result;
 }
 return {done,current}
}
class HeatingStatisticsCard extends HTMLElement{
 setConfig(c){this.c=c;this.ids=[c.foldszint,c.emelet];this.ext=[c.foldszint_jel,c.emelet_jel];this.days=1;this.data={};this.attachShadowIfNeeded();this.last=0;this.seq=0}
 attachShadowIfNeeded(){if(!this.shadowRoot)this.attachShadow({mode:'open'})}
 connectedCallback(){this.timer=setInterval(()=>this.load(),60000);if(this.h)this.load()}
 disconnectedCallback(){clearInterval(this.timer)}
 set hass(h){this.h=h;if(this.isConnected&&this.c&&(!this.last||Date.now()-this.last>60000))this.load();else if(this.last&&this.watch?.some(id=>this.old?.[id]!==h.states[id]))this.draw()}
 until(){return this.date&&this.date<dateKey(Date.now())?midnight(+new Date(this.date+'T12:00:00'),1):Date.now()}
 async load(){
 if(!this.h||!this.c)return;
 let token=++this.seq,now=this.until(),start=midnight(now-1,-63);this.last=Date.now();
 this.watch=[...new Set([...this.ids,...this.ext,this.c.kulter].filter(Boolean))];this.busy=!Object.keys(this.data).length;if(this.busy)this.draw();
 try{
 let data={},iso=t=>new Date(t).toISOString();
 for(let t=start;t<now;t+=8*D){
 const key=t+'_'+(t+8*D);
 this.cache??=new Map();
 let res=this.cache.get(key)||await this.h.callApi('GET','history/period/'+iso(t)+'?filter_entity_id='+encodeURIComponent(this.watch.join(','))+'&end_time='+encodeURIComponent(iso(Math.min(t+8*D,now)))+'&significant_changes_only=0');
 if(token!==this.seq)return;
 if(t+8*D<now-H){this.cache.set(key,res);if(this.cache.size>18)this.cache.delete(this.cache.keys().next().value)}
 for(let rows of res)for(let s of rows)if(this.watch.includes(s.entity_id))(data[s.entity_id]??=[]).push(s)
 }
 for(let id in data)data[id]=[...new Map(data[id].map(s=>[s.last_updated,s])).values()].sort((a,b)=>Date.parse(a.last_updated)-Date.parse(b.last_updated));this.data=data;this.error=false
 }catch(e){if(token!==this.seq)return;this.error=true;this.data={}}
 this.busy=false;this.draw()
 }
 draw(){
 const states=this.old=this.h.states,end=this.until(),past=!!this.date&&this.date<dateKey(Date.now()),today=midnight(end-1,0),start=past?midnight(today,1-this.days):end-this.days*D,x=t=>1000*(t-start)/(end-start);
 const rows=id=>{let a=[...(this.data[id]||[])],s=states[id];if(!a.length)return [];if(!past&&s&&(!a.length||Date.parse(s.last_updated)>Date.parse(a.at(-1).last_updated)))a.push(s);return a};
 const reconstructed=this.ids.map((id,i)=>estimateHeat(intervals(rows(this.ext[i]||id),midnight(today,-63),end,s=>demand(s,!!this.ext[i]))));
 const heat=reconstructed.map(z=>z.filled),estimatedGaps=reconstructed.flatMap(z=>z.estimated);
 const estimatedAt=(a,b)=>estimatedDuration(estimatedGaps,a,b);
 const estimatedToday=estimatedAt(today,end);
 const estimatedText=ms=>ms>0&&ms<60000?'kevesebb mint 1 perc':duration(ms);
 const temp=this.ids.map(id=>['current_temperature','temperature'].map(k=>intervals(rows(id),Math.min(start,end-D-H),end,s=>['unknown','unavailable'].includes(s.state)?null:s.attributes[k])));
 let vals=temp.flat().flatMap(a=>a.map(p=>p[2]).filter(num)),lo=Math.floor(Math.min(21,...vals)-.2),hi=Math.ceil(Math.max(22,...vals)+.2),y=v=>190*(hi-v)/(hi-lo);
 let fills='',paths='',labels='',bands='';
 for(let i=0;i<5;i++){
 let t=new Date(start+i*(end-start)/4);
 labels+='<span>'+ (this.days===1?t.toLocaleTimeString('hu-HU',{hour:'2-digit',minute:'2-digit'}):t.toLocaleDateString('hu-HU',{month:'2-digit',day:'2-digit'}))+'</span>'
 }
 temp.forEach((pair,i)=>{
 pair.forEach((line,j)=>{
 let d='',prev=null;
 if(j){
 for(let [l,r,v] of line){
 if(!num(v)||r<=start){prev=null;continue}
 d+=(prev===l?'L':'M')+x(Math.max(start,l))+','+y(v)+'H'+x(r);prev=r
 }
 }else{
 // Time weighted samples, never bridge missing measurements.
 let step=60000*({1:10,7:30,30:120}[this.days]),pts=[],sum=0,ms=0,lastV;
 const flush=()=>{
 if(!pts.length)return; if(prev!=null&&pts.at(-1)[0]<x(prev))pts.push([x(prev),y(lastV)]);
 let part=curve(pts);
 d+=part;fills+='<path d="'+part+'V190H'+pts[0][0]+'Z" fill="url(#wash'+i+')"/>';pts=[]
 };
 for(let [l,r,v] of line){
 if(r<=start)continue;l=Math.max(l,start);
 if(!num(v)||prev!==l){flush();ms=sum=0}
 if(!num(v)){prev=null;continue}
 if(!pts.length)pts.push([x(l),y(v)]);
 while(l<r){
 let edge=start+(Math.floor((l-start)/step)+1)*step,stop=Math.min(edge,r);
 sum+=(stop-l)*v;ms+=stop-l;l=stop;
 if(stop===edge){pts.push([x(stop-ms/2),y(sum/ms)]);ms=sum=0}
 }
 prev=r;
 lastV=v
 }
 flush()
 }
 paths+='<path d="'+d+'" stroke="'+colors[i]+'" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="'+(j?1.5:2.8)+'" '+(j?'stroke-dasharray="6 6" opacity=".58"':'')+' vector-effect="non-scaling-stroke"/>'
 });
 bands+='<div class="band"><small>'+names[i]+'</small><div>'+heat[i].map(([l,r,v])=>v==null||r<=start?'':'<i style="left:'+x(Math.max(start,l))/10+'%;width:'+(x(r)-x(Math.max(start,l)))/10+'%;background:'+(v?colors[i]:'#344355')+'"></i>').join('')+'</div></div>'
 });
 let day=summary(heat,today,end),week=Array.from({length:7},(_,i)=>summary(heat,midnight(today,i-6),i===6?end:midnight(today,i-5)).sum);
 const union=merged(heat,start,end);
 bands+='<div class="band"><small>Összes*</small><div>'+union.map(([l,r,v])=>v==null?'':'<i style="left:'+x(l)/10+'%;width:'+(x(r)-x(l))/10+'%;background:'+(v?'#c6a4ff':'#344355')+'"></i>').join('')+'</div></div>';
 const yesterday=midnight(today,-1),cut=new Date(end);cut.setDate(cut.getDate()-1);
 const clock=t=>new Date(t).toLocaleTimeString('hu-HU',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const until=past?today:+cut,prior=summary(heat,yesterday,until).sum;
 const delta=day.sum==null||prior==null||prior===0?'—':(day.sum>prior?'+':'')+((day.sum/prior-1)*100).toFixed(1).replace('.',',')+' %';
 const outdoor=intervals(rows(this.c.kulter),midnight(today,-31),end,s=>['unknown','unavailable'].includes(s.state)?null:(s.attributes.temperature??Number(s.state)));
 function average(a,b){let sum=0,ms=0;for(let [l,r,v] of outdoor){if(!num(v))continue;let w=Math.max(0,Math.min(r,b)-Math.max(l,a));sum+=w*v;ms+=w}return ms&&ms>=b-a-1?Math.round(sum/ms*10)/10:null}
 const ov=outdoor.filter(([l,r,v])=>r>start&&num(v)),vs=ov.map(p=>p[2]);
 const av=average(today,end),old=average(yesterday,until),diff=av==null||old==null?null:Math.round((av-old)*10)/10;
 const comparison=diff==null?'':diff===0?'Az átlaghőmérséklet ugyanannyi volt.':fmt(Math.abs(diff))+'-kal '+(diff<0?'hidegebb':'melegebb')+' volt '+(past?'az előző naphoz képest.':'tegnaphoz képest.');
 const low=Math.floor(Math.min(...vs)-.2),high=Math.ceil(Math.max(...vs)+.2),oy=v=>160*(high-v)/(high-low);
 let od='',area='',pts=[],last=null;
 function finish(){
 if(!pts.length)return;
 let part=curve(pts);od+=part;area+=part+'V160H'+pts[0][0]+'Z';pts=[]
 }
 for(let [l,r,v] of ov){
 l=Math.max(l,start);
 if(last!==l){if(pts.length)pts.push([x(last),pts.at(-1)[1]]);finish();pts.push([x(l),oy(v)])}
 pts.push([x((l+r)/2),oy(v)]);
 if(r-l>2*H){pts.splice(-1,1,[x(l+H/2),oy(v)],[x(r-H/2),oy(v)])}
 last=r;
 if(ov[ov.length-1][1]===r)pts.push([x(r),oy(v)])
 }
 finish();
 const outside=od?'<div class="plot weather">'+[0,1,2,3,4].map(i=>'<div class="tick" style="top:'+i*25+'%"><span>'+fmt(high-i*(high-low)/4)+'</span></div>').join('')+'<svg viewBox="0 0 1000 160" preserveAspectRatio="none"><defs><linearGradient id="mint" x2="0%" y2="100%"><stop stop-color="#5aebc8" stop-opacity=".29"/><stop offset="1" stop-color="#5aebc8" stop-opacity=".01"/></linearGradient></defs><path d="'+area+'" fill="url(#mint)"/><path fill="none" stroke="#6de1c6" stroke-width="2.8" vector-effect="non-scaling-stroke" stroke-linejoin="round" d="'+od+'"/></svg><div class="guide" hidden></div><div class="tip" hidden></div></div><div class="axis">'+labels+'</div>':'<p>Nincs kültéri előzmény.</p>';
 function cycle(seq){let full=seq.filter(([l,r,v],k)=>v&&l>=today&&seq[k-1]?.[2]===false&&seq[k+1]?.[2]===false);return full.length?duration(full.reduce((s,[l,r])=>s+r-l,0)/full.length):'—'}
 const line=(n,v)=>'<div class="row"><span>'+n+'</span><b>'+v+'</b></div>';
 const clip=(s,a,b)=>s.filter(([l,r])=>l<b&&r>a).map(([l,r,v])=>[Math.max(l,a),Math.min(r,b),v]);
 function pair(A,B,fn){
 let i=0,j=0;
 while(i<A.length&&j<B.length){
 const [a,b,u]=A[i],[c,d,v]=B[j],dt=Math.min(b,d)-Math.max(a,c);
 if(dt>0&&u!=null&&v!=null)fn(u,v,dt);
 if(b<=d)i++;if(d<=b)j++
 }}
 const palette=[...colors,'#bd9cff','#536784','#303c50'],parts=[0,0,0,0,end-today];
 pair(...heat.map(s=>clip(s,today,end)),(u,v,t)=>{parts[u?v?2:0:v?1:3]+=t;parts[4]-=t});
 let stop=0;
 const ring=parts.map((n,i)=>{let from=stop;stop+=100*n/Math.max(1,end-today);return palette[i]+' '+from+'% '+stop+'%'}).join(',');
 const observedDuration=(complete,observed)=>complete!=null?duration(complete):observed!=null?'Legalább '+duration(observed):'—';
 const combinedTime=day.totals.every(num)?day.totals.reduce((total,value)=>total+value,0):null;
 const observedCombined=day.observedTotals.some(num)?day.observedTotals.reduce((total,value)=>total+(value??0),0):null;
 const gapText=parts[4]>0&&parts[4]<60000?'Kevesebb mint 1 perc':duration(parts[4]);
 const estimateNote=estimatedToday?line('<span style="color:#f8c76a">Becsült adat</span>',estimatedText(estimatedToday))+'<small>A rövid, azonos állapotokkal határolt kimaradásokat becsléssel pótoltuk.</small>':'';
 const heatingRatio=num(day.sum)&&end>today?(100*day.sum/(end-today)).toFixed(1).replace('.',',')+'%':'—';
 const split='<section><strong>Napi fűtési összesítő</strong><div class="split"><div class="ring" style="background:conic-gradient('+ring+')"><div>Fűtési igény<b>'+observedDuration(day.sum,day.observedSum)+'</b><small>'+heatingRatio+' · fűtési arány</small></div></div><div>'+['Csak a földszint','Csak az emelet','Mindkét szint','Egyik szint sem','Nincs adat'].map((n,i)=>i===4&&!parts[i]?'':line('<span style="color:'+palette[i]+'">● </span>'+n,(i===4?gapText:duration(parts[i])))).join('')+'</div></div><div class="residual">'+line('<span style="color:'+colors[0]+'">Földszint összesen</span>',observedDuration(day.totals[0],day.observedTotals[0]))+line('<span style="color:'+colors[1]+'">Emelet összesen</span>',observedDuration(day.totals[1],day.observedTotals[1]))+line('Két szint összeadott fűtési ideje',observedDuration(combinedTime,observedCombined))+line('Kazán teljes fűtési igényideje',observedDuration(day.sum,day.observedSum))+estimateNote+'<small>A kazán fűtési igényidejébe a két szint egyidejű igényét csak egyszer számoljuk. Ez az igény időtartama, a gázégő tényleges üzemideje ettől eltérhet.</small></div></section>';
 const comfort=temp.map(([a,b],i)=>{
 const buckets=[0,0,0],cs=['#48c6ff','#61dbb5','#ff8a80'];
 pair(clip(a,today,end),clip(b,today,end),(v,t,w)=>{if(num(v)&&num(t))buckets[v<t-.50001?0:v>t+.50001?2:1]+=w});
 const all=buckets.reduce((a,b)=>a+b),pct=buckets.map(v=>all?v*100/all:0);
 return '<div class="row">'+names[i]+'<b>'+(all?Math.round(pct[1])+'% ideális hőmérsékleten':'Nincs adat')+'</b></div><div class="track">'+pct.map((v,k)=>'<span style="width:'+v+'%;background:'+cs[k]+'"></span>').join('')+'</div><small>'+ (all?['Túl hideg','Ideális','Túl meleg'].map((n,k)=>'<span style="color:'+cs[k]+'">'+n+' '+pct[k].toFixed(1).replace('.',',')+'%</span>').join(' · '):'—')+(all<end-today?' · Hiányos adatok':'')+'</small>'
 }).join('');
 function rise(i){
 let mins=[];
 for(let [a,b,on] of heat[i]){if(a<today)continue;
 if(!on)continue;
 let base,prev=a;
 for(let [l,r,v] of clip(temp[i][0],a,b)){
 if(l!==prev||!num(v))break;
 if(base==null)base=v;
 if(v-base>=.9999){mins.push(l-a);break}prev=r
 }}
 return mins.length?duration(mins.reduce((x,y)=>x+y)/mins.length)+' ('+mins.length+' mérés)':'—'
 }
 const since=end-D;
 function tile(i,label,value,detail,status,samples){
 const color=[...colors,'#62dfc4','#c2a3ff'][i],id='casa8'+i;
 const icons=['M2 19h20M4 22h16M6 16C11 11 1 10 6 4m6 12c5-5-5-6 0-13m6 13c5-5-5-6 0-12','M3 7h18M3 17h18M5 4v16m5-16v16m5-16v16m5-16v16M2 10H0m24 4h-2','M6 19a4.5 4.5 0 0 1-.2-9A6.4 6.4 0 0 1 18 11a4 4 0 1 1 0 8ZM16 4a4 4 0 0 1 6 5','M12 2c2 6-5 7-3 12 2-1 4-3 5-6 8 7 6 14-2 14S1 15 7 8c0 3 1 4 1 4'];
 const labelAt=(x,y,n,t,c='#eaf2ff',w=500,anchor='start')=>'<text x="'+x+'" y="'+y+'" font-size="'+n+'" fill="'+c+'" font-weight="'+w+'" text-anchor="'+anchor+'">'+t+'</text>';
 let chart='',a=clip(samples,since-H,end);
 // Trailing one-hour means sampled every 15 minutes. Missing windows remain empty.
 let dots=[],cursor=0;
 for(let k=0;k<=96;k++){
 const t=since+k*H/4;
 while(cursor<a.length&&a[cursor][1]<=t-H)cursor++;
 let total=0,time=0;
 for(let j=cursor;j<a.length&&a[j][0]<t;j++){
 let [l,r,v]=a[j],w=Math.min(r,t)-Math.max(l,t-H);
 if(w>0&&(i===3?typeof v==='boolean':num(v))){total+=w*Number(v);time+=w}
 }
 dots.push(time>=H-1?total/time:null)
 }
 if(i===3)dots=dots.map((v,k,arr)=>{
 if(!num(v))return null;
 let sum=0,w=0;
 for(let j=-3;j<=3;j++){if(!num(arr[k+j]))continue;let weight=4-Math.abs(j);sum+=arr[k+j]*weight;w+=weight}
 return sum/w
 });
 const vals=dots.filter(num),lo=i===3?0:Math.min(...vals),hi=i===3?1:Math.max(...vals),mid=(hi+lo)/2;
 const Y=v=>126-38*(v-mid)/Math.max(hi-lo,i===2?2:1);
 let pts=[];
 function finish(){
 if(pts.length>1){
 let d='M'+pts[0].join(',');
 for(let j=1;j<pts.length;j++){
 const p=pts[j-1],q=pts[j],last=pts[j-2]||p,next=pts[j+1]||q;
 const bound=v=>Math.min(Math.max(p[1],q[1]),Math.max(Math.min(p[1],q[1]),v));
 d+='C'+[p[0]+1.125,bound(p[1]+(q[1]-last[1])/6),q[0]-1.125,bound(q[1]-(next[1]-p[1])/6),...q].join(',')
 }
 chart+='<path d="'+d+'V157H'+pts[0][0]+'Z" fill="url(#'+id+')"/><path d="'+d+'" stroke="'+color+'" stroke-width="2.1" fill="none" stroke-linecap="round"/>'
 }
 pts=[]
 }
 dots.forEach((v,k)=>{if(!num(v)){finish();return}pts.push([18+k*3.375,Y(v)])});finish();
 if(num(dots[96]))chart+='<circle cx="342" cy="'+Y(dots[96])+'" r="7" fill="'+color+'" opacity=".16"/><circle cx="342" cy="'+Y(dots[96])+'" r="3.3" fill="'+color+'"/>';
 let tag=status?'<rect x="215" y="15" width="128" height="26" rx="13" fill="'+color+'" opacity=".11"/>'+labelAt(279,33,12.5,status,color,600,'middle'):'';
 return '<svg class="tile" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 184" role="img" aria-label="'+[label,value,detail,status].join(' ')+'" font-family="DejaVu Sans, sans-serif"><defs><linearGradient id="'+id+'" x2="0%" y2="100%"><stop stop-color="'+color+'" stop-opacity=".34"/><stop offset="1" stop-color="'+color+'" stop-opacity="0"/></linearGradient></defs><rect x="1" y="1" width="358" height="182" rx="19" fill="#152237" stroke="#304058"/><rect x="16" y="12" width="33" height="33" rx="11" fill="'+color+'" opacity=".12"/><path transform="translate(21 16)" stroke-linecap="round" stroke-linejoin="round" d="'+icons[i]+'" stroke-width="1.8" stroke="'+color+'" fill="none"/>'+labelAt(59,34,17,label,'#f1f5ff',700)+tag+labelAt(17,87,value.length>9?26:33,value,color,700)+labelAt(342,84,13,detail,'#c7d4e5',500,'end')+chart+labelAt(18,172,11,vals.length?'24 órája':'Nincs előzmény','#9fadc3')+labelAt(180,172,11,i===3?'Simított igény':'Órás átlag','#acbbd1',500,'middle')+labelAt(342,172,11,past?'Nap vége':'Most','#9fadc3',500,'end')+'</svg>'
 }
 let signals=this.ids.map((id,i)=>past?heat[i].at(-1)?.[2]:demand(states[this.ext[i]||id],!!this.ext[i]));
 let active=signals.includes(true)?'Aktív':signals.includes(null)?'Nincs adat':'Inaktív';
 const boiler=tile(3,'Kazánigény',active,signals.every(Boolean)&&!signals.includes(null)?'Mindkét szint':signals.findIndex(v=>v===true)>=0?names[signals.indexOf(true)]:'',day.sum==null?'':duration(day.sum).replace(/ óra 0 perc$/,' óra'),merged(heat,since-H,end));
 const shift=(t,n)=>{let d=new Date(t);d.setDate(d.getDate()+n);return +d};
 const dat=new Date(today),year=dat.getFullYear(),month=dat.getMonth(),week0=midnight(today,-((dat.getDay()+6)%7)),month0=+new Date(year,month,1),month1=+new Date(year,month-1,1);
 const daysPrev=new Date(year,month,0).getDate(),daysHere=dat.getDate(),cap=Math.min(daysPrev,daysHere),monthEnd=shift(end,cap-daysHere);
 function compare(title,a,b,c,d,desc){
 const v=summary(heat,a,b).sum,u=summary(heat,c,d).sum,ve=estimatedAt(a,b),ue=estimatedAt(c,d);
 return '<div><strong>'+title+'</strong><small>'+desc+'</small>'+line('Kiválasztott időszak',duration(v)+(v!=null&&ve?' (becsléssel)':''))+line('Előző időszak',duration(u)+(u!=null&&ue?' (becsléssel)':''))+'<p>'+(u==null||v==null?'Hiányos előzmények':Math.round(Math.abs(v-u)/60000)===0?'Ugyanannyi idő':duration(Math.abs(v-u))+(v>u?' többlet':' csökkenés'))+'</p></div>'
 }
 const periods='<section><strong>Fűtési idő összehasonlítása</strong><div class="periods">'+compare('Heti',week0,end,shift(week0,-7),shift(end,-7),'Hétfőtől azonos időpontig')+compare('Havi',month0,monthEnd,month1,shift(monthEnd,-daysPrev),'Mindkét hónap első '+cap+' napja, azonos időpontig')+'</div></section>';
 let daily=[];
 for(let n=past?29:30;n>=(past?0:1);n--){
 let a=midnight(today,-n),b=midnight(a,1);
 daily.push({a,temp:average(a,b),sum:summary(heat,a,b).sum})
 }
 const monthLabel=dat.toLocaleDateString('hu-HU',{year:'numeric',month:'long'});
 const dayCount=new Date(year,month+1,0).getDate(),firstWeekday=(new Date(month0).getDay()+6)%7;
 const compactDuration=ms=>{const m=Math.round(ms/60000);return Math.floor(m/60)+':'+String(m%60).padStart(2,'0')};
 const actualToday=midnight(Date.now(),0);
 const calendarCells=Array.from({length:dayCount},(_,i)=>{
  const a=midnight(month0,i),b=Math.min(midnight(a,1),end),key=dateKey(a);
  const future=a>actualToday,available=a<end;
  const report=available?summary(heat,a,b):null;
  const value=report?.sum;
  const estimated=available&&estimatedAt(a,b)>0;
  const intensity=num(value)&&b>a?Math.min(1,value/(b-a)):0;
  const marker=estimated&&num(value)?'*':'';
  const label=num(value)?compactDuration(value)+marker:'—';
  const title=key+' · '+(num(value)?duration(value)+(estimated?' (becsléssel)':''):future?'Jövőbeli nap':'Nincs teljes adat');
  return '<button class="cal-day '+(a===today?'cal-selected ':'')+(num(value)?'cal-known':'cal-missing')+'" data-cal-date="'+key+'" '+(future?'disabled':'')+' style="--heat:'+(.09+intensity*.62).toFixed(3)+'" title="'+title+'" aria-label="'+title+'"><span>'+(i+1)+'</span><b>'+label+'</b></button>';
 }).join('');
 const calendar='<section><div class="bar"><strong>Fűtési naptár</strong><span>'+monthLabel+'</span></div><small>Napi kazánigény, óra:perc. Válassz egy napot a részletes statisztikához.</small><div class="calendar-grid">'+['H','K','Sze','Cs','P','Szo','V'].map(n=>'<div class="cal-weekday">'+n+'</div>').join('')+'<div style="grid-column:span '+Math.max(firstWeekday,1)+';display:'+(firstWeekday?'block':'none')+'"></div>'+calendarCells+'</div><small>* Becsült adatot tartalmaz · — Nincs teljes adat · A sötétebb/narancsosabb cella hosszabb fűtési arányt jelez.</small></section>';
 const historyStart=midnight(today,-30);
 const indoorHistory=this.ids.map(id=>intervals(rows(id),historyStart,end,s=>['unknown','unavailable'].includes(s.state)?null:s.attributes.current_temperature));
 const targetHistory=this.ids.map(id=>intervals(rows(id),historyStart,end,s=>['unknown','unavailable'].includes(s.state)?null:s.attributes.temperature));
 const previousBounds=Array.from({length:30},(_,i)=>[shift(today,-i-1),shift(end,-i-1)]);
 const comparable=equivalentHeatingDays(heat,outdoor,indoorHistory,targetHistory,today,end,previousBounds);
 const comparableAverage=comparable.matches.length?comparable.matches.reduce((total,p)=>total+p.time,0)/comparable.matches.length:null;
 const comparableDifference=num(comparableAverage)&&comparableAverage>0?(comparable.current.time/comparableAverage-1)*100:null;
 const percent=v=>Math.abs(v).toFixed(1).replace('.',',')+'%';
 const weatherEfficiency='<section><strong>Fűtési idő hasonló időjárásban</strong><small>Az előző 30 nap azonos napszakai közül kültérben ±1 °C, a két zóna mért és célhőfokában külön-külön ±0,5 °C eltéréssel keresünk összevethető adatokat.</small>'+line('Egyező napok száma',comparable.matches.length)+line('Kiválasztott nap fűtési igénye',duration(comparable.current.time)+(estimatedToday?' (becsléssel)':''))+line('Hasonló napok átlagos fűtési igénye',duration(comparableAverage))+(num(comparableDifference)?'<p class="eff-result">'+(Math.abs(comparableDifference)<.05?'A fűtési idő azonos.':percent(comparableDifference)+(comparableDifference<0?' rövidebb':' hosszabb')+' fűtési igény.')+'</p>':'<p>Legalább 4 órányi megfelelő adat és hasonló korábbi időszak kell az összehasonlításhoz.</p>')+(comparable.matches.length?'<small>A hasonló napok: '+comparable.matches.map(p=>new Date(p.a).toLocaleDateString('hu-HU',{month:'short',day:'numeric'})+(estimatedAt(p.a,p.b)?'*':'')).join(', ')+(comparable.matches.some(p=>estimatedAt(p.a,p.b))?' · * becsléssel':'')+'.</small>':'')+'<small>Az átlaghőfokokhoz legalább 95% adatelérhetőség kell. Ez a fűtési idő összevetése, a tényleges energiafogyasztás ettől eltérhet.</small></section>';
 const cold=daily.filter(p=>num(p.temp)).sort((a,b)=>a.temp-b.temp)[0],long=daily.filter(p=>num(p.sum)).sort((a,b)=>b.sum-a.sum)[0],both=daily.filter(p=>num(p.temp)&&num(p.sum));
 const short=t=>new Date(t).toLocaleDateString('hu-HU',{month:'short',day:'numeric'});
 let relation='Legalább két eltérő hőmérsékletű nap szükséges.';
 if(both.length>1){
 let avg=both.reduce((n,p)=>n+p.temp,0)/both.length,group=both.filter(p=>p.temp<=avg),warm=both.filter(p=>p.temp>avg);
 if(group.length&&warm.length){
 const mean=g=>duration(g.reduce((n,p)=>n+p.sum,0)/g.length);
 relation='A hűvösebb napokon átlagosan '+mean(group)+', a melegebbeken '+mean(warm)+' volt a fűtési igény. A határ a vizsgált napok átlaga ('+fmt(avg)+').'}
 }
 const records='<section><strong>Az utolsó 30 teljes nap</strong>'+line('Leghidegebb nap',cold?short(cold.a)+' · '+fmt(cold.temp):'—')+line('Legtöbb fűtés',long?short(long.a)+' · '+duration(long.sum):'—')+'<p>'+relation+'</p><small>'+both.length+' nap teljes kültéri és fűtési adataival</small></section>';
 const spanTime=t=>Math.round(t/60000)===0?'kevesebb mint egy percig':Math.round(t/60000)%60===0?Math.round(t/60000)/60+' órán át':duration(t)+'ig';
 const dayName=past?'Aznap':'Ma';
 const weatherText=diff==null?'A kültéri összehasonlításhoz még nincs elég adat.':diff===0?'A két nap átlaghőmérséklete azonos volt.':dayName+' átlagosan '+fmt(Math.abs(diff)).replace(',0 ',' ')+'-kal '+(diff<0?'hidegebb':'melegebb')+' volt, mint '+(past?'előző nap.':'tegnap.');
 const overview='<section class="summary"><strong>Napi összefoglaló</strong><span>'+weatherText+'</span><span>'+(day.sum==null?'A napi fűtési adatok hiányosak.':day.sum===0?'Egyik szint sem kért fűtést.':'A termosztátok összesen '+spanTime(day.sum)+' kértek fűtést.')+'</span><span>'+(parts[4]?'Az egyidejű fűtés ideje nem ismert.':parts[2]?'A két szint '+spanTime(parts[2])+' kért egyszerre fűtést.':'A két szint nem kért egyszerre fűtést.')+'</span></section>';
 const readings=clip(outdoor,today,end).map(p=>p[2]).filter(num);
 const extremes='<div class="extremes">'+['Minimum','Átlag','Maximum'].map((key,i)=>'<div><small>'+key+'</small><b>'+fmt(av==null?null:[Math.min(...readings),av,Math.max(...readings)][i])+'</b></div>').join('')+'</div>';
 function residual(i,a){
 const {done,current}=afterHeat(heat[i],a,today,end);
 const last=current||done.at(-1),mean=done.length?done.reduce((sum,z)=>sum+z.gain,0)/done.length:null;
 const plus=v=>(v>=.05?'+':'')+fmt(v);
 return '<div class="residual"><strong>Továbbmelegedés</strong>'+line('Átlagos emelkedés',done.length?plus(mean)+' · '+done.length+' mérés':'—')+
 (last?line((current?'Folyamatban':'Legutóbb')+' · '+clock(last.off)+' óta mért csúcs',fmt(last.peak)+' ('+plus(last.gain)+')')+'<small>'+clock(last.off)+'-kor '+fmt(last.base)+' volt.'+(last.gain>0?' A csúcsot '+clock(last.at)+'-kor érte el.':' Nem emelkedett a hőmérséklet.')+'</small>':'<small>Még nincs értékelhető mérés ezen a napon.</small>')+'</div>'
 }
 let top=this.ids.map((id,i)=>{
 let s=past?rows(id).at(-1):states[id],v=past?heat[i].at(-1)?.[2]:demand(states[this.ext[i]||id],!!this.ext[i]);
 return tile(i,names[i],fmt(s?.attributes.current_temperature),'Cél '+fmt(s?.attributes.temperature),v==null?'Nincs jel':v?'Fűtést kér':'Nincs igény',temp[i][0])
 }).join(''),out=past?rows(this.c.kulter).at(-1):states[this.c.kulter];
 let stats=temp.map(([a],i)=>{
 let min=Infinity,max=-Infinity,sum=0,time=0,cool=0,dt=0,prev;
 for(let [l,r,v] of a){
 if(r<=today||!num(v)){prev=null;continue}
 let ms=r-Math.max(l,today);time+=ms;sum+=ms*v;min=Math.min(min,v);max=Math.max(max,v);
 if(prev&&l>prev[0]&&l-prev[0]<=2*H&&heat[i].some(([p,q,on])=>on===false&&p<=prev[0]&&q>=l)){dt+=l-prev[0];cool+=prev[1]-v}
 if(!prev||prev[1]!==v)prev=[Math.max(l,today),v]
 }
 return '<section><strong>'+names[i]+' · '+(past?this.date:'ma')+'</strong>'+line('Minimum / maximum',fmt(min)+' / '+fmt(max))+line('Átlag',fmt(sum/time))+line('Hányszor kért fűtést a termosztát?',day.starts[i]??'—')+line('Egy fűtési ciklus átlagos hossza',cycle(heat[i]))+line('1 °C-os felmelegedés átlagos ideje',rise(i))+line('Átlagos lehűlés két fűtés között',dt>=H?(cool*H/dt).toFixed(2).replace('.',',')+' °C/óra':'—')+residual(i,a)+'</section>'
 }).join('');
 this.shadowRoot.innerHTML=`<style>
 :host{display:block;background:#0a1220;color:#f1f5fb;font:15px/1.5 system-ui;min-height:100vh}
 main{max-width:1220px;margin:auto;padding:18px}h2{font-size:clamp(20px,3vw,30px);margin:0 0 16px}
 section{background:linear-gradient(125deg,#1b293d,#131e30);border:1px solid #304057;border-radius:20px;padding:18px;min-width:0}
 .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:14px}.two{grid-template-columns:1fr 1fr;margin-top:14px}
 big,strong{display:block;font-weight:650}big{font-size:32px}strong{font-size:18px}
 .row,.axis,.bar{display:flex;align-items:center;justify-content:space-between;gap:6px}.row{padding:7px 0;border-bottom:1px solid #ffffff12}.bar{flex-wrap:wrap}
 button{background:#283952;color:white;border:0;border-radius:10px;padding:9px;cursor:pointer}button.sel{background:#506a8c}
 small,.axis,p{color:#b4c3d7;font-size:13px}.plot{margin:22px 0 0 64px;position:relative;height:190px}
 .tick{position:absolute;width:100%;border-top:1px solid #ffffff23}.tick span{position:absolute;right:101%;white-space:nowrap;transform:translateY(-50%)}
 svg{position:absolute;width:100%;height:100%}.axis{margin:10px 0 12px 64px}.band{display:grid;grid-template-columns:64px 1fr;align-items:center;margin-top:7px}.band div{height:12px;border-radius:6px;overflow:hidden;position:relative;background:repeating-linear-gradient(45deg,#192638,#192638 4px,#49526a 5px)}i{position:absolute;height:100%}
 .week{display:flex;justify-content:space-around;align-items:end;height:155px;text-align:center}.week b{display:block;background:#ffab40;border-radius:6px 6px 0 0;margin:4px auto;width:72%}
 .plot{height:clamp(225px,25vw,318px);margin-top:30px;touch-action:pan-y}.tick{border-top:1px dashed #a3bdd326;font-size:13px;color:#b8cadd}.axis{margin:14px 0 22px 64px}.band{margin-top:12px}.band div{height:9px}.band i{border-radius:8px}.band+small{display:block;margin-top:12px}
 .week{height:174px;background:repeating-linear-gradient(to top,transparent 0 31px,#94bade17 31px 32px);background-position:0 -29px}.week>div{flex:1}.week b{width:53%;max-width:48px;background:linear-gradient(#ffca78,#ef9029);border-radius:8px 8px 3px 3px;margin:6px auto}.week small{color:#f6f7fa;font-weight:600}.week>div:last-child b{background:linear-gradient(#88dcff,#299ada)}
 .bar>div{background:#0b1525;border-radius:12px;padding:4px}button{background:transparent;color:#bfd0e6;padding:8px 16px;font-weight:600}button.sel{background:#354a66;color:white}p{font-size:14px;margin:14px 0}
 .guide{position:absolute;inset:0 auto 0 0;border-left:1px dashed #dee9ff90;pointer-events:none}.tip{position:absolute;top:3px;white-space:pre;pointer-events:none;border:1px solid #435570;background:#0a1326f5;padding:10px;border-radius:10px;font-size:13px;line-height:1.75;color:#fff;box-shadow:0 6px 24px #0004}
 @media(max-width:700px){main{padding:8px}.grid{grid-template-columns:1fr 1fr;gap:8px}.grid section:last-child:nth-child(3){grid-column:span 2}.two{grid-template-columns:1fr}section{padding:12px}big{font-size:24px}.axis{font-size:10px}strong{font-size:16px}:host{font-size:13px}}
 .plot.weather{height:clamp(170px,17vw,224px)}.air{display:flex;align-items:center;gap:12px 26px;flex-wrap:wrap;margin:15px 0 34px}.air b{display:block;font-size:23px}.air div:first-child b{color:#6de1c6}.air span{background:#6de1c612;color:#9bead9;padding:8px 14px;border-radius:12px;font-weight:600}.air span:empty{display:none}input{font:inherit;background:#203048;color:white;color-scheme:dark;padding:7px;border-radius:9px;border:1px solid #456}em{display:inline-block;font-style:normal}@media(prefers-reduced-motion:no-preference){em{animation:pulse 1.6s ease infinite alternate}}@keyframes pulse{to{transform:scale(1.16);opacity:.74}}header{margin-bottom:14px}
 .daily .row b{white-space:nowrap}.daily p{color:#fff;font-weight:600;margin:12px 0 6px}.daily .row:nth-of-type(3){color:#c6a4ff;font-weight:650} main{max-width:none;width:94%;box-sizing:border-box;padding:20px 0;font-size:16px}header strong{font-size:24px}.four{grid-template-columns:repeat(4,minmax(0,1fr))}.mini{position:static;display:block;height:38px;margin-top:12px}.summary,.charts,.periods,.split{display:grid;align-items:center;gap:16px}.summary{grid-template-columns:auto 1fr 1fr 1fr;margin-bottom:14px;font-size:15px}.summary span{border-left:2px solid #6de1c6;padding-left:12px}.charts{grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);align-items:stretch}.outside .weather{height:250px}.split{grid-template-columns:38% 1fr;margin-top:14px}.ring{width:100%;max-width:184px;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;margin:auto}.ring div{width:76%;aspect-ratio:1;background:#152236;border-radius:50%;display:flex;flex-direction:column;justify-content:center;text-align:center;font-size:13px}.periods{grid-template-columns:1fr 1fr;margin-top:14px;align-items:start}.track{display:flex;height:10px;border-radius:8px;overflow:hidden;background:#304057;margin:10px 0}.row b{text-align:right}.row{flex-wrap:wrap}.two{grid-template-columns:repeat(2,minmax(0,1fr))}.two section{overflow-wrap:anywhere}
 @media(max-width:1240px){.charts{grid-template-columns:1fr}.outside .weather{height:180px}.split,.periods{grid-template-columns:1fr}.summary{grid-template-columns:1fr 1fr}.four{grid-template-columns:1fr 1fr}}
 @media(max-width:760px){.two,.summary{grid-template-columns:1fr}main{font-size:14px;padding:10px 0}.daily .row b{white-space:normal}.four section{padding:10px}.four big{font-size:23px}.four strong{font-size:15px}.summary{gap:9px}header strong{font-size:20px}.periods{gap:8px}.ring{max-width:148px}.mini{height:28px}.grid.four{gap:8px}}
 .four svg.tile{display:block;position:static;width:100%;height:auto;min-width:0}.four{gap:12px}@media(max-width:680px){.grid.four{grid-template-columns:1fr}} .outside{display:flex;flex-direction:column}.outside .weather{flex:1 0 165px;min-height:165px}.outside .air{margin:10px 0 18px}.rangeLabel{font-size:14px;color:#b9c9de;margin-top:8px}.extremes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:8px}.extremes div{padding:10px 4px;background:#0d19296b;border:1px solid #ffffff0f;border-radius:12px;text-align:center}.extremes b{font-size:clamp(16px,1.35vw,23px);display:block;color:#6de1c6}.extremes div:first-child b{color:#48c6ff}.extremes div:last-child b{color:#ffab40}
 .calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;margin:12px 0}.cal-weekday{text-align:center;font-size:12px;color:#b9c9de;font-weight:650}.calendar-grid button.cal-day{padding:8px 3px;min-width:0;display:grid;gap:5px;border-radius:7px;border:1px solid #ffffff18;text-align:center;font-size:13px;color:#f5f7fa;background:#202e40}.calendar-grid button.cal-known{background:rgba(239,144,41,var(--heat))}.calendar-grid button.cal-day b{font-size:12px;white-space:nowrap}.calendar-grid button.cal-selected{border:2px solid #83dcff}.calendar-grid button:disabled{opacity:.25;cursor:default}.eff-result{font-weight:650;color:#6de1c6}@media(max-width:400px){.calendar-grid{gap:3px}.calendar-grid button.cal-day b{font-size:10px}.calendar-grid button.cal-day{padding:5px 1px}}
 .residual{margin-top:16px;padding-top:12px;border-top:1px solid #42546a}.residual strong{color:#c6a4ff}.note{grid-column:1/-1;padding:0 6px}.two section{font-size:17px}.two small,.note{font-size:15px}.two strong{font-size:20px}.two .row{padding:9px 0}.two .ring{max-width:244px}.two .ring div{font-size:16px}.split{grid-template-columns:42% 1fr}.two .week small{font-size:14px}
 @media(max-width:1240px){.split{grid-template-columns:1fr}.two .ring{max-width:202px}.two section{font-size:16px}.outside .weather{flex-basis:190px}}
 @media(max-width:760px){.two section{font-size:15px}.two .ring{max-width:192px}.two strong{font-size:17px}.two small,.note{font-size:13px}.extremes{gap:4px}.two .week small{font-size:12px}.summary{font-size:14px}}
 </style><main><header class="bar"><strong>Fűtési statisztika</strong><div><input aria-label="Kiválasztott nap" type="date" max="${dateKey(Date.now())}" value="${past?this.date:dateKey(Date.now())}"> <button id="now">Ma</button></div></header>${past?'<p>Nap végi állapotok · '+this.date+'</p>':''}<div class="grid four">${top}${tile(2,'Kültér',fmt(out?.attributes.temperature??Number(out?.state)),'Átlag '+fmt(av),past?'Aznap':'Ma',outdoor)}${boiler}</div>${overview}<div class="charts">
 <section><div class="bar"><strong>Beltéri hőmérséklet</strong><div>${[1,7,30].map(n=>'<button class="'+(n===this.days?'sel':'')+'" data-n="'+n+'">'+(n===1?'24 óra':n+' nap')+'</button>').join(' ')}</div></div>
 <p><span style="color:#ffab40">● Földszint</span>　<span style="color:#48c6ff">● Emelet</span>　┄ Célérték</p><p>Simított görbe · ${this.days===1?"10 perces":this.days===7?"30 perces":"2 órás"} átlagok · Érintésre a mért érték látszik</p>
 ${this.busy?'Betöltés…':this.error?'Az előzmények nem érhetők el. Ellenőrizd a History integrációt és a hozzáférést.':''}
 <div class="plot">${[0,1,2,3,4].map(i=>'<div class="tick" style="top:'+i*25+'%"><span>'+fmt(hi-i*(hi-lo)/4)+'</span></div>').join('')}<svg viewBox="0 0 1000 190" preserveAspectRatio="none"><defs>${colors.map((c,i)=>'<linearGradient id="wash'+i+'" x2="0%" y2="100%"><stop stop-color="'+c+'" stop-opacity=".19"/><stop offset="1" stop-color="'+c+'" stop-opacity=".01"/></linearGradient>').join('')}</defs>${fills}${paths}</svg><div class="guide" hidden></div><div class="tip" hidden></div></div><div class="axis">${labels}</div>${bands}
 <small>* Legalább egy zóna fűtést kér · Sraffozás = adathiány</small></section>
 <section class="outside"><div class="bar"><strong>Kültéri hőmérséklet</strong><small>Simított görbe · ${this.days===1?'24 óra':this.days+' nap'}</small></div><div class="air"><div><small>${past?'Napi átlag':'Ma '+clock(end)+'-ig'}</small><b>${fmt(av)}</b></div><div><small>${past?'Előző napi átlag':'Tegnap '+clock(until)+'-ig'}</small><b>${fmt(old)}</b></div><span>${comparison}</span></div>${outside}<div class="rangeLabel">${past?this.date:"Ma éjféltől "+clock(end)+"-ig"}</div>${extremes}</section></div>
 <div class="grid two"><section><strong>Napi fűtési idő (óra)</strong><div class="week">${week.map((v,i)=>'<div><small>'+(v==null?'—':(v/H).toFixed(1).replace('.',','))+'</small><b style="height:'+100*v/Math.max(H,...week)+'px"></b>'+new Date(midnight(today,i-6)).toLocaleDateString('hu-HU',{weekday:'short'})+'</div>').join('')}</div></section>
 <section class="daily"><strong>Mennyi ideig kértek fűtést a termosztátok${past?'':' ma'}?</strong>
 ${line('Földszint',observedDuration(day.totals[0],day.observedTotals[0]))+line('Emelet',observedDuration(day.totals[1],day.observedTotals[1]))+line(past?'Aznap összesen':'Ma '+clock(end)+'-ig',observedDuration(day.sum,day.observedSum))+line(past?'Előző nap':'Tegnap '+clock(until)+'-ig',duration(prior)+(prior!=null&&estimatedAt(yesterday,until)?' (becsléssel)':''))}
 <p>${day.sum==null||prior==null?'Az összehasonlításhoz még nincs elég adat.':Math.round(day.sum/60000)===Math.round(prior/60000)?'A két időtartam percre kerekítve azonos.':'A különbség '+duration(Math.abs(Math.round(day.sum/60000)-Math.round(prior/60000))*60000)+(prior?' ('+delta+')':day.sum>prior?' többlet':'')+'.'}</p>
 <small>Ha mindkét szint egyszerre kér fűtést, ezt az időt csak egyszer számoljuk bele az összesítésbe.</small></section>${split}<section><strong>Fűtési komfort</strong><small>A nap ismert hőmérsékleti adatai alapján. Ideális: a beállított hőfok ±0,5 °C-os tartományában.</small>${comfort}</section>${stats}<small class="note">A továbbmelegedést a fűtéskérés végétől a következő kérésig, legfeljebb két órán át figyeljük. Az átlagba csak a lezárt, hiánytalan mérések kerülnek bele. A napsütés és más hőforrások is emelhetik a hőmérsékletet.</small>${calendar}${weatherEfficiency}${periods}${records}</div>
 <small>Az időtartam a zónák igényét jelzi. A fűtési időstatisztikák 10 percnél rövidebb, azonos állapotokkal határolt kimaradásokat becsléssel pótolnak. A többi adathiány megmarad. A hőmérsékleti statisztika az elérhető mintákból készül.</small></main>`;
 for(const selector of ['.plot','.weather']){const plot=this.shadowRoot.querySelector(selector);if(!plot)continue;const tip=plot.querySelector('.tip'),guide=plot.querySelector('.guide');
 plot.onpointermove=plot.onpointerdown=e=>{
 let rect=plot.getBoundingClientRect(),px=Math.max(0,Math.min(rect.width,e.clientX-rect.left)),t=Math.min(end-1,start+(end-start)*px/rect.width);
 const read=a=>a.find(([l,r])=>l<=t&&t<r)?.[2];
 tip.textContent=selector==='.weather'?new Date(t).toLocaleString('hu-HU',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})+' · '+fmt(read(outdoor)):new Date(t).toLocaleString('hu-HU',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})+' · mért / cél'+temp.map(([a,b],i)=>'\n'+names[i]+'   '+fmt(read(a))+' / '+fmt(read(b))).join('')+'\nKültér   '+fmt(read(outdoor));
 tip.hidden=guide.hidden=false;guide.style.left=px+'px';tip.style.left=Math.max(-48,Math.min(rect.width-tip.offsetWidth,px>rect.width/2?px-tip.offsetWidth-10:px+10))+'px'
 };
 plot.onpointerleave=()=>tip.hidden=guide.hidden=true;}
 this.shadowRoot.querySelector('input').onchange=e=>{let v=e.target.value;if(v&&v<=dateKey(Date.now())){this.date=v;this.data={};this.load()}};
 this.shadowRoot.querySelector('#now').onclick=()=>{this.date=null;this.data={};this.load()};
 this.shadowRoot.querySelectorAll('[data-cal-date]').forEach(b=>b.onclick=()=>{this.date=b.dataset.calDate===dateKey(Date.now())?null:b.dataset.calDate;this.data={};this.load()});
 this.shadowRoot.querySelectorAll('[data-n]').forEach(b=>b.onclick=()=>{this.days=+b.dataset.n;this.draw()})
 }
}
if(!customElements.get('heating-statistics-card'))customElements.define('heating-statistics-card',HeatingStatisticsCard);
window.customCards=window.customCards||[];
if(!window.customCards.some(card=>card.type==='heating-statistics-card')){
 window.customCards.push({type:'heating-statistics-card',name:'Fűtési statisztika',description:'Két zónás fűtési statisztika és hőmérsékleti előzmények.'});
}
})();
