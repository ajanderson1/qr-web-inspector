/**
 * Tests for qr-data-decoder: bitstream decoding with bit-level position tracking.
 */

import {
  QRBitStream,
  decodeQRData,
  findSymbolAtBit,
  formatHex,
  formatBinary,
  describeCodeword,
  getModulesForBitRange,
} from './qr-data-decoder.ts';

// ---------------------------------------------------------------------------
// Helper: build codeword bytes from a binary string
// ---------------------------------------------------------------------------

function binaryToBytes(bin: string): number[] {
  // Strip spaces for readability
  const clean = bin.replace(/\s/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 8) {
    const chunk = clean.slice(i, i + 8).padEnd(8, '0');
    bytes.push(parseInt(chunk, 2));
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// QRBitStream
// ---------------------------------------------------------------------------

describe('QRBitStream', () => {
  it('reads bits correctly from byte values', () => {
    const stream = new QRBitStream([0b10110001]);
    expect(stream.length).toBe(8);
    expect(stream.read(4)).toBe(0b1011);
    expect(stream.read(4)).toBe(0b0001);
    expect(stream.remaining).toBe(0);
  });

  it('reads across byte boundaries', () => {
    const stream = new QRBitStream([0xFF, 0x00]);
    expect(stream.read(12)).toBe(0xFF0 >> 0); // 1111 1111 0000 = 4080
    expect(stream.remaining).toBe(4);
  });

  it('peek does not advance offset', () => {
    const stream = new QRBitStream([0xAB]);
    const peeked = stream.peek(4);
    expect(peeked).toBe(0xA);
    expect(stream.offset).toBe(0);
    expect(stream.read(4)).toBe(0xA);
    expect(stream.offset).toBe(4);
  });

  it('throws on overrun', () => {
    const stream = new QRBitStream([0x00]);
    expect(() => stream.read(9)).toThrow(/overrun/i);
  });
});

// ---------------------------------------------------------------------------
// Byte mode decoding
// ---------------------------------------------------------------------------

describe('decodeQRData - byte mode', () => {
  it('decodes a simple ASCII string in byte mode', () => {
    // Byte mode: indicator 0100, count (8 bits for V1-9), then 8 bits per char
    // Encode "Hi" -> 0x48, 0x69
    // Mode: 0100, Count: 00000010 (2 chars), Data: 01001000 01101001
    // Then terminator: 0000
    const bits = '0100' + '00000010' + '01001000' + '01101001' + '0000';
    const bytes = binaryToBytes(bits);
    // totalDataCodewords covers all our data bytes
    const totalDataCodewords = bytes.length;

    const result = decodeQRData(bytes, 1, totalDataCodewords);
    expect(result.decodedText).toBe('Hi');

    // Should have: mode overhead, count overhead, 'H' char, 'i' char, terminator
    const chars = result.codewordInfos.filter(i => i.kind === 'character');
    expect(chars).toHaveLength(2);
    expect(chars[0].kind === 'character' && chars[0].decodedChars).toBe('H');
    expect(chars[1].kind === 'character' && chars[1].decodedChars).toBe('i');

    // Verify bit positions are contiguous
    expect(chars[0].kind === 'character' && chars[0].startBit).toBe(12); // after 4 mode + 8 count
    expect(chars[0].kind === 'character' && chars[0].endBit).toBe(20);
    expect(chars[1].kind === 'character' && chars[1].startBit).toBe(20);
    expect(chars[1].kind === 'character' && chars[1].endBit).toBe(28);
  });

  it('tracks mode and count overhead entries', () => {
    const bits = '0100' + '00000001' + '01000001' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    expect(result.decodedText).toBe('A');

    const overheads = result.codewordInfos.filter(i => i.kind === 'overhead');
    expect(overheads.length).toBeGreaterThanOrEqual(2);

    // First overhead is the mode indicator
    expect(overheads[0].kind === 'overhead' && overheads[0].label).toContain('byte');
    // Second overhead is the character count
    expect(overheads[1].kind === 'overhead' && overheads[1].label).toContain('1');
  });

  it('uses 16-bit char count for version 10+', () => {
    // V10: byte mode count is 16 bits
    // Encode "X" (0x58)
    const bits = '0100' + '0000000000000001' + '01011000' + '0000';
    const bytes = binaryToBytes(bits);
    const result = decodeQRData(bytes, 10, bytes.length);
    expect(result.decodedText).toBe('X');
  });
});

// ---------------------------------------------------------------------------
// Numeric mode decoding
// ---------------------------------------------------------------------------

describe('decodeQRData - numeric mode', () => {
  it('decodes 3-digit groups (10 bits each)', () => {
    // Numeric mode: 0001, count (10 bits for V1-9)
    // "123" -> value 123 in 10 bits = 0001111011
    const bits = '0001' + '0000000011' + '0001111011' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    expect(result.decodedText).toBe('123');

    const chars = result.codewordInfos.filter(i => i.kind === 'character');
    expect(chars).toHaveLength(1);
    expect(chars[0].kind === 'character' && chars[0].decodedChars).toBe('123');
    expect(chars[0].bitSize).toBe(10);
  });

  it('decodes a 2-digit remainder (7 bits)', () => {
    // "12345" = 3-digit group "123" (10 bits) + 2-digit group "45" (7 bits)
    // 123 = 0001111011, 45 = 0101101
    const bits = '0001' + '0000000101' + '0001111011' + '0101101' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    expect(result.decodedText).toBe('12345');

    const chars = result.codewordInfos.filter(i => i.kind === 'character');
    expect(chars).toHaveLength(2);
    expect(chars[0].kind === 'character' && chars[0].decodedChars).toBe('123');
    expect(chars[1].kind === 'character' && chars[1].decodedChars).toBe('45');
    expect(chars[1].bitSize).toBe(7);
  });

  it('decodes a single-digit remainder (4 bits)', () => {
    // "1234" = "123" (10 bits) + "4" (4 bits)
    // 123 = 0001111011, 4 = 0100
    const bits = '0001' + '0000000100' + '0001111011' + '0100' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    expect(result.decodedText).toBe('1234');

    const chars = result.codewordInfos.filter(i => i.kind === 'character');
    expect(chars).toHaveLength(2);
    expect(chars[1].kind === 'character' && chars[1].decodedChars).toBe('4');
    expect(chars[1].bitSize).toBe(4);
  });

  it('zero-pads groups smaller than 3 digits', () => {
    // "007" -> value 7 in 10 bits
    const bits = '0001' + '0000000011' + '0000000111' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    expect(result.decodedText).toBe('007');
  });
});

// ---------------------------------------------------------------------------
// Alphanumeric mode decoding
// ---------------------------------------------------------------------------

describe('decodeQRData - alphanumeric mode', () => {
  it('decodes a pair of alphanumeric characters (11 bits)', () => {
    // Alphanumeric mode: 0010, count (9 bits for V1-9)
    // "AC" -> A=10, C=12 -> 10*45+12 = 462 -> 00111001110 (11 bits)
    const bits = '0010' + '000000010' + '00111001110' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    expect(result.decodedText).toBe('AC');

    const chars = result.codewordInfos.filter(i => i.kind === 'character');
    expect(chars).toHaveLength(1);
    expect(chars[0].kind === 'character' && chars[0].decodedChars).toBe('AC');
    expect(chars[0].bitSize).toBe(11);
  });

  it('decodes a single trailing alphanumeric character (6 bits)', () => {
    // "ACB" -> pair "AC" (11 bits) + single "B" (6 bits)
    // A=10, C=12 -> 462 -> 00111001110
    // B=11 -> 001011 (6 bits)
    const bits = '0010' + '000000011' + '00111001110' + '001011' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    expect(result.decodedText).toBe('ACB');

    const chars = result.codewordInfos.filter(i => i.kind === 'character');
    expect(chars).toHaveLength(2);
    expect(chars[1].kind === 'character' && chars[1].decodedChars).toBe('B');
    expect(chars[1].bitSize).toBe(6);
  });

  it('decodes digit characters in alphanumeric mode', () => {
    // "01" -> 0=0, 1=1 -> 0*45+1 = 1 -> 00000000001 (11 bits)
    const bits = '0010' + '000000010' + '00000000001' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    expect(result.decodedText).toBe('01');
  });
});

// ---------------------------------------------------------------------------
// formatHex and formatBinary
// ---------------------------------------------------------------------------

describe('formatHex', () => {
  it('formats small values with correct padding', () => {
    expect(formatHex(0, 8)).toBe('0x00');
    expect(formatHex(255, 8)).toBe('0xFF');
    expect(formatHex(15, 4)).toBe('0xF');
    expect(formatHex(1, 4)).toBe('0x1');
  });

  it('handles multi-byte values', () => {
    expect(formatHex(0x1234, 16)).toBe('0x1234');
    expect(formatHex(0xABCD, 16)).toBe('0xABCD');
  });

  it('pads based on bit width', () => {
    expect(formatHex(1, 8)).toBe('0x01');
    expect(formatHex(1, 12)).toBe('0x001');
  });
});

describe('formatBinary', () => {
  it('formats values with correct padding', () => {
    expect(formatBinary(0, 4)).toBe('0000');
    expect(formatBinary(5, 4)).toBe('0101');
    expect(formatBinary(255, 8)).toBe('11111111');
  });

  it('pads to specified bit width', () => {
    expect(formatBinary(1, 8)).toBe('00000001');
    expect(formatBinary(1, 4)).toBe('0001');
    expect(formatBinary(0b1010, 8)).toBe('00001010');
  });
});

// ---------------------------------------------------------------------------
// findSymbolAtBit
// ---------------------------------------------------------------------------

describe('findSymbolAtBit', () => {
  it('finds the correct symbol for a given bit index', () => {
    // Build a simple byte-mode decode to get real CodewordInfos
    const bits = '0100' + '00000010' + '01000001' + '01000010' + '0000';
    const bytes = binaryToBytes(bits);
    const result = decodeQRData(bytes, 1, bytes.length);

    // Bit 12 should be in the first character ('A', bits 12-19)
    const sym = findSymbolAtBit(12, result.codewordInfos);
    expect(sym).toBeDefined();
    expect(sym!.kind).toBe('character');
    if (sym!.kind === 'character') {
      expect(sym!.decodedChars).toBe('A');
    }

    // Bit 20 should be in the second character ('B', bits 20-27)
    const sym2 = findSymbolAtBit(20, result.codewordInfos);
    expect(sym2).toBeDefined();
    if (sym2!.kind === 'character') {
      expect(sym2!.decodedChars).toBe('B');
    }

    // Bit 0 should be in the mode indicator overhead
    const sym3 = findSymbolAtBit(0, result.codewordInfos);
    expect(sym3).toBeDefined();
    expect(sym3!.kind).toBe('overhead');
  });

  it('returns undefined for a bit outside all ranges', () => {
    const result = decodeQRData([0x40, 0x14, 0x10], 1, 3);
    const sym = findSymbolAtBit(9999, result.codewordInfos);
    expect(sym).toBeUndefined();
  });

  it('handles endBit as exclusive boundary', () => {
    const bits = '0100' + '00000001' + '01000001' + '0000';
    const bytes = binaryToBytes(bits);
    const result = decodeQRData(bytes, 1, bytes.length);

    // The character 'A' spans bits 12-19 (endBit=20 exclusive)
    const atEnd = findSymbolAtBit(20, result.codewordInfos);
    // Bit 20 should NOT be in the character, it should be in the next entry
    if (atEnd) {
      expect(atEnd.startBit).toBe(20);
    }
  });
});

// ---------------------------------------------------------------------------
// getModulesForBitRange
// ---------------------------------------------------------------------------

describe('getModulesForBitRange', () => {
  it('returns correct module positions for a bit range', () => {
    const positions: [number, number][] = [
      [0, 0], [0, 1], [0, 2], [0, 3],
      [1, 0], [1, 1], [1, 2], [1, 3],
    ];
    const modules = getModulesForBitRange(2, 5, positions);
    expect(modules).toEqual([[0, 2], [0, 3], [1, 0]]);
  });

  it('clamps to available positions', () => {
    const positions: [number, number][] = [[0, 0], [0, 1]];
    const modules = getModulesForBitRange(0, 10, positions);
    expect(modules).toEqual([[0, 0], [0, 1]]);
  });
});

// ---------------------------------------------------------------------------
// describeCodeword
// ---------------------------------------------------------------------------

describe('describeCodeword', () => {
  it('describes a character codeword', () => {
    const bits = '0100' + '00000001' + '01000001' + '0000';
    const bytes = binaryToBytes(bits);
    const result = decodeQRData(bytes, 1, bytes.length);

    const charInfo = result.codewordInfos.find(i => i.kind === 'character');
    expect(charInfo).toBeDefined();

    const desc = describeCodeword(charInfo!);
    expect(desc).toContain('byte');
    expect(desc).toContain('"A"');
    expect(desc).toContain('0x');
  });

  it('describes an ECC codeword', () => {
    // Create data with ECC by setting totalDataCodewords < total bytes
    const bytes = [0x40, 0x14, 0x10, 0xAB];
    const result = decodeQRData(bytes, 1, 3); // 3 data, 1 ECC

    const eccInfo = result.codewordInfos.find(i => i.kind === 'ecc');
    expect(eccInfo).toBeDefined();

    const desc = describeCodeword(eccInfo!);
    expect(desc).toContain('ECC');
    expect(desc).toContain('0xAB');
  });
});

// ---------------------------------------------------------------------------
// Terminator and padding
// ---------------------------------------------------------------------------

describe('decodeQRData - terminator and padding', () => {
  it('emits a terminator overhead entry', () => {
    const bits = '0100' + '00000001' + '01000001' + '0000';
    const bytes = binaryToBytes(bits);

    const result = decodeQRData(bytes, 1, bytes.length);
    const terminator = result.codewordInfos.find(
      i => i.kind === 'overhead' && 'label' in i && i.label === 'Terminator',
    );
    expect(terminator).toBeDefined();
  });

  it('emits padding entries after the terminator', () => {
    // Build a stream with extra bytes after terminator that become padding
    const bits = '0100' + '00000001' + '01000001' + '0000';
    const bytes = binaryToBytes(bits);
    // Add explicit padding bytes
    bytes.push(0xEC, 0x11);
    const totalDataCodewords = bytes.length;

    const result = decodeQRData(bytes, 1, totalDataCodewords);
    const paddings = result.codewordInfos.filter(i => i.kind === 'padding');
    expect(paddings.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// ECC entries
// ---------------------------------------------------------------------------

describe('decodeQRData - ECC entries', () => {
  it('marks bytes after totalDataCodewords as ECC', () => {
    const bytes = [0x40, 0x14, 0x10, 0xDE, 0xAD];
    const result = decodeQRData(bytes, 1, 3);

    const eccEntries = result.codewordInfos.filter(i => i.kind === 'ecc');
    expect(eccEntries).toHaveLength(2);
    expect(eccEntries[0].rawValue).toBe(0xDE);
    expect(eccEntries[1].rawValue).toBe(0xAD);
  });
});
