'use strict'
const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)]
const knobs=[
 ['noteSettings','voices','Max voices',1,10,1,3,''],
 ['noteSettings','repeat','Repeat guard',0,275,5,125,' ms'],
 ['noteSettings','minimum','Min. note length',0,200,2,56,' ms'],
 ['noteSettings','threshold','Min. strength',0,.95,.01,.12,''],
 ['noteSettings','backing','Backing notes',0,100,1,63,'%'],
 ['timing','cluster','Chord window',0,85,1,32,' ms'],
 ['timing','tempo','Tempo',65,145,1,100,'%'],
 ['timing','transpose','Transpose',-12,12,1,0,' st'],
 ['timing','drums','MIDI drums',0,150,5,100,'%'],
 ['tone','wet','Wet sample preference',0,1.4,.05,1.1,''],
 ['tone','texture','Bubbling layer',0,160,5,85,'%'],
 ['tone','gate','Trim length',25,120,1,75,'%'],
 ['tone','variety','Sample variety',0,100,1,35,'%'],
 ['bus','body','Body · 145 Hz',-5,5,.5,1.5,' dB'],
 ['bus','presence','Presence · 2.6 kHz',-5,5,.5,1,' dB'],
 ['bus','compression','Compression',0,100,1,45,'%'],
 ['bus','ceiling','Peak ceiling',-6,-.5,.5,-1,' dBFS']]
