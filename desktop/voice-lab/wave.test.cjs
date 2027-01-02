'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./wave.js');
const { packWave } = globalThis;

test('writes a little-endian mono PCM header with correct chunk lengths', () => {
  const bytes = packWave(new Float32Array([0, 0.5, -0.5]), 44100);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes.length, 50);
  assert.equal(Buffer.from(bytes.subarray(0, 4)).toString(), 'RIFF');
  assert.equal(view.getUint32(4, true), bytes.length - 8);
  assert.equal(Buffer.from(bytes.subarray(8, 16)).toString(), 'WAVEfmt ');
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint32(28, true), 88200);
  assert.equal(view.getUint16(32, true), 2);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(Buffer.from(bytes.subarray(36, 40)).toString(), 'data');
  assert.equal(view.getUint32(40, true), 6);
  assert.deepEqual(Array.from(bytes.subarray(44)), [0, 0, 255, 63, 0, 192]);
});

test('clips out-of-range samples and makes NaN silent', () => {
  const samples = new Float32Array([-Infinity, -2, -1, 0, 1, 2, Infinity, NaN]);
  const bytes = packWave(samples, 48000);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.deepEqual(Array.from(samples, (_, i) => view.getInt16(44 + i * 2, true)),
    [-32768, -32768, -32768, 0, 32767, 32767, 32767, 0]);
  assert.deepEqual(Array.from(bytes.subarray(44, 46)), [0, 128]);
  assert.deepEqual(Array.from(bytes.subarray(52, 54)), [255, 127]);
});

test('encodes an empty buffer as a valid header', () => {
  const bytes = packWave(new Float32Array(0), 8000);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(bytes.length, 44);
  assert.equal(view.getUint32(4, true), 36);
  assert.equal(view.getUint32(40, true), 0);
});
