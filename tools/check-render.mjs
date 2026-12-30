// Render every scheduled lead, harmony and practice breath. Inspect actual
// PCM including the first and last samples, not only the pitch plan.
import assert from 'node:assert/strict';
import {SONGS, PRACTICE, parseSong, difficultyFor, lanesFor} from '../songs.js';
import {arrange} from '../choir.js';
import {renderPhrase} from '../singer.js';
const ctx={createBuffer(channels,length,sampleRate){
  assert.equal(channels,1);
  const samples=new Float32Array(length);
  return {samples,sampleRate,getChannelData:()=>samples};
}};
console.log('Song,Notes,Rendered breaths,Duration seconds,Peak amplitude,Silent breaths');
for(const [i,song] of [...SONGS,PRACTICE].entries()){
  const practice=i===SONGS.length;
  const layout=practice || lanesFor(i)===4 ? [0,1,3,4] : [0,1,2,3,4];
  const score=arrange(parseSong(song,practice ? {lanes:4}:difficultyFor(i)),layout);
  const groups=new Map();
  for(const n of score.notes){
    const key=n.harmony?n:n.phrase;
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(n);
  }
  let peak=0, silent=0;
  for(const notes of groups.values()){
    const {samples,sampleRate}=renderPhrase(ctx,notes);
    const last=notes.at(-1);
    assert.ok(Math.abs(samples.length/sampleRate-(last.t+last.secs-notes[0].t))<1.01/sampleRate);
    let level=0;
    for(const s of samples) level=Math.max(level,Math.abs(s));
    assert.ok(Number.isFinite(level)&&level<1,song.title+' '+level);
    if(level<.01)silent++;
    peak=Math.max(level,peak);
    assert.ok(Math.abs(samples.at(-1))<.002);
  }
  assert.equal(silent,0,song.title);
  console.log([JSON.stringify(song.title),score.notes.length,groups.size,score.secs.toFixed(3),peak.toFixed(4),silent].join(','));
}
