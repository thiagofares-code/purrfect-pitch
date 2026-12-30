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
  assert.equal(notes.length,score.notes.length);
  notes.forEach((n,j)=>{
    const src = score.notes[j], v = VOICE_DEFS[SLOT_VOICE[layout[n.lane]]];
    assert.equal(n.midi-src.midi,shift);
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
