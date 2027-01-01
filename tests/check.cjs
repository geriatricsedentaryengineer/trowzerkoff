// No npm installation needed. Run this from the repository root with Node 22+.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
let messages=[]
const read=name=>fs.readFileSync('docs/'+name)
const context=vm.createContext({Math,Float32Array,Int16Array,Int32Array,Uint16Array,DataView,ArrayBuffer,URL,Blob,TextDecoder,console,postMessage:m=>messages.push(m),
 fetch:async url=>{assert.ok(url.startsWith('./'));return new Response(read(url))},
 importScripts:(...scripts)=>scripts.forEach(f=>vm.runInContext(read(f).toString(),context,{filename:f}))})
context.self=context
vm.runInContext(read('worker.js').toString(),context)
const checks=[]
async function request(data){
 messages=[];await context.onmessage({data})
 let reply=messages.at(-1);assert.ok(reply&&!reply.error,reply?.error);return reply
}
function validate(result,voices){
 const {log,notes,dry,mix,post}=result
 assert.equal(Buffer.from(dry).subarray(0,4).toString(),'RIFF')
 assert.equal(dry.byteLength,44+2*Math.round(result.duration*24000))
 assert.equal(post,!Buffer.from(mix).equals(Buffer.from(dry)))
 const times=[],keys=new Set()
 let rapid=0,prev=new Map()
 for(const e of log.sample_events){
  assert.ok(e.start>=0&&e.start+e.frames<=Math.round(result.duration*24000))
  assert.ok(e.file.startsWith('fart_dataset/'))
  if(e.layer!=='texture'){
   times.push([e.start,1],[e.start+e.frames,-1])
   if((e.start-(prev.get(e.key)??-1e6))<2400)rapid++
   prev.set(e.key,e.start)
  }
 }
 let active=0,max=0
 for(const [,delta] of times.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){active+=delta;max=Math.max(active,max)}
 assert.ok(max<=voices);assert.equal(notes.length,times.length/2)
 return {notes:notes.length,max,rapid,peak:result.peak}
}
async function check(){
 const pads=(await request({init:true})).pads
 assert.equal(pads.length,8)
 let score
 for(const name of ['fur_elise','nachtmusik']){
  for(const [preset,cfg] of Object.entries({Balanced:{voices:3},Solo:{voices:1,repeat:105,minimum:42,threshold:.11,backing:55},BigBand:{voices:7,repeat:65,minimum:26,threshold:.03,backing:86,octaves:false}})){
   const payload={id:name,kind:'demo',opt:{source:name,...cfg}}
   const {result}=await request(payload)
   assert.equal(result.duration,30)
   const stats=validate(result,cfg.voices)
   checks.push({name,preset,input:result.original,...stats})
   if(preset==='Balanced'){
    score=await result.midi.arrayBuffer()
    assert.ok(Buffer.from(result.dry).equals(Buffer.from((await request(payload)).result.dry)))
    assert.equal(result.log.settings.wet,1.1)
    assert.equal(result.log.settings.tempo,100)
    assert.equal(result.post,false)
   }
  }
 }
 const midi=(await request({id:'midi',kind:'midi',bytes:score,opt:{post:true,tempo:125,pin:pads[2][0],ceiling:-4}})).result
 validate(midi,3)
 assert.ok(midi.peak<=-3.99)
 assert.deepEqual([...new Set(midi.log.sample_events.filter(e=>e.layer==='texture').map(e=>e.row))],[pads[2][0]])
 const samples=Float32Array.from({length:12000},(_,i)=>Math.sin(2*Math.PI*440*i/12000))
 const tone=(await request({id:'tone',kind:'lite',samples,opt:{}})).result
 assert.ok(tone.notes.some(n=>n[1]===69));validate(tone,3)
 const synthetic=vm.runInContext(`(()=>{
 const x=new Float32Array(6*88*100)
 x[4*88+48]=.95
 for(let t=4;t<24;t++)x[(100+t)*88+48]=.99
 x[(200+24)*88+48]=1
 return decodeMaps(x,100)
 })()`,context)
 assert.equal(synthetic[0][1],69);assert.ok(Math.abs(synthetic[0][2]-.4)<1e-6)
 console.table(checks)
 if(process.argv.includes('--record'))fs.writeFileSync('experiments/browser.json',JSON.stringify(checks,null,2)+'\n')
 else assert.deepEqual(checks,JSON.parse(fs.readFileSync('experiments/browser.json')))
 console.log('Browser worker regression checks passed.')
}
check().catch(e=>{console.error(e);process.exitCode=1})
