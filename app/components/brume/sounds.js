"use client";

// Sound effects made on the fly, without any file. Silent until the page has
// been touched once, as browsers require.
import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "kuizz-brume-sound";
let context = null;
let noise = null;
let enabled = true;

function tone(wave, from, to, at, length, volume) {
  const t = context.currentTime + at;
  const osc = context.createOscillator();
  const env = context.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(volume, t + Math.min(0.02, length / 4));
  env.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(env).connect(context.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

function hiss(type, frequency, at, length, volume) {
  if (!noise) {
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = context.currentTime + at;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const env = context.createGain();
  source.buffer = noise;
  filter.type = type;
  filter.frequency.value = frequency;
  env.gain.setValueAtTime(volume, t);
  env.gain.exponentialRampToValueAtTime(0.0001, t + length);
  source.connect(filter).connect(env).connect(context.destination);
  source.start(t, Math.random() * 0.5, length);
}

const SOUNDS = {
  horn() {
    tone("sawtooth", 98, 92, 0, 1.6, 0.12);
    tone("sine", 65, 62, 0, 1.8, 0.25);
  },
  dice() {
    for (const at of [0, 0.09, 0.2, 0.29, 0.43, 0.58, 0.8, 1.05]) {
      hiss("bandpass", 1500 + Math.random() * 1500, at, 0.05, 0.5);
      tone("triangle", 420 + Math.random() * 200, 180, at, 0.05, 0.12);
    }
  },
  steps(count) {
    for (let i = 0; i < count; i++) tone("triangle", i % 2 ? 250 : 300, 110, i * 0.28, 0.09, 0.25);
  },
  turn() {
    tone("sine", 659, 659, 0, 0.5, 0.2);
    tone("sine", 988, 988, 0.14, 0.8, 0.18);
  },
  ask() {
    [294, 349, 440].forEach((f, i) => tone("triangle", f, f, i * 0.13, 0.3, 0.2));
  },
  knock() {
    for (const at of [0, 0.17, 0.34]) tone("sine", 190, 80, at, 0.12, 0.5);
  },
  card() {
    hiss("highpass", 2500, 0, 0.12, 0.3);
    tone("sine", 780, 1180, 0.08, 0.18, 0.12);
  },
  nobody() {
    tone("sawtooth", 147, 147, 0, 0.5, 0.08);
    tone("sawtooth", 139, 139, 0.45, 1.3, 0.1);
    tone("sine", 70, 60, 0.45, 1.5, 0.3);
  },
  thunder() {
    hiss("highpass", 1800, 0, 0.15, 0.5);
    hiss("lowpass", 240, 0.08, 1.9, 1);
  },
  wrong() {
    tone("square", 220, 180, 0, 0.3, 0.09);
    tone("square", 165, 90, 0.32, 0.9, 0.1);
  },
  win() {
    [392, 523, 659, 784].forEach((f, i) => tone("triangle", f, f, i * 0.14, i === 3 ? 1.4 : 0.25, 0.22));
    [523, 659].forEach((f) => tone("sine", f, f, 0.42, 1.5, 0.12));
  },
};

export function play(name, value) {
  if (enabled && context?.state === "running") SOUNDS[name](value);
}

export function useSound() {
  const [on, setOn] = useState(true);
  const [ready, setReady] = useState(false);
  const unlock = async () => {
    try {
      context ??= new (window.AudioContext ?? window.webkitAudioContext)();
      if (context.state !== "running") await context.resume();
      setReady(context.state === "running");
    } catch {}
  };
  useEffect(() => {
    try {
      enabled = localStorage.getItem(STORAGE_KEY) !== "off";
    } catch {}
    setOn(enabled);
    if (navigator.userActivation?.hasBeenActive) unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
  const toggle = () => {
    // Switched on but still blocked by the browser: the first press unlocks it.
    enabled = !(on && ready);
    setOn(enabled);
    unlock();
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
    } catch {}
  };
  return { on: on && ready, toggle };
}

// Calls `effect` when `value` changes, but not for what was there on arrival.
export function useChange(value, effect) {
  const last = useRef(value);
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    if (value !== undefined && value !== null) effect();
  }, [value]);
}
