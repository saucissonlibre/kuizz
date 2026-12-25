const VERSIONS = [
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

function rawCodewords(version) {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    modules -= (25 * align - 10) * align - 55;
  }
  if (version >= 7) modules -= 36;
  return Math.floor(modules / 8);
}

function versionInfo(version) {
  const spec = VERSIONS[version];
  const totalCodewords = rawCodewords(version);
  return {
    ...spec,
    version,
    size: version * 4 + 17,
    totalCodewords,
    dataCodewords: totalCodewords - spec.ec * spec.blocks,
  };
}

function chooseVersion(length) {
  for (let version = 1; version < VERSIONS.length; version++) {
    const info = versionInfo(version);
    const countBits = version < 10 ? 8 : 16;
    if (4 + countBits + length * 8 <= info.dataCodewords * 8) return info;
  }
  throw new Error("Text is too long for a QR code");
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

function reedSolomonGenerator(degree) {
  let generator = [1];
  let root = 1;
  for (let i = 0; i < degree; i++) {
    const next = Array(generator.length + 1).fill(0);
    for (let j = 0; j < generator.length; j++) {
      next[j] ^= generator[j];
      next[j + 1] ^= gfMultiply(generator[j], root);
    }
    generator = next;
    root = gfMultiply(root, 2);
  }
  return generator;
}

function reedSolomonRemainder(data, generator) {
  const result = Array(generator.length - 1).fill(0);
  for (const value of data) {
    const factor = value ^ result[0];
    result.shift();
    result.push(0);
    for (let i = 0; i < result.length; i++) {
      result[i] ^= gfMultiply(generator[i + 1], factor);
    }
  }
  return result;
}

function encodeData(bytes, info) {
  const bits = [];
  const append = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  append(4, 4);
  append(bytes.length, info.version < 10 ? 8 : 16);
  for (const byte of bytes) append(byte, 8);
  const capacity = info.dataCodewords * 8;
  append(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (const bit of bits.slice(i, i + 8)) value = (value << 1) | bit;
    data.push(value);
  }
  for (let pad = 0; data.length < info.dataCodewords; pad++) {
    data.push(pad % 2 === 0 ? 0xec : 0x11);
  }
  return data;
}

function interleave(data, info) {
  const generator = reedSolomonGenerator(info.ec);
  const shortLength = Math.floor(info.dataCodewords / info.blocks);
  const longBlocks = info.dataCodewords % info.blocks;
  const blocks = [];
  let offset = 0;
  for (let i = 0; i < info.blocks; i++) {
    const length = shortLength + (i >= info.blocks - longBlocks ? 1 : 0);
    const blockData = data.slice(offset, offset + length);
    offset += length;
    blocks.push({ data: blockData, ec: reedSolomonRemainder(blockData, generator) });
  }
  const result = [];
  for (let i = 0; i <= shortLength; i++) {
    for (const block of blocks) {
      if (i < block.data.length) result.push(block.data[i]);
    }
  }
  for (let i = 0; i < info.ec; i++) {
    for (const block of blocks) result.push(block.ec[i]);
  }
  if (result.length !== info.totalCodewords) throw new Error("Invalid QR codeword count");
  return result;
}

function maskApplies(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return (x * y) % 2 + (x * y) % 3 === 0;
    case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
    case 7: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    default: throw new Error("Invalid QR mask");
  }
}

function penaltyScore(matrix) {
  const size = matrix.length;
  let score = 0;
  let dark = 0;
  const scoreLine = (line) => {
    let color = line[0];
    let run = 1;
    for (let i = 1; i <= line.length; i++) {
      if (i < line.length && line[i] === color) {
        run++;
      } else {
        if (run >= 5) score += run - 2;
        color = line[i];
        run = 1;
      }
    }
    for (let i = 0; i <= line.length - 11; i++) {
      const pattern = line.slice(i, i + 11).map(Number).join("");
      if (pattern === "00001011101" || pattern === "10111010000") score += 40;
    }
  };
  for (let y = 0; y < size; y++) {
    scoreLine(matrix[y]);
    scoreLine(matrix.map((row) => row[y]));
    for (let x = 0; x < size; x++) {
      if (matrix[y][x]) dark++;
      if (x + 1 < size && y + 1 < size) {
        const color = matrix[y][x];
        if (color === matrix[y][x + 1] && color === matrix[y + 1][x] && color === matrix[y + 1][x + 1]) score += 3;
      }
    }
  }
  score += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  return score;
}

function buildMatrix(codewords, info) {
  const { size } = info;
  const matrix = Array.from({ length: size }, () => Array(size).fill(false));
  const functional = Array.from({ length: size }, () => Array(size).fill(false));
  const setFunction = (x, y, dark) => {
    matrix[y][x] = dark;
    functional[y][x] = true;
  };
  const bit = (value, index) => Boolean((value >>> index) & 1);

  for (let i = 0; i < size; i++) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        setFunction(x, y, distance !== 2 && distance !== 4);
      }
    }
  }
  const lastAlign = info.align.length - 1;
  for (let i = 0; i < info.align.length; i++) {
    for (let j = 0; j < info.align.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === lastAlign) || (i === lastAlign && j === 0)) continue;
      const cx = info.align[i];
      const cy = info.align[j];
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  const drawFormat = (mask) => {
    const data = mask;
    let remainder = data;
    for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
    const bits = ((data << 10) | remainder) ^ 0x5412;
    for (let i = 0; i <= 5; i++) setFunction(8, i, bit(bits, i));
    setFunction(8, 7, bit(bits, 6));
    setFunction(8, 8, bit(bits, 7));
    setFunction(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) setFunction(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) setFunction(size - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) setFunction(8, size - 15 + i, bit(bits, i));
    setFunction(8, size - 8, true);
  };
  drawFormat(0);

  if (info.version >= 7) {
    let remainder = info.version;
    for (let i = 0; i < 12; i++) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
    const bits = (info.version << 12) | remainder;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunction(a, b, bit(bits, i));
      setFunction(b, a, bit(bits, i));
    }
  }

  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vertical : vertical;
        if (functional[y][x] || index >= codewords.length * 8) continue;
        matrix[y][x] = bit(codewords[index >>> 3], 7 - (index & 7));
        index++;
      }
    }
  }

  const applyMask = (mask) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!functional[y][x] && maskApplies(mask, x, y)) matrix[y][x] = !matrix[y][x];
      }
    }
  };
  let bestMask = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    applyMask(mask);
    drawFormat(mask);
    const score = penaltyScore(matrix);
    applyMask(mask);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
    }
  }
  applyMask(bestMask);
  drawFormat(bestMask);
  return matrix;
}

export function qrCodeMatrix(text) {
  const bytes = new TextEncoder().encode(String(text));
  const info = chooseVersion(bytes.length);
  const data = encodeData(bytes, info);
  return buildMatrix(interleave(data, info), info);
}
