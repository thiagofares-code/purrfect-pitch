// A small acoustic piano. Bake stretched partials and the two slightly
// different string tunings once per key, outside the animation loop.
const SR=24000;
export function makePiano(ctx,destination,noise){
  const samples=new Map(),active=new Set(),events=[];
  const bus=ctx.createGain();
  bus.connect(destination);
  function sample(m){
    if(samples.has(m)) return samples.get(m);
    const f=440*2**((m-69)/12),buf=ctx.createBuffer(1,SR*3,SR),out=buf.getChannelData(0);
    const felt=noise.getChannelData(0);
    // Prominent second and third partials, with a short felt attack.
    const levels=[.64,.84,.74,.16,.095,.115,.045,.04,.015];
    for(const [index,level] of levels.entries()){
      const h=index+1,partial=f*h*Math.sqrt(1+.00021*(h*h-1));
      const decay=Math.exp(-(3.5+index*1.24+f*.004)/SR);
      for(const detune of [-.00095,.00095]){
        const w=2*Math.PI*partial*(1+detune)/SR,c=2*Math.cos(w);
        let a=0,b=Math.sin(w),amp=level*.33;
        for(let j=0;j<out.length && amp>1e-5;j++){
          out[j]+=amp*b;
          const next=c*b-a;a=b;b=next;amp*=decay;
        }
      }
    }
    for(let j=0;j<1000;j++) out[j]=(out[j]+.024*felt[j]*Math.exp(-j/140))*Math.min(1,j/170);
    samples.set(m,buf);
    return buf;
  }
  function strike(t,m,duration,velocity){
    const source=ctx.createBufferSource(),g=ctx.createGain();
    source.buffer=sample(m);
    source.connect(g).connect(bus);
    g.gain.setValueAtTime(velocity,t);
    g.gain.setTargetAtTime(0,t+Math.min(2.55,duration),.058);
    source.start(t);
    source.stop(t+Math.min(3,duration+.36));
    active.add(source);source.onended=()=>active.delete(source);
    events.push({t,m,velocity});
  }
  let phrase=0;
  function play(venue,{t,len,p,P,chord,section}){
    if(!chord) return;
    if(section) phrase++;
    const tones=chord.tones.map(pc=>55+(pc-55+60)%12).sort((a,b)=>a-b);
    const bass=43+(chord.root-43+48)%12;
    const cycle=[0,2,1,2],accent=p===0;
    const gain=[.235,.214,.2,.18,.176][venue];
    if(accent || (P>=4 && p===Math.floor(P/2))) strike(t,bass,len*2.3,gain*.7);
    const high=tones[cycle[p%4]%tones.length];
    if(venue===2 && p%2){
      for(let i=0;i<tones.length;i++) strike(t+len*.065+i*.008,tones[i],len*.8,gain*.7);
    } else {
      strike(t+.008,high,len*1.34,gain*(accent?1:.78));
      if(accent && tones.length>1 && high!==tones.at(-1)) strike(t+.017,tones.at(-1),len*1.48,gain*.7);
      if(len>.36 && venue!==4) strike(t+len*.51,tones[(p+phrase+1)%tones.length]+12,len*1.16,gain*.57);
    }
  }
  function reset(){
    for(const source of active) source.stop(ctx.currentTime);
    active.clear();events.length=0;phrase=0;
  }
  return {play,reset,events};
}
