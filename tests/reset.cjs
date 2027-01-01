const fs=require('fs'),base=process.argv[2],html=fs.readFileSync('docs/index.html','utf8')
const els={}
class E{
 constructor(tag){this.tag=tag;this.children=[];this.style={setProperty(){}};this.dataset={};this.classList={toggle(){},add(){},remove(){}};this.clientWidth=600;this.textContent=''}
 append(a){this.children.push(a)}
 set innerHTML(s){for(const m of s.matchAll(/<([a-z0-9]+) [^>]*?id="([^"]+)"[^>]*>/g)){const a=new E(m[1]);els[m[2]]=a;a.value=m[0].match(/value="([^"]+)"/)?.[1]||'';a.defaultValue=a.value;a.checked=m[0].includes('checked');a.id=m[2]}}
 setAttribute(){}
 querySelector(q){return new E('output')}
 getContext(){return {fillRect(){}}}
 click(){this.onclick()}
}
new E('body').innerHTML=html
const document={getElementById:id=>els[id],createElement:t=>new E(t),querySelectorAll:s=>s==='[data-preset]'?[balanced]:[],querySelector:s=>balanced,addEventListener(){}}
const matchMedia=()=>({matches:false}),window={}
class Audio{constructor(){this.paused=true;this.currentTime=0}load(){}pause(){}}
const fetch=(url,opt={})=>global.fetch(base+url,{...opt,headers:{...opt.headers,Origin:base}})
class Worker{postMessage(){}}
const assert=require('assert')

const balanced=new E('button');balanced.dataset.preset='balanced'
eval(fs.readFileSync('docs/app.js','utf8').split("fetch('./stage.svg')")[0]+`
for(let i=0;i<2;i++){
 for(const [,id,,min,max] of knobs){$(id).value=i?max:min;$(id).oninput()}
 $('post').checked=true
 $('reset').click()
 assert.equal(+$('wet').value,1.1)
 assert.equal(+$('tempo').value,100)
 assert.equal($('post').checked,false)
 for(const [,id,,,,,initial] of knobs)assert.equal(+$(id).value,initial,id)
}
console.log("Reset passed for all sliders")
`)
