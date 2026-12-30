// Arrange a parsed score for the stage. Keep every melodic interval intact.
// Natural pitches from tools/buildvoices.py. Median drift in cents at each
// 5% of a full take, starting at 5% (python tools/measurevoices.py --curves).
export const VOICE_DEFS = [
  { name:'tabby', natural:72, lo:62, hi:81, drift:[-19,1,17,28,26,22,13,0,-3,-12,-26,-38,-44,-46,-49,-70,-74] },
  { name:'kitten', natural:81.1, lo:70, hi:88, drift:[-34,-8,50,61,49,32,29,18,2,-14,-23,-25,-26,-28,-40,-42,-5] },
  { name:'kitty', natural:82.5, lo:72, hi:91, drift:[18,57,79,77,55,34,20,16,0,-4,-2,-4,3,11,18,19,27] },
];
export const SLOT_VOICE = [0,0,1,2,2];

// Correct most of the slow pitch drift once at decode time. Keep some inflection
// and the original transient. Apply the same time map to every channel.
export function tuneVoice(buf, {name, drift}){
  const correction = name === 'kitty' ? 0.98 : 0.85;
  const block = buf.length/20, step = new Float64Array(drift.length);
  for (let i=0; i<step.length; i++) step[i] = 2**(-correction*drift[i]/1200);
  for (let ch=0; ch<buf.numberOfChannels; ch++){
    const out = buf.getChannelData(ch), input = out.slice();
    let pos = 0;
    for (let i=0; i<out.length; i++){
      const j = Math.floor(pos);
      if (j+1 >= input.length) { out.fill(0,i); break; }
      out[i] = input[j] + (input[j+1]-input[j])*(pos-j);
      const k = Math.max(0, Math.min(step.length-1, (pos-buf.sampleRate*0.02)/block-1));
      const a = Math.floor(k), b = Math.ceil(k);
      pos += step[a] + (step[b]-step[a])*(k-a);
    }
  }
}

export function arrange(score, layout){
  // Weight exposed vowels more than passing notes. Penalize stretching beyond
  // the recorded range and prefer a lower key when the top would get piercing.
  const cost = shift => score.notes.reduce((sum, n) => {
    const v = VOICE_DEFS[SLOT_VOICE[layout[n.lane]]], pitch = n.midi + shift;
    const stretch = Math.max(0, v.lo-pitch, pitch-v.hi);
    return sum + Math.min(1, n.secs+0.2) * (
      (pitch-v.natural)**2 + 5*stretch**2 + 2*Math.max(0, pitch-84)**2);
  }, 0);
  let shift = 0, best = cost(0);
  for (let k=-12; k<=24; k++){
    const c = cost(k);
    if (c < best) { best = c; shift = k; }
  }
  const transpose = pc => (pc+shift+12)%12;
  const chords = score.chords.map(event => {
    const c = event.chord;
    if (!c) return event;
    return { ...event, chord:{ ...c, root:transpose(c.root), tones:c.tones.map(transpose) } };
  });
  const last = [];
  const notes = score.notes.map(n => {
    const prev = last[n.lane];
    last[n.lane] = n;
    const repeat = prev && prev.midi === n.midi && n.t-prev.t < 0.55;
    const gate = repeat ? 0.76 : 0.92;
    return { ...n, midi:n.midi+shift, tapLength:Math.min(0.52, Math.max(0.17, n.secs*gate)),
      accent:repeat ? 0.88 : 1 };
  });
  return { ...score, shift, notes:phraseNotes(notes), chords };
}

// Plan breaths on the melody, independently of the pad playing each note.
// parseSong places the lead first in each simultaneous pair.
export function phraseNotes(notes){
  let lead, first, low, high, runs = 0;
  for (const [index,n] of notes.entries()){
    if (lead && n.t === lead.t) { n.harmony = true; continue; }
    const together = lead && Math.abs(n.t-lead.t-lead.secs) < 0.001;
    const span = Math.max(high,n.midi)-Math.min(low,n.midi);
    if (!together || span > 9 || n.t-first >= 2.6 || Math.abs(n.midi-lead.midi)>7){
      first = n.t;
      low = high = n.midi;
      runs++;
    } else {
      low = Math.min(low,n.midi);
      high = Math.max(high,n.midi);
      n.previous = lead.index;
      lead.connect = true;
    }
    n.index = index;
    n.phrase = runs;
    lead = n;
  }
  // Choose the same recording across the phrase, close to its pitch centre.
  const bounds = [];
  for (const n of notes) if (!n.harmony){
    const b = bounds[n.phrase] ||= [n.midi,n.midi];
    b[0] = Math.min(b[0],n.midi);
    b[1] = Math.max(b[1],n.midi);
  }
  for (const n of notes) if (!n.harmony){
    const [lo,hi] = bounds[n.phrase];
    n.center = (lo+hi)/2;
  }
  return notes;
}
