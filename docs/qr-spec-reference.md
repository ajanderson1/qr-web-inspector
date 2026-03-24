# QR Code Specification Reference

Implementation-ready reference for QR module classification and visualization.
Derived from ISO/IEC 18004, Nayuki's QR Code generator, and Thonky's QR tutorial.

---

## 1. QR Code Dimensions

Each QR version has a fixed module count per side:

```
size = 4 * version + 17
```

Version 1 = 21x21, Version 2 = 25x25, ..., Version 40 = 177x177.

---

## 2. Functional Region Positions

### 2.1 Finder Patterns (7x7 + 1-module separator)

Three finder patterns at fixed corners. Each is a 7x7 concentric square (dark-light-dark).

**Module coordinates (inclusive):**

| Finder        | Pattern (7x7)           | Separator extends to     |
|---------------|-------------------------|--------------------------|
| Top-left      | rows 0-6, cols 0-6      | row 7 (cols 0-7), col 7 (rows 0-7) |
| Top-right     | rows 0-6, cols (size-7)-(size-1) | row 7 (cols (size-8)-(size-1)), col (size-8) (rows 0-7) |
| Bottom-left   | rows (size-7)-(size-1), cols 0-6 | row (size-8) (cols 0-7), col 7 (rows (size-8)-(size-1)) |

The 7x7 pattern itself (relative to its top-left corner at r,c):
```
Module is DARK if:
  - on the outer ring (row==0 || row==6 || col==0 || col==6)
  - on the center dot (row==3 && col==3)
  - the 3x3 center block (2<=row<=4 && 2<=col<=4)
Module is LIGHT if:
  - on the inner ring (row==1 || row==5 || col==1 || col==5) excluding corners
  - equivalently: max(abs(row-3), abs(col-3)) == 2
```

Separators are always LIGHT (white), 1 module wide, bordering the finder on its interior-facing sides.

### 2.2 Timing Patterns

Alternating dark/light modules on:
- **Row 6**: from column 8 to column (size - 9)
- **Column 6**: from row 8 to row (size - 9)

```typescript
// Module at (row, col) in timing pattern:
isDark = (row + col) % 2 === 0
// i.e., the pattern always starts dark at the edge of a finder
```

### 2.3 Alignment Patterns (5x5)

Not present in version 1. For version 2+, alignment patterns are centered at every combination of the version's coordinate list. **Exception**: skip any alignment pattern whose 5x5 area would overlap a finder pattern (the three corners).

**Alignment pattern (relative to center at r,c):**
```
5x5 area: rows (r-2) to (r+2), cols (c-2) to (c+2)
DARK: outer ring (distance 2 from center) and center dot
LIGHT: inner ring (distance 1 from center)
```

**Center coordinate table (ISO 18004 Annex E):**

```typescript
const ALIGNMENT_POSITIONS: Record<number, number[]> = {
  1:  [],
  2:  [6, 18],
  3:  [6, 22],
  4:  [6, 26],
  5:  [6, 30],
  6:  [6, 34],
  7:  [6, 22, 38],
  8:  [6, 24, 42],
  9:  [6, 26, 46],
  10: [6, 28, 50],
  11: [6, 30, 54],
  12: [6, 32, 58],
  13: [6, 34, 62],
  14: [6, 26, 46, 66],
  15: [6, 26, 48, 70],
  16: [6, 26, 50, 74],
  17: [6, 30, 54, 78],
  18: [6, 30, 56, 82],
  19: [6, 30, 58, 86],
  20: [6, 34, 62, 90],
  21: [6, 28, 50, 72, 94],
  22: [6, 26, 50, 74, 98],
  23: [6, 30, 54, 78, 102],
  24: [6, 28, 54, 80, 106],
  25: [6, 32, 58, 84, 110],
  26: [6, 30, 58, 86, 114],
  27: [6, 34, 62, 90, 118],
  28: [6, 26, 50, 74, 98, 122],
  29: [6, 30, 54, 78, 102, 126],
  30: [6, 26, 52, 78, 104, 130],
  31: [6, 30, 56, 82, 108, 134],
  32: [6, 34, 60, 86, 112, 138],
  33: [6, 30, 58, 86, 114, 142],
  34: [6, 34, 62, 90, 118, 146],
  35: [6, 30, 54, 78, 102, 126, 150],
  36: [6, 24, 50, 76, 102, 128, 154],
  37: [6, 28, 54, 80, 106, 132, 158],
  38: [6, 32, 58, 84, 110, 136, 162],
  39: [6, 26, 54, 82, 110, 138, 166],
  40: [6, 30, 58, 86, 114, 142, 170],
};
```

**Algorithmic alternative** (from Nayuki, produces same values):
```typescript
function getAlignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const size = version * 4 + 17;
  const numAlign = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
  const result: number[] = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step) {
    result.splice(1, 0, pos);
  }
  return result;
}
```

**Generating all alignment pattern centers (skipping finder overlaps):**
```typescript
function getAllAlignmentCenters(version: number): [number, number][] {
  const coords = ALIGNMENT_POSITIONS[version];
  if (!coords || coords.length === 0) return [];
  const size = version * 4 + 17;
  const centers: [number, number][] = [];
  for (const r of coords) {
    for (const c of coords) {
      // Skip if overlapping any finder pattern
      if (r <= 8 && c <= 8) continue;             // top-left finder
      if (r <= 8 && c >= size - 8) continue;       // top-right finder
      if (r >= size - 8 && c <= 8) continue;       // bottom-left finder
      centers.push([r, c]);
    }
  }
  return centers;
}
```

### 2.4 Dark Module

A single always-dark module at a fixed position:

```typescript
const darkModuleRow = 8;
const darkModuleCol = 4 * version + 9;  // equivalently: size - 8
// This is at position (8, size-8) -- adjacent to bottom-left finder separator
```

### 2.5 Format Information (15 bits, 2 copies)

**Copy 1** -- wraps around the top-left finder pattern:

Bits 0-7 placed along **row 8** (horizontal), bits 6-14 placed along **column 8** (vertical), with the timing pattern column skipped.

```typescript
// Copy 1: around top-left finder
// Horizontal portion (row 8, varying column):
//   bit 0 -> (8, 0)
//   bit 1 -> (8, 1)
//   bit 2 -> (8, 2)
//   bit 3 -> (8, 3)
//   bit 4 -> (8, 4)
//   bit 5 -> (8, 5)
//   bit 6 -> (8, 7)    -- column 6 skipped (timing pattern)
//   bit 7 -> (8, 8)
// Vertical portion (column 8, varying row):
//   bit 8  -> (7, 8)
//   bit 9  -> (5, 8)   -- row 6 skipped (timing pattern)
//   bit 10 -> (4, 8)
//   bit 11 -> (3, 8)
//   bit 12 -> (2, 8)
//   bit 13 -> (1, 8)
//   bit 14 -> (0, 8)

const FORMAT_INFO_COORDS_COPY1: [number, number][] = [
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [8, 7], [8, 8],  // bit 6-7: skip col 6
  [7, 8], [5, 8],  // bit 8-9: skip row 6
  [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
];
```

**Copy 2** -- split between bottom-left and top-right finders:

