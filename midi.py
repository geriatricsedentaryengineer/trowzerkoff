"""Read Standard MIDI files 0 and 1, including tempo maps and running status."""
import struct,io
from collections import defaultdict,deque

def read(data):
    f=io.BytesIO(data)
    def chunk(tag):
        if f.read(4)!=tag:raise ValueError('Invalid MIDI chunk')
        n=int.from_bytes(f.read(4),'big')
        if n>len(data):raise ValueError('Incomplete MIDI')
        return f.read(n)
    fmt,num,ppq=struct.unpack('>HHH',chunk(b'MThd')[:6])
    if fmt>1 or not 0<ppq<32768:raise ValueError('Use PPQ MIDI format 0 or 1.')
    events=[]
    for track in range(num):
        a=io.BytesIO(chunk(b'MTrk'))
        def var():
            n=0
            for _ in range(4):
                v=a.read(1)[0];n=n*128+(v&127)
                if v<128:return n
            raise ValueError('Bad MIDI delta')
        tick=0;status=None
        while a.tell()<a.getbuffer().nbytes:
            tick+=var();b=a.read(1)[0]
            if b>=128:status=b
            else:a.seek(-1,1)
            if status==255:
                tag=a.read(1)[0];payload=a.read(var())
                if tag==81 and len(payload)==3:events.append((tick,0,0,int.from_bytes(payload,'big'),0))
                if tag==47:break
            elif status in (240,247):a.read(var())
            elif status is not None and status<240:
                code=status>>4;ch=status&15
                k=a.read(1)[0];v=0 if code in (12,13) else a.read(1)[0]
                if code in (8,9,12):events.append((tick,code,ch,k,v))
            else:raise ValueError('Unknown MIDI event')
            if len(events)>250000:raise ValueError('MIDI too dense')
    last=0;sec=0;tempo=500000;live=defaultdict(deque);part=defaultdict(int);notes=[]
    for tick,code,ch,k,v in sorted(events,key=lambda e:e[0]):
        sec+=(tick-last)*tempo/1e6/ppq;last=tick
        if code==0:tempo=k
        elif code==12:part[ch]=k
        elif code==9 and v:live[ch,k].append((sec,v/127,-1 if ch==9 else part[ch]))
        elif live[ch,k]:
            t,g,p=live[ch,k].popleft()
            notes.append((t,k,max(.055,sec-t),g,p))
    for (_,k),q in live.items():
        notes.extend((t,k,.15,g,p) for t,g,p in q)
    if not notes:raise ValueError('No notes in this MIDI file.')
    return sorted(notes),max(t+d for t,k,d,v,p in notes)+.18
