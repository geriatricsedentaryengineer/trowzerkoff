'use strict'
importScripts('./engine.js','./lite.js','./dettato.js')
async function getBytes(url){
 const r=await fetch(url,{credentials:'omit'})
 if(!r.ok)throw Error('Missing asset '+url+' ('+r.status+')')
 return r.arrayBuffer()
}
let instrument,cache
const progress=text=>postMessage({progress:text})
self.onmessage=async({data})=>{
 try{
  if(data.init){
   const [meta,bin]=await Promise.all([getBytes('./assets/bank.json'),getBytes('./assets/bank.pcm')])
   const index=JSON.parse(new TextDecoder().decode(meta))
   instrument=sampler(index,new Int16Array(bin))
   const pads=index.pads.map(i=>[i,index.rows[i][2].split('/').pop().split('.')[0],instrument.preview(i)])
   postMessage({pads});return
  }
  const {opt,id,kind}=data
  let track
  if(cache?.id===id)track=cache.track
  else if(kind==='demo'){
   const bytes=await getBytes('./assets/'+opt.source+'_tuned.mid')
   track={...parseMidi(bytes),seconds:30}
   track.notes=track.notes.filter(n=>n[0]<30)
  }else if(kind==='midi')track=parseMidi(data.bytes)
  else{
   const x=data.samples
   if(!x)throw Error('Please choose the WAV again.')
   if(kind==='dettato'){
    try{track={notes:await dettato(x,progress),seconds:x.length/16000}}
    catch(err){console.error(err);throw Error('Dettato could not run here. Select Lite and render again, or import MIDI. '+err.message)}
   }else{
    const p=peak(x)
    if(!p)throw Error('This file is silent.')
    for(let i=0;i<x.length;i++)x[i]/=p
    track={notes:lite(x,new Float32Array(await getBytes('./assets/lite.bin')),progress),seconds:x.length/12000}
   }
  }
  if(!track.notes.length)throw Error('No pitched notes detected. Try another WAV engine or import MIDI.')
  cache={track,id}
  progress('Mixing the recorded clips…')
  const result=instrument.render(track,opt)
  postMessage({result},[...new Set([result.dry,result.mix])])
 }catch(e){postMessage({error:e.message})}
}
