"""Pinned Dettato transcriber with the user's V10 head. Imported only for WAVs."""
from pathlib import Path
import hashlib,os,sys,subprocess,importlib.util,importlib
import numpy as np
from scipy.io import wavfile

ROOT=Path(__file__).resolve().parent
BASE=ROOT/'models'/'dettato'
REV='a0d1e354d282c4ed458b83b287065587979b053e'
SHA='696d22c5341c6e3df1bdb5670cb7945b65aa36f06811dfa5dfe73dc06cd53be5'
INST=None

def install():
    if importlib.util.find_spec('dettato') is None:
        if sys.prefix==sys.base_prefix:
            raise ValueError('Start via start.py to set up Dettato in a private environment.')
        subprocess.check_call([sys.executable,'-m','pip','install','dettato==2.0.1','safetensors','huggingface_hub'])
        importlib.invalidate_caches()
    from huggingface_hub import hf_hub_download
    import shutil
    BASE.mkdir(exist_ok=True,parents=True)
    os.environ['DETTATO_WEIGHTS']=str(BASE.parent)
    for file in ('config.json','model.safetensors'):
        path=BASE/file
        if not path.exists() or (file.endswith('safetensors') and hashlib.sha256(path.read_bytes()).hexdigest()!=SHA):
            src=hf_hub_download(repo_id='kobimusic/dettato',filename=file,revision=REV,token=False)
            temp=path.with_suffix('.tmp')
            shutil.copyfile(src,temp)
            if file.endswith('safetensors') and hashlib.sha256(temp.read_bytes()).hexdigest()!=SHA:
                raise ValueError('Wrong Dettato revision. Check the model download.')
            temp.replace(path)

def load():
    global INST
    if INST is not None:return INST
    install()
    import torch
    from safetensors.torch import load_file
    from dettato.transcriber import Transcriber
    from dettato.audio import load as read
    device='cuda' if torch.cuda.is_available() else 'cpu'
    t=Transcriber.from_pretrained(device)
    candidates=[t]+list(getattr(t,'__dict__',{}).values())+[getattr(t,k,None) for k in ['model','net','module','_net','_model']]
    net=max((x for x in candidates if isinstance(x,torch.nn.Module)),key=lambda m:sum(p.numel() for p in m.parameters())).eval()
    state=load_file(str(BASE.parent/'dettato_selected.safetensors'))
    params=dict(net.named_parameters())
    if set(state)!={'head.bias','head.weight'} or not state.keys()<=params.keys():
        raise ValueError('Unexpected Dettato head. Use dettato 2.0.1.')
    with torch.inference_mode():
        for name,p in state.items():params[name].copy_(p)
    INST=t,read
    return INST

def notes(path):
    try:
        t,read=load()
    except Exception as exc:
        print('Dettato setup:',exc,flush=True)
        raise ValueError('Dettato setup failed. Check Internet and run python start.py --model in the project folder. See terminal for details.') from exc
    import torch
    with torch.inference_mode():
        maps,_=t.run(read(str(path)).at(16000))
        raw=t.notes(maps)
        def arr(x):
            if torch.is_tensor(x):x=x.detach().cpu().numpy()
            return np.asarray(x).reshape(-1)
        return [(float(max(0,a)),int(k),float(b-a),float(np.clip(v,0,1)),0)
                for a,b,k,v in zip(*(arr(raw[k]) for k in ('onset','offset','pitch','conf')))
                if np.isfinite([a,b,k,v]).all() and b>a and 0<=k<=127]
if __name__=='__main__':
    load()
    print('Dettato + V10 projections ready.')
