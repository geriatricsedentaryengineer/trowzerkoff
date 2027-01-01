import random
from pathlib import Path
import json, csv, math, struct, hashlib, zipfile, tempfile, shutil, subprocess, sys, os, time
from collections import defaultdict
import numpy as np
from scipy.io import wavfile
SR=24000
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def load_bank(root):
    global bank,meta,tune
    bank=np.load(root/'bank.npy',allow_pickle=False)
    meta=json.loads((root/'instruments.json').read_text())
    tune=json.loads((root/'tuning.json').read_text())
    assert bank.shape==(len(meta),9600) and np.isfinite(bank).all()
    assert all(str(k) in tune for k in range(36,92))
    print(len(bank),'clips from',len({m['source'] for m in meta}),'recordings')

def arrange(notes,o):
    """Anti-flam merge, onset clustering, bass/lead reservation and voice stealing."""
    cap=o.get('voices',3)
    span=o.get('cluster',32)/1000
    repeat=o.get('repeat',125)/1000
    speed=o.get('tempo',100)/100
    gate=o.get('gate',75)/100
    fold=o.get('octaves',True)
    merged=[];last={}
    for t,k,d,v,p in sorted(notes):
        if p!=-1 and (v<o.get('threshold',.12) or d<o.get('minimum',56)*.001):continue
        if p==-1 and not o.get('drums',100):continue
        k=int(np.clip(k+(o.get('transpose',0) if p!=-1 else 0),0,127))
        key=(p==-1,k)
        if key in last:
            j=last[key];a,_,duration,amp,part=merged[j]
            if t-a < (.024 if p==-1 else max(.001,repeat)):
                merged[j]=(a,k,max(duration,t+d-a),max(amp,v),part)
                continue
        last[key]=len(merged)
        merged.append((t,k,d,v,p))
    groups=[]
    for event in merged:
        if not groups or event[0]-groups[-1][0][0]>span:groups.append([])
        groups[-1].append(event)
    out=[];active=[];prev=70
    for group in groups:
        t=round(group[0][0]*SR/speed)/SR
        pitches=[n[1] for n in group if n[4]!=-1]
        bass=min(pitches,default=0);top=max(pitches,default=0)
        def rank(n):
            a,k,d,v,p=n
            if p==-1:return .55+v*.5
            return v*.65+.16*min(d/.27,1)+.23*(k==top)+.14*(k==bass and cap>1)+.11*(1-min(1,abs(k-prev)/18))
        selected=[];seen=set()
        for n in sorted(group,key=rank,reverse=True):
            _,k,d,v,p=n
            key=(p==-1,k%12 if fold and p!=-1 else k)
            if key in seen:continue
            seen.add(key);selected.append(n)
            if len(selected)==cap:break
        # Truncate a stolen voice with the normal release envelope, never hard cut its PCM.
        active=[i for i in active if out[i][0]+out[i][2]>t+1e-8]
        for i in sorted(active,key=lambda i:out[i][3])[:max(0,len(active)+len(selected)-cap)]:
            a,k,d,v,p=out[i];out[i]=(a,k,t-a,v,p);active.remove(i)
        lead=next((n for n in selected if n[4]!=-1),None)
        if lead:prev=lead[1]
        for n in selected:
            _,k,d,v,p=n
            length=float(np.clip(gate*d/speed,.048,.255 if p!=-1 else .108))
            gain=v if n==lead or p==-1 else v*o.get('backing',63)/100
            if gain<=0:continue
            active.append(len(out));out.append((t,k,length,gain,p))
    return sorted(n for n in out if n[2]>=.014)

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

