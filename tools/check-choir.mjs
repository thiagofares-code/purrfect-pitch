import { expression, transition, cast } from '../singer.js';
import assert from 'node:assert/strict';
import { SONGS, PRACTICE, parseSong, difficultyFor, lanesFor } from '../songs.js';
import { arrange, SLOT_VOICE, VOICE_DEFS } from '../choir.js';

console.log('Song,Shift in semitones,Lowest MIDI,Highest MIDI,Notes beyond recorded range,Notes');
for (const [i,song] of [...SONGS,PRACTICE].entries()){
  const practice = i === SONGS.length;
  const score = parseSong(song, practice ? {lanes:4} : difficultyFor(i));
  const layout = practice || lanesFor(i)===4 ? [0,1,3,4] : [0,1,2,3,4];
  const {notes,chords,shift} = arrange(score,layout);
  let outside = 0;
  const breaths = new Map();
  for(const note of notes.filter(n=>!n.harmony)){
    if(!breaths.has(note.phrase)) breaths.set(note.phrase,[]);
    breaths.get(note.phrase).push(note);
  }
  for(const phrase of breaths.values()) phrase.forEach((n,k)=>{
    for(const voice of cast){
      const center=expression(phrase,k,n.t+n.secs/2,voice);
      assert.ok(Math.abs(center.midi-(n.midi-12))<0.16);
      if(!k) continue;
      const left=expression(phrase,k-1,n.t,voice), right=expression(phrase,k,n.t,voice);
      assert.ok(Math.abs(left.midi-right.midi)<0.001);
      assert.ok(left.weight>0 && right.weight>0);
      assert.ok(transition(phrase[k-1],n).span<n.secs/2);
    }
  });
  assert.equal(notes.length,score.notes.length);
  notes.forEach((n,j)=>{
    const src = score.notes[j], v = VOICE_DEFS[SLOT_VOICE[layout[n.lane]]];
    assert.equal(n.midi-src.midi,shift);
    if (n.harmony){
      assert.equal(n.t,notes[j-1].t);
      assert.equal(n.previous,undefined);
    } else {
      assert.ok(Math.abs(n.midi-n.center)<=4.5);
      if (n.previous!==undefined){
        const prior=notes[n.previous];
        assert.equal(prior.phrase,n.phrase);
        assert.equal(prior.connect,true);
        assert.equal(prior.center,n.center);
        assert.ok(Math.abs(prior.t+prior.secs-n.t)<0.001);
      }
    }
    assert.equal(n.t,src.t);
    assert.equal(n.secs,src.secs);
    assert.equal(n.lane,src.lane);
    assert.ok(n.tapLength>0 && n.accent>0);
    if(n.midi<v.lo || n.midi>v.hi) outside++;
  });
  assert.equal(chords.length,score.chords.length);
  chords.forEach(({chord,beat},j)=>{
    const src=score.chords[j];
    assert.equal(beat,src.beat);
    if (!src.chord) return assert.equal(chord,src.chord);
    assert.equal(chord.root,(src.chord.root+shift+12)%12);
    assert.deepEqual(chord.tones,src.chord.tones.map(t=>(t+shift+12)%12));
  });
  const pitches=notes.map(n=>n.midi);
  console.log([JSON.stringify(song.title),shift,Math.min(...pitches),Math.max(...pitches),outside,notes.length].join(','));
}
