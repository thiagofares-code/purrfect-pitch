"""Render a monophonic Chatterbox meow take against the game's arranged notes.
Run from the repo with python tools/sing_take.py score.json syllables.json out.wav.
Requires numpy, scipy, praat-parselmouth, soundfile. No TTS assets are distributed.
syllables.json contains [relativeWav, startSeconds, endSeconds] per lead note.
score.json contains [startSeconds, durationSeconds, soundingMidi] from arrange().
"""
import json,sys
from pathlib import Path
import numpy as np
import parselmouth as pm
from parselmouth.praat import call
import soundfile as sf
from scipy.signal import butter,sosfilt,resample_poly
SR=24000
def ease(v):
    u=np.clip(v,0,1)
    return u*u*(3-2*u)

def perform(x,m,d,prior,following,number,ratio):
    # Modest formant lift before PSOLA; leave the original consonants intact.
    x=resample_poly(x,100,round(100*ratio))
    s=pm.Sound(x,SR)
    t=s.duration
    p=s.to_pitch_ac(time_step=.005,pitch_floor=110,pitch_ceiling=750)
    f=p.selected_array['frequency']
    good=f>0
    if good.sum()<10: raise ValueError(f'No sung vowel at note {number}')
    native=np.interp(np.arange(0,t,.005),p.xs()[good],f[good])
    raw=12*np.log2(native/np.median(native))
    # Preserve tiny variations, suppress octave errors and spoken intonation.
    residual=np.clip(raw,-1.4,1.4)*.16
    a=call(s,'To Manipulation',.005,110,750)
    tier=call('Create PitchTier','melody',0,t)
    length=d+(.032 if following is not None else -.062)
    for i,small in enumerate(residual):
        q=i*.005
        time=q*length/t
        lead=-1.15 if prior is None else np.clip((prior-m)*.55,-3.5,3.5)-.34
        bend=lead*(1-ease(time/min(.135,d*.26)))
        fall=-1.45 if following is None else np.clip((following-m)*.17-.19,-1.1,.85)
        tail=fall*ease(1-(length-time)/min(.16,d*.25))
        vib=.2*np.sin(2*np.pi*(4.9+.13*(number%3))*time)*ease((time-.21)/.33)
        hz=440*2**((m+small+bend+tail+vib-69)/12)
        call(tier,'Add point',q,hz)
    call([tier,a],'Replace pitch tier')
    stretch=call('Create DurationTier','duration',0,t)
    # Stretch the vowel more than the edges.
    edge=min(.85,length/t)
    mid=(length/t-.24*edge)/.76
    for u,v in [(0,edge),(.06,edge),(.18,mid),(.82,mid),(.94,edge),(1,edge)]:
        call(stretch,'Add point',u*t,v)
    call([stretch,a],'Replace duration tier')
    y=call(a,'Get resynthesis (overlap-add)').values[0].copy()
    k=np.arange(len(y))/SR
    y*=ease(k/.013)*ease((len(y)/SR-k)/.042)
    y/=max(np.sqrt(np.mean(y*y)),1e-6)
    return y

def main(score,parts,out,ratio=1.17):
    notes=json.loads(Path(score).read_text(encoding='utf-8-sig'))
    segments=json.loads(Path(parts).read_text(encoding='utf-8-sig'))
    if len(segments)>len(notes):raise ValueError('More syllables than notes')
    notes=notes[:len(segments)]
    y=np.zeros(round((notes[-1][0]+notes[-1][1]+.06)*SR))
    for i,((t,d,m),(name,start,end)) in enumerate(zip(notes,segments)):
        x,sr=sf.read(Path(parts).parent/name)
        if x.ndim!=1 or sr!=SR:raise ValueError('Expected mono 24 kHz take')
        prev=notes[i-1] if i else None
        nxt=notes[i+1] if i+1<len(notes) else None
        before=prev[2] if prev and prev[1]<.95 and abs(sum(prev[:2])-t)<.001 else None
        after=nxt[2] if nxt and d<.95 and abs(t+d-nxt[0])<.001 else None
        z=perform(x[round(start*sr):round(end*sr)],m,d,before,after,i,ratio)
        j=round(t*SR)
        y[j:j+len(z)]+=z*(.86 if before==m else 1)*(.94+.07*np.sin(.81*i))
    y=sosfilt(butter(2,[100,8500],btype='bandpass',fs=SR,output='sos'),y)
    y*=min(.88/np.max(abs(y)),.125/np.std(y))
    sf.write(out,y,SR)
if __name__=='__main__':main(*sys.argv[1:4],*map(float,sys.argv[4:]))
