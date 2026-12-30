"""Render Kitty's syllable bank from an authorized synthetic reference.
Run in the local Chatterbox environment with the model already cached.
python tools/meow_takes.py reference.wav new-session-directory
Then check the syllable boundaries in twinkle.py before fitting a new take.
"""
import os, sys, random
from pathlib import Path
reference=Path(sys.argv[1]).resolve(strict=True)
folder=Path(sys.argv[2])
folder.mkdir(exist_ok=False)
cache=Path.home()/'.cache/plan2pace-studio/chatterbox/hf'
if cache.is_dir(): os.environ.setdefault('HF_HOME',str(cache))
os.environ.update(HF_HUB_OFFLINE='1',OMP_NUM_THREADS='4',OPENBLAS_NUM_THREADS='1')
import torch,numpy as np,soundfile as sf,librosa,tempfile
torch.set_num_threads(4)
from chatterbox.tts import ChatterboxTTS
model=ChatterboxTTS.from_pretrained(device='cpu')
ref,sr=librosa.load(reference,sr=24000,duration=20)
with tempfile.TemporaryDirectory(dir=folder) as temp:
    path=Path(temp)/'voice.wav'
    sf.write(path,librosa.effects.trim(ref,top_db=40)[0],sr)
    model.prepare_conditionals(str(path),exaggeration=.5)
prompts=[(99,'Meow, meow, meow, meow! Meow, meow, meooooow.'),
         (71,'Meeeow! Meow meow, meow meow. Meeeow, meow!')]
for idx,(seed,prompt) in enumerate(prompts):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    out=model.generate(prompt,exaggeration=.5,cfg_weight=.55,temperature=.65).squeeze().numpy()
    sf.write(folder/f'take{idx}.wav',out,model.sr)
