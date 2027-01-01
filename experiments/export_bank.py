"""Run with the path to an extracted V10 bank directory. Requires NumPy."""
import json, sys
from pathlib import Path
import numpy as np
SR=24000
PREFER=set()
EXCLUDE=set()
ranks={}
def load_bank(root):
    global bank,meta,tune
    bank=np.load(root/'bank.npy',allow_pickle=False)
    meta=json.loads((root/'instruments.json').read_text())
    tune=json.loads((root/'tuning.json').read_text())
    assert bank.shape==(len(meta),9600) and np.isfinite(bank).all()
    assert all(str(k) in tune for k in range(36,92))
    print(len(bank),'clips from',len({m['source'] for m in meta}),'recordings')

def features(i):
    x=bank[i,:meta[i]['length']].astype(float)
    rms=lambda a:np.sqrt(np.mean(a*a,axis=-1)+1e-14)
    x=x/(rms(x)+1e-8)
    e=rms(x[:len(x)//96*96].reshape(-1,96))
    s=abs(np.fft.rfft(x,n=SR))**2
    f=45+np.argmax(s[45:1900])
    q=s[f-10:f+11].sum()/s.sum()
    lo=s[65:540].sum()/s.sum()
    air=s[800:3800].sum()/s.sum()
    burst=np.mean(abs(np.diff(e)))/(e.mean()+1e-8)
    peaks=sum((e[1:-1]>e[:-2])&(e[1:-1]>e[2:])&(e[1:-1]>1.15))
    score=(min(burst,.54)+.45*min(air,.24)/.24+.38*min(lo,.5)/.5+.21*min(peaks/7,1)-.42*q-1.4*s[4000:].sum()/s.sum())
    return score,f,q,lo,air,burst,peaks

def prepare():
    global ranks,wet_rows
    if ranks:return
    ranks={}
    for i,m in enumerate(meta):
        if Path(m['source']).stem in EXCLUDE: continue
        a=features(i)
        if a[0]>0 and a[2]>.035: ranks[i]=a
    wet_rows=[]; used=set()
    for i in sorted(ranks,key=lambda i:ranks[i][0],reverse=True):
        name=Path(meta[i]['source']).stem
        if PREFER and name not in PREFER: continue
        if name in used or (not PREFER and (ranks[i][1]>380 or meta[i]['length']<6000)): continue
        wet_rows.append(i); used.add(name)
        if len(used)>=8: break
    if not wet_rows: raise ValueError('No matching clips. Check PREFER and EXCLUDE.')
    print('Texture sources', [meta[i]['source'] for i in wet_rows])


if __name__ == '__main__':
    load_bank(Path(sys.argv[1]))
    prepare()
    assert len(wet_rows)==8
    dest=Path(__file__).resolve().parents[1]/'docs'/'assets'
    audio=[]; rows=[];offset=0
    for i,m in enumerate(meta):
     x=bank[i,:m['length']]
     audio.append(np.rint(x*32767).astype('<i2'))
     w,h,q,*_=ranks.get(i,[0,0,0])
     rows.append([offset,len(x),m['source'],round(float(w),7),int(h),round(float(q),7),int(bool(m['midi']))])
     offset+=len(x)
    np.concatenate(audio).tofile(dest/'bank.pcm')
    (dest/'bank.json').write_text(json.dumps(dict(rows=rows,pads=wet_rows,tuning=tune),separators=(',',':')))