```typescript
// Copy 2: bottom-left (bits 0-7) and top-right (bits 8-14)
// Bottom-left: column 8, rows counting up from bottom
//   bit 0 -> (size-1, 8)
//   bit 1 -> (size-2, 8)
//   bit 2 -> (size-3, 8)
//   bit 3 -> (size-4, 8)
//   bit 4 -> (size-5, 8)
//   bit 5 -> (size-6, 8)
//   bit 6 -> (size-7, 8)
// Top-right: row 8, columns counting from right
//   bit 7  -> (8, size-8)   -- this is the always-dark module
//   bit 8  -> (8, size-7)
//   bit 9  -> (8, size-6)
//   bit 10 -> (8, size-5)
//   bit 11 -> (8, size-4)
//   bit 12 -> (8, size-3)
//   bit 13 -> (8, size-2)
//   bit 14 -> (8, size-1)

function getFormatInfoCoordsCopy2(size: number): [number, number][] {
  return [
    [size-1, 8], [size-2, 8], [size-3, 8], [size-4, 8],
    [size-5, 8], [size-6, 8], [size-7, 8],
    [8, size-8], [8, size-7], [8, size-6], [8, size-5],
    [8, size-4], [8, size-3], [8, size-2], [8, size-1],
  ];
}
```

**Note on Copy 2, bit 7**: The module at `(8, size-8)` is the "dark module" -- it is always dark and is part of format info copy 2 (corresponding to the MSB-minus-7 position). However, because the format string is XORed with 0x5412, this bit position ends up always being 1 (dark), which is why it's described as always-dark.

### 2.6 Version Information (18 bits, 2 copies) -- Versions 7+ only

Two 6x3 rectangular blocks of modules:

```typescript
// Only for version >= 7
// 18 bits indexed 0..17
// Each bit i maps to:
//   row = Math.floor(i / 3), col_offset = i % 3

// Copy 1: bottom-left, to the left of bottom-left finder
//   bit i -> (size - 11 + (i % 3), Math.floor(i / 3))
//   This is a 3-wide x 6-tall block at cols 0-5, rows (size-11) to (size-9)

// Copy 2: top-right, above top-right finder
//   bit i -> (Math.floor(i / 3), size - 11 + (i % 3))
//   This is a 6-wide x 3-tall block at rows 0-5, cols (size-11) to (size-9)

function getVersionInfoCoords(size: number): { copy1: [number, number][], copy2: [number, number][] } {
  const copy1: [number, number][] = [];
  const copy2: [number, number][] = [];
  for (let i = 0; i < 18; i++) {
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    copy1.push([a, b]);
    copy2.push([b, a]);
  }
  return { copy1, copy2 };
}
```

---

## 3. Format Information Decoding

### 3.1 Structure

```
15-bit format info = [EC level (2 bits)] [Mask pattern (3 bits)] [BCH ECC (10 bits)]
```

**EC level encoding:**
| Level | Bits | Numeric |
|-------|------|---------|
| L     | 01   | 1       |
| M     | 00   | 0       |
| Q     | 11   | 3       |
| H     | 10   | 2       |

**Mask pattern**: 3 bits, values 0-7 (binary 000 to 111).

### 3.2 BCH Generation

Generator polynomial: `x^10 + x^8 + x^5 + x^4 + x^2 + x + 1` = binary `10100110111`

```typescript
function generateFormatBits(ecLevel: number, maskPattern: number): number {
  // 5 data bits: 2 EC + 3 mask
  let data = (ecLevel << 3) | maskPattern;  // 5 bits

  // BCH(15,5) encoding
  let remainder = data;
  for (let i = 0; i < 10; i++) {
    remainder <<= 1;
    if (remainder & (1 << 14)) {
      remainder ^= 0b10100110111;  // generator polynomial
    }
  }
  const encoded = (data << 10) | remainder;

  // XOR with mask to avoid all-zero pattern
  return encoded ^ 0x5412;  // 0x5412 = 0b101010000010010
}
```

### 3.3 Decoding (reading from QR)

```typescript
function decodeFormatInfo(raw15bits: number): { ecLevel: number, maskPattern: number } {
  // XOR to undo the mask
  const unmasked = raw15bits ^ 0x5412;

  // The BCH code can correct up to 3 bit errors.
  // For simple implementation, compare against all 32 valid codewords:
  let bestFormat = -1;
  let bestDistance = 16;
  for (let ec = 0; ec < 4; ec++) {
    for (let mask = 0; mask < 8; mask++) {
      const candidate = generateFormatBits(ec, mask);
      const distance = popcount(raw15bits ^ candidate);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestFormat = (ec << 3) | mask;
      }
    }
  }
  return {
    ecLevel: bestFormat >> 3,
    maskPattern: bestFormat & 0x7,
  };
}
```

### 3.4 All 32 Format Information Strings (precomputed lookup)

```typescript
const FORMAT_INFO_STRINGS: Record<string, number> = {
  // key: "EC-Mask", value: 15-bit integer
  "L-0": 0b111011111000100,  "L-1": 0b111001011110011,
  "L-2": 0b111110110101010,  "L-3": 0b111100010011101,
  "L-4": 0b110011000101111,  "L-5": 0b110001100011000,
  "L-6": 0b110110001000001,  "L-7": 0b110100101110110,
  "M-0": 0b101010000010010,  "M-1": 0b101000100100101,
  "M-2": 0b101111001111100,  "M-3": 0b101101101001011,
  "M-4": 0b100010111111001,  "M-5": 0b100000011001110,
  "M-6": 0b100111110010111,  "M-7": 0b100101010100000,
  "Q-0": 0b011010101011111,  "Q-1": 0b011000001101000,
  "Q-2": 0b011111100110001,  "Q-3": 0b011101000000110,
  "Q-4": 0b010010010110100,  "Q-5": 0b010000110000011,
  "Q-6": 0b010111011011010,  "Q-7": 0b010101111101101,
  "H-0": 0b001011010001001,  "H-1": 0b001001110111110,
  "H-2": 0b001110011100111,  "H-3": 0b001100111010000,
  "H-4": 0b000011101100010,  "H-5": 0b000001001010101,
  "H-6": 0b000110100001100,  "H-7": 0b000100000111011,
};
```

---

## 4. Version Information Decoding (Versions 7-40)

### 4.1 Structure

```
18-bit version info = [Version number (6 bits)] [BCH ECC (12 bits)]
```

Generator polynomial: `x^12 + x^11 + x^10 + x^9 + x^8 + x^5 + x^2 + 1` = binary `1111100100101`

### 4.2 All Version Information Strings

```typescript
const VERSION_INFO_STRINGS: Record<number, number> = {
  7:  0b000111110010010100,
  8:  0b001000010110111100,
  9:  0b001001101010011001,
  10: 0b001010010011010011,
  11: 0b001011101111110110,
  12: 0b001100011101100010,
  13: 0b001101100001000111,
  14: 0b001110011000001101,
  15: 0b001111100100101000,
  16: 0b010000101101111000,
  17: 0b010001010001011101,
  18: 0b010010101000010111,
  19: 0b010011010100110010,
  20: 0b010100100110100110,
  21: 0b010101011010000011,
  22: 0b010110100011001001,
  23: 0b010111011111101100,
  24: 0b011000111011000100,
  25: 0b011001000111100001,
  26: 0b011010111110101011,
  27: 0b011011000010001110,
  28: 0b011100110000011010,
  29: 0b011101001100111111,
  30: 0b011110110101110101,
  31: 0b011111001001010000,
  32: 0b100000100111010101,
  33: 0b100001011011110000,
  34: 0b100010100010111010,
  35: 0b100011011110011111,
  36: 0b100100101100001011,
  37: 0b100101010000101110,
  38: 0b100110101001100100,
  39: 0b100111010101000001,
  40: 0b101000110001101001,
};
```

