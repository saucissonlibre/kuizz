// Waiting music for the questions, composed on the fly: a style, a key and a
// melody are drawn each time, so that it never quite repeats itself.
const STYLES = [
  { name: "bossa", bpm: 116, chords: [[0, "maj"], [9, "min"], [2, "min"], [7, "maj"]], bass: "x..x..x.", lead: "x..x.x..", wave: "triangle", drums: ["k..k..k.", "..h..h.h"] },
  { name: "suspense", bpm: 92, chords: [[0, "min"], [0, "min"], [8, "maj"], [7, "maj"]], bass: "x.x.x.x.", lead: "x.....x.", wave: "sine", drums: ["k...k...", "h.h.h.h."] },
  { name: "chiptune", bpm: 138, chords: [[0, "maj"], [7, "maj"], [9, "min"], [5, "maj"]], bass: "x.xxx.xx", lead: "x.x.xx.x", wave: "square", drums: ["k...k...", "..s...s."] },
  { name: "swing", bpm: 126, chords: [[0, "maj"], [9, "min"], [5, "maj"], [7, "maj"]], bass: "x.x.x.x.", lead: "x..xx..x", wave: "triangle", swing: 0.32, drums: ["k...k...", "h.hhh.hh"] },
  { name: "disco", bpm: 120, chords: [[0, "min"], [5, "min"], [10, "maj"], [3, "maj"]], bass: "x.x.x.x.", lead: "..x..xx.", wave: "sawtooth", octaves: true, drums: ["k.k.k.k.", ".h.h.h.h"] },
  { name: "western", bpm: 104, chords: [[0, "min"], [10, "maj"], [8, "maj"], [7, "maj"]], bass: "x..xx..x", lead: "x...x.x.", wave: "sine", drums: ["k..kk..k", "..h...h."] },
  { name: "reggae", bpm: 84, chords: [[0, "maj"], [5, "maj"], [0, "maj"], [7, "maj"]], bass: "x..x.x..", lead: "...x..x.", wave: "triangle", offbeat: true, drums: ["....k...", "..s...s."] },
  { name: "valse", bpm: 150, chords: [[0, "maj"], [7, "maj"], [5, "maj"], [0, "maj"]], bass: "x.....", lead: "x.x.x.", wave: "sine", drums: ["k.....", "..h.h."] },
  { name: "espion", bpm: 112, chords: [[0, "min"], [1, "maj"], [0, "min"], [11, "min"]], bass: "x.xx..x.", lead: "..x.x..x", wave: "sawtooth", drums: ["k...k...", "h.hhh.hh"] },
  { name: "tropical", bpm: 110, chords: [[0, "maj"], [5, "maj"], [7, "maj"], [5, "maj"]], bass: "x..x..x.", lead: "x.xx.xx.", wave: "sine", bell: true, drums: ["k...k...", "x.hx.hx."] },
  { name: "horloge", bpm: 120, chords: [[0, "min"], [5, "min"], [7, "min"], [0, "min"]], bass: "x...x...", lead: "x.x...x.", wave: "triangle", bell: true, drums: ["........", "t.T.t.T."] },
  { name: "cirque", bpm: 144, chords: [[0, "maj"], [0, "maj"], [7, "maj"], [7, "maj"]], bass: "x...x...", lead: "xxxxx.x.", wave: "square", offbeat: true, drums: ["k...k...", "..h...h."] },
];

const SCALES = { maj: [0, 2, 4, 7, 9, 12, 14], min: [0, 3, 5, 7, 10, 12, 15] };
const TRIADS = { maj: [0, 4, 7], min: [0, 3, 7] };
const LAST_SECONDS = 5;

let context = null;
let current = null;
let noise = null;
let lastStyle = null;

const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Browsers only let sound through after a tap or a click on the page.
export async function unlockJingle() {
  context ??= new (window.AudioContext ?? window.webkitAudioContext)();
  if (context.state !== "running") await context.resume().catch(() => {});
  return context.state === "running";
}

export function jingleReady() {
  return context?.state === "running";
}

// Two bars out of four are the same phrase, so that the tune can be hummed.
function compose() {
  const style = pick(STYLES.filter((s) => s.name !== lastStyle));
  lastStyle = style.name;
  const phrase = () => {
    let step = Math.floor(Math.random() * 5);
    return [...style.lead].map((c) => {
      if (c !== "x") return null;
      step = Math.max(0, Math.min(6, step + pick([-2, -1, -1, 0, 1, 1, 2])));
      return step;
    });
  };
  const [a, b, c] = [phrase(), phrase(), phrase()];
  return { style, root: 57 + Math.floor(Math.random() * 8), bpm: style.bpm * (0.94 + Math.random() * 0.12), bars: [a, b, a, c] };
}

