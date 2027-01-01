// All times are seconds until playback. Notes are [start, MIDI key, duration, strength, program].
'use strict'
const SR=24000, clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const defaults={voices:3,repeat:125,minimum:56,threshold:.12,backing:63,cluster:32,tempo:100,transpose:0,drums:100,wet:1.1,texture:85,gate:75,variety:35,body:1.5,presence:1,compression:45,ceiling:-1,octaves:true,post:false,pin:-1,seed:11}
function parseMidi(buffer){
 const data=new Uint8Array(buffer),v=new DataView(buffer)
 let pos=0,end=data.length
 function check(n){if(pos+n>end)throw Error('Incomplete MIDI file.')}
 function byte(){check(1);return data[pos++]}
 function number(n){let x=0;while(n--)x=x*256+byte();return x}
 function variable(){let x=0;for(let i=0;i<4;i++){let b=byte();x=x*128+(b&127);if(b<128)return x}throw Error('Invalid MIDI delta.')}
 function chunk(name){end=data.length;check(8);if(String.fromCharCode(...data.subarray(pos,pos+4))!==name)throw Error('Expected '+name);pos+=4;const n=number(4);check(n);end=pos+n}
 chunk('MThd')
 const fmt=number(2),tracks=number(2),ppq=number(2)
 if(fmt>1||!ppq||ppq>=32768)throw Error('Use a PPQ format 0 or 1 MIDI file.')
 const events=[]
 for(let t=0;t<tracks;t++){
  pos=end;chunk('MTrk');let tick=0,status=0
  while(pos<end){
   tick+=variable();const next=byte()
   if(next>=128)status=next;else pos--
   if(status===255){
    const type=byte(),len=variable();check(len)
    if(type===81&&len===3)events.push([tick,0,0,number(3),0]);else pos+=len
    if(type===47)break
   }else if(status===240||status===247){let len=variable();check(len);pos+=len}
   else if(status>=128&&status<240){
    let code=status>>4,ch=status&15,key=byte(),value=code===12||code===13?0:byte()
    if(key>127||value>127)throw Error('Invalid MIDI data.')
    if([8,9,12].includes(code))events.push([tick,code,ch,key,value])
   }else throw Error('Invalid MIDI running status.')
   if(events.length>250000)throw Error('MIDI event limit exceeded.')
  }
 }
 let last=0,time=0,tempo=500000
 const notes=[],open=new Map(),parts=new Uint8Array(16)
 for(const [tick,code,ch,k,vel] of events.sort((a,b)=>a[0]-b[0])){
  time+=(tick-last)*tempo/1e6/ppq;last=tick
  const id=ch*128+k
  if(code===0)tempo=k
  else if(code===12)parts[ch]=k
  else if(code===9&&vel){
   if(!open.has(id))open.set(id,[])
   open.get(id).push([time,k,.15,vel/127,ch===9?-1:parts[ch]])
  }else if(open.get(id)?.length){let n=open.get(id).shift();n[2]=Math.max(.055,time-n[0]);notes.push(n)}
 }
 for(const q of open.values())for(const n of q)notes.push(n)
 if(!notes.length)throw Error('No MIDI notes found.')
 return {notes,seconds:notes.reduce((m,n)=>Math.max(m,n[0]+n[2]),0)+.18}
}
function makeMidi(notes){
 const u16=x=>[x>>8,x&255],u32=x=>[...u16(x>>>16),...u16(x&65535)]
 const vlq=x=>{let b=[x&127];while(x>127){x>>>=7;b.unshift(128|(x&127))}return b}
 let tracks=[]
 for(const [idx,p] of [...new Set(notes.map(n=>n[4]))].sort((a,b)=>a-b).entries()){
  const ch=p===-1?9:idx%15+(idx%15>=9?1:0)
  let ev=p<0?[]:[[0,192+ch,p%128]]
  for(const [t,k,d,g,part] of notes)if(p===part){
   ev.push([Math.round(t*960),144+ch,k,clamp(Math.round(115*g),1,127)],[Math.round((t+d)*960),128+ch,k,0])
  }
  let arr=[],last=0
  for(const [tick,...bytes] of ev.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){arr.push(...vlq(tick-last),...bytes);last=tick}
  arr.push(0,255,47,0);tracks.push(Uint8Array.from([77,84,114,107,...u32(arr.length),...arr]))
 }
 return new Blob([Uint8Array.from([77,84,104,100,0,0,0,6,0,1,...u16(tracks.length),...u16(480)]),...tracks],{type:'audio/midi'})
}
function arrange(notes,o){
 const groups=[],last=new Map(),out=[]
 for(let [t,k,d,v,p] of notes.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3])){
  if(p!==-1?(v<o.threshold||d<o.minimum/1000):!o.drums)continue
  if(p!==-1)k=clamp(k+o.transpose,0,127)
  const idx=k+(p===-1?128:0),old=last.get(idx)
  if(old&&t-old[0]<(p===-1?.024:Math.max(1,o.repeat)/1000)){
   old[2]=Math.max(old[2],t+d-old[0]);old[3]=Math.max(old[3],v);continue
  }
  const n=[t,k,d,v,p];last.set(idx,n)
  if(!groups.length||t-groups.at(-1)[0][0]>o.cluster/1000)groups.push([])
  groups.at(-1).push(n)
 }
 let active=[],prev=70
 for(const group of groups){
  const t=Math.round(group[0][0]*SR*100/o.tempo)/SR,keys=group.filter(n=>n[4]!==-1).map(n=>n[1])
  const top=Math.max(...keys),bass=Math.min(...keys)
  function rank([a,k,d,v,p]){
   return p===-1?.55+v*.5:v*.65+.16*Math.min(d/.27,1)+.23*(k===top)+.14*(k===bass&&o.voices>1)+.11*(1-Math.min(1,Math.abs(k-prev)/18))
  }
  const seen=new Set(),take=[]
  for(const n of group.sort((a,b)=>rank(b)-rank(a))){
   const k=n[4]===-1?n[1]+128:o.octaves?n[1]%12:n[1]
   if(seen.has(k))continue
   seen.add(k);take.push(n);if(take.length===o.voices)break
  }
  active=active.filter(n=>n[0]+n[2]>t+1e-8).sort((a,b)=>a[3]-b[3])
  while(active.length+take.length>o.voices){const n=active.shift();n[2]=t-n[0]}
  const lead=take.find(n=>n[4]!==-1)
  if(lead)prev=lead[1]
  for(const n of take){
   const [a,k,d,v,p]=n,gain=v*(n===lead||p===-1?1:o.backing/100)
   if(!gain)continue
   const play=[t,k,clamp(o.gate*d/o.tempo,.048,p===-1?.108:.255),gain,p]
   active.push(play);out.push(play)
  }
 }
 return out.filter(n=>n[2]>=.014).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
}
function peak(y){let m=0;for(let x of y)m=Math.max(m,Math.abs(x));return m}
function encode(y,normalize=true){
 const buf=new ArrayBuffer(44+y.length*2),dv=new DataView(buf)
 const tag=(i,s)=>[...s].forEach((c,j)=>dv.setUint8(i+j,c.charCodeAt(0)))
 tag(0,'RIFF');tag(8,'WAVEfmt ');tag(36,'data')
 for(let [i,n] of [[4,buf.byteLength-8],[16,16],[24,SR],[28,2*SR],[40,2*y.length]])dv.setUint32(i,n,true)
 for(let [i,n] of [[20,1],[22,1],[32,2],[34,16]])dv.setUint16(i,n,true)
 const scale=normalize?29000/Math.max(peak(y),1e-9):32767
 for(let i=0;i<y.length;i++)dv.setInt16(44+i*2,Math.round(clamp(y[i]*scale,-32767,32767)),true)
 return buf
}
// All DSP is applied to recorded samples. Nothing from the input waveform enters this bus.
function master(x,o){
 let m=peak(x)
 for(let i=0;i<x.length;i++)x[i]/=m
 function filter(f,db,q,hp=false){
  const A=10**(db/40),w=2*Math.PI*f/SR,c=Math.cos(w),a=Math.sin(w)/(2*q)
  const b0=hp?(1+c)/2:1+a*A,b1=hp?-1-c:-2*c,b2=hp?b0:1-a*A,a0=1+a/A,a1=-2*c,a2=1-a/A
  let z1=0,z2=0
  for(let i=0;i<x.length;i++){const u=x[i],v=(b0*u+z1)/a0;z1=b1*u-a1*v+z2;z2=b2*u-a2*v;x[i]=v}
 }
 filter(35,0,Math.SQRT1_2,true);filter(145,o.body,.86);filter(390,-1.65,1.15);filter(2600,o.presence,.88)
 let smooth=0,squares=0
 for(let j=0;j<x.length;j+=48){
  let sum=0;for(let i=j;i<Math.min(j+48,x.length);i++)sum+=x[i]*x[i]
  const db=10*Math.log10(sum/48+1e-12)+21,gr=(db<-4?0:db>4?db:(db+4)**2/16)*o.compression/130
  const before=smooth;smooth+=(gr-smooth)*(gr>smooth?.199:.01724)
  for(let i=j;i<Math.min(j+48,x.length);i++){
   x[i]*=10**(-(before+(smooth-before)*(i-j)/48)/20);squares+=x[i]*x[i]
  }
 }
 const makeup=Math.min(3.2,.132/Math.sqrt(squares/x.length+1e-14)),cap=10**(o.ceiling/20)
 // Linked peak envelope with 10 ms lookahead and 80 ms recovery.
 let gain=1,head=0,tail=0
 const queue=new Int32Array(512)
 for(let i=0;i<x.length+240;i++){
  if(i<x.length){
   while(tail>head&&Math.abs(x[queue[(tail-1)%512]])<=Math.abs(x[i]))tail--
   queue[tail++%512]=i
  }
  if(i<240)continue
  const j=i-240
  while(head<tail&&queue[head%512]<j)head++
  const bound=cap/(Math.abs(x[queue[head%512]])*makeup+1e-10)
  gain=Math.min(bound,gain+(1-gain)/1920)
  x[j]=clamp(x[j]*makeup*gain,-cap,cap)
 }
 return x
}
function sampler(index,pcm){
 const {rows,pads,tuning}=index
 function clip(i,r,n){
  let [off,len]=rows[i],max=0,start=0
  for(let j=0;j<len;j++)max=Math.max(max,Math.abs(pcm[off+j]))
  while(start<len&&Math.abs(pcm[off+start])<=.12*max)start++
  start=Math.max(0,start-48)
  const count=Math.min(n,Math.ceil((len-1-start)/r)),a=new Float32Array(count)
  let mean=0,energy=0
  for(let j=0;j<count;j++){
   const u=start+r*j,h=Math.floor(u)
   a[j]=(pcm[off+h]+(u-h)*(pcm[off+h+1]-pcm[off+h]))/32767;mean+=a[j]
  }
  const attack=Math.min(56,Math.floor(count/6)),release=Math.min(630,Math.floor(count/3))
  for(let j=0;j<count;j++){
   a[j]=(a[j]-mean/count)*Math.min(1,j/Math.max(1,attack-1),(count-1-j)/Math.max(1,release-1))*Math.exp(-j/(SR*.205))
   energy+=a[j]*a[j]
  }
  const scale=Math.max(.001,Math.sqrt(energy/count),peak(a)/6)
  for(let j=0;j<count;j++)a[j]/=scale
  return a
 }
 function choices(k,n,wet){
  while(k<36)k+=12
  while(k>91)k-=12
  const target=440*2**((k-69)/12),pool=[]
  rows.forEach(([off,len,src,w,f,q,tonal],i)=>{
   const r=target/f
   if(!tonal||q<.095||r<=.5||r>=2.5)return
   pool.push([wet*w+1.02*Math.sqrt(q)-.49*Math.abs(Math.log2(r))+.24*Math.min(1,len/r/n),i,r])
  })
  if(!pool.length)return tuning[k]
  pool.sort((a,b)=>b[0]-a[0]||b[1]-a[1])
  const seen=new Set(),out=[]
  for(const [v,i,r] of pool){
   if(v<pool[0][0]-.19||out.length>=4)break
   if(!seen.has(rows[i][2])){seen.add(rows[i][2]);out.push([i,r])}
  }
  return out
 }
 function render({notes,seconds},options){
  const o={...defaults,...options}
  if(!Number.isFinite(seconds)||seconds<=0||seconds>600||notes.length>30000)throw Error('Use up to 10 minutes and 30,000 notes.')
  const seq=arrange(notes.filter(n=>n[0]<seconds),o)
  if(!seq.length)throw Error('No notes survived. Lower minimum length or strength.')
  const y=new Float32Array(Math.round(seconds*SR*100/o.tempo)),events=[],groups=[],cache=new Map()
  let seed=o.seed>>>0
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  function put(t,k,i,r,n,gain,layer){
   const s=Math.round(t*SR);n=Math.min(n,y.length-s)
   if(n<8||gain<=0)return
   const a=clip(i,r,n)
   for(let j=0;j<a.length;j++)y[s+j]+=a[j]*gain
   events.push({start:s,key:k,row:i,file:rows[i][2],rate:r,frames:a.length,gain,layer})
  }
  for(let n of seq){
   if(!groups.length||groups.at(-1)[0][0]!==n[0])groups.push([])
   groups.at(-1).push(n)
  }
  groups.forEach((group,j)=>{
   const t=group[0][0];let lead
   for(const note of group){
    const [,k,d,v,p]=note,n=Math.round(d*SR)
    if(p===-1){put(t,k,pads[k%pads.length],[35,36].includes(k)?.7:[42,44,46].includes(k)?1.45:1,n,v*.0065*o.drums,'drum');continue}
    if(!lead||v>=lead[3])lead=note
    const tag=k+'-'+Math.round(n/600)
    if(!cache.has(tag))cache.set(tag,choices(k,n,o.wet))
    const opts=cache.get(tag),[i,r]=opts[random()<o.variety/100?Math.floor(random()*opts.length):0]
    put(t,k,i,r,n,v*(k<55?.82:1),'pitch')
   }
   if(lead&&o.wet&&o.texture){
    const [,k,d,v]=lead,gap=j+1<groups.length?groups[j+1][0][0]-t:.3
    const i=pads.includes(o.pin)?o.pin:pads[(Math.floor(j/3)+k%5)%pads.length]
    let r=440*2**((k-69)/12)/rows[i][4];r*=2**(-Math.round(Math.log2(r)))
    put(t,k,i,r,Math.round(SR*Math.min(.158,gap*.86,d)),v*o.wet*.0057*o.texture,'texture')
   }
  })
  if(!(peak(y)>1e-8))throw Error('Silent mix. Raise the drum or backing level.')
  const dry=encode(y),mix=o.post?encode(master(y,o),false):dry
  const log={settings:o,score:seq,sample_events:events}
  return {dry,mix,midi:makeMidi(seq),log,notes:seq,post:o.post,count:seq.length,original:notes.length,samples:new Set(events.map(e=>e.file)).size,duration:y.length/SR,peak:+(20*Math.log10(peak(new Int16Array(mix,44))/32768)).toFixed(2)}
 }
 return {render,preview:i=>encode(clip(i,1,9600))}
}
