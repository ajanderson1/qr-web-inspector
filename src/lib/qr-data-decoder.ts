/**
 * QR data bitstream decoder with bit-level position tracking.
 *
 * Decodes the data portion of a QR codeword stream into characters,
 * tracking the exact bit range each decoded symbol occupies so that
 * hover-highlighting can map grid modules back to decoded characters.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ALPHANUMERIC_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type QRDataMode = 'numeric' | 'alphanumeric' | 'byte' | 'kanji' | 'eci';

export type CodewordInfo =
  | {
      readonly kind: 'character';
      decodedChars: string;
      charPosition: number;
      mode: QRDataMode;
      startBit: number;
      endBit: number;
      bitSize: number;
      rawValue: number;
      index: number;
    }
  | {
      readonly kind: 'overhead';
      label: string;
      description: string;
      startBit: number;
      endBit: number;
      bitSize: number;
      rawValue: number;
      index: number;
    }
  | {
      readonly kind: 'ecc';
      blockIndex: number;
      positionInBlock: number;
      startBit: number;
      endBit: number;
      bitSize: number;
      rawValue: number;
      index: number;
    }
  | {
      readonly kind: 'padding';
      expectedValue: number;
      startBit: number;
      endBit: number;
      bitSize: number;
      rawValue: number;
      index: number;
    };

export interface QRDataResult {
  codewordInfos: CodewordInfo[];
  decodedText: string;
}

// ---------------------------------------------------------------------------
// Character count indicator bit lengths
// ---------------------------------------------------------------------------

/**
 * Returns the number of bits used for the character count indicator
 * given a mode and QR version.
 */
function charCountBits(mode: QRDataMode, version: number): number {
  if (version <= 9) {
    switch (mode) {
      case 'numeric':        return 10;
      case 'alphanumeric':   return 9;
      case 'byte':           return 8;
      case 'kanji':          return 8;
      default:               return 8;
    }
  } else if (version <= 26) {
    switch (mode) {
      case 'numeric':        return 12;
      case 'alphanumeric':   return 11;
      case 'byte':           return 16;
      case 'kanji':          return 10;
      default:               return 16;
    }
  } else {
    switch (mode) {
      case 'numeric':        return 14;
      case 'alphanumeric':   return 13;
      case 'byte':           return 16;
      case 'kanji':          return 12;
      default:               return 16;
    }
  }
}

// ---------------------------------------------------------------------------
// QRBitStream
// ---------------------------------------------------------------------------

/**
 * A bitstream reader over a flat boolean array derived from QR codeword bytes.
 * Tracks an absolute bit offset so callers can record exactly which bits
 * correspond to each decoded symbol.
 */
export class QRBitStream {
  private readonly bits: boolean[];
  private _offset: number = 0;

  constructor(codewordValues: number[]) {
    this.bits = [];
    for (const byte of codewordValues) {
      for (let i = 7; i >= 0; i--) {
        this.bits.push(((byte >> i) & 1) === 1);
      }
    }
  }

  /** Current absolute bit offset. */
  get offset(): number {
    return this._offset;
  }

  /** Total number of bits in the stream. */
  get length(): number {
    return this.bits.length;
  }

  /** Number of bits remaining. */
  get remaining(): number {
    return this.bits.length - this._offset;
  }

  /**
   * Read `count` bits as an unsigned integer (MSB first).
   * Returns the value and advances the offset.
   */
  read(count: number): number {
    if (count === 0) return 0;
    if (this._offset + count > this.bits.length) {
      throw new Error(
        `BitStream overrun: tried to read ${count} bits at offset ${this._offset}, ` +
        `but only ${this.bits.length - this._offset} bits remain`,
      );
    }
    let value = 0;
    for (let i = 0; i < count; i++) {
      value = (value << 1) | (this.bits[this._offset + i] ? 1 : 0);
    }
    this._offset += count;
    return value;
  }

  /**
   * Peek at the next `count` bits without advancing the offset.
   */
  peek(count: number): number {
    const saved = this._offset;
    const value = this.read(count);
    this._offset = saved;
    return value;
  }
}

// ---------------------------------------------------------------------------
// Main decoder
// ---------------------------------------------------------------------------

/**
 * Decode the data bitstream of a QR code into characters with full
 * bit-range tracking for each decoded unit.
 *
 * @param codewordValues  Array of data codeword byte values (no ECC).
 * @param version         QR version (1-40).
 * @param totalDataCodewords  Number of data codewords (to know where data ends
 *                            and ECC/padding begins).
 */
