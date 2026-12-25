import test from "node:test";
import assert from "node:assert/strict";
import { qrCodeMatrix } from "../lib/qr.js";

const SPECS = [
  null,
  { ec: 10, blocks: 1, align: [] },
  { ec: 16, blocks: 1, align: [6, 18] },
  { ec: 26, blocks: 1, align: [6, 22] },
  { ec: 18, blocks: 2, align: [6, 26] },
  { ec: 24, blocks: 2, align: [6, 30] },
  { ec: 16, blocks: 4, align: [6, 34] },
  { ec: 18, blocks: 4, align: [6, 22, 38] },
  { ec: 22, blocks: 4, align: [6, 24, 42] },
  { ec: 22, blocks: 5, align: [6, 26, 46] },
  { ec: 26, blocks: 5, align: [6, 28, 50] },
];
const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

function rawCodewords(version) {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    modules -= (25 * align - 10) * align - 55;
  }
  if (version >= 7) modules -= 36;
  return Math.floor(modules / 8);
}

function gfMultiply(x, y) {
  let result = 0;
  for (let i = 0; i < 8; i++) {
    if (y & 1) result ^= x;
    y >>>= 1;
    x = (x << 1) ^ ((x & 0x80) ? 0x11d : 0);
  }
  return result & 0xff;
}

function formatBits(mask) {
  let remainder = mask;
  for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  return ((mask << 10) | remainder) ^ 0x5412;
}

function formatCoordinates(size) {
  const first = [];
  for (let i = 0; i <= 5; i++) first.push([8, i]);
  first.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i < 15; i++) first.push([14 - i, 8]);
  const second = [];
  for (let i = 0; i < 8; i++) second.push([size - 1 - i, 8]);
  for (let i = 8; i < 15; i++) second.push([8, size - 15 + i]);
  return { first, second };
}

function readFormat(matrix) {
  const size = matrix.length;
  const coordinates = formatCoordinates(size);
  const read = (coords) => coords.reduce((value, [x, y], i) => value | (Number(matrix[y][x]) << i), 0);
  const first = read(coordinates.first);
  assert.equal(read(coordinates.second), first);
  const mask = MASKS.findIndex((_, index) => formatBits(index) === first);
  assert.notEqual(mask, -1);
  return mask;
}

function functionalMap(version) {
  const spec = SPECS[version];
  const size = version * 4 + 17;
  const map = Array.from({ length: size }, () => Array(size).fill(false));
  const mark = (x, y) => {
    if (x >= 0 && x < size && y >= 0 && y < size) map[y][x] = true;
  };
  for (let i = 0; i < size; i++) {
    mark(6, i);
    mark(i, 6);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) mark(cx + dx, cy + dy);
    }
  }
  const last = spec.align.length - 1;
  for (let i = 0; i < spec.align.length; i++) {
    for (let j = 0; j < spec.align.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) mark(spec.align[i] + dx, spec.align[j] + dy);
      }
    }
  }
  const coordinates = formatCoordinates(size);
  for (const [x, y] of [...coordinates.first, ...coordinates.second, [8, size - 8]]) mark(x, y);
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      mark(a, b);
      mark(b, a);
    }
  }
  return map;
}

function readCodewords(matrix, version, mask) {
  const size = matrix.length;
  const functional = functionalMap(version);
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vertical : vertical;
        if (functional[y][x]) continue;
        bits.push(Number(matrix[y][x]) ^ Number(MASKS[mask](x, y)));
      }
    }
  }
  const codewords = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let value = 0;
    for (const bit of bits.slice(i, i + 8)) value = (value << 1) | bit;
    codewords.push(value);
  }
  return codewords;
}

function readBlocks(codewords, version) {
  const spec = SPECS[version];
  const total = rawCodewords(version);
  const dataTotal = total - spec.ec * spec.blocks;
  const shortLength = Math.floor(dataTotal / spec.blocks);
  const longBlocks = dataTotal % spec.blocks;
  const lengths = Array.from({ length: spec.blocks }, (_, i) => shortLength + (i >= spec.blocks - longBlocks ? 1 : 0));
  const blocks = lengths.map((length) => ({ data: [], ec: [], length }));
  let cursor = 0;
  for (let i = 0; i <= shortLength; i++) {
    for (const block of blocks) {
      if (i < block.length) block.data.push(codewords[cursor++]);
    }
  }
  for (let i = 0; i < spec.ec; i++) {
    for (const block of blocks) block.ec.push(codewords[cursor++]);
  }
  assert.equal(cursor, total);
  assert.equal(codewords.length, total);
  return blocks;
}

function decode(matrix, text) {
  const version = (matrix.length - 17) / 4;
  const mask = readFormat(matrix);
  const codewords = readCodewords(matrix, version, mask);
  const blocks = readBlocks(codewords, version);
  let root = 1;
  for (let i = 0; i < SPECS[version].ec; i++) {
    for (const block of blocks) {
      let syndrome = 0;
      for (const value of [...block.data, ...block.ec]) syndrome = gfMultiply(syndrome, root) ^ value;
      assert.equal(syndrome, 0);
    }
    root = gfMultiply(root, 2);
  }
  const bits = blocks.flatMap((block) => block.data).flatMap((value) => (
    Array.from({ length: 8 }, (_, i) => (value >>> (7 - i)) & 1)
  ));
  let offset = 0;
  const read = (length) => {
    let value = 0;
    for (const bit of bits.slice(offset, offset + length)) value = (value << 1) | bit;
    offset += length;
    return value;
  };
  assert.equal(read(4), 4);
  const length = read(version < 10 ? 8 : 16);
  const bytes = Array.from({ length }, () => read(8));
  assert.equal(new TextDecoder().decode(Uint8Array.from(bytes)), text);
}

test("QR codes round-trip at every version capacity through version 10", () => {
  for (const length of [1, 14, 15, 26, 27, 42, 43, 62, 63, 84, 85, 106, 107, 122, 123, 152, 153, 180, 181, 213]) {
    const text = "a".repeat(length);
    decode(qrCodeMatrix(text), text);
  }
});

test("a party join URL round-trips with valid finder and timing patterns", () => {
  const url = "https://kuizz.example/play?code=ABC123";
  const matrix = qrCodeMatrix(url);
  decode(matrix, url);
  assert.equal(matrix.length, 29);
  const finder = [
    "1111111",
    "1000001",
    "1011101",
    "1011101",
    "1011101",
    "1000001",
    "1111111",
  ];
  assert.deepEqual(matrix.slice(0, 7).map((row) => row.slice(0, 7).map(Number).join("")), finder);
  for (let x = 8; x <= 20; x++) assert.equal(matrix[6][x], x % 2 === 0);
  assert.equal(matrix[matrix.length - 8][8], true);
});

test("QR generation is deterministic and rejects oversized values", () => {
  const url = "http://localhost:3000/play?code=ABC123";
  assert.deepEqual(qrCodeMatrix(url), qrCodeMatrix(url));
  assert.throws(() => qrCodeMatrix("a".repeat(214)), /too long/);
});
