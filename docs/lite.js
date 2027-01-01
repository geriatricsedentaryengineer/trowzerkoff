// Small shared classifier trained on harmonic mixtures. It never generates audio.
function lite(x,weights,progress){
 const n=4096,tau=2*Math.PI,frames=Math.ceil(x.length/300)
 const re=new Float64Array(n),im=new Float64Array(n),prob=new Float32Array(frames*56)
 const hann=Float64Array.from({length:1536},(_,i)=>.5-.5*Math.cos(tau*i/1535))
 const bins=Array.from({length:56},(_,i)=>[.5,1/3,2/3,1.5,2.5,1,2,3,4,5,6,7,8].flatMap(r=>[-1.1,-.45,0,.45,1.1].map(off=>{
  const b=Math.round(440*2**((i+36-69+off)/12)*r*n/12000)
  return b>n/2?0:b
 })))
 const rev=new Uint16Array(n)
 for(let i=1;i<n;i++)rev[i]=(rev[i>>1]>>1)|((i&1)<<11)
 const h=new Float32Array(48)
 for(let t=0;t<frames;t++){
  if(t%200===0)progress('Lite analysis · '+Math.round(100*t/frames)+'%')
  re.fill(0);im.fill(0)
  let amplitude=0
  for(let j=0;j<1536;j++){
   const v=x[t*300+j-768]||0
   amplitude=Math.max(amplitude,Math.abs(v));re[rev[j]]=v*hann[j]
  }
  if(amplitude<.014)continue
  for(let size=2;size<=n;size*=2){
   const c=Math.cos(-tau/size),s=Math.sin(-tau/size),half=size/2
   for(let i=0;i<n;i+=size){
    let a=1,b=0
    for(let j=i;j<i+half;j++){
     const k=j+half,A=a*re[k]-b*im[k],B=a*im[k]+b*re[k]
     re[k]=re[j]-A;im[k]=im[j]-B;re[j]+=A;im[j]+=B
     const z=a*c-b*s;b=a*s+b*c;a=z
    }
   }
  }
  let m=1e-7;re[0]=0
  for(let i=1;i<=n/2;i++){re[i]=Math.sqrt(re[i]**2+im[i]**2);m=Math.max(m,re[i])}
  for(let i=0;i<56;i++){
   h.set(weights.subarray(3168,3216))
   for(let j=0;j<66;j++){
    const f=j===65?(i-29)/30:Math.log1p(50*re[bins[i][j]]/m)/4
    for(let l=0;l<48;l++)h[l]+=f*weights[j*48+l]
   }
   let logit=weights[3264]
   for(let l=0;l<48;l++)logit+=Math.max(0,h[l])*weights[3216+l]
   prob[t*56+i]=Math.min(1,amplitude*35)/(1+Math.exp(-logit))
  }
 }
 const notes=[]
 for(let i=0;i<56;i++){
  let start=-1,total=0
  for(let t=0;t<=frames;t++){
   const j=t*56+i,a=prob[j-56]||0,b=prob[j]||0,c=prob[j+56]||0
   const v=a+b+c-Math.min(a,b,c)-Math.max(a,b,c)
   if(v>=.68&&t<frames){if(start===-1)start=t;total+=v}
   else if(start!==-1){
    if(t-start>=3)notes.push([start*.025,i+36,(t-start)*.025,total/(t-start),0])
    start=-1;total=0
   }
  }
 }
 return notes
}
