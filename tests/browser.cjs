const {chromium}=require('playwright')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const server=http.createServer((req,res)=>{
 const path=req.url.split('?')[0]
 if(!/^\/trowzerkoff\/(assets\/)?[\w.-]*$/.test(path)){res.writeHead(404);return res.end()}
 const file='docs/'+(path.slice('/trowzerkoff/'.length)||'index.html')
 fs.readFile(file,(err,data)=>{
  if(err){res.writeHead(404);return res.end()}
  res.setHeader('Content-Type',({html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml'})[file.split('.').pop()]||'application/octet-stream')
  res.end(data)
 })
})
async function check(){
 const browser=await chromium.launch()
 try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  await page.goto('http://127.0.0.1:'+server.address().port+'/trowzerkoff/')
  const done=async()=>{
   await page.waitForSelector('#render:enabled',{timeout:240000})
   assert.match(await page.innerText('#message'),/dBFS peak/)
  }
  await done()
  assert.match(await page.innerText('#stats'),/139 notes/)
  await page.click('[data-demo=nachtmusik]')
  await done()
  assert.match(await page.innerText('#stats'),/272 notes/)
  await page.evaluate(()=>{document.querySelector('#tempo').value=65;document.querySelector('#wet').value=.05;document.querySelector('#post').checked=true})
  await page.click('#reset')
  assert.equal(await page.inputValue('#wet'),'1.1')
  assert.equal(await page.inputValue('#tempo'),'100')
  assert.equal(await page.isChecked('#post'),false)
  await page.setInputFiles('#file','docs/assets/fur_elise_tuned.mid')
  await page.click('#render')
  await done()
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#download')])
  assert.equal(fs.readFileSync(await download.path()).subarray(0,4).toString(),'RIFF')
  const wav=Buffer.alloc(44+48000)
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(12000,24);wav.writeUInt32LE(24000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34)
  wav.write('data',36);wav.writeUInt32LE(48000,40)
  for(let i=0;i<24000;i++)wav.writeInt16LE(Math.round(22000*Math.sin(2*Math.PI*440*i/12000)),44+2*i)
  await page.setInputFiles('#file',{name:'tone.wav',mimeType:'audio/wav',buffer:wav})
  await page.selectOption('#engine','lite')
  await page.click('#render')
  await done()
  if(process.env.TEST_DETTATO==='1'){
   await page.selectOption('#engine','dettato')
   await page.click('#render')
   await page.waitForSelector('#render:enabled',{timeout:240000})
   assert.match(await page.innerText('#message'),/dBFS peak|No pitched notes/)
  }
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
server.listen(0,'127.0.0.1',()=>check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()))