---

## 5. Mask Patterns

Eight mask patterns determine which data modules get inverted. The mask is applied only to data and ECC modules (never to function patterns, format info, or version info).

```typescript
type MaskFunction = (row: number, col: number) => boolean;

const MASK_PATTERNS: MaskFunction[] = [
  (r, c) => (r + c) % 2 === 0,                                          // 0
  (r, c) => r % 2 === 0,                                                // 1
  (r, c) => c % 3 === 0,                                                // 2
  (r, c) => (r + c) % 3 === 0,                                          // 3
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,         // 4
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,                       // 5
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,                 // 6
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,                 // 7
];
```

**To unmask**: XOR each data/ECC module value with the mask function result at that position. If `maskFn(row, col)` returns `true`, the module's displayed value is the inverse of the true data value.

```typescript
function unmask(modules: boolean[][], isFunction: boolean[][], maskPattern: number): void {
  const size = modules.length;
  const maskFn = MASK_PATTERNS[maskPattern];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!isFunction[row][col] && maskFn(row, col)) {
        modules[row][col] = !modules[row][col];
      }
    }
  }
}
```

---

## 6. Data Placement Algorithm (Serpentine Traversal)

Data bits are placed in a right-to-left, 2-column-wide zigzag pattern starting from the bottom-right corner.

### 6.1 Algorithm (from Nayuki)

```typescript
/**
 * Returns the ordered list of (row, col) coordinates for data module
 * placement, in the exact order that codeword bits map to modules.
 *
 * This is the serpentine traversal: 2-module-wide columns, right to left,
 * alternating upward and downward, skipping column 6 and all function
 * pattern modules.
 */
function getDataModuleOrder(size: number, isFunction: boolean[][]): [number, number][] {
  const result: [number, number][] = [];

  // right starts at the rightmost column and decreases by 2
  for (let right = size - 1; right >= 1; right -= 2) {
    // Skip the vertical timing pattern column
    if (right === 6) right = 5;

    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;  // right column first, then left
        // Determine direction: upward when (right+1) & 2 === 0
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;

        if (!isFunction[row][col]) {
          result.push([row, col]);
        }
      }
    }
  }
  return result;
}
```

### 6.2 How direction alternates

The expression `((right + 1) & 2) === 0` produces:
- `right = size-1` (e.g., 20 for V1): `(21 & 2) = 0` -> **upward**
- `right = size-3` (e.g., 18 for V1): `(19 & 2) = 2` -> **downward**
- `right = size-5` (e.g., 16 for V1): `(17 & 2) = 0` -> **upward**
- ...alternates with each 2-column step

### 6.3 Module-to-bit mapping

Within the traversal order, each position maps to a bit index:
```typescript
// dataModules = getDataModuleOrder(size, isFunction);
// For bit index i:
//   codeword index = Math.floor(i / 8)
//   bit position within codeword = 7 - (i % 8)  (MSB first)
//   the codeword is data[codewordIndex]
//   the bit value is (data[codewordIndex] >> (7 - (i % 8))) & 1
```

### 6.4 Placing codewords into modules

```typescript
function placeDataBits(
  modules: boolean[][],
  isFunction: boolean[][],
  codewords: number[],  // interleaved data + ECC codewords
  size: number
): void {
  let bitIndex = 0;
  const totalBits = codewords.length * 8;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;

    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;

        if (!isFunction[row][col] && bitIndex < totalBits) {
          const codewordIndex = bitIndex >>> 3;
          const bitPosition = 7 - (bitIndex & 7);
          modules[row][col] = ((codewords[codewordIndex] >>> bitPosition) & 1) === 1;
          bitIndex++;
        }
        // Remaining modules (remainder bits) stay false (light)
      }
    }
  }
}
```

---

## 7. Codeword Structure and Interleaving

### 7.1 Error Correction Block Table

For each version and EC level, the data is divided into blocks. Each block gets its own Reed-Solomon ECC calculation.

**Table columns**: Version-EC | Total Data Codewords | EC Codewords Per Block | Group 1: (blocks x data_cw) | Group 2: (blocks x data_cw)

