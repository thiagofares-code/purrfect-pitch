"""Run with Python, numpy, scipy and soundfile. Measure assets and print voice calibration data."""
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import correlate
import csv,sys

def contour(x,sr,midi,positions):
    period=sr/(440*2**((midi-69)/12))
    offsets=[]
    for i in positions:
        start=int(i*len(x))
        y=x[start:start+int(.04*sr)]
        y=y-y.mean()
        c=correlate(y,y)[len(y)-1:]/np.arange(len(y),0,-1)
        lo,hi=int(.85*period),int(1.16*period)
        k=lo+np.argmax(c[lo:hi])
        if c[k]<.55*c[0]:
            offsets.append(np.nan)
            continue
        a,b,d=c[k-1:k+2]
        lag=k+.5*(a-d)/(a-2*b+d)
        offsets.append(1200*np.log2(period/lag))
    return np.array(offsets)

def measure(path):
    x,sr=sf.read(path)
    if x.ndim>1: x=x.mean(axis=1)
    rms=np.sqrt(np.mean(x*x))
    row=[path.name,round(len(x)/sr,3),round(20*np.log10(rms),2),round(abs(x).max(),4)]
    if path.parent.name=='tuned':
        midi=int(path.stem.split('_')[1])
        offsets=contour(x,sr,midi,np.linspace(.32,.65,17))
        offsets=offsets[np.isfinite(offsets)]
        if not len(offsets): raise ValueError(path)
        row.extend([round(np.median(offsets),1),round(np.std(offsets),1)])
    return row

if __name__=='__main__':
    root=Path(__file__).resolve().parents[1]/'sounds'
    if '--curves' in sys.argv:
        for family in ['tabby','kitten','kitty']:
            curves=[]
            for path in sorted((root/'tuned').glob(family+'_*.mp3')):
                if path.stem.endswith('_s'): continue
                x,sr=sf.read(path)
                curves.append(contour(x,sr,int(path.stem.split('_')[1]),np.arange(1,18)/20))
            print(family,np.rint(np.nanmedian(curves,axis=0)).astype(int).tolist())
        sys.exit()
    writer=csv.writer(sys.stdout,lineterminator='\n')
    writer.writerow(['asset','seconds','rms_dbfs','peak','vowel_cents','variation_cents'])
    for path in sorted(root.rglob('*.mp3')): writer.writerow(measure(path))
