/**
 * HAKOMILK - Atmospheric Sound Engine
 * Generates an ethereal sub-zero polar wind & crystalline chime ambient soundscape
 * Built purely with Web Audio API (Zero external assets required, immediate playback)
 */

(function () {
  'use strict';

  let audioCtx = null;
  let isPlaying = false;
  let masterGain = null;
  let windFilter = null;
  let chimeTimer = null;

  function initAudioContext() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContext();

      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(0, audioCtx.currentTime);
      masterGain.connect(audioCtx.destination);
    }
  }

  // Generate continuous glacial wind ambience
  function startGlacialWind() {
    const bufferSize = audioCtx.sampleRate * 2;
    const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const output = noiseBuffer.getChannelData(0);

    // Pink / Brown noise synthesis
    let lastOut = 0.0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 3.5;
    }

    const whiteNoise = audioCtx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;
    whiteNoise.loop = true;

    // Resonant bandpass filter to sound like mountain gale
    windFilter = audioCtx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(260, audioCtx.currentTime);
    windFilter.Q.setValueAtTime(3.0, audioCtx.currentTime);

    // Wind subtle modulation
    const lfo = audioCtx.createOscillator();
    lfo.frequency.setValueAtTime(0.12, audioCtx.currentTime);
    const lfoGain = audioCtx.createGain();
    lfoGain.gain.setValueAtTime(140, audioCtx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(windFilter.frequency);
    lfo.start();

    const windGain = audioCtx.createGain();
    windGain.gain.setValueAtTime(0.2, audioCtx.currentTime);

    whiteNoise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);

    whiteNoise.start();
  }

  // Play delicate harmonic crystal chime at intervals
  function triggerCrystalChime() {
    if (!isPlaying || !audioCtx) return;

    // Pentatonic ethereal notes: F#4, A#4, C#5, D#5, F#5
    const notes = [369.99, 466.16, 554.37, 622.25, 739.99, 932.33];
    const freq = notes[Math.floor(Math.random() * notes.length)];

    const osc = audioCtx.createOscillator();
    const chimeGain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);

    const now = audioCtx.currentTime;
    chimeGain.gain.setValueAtTime(0, now);
    chimeGain.gain.linearRampToValueAtTime(0.045, now + 0.8);
    chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + 4.5);

    osc.connect(chimeGain);
    chimeGain.connect(masterGain);

    osc.start(now);
    osc.stop(now + 4.6);

    // Schedule next chime between 3.5s and 7s
    const nextInterval = Math.random() * 3500 + 3500;
    chimeTimer = setTimeout(triggerCrystalChime, nextInterval);
  }

  function toggleAudio() {
    initAudioContext();

    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    const toggleBtn = document.getElementById('audio-toggle-btn');

    if (!isPlaying) {
      isPlaying = true;
      startGlacialWind();
      triggerCrystalChime();

      // Fade In
      masterGain.gain.setValueAtTime(0, audioCtx.currentTime);
      masterGain.gain.linearRampToValueAtTime(0.4, audioCtx.currentTime + 2.5);

      if (toggleBtn) {
        toggleBtn.classList.add('playing');
        const textSpan = toggleBtn.querySelector('.audio-status-text');
        if (textSpan) textSpan.textContent = 'SOUND: ON';
      }
    } else {
      isPlaying = false;
      clearTimeout(chimeTimer);

      // Fade Out
      masterGain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 1.2);

      if (toggleBtn) {
        toggleBtn.classList.remove('playing');
        const textSpan = toggleBtn.querySelector('.audio-status-text');
        if (textSpan) textSpan.textContent = 'SOUND: OFF';
      }
    }
  }

  window.HakoAudio = {
    toggle: toggleAudio,
    isPlaying: function () {
      return isPlaying;
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    const toggleBtn = document.getElementById('audio-toggle-btn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', toggleAudio);
    }
  });
})();
