import { vowels } from './vowels.js?v=40';

// Keep a singer's timbre through a breath, even when the baton changes pads.
export const cast = [
  {name:'Tabby', tilt:0.18, vibrato:4.75, depth:0.14},
  {name:'Kitten', tilt:-0.06, vibrato:5.35, depth:0.18},
  {name:'Kitty', tilt:0, vibrato:5.05, depth:0.16},
];
export function castFor(note){
  if(note.harmony || note.center<70) return cast[0];
  return note.center>78 ? cast[1] : cast[2];
}
const SR=24000, TAU=2*Math.PI;
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const mix=(a,b,k)=>a+(b-a)*k;

export function transition(a,b){
  const delta=b.midi-a.midi, distance=Math.abs(delta);
  const span=Math.min(a.secs*.42,b.secs*.4, .083+.009*distance+(delta<0 ? .018:0));
  return {delta,span,early:span*(delta<0 ? .49:.4)};
}

// Spend a short, nearly constant amount of time on the M and the rounded
// release. Longer notes extend the vowel between them, not the consonants.
export function syllable(age,d){
  const edge=Math.min(.162,d*.32);
  if(age<edge) return .32*clamp(age/edge);
  if(d-age<edge) return 1-.32*clamp((d-age)/edge);
  return .32+.36*(age-edge)/(d-2*edge);
}
export function expression(notes,i,time,voice=castFor(notes[0])){
  const n=notes[i], age=time-n.t, left=n.secs-age, prev=notes[i-1], next=notes[i+1];
  const progress=syllable(age,n.secs);
  const u=progress+.046*Math.sin(n.t*7)*Math.sin(Math.PI*progress);
  let m=n.midi,weight=1;
  if(!prev){
    m-=1.92*(1-ease(age/Math.min(.105,n.secs*.4)));
    weight*=ease(age/Math.min(.029,n.secs*.2));
  }
  if(!next){
    m-=1.35*ease(1-left/Math.min(.12,n.secs*.29));
    weight*=ease(left/Math.min(.19,n.secs*.4));
  }
  const a=age<n.secs/2 ? prev : n, b=age<n.secs/2 ? n : next;
  if(a && b){
    const {delta,span,early}=transition(a,b);
    const k=clamp((time-b.t+early)/span), dip=Math.sin(Math.PI*k)**2;
    m=mix(a.midi,b.midi,ease(k))-(delta===0 ? .54:.18)*dip;
    weight*=1-(delta===0 ? .2:.09)*dip;
  }
  const elapsed=time-notes[0].t;
  const vibrato=ease((age-.18)/.35)*ease(left/.14);
  m+=voice.depth*vibrato*Math.sin(TAU*(voice.vibrato*elapsed+.055*Math.sin(8*elapsed)));
  m+=.043*Math.sin(17*elapsed)+.024*Math.sin(41*elapsed);
  m+=.18*Math.sin(TAU*(u-.35))*Math.sin(Math.PI*u)**2;
  const open=Math.sin(Math.PI*u)**2;
  weight*=.78+.205*open+.025*Math.sin(11*elapsed);
  return {midi:m,open,weight,u};
}

// These profiles contain normalized harmonic shapes and local bends. No sampled
// pitches, backing track or lyrics. Phase runs continuously between hits.
export function renderPhrase(ctx,notes,voice=castFor(notes[0])){
  const first=notes[0].t,last=notes.at(-1),length=Math.ceil((last.t+last.secs-first)*SR);
  const buf=ctx.createBuffer(1,length,SR),out=buf.getChannelData(0);
  const profiles=notes.map(n=>{
    const v=(n.index??Math.round(n.t*37))+(n.phrase||0)*3;
    return vowels[n.secs>.72 ? [10,11][v%2] : [1,5,3,2,5,1,7,3,8][v%9]];
  });
  const step=48,count=12,amps=new Float32Array(2*count),target=new Float32Array(2*count);
  const tilt=Array.from({length:count},(_,i)=>(i+1)**(-voice.tilt));
  let phase=0,index=0,pitch=0;
  for(let p=0;p<length;p+=step){
    const size=Math.min(step,length-p),time=first+(p+size)/SR;
    while(index+1<notes.length && time>=notes[index+1].t) index++;
    const {midi,weight,u}=expression(notes,index,time,voice);
    const profile=profiles[index], at=u*(profile.length-1), lo=Math.floor(at),hi=Math.ceil(at);
    const nasal=ease(Math.min(u,1-u)/.075);
    const value=j=>mix(profile[lo][j],profile[hi][j],at-lo)*.01;
    const bend=value(25)*nasal - (.45+.27*Math.cos(notes[index].t*5))*(1-nasal);
    const f=440*2**((midi+bend*.91-69)/12);
    if(!pitch) pitch=f;
    let power=0;
    for(let j=0;j<count;j++){
      const hz=(j+1)*f;
      const gain=tilt[j]*(1-.22*ease((f-620)/250)*Math.min(1,j))*(1-ease((hz-5500)/4400));
      const a=mix(j===0?1:0,value(j),nasal)*gain;
      const b=value(j+count)*nasal*gain;
      target[j]=a; target[j+count]=b;
      power+=a*a+b*b;
    }
    const sustain=1-.25*ease((u-.48)/.48);
    const level=weight*.34*value(24)*sustain/Math.sqrt(Math.max(.4,power));
    for(let j=0;j<2*count;j++) target[j]*=level;
    for(let k=0;k<size;k++){
      const t=(k+1)/size;
      phase+=TAU*mix(pitch,f,t)/SR;
      if(phase>TAU) phase-=TAU;
      const c=2*Math.cos(phase);
      let a=0,b=Math.sin(phase),d=1,e=c*.5,y=0;
      for(let j=0;j<count;j++){
        y+=e*mix(amps[j],target[j],t)-b*mix(amps[j+count],target[j+count],t);
        const next=c*b-a, nextCos=c*e-d;
        a=b; b=next; d=e; e=nextCos;
      }
      out[p+k]=y;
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
export const performances = new Map();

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
      source.onended=()=>{ active.delete(source); source.disconnect(); group.buf=null; group.source=null; };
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
    for(const source of active) source.stop(ctx.currentTime);
    active.clear(); groups.clear();
  }};
}