```typescript
interface ECBlockInfo {
  totalDataCodewords: number;
  ecCodewordsPerBlock: number;
  group1Blocks: number;
  group1DataCw: number;
  group2Blocks: number;  // 0 if no group 2
  group2DataCw: number;  // 0 if no group 2
}

const EC_BLOCKS: Record<string, ECBlockInfo> = {
  // Version 1
  "1-L": { totalDataCodewords: 19,  ecCodewordsPerBlock: 7,  group1Blocks: 1, group1DataCw: 19,  group2Blocks: 0, group2DataCw: 0 },
  "1-M": { totalDataCodewords: 16,  ecCodewordsPerBlock: 10, group1Blocks: 1, group1DataCw: 16,  group2Blocks: 0, group2DataCw: 0 },
  "1-Q": { totalDataCodewords: 13,  ecCodewordsPerBlock: 13, group1Blocks: 1, group1DataCw: 13,  group2Blocks: 0, group2DataCw: 0 },
  "1-H": { totalDataCodewords: 9,   ecCodewordsPerBlock: 17, group1Blocks: 1, group1DataCw: 9,   group2Blocks: 0, group2DataCw: 0 },
  // Version 2
  "2-L": { totalDataCodewords: 34,  ecCodewordsPerBlock: 10, group1Blocks: 1, group1DataCw: 34,  group2Blocks: 0, group2DataCw: 0 },
  "2-M": { totalDataCodewords: 28,  ecCodewordsPerBlock: 16, group1Blocks: 1, group1DataCw: 28,  group2Blocks: 0, group2DataCw: 0 },
  "2-Q": { totalDataCodewords: 22,  ecCodewordsPerBlock: 22, group1Blocks: 1, group1DataCw: 22,  group2Blocks: 0, group2DataCw: 0 },
  "2-H": { totalDataCodewords: 16,  ecCodewordsPerBlock: 28, group1Blocks: 1, group1DataCw: 16,  group2Blocks: 0, group2DataCw: 0 },
  // Version 3
  "3-L": { totalDataCodewords: 55,  ecCodewordsPerBlock: 15, group1Blocks: 1, group1DataCw: 55,  group2Blocks: 0, group2DataCw: 0 },
  "3-M": { totalDataCodewords: 44,  ecCodewordsPerBlock: 26, group1Blocks: 1, group1DataCw: 44,  group2Blocks: 0, group2DataCw: 0 },
  "3-Q": { totalDataCodewords: 34,  ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 17,  group2Blocks: 0, group2DataCw: 0 },
  "3-H": { totalDataCodewords: 26,  ecCodewordsPerBlock: 22, group1Blocks: 2, group1DataCw: 13,  group2Blocks: 0, group2DataCw: 0 },
  // Version 4
  "4-L": { totalDataCodewords: 80,  ecCodewordsPerBlock: 20, group1Blocks: 1, group1DataCw: 80,  group2Blocks: 0, group2DataCw: 0 },
  "4-M": { totalDataCodewords: 64,  ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 32,  group2Blocks: 0, group2DataCw: 0 },
  "4-Q": { totalDataCodewords: 48,  ecCodewordsPerBlock: 26, group1Blocks: 2, group1DataCw: 24,  group2Blocks: 0, group2DataCw: 0 },
  "4-H": { totalDataCodewords: 36,  ecCodewordsPerBlock: 16, group1Blocks: 4, group1DataCw: 9,   group2Blocks: 0, group2DataCw: 0 },
  // Version 5
  "5-L": { totalDataCodewords: 108, ecCodewordsPerBlock: 26, group1Blocks: 1, group1DataCw: 108, group2Blocks: 0, group2DataCw: 0 },
  "5-M": { totalDataCodewords: 86,  ecCodewordsPerBlock: 24, group1Blocks: 2, group1DataCw: 43,  group2Blocks: 0, group2DataCw: 0 },
  "5-Q": { totalDataCodewords: 62,  ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 15,  group2Blocks: 2, group2DataCw: 16 },
  "5-H": { totalDataCodewords: 46,  ecCodewordsPerBlock: 22, group1Blocks: 2, group1DataCw: 11,  group2Blocks: 2, group2DataCw: 12 },
  // Version 6
  "6-L": { totalDataCodewords: 136, ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 68,  group2Blocks: 0, group2DataCw: 0 },
  "6-M": { totalDataCodewords: 108, ecCodewordsPerBlock: 16, group1Blocks: 4, group1DataCw: 27,  group2Blocks: 0, group2DataCw: 0 },
  "6-Q": { totalDataCodewords: 76,  ecCodewordsPerBlock: 24, group1Blocks: 4, group1DataCw: 19,  group2Blocks: 0, group2DataCw: 0 },
  "6-H": { totalDataCodewords: 60,  ecCodewordsPerBlock: 28, group1Blocks: 4, group1DataCw: 15,  group2Blocks: 0, group2DataCw: 0 },
  // Version 7
  "7-L": { totalDataCodewords: 156, ecCodewordsPerBlock: 20, group1Blocks: 2, group1DataCw: 78,  group2Blocks: 0, group2DataCw: 0 },
  "7-M": { totalDataCodewords: 124, ecCodewordsPerBlock: 18, group1Blocks: 4, group1DataCw: 31,  group2Blocks: 0, group2DataCw: 0 },
  "7-Q": { totalDataCodewords: 88,  ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 14,  group2Blocks: 4, group2DataCw: 15 },
  "7-H": { totalDataCodewords: 66,  ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 13,  group2Blocks: 1, group2DataCw: 14 },
  // Version 8
  "8-L": { totalDataCodewords: 194, ecCodewordsPerBlock: 24, group1Blocks: 2, group1DataCw: 97,  group2Blocks: 0, group2DataCw: 0 },
  "8-M": { totalDataCodewords: 154, ecCodewordsPerBlock: 22, group1Blocks: 2, group1DataCw: 38,  group2Blocks: 2, group2DataCw: 39 },
  "8-Q": { totalDataCodewords: 110, ecCodewordsPerBlock: 22, group1Blocks: 4, group1DataCw: 18,  group2Blocks: 2, group2DataCw: 19 },
  "8-H": { totalDataCodewords: 86,  ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 14,  group2Blocks: 2, group2DataCw: 15 },
  // Version 9
  "9-L": { totalDataCodewords: 232, ecCodewordsPerBlock: 30, group1Blocks: 2, group1DataCw: 116, group2Blocks: 0, group2DataCw: 0 },
  "9-M": { totalDataCodewords: 182, ecCodewordsPerBlock: 22, group1Blocks: 3, group1DataCw: 36,  group2Blocks: 2, group2DataCw: 37 },
  "9-Q": { totalDataCodewords: 132, ecCodewordsPerBlock: 20, group1Blocks: 4, group1DataCw: 16,  group2Blocks: 4, group2DataCw: 17 },
  "9-H": { totalDataCodewords: 100, ecCodewordsPerBlock: 24, group1Blocks: 4, group1DataCw: 12,  group2Blocks: 4, group2DataCw: 13 },
  // Version 10
  "10-L": { totalDataCodewords: 274, ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 68,  group2Blocks: 2, group2DataCw: 69 },
  "10-M": { totalDataCodewords: 216, ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 43,  group2Blocks: 1, group2DataCw: 44 },
  "10-Q": { totalDataCodewords: 154, ecCodewordsPerBlock: 24, group1Blocks: 6, group1DataCw: 19,  group2Blocks: 2, group2DataCw: 20 },
  "10-H": { totalDataCodewords: 122, ecCodewordsPerBlock: 28, group1Blocks: 6, group1DataCw: 15,  group2Blocks: 2, group2DataCw: 16 },
  // Version 11
  "11-L": { totalDataCodewords: 324, ecCodewordsPerBlock: 20, group1Blocks: 4, group1DataCw: 81,  group2Blocks: 0, group2DataCw: 0 },
  "11-M": { totalDataCodewords: 254, ecCodewordsPerBlock: 30, group1Blocks: 1, group1DataCw: 50,  group2Blocks: 4, group2DataCw: 51 },
  "11-Q": { totalDataCodewords: 180, ecCodewordsPerBlock: 28, group1Blocks: 4, group1DataCw: 22,  group2Blocks: 4, group2DataCw: 23 },
  "11-H": { totalDataCodewords: 140, ecCodewordsPerBlock: 24, group1Blocks: 3, group1DataCw: 12,  group2Blocks: 8, group2DataCw: 13 },
  // Version 12
  "12-L": { totalDataCodewords: 370, ecCodewordsPerBlock: 24, group1Blocks: 2, group1DataCw: 92,  group2Blocks: 2, group2DataCw: 93 },
  "12-M": { totalDataCodewords: 290, ecCodewordsPerBlock: 22, group1Blocks: 6, group1DataCw: 36,  group2Blocks: 2, group2DataCw: 37 },
  "12-Q": { totalDataCodewords: 206, ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 20,  group2Blocks: 6, group2DataCw: 21 },
  "12-H": { totalDataCodewords: 158, ecCodewordsPerBlock: 28, group1Blocks: 7, group1DataCw: 14,  group2Blocks: 4, group2DataCw: 15 },
  // Version 13
  "13-L": { totalDataCodewords: 428, ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 107, group2Blocks: 0, group2DataCw: 0 },
  "13-M": { totalDataCodewords: 334, ecCodewordsPerBlock: 22, group1Blocks: 8, group1DataCw: 37,  group2Blocks: 1, group2DataCw: 38 },
  "13-Q": { totalDataCodewords: 244, ecCodewordsPerBlock: 24, group1Blocks: 8, group1DataCw: 20,  group2Blocks: 4, group2DataCw: 21 },
  "13-H": { totalDataCodewords: 180, ecCodewordsPerBlock: 22, group1Blocks: 12, group1DataCw: 11, group2Blocks: 4, group2DataCw: 12 },
  // Version 14
  "14-L": { totalDataCodewords: 461, ecCodewordsPerBlock: 30, group1Blocks: 3, group1DataCw: 115, group2Blocks: 1, group2DataCw: 116 },
  "14-M": { totalDataCodewords: 365, ecCodewordsPerBlock: 24, group1Blocks: 4, group1DataCw: 40,  group2Blocks: 5, group2DataCw: 41 },
  "14-Q": { totalDataCodewords: 261, ecCodewordsPerBlock: 20, group1Blocks: 11, group1DataCw: 16, group2Blocks: 5, group2DataCw: 17 },
  "14-H": { totalDataCodewords: 197, ecCodewordsPerBlock: 24, group1Blocks: 11, group1DataCw: 12, group2Blocks: 5, group2DataCw: 13 },
  // Version 15
  "15-L": { totalDataCodewords: 523, ecCodewordsPerBlock: 22, group1Blocks: 5, group1DataCw: 87,  group2Blocks: 1, group2DataCw: 88 },
  "15-M": { totalDataCodewords: 415, ecCodewordsPerBlock: 24, group1Blocks: 5, group1DataCw: 41,  group2Blocks: 5, group2DataCw: 42 },
  "15-Q": { totalDataCodewords: 295, ecCodewordsPerBlock: 30, group1Blocks: 5, group1DataCw: 24,  group2Blocks: 7, group2DataCw: 25 },
  "15-H": { totalDataCodewords: 223, ecCodewordsPerBlock: 24, group1Blocks: 11, group1DataCw: 12, group2Blocks: 7, group2DataCw: 13 },
  // Version 16
  "16-L": { totalDataCodewords: 589, ecCodewordsPerBlock: 24, group1Blocks: 5, group1DataCw: 98,  group2Blocks: 1, group2DataCw: 99 },
  "16-M": { totalDataCodewords: 453, ecCodewordsPerBlock: 28, group1Blocks: 7, group1DataCw: 45,  group2Blocks: 3, group2DataCw: 46 },
  "16-Q": { totalDataCodewords: 325, ecCodewordsPerBlock: 24, group1Blocks: 15, group1DataCw: 19, group2Blocks: 2, group2DataCw: 20 },
  "16-H": { totalDataCodewords: 253, ecCodewordsPerBlock: 30, group1Blocks: 3, group1DataCw: 15,  group2Blocks: 13, group2DataCw: 16 },
  // Version 17
  "17-L": { totalDataCodewords: 647, ecCodewordsPerBlock: 28, group1Blocks: 1, group1DataCw: 107, group2Blocks: 5, group2DataCw: 108 },
  "17-M": { totalDataCodewords: 507, ecCodewordsPerBlock: 28, group1Blocks: 10, group1DataCw: 46, group2Blocks: 1, group2DataCw: 47 },
  "17-Q": { totalDataCodewords: 367, ecCodewordsPerBlock: 28, group1Blocks: 1, group1DataCw: 22,  group2Blocks: 15, group2DataCw: 23 },
  "17-H": { totalDataCodewords: 283, ecCodewordsPerBlock: 28, group1Blocks: 2, group1DataCw: 14,  group2Blocks: 17, group2DataCw: 15 },
  // Version 18
  "18-L": { totalDataCodewords: 721, ecCodewordsPerBlock: 30, group1Blocks: 5, group1DataCw: 120, group2Blocks: 1, group2DataCw: 121 },
  "18-M": { totalDataCodewords: 563, ecCodewordsPerBlock: 26, group1Blocks: 9, group1DataCw: 43,  group2Blocks: 4, group2DataCw: 44 },
  "18-Q": { totalDataCodewords: 397, ecCodewordsPerBlock: 28, group1Blocks: 17, group1DataCw: 22, group2Blocks: 1, group2DataCw: 23 },
  "18-H": { totalDataCodewords: 313, ecCodewordsPerBlock: 28, group1Blocks: 2, group1DataCw: 14,  group2Blocks: 19, group2DataCw: 15 },
  // Version 19
  "19-L": { totalDataCodewords: 795, ecCodewordsPerBlock: 28, group1Blocks: 3, group1DataCw: 113, group2Blocks: 4, group2DataCw: 114 },
  "19-M": { totalDataCodewords: 627, ecCodewordsPerBlock: 26, group1Blocks: 3, group1DataCw: 44,  group2Blocks: 11, group2DataCw: 45 },
  "19-Q": { totalDataCodewords: 445, ecCodewordsPerBlock: 26, group1Blocks: 17, group1DataCw: 21, group2Blocks: 4, group2DataCw: 22 },
  "19-H": { totalDataCodewords: 341, ecCodewordsPerBlock: 26, group1Blocks: 9, group1DataCw: 13,  group2Blocks: 16, group2DataCw: 14 },
  // Version 20
  "20-L": { totalDataCodewords: 861, ecCodewordsPerBlock: 28, group1Blocks: 3, group1DataCw: 107, group2Blocks: 5, group2DataCw: 108 },
  "20-M": { totalDataCodewords: 669, ecCodewordsPerBlock: 26, group1Blocks: 3, group1DataCw: 41,  group2Blocks: 13, group2DataCw: 42 },
  "20-Q": { totalDataCodewords: 485, ecCodewordsPerBlock: 30, group1Blocks: 15, group1DataCw: 24, group2Blocks: 5, group2DataCw: 25 },
  "20-H": { totalDataCodewords: 385, ecCodewordsPerBlock: 28, group1Blocks: 15, group1DataCw: 15, group2Blocks: 10, group2DataCw: 16 },
  // Version 21
  "21-L": { totalDataCodewords: 932, ecCodewordsPerBlock: 28, group1Blocks: 4, group1DataCw: 116, group2Blocks: 4, group2DataCw: 117 },
  "21-M": { totalDataCodewords: 714, ecCodewordsPerBlock: 26, group1Blocks: 17, group1DataCw: 42, group2Blocks: 0, group2DataCw: 0 },
  "21-Q": { totalDataCodewords: 512, ecCodewordsPerBlock: 28, group1Blocks: 17, group1DataCw: 22, group2Blocks: 6, group2DataCw: 23 },
  "21-H": { totalDataCodewords: 406, ecCodewordsPerBlock: 30, group1Blocks: 19, group1DataCw: 16, group2Blocks: 6, group2DataCw: 17 },
  // Version 22
  "22-L": { totalDataCodewords: 1006, ecCodewordsPerBlock: 28, group1Blocks: 2, group1DataCw: 111, group2Blocks: 7, group2DataCw: 112 },
  "22-M": { totalDataCodewords: 782,  ecCodewordsPerBlock: 28, group1Blocks: 17, group1DataCw: 46, group2Blocks: 0, group2DataCw: 0 },
  "22-Q": { totalDataCodewords: 568,  ecCodewordsPerBlock: 30, group1Blocks: 7, group1DataCw: 24,  group2Blocks: 16, group2DataCw: 25 },
  "22-H": { totalDataCodewords: 442,  ecCodewordsPerBlock: 24, group1Blocks: 34, group1DataCw: 13, group2Blocks: 0, group2DataCw: 0 },
  // Version 23
  "23-L": { totalDataCodewords: 1094, ecCodewordsPerBlock: 30, group1Blocks: 4, group1DataCw: 121, group2Blocks: 5, group2DataCw: 122 },
  "23-M": { totalDataCodewords: 860,  ecCodewordsPerBlock: 28, group1Blocks: 4, group1DataCw: 47,  group2Blocks: 14, group2DataCw: 48 },
  "23-Q": { totalDataCodewords: 614,  ecCodewordsPerBlock: 30, group1Blocks: 11, group1DataCw: 24, group2Blocks: 14, group2DataCw: 25 },
  "23-H": { totalDataCodewords: 464,  ecCodewordsPerBlock: 30, group1Blocks: 16, group1DataCw: 15, group2Blocks: 14, group2DataCw: 16 },
  // Version 24
  "24-L": { totalDataCodewords: 1174, ecCodewordsPerBlock: 30, group1Blocks: 6, group1DataCw: 117, group2Blocks: 4, group2DataCw: 118 },
  "24-M": { totalDataCodewords: 914,  ecCodewordsPerBlock: 28, group1Blocks: 6, group1DataCw: 45,  group2Blocks: 14, group2DataCw: 46 },
  "24-Q": { totalDataCodewords: 664,  ecCodewordsPerBlock: 30, group1Blocks: 11, group1DataCw: 24, group2Blocks: 16, group2DataCw: 25 },
  "24-H": { totalDataCodewords: 514,  ecCodewordsPerBlock: 30, group1Blocks: 30, group1DataCw: 16, group2Blocks: 2, group2DataCw: 17 },
  // Version 25
  "25-L": { totalDataCodewords: 1276, ecCodewordsPerBlock: 26, group1Blocks: 8, group1DataCw: 106, group2Blocks: 4, group2DataCw: 107 },
  "25-M": { totalDataCodewords: 1000, ecCodewordsPerBlock: 28, group1Blocks: 8, group1DataCw: 47,  group2Blocks: 13, group2DataCw: 48 },
  "25-Q": { totalDataCodewords: 718,  ecCodewordsPerBlock: 30, group1Blocks: 7, group1DataCw: 24,  group2Blocks: 22, group2DataCw: 25 },
  "25-H": { totalDataCodewords: 538,  ecCodewordsPerBlock: 30, group1Blocks: 22, group1DataCw: 15, group2Blocks: 13, group2DataCw: 16 },
  // Version 26
  "26-L": { totalDataCodewords: 1370, ecCodewordsPerBlock: 28, group1Blocks: 10, group1DataCw: 114, group2Blocks: 2, group2DataCw: 115 },
  "26-M": { totalDataCodewords: 1062, ecCodewordsPerBlock: 28, group1Blocks: 19, group1DataCw: 46, group2Blocks: 4, group2DataCw: 47 },
  "26-Q": { totalDataCodewords: 754,  ecCodewordsPerBlock: 28, group1Blocks: 28, group1DataCw: 22, group2Blocks: 6, group2DataCw: 23 },
  "26-H": { totalDataCodewords: 596,  ecCodewordsPerBlock: 30, group1Blocks: 33, group1DataCw: 16, group2Blocks: 4, group2DataCw: 17 },
  // Version 27
  "27-L": { totalDataCodewords: 1468, ecCodewordsPerBlock: 30, group1Blocks: 8, group1DataCw: 122, group2Blocks: 4, group2DataCw: 123 },
  "27-M": { totalDataCodewords: 1128, ecCodewordsPerBlock: 28, group1Blocks: 22, group1DataCw: 45, group2Blocks: 3, group2DataCw: 46 },
  "27-Q": { totalDataCodewords: 808,  ecCodewordsPerBlock: 30, group1Blocks: 8, group1DataCw: 23,  group2Blocks: 26, group2DataCw: 24 },
  "27-H": { totalDataCodewords: 628,  ecCodewordsPerBlock: 30, group1Blocks: 12, group1DataCw: 15, group2Blocks: 28, group2DataCw: 16 },
  // Version 28
  "28-L": { totalDataCodewords: 1531, ecCodewordsPerBlock: 30, group1Blocks: 3, group1DataCw: 117, group2Blocks: 10, group2DataCw: 118 },
  "28-M": { totalDataCodewords: 1193, ecCodewordsPerBlock: 28, group1Blocks: 3, group1DataCw: 45,  group2Blocks: 23, group2DataCw: 46 },
  "28-Q": { totalDataCodewords: 871,  ecCodewordsPerBlock: 30, group1Blocks: 4, group1DataCw: 24,  group2Blocks: 31, group2DataCw: 25 },
  "28-H": { totalDataCodewords: 661,  ecCodewordsPerBlock: 30, group1Blocks: 11, group1DataCw: 15, group2Blocks: 31, group2DataCw: 16 },
  // Version 29
  "29-L": { totalDataCodewords: 1631, ecCodewordsPerBlock: 30, group1Blocks: 7, group1DataCw: 116, group2Blocks: 7, group2DataCw: 117 },
  "29-M": { totalDataCodewords: 1267, ecCodewordsPerBlock: 28, group1Blocks: 21, group1DataCw: 45, group2Blocks: 7, group2DataCw: 46 },
  "29-Q": { totalDataCodewords: 911,  ecCodewordsPerBlock: 30, group1Blocks: 1, group1DataCw: 23,  group2Blocks: 37, group2DataCw: 24 },
  "29-H": { totalDataCodewords: 701,  ecCodewordsPerBlock: 30, group1Blocks: 19, group1DataCw: 15, group2Blocks: 26, group2DataCw: 16 },
  // Version 30
  "30-L": { totalDataCodewords: 1735, ecCodewordsPerBlock: 30, group1Blocks: 5, group1DataCw: 115, group2Blocks: 10, group2DataCw: 116 },
  "30-M": { totalDataCodewords: 1373, ecCodewordsPerBlock: 28, group1Blocks: 19, group1DataCw: 47, group2Blocks: 10, group2DataCw: 48 },
  "30-Q": { totalDataCodewords: 985,  ecCodewordsPerBlock: 30, group1Blocks: 15, group1DataCw: 24, group2Blocks: 25, group2DataCw: 25 },
  "30-H": { totalDataCodewords: 745,  ecCodewordsPerBlock: 30, group1Blocks: 23, group1DataCw: 15, group2Blocks: 25, group2DataCw: 16 },
  // Version 31
  "31-L": { totalDataCodewords: 1843, ecCodewordsPerBlock: 30, group1Blocks: 13, group1DataCw: 115, group2Blocks: 3, group2DataCw: 116 },
  "31-M": { totalDataCodewords: 1455, ecCodewordsPerBlock: 28, group1Blocks: 2, group1DataCw: 46,  group2Blocks: 29, group2DataCw: 47 },
  "31-Q": { totalDataCodewords: 1033, ecCodewordsPerBlock: 30, group1Blocks: 42, group1DataCw: 24, group2Blocks: 1, group2DataCw: 25 },
  "31-H": { totalDataCodewords: 793,  ecCodewordsPerBlock: 30, group1Blocks: 23, group1DataCw: 15, group2Blocks: 28, group2DataCw: 16 },
  // Version 32
  "32-L": { totalDataCodewords: 1955, ecCodewordsPerBlock: 30, group1Blocks: 17, group1DataCw: 115, group2Blocks: 0, group2DataCw: 0 },
  "32-M": { totalDataCodewords: 1541, ecCodewordsPerBlock: 28, group1Blocks: 10, group1DataCw: 46, group2Blocks: 23, group2DataCw: 47 },
  "32-Q": { totalDataCodewords: 1115, ecCodewordsPerBlock: 30, group1Blocks: 10, group1DataCw: 24, group2Blocks: 35, group2DataCw: 25 },
  "32-H": { totalDataCodewords: 845,  ecCodewordsPerBlock: 30, group1Blocks: 19, group1DataCw: 15, group2Blocks: 35, group2DataCw: 16 },
  // Version 33
  "33-L": { totalDataCodewords: 2071, ecCodewordsPerBlock: 30, group1Blocks: 17, group1DataCw: 115, group2Blocks: 1, group2DataCw: 116 },
  "33-M": { totalDataCodewords: 1631, ecCodewordsPerBlock: 28, group1Blocks: 14, group1DataCw: 46, group2Blocks: 21, group2DataCw: 47 },
  "33-Q": { totalDataCodewords: 1171, ecCodewordsPerBlock: 30, group1Blocks: 29, group1DataCw: 24, group2Blocks: 19, group2DataCw: 25 },
  "33-H": { totalDataCodewords: 901,  ecCodewordsPerBlock: 30, group1Blocks: 11, group1DataCw: 15, group2Blocks: 46, group2DataCw: 16 },
  // Version 34
  "34-L": { totalDataCodewords: 2191, ecCodewordsPerBlock: 30, group1Blocks: 13, group1DataCw: 115, group2Blocks: 6, group2DataCw: 116 },
  "34-M": { totalDataCodewords: 1725, ecCodewordsPerBlock: 28, group1Blocks: 14, group1DataCw: 46, group2Blocks: 23, group2DataCw: 47 },
  "34-Q": { totalDataCodewords: 1231, ecCodewordsPerBlock: 30, group1Blocks: 44, group1DataCw: 24, group2Blocks: 7, group2DataCw: 25 },
  "34-H": { totalDataCodewords: 961,  ecCodewordsPerBlock: 30, group1Blocks: 59, group1DataCw: 16, group2Blocks: 1, group2DataCw: 17 },
  // Version 35
  "35-L": { totalDataCodewords: 2306, ecCodewordsPerBlock: 30, group1Blocks: 12, group1DataCw: 121, group2Blocks: 7, group2DataCw: 122 },
  "35-M": { totalDataCodewords: 1812, ecCodewordsPerBlock: 28, group1Blocks: 12, group1DataCw: 47, group2Blocks: 26, group2DataCw: 48 },
  "35-Q": { totalDataCodewords: 1286, ecCodewordsPerBlock: 30, group1Blocks: 39, group1DataCw: 24, group2Blocks: 14, group2DataCw: 25 },
  "35-H": { totalDataCodewords: 986,  ecCodewordsPerBlock: 30, group1Blocks: 22, group1DataCw: 15, group2Blocks: 41, group2DataCw: 16 },
  // Version 36
  "36-L": { totalDataCodewords: 2434, ecCodewordsPerBlock: 30, group1Blocks: 6, group1DataCw: 121, group2Blocks: 14, group2DataCw: 122 },
  "36-M": { totalDataCodewords: 1914, ecCodewordsPerBlock: 28, group1Blocks: 6, group1DataCw: 47,  group2Blocks: 34, group2DataCw: 48 },
  "36-Q": { totalDataCodewords: 1354, ecCodewordsPerBlock: 30, group1Blocks: 46, group1DataCw: 24, group2Blocks: 10, group2DataCw: 25 },
  "36-H": { totalDataCodewords: 1054, ecCodewordsPerBlock: 30, group1Blocks: 2, group1DataCw: 15,  group2Blocks: 64, group2DataCw: 16 },
  // Version 37
  "37-L": { totalDataCodewords: 2566, ecCodewordsPerBlock: 30, group1Blocks: 17, group1DataCw: 122, group2Blocks: 4, group2DataCw: 123 },
  "37-M": { totalDataCodewords: 1992, ecCodewordsPerBlock: 28, group1Blocks: 29, group1DataCw: 46, group2Blocks: 14, group2DataCw: 47 },
  "37-Q": { totalDataCodewords: 1426, ecCodewordsPerBlock: 30, group1Blocks: 49, group1DataCw: 24, group2Blocks: 10, group2DataCw: 25 },
  "37-H": { totalDataCodewords: 1096, ecCodewordsPerBlock: 30, group1Blocks: 24, group1DataCw: 15, group2Blocks: 46, group2DataCw: 16 },
  // Version 38
  "38-L": { totalDataCodewords: 2702, ecCodewordsPerBlock: 30, group1Blocks: 4, group1DataCw: 122, group2Blocks: 18, group2DataCw: 123 },
  "38-M": { totalDataCodewords: 2102, ecCodewordsPerBlock: 28, group1Blocks: 13, group1DataCw: 46, group2Blocks: 32, group2DataCw: 47 },
  "38-Q": { totalDataCodewords: 1502, ecCodewordsPerBlock: 30, group1Blocks: 48, group1DataCw: 24, group2Blocks: 14, group2DataCw: 25 },
  "38-H": { totalDataCodewords: 1142, ecCodewordsPerBlock: 30, group1Blocks: 42, group1DataCw: 15, group2Blocks: 32, group2DataCw: 16 },
  // Version 39
  "39-L": { totalDataCodewords: 2812, ecCodewordsPerBlock: 30, group1Blocks: 20, group1DataCw: 117, group2Blocks: 4, group2DataCw: 118 },
  "39-M": { totalDataCodewords: 2216, ecCodewordsPerBlock: 28, group1Blocks: 40, group1DataCw: 47, group2Blocks: 7, group2DataCw: 48 },
  "39-Q": { totalDataCodewords: 1582, ecCodewordsPerBlock: 30, group1Blocks: 43, group1DataCw: 24, group2Blocks: 22, group2DataCw: 25 },
  "39-H": { totalDataCodewords: 1222, ecCodewordsPerBlock: 30, group1Blocks: 10, group1DataCw: 15, group2Blocks: 67, group2DataCw: 16 },
  // Version 40
  "40-L": { totalDataCodewords: 2956, ecCodewordsPerBlock: 30, group1Blocks: 19, group1DataCw: 118, group2Blocks: 6, group2DataCw: 119 },
  "40-M": { totalDataCodewords: 2334, ecCodewordsPerBlock: 28, group1Blocks: 18, group1DataCw: 47, group2Blocks: 31, group2DataCw: 48 },
  "40-Q": { totalDataCodewords: 1666, ecCodewordsPerBlock: 30, group1Blocks: 34, group1DataCw: 24, group2Blocks: 34, group2DataCw: 25 },
  "40-H": { totalDataCodewords: 1276, ecCodewordsPerBlock: 30, group1Blocks: 20, group1DataCw: 15, group2Blocks: 61, group2DataCw: 16 },
};
```

