"""Check the local API, V10 adapters, MIDI, voice limits and rendering. Pass --wav to run actual Dettato."""
import http.client,threading,io,json,sys,hashlib
from scipy.io import wavfile
import numpy as np
import app
def req(path,body=None,opts=None):
    client=http.client.HTTPConnection(app.host,timeout=1800)
    client.request('GET' if body is None else 'POST',path,body,{'Origin':'http://'+app.host,'X-Settings':json.dumps(opts)})
    r=client.getresponse();data=r.read();client.close()
    assert r.status==200,(r.status,data[:180])
    return data
def render(source,voices,blob=b'',post=True,**kw):
    o=dict(source=source,post=post,voices=voices,**kw)
    res=json.loads(req('/render',blob,o))
    url='/'+res['id']+'/'
    dry=req(url+'dry.wav');mix=req(url+'mix.wav');m=req(url+'score.mid')
    assert post==(mix!=dry)
    sr,x=wavfile.read(io.BytesIO(mix))
    assert sr==24000 and 0<abs(x).max()<32767
    log=json.loads(req(url+'session.json'))['sample_events']
    assert m.startswith(b'MThd') and log
    assert all(i['file']==app.engine.meta[i['row']]['source'] for i in log)
    times=[]
    for e in log:
        if e['layer']!='texture':
            times.extend([(e['start'],1),(e['start']+e['frames'],-1)])
    actual=int(np.max(np.cumsum([a for t,a in sorted(times)])))
    print(source,res['original'],res['count'],'max voices',actual,'peak',res['peak'])
    assert actual<=voices
    return dry,m,mix,res,log
def check():
    for path in ['/','/app.js','/style.css','/stage.svg','/status']:assert req(path)
    pairs=json.loads(req('/status'))['rows']
    for i,_ in pairs:assert req('/sample/'+str(i))[:4]==b'RIFF'
    st=(app.ROOT/'models/dettato_selected.safetensors').read_bytes()
    metadata=json.loads(st[8:8+int.from_bytes(st[:8],'little')])
    assert metadata['__metadata__']['base_sha256']==app.detector.SHA
    assert metadata['head.weight']['shape']==[6,368,1,1]
    assert hashlib.sha256((app.ROOT/'bank/bank.npy').read_bytes()).hexdigest()==json.loads((app.ROOT/'examples/report.json').read_text())['bank']
    _,m,mix,res,log=render('fur_elise',3)
    render('file',1,m,False)
    r=render('nachtmusik',3)
    assert r[2]==render('nachtmusik',3)[2]
    render('nachtmusik',1,repeat=205)
    big=render('nachtmusik',7,octaves=False,repeat=65,threshold=.03,minimum=26)
    assert big[3]['count']>r[3]['count']
    pin=pairs[-1][0]
    tr=render('nachtmusik',2,pin=pin,tempo=130,transpose=-5,ceiling=-4)
    assert {e['row'] for e in tr[4] if e['layer']=='texture'}=={pin}
    assert tr[3]['peak']<=-3.99
    if '--wav' in sys.argv:render('file',3,mix)
    print('Passed')
if __name__=='__main__':
    server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
    app.host='127.0.0.1:'+str(server.server_port)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:check()
    finally:server.shutdown()