let seed=11,pin=-1,src='fur_elise',file=null,label='Für Elise',subtitle='Ludwig van Beethoven',version=0,mode='wave',last=null,busy=false,current='mix',rows=[],cached=false
const audio=new Audio(), audition=new Audio(),wave=$('wave'),sounds={},reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
function msg(s){$('message').textContent=s}
function dirty(){version++;if(!busy)msg('Changes pending. Render to hear them.')}
function select(q,e){for(const b of all(q))b.classList.toggle('on',b===e)}
function time(t){return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
for(const [zone,id,name,min,max,step,val,unit] of knobs){
 const box=document.createElement('div');box.className='knob'
 box.innerHTML='<div class="row"><label for="'+id+'">'+name+'</label><output></output></div><input id="'+id+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+val+'">'
 $(zone).append(box)
 const update=()=>{let x=+$(id).value;box.querySelector('output').textContent=(step<.1?x.toFixed(2):x)+unit;$(id).style.setProperty('--pos',100*(x-min)/(max-min)+'%')}
 $(id).oninput=()=>{update();if(zone==='noteSettings')select('[data-preset]',null);dirty()};update()
}
for(const b of all('[data-tab]'))b.onclick=()=>{select('[data-tab]',b);for(const pane of all('.pane'))pane.hidden=pane.id!==b.dataset.tab}
const defaults={solo:[1,105,42,.11,55,true],balanced:[3,125,56,.12,63,true],party:[7,65,26,.03,86,false]}
for(const b of all('[data-preset]'))b.onclick=()=>{
 const x=defaults[b.dataset.preset]
 ;['voices','repeat','minimum','threshold','backing'].forEach((k,j)=>{$(k).value=x[j];$(k).oninput()})
 $('octaves').checked=x[5];select('[data-preset]',b)
}
$('post').onchange=()=>{$('bus').hidden=!$('post').checked;dirty()}
$('octaves').onchange=()=>{select('[data-preset]',null);dirty()}
$('auto').onclick=()=>{pin=-1;select('#pads button',null);$('auto').classList.add('on');dirty()}
$('shuffle').onclick=()=>{seed=(seed+137)%10000;$('variety').value=Math.max(50,+$('variety').value);$('variety').oninput();msg('New sample order. Render to hear it.')}
$('reset').onclick=()=>{
 for(const [,id] of knobs){
  const slider=$(id)
  slider.value=slider.defaultValue
  slider.oninput()
 }
 seed=11;$('auto').click();$('post').checked=false;$('post').onchange();document.querySelector('[data-preset=balanced]').click()
}
function preview(i){
 if(i===undefined)return
 audition.src='/sample/'+i;audition.play().catch(()=>msg('Sample playback blocked by the browser.'));pop('♫')
}
$('character').onclick=()=>preview(pin<0?rows[Math.floor(Math.random()*rows.length)]?.[0]:pin)
$('character').onkeydown=e=>{if(e.key==='Enter')$('character').click()}
$('help').onclick=()=>$('guide').showModal();$('close').onclick=()=>$('guide').close()
function choose(f,key,name,sub){
 file=f;src=key;label=name;subtitle=sub
 $('filelabel').textContent=f?f.name:'Drop your song or browse'
 for(const b of all('[data-demo]'))b.classList.toggle('on',b.dataset.demo===src)
 dirty()
}
for(const b of all('[data-demo]'))b.onclick=()=>{
 if(busy)return
 const elise=b.dataset.demo==='fur_elise'
 choose(null,b.dataset.demo,elise?'Für Elise':'Eine kleine Nachtmusik',elise?'Ludwig van Beethoven':'Wolfgang Amadeus Mozart');render()
}
function upload(f){
 if(!f)return
 if(!/\.(wav|mid|midi)$/i.test(f.name)||f.size>160*1048576){msg('Choose a WAV or MIDI up to 160 MB.');return}
 const wav=/\.wav$/i.test(f.name)
 choose(f,'file',f.name.replace(/\.[^.]+$/,''),wav?'Dettato · V10 tuned':'Imported MIDI')
 msg(wav&&!cached?'First WAV render downloads Dettato and dependencies. Keep the terminal open.':'Ready. Render to play your song.')
}
$('file').onchange=e=>{upload(e.target.files[0]);e.target.value=''}
$('drop').onkeydown=e=>{if(e.key==='Enter')$('file').click()}
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('hover')}
$('drop').ondragleave=()=>$('drop').classList.remove('hover')
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('hover');upload(e.dataTransfer.files[0])}
let frameId=0,lastPop=-1
function pop(s){
 if(reduce)return
 const b=document.createElement('b');b.textContent=s;b.style.left=(53+Math.random()*33)+'%';b.style.top=(33+Math.random()*34)+'%';b.style.color=Math.random()>.5?'#fff':'#321f4f'
 $('fly').append(b);setTimeout(()=>b.remove(),860)
}
function pose(v){
 if(reduce)return
 for(const [id,tf] of [['star','translateY('+(-v*11)+'px) rotate('+(v*5)+'deg)'],['baton','rotate('+(-v*32)+'deg)'],['puffs','scale('+(1+v*.32)+')'],['notesArt','translateY('+(-v*14)+'px)'],['feet','rotate('+(-v*3)+'deg)']]){
   if($(id))$(id).style.transform=tf
 }
}
function draw(){
 if(!last)return
 const w=wave.width=Math.max(1,Math.round(wave.clientWidth*2)),h=wave.height=200,ctx=wave.getContext('2d')
 const at=audio.currentTime/last.duration,xx=at*w,a=sounds[current].peaks
 const col='#211e24'
 if(mode==='wave'){
   const count=Math.max(40,Math.floor(w/9))
   for(let j=0;j<count;j++){
    let p=.012
    for(let i=Math.floor(j*a.length/count);i<Math.ceil((j+1)*a.length/count);i++)p=Math.max(p,a[i]||0)
    ctx.fillStyle=j/count<at?'#fd895a':col
    p=Math.pow(p,.77)*88
    ctx.fillRect(j*w/count,h/2-p,w/count*.65,2*p)
   }
 }else{
   for(let j=0;j<8;j++){ctx.fillStyle=j%2?'#f2f0ea':'#faf8f2';ctx.fillRect(0,25*j,w,25)}
   for(const [t,k,d,v] of last.notes){
    ctx.fillStyle=t<=audio.currentTime&&t+d>=audio.currentTime?'#fa825c':t< audio.currentTime?'#784ec3':col
    ctx.fillRect(t/last.duration*w,8+176*(last.hi-k)/(last.hi-last.lo),Math.max(4,d/last.duration*w),7)
   }
 }
 ctx.fillStyle='#fa7343';ctx.fillRect(xx,0,3,h)
 $('clock').textContent=time(audio.currentTime)
 wave.setAttribute('aria-valuenow',Math.round(at*100))
}
function animate(now){
 if(audio.paused||!last)return
 draw()
 const a=sounds[current].peaks,t=audio.currentTime
 let v=a[Math.floor(t/last.duration*a.length)]||0
 pose(Math.sqrt(v))
 let active=[]
 for(let i=0;i<last.notes.length;i++){const n=last.notes[i];if(n[0]>t)break;if(n[0]+n[2]>=t)active.push(n[1])}
 $('meter').textContent=active.map(k=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','B♭','B'][k%12]+(Math.floor(k/12)-1)).join(' ')||'· · ·'
 if(v>.24&&now-lastPop>270){lastPop=now;pop(v>.74?'♬':'♪')}
 frameId=requestAnimationFrame(animate)
}
audio.onplay=()=>{$('play').textContent='Ⅱ';cancelAnimationFrame(frameId);frameId=requestAnimationFrame(animate)}
audio.onpause=()=>{$('play').textContent='▶';cancelAnimationFrame(frameId);pose(0);draw()}
audio.onended=()=>{$('meter').textContent='♪';draw()}
function seek(t){if(last&&audio.readyState){audio.currentTime=Math.min(last.duration,Math.max(0,t));draw()}}
wave.onpointerdown=e=>{wave.setPointerCapture(e.pointerId);seek(e.offsetX/wave.clientWidth*(last?.duration||0))}
wave.onpointermove=e=>{if(wave.hasPointerCapture(e.pointerId))seek(e.offsetX/wave.clientWidth*(last?.duration||0))}
wave.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key))seek(audio.currentTime+(e.key==='ArrowRight'?1:-1))}
window.onresize=draw
for(const b of all('[data-mode]'))b.onclick=()=>{mode=b.dataset.mode;select('[data-mode]',b);draw()}
function play(){if(last)audio.play().catch(()=>msg('Press play to start audio.'))}
$('play').onclick=()=>audio.paused?play():audio.pause()
document.addEventListener('keydown',e=>{if(e.code==='Space'&&e.target===document.body){e.preventDefault();$('play').click()}})
$('rewind').onclick=()=>seek(0)
$('loop').onclick=()=>{audio.loop=!audio.loop;$('loop').classList.toggle('on',audio.loop);$('loop').setAttribute('aria-pressed',audio.loop)}
function listen(k,reset=false){
 if(!last)return
 const pos=reset?0:audio.currentTime,go=!audio.paused&&!reset
 audio.pause();current=k
 select('#ab button',$(k))
 audio.onloadedmetadata=()=>{seek(pos);if(go)play()}
 audio.src=sounds[k].url;audio.load()
 $('download').href=audio.src;$('download').download=last.name+' - '+(k==='dry'?'dry':'master')+'.wav';draw()
}
$('dry').onclick=()=>listen('dry');$('mix').onclick=()=>listen('mix')
async function sound(key,id){
 const r=await fetch('/'+id+'/'+key+'.wav');if(!r.ok)throw Error('Could not load the audio. Re-render this track.')
 const blob=await r.blob(),pcm=new Int16Array(await blob.arrayBuffer(),44),peaks=new Float32Array(Math.max(1800,Math.ceil(pcm.length/480)))
 for(let i=0;i<pcm.length;i++){const j=Math.floor(i*peaks.length/pcm.length);peaks[j]=Math.max(peaks[j],Math.abs(pcm[i])/32768)}
 return {peaks,url:URL.createObjectURL(blob)}
}
async function render(){
 if(busy)return
 const name=label,sub=subtitle,v=version,source=src,isWav=file&&/\.wav$/i.test(file.name)
 const opt={source,post:$('post').checked,octaves:$('octaves').checked,pin,seed}
 for(const [,key] of knobs)opt[key]=+$(key).value
 busy=true;audio.pause();$('render').disabled=true;$('render').textContent='Rendering…'
 msg(isWav&&!cached?'First WAV setup may take minutes. Follow progress in the terminal.':'Rendering on this computer…')
 try{
 const r=await fetch('/render',{method:'POST',headers:{'X-Settings':JSON.stringify(opt)},body:file||new Blob()})
 const data=await r.json();if(!r.ok)throw Error(data.error||'Render failed')
 const clips=await Promise.all(['dry','mix'].map(k=>sound(k,data.id)))
 for(const k of ['dry','mix'])if(sounds[k])URL.revokeObjectURL(sounds[k].url)
 ;[sounds.dry,sounds.mix]=clips
 const keys=data.notes.map(n=>n[1]);last={...data,name,lo:Math.min(...keys)-1,hi:Math.max(...keys)+1}
 if(isWav)cached=true
 $('title').textContent=name;$('title').classList.toggle('long',name.length>12)
 $('kind').textContent=source==='file'?'LOCAL TRACK':(source==='fur_elise'?'DEMO 01':'DEMO 02')+'  /  DETTATO'
 $('sub').textContent=sub
 $('stats').innerHTML='<span>'+data.count+' notes</span><span>'+data.samples+' samples</span>'
 $('total').textContent=time(data.duration);$('meter').textContent='♪'
 for(let [id,k] of [['midi','score.mid'],['log','session.json']]){$(id).href='/'+data.id+'/'+k;$(id).download=name+' - '+k}
 $('mix').disabled=!data.post;listen(data.post?'mix':'dry',true)
 msg(v!==version?'Settings changed. Render again to update.':data.original+' → '+data.count+' notes · '+data.peak+' dBFS peak')
 }catch(e){msg(e.message)}
 finally{busy=false;$('render').disabled=false;$('render').textContent='✦  Render track'}
}
$('render').onclick=render
async function init(){
 const [s,art]=await Promise.all([fetch('/status').then(r=>r.json()),fetch('/stage.svg').then(r=>r.text())])
 $('character').innerHTML=art;rows=s.rows;cached=s.cached
 for(let [id,num] of rows){
  const b=document.createElement('button');b.textContent='#'+num
  b.onclick=()=>{preview(id);pin=id;$('auto').classList.remove('on');select('#pads button',b);dirty()}
  $('pads').append(b)
 }
 await render()
}
init().catch(e=>msg('Open the address from the local launcher. '+e.message))