### 7.2 Total Codewords Per Version

The total number of codewords (data + ECC) for any version:

```typescript
function getTotalCodewords(version: number): number {
  const size = version * 4 + 17;
  // Total modules in QR symbol
  let totalModules = size * size;
  // Subtract function pattern modules:
  // 3 finder patterns (7x7) + separators (each 8x8 area = 64, times 3 = 192, minus overlapping corners)
  // But easier: use the formula from the spec
  // Total data bits = total modules - function modules - format/version modules
  // Or just use the EC_BLOCKS table: total codewords = data + ECC
  const key = `${version}-L`;
  const info = EC_BLOCKS[key];
  const totalBlocks = info.group1Blocks + info.group2Blocks;
  return info.totalDataCodewords + (totalBlocks * info.ecCodewordsPerBlock);
}
```

### 7.3 Interleaving Algorithm

Data codewords and ECC codewords are interleaved separately, then concatenated.

```typescript
interface Block {
  dataCodewords: number[];
  ecCodewords: number[];
}

/**
 * Interleave blocks into the final codeword sequence.
 * Data codewords from all blocks are interleaved first,
 * then ECC codewords from all blocks.
 *
 * Interleaving order: take the i-th codeword from each block in sequence.
 * If a block has fewer data codewords (group 1 blocks), skip it when i
 * exceeds its length.
 */
function interleaveBlocks(blocks: Block[]): number[] {
  const result: number[] = [];

  // Interleave data codewords
  const maxDataLen = Math.max(...blocks.map(b => b.dataCodewords.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of blocks) {
      if (i < block.dataCodewords.length) {
        result.push(block.dataCodewords[i]);
      }
    }
  }

  // Interleave ECC codewords
  const maxEccLen = Math.max(...blocks.map(b => b.ecCodewords.length));
  for (let i = 0; i < maxEccLen; i++) {
    for (const block of blocks) {
      if (i < block.ecCodewords.length) {
        result.push(block.ecCodewords[i]);
      }
    }
  }

  return result;
}
```

