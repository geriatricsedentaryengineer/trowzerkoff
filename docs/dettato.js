// 8 s input, 20 ms frames. Stream 4 s hops and blend overlapping probability maps.
'use strict'
const dist='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/'
const checkpoint='https://huggingface.co/fpp-ableton/dettato-onnx/resolve/main/transcriber-taps.onnx'
let loadedModel
async function loadModel(progress){
 if(loadedModel)return loadedModel
 progress('Loading Dettato · about 82 MB plus ONNX Runtime…')
 if(!self.ort)importScripts(dist+'ort.wasm.min.js')
 const runtime=self.ort
 runtime.env.wasm.numThreads=1
 runtime.env.wasm.wasmPaths=dist
 const [model,adapter]=await Promise.all([getBytes(checkpoint),getBytes('./assets/dettato_selected.safetensors')])
 const headerSize=Number(new DataView(adapter).getBigUint64(0,true))
 const header=JSON.parse(new TextDecoder().decode(new Uint8Array(adapter,8,headerSize)))
 function tensor(name,size){
  const spec=header[name], [a,b]=spec.data_offsets
  if(spec.dtype!=='F32'||b-a!==size*4)throw Error('Unexpected projection shape')
  return new Float32Array(adapter,8+headerSize+a,size)
 }
 const head={w:tensor('head.weight',6*368),b:tensor('head.bias',6)}
 const session=await runtime.InferenceSession.create(new Uint8Array(model),{executionProviders:['wasm'],graphOptimizationLevel:'all'})
 if(!session.outputNames.includes('hidden'))throw Error('Missing Dettato feature tensor')
 loadedModel={session,head,runtime}
 return loadedModel
}
function project(hidden,head){
 const size=400*88
 if(hidden.length!==368*size)throw Error('Unexpected Dettato channel count')
 const out=new Float32Array(6*size)
 for(let lane=0;lane<6;lane++){
  const channel=out.subarray(lane*size,(lane+1)*size)
  channel.fill(head.b[lane])
  for(let c=0;c<368;c++){
   const coeff=head.w[lane*368+c],offset=size*c
   for(let j=0;j<size;j++)channel[j]+=coeff*hidden[offset+j]
  }
  for(let j=0;j<size;j++)channel[j]=1/(1+Math.exp(-channel[j]))
 }
 return out
}
function decodeMaps(maps,frames){
 const notes=[],size=frames*88
 for(let voice=0;voice<2;voice++)for(let k=0;k<88;k++){
  const offset=voice*3*size+k
  const val=(ch,t)=>t<0||t>=frames?0:maps[offset+ch*size+t*88]
  const peaks=[]
  for(let t=0;t<frames;t++){
   const p=val(0,t)
   if(p<(voice?.30:.25)||p<=val(0,t-1)||p<val(0,t+1))continue
   if(peaks.length&&t-peaks.at(-1)<3){
    if(p>val(0,peaks.at(-1)))peaks[peaks.length-1]=t
   }else peaks.push(t)
  }
  peaks.forEach((a,i)=>{
   const stop=peaks[i+1]??frames
   let end=stop
   for(let t=a+2;t<stop;t++){
    if((val(2,t)>=.3&&val(2,t)>val(2,t-1)&&val(2,t)>=val(2,t+1))||
       (val(1,t)<.40&&val(1,t+1)<.40)){end=t;break}
   }
   if(end-a>=2)notes.push([a*.02,k+21,(end-a)*.02,val(0,a),0])
  })
 }
 return notes
}
async function dettato(x,progress){
 const {session,head,runtime}=await loadModel(progress)
 const frames=Math.ceil(x.length/320),size=frames*88,acc=new Float32Array(size*6),weights=new Float32Array(frames)
 const starts=[]
 for(let t=0;;t+=200){starts.push(t);if(t+400>=frames)break}
 for(const [i,start] of starts.entries()){
  progress('Dettato · window '+(i+1)+' of '+starts.length)
  const block=new Float32Array(128000)
  block.set(x.subarray(start*320,start*320+128000))
  const input=new runtime.Tensor('float32',block,[1,128000])
  const {hidden}=await session.run({[session.inputNames[0]]:input},['hidden'])
  if(hidden.dims.join(',')!=='1,368,400,88')throw Error('Dettato graph layout changed')
  const maps=project(hidden.data,head)
  hidden.dispose();input.dispose()
  for(let t=0;t<400&&start+t<frames;t++){
   const w=Math.max(.001,Math.sin(Math.PI*(t+.5)/400)**2)
   weights[start+t]+=w
   for(let j=0;j<6;j++)for(let k=0;k<88;k++)acc[j*size+(start+t)*88+k]+=maps[(j*400+t)*88+k]*w
  }
 }
 for(let i=0;i<acc.length;i++)acc[i]/=weights[Math.floor((i%size)/88)]
 return decodeMaps(acc,frames)
}
