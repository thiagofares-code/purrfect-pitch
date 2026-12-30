"""Make a dry Twinkle Twinkle lead from the selected Chatterbox session.
Usage: python tools/twinkle.py <take-directory> <new-wav-path>
The take timings are for this particular audition, not arbitrary TTS files.
Requires node, numpy, scipy, praat-parselmouth, soundfile and Perth.
"""
import sys,subprocess,json,tempfile
from pathlib import Path
import soundfile as sf
import numpy as np
from sing_take import main
repo=Path(__file__).resolve().parents[1]
source=Path(sys.argv[1]).resolve()
output=Path(sys.argv[2]).resolve()
if output.exists():raise FileExistsError(output)
js="""import {parseSong,SONGS,difficultyFor} from './songs.js';
import {arrange} from './choir.js';
const i=SONGS.findIndex(s=>s.title==='Twinkle Twinkle');
const score=arrange(parseSong(SONGS[i],difficultyFor(i)),[0,1,3,4]);
console.log(JSON.stringify(score.notes.filter(n=>!n.harmony).map(n=>[n.t,n.secs,n.midi-12])));"""
score=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=repo))
# M boundaries and vowel tails selected from the neural takes.
clips=[(0,.102,.508),(0,.505,.885),(0,.87,1.248),(0,1.891,2.244),(0,2.228,2.744),
       (1,2.25,2.829),(1,3.91,4.647),(1,4.68,5.52),(1,.12,.85),(1,1.275,1.986)]
patterns=[[0,1,2,1,3,5,6],[3,5,2,6,1,0,8],[1,2,3,5,0,1,4],[6,1,2,3,5,0,9],
          [0,5,3,1,7,2,6],[3,2,1,5,0,1,8]]
parts=[]
for i,(_,dur,midi) in enumerate(score):
    line,j=divmod(i,7)
    if abs(dur-(1.2 if j==6 else .6))>.001:raise ValueError('Score changed')
    k=patterns[line%6][j]
    if line>=6 and j in (1,3,5):
        k=[1,5,2,3][(j//2+line//6+line)%4]
    take,start,end=clips[k]
    parts.append([str(source/f'take{take}.wav'),start,end])
with tempfile.TemporaryDirectory(dir=source) as tmp:
    path=Path(tmp)
    (path/'notes.json').write_text(json.dumps(score))
    (path/'parts.json').write_text(json.dumps(parts))
    main(path/'notes.json',path/'parts.json',path/'dry.wav',1.22)
    x,sr=sf.read(path/'dry.wav',dtype='float32')
    import torch,perth
    torch.set_num_threads(3)
    wm=perth.PerthImplicitWatermarker()
    # Preserve provenance after time and pitch changes.
    for j in range(0,len(x),sr*10):
        block=x[j:j+sr*10].copy()
        if not wm.get_watermark(block,sr).item():
            marked=wm.apply_watermark(block,sample_rate=sr)
            x[j:j+len(block)]=marked[:len(block)]
    assert np.max(abs(x))<1
    sf.write(output,x,sr)
    final,_=sf.read(output,dtype='float32')
    assert wm.get_watermark(final[:sr*10],sr).item()
    print(len(score),len(final)/sr,np.max(abs(final)),flush=True)