### 7.4 De-interleaving (for decoder/visualizer)

To map a codeword index in the interleaved stream back to its block and position:

```typescript
interface CodewordMapping {
  blockIndex: number;
  positionInBlock: number;
  isECC: boolean;
}

function deinterleaveMap(version: number, ecLevel: string): CodewordMapping[] {
  const key = `${version}-${ecLevel}`;
  const info = EC_BLOCKS[key];
  const blocks: { dataLen: number; eccLen: number }[] = [];

  for (let i = 0; i < info.group1Blocks; i++) {
    blocks.push({ dataLen: info.group1DataCw, eccLen: info.ecCodewordsPerBlock });
  }
  for (let i = 0; i < info.group2Blocks; i++) {
    blocks.push({ dataLen: info.group2DataCw, eccLen: info.ecCodewordsPerBlock });
  }

  const map: CodewordMapping[] = [];

  // Data codeword interleaving
  const maxDataLen = Math.max(...blocks.map(b => b.dataLen));
  for (let i = 0; i < maxDataLen; i++) {
    for (let blockIdx = 0; blockIdx < blocks.length; blockIdx++) {
      if (i < blocks[blockIdx].dataLen) {
        map.push({ blockIndex: blockIdx, positionInBlock: i, isECC: false });
      }
    }
  }

  // ECC codeword interleaving
  const maxEccLen = Math.max(...blocks.map(b => b.eccLen));
  for (let i = 0; i < maxEccLen; i++) {
    for (let blockIdx = 0; blockIdx < blocks.length; blockIdx++) {
      if (i < blocks[blockIdx].eccLen) {
        map.push({ blockIndex: blockIdx, positionInBlock: i, isECC: true });
      }
    }
  }

  return map;
}
```