export function decodeQRData(
  codewordValues: number[],
  version: number,
  totalDataCodewords: number,
): QRDataResult {
  const stream = new QRBitStream(codewordValues);
  const totalDataBits = totalDataCodewords * 8;
  const infos: CodewordInfo[] = [];
  let decodedText = '';
  let charPos = 0;
  let idx = 0;

  while (stream.offset < totalDataBits && stream.remaining >= 4) {
    // --- Mode indicator (4 bits) ---
    const modeStart = stream.offset;
    const modeValue = stream.read(4);

    if (modeValue === 0b0000) {
      // Terminator
      infos.push({
        kind: 'overhead',
        label: 'Terminator',
        description: 'End of data marker (0000)',
        startBit: modeStart,
        endBit: modeStart + 4,
        bitSize: 4,
        rawValue: 0,
        index: idx++,
      });
      break;
    }

    const mode = modeFromIndicator(modeValue);
    if (mode === null) {
      // Unknown mode — emit overhead and stop
      infos.push({
        kind: 'overhead',
        label: `Unknown mode (${modeValue.toString(2).padStart(4, '0')})`,
        description: `Unrecognised mode indicator: ${modeValue}`,
        startBit: modeStart,
        endBit: modeStart + 4,
        bitSize: 4,
        rawValue: modeValue,
        index: idx++,
      });
      break;
    }

    // Mode indicator overhead entry
    infos.push({
      kind: 'overhead',
      label: `Mode: ${mode}`,
      description: `Mode indicator for ${mode} mode`,
      startBit: modeStart,
      endBit: modeStart + 4,
      bitSize: 4,
      rawValue: modeValue,
      index: idx++,
    });

    // --- Kanji / ECI stubs ---
    if (mode === 'kanji') {
      const ccBits = charCountBits('kanji', version);
      if (stream.remaining < ccBits) break;
      const ccStart = stream.offset;
      const charCount = stream.read(ccBits);
      infos.push({
        kind: 'overhead',
        label: 'Unsupported mode: Kanji',
        description: `Kanji char count = ${charCount} (${ccBits} bits). Skipping ${charCount * 13} data bits.`,
        startBit: ccStart,
        endBit: ccStart + ccBits,
        bitSize: ccBits,
        rawValue: charCount,
        index: idx++,
      });
      // Skip the data bits
      const skipBits = Math.min(charCount * 13, stream.remaining, totalDataBits - stream.offset);
      if (skipBits > 0) {
        const skipStart = stream.offset;
        stream.read(skipBits);
        infos.push({
          kind: 'overhead',
          label: 'Unsupported mode: Kanji',
          description: `Skipped ${skipBits} Kanji data bits`,
          startBit: skipStart,
          endBit: skipStart + skipBits,
          bitSize: skipBits,
          rawValue: 0,
          index: idx++,
        });
      }
      continue;
    }

    if (mode === 'eci') {
      // ECI mode: read ECI designator (variable length)
      const eciStart = stream.offset;
      if (stream.remaining < 8) break;
      const firstByte = stream.peek(8);
      let eciBits: number;
      if ((firstByte & 0x80) === 0) {
        eciBits = 8;
      } else if ((firstByte & 0xC0) === 0x80) {
        eciBits = 16;
      } else {
        eciBits = 24;
      }
      if (stream.remaining < eciBits) break;
      const eciValue = stream.read(eciBits);
      infos.push({
        kind: 'overhead',
        label: 'ECI',
        description: `ECI designator = ${eciValue} (${eciBits} bits)`,
        startBit: eciStart,
        endBit: eciStart + eciBits,
        bitSize: eciBits,
        rawValue: eciValue,
        index: idx++,
      });
      continue;
    }

    // --- Character count ---
    const ccBits = charCountBits(mode, version);
    if (stream.remaining < ccBits) break;
    const ccStart = stream.offset;
    const charCount = stream.read(ccBits);

    infos.push({
      kind: 'overhead',
      label: `Count: ${charCount}`,
      description: `Character count for ${mode} mode (${ccBits} bits)`,
      startBit: ccStart,
      endBit: ccStart + ccBits,
      bitSize: ccBits,
      rawValue: charCount,
      index: idx++,
    });

    // --- Decode data segments ---
    if (mode === 'numeric') {
      let remaining = charCount;
      while (remaining >= 3) {
        if (stream.remaining < 10 || stream.offset + 10 > totalDataBits) break;
        const start = stream.offset;
        const value = stream.read(10);
        const chars = value.toString().padStart(3, '0');
        decodedText += chars;
        infos.push({
          kind: 'character',
          decodedChars: chars,
          charPosition: charPos,
          mode: 'numeric',
          startBit: start,
          endBit: start + 10,
          bitSize: 10,
          rawValue: value,
          index: idx++,
        });
        charPos += 3;
        remaining -= 3;
      }
      if (remaining === 2) {
        if (stream.remaining < 7 || stream.offset + 7 > totalDataBits) continue;
        const start = stream.offset;
        const value = stream.read(7);
        const chars = value.toString().padStart(2, '0');
        decodedText += chars;
        infos.push({
          kind: 'character',
          decodedChars: chars,
          charPosition: charPos,
          mode: 'numeric',
          startBit: start,
          endBit: start + 7,
          bitSize: 7,
          rawValue: value,
          index: idx++,
        });
        charPos += 2;
      } else if (remaining === 1) {
        if (stream.remaining < 4 || stream.offset + 4 > totalDataBits) continue;
        const start = stream.offset;
        const value = stream.read(4);
        const chars = value.toString();
        decodedText += chars;
        infos.push({
          kind: 'character',
          decodedChars: chars,
          charPosition: charPos,
          mode: 'numeric',
          startBit: start,
          endBit: start + 4,
          bitSize: 4,
          rawValue: value,
          index: idx++,
        });
        charPos += 1;
      }
    } else if (mode === 'alphanumeric') {
      let remaining = charCount;
      while (remaining >= 2) {
        if (stream.remaining < 11 || stream.offset + 11 > totalDataBits) break;
        const start = stream.offset;
        const value = stream.read(11);
        const c1 = ALPHANUMERIC_CHARS[Math.floor(value / 45)];
        const c2 = ALPHANUMERIC_CHARS[value % 45];
        const chars = (c1 ?? '?') + (c2 ?? '?');
        decodedText += chars;
        infos.push({
          kind: 'character',
          decodedChars: chars,
          charPosition: charPos,
          mode: 'alphanumeric',
          startBit: start,
          endBit: start + 11,
          bitSize: 11,
          rawValue: value,
          index: idx++,
        });
        charPos += 2;
        remaining -= 2;
      }
      if (remaining === 1) {
        if (stream.remaining < 6 || stream.offset + 6 > totalDataBits) continue;
        const start = stream.offset;
        const value = stream.read(6);
        const c = ALPHANUMERIC_CHARS[value] ?? '?';
        decodedText += c;
        infos.push({
          kind: 'character',
          decodedChars: c,
          charPosition: charPos,
          mode: 'alphanumeric',
          startBit: start,
          endBit: start + 6,
          bitSize: 6,
          rawValue: value,
          index: idx++,
        });
        charPos += 1;
      }
    } else if (mode === 'byte') {
      for (let i = 0; i < charCount; i++) {
        if (stream.remaining < 8 || stream.offset + 8 > totalDataBits) break;
        const start = stream.offset;
        const value = stream.read(8);
        const ch = String.fromCharCode(value);
        decodedText += ch;
        infos.push({
          kind: 'character',
          decodedChars: ch,
          charPosition: charPos,
          mode: 'byte',
          startBit: start,
          endBit: start + 8,
          bitSize: 8,
          rawValue: value,
          index: idx++,
        });
        charPos += 1;
      }
    }
  }

  // --- Remaining data bits become padding ---
  if (stream.offset < totalDataBits) {
    const paddingAlternation = [0xEC, 0x11];
    let paddingIdx = 0;

    // If there are remaining bits that don't form a full byte, treat as padding
    const bitsToAlign = (8 - (stream.offset % 8)) % 8;
    if (bitsToAlign > 0 && stream.offset + bitsToAlign <= totalDataBits) {
      const start = stream.offset;
      const value = stream.read(bitsToAlign);
      infos.push({
        kind: 'padding',
        expectedValue: 0,
        startBit: start,
        endBit: start + bitsToAlign,
        bitSize: bitsToAlign,
        rawValue: value,
        index: idx++,
      });
    }

    // Full padding bytes
    while (stream.offset + 8 <= totalDataBits) {
      const start = stream.offset;
      const value = stream.read(8);
      infos.push({
        kind: 'padding',
        expectedValue: paddingAlternation[paddingIdx % 2],
        startBit: start,
        endBit: start + 8,
        bitSize: 8,
        rawValue: value,
        index: idx++,
      });
      paddingIdx++;
    }

    // Any trailing bits
    if (stream.offset < totalDataBits) {
      const trailingBits = totalDataBits - stream.offset;
      const start = stream.offset;
      const value = stream.read(trailingBits);
      infos.push({
        kind: 'padding',
        expectedValue: 0,
        startBit: start,
        endBit: start + trailingBits,
        bitSize: trailingBits,
        rawValue: value,
        index: idx++,
      });
    }
  }

  // --- ECC codewords (everything after totalDataCodewords) ---
  const eccStartBit = totalDataCodewords * 8;
  const totalBits = codewordValues.length * 8;
  const eccBytes = codewordValues.length - totalDataCodewords;

  for (let i = 0; i < eccBytes; i++) {
    const start = eccStartBit + i * 8;
    const end = Math.min(start + 8, totalBits);
    infos.push({
      kind: 'ecc',
      blockIndex: 0,
      positionInBlock: i,
      startBit: start,
      endBit: end,
      bitSize: end - start,
      rawValue: codewordValues[totalDataCodewords + i],
      index: idx++,
    });
  }

  return { codewordInfos: infos, decodedText };
}