function note(out, wave, midi, at, length, volume) {
  const osc = context.createOscillator();
  const env = context.createGain();
  osc.type = wave;
  osc.frequency.value = frequency(midi);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(env).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.03);
}

function drum(out, kind, at) {
  if (kind === "k") {
    const osc = context.createOscillator();
    const env = context.createGain();
    osc.frequency.setValueAtTime(130, at);
    osc.frequency.exponentialRampToValueAtTime(45, at + 0.12);
    env.gain.setValueAtTime(0.5, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
    osc.connect(env).connect(out);
    osc.start(at);
    osc.stop(at + 0.2);
    return;
  }
  if (kind === "t" || kind === "T") {
    note(out, "square", kind === "t" ? 96 : 91, at, 0.04, 0.09);
    return;
  }
  if (!noise) {
    noise = context.createBuffer(1, context.sampleRate * 0.2, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const env = context.createGain();
  const length = kind === "s" ? 0.14 : 0.05;
  src.buffer = noise;
  filter.type = "highpass";
  filter.frequency.value = kind === "s" ? 1500 : 7000;
  env.gain.setValueAtTime(kind === "s" ? 0.2 : 0.1, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  src.connect(filter).connect(env).connect(out);
  src.start(at);
  src.stop(at + length);
}

function playStep(tune, out, index, at, length) {
  const { style, root, bars } = tune;
  const size = style.lead.length;
  const bar = Math.floor(index / size) % 4;
  const step = index % size;
  const [shift, quality] = style.chords[bar];
  const chord = root + (shift > 6 ? shift - 12 : shift);
  if (style.bass[step] === "x") note(out, "triangle", chord - 24 + (style.octaves && step % 4 === 2 ? 12 : 0), at, length * 1.6, 0.42);
  if (style.offbeat ? step % 4 === 2 : step === 0) {
    for (const interval of TRIADS[quality]) note(out, "triangle", chord + interval, at, style.offbeat ? length * 0.9 : length * 5, 0.07);
  }
  const degree = bars[bar][step];
  if (degree !== null) {
    const loud = style.wave === "square" || style.wave === "sawtooth" ? 0.07 : 0.2;
    const pitch = chord + 12 + SCALES[quality][degree];
    note(out, style.wave, pitch, at, style.bell ? 0.6 : length * 1.5, loud);
    if (style.bell) note(out, "sine", pitch + 19, at, 0.25, 0.04);
  }
  for (const line of style.drums) if (line[step] !== ".") drum(out, line[step] === "x" ? "h" : line[step], at);
}

export function stopJingle() {
  if (!current) return;
  const { timer, out } = current;
  current = null;
  clearInterval(timer);
  const now = context.currentTime;
  out.gain.cancelScheduledValues(now);
  out.gain.setTargetAtTime(0, now, 0.05);
  setTimeout(() => out.disconnect(), 600);
}

// Plays until stopJingle() is called; a clock ticks over the last seconds.
export function startJingle(deadline) {
  stopJingle();
  if (!jingleReady()) return false;
  const tune = compose();
  const step = 30 / tune.bpm;
  const out = context.createGain();
  out.gain.setValueAtTime(0.0001, context.currentTime);
  out.gain.exponentialRampToValueAtTime(0.32, context.currentTime + 0.6);
  out.connect(context.destination);
  const start = context.currentTime + 0.08;
  const end = context.currentTime + Math.max(0, deadline - Date.now()) / 1000;
  let index = 0;
  let tick = LAST_SECONDS;
  const schedule = () => {
    const horizon = context.currentTime + 0.4;
    // A hidden tab slows timers down: skip what is already late.
    while (start + index * step < context.currentTime - 0.05) index += 1;
    for (; start + index * step < horizon; index++) {
      const at = start + (index + (index % 2 ? tune.style.swing ?? 0 : 0)) * step;
      if (at < end) playStep(tune, out, index, at, step);
    }
    for (; tick > 0 && end - tick < horizon; tick--) {
      if (end - tick > context.currentTime) note(out, "square", tick === 1 ? 88 : 81, end - tick, 0.08, 0.16);
    }
  };
  schedule();
  current = { out, timer: setInterval(schedule, 120), style: tune.style.name };
  return true;
}