def clip(i,rate,n):
    x=bank[i,:meta[i]['length']].astype(float)
    # Align the first substantial pulse. Read the recording only once.
    start=max(0,int(np.argmax(np.abs(x)>.12*np.max(abs(x))))-48)
    y=np.interp(np.arange(start,len(x)-1,rate)[:n],np.arange(len(x)),x)
    y-=y.mean()
    a=max(1,min(56,len(y)//6)); b=max(1,min(630,len(y)//3))
    y[:a]*=np.linspace(0,1,a); y[-b:]*=np.linspace(1,0,b)
    y*=np.exp(-np.arange(len(y))/(SR*.205))
    return y/max(.001,np.sqrt(np.mean(y*y)),abs(y).max()/6)

def choices(k,n,wet):
    while k<36:k+=12
    while k>91:k-=12
    target=440*2**((k-69)/12)
    pool=[]
    for i,(w,f,tone,*_) in ranks.items():
        ratio=target/f
        if not meta[i]['midi'] or tone<.095 or not .5<=ratio<=2.5:continue
        score=wet*w+1.02*np.sqrt(tone)-.49*abs(np.log2(ratio))+.24*min(1,meta[i]['length']/ratio/n)
        pool.append((score,i,float(ratio)))
    if not pool:return [(int(i),float(r)) for i,r in tune[str(k)]]
    best=max(pool)[0];seen=set();out=[]
    for value,i,r in sorted(pool,reverse=True):
        if value<best-.19 or len(out)>=4:break
        if meta[i]['source'] not in seen:
            seen.add(meta[i]['source']);out.append((i,r))
    return out

def render(seq,length,o):
    y=np.zeros(round(length*SR));log=[];groups=[];cache={}
    rng=random.Random(o.get('seed',11))
    wet=o.get('wet',WET);variety=o.get('variety',35)/100
    for note in seq:
        if note[0]>=length:continue
        if not groups or note[0]!=groups[-1][0][0]:groups.append([])
        groups[-1].append(note)
    def put(t,k,i,r,n,g,role):
        s=round(t*SR)
        n=min(n,len(y)-s)
        if n<8 or g<=0:return
        a=clip(i,r,n)
        y[s:s+len(a)]+=a*g
        log.append(dict(start=s,key=k,row=i,file=meta[i]['source'],rate=r,frames=len(a),gain=g,layer=role))
    for j,grp in enumerate(groups):
        t=grp[0][0];pitched=[]
        for ts,k,d,v,p in grp:
            n=round(SR*d)
            if p==-1:
                i=wet_rows[k%len(wet_rows)]
                put(ts,k,i,.7 if k in (35,36) else 1.45 if k in (42,44,46) else 1.,n,v*.0065*o.get('drums',100),'drum')
                continue
            pitched.append((v,k,d));tag=(k,round(n/600))
            if tag not in cache:cache[tag]=choices(k,n,wet)
            opts=cache[tag]
            i,r=rng.choice(opts) if rng.random()<variety else opts[0]
            put(ts,k,i,r,n,v*(.82 if k<55 else 1.),'pitch')
        if pitched and wet and o.get('texture',85)>0:
            v,k,d=max(pitched)
            gap=groups[j+1][0][0]-t if j+1<len(groups) else .3
            i=o.get('pin',-1)
            if i==-1:i=wet_rows[(j//3+k%5)%len(wet_rows)]
            ratio=440*2**((k-69)/12)/ranks[i][1]
            ratio*=2.**(-round(math.log2(ratio)))
            put(t,k,i,float(ratio),round(SR*min(.158,gap*.86,d)),v*wet*.0057*o.get('texture',85),'texture')
    if not np.isfinite(y).all() or abs(y).max()<1e-8:raise ValueError('Silent mix. Raise the backing or drum level.')
    return y,log
def vlq(v):
    b=[v&127]
    while v>127:
        v>>=7; b.insert(0,128|(v&127))
    return bytes(b)
def write_midi(notes,path):
    # Default MIDI tempo 120, 480 ticks/beat. Original timing retained to ~1 ms.
    parts=sorted({n[4] for n in notes})
    tracks=[]
    for p in parts:
        c=9 if p==-1 else [i for i in range(16) if i!=9][parts.index(p)%15]
        ev=[]
        if p>=0: ev.append((0,bytes([192+c,p%128])))
        for t,k,d,v,j in notes:
            if j!=p: continue
            ev.extend([(round(t*960),bytes([144+c,k,max(1,min(127,round(115*v)))])),
                       (round((t+d)*960),bytes([128+c,k,0]))])
        buf=bytearray(); last=0
        for pos,msg in sorted(ev,key=lambda e:(e[0],e[1][0]>>4==9)):
            buf.extend(vlq(pos-last)+msg); last=pos
        buf.extend(b'\x00\xff\x2f\x00')
        tracks.append(b'MTrk'+struct.pack('>I',len(buf))+buf)
    path.write_bytes(b'MThd'+struct.pack('>IHHH',6,1,len(parts),480)+b''.join(tracks))
from scipy import signal,ndimage
from functools import lru_cache
WET=1.1
PREFER=set()
EXCLUDE=set()
ranks={}
load_bank(Path(__file__).parent/'bank')
prepare()
POST_PROCESS=False

def master(samples,enabled=POST_PROCESS,body=1.5,presence=1.0,compression=45,ceiling=-1.0):
    """A dry bus, no ambience or new audio. Ceiling in dBFS."""
    x=samples/max(1e-10,abs(samples).max())
    if not enabled:return np.rint(x*29000).astype('<i2')
    def bell(y,f,gain,q):
        a=10**(gain/40);w=2*np.pi*f/SR
        alpha=np.sin(w)/(2*q); b=-2*np.cos(w)
        return signal.lfilter([1+alpha*a,b,1-alpha*a],[1+alpha/a,b,1-alpha/a],y)
    x=signal.sosfilt(signal.butter(2,35,fs=SR,btype='highpass',output='sos'),x)
    x=bell(bell(bell(x,145,body,.86),390,-1.65,1.15),2600,presence,.88)
    # RMS detector, 9 ms attack, 115 ms release and a soft knee.
    block=48
    rms=np.sqrt(np.mean(np.pad(x*x,(0,(-len(x))%block)).reshape(-1,block),axis=1)+1e-12)
    over=20*np.log10(rms)+21
    gr=np.where(over<-4,0,np.where(over>4,over,(over+4)**2/16))*(compression/130)
    smooth=np.empty_like(gr);prev=0
    for i,g in enumerate(gr):
        prev+=(g-prev)*(.199 if g>prev else .01724)
        smooth[i]=prev
    x*=10**(-np.interp(np.arange(len(x)),np.arange(len(gr))*block,smooth)/20)
    # Limit occasional peaks after EQ and gain compensation.
    x*=min(3.2,.132/max(1e-9,np.sqrt(np.mean(x*x))))
    cap=10**(ceiling/20)
    peak=ndimage.maximum_filter1d(abs(x),size=481)
    need=np.minimum(1,cap/np.maximum(peak,1e-9))
    x*=ndimage.uniform_filter1d(need,size=201)
    return np.rint(np.clip(x,-cap,cap)*32767).astype('<i2')


def mix(notes,seconds,opts):
    seq=arrange(notes,opts)
    if not seq:raise ValueError('No notes survived. Lower the minimum length or confidence threshold.')
    y,log=render(seq,seconds*100/opts.get('tempo',100),opts)
    dry=master(y,False)
    audio=master(y,opts.get('post',POST_PROCESS),opts.get('body',1.5),opts.get('presence',1),opts.get('compression',45),opts.get('ceiling',-1))
    return dry,audio,seq,log