// ---------------------------------------------------------------------------
// Lookup helpers
// ---------------------------------------------------------------------------

/**
 * Find the decoded symbol (CodewordInfo) that contains the given bit index.
 * Returns `undefined` if no symbol spans that bit.
 */
export function findSymbolAtBit(
  bitIndex: number,
  codewordInfos: CodewordInfo[],
): CodewordInfo | undefined {
  return codewordInfos.find(
    (info) => bitIndex >= info.startBit && bitIndex < info.endBit,
  );
}

/**
 * Given a bit range [startBit, endBit) and the ordered list of data-bit
 * module positions, return the grid coordinates for those bits.
 */
export function getModulesForBitRange(
  startBit: number,
  endBit: number,
  dataBitPositions: readonly (readonly [number, number])[],
): [number, number][] {
  const modules: [number, number][] = [];
  for (let i = startBit; i < endBit && i < dataBitPositions.length; i++) {
    const pos = dataBitPositions[i];
    modules.push([pos[0], pos[1]]);
  }
  return modules;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/**
 * Format a numeric value as a hex string with leading zeros appropriate
 * for the given bit width.
 */
export function formatHex(value: number, bits: number): string {
  const nibbles = Math.ceil(bits / 4);
  return '0x' + (value >>> 0).toString(16).toUpperCase().padStart(nibbles, '0');
}

/**
 * Format a numeric value as a binary string with leading zeros appropriate
 * for the given bit width.
 */
export function formatBinary(value: number, bits: number): string {
  return (value >>> 0).toString(2).padStart(bits, '0');
}

/**
 * Produce a human-readable description of a CodewordInfo entry.
 */
export function describeCodeword(info: CodewordInfo): string {
  switch (info.kind) {
    case 'character':
      return (
        `${info.mode} char "${info.decodedChars}" ` +
        `(${formatHex(info.rawValue, info.bitSize)}, bits ${info.startBit}-${info.endBit - 1})`
      );
    case 'overhead':
      return `${info.label}: ${info.description} (bits ${info.startBit}-${info.endBit - 1})`;
    case 'ecc':
      return (
        `ECC byte #${info.positionInBlock} ` +
        `(${formatHex(info.rawValue, 8)}, bits ${info.startBit}-${info.endBit - 1})`
      );
    case 'padding':
      return (
        `Padding ${formatHex(info.rawValue, info.bitSize)} ` +
        `(expected ${formatHex(info.expectedValue, 8)}, bits ${info.startBit}-${info.endBit - 1})`
      );
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function modeFromIndicator(value: number): QRDataMode | null {
  switch (value) {
    case 0b0001: return 'numeric';
    case 0b0010: return 'alphanumeric';
    case 0b0100: return 'byte';
    case 0b1000: return 'kanji';
    case 0b0111: return 'eci';
    default:     return null;
  }
}
