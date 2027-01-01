import os,sys,io,json,hashlib,shutil,tempfile,threading,webbrowser,struct
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
import numpy as np
from scipy.io import wavfile
import midi,detector,engine
ROOT=Path(__file__).resolve().parent
tmp=tempfile.TemporaryDirectory(prefix='trowzerkoff-')
work=Path(tmp.name)
lock=threading.Lock()
cache={}
def transcribe(blob):
    key=hashlib.sha256(blob).hexdigest()
    if key not in cache:
        sr,x=wavfile.read(io.BytesIO(blob))
        if not 8000<=sr<=192000 or not 0<len(x)<=sr*600:raise ValueError('Use a WAV up to 10 minutes, 8–192 kHz.')
        if x.dtype==np.uint8:x=x.astype(float)-128
        x=x.astype('f')
        if x.ndim==2:x=x.mean(axis=1)
        if not np.isfinite(x).all() or abs(x).max()<1e-8:raise ValueError('WAV is silent or invalid.')
        x/=abs(x).max()
        path=work/'input.wav'
        try:
            wavfile.write(path,sr,np.rint(x*32000).astype('<i2'))
            notes=detector.notes(path)
        finally:path.unlink(missing_ok=True)
        cache.clear();cache[key]=(notes,len(x)/sr)
    return cache[key]

bounds={'wet':(0,1.4),'texture':(0,160),'gate':(25,120),'tempo':(65,145),'transpose':(-12,12),
'drums':(0,150),'threshold':(0,.95),'voices':(1,10),'body':(-5,5),'presence':(-5,5),
'compression':(0,100),'ceiling':(-6,-.5),'minimum':(0,200),'repeat':(0,275),'cluster':(0,85),
'backing':(0,100),'variety':(0,100),'seed':(0,9999)}
def render(blob,opt):
    for k,(lo,hi) in bounds.items():
        if k in opt and (type(opt[k]) not in (float,int) or not lo<=opt[k]<=hi):raise ValueError('Invalid '+k)
    if type(opt.get('voices',3))!=int or opt.get('pin',-1) not in [-1]+engine.wet_rows:raise ValueError('Invalid instrument setting')
    source=opt['source']
    if source in ('fur_elise','nachtmusik'):
        notes,_=midi.read((ROOT/'examples'/(source+'_tuned.mid')).read_bytes())
        seconds=30
    elif blob[:4]==b'MThd':notes,seconds=midi.read(blob)
    elif blob[:4]==b'RIFF' and blob[8:12]==b'WAVE':notes,seconds=transcribe(blob)
    else:raise ValueError('Choose a PCM WAV or a standard MIDI file.')
    if seconds>600 or len(notes)>30000:raise ValueError('Use up to 10 minutes and 30,000 notes.')
    notes=[n for n in notes if n[0]<seconds and 0<=n[1]<=127]
    dry,audio,seq,log=engine.mix(notes,seconds,opt)
    uid=os.urandom(8).hex()
    d=work/uid;d.mkdir()
    for name,a in [('dry',dry),('mix',audio)]:wavfile.write(d/(name+'.wav'),engine.SR,a)
    engine.write_midi(seq,d/'score.mid')
    (d/'session.json').write_text(json.dumps(dict(settings=opt,notes=len(seq),sample_events=log,score=seq)))
    for old in sorted([p for p in work.iterdir() if p.is_dir()],key=lambda p:p.stat().st_mtime)[:-4]:shutil.rmtree(old,ignore_errors=True)
    return dict(id=uid,count=len(seq),original=len(notes),duration=len(audio)/engine.SR,post=opt.get('post',engine.POST_PROCESS),
        peak=round(float(20*np.log10(max(1,abs(audio).max())/32768)),2),notes=seq,
        samples=len({x['file'] for x in log}),rapid=sum(1 for a,b in zip(seq,seq[1:]) if a[1]==b[1] and b[0]-a[0]<.1))
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def send(self,data,mime='application/json',status=200):
        if not isinstance(data,bytes):data=json.dumps(data).encode()
        self.send_response(status);self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(data)
    def do_GET(self):
        if self.headers.get('Host')!=host:return self.send({},status=403)
        path=urlsplit(self.path).path
        if path=='/status':
            return self.send({'cached':(detector.BASE/'model.safetensors').exists(),'rows':[
                [i,Path(engine.meta[i]['source']).stem] for i in engine.wet_rows]})
        if path.startswith('/sample/') and path[8:].isdigit():
            i=int(path[8:])
            if i in engine.wet_rows:
                x=engine.clip(i,1,9600)
                buf=io.BytesIO()
                wavfile.write(buf,engine.SR,np.rint(25000*x/max(abs(x))).astype('<i2'))
                return self.send(buf.getvalue(),'audio/wav')
        if path in ('/','/app.js','/style.css','/stage.svg'):
            return self.send((ROOT/'web'/(path[1:] or 'index.html')).read_bytes(),{'/':'text/html; charset=utf-8','/app.js':'text/javascript','/style.css':'text/css','/stage.svg':'image/svg+xml'}[path])
        import re
        if re.fullmatch(r'/[a-f0-9]{16}/(dry\.wav|mix\.wav|score\.mid|session\.json)',path):
            p=work/path[1:]
            if p.is_file():return self.send(p.read_bytes(),{'.wav':'audio/wav','.mid':'audio/midi','.json':'application/json'}[p.suffix])
        self.send({},status=404)
    def do_POST(self):
        if self.path!='/render' or self.headers.get('Host')!=host or self.headers.get('Origin')!='http://'+host:return self.send({},status=403)
        try:
            n=int(self.headers['Content-Length'])
            if not 0<=n<=160*1024**2:raise ValueError('Maximum file size is 160 MB.')
            opts=json.loads(self.headers['X-Settings'])
            with lock:res=render(self.rfile.read(n),opts)
            self.send(res)
        except Exception as e:
            self.send({'error':str(e)[:260] if isinstance(e,ValueError) else 'Could not render. Check the file or model setup and try again.'},status=400)
            import traceback;traceback.print_exc()
if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    host='127.0.0.1:'+str(server.server_port)
    print('Open http://'+host+'  •  Ctrl+C to quit',flush=True)
    if '--no-browser' not in sys.argv:webbrowser.open('http://'+host)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
