// Original source-filter voice. Render one breath at a time, independent of
// lane changes. The audio clock gates the result on real baton contacts.
// Stable character settings, independent of the lane and target pitch.
// One singer owns a whole phrase. Timbre changes at breaths, never mid-vowel.
export const cast = [
  {name:'Tabby', tract:0.94, tilt:1.28, breath:0.017, vibrato:4.75, depth:0.10, nasal:0.16},
  {name:'Kitten',tract:1.10, tilt:0.96, breath:0.011, vibrato:5.35, depth:0.13, nasal:0.30},
  {name:'Kitty', tract:1.01, tilt:1.1, breath:0.022, vibrato:5.05, depth:0.115, nasal:0.20},
];
export function castFor(note){
  if(note.harmony || note.center<74) return cast[0];
  return note.center>80 ? cast[1] : cast[2];
}

const SR = 24000, TAU = 2*Math.PI;
const clamp = x => Math.max(0,Math.min(1,x));
const ease = x => { x=clamp(x); return x*x*(3-2*x); };
const mix = (a,b,k) => a+(b-a)*k;
const pitchHz = m => 440*2**((m-69)/12);

// All settings below are performance choices, in seconds and semitones.
// Cross a note boundary on one continuous pitch curve. Keep most of each
// note stable even when the score accelerates.
export function transition(a,b){
  const delta = b.midi-a.midi, distance = Math.abs(delta);
  const span = Math.min(a.secs*0.36,b.secs*0.38,
    distance===0 ? 0.098 : 0.057+0.012*distance+(delta<0 ? 0.012 : 0));
  return {delta,span,early:span*(delta<0 ? 0.48 : 0.38)};
}

export function expression(notes,i,time,voice=castFor(notes[0])){
  const n=notes[i], age=time-n.t, left=n.secs-age;
  const prev=notes[i-1], next=notes[i+1];
  let m=n.midi, closure=0, weight=1, rounded=0;
  if (!prev){
    const open=ease(age/Math.min(0.1,n.secs*0.37));
    m-=0.68*(1-open);
    closure=1-open;
    weight*=ease(age/0.032);
  }
  if (!next){
    rounded=ease(1-left/Math.min(0.23,n.secs*0.44));
    m-=0.56*rounded**2;
    weight*=ease(left/Math.min(0.115,n.secs*0.36));
  }
  const pair=prev && age < n.secs*0.5 ? [prev,n] : next && left<=n.secs*0.5 ? [n,next] : null;
  if (pair){
    const [a,b]=pair, {delta,span,early}=transition(a,b);
    const k=clamp((time-b.t+early)/span);
    const dip=Math.sin(Math.PI*k)**2;
    m=mix(a.midi,b.midi,ease(k));
    if (delta===0){ closure=dip; weight*=1-0.46*dip; m-=0.14*dip; }
    else weight*=1-Math.min(0.36,Math.abs(delta)*0.045)*dip;
  }
  // One register for the full arrangement, including harmonies.
  const elapsed=time-notes[0].t;
  const vibrato=ease((age-0.19)/0.32)*ease(left/0.13);
  m+=voice.depth*vibrato*Math.sin(TAU*(voice.vibrato*elapsed+0.045*Math.sin(8*elapsed)));
  m+=0.023*Math.sin(17*elapsed)+0.012*Math.sin(41*elapsed);
  const open=(1-closure)*(0.75+0.20*Math.sin(Math.PI*clamp(age/n.secs)));
  weight*=0.90+0.085*Math.sin(Math.PI*clamp(age/n.secs))+0.025*Math.sin(11*elapsed);
  return {midi:m-12,closure,open,rounded,weight};
}

// Harmonic glottal source through a moving nasal / i / a / u envelope.
// Normalize energy as the harmonics cross resonances. Never reset phase
// at a pitch boundary. Interpolate the spectrum between control frames.
export function renderPhrase(ctx,notes,voice=castFor(notes[0])){
  const first=notes[0].t, last=notes.at(-1);
  const length=Math.ceil((last.t+last.secs-first)*SR);
  const buf=ctx.createBuffer(1,length,SR), out=buf.getChannelData(0);
  const step=48, count=22, amps=new Float64Array(count), target=new Float64Array(count);
  let phase=0, index=0, pitch=0, seed=173, air=0;
  for(let p=0;p<length;p+=step){
    const size=Math.min(step,length-p), time=first+(p+size)/SR;
    while(index+1<notes.length && time>=notes[index+1].t) index++;
    const {midi,closure,open,rounded,weight}=expression(notes,index,time,voice);
    const f=pitchHz(midi);
    if(!pitch) pitch=f;
    const f1=mix(320+500*open,410,rounded);
    const f2=mix(2600-990*open,990,rounded);
    const resonance=(x,center,width)=>1/(1+((x-center)/width)**2);
    let power=0;
    for(let j=0;j<count;j++){
      const h=j+1, x=h*f/voice.tract;
      const oral=0.24+1.65*resonance(x,f1,170)+0.96*resonance(x,f2,235)+0.46*resonance(x,3100,320);
      const nasal=0.08+1.2*resonance(x,310,120)+0.33*resonance(x,1280,180);
      const a=mix(oral,nasal,closure+(1-closure)*voice.nasal)/(h**voice.tilt)*(1-ease((x-4500)/1800));
      target[j]=a;
      power+=a*a;
    }
    const level=weight*0.38/Math.sqrt(power);
    for(let j=0;j<count;j++) target[j]*=level;
    for(let k=0;k<size;k++){
      const u=(k+1)/size;
      phase+=TAU*mix(pitch,f,u)/SR;
      if(phase>TAU) phase-=TAU;
      const c=2*Math.cos(phase);
      let a=0,b=Math.sin(phase),y=0;
      for(let j=0;j<count;j++){
        y+=b*mix(amps[j],target[j],u);
        const next=c*b-a; a=b; b=next;
      }
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      air=air*0.64+(seed/2147483648-1)*0.36;
      out[p+k]=y+weight*air*(voice.breath+0.014*closure);
    }
    pitch=f; amps.set(target);
  }
  return buf;
}