### 7.5 Remainder Bits

After all interleaved codewords are placed, some versions require additional zero-padding bits to fill the remaining data modules.

```typescript
const REMAINDER_BITS: Record<number, number> = {
   1: 0,   2: 7,   3: 7,   4: 7,   5: 7,   6: 7,
   7: 0,   8: 0,   9: 0,  10: 0,  11: 0,  12: 0,  13: 0,
  14: 3,  15: 3,  16: 3,  17: 3,  18: 3,  19: 3,  20: 3,
  21: 4,  22: 4,  23: 4,  24: 4,  25: 4,  26: 4,  27: 4,
  28: 3,  29: 3,  30: 3,  31: 3,  32: 3,  33: 3,  34: 3,
  35: 0,  36: 0,  37: 0,  38: 0,  39: 0,  40: 0,
};
```

---

## 8. Complete Module Classification Algorithm

Putting it all together, here is how to classify every module in a QR code:

```typescript
enum ModuleType {
  FINDER = "finder",
  SEPARATOR = "separator",
  ALIGNMENT = "alignment",
  TIMING = "timing",
  FORMAT_INFO = "format_info",
  VERSION_INFO = "version_info",
  DARK_MODULE = "dark_module",
  DATA = "data",
  ECC = "error_correction",
  REMAINDER = "remainder",
}

interface ModuleInfo {
  type: ModuleType;
  row: number;
  col: number;
  value: boolean;        // dark = true, light = false
  // For DATA and ECC modules only:
  codewordIndex?: number;   // index in the interleaved stream
  bitPosition?: number;     // 0-7, MSB=7
  blockIndex?: number;      // which RS block this belongs to
  positionInBlock?: number; // codeword position within that block
}

function classifyModules(
  modules: boolean[][],
  version: number
): ModuleInfo[][] {
  const size = version * 4 + 17;
  const grid: ModuleInfo[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => ({
      type: ModuleType.DATA,  // default, will be overwritten
      row: r,
      col: c,
      value: modules[r][c],
    }))
  );
  const isFunction: boolean[][] = Array.from({ length: size }, () =>
    Array(size).fill(false)
  );

  // 1. Mark finder patterns + separators
  markFinderPattern(grid, isFunction, 0, 0, size);            // top-left
  markFinderPattern(grid, isFunction, 0, size - 7, size);     // top-right
  markFinderPattern(grid, isFunction, size - 7, 0, size);     // bottom-left

  // 2. Mark timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!isFunction[6][i]) {
      grid[6][i].type = ModuleType.TIMING;
      isFunction[6][i] = true;
    }
    if (!isFunction[i][6]) {
      grid[i][6].type = ModuleType.TIMING;
      isFunction[i][6] = true;
    }
  }

  // 3. Mark alignment patterns
  const centers = getAllAlignmentCenters(version);
  for (const [cr, cc] of centers) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        grid[cr + dr][cc + dc].type = ModuleType.ALIGNMENT;
        isFunction[cr + dr][cc + dc] = true;
      }
    }
  }

  // 4. Mark format information
  for (const [r, c] of FORMAT_INFO_COORDS_COPY1) {
    grid[r][c].type = ModuleType.FORMAT_INFO;
    isFunction[r][c] = true;
  }
  for (const [r, c] of getFormatInfoCoordsCopy2(size)) {
    grid[r][c].type = ModuleType.FORMAT_INFO;
    isFunction[r][c] = true;
  }

  // 5. Mark dark module
  grid[8][4 * version + 9].type = ModuleType.DARK_MODULE;
  isFunction[8][4 * version + 9] = true;

  // 6. Mark version information (versions 7+)
  if (version >= 7) {
    const { copy1, copy2 } = getVersionInfoCoords(size);
    for (const [r, c] of [...copy1, ...copy2]) {
      grid[r][c].type = ModuleType.VERSION_INFO;
      isFunction[r][c] = true;
    }
  }

  // 7. Classify data vs ECC vs remainder using serpentine traversal
  // (described in section 6 above)
  // Use deinterleaveMap() to determine which codewords are data vs ECC

  return grid;
}
```

---

## 9. Summary of Key Formulas

| Property | Formula |
|----------|---------|
| QR size (modules per side) | `4 * version + 17` |
| Dark module position | `(8, 4 * version + 9)` |
| Number of alignment tracks | `floor(version / 7) + 2` (version 2+) |
| Format info XOR mask | `0x5412` (`101010000010010`) |
| Format BCH generator | `x^10 + x^8 + x^5 + x^4 + x^2 + x + 1` |
| Version BCH generator | `x^12 + x^11 + x^10 + x^9 + x^8 + x^5 + x^2 + 1` |
| Version info present | version >= 7 |
| Alignment patterns present | version >= 2 |
| Total codewords | `(data codewords) + (blocks * EC codewords per block)` |

---

## Sources

- ISO/IEC 18004:2015 (via Thonky QR Code Tutorial reproductions)
- Nayuki QR Code Generator (TypeScript reference implementation)
- Thonky QR Code Tutorial: alignment-pattern-locations, format-version-information, format-version-tables, error-correction-table, structure-final-message, mask-patterns, module-placement-matrix
