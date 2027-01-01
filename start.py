"""Set up a private environment on first run."""
import sys,os,subprocess,venv
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
py=Path('.venv')/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
if not py.exists():venv.create('.venv',with_pip=True)
if subprocess.call([str(py),'-c','import numpy, scipy'],stderr=subprocess.DEVNULL):
    subprocess.check_call([str(py),'-m','pip','install','-r','requirements.txt'])
subprocess.check_call([str(py),'detector.py' if '--model' in sys.argv else 'app.py'])