// Prepare a breath only when its first note comes into view. Keep the same
// source through every hit. A missed note gets no gain, even during a run.
// Optional dry, mono performances, keyed by exact score title. Time zero is
// the first beat, including written rests. Register a same-origin URL here.
// A short take covers whole phrases only, with synthesis for the remainder.
export const performances = new Map([
  ['Twinkle Twinkle','sounds/kitty-twinkle.wav']
]);

export function createSinger(ctx,notes,output,title){
  let take=null, closed=false;
  const url=performances.get(title);
  const request=new AbortController();
  const ready=url ? fetch(url,{signal:request.signal}).then(response=>{
    if(!response.ok) throw Error(response.statusText);
    return response.arrayBuffer();
  }).then(data=>ctx.decodeAudioData(data)).then(buf=>{
    if(!closed) take=buf;
  }).catch(err=>{ if(!closed) console.warn('Using synthesized lead',err); }) : Promise.resolve();
  const groups=new Map(), active=new Set();
  for(const n of notes){
    const key=n.harmony ? n : n.phrase;
    if(!groups.has(key)) groups.set(key,{notes:[]});
    groups.get(key).notes.push(n);
  }
  function prepare(n){
    const group=groups.get(n.harmony ? n : n.phrase);
    // A note may enter view before the download completes. Use the take
    // if it arrives before contact, without changing voices mid-phrase.
    if (!group.buf || (!group.source && !group.recorded && !n.harmony && take)){
      const last=group.notes.at(-1);
      group.recorded=!n.harmony && !!take && take.duration>=last.t+last.secs;
      group.buf=group.recorded ? take : renderPhrase(ctx,group.notes);
    }
    return group;
  }
  function hit(n,slot,now,strength,sustain){
    const group=prepare(n), first=group.notes[0];
    // Absorb small differences between consecutive on-time frames. Never
    // trigger a pitch before contact or play a lead note for a harmony hit.
    if(group.delay===undefined) group.delay=Math.min(0.055,Math.max(0,now-n.time));
    const when=Math.max(now,n.time+group.delay);
    const limit=n.time+group.delay+(sustain ? n.secs : n.tapLength);
    if(limit<=when) return {start:when,end:when,stop(){}};
    if(!group.source){
      const source=ctx.createBufferSource();
      source.buffer=group.buf;
      const offset=when-first.time-group.delay+(group.recorded ? first.t : 0);
      const last=group.notes.at(-1);
      source.start(when,Math.max(0,offset));
      source.stop(last.time+last.secs+group.delay);
      active.add(source);
      source.onended=()=>{ active.delete(source); source.disconnect(); };
      group.source=source;
    }
    const g=ctx.createGain(), gain=g.gain;
    gain.value=0;
    group.source.connect(g).connect(output(slot));
    const peak=(n.harmony ? 0.36 : group.recorded ? 1 : 0.72)*strength;
    const fade=Math.min(0.022,(limit-when)*0.25);
    const prev=group.last;
    if(prev && prev.end>=when-0.001 && !prev.cut){
      // Route the same samples to the neighbouring cat during the hand-off.
      prev.gain.cancelScheduledValues(when);
      prev.gain.setValueAtTime(prev.peak,when);
      prev.gain.linearRampToValueAtTime(0,when+fade);
    }
    gain.setValueAtTime(0,when);
    gain.linearRampToValueAtTime(peak,when+fade);
    gain.setValueAtTime(peak,limit);
    gain.linearRampToValueAtTime(0,limit+fade);
    const handle={start:when,end:limit,gain,peak,stop(t){
      this.cut=true;
      if(t>=limit) return;
      gain.cancelAndHoldAtTime(t);
      gain.linearRampToValueAtTime(0,t+0.03);
      this.end=t+0.03;
    }};
    group.last=handle;
    return handle;
  }
  return {prepare,hit,ready,stop(){
    closed=true; take=null; request.abort();
    for(const source of active) source.stop();
    active.clear(); groups.clear();
  }};
}
