import test from 'node:test';
import assert from 'node:assert/strict';
import {
  downsampleFloat32,
  encodePcm16Wav,
  isEndCall,
  parseSpokenConfirmation,
} from './voiceAdapter';

test('encodePcm16Wav generates valid 16kHz single-channel 16-bit PCM RIFF WAVE header', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1.0, -1.0]);
  const wav = encodePcm16Wav(samples, 16000);
  const view = new DataView(wav);

  // RIFF / WAVE markers
  assert.equal(String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)), 'RIFF');
  assert.equal(String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11)), 'WAVE');
  // Audio format = 1 (PCM), channels = 1 (mono), sampleRate = 16000, bitsPerSample = 16
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(34, true), 16);
  // Data chunk size = 5 samples * 2 bytes = 10
  assert.equal(view.getUint32(40, true), 10);
  assert.equal(wav.byteLength, 54);
});

test('downsampleFloat32 reduces 48kHz samples by 3x to 16kHz', () => {
  const input = new Float32Array(480);
  input.fill(0.25);
  const out = downsampleFloat32(input, 48000, 16000);
  assert.equal(out.length, 160);
  assert.ok(Math.abs(out[0] - 0.25) < 0.001);
});

test('parseSpokenConfirmation recognizes Hindi, Hinglish, and English approve/reject commands', () => {
  assert.equal(parseSpokenConfirmation('Haan bhej do'), 'approve');
  assert.equal(parseSpokenConfirmation('Yes confirm and submit'), 'approve');
  assert.equal(parseSpokenConfirmation('हाँ भेज दो'), 'approve');
  assert.equal(parseSpokenConfirmation('Nahi ruko, jagah badalna hai'), 'reject');
  assert.equal(parseSpokenConfirmation('No wait edit details'), 'reject');
  assert.equal(parseSpokenConfirmation('hmm maybe later'), 'unknown');
});

test('isEndCall matches English, Hinglish, and Devanagari hang-up commands and ignores normal civic complaints', () => {
  const positiveCases = [
    'end call',
    'Please end the call now.',
    'hang up',
    'stop call',
    'Bye!',
    'call band karo',
    'call end kar do',
    'call kaat do',
    'band karo',
    'bas itna hi',
    'एंड कॉल',
    'एंड द कॉल',
    'कॉल बंद करो',
    'कॉल काट दो',
    'बंद करो।',
    'बस इतना ही',
  ];
  for (const phrase of positiveCases) {
    assert.equal(isEndCall(phrase), true, `Expected isEndCall("${phrase}") to be true`);
  }

  const negativeCases = [
    '',
    'भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है',
    'सुबह से बिजली का ट्रांसफार्मर खराब हो गया है',
    'स्ट्रीटलाइट एक हफ्ते से बंद है',
    'Sardarpura Jodhpur mein pothole hai',
    'Switch to dark mode',
  ];
  for (const phrase of negativeCases) {
    assert.equal(isEndCall(phrase), false, `Expected isEndCall("${phrase}") to be false`);
  }
});
