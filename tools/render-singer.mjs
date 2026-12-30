// node tools/render-singer.mjs "Twinkle Twinkle" Kitty take.wav [phrase-count]
// Render a dry, beat-aligned lead for review or the performances map in singer.js.
// No microphone, network, voice cloning or external service.
import { writeFileSync } from 'node:fs';
import { SONGS, difficultyFor, lanesFor, parseSong } from '../songs.js';
import { arrange } from '../choir.js';
import { cast, renderPhrase } from '../singer.js';

const [title, name, path, limit] = process.argv.slice(2);
const i = SONGS.findIndex(s => s.title===title);
const voice = cast.find(v => v.name===name);
if(i<0 || !voice || !path || (limit && (!Number.isInteger(+limit)||+limit<1)))
  throw Error('Expected score title, Tabby|Kitten|Kitty, new WAV path and optional phrase count');
const layout=lanesFor(i)===4 ? [0,1,3,4] : [0,1,2,3,4];
const score=arrange(parseSong(SONGS[i],difficultyFor(i)),layout);
const phrases=new Map();
for(const n of score.notes){
  if(n.harmony || (limit && n.phrase>+limit)) continue;
  if(!phrases.has(n.phrase)) phrases.set(n.phrase,[]);
  phrases.get(n.phrase).push(n);
}
const ctx={createBuffer(_,length,sampleRate){
  const data=new Float32Array(length);
  return {sampleRate,getChannelData:()=>data};
}};
const finalNote=Array.from(phrases.values()).at(-1).at(-1);
let output, sr, peak=0;
for(const notes of phrases.values()){
  const buf=renderPhrase(ctx,notes,voice);
  sr=buf.sampleRate;
  output??=new Float32Array(Math.ceil(sr*(finalNote.t+finalNote.secs))+1);
  const start=Math.round(notes[0].t*sr);
  const x=buf.getChannelData(0);
  for(let j=0;j<x.length;j++){
    if(!Number.isFinite(x[j])) throw Error('Invalid audio');
    output[start+j]=x[j];
    peak=Math.max(peak,Math.abs(x[j]));
  }
}
if(!peak) throw Error('Silent lead');
const bytes=output.length*2, wav=Buffer.alloc(44+bytes);
wav.write('RIFF'); wav.writeUInt32LE(36+bytes,4); wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
wav.writeUInt32LE(sr,24); wav.writeUInt32LE(sr*2,28);
wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
wav.write('data',36); wav.writeUInt32LE(bytes,40);
const gain=Math.min(1,0.88/peak);
for(let j=0;j<output.length;j++) wav.writeInt16LE(Math.round(output[j]*32767*gain),44+j*2);
writeFileSync(path,wav,{flag:'wx'});
console.log({title,name,phrases:phrases.size,seconds:output.length/sr,peak:peak*gain});
