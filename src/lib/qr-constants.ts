/**
 * QR code specification constants.
 * Pure data tables extracted from ISO/IEC 18004.
 */

// --- Module Types ---

export type QRModuleType = 'finder' | 'alignment' | 'timing' | 'format' | 'data' | 'ecc' | 'padding';

export type LayerVisibility = Record<QRModuleType, boolean>;

export type ModuleCoord = readonly [row: number, col: number];

export const MODULE_COLORS = {
  finder: '#ff6b00',
  alignment: '#ff0000',
  timing: '#00ff00',
  format: '#0066ff',
  data: '#ffcc00',
  ecc: '#b400ff',
  padding: '#666666',
} as const satisfies Record<QRModuleType, string>;

export const MODULE_NAMES = {
  finder: 'Finder Pattern',
  alignment: 'Alignment Pattern',
  timing: 'Timing Pattern',
  format: 'Format / Version Info',
  data: 'Data',
  ecc: 'Error Correction',
  padding: 'Padding / Remainder',
} as const satisfies Record<QRModuleType, string>;

export const MODULE_DESCRIPTIONS = {
  finder: 'Position detection patterns (3 corners)',
  alignment: 'Alignment patterns for distortion correction',
  timing: 'Alternating modules for coordinate counting',
  format: 'Error correction level, mask, and version data',
  data: 'Encoded payload codewords',
  ecc: 'Reed-Solomon error correction codewords',
  padding: 'Padding codewords and remainder bits',
} as const satisfies Record<QRModuleType, string>;

// --- Alignment Pattern Positions (ISO 18004 Annex E) ---

export const ALIGNMENT_POSITIONS: Record<number, number[]> = {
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

// --- Format Info Coordinates ---

/** Copy 1: around top-left finder. 15 positions for bits 0-14. */
export const FORMAT_INFO_COORDS_COPY1: ModuleCoord[] = [
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [8, 7], [8, 8],    // bits 6-7: skip col 6 (timing)
  [7, 8], [5, 8],    // bits 8-9: skip row 6 (timing)
  [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
];

/** Copy 2: bottom-left (bits 0-6) + top-right (bits 7-14). */
export function getFormatInfoCoordsCopy2(size: number): ModuleCoord[] {
  return [
    [size-1, 8], [size-2, 8], [size-3, 8], [size-4, 8],
    [size-5, 8], [size-6, 8], [size-7, 8],
    [8, size-8], [8, size-7], [8, size-6], [8, size-5],
    [8, size-4], [8, size-3], [8, size-2], [8, size-1],
  ];
}

// --- Version Info Coordinates (version >= 7) ---

export function getVersionInfoCoords(size: number): { copy1: ModuleCoord[]; copy2: ModuleCoord[] } {
  const copy1: ModuleCoord[] = [];
  const copy2: ModuleCoord[] = [];
  for (let i = 0; i < 18; i++) {
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    copy1.push([a, b]);
    copy2.push([b, a]);
  }
  return { copy1, copy2 };
}

// --- Mask Patterns ---

type MaskFunction = (row: number, col: number) => boolean;

export const MASK_PATTERNS: MaskFunction[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

// --- Remainder Bits ---

export const REMAINDER_BITS: Record<number, number> = {
   1: 0,   2: 7,   3: 7,   4: 7,   5: 7,   6: 7,
   7: 0,   8: 0,   9: 0,  10: 0,  11: 0,  12: 0,  13: 0,
  14: 3,  15: 3,  16: 3,  17: 3,  18: 3,  19: 3,  20: 3,
  21: 4,  22: 4,  23: 4,  24: 4,  25: 4,  26: 4,  27: 4,
  28: 3,  29: 3,  30: 3,  31: 3,  32: 3,  33: 3,  34: 3,
  35: 0,  36: 0,  37: 0,  38: 0,  39: 0,  40: 0,
};

// --- EC Block Table ---

export interface ECBlockInfo {
  totalDataCodewords: number;
  ecCodewordsPerBlock: number;
  group1Blocks: number;
  group1DataCw: number;
  group2Blocks: number;
  group2DataCw: number;
}

export const EC_BLOCKS: Record<string, ECBlockInfo> = {
  "1-L": { totalDataCodewords: 19,  ecCodewordsPerBlock: 7,  group1Blocks: 1, group1DataCw: 19,  group2Blocks: 0, group2DataCw: 0 },
  "1-M": { totalDataCodewords: 16,  ecCodewordsPerBlock: 10, group1Blocks: 1, group1DataCw: 16,  group2Blocks: 0, group2DataCw: 0 },
  "1-Q": { totalDataCodewords: 13,  ecCodewordsPerBlock: 13, group1Blocks: 1, group1DataCw: 13,  group2Blocks: 0, group2DataCw: 0 },
  "1-H": { totalDataCodewords: 9,   ecCodewordsPerBlock: 17, group1Blocks: 1, group1DataCw: 9,   group2Blocks: 0, group2DataCw: 0 },
  "2-L": { totalDataCodewords: 34,  ecCodewordsPerBlock: 10, group1Blocks: 1, group1DataCw: 34,  group2Blocks: 0, group2DataCw: 0 },
  "2-M": { totalDataCodewords: 28,  ecCodewordsPerBlock: 16, group1Blocks: 1, group1DataCw: 28,  group2Blocks: 0, group2DataCw: 0 },
  "2-Q": { totalDataCodewords: 22,  ecCodewordsPerBlock: 22, group1Blocks: 1, group1DataCw: 22,  group2Blocks: 0, group2DataCw: 0 },
  "2-H": { totalDataCodewords: 16,  ecCodewordsPerBlock: 28, group1Blocks: 1, group1DataCw: 16,  group2Blocks: 0, group2DataCw: 0 },
  "3-L": { totalDataCodewords: 55,  ecCodewordsPerBlock: 15, group1Blocks: 1, group1DataCw: 55,  group2Blocks: 0, group2DataCw: 0 },
  "3-M": { totalDataCodewords: 44,  ecCodewordsPerBlock: 26, group1Blocks: 1, group1DataCw: 44,  group2Blocks: 0, group2DataCw: 0 },
  "3-Q": { totalDataCodewords: 34,  ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 17,  group2Blocks: 0, group2DataCw: 0 },
  "3-H": { totalDataCodewords: 26,  ecCodewordsPerBlock: 22, group1Blocks: 2, group1DataCw: 13,  group2Blocks: 0, group2DataCw: 0 },
  "4-L": { totalDataCodewords: 80,  ecCodewordsPerBlock: 20, group1Blocks: 1, group1DataCw: 80,  group2Blocks: 0, group2DataCw: 0 },
  "4-M": { totalDataCodewords: 64,  ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 32,  group2Blocks: 0, group2DataCw: 0 },
  "4-Q": { totalDataCodewords: 48,  ecCodewordsPerBlock: 26, group1Blocks: 2, group1DataCw: 24,  group2Blocks: 0, group2DataCw: 0 },
  "4-H": { totalDataCodewords: 36,  ecCodewordsPerBlock: 16, group1Blocks: 4, group1DataCw: 9,   group2Blocks: 0, group2DataCw: 0 },
  "5-L": { totalDataCodewords: 108, ecCodewordsPerBlock: 26, group1Blocks: 1, group1DataCw: 108, group2Blocks: 0, group2DataCw: 0 },
  "5-M": { totalDataCodewords: 86,  ecCodewordsPerBlock: 24, group1Blocks: 2, group1DataCw: 43,  group2Blocks: 0, group2DataCw: 0 },
  "5-Q": { totalDataCodewords: 62,  ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 15,  group2Blocks: 2, group2DataCw: 16 },
  "5-H": { totalDataCodewords: 46,  ecCodewordsPerBlock: 22, group1Blocks: 2, group1DataCw: 11,  group2Blocks: 2, group2DataCw: 12 },
  "6-L": { totalDataCodewords: 136, ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 68,  group2Blocks: 0, group2DataCw: 0 },
  "6-M": { totalDataCodewords: 108, ecCodewordsPerBlock: 16, group1Blocks: 4, group1DataCw: 27,  group2Blocks: 0, group2DataCw: 0 },
  "6-Q": { totalDataCodewords: 76,  ecCodewordsPerBlock: 24, group1Blocks: 4, group1DataCw: 19,  group2Blocks: 0, group2DataCw: 0 },
  "6-H": { totalDataCodewords: 60,  ecCodewordsPerBlock: 28, group1Blocks: 4, group1DataCw: 15,  group2Blocks: 0, group2DataCw: 0 },
  "7-L": { totalDataCodewords: 156, ecCodewordsPerBlock: 20, group1Blocks: 2, group1DataCw: 78,  group2Blocks: 0, group2DataCw: 0 },
  "7-M": { totalDataCodewords: 124, ecCodewordsPerBlock: 18, group1Blocks: 4, group1DataCw: 31,  group2Blocks: 0, group2DataCw: 0 },
  "7-Q": { totalDataCodewords: 88,  ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 14,  group2Blocks: 4, group2DataCw: 15 },
  "7-H": { totalDataCodewords: 66,  ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 13,  group2Blocks: 1, group2DataCw: 14 },
  "8-L": { totalDataCodewords: 194, ecCodewordsPerBlock: 24, group1Blocks: 2, group1DataCw: 97,  group2Blocks: 0, group2DataCw: 0 },
  "8-M": { totalDataCodewords: 154, ecCodewordsPerBlock: 22, group1Blocks: 2, group1DataCw: 38,  group2Blocks: 2, group2DataCw: 39 },
  "8-Q": { totalDataCodewords: 110, ecCodewordsPerBlock: 22, group1Blocks: 4, group1DataCw: 18,  group2Blocks: 2, group2DataCw: 19 },
  "8-H": { totalDataCodewords: 86,  ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 14,  group2Blocks: 2, group2DataCw: 15 },
  "9-L": { totalDataCodewords: 232, ecCodewordsPerBlock: 30, group1Blocks: 2, group1DataCw: 116, group2Blocks: 0, group2DataCw: 0 },
  "9-M": { totalDataCodewords: 182, ecCodewordsPerBlock: 22, group1Blocks: 3, group1DataCw: 36,  group2Blocks: 2, group2DataCw: 37 },
  "9-Q": { totalDataCodewords: 132, ecCodewordsPerBlock: 20, group1Blocks: 4, group1DataCw: 16,  group2Blocks: 4, group2DataCw: 17 },
  "9-H": { totalDataCodewords: 100, ecCodewordsPerBlock: 24, group1Blocks: 4, group1DataCw: 12,  group2Blocks: 4, group2DataCw: 13 },
  "10-L": { totalDataCodewords: 274, ecCodewordsPerBlock: 18, group1Blocks: 2, group1DataCw: 68,  group2Blocks: 2, group2DataCw: 69 },
  "10-M": { totalDataCodewords: 216, ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 43,  group2Blocks: 1, group2DataCw: 44 },
  "10-Q": { totalDataCodewords: 154, ecCodewordsPerBlock: 24, group1Blocks: 6, group1DataCw: 19,  group2Blocks: 2, group2DataCw: 20 },
  "10-H": { totalDataCodewords: 122, ecCodewordsPerBlock: 28, group1Blocks: 6, group1DataCw: 15,  group2Blocks: 2, group2DataCw: 16 },
  "11-L": { totalDataCodewords: 324, ecCodewordsPerBlock: 20, group1Blocks: 4, group1DataCw: 81,  group2Blocks: 0, group2DataCw: 0 },
  "11-M": { totalDataCodewords: 254, ecCodewordsPerBlock: 30, group1Blocks: 1, group1DataCw: 50,  group2Blocks: 4, group2DataCw: 51 },
  "11-Q": { totalDataCodewords: 180, ecCodewordsPerBlock: 28, group1Blocks: 4, group1DataCw: 22,  group2Blocks: 4, group2DataCw: 23 },
  "11-H": { totalDataCodewords: 140, ecCodewordsPerBlock: 24, group1Blocks: 3, group1DataCw: 12,  group2Blocks: 8, group2DataCw: 13 },
  "12-L": { totalDataCodewords: 370, ecCodewordsPerBlock: 24, group1Blocks: 2, group1DataCw: 92,  group2Blocks: 2, group2DataCw: 93 },
  "12-M": { totalDataCodewords: 290, ecCodewordsPerBlock: 22, group1Blocks: 6, group1DataCw: 36,  group2Blocks: 2, group2DataCw: 37 },
  "12-Q": { totalDataCodewords: 206, ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 20,  group2Blocks: 6, group2DataCw: 21 },
  "12-H": { totalDataCodewords: 158, ecCodewordsPerBlock: 28, group1Blocks: 7, group1DataCw: 14,  group2Blocks: 4, group2DataCw: 15 },
  "13-L": { totalDataCodewords: 428, ecCodewordsPerBlock: 26, group1Blocks: 4, group1DataCw: 107, group2Blocks: 0, group2DataCw: 0 },
  "13-M": { totalDataCodewords: 334, ecCodewordsPerBlock: 22, group1Blocks: 8, group1DataCw: 37,  group2Blocks: 1, group2DataCw: 38 },
  "13-Q": { totalDataCodewords: 244, ecCodewordsPerBlock: 24, group1Blocks: 8, group1DataCw: 20,  group2Blocks: 4, group2DataCw: 21 },
  "13-H": { totalDataCodewords: 180, ecCodewordsPerBlock: 22, group1Blocks: 12, group1DataCw: 11, group2Blocks: 4, group2DataCw: 12 },
  "14-L": { totalDataCodewords: 461, ecCodewordsPerBlock: 30, group1Blocks: 3, group1DataCw: 115, group2Blocks: 1, group2DataCw: 116 },
  "14-M": { totalDataCodewords: 365, ecCodewordsPerBlock: 24, group1Blocks: 4, group1DataCw: 40,  group2Blocks: 5, group2DataCw: 41 },
  "14-Q": { totalDataCodewords: 261, ecCodewordsPerBlock: 20, group1Blocks: 11, group1DataCw: 16, group2Blocks: 5, group2DataCw: 17 },
  "14-H": { totalDataCodewords: 197, ecCodewordsPerBlock: 24, group1Blocks: 11, group1DataCw: 12, group2Blocks: 5, group2DataCw: 13 },
  "15-L": { totalDataCodewords: 523, ecCodewordsPerBlock: 22, group1Blocks: 5, group1DataCw: 87,  group2Blocks: 1, group2DataCw: 88 },
  "15-M": { totalDataCodewords: 415, ecCodewordsPerBlock: 24, group1Blocks: 5, group1DataCw: 41,  group2Blocks: 5, group2DataCw: 42 },
  "15-Q": { totalDataCodewords: 295, ecCodewordsPerBlock: 30, group1Blocks: 5, group1DataCw: 24,  group2Blocks: 7, group2DataCw: 25 },
  "15-H": { totalDataCodewords: 223, ecCodewordsPerBlock: 24, group1Blocks: 11, group1DataCw: 12, group2Blocks: 7, group2DataCw: 13 },
  "16-L": { totalDataCodewords: 589, ecCodewordsPerBlock: 24, group1Blocks: 5, group1DataCw: 98,  group2Blocks: 1, group2DataCw: 99 },
  "16-M": { totalDataCodewords: 453, ecCodewordsPerBlock: 28, group1Blocks: 7, group1DataCw: 45,  group2Blocks: 3, group2DataCw: 46 },
  "16-Q": { totalDataCodewords: 325, ecCodewordsPerBlock: 24, group1Blocks: 15, group1DataCw: 19, group2Blocks: 2, group2DataCw: 20 },
  "16-H": { totalDataCodewords: 253, ecCodewordsPerBlock: 30, group1Blocks: 3, group1DataCw: 15,  group2Blocks: 13, group2DataCw: 16 },
  "17-L": { totalDataCodewords: 647, ecCodewordsPerBlock: 28, group1Blocks: 1, group1DataCw: 107, group2Blocks: 5, group2DataCw: 108 },
  "17-M": { totalDataCodewords: 507, ecCodewordsPerBlock: 28, group1Blocks: 10, group1DataCw: 46, group2Blocks: 1, group2DataCw: 47 },
  "17-Q": { totalDataCodewords: 367, ecCodewordsPerBlock: 28, group1Blocks: 1, group1DataCw: 22,  group2Blocks: 15, group2DataCw: 23 },
  "17-H": { totalDataCodewords: 283, ecCodewordsPerBlock: 28, group1Blocks: 2, group1DataCw: 14,  group2Blocks: 17, group2DataCw: 15 },
  "18-L": { totalDataCodewords: 721, ecCodewordsPerBlock: 30, group1Blocks: 5, group1DataCw: 120, group2Blocks: 1, group2DataCw: 121 },
  "18-M": { totalDataCodewords: 563, ecCodewordsPerBlock: 26, group1Blocks: 9, group1DataCw: 43,  group2Blocks: 4, group2DataCw: 44 },
  "18-Q": { totalDataCodewords: 397, ecCodewordsPerBlock: 28, group1Blocks: 17, group1DataCw: 22, group2Blocks: 1, group2DataCw: 23 },
  "18-H": { totalDataCodewords: 313, ecCodewordsPerBlock: 28, group1Blocks: 2, group1DataCw: 14,  group2Blocks: 19, group2DataCw: 15 },
  "19-L": { totalDataCodewords: 795, ecCodewordsPerBlock: 28, group1Blocks: 3, group1DataCw: 113, group2Blocks: 4, group2DataCw: 114 },
  "19-M": { totalDataCodewords: 627, ecCodewordsPerBlock: 26, group1Blocks: 3, group1DataCw: 44,  group2Blocks: 11, group2DataCw: 45 },
  "19-Q": { totalDataCodewords: 445, ecCodewordsPerBlock: 26, group1Blocks: 17, group1DataCw: 21, group2Blocks: 4, group2DataCw: 22 },
  "19-H": { totalDataCodewords: 341, ecCodewordsPerBlock: 26, group1Blocks: 9, group1DataCw: 13,  group2Blocks: 16, group2DataCw: 14 },
  "20-L": { totalDataCodewords: 861, ecCodewordsPerBlock: 28, group1Blocks: 3, group1DataCw: 107, group2Blocks: 5, group2DataCw: 108 },
  "20-M": { totalDataCodewords: 669, ecCodewordsPerBlock: 26, group1Blocks: 3, group1DataCw: 41,  group2Blocks: 13, group2DataCw: 42 },
  "20-Q": { totalDataCodewords: 485, ecCodewordsPerBlock: 30, group1Blocks: 15, group1DataCw: 24, group2Blocks: 5, group2DataCw: 25 },
  "20-H": { totalDataCodewords: 385, ecCodewordsPerBlock: 28, group1Blocks: 15, group1DataCw: 15, group2Blocks: 10, group2DataCw: 16 },
  "21-L": { totalDataCodewords: 932, ecCodewordsPerBlock: 28, group1Blocks: 4, group1DataCw: 116, group2Blocks: 4, group2DataCw: 117 },
  "21-M": { totalDataCodewords: 714, ecCodewordsPerBlock: 26, group1Blocks: 17, group1DataCw: 42, group2Blocks: 0, group2DataCw: 0 },
  "21-Q": { totalDataCodewords: 512, ecCodewordsPerBlock: 28, group1Blocks: 17, group1DataCw: 22, group2Blocks: 6, group2DataCw: 23 },
  "21-H": { totalDataCodewords: 406, ecCodewordsPerBlock: 30, group1Blocks: 19, group1DataCw: 16, group2Blocks: 6, group2DataCw: 17 },
  "22-L": { totalDataCodewords: 1006, ecCodewordsPerBlock: 28, group1Blocks: 2, group1DataCw: 111, group2Blocks: 7, group2DataCw: 112 },
  "22-M": { totalDataCodewords: 782,  ecCodewordsPerBlock: 28, group1Blocks: 17, group1DataCw: 46, group2Blocks: 0, group2DataCw: 0 },
  "22-Q": { totalDataCodewords: 568,  ecCodewordsPerBlock: 30, group1Blocks: 7, group1DataCw: 24,  group2Blocks: 16, group2DataCw: 25 },
  "22-H": { totalDataCodewords: 442,  ecCodewordsPerBlock: 24, group1Blocks: 34, group1DataCw: 13, group2Blocks: 0, group2DataCw: 0 },
  "23-L": { totalDataCodewords: 1094, ecCodewordsPerBlock: 30, group1Blocks: 4, group1DataCw: 121, group2Blocks: 5, group2DataCw: 122 },
  "23-M": { totalDataCodewords: 860,  ecCodewordsPerBlock: 28, group1Blocks: 4, group1DataCw: 47,  group2Blocks: 14, group2DataCw: 48 },
  "23-Q": { totalDataCodewords: 614,  ecCodewordsPerBlock: 30, group1Blocks: 11, group1DataCw: 24, group2Blocks: 14, group2DataCw: 25 },
  "23-H": { totalDataCodewords: 464,  ecCodewordsPerBlock: 30, group1Blocks: 16, group1DataCw: 15, group2Blocks: 14, group2DataCw: 16 },
  "24-L": { totalDataCodewords: 1174, ecCodewordsPerBlock: 30, group1Blocks: 6, group1DataCw: 117, group2Blocks: 4, group2DataCw: 118 },
  "24-M": { totalDataCodewords: 914,  ecCodewordsPerBlock: 28, group1Blocks: 6, group1DataCw: 45,  group2Blocks: 14, group2DataCw: 46 },
  "24-Q": { totalDataCodewords: 664,  ecCodewordsPerBlock: 30, group1Blocks: 11, group1DataCw: 24, group2Blocks: 16, group2DataCw: 25 },
  "24-H": { totalDataCodewords: 514,  ecCodewordsPerBlock: 30, group1Blocks: 30, group1DataCw: 16, group2Blocks: 2, group2DataCw: 17 },
  "25-L": { totalDataCodewords: 1276, ecCodewordsPerBlock: 26, group1Blocks: 8, group1DataCw: 106, group2Blocks: 4, group2DataCw: 107 },
  "25-M": { totalDataCodewords: 1000, ecCodewordsPerBlock: 28, group1Blocks: 8, group1DataCw: 47,  group2Blocks: 13, group2DataCw: 48 },
  "25-Q": { totalDataCodewords: 718,  ecCodewordsPerBlock: 30, group1Blocks: 7, group1DataCw: 24,  group2Blocks: 22, group2DataCw: 25 },
  "25-H": { totalDataCodewords: 538,  ecCodewordsPerBlock: 30, group1Blocks: 22, group1DataCw: 15, group2Blocks: 13, group2DataCw: 16 },
  "26-L": { totalDataCodewords: 1370, ecCodewordsPerBlock: 28, group1Blocks: 10, group1DataCw: 114, group2Blocks: 2, group2DataCw: 115 },
  "26-M": { totalDataCodewords: 1062, ecCodewordsPerBlock: 28, group1Blocks: 19, group1DataCw: 46, group2Blocks: 4, group2DataCw: 47 },
  "26-Q": { totalDataCodewords: 754,  ecCodewordsPerBlock: 28, group1Blocks: 28, group1DataCw: 22, group2Blocks: 6, group2DataCw: 23 },
  "26-H": { totalDataCodewords: 596,  ecCodewordsPerBlock: 30, group1Blocks: 33, group1DataCw: 16, group2Blocks: 4, group2DataCw: 17 },
  "27-L": { totalDataCodewords: 1468, ecCodewordsPerBlock: 30, group1Blocks: 8, group1DataCw: 122, group2Blocks: 4, group2DataCw: 123 },
  "27-M": { totalDataCodewords: 1128, ecCodewordsPerBlock: 28, group1Blocks: 22, group1DataCw: 45, group2Blocks: 3, group2DataCw: 46 },
  "27-Q": { totalDataCodewords: 808,  ecCodewordsPerBlock: 30, group1Blocks: 8, group1DataCw: 23,  group2Blocks: 26, group2DataCw: 24 },
  "27-H": { totalDataCodewords: 628,  ecCodewordsPerBlock: 30, group1Blocks: 12, group1DataCw: 15, group2Blocks: 28, group2DataCw: 16 },
  "28-L": { totalDataCodewords: 1531, ecCodewordsPerBlock: 30, group1Blocks: 3, group1DataCw: 117, group2Blocks: 10, group2DataCw: 118 },
  "28-M": { totalDataCodewords: 1193, ecCodewordsPerBlock: 28, group1Blocks: 3, group1DataCw: 45,  group2Blocks: 23, group2DataCw: 46 },
  "28-Q": { totalDataCodewords: 871,  ecCodewordsPerBlock: 30, group1Blocks: 4, group1DataCw: 24,  group2Blocks: 31, group2DataCw: 25 },
  "28-H": { totalDataCodewords: 661,  ecCodewordsPerBlock: 30, group1Blocks: 11, group1DataCw: 15, group2Blocks: 31, group2DataCw: 16 },
  "29-L": { totalDataCodewords: 1631, ecCodewordsPerBlock: 30, group1Blocks: 7, group1DataCw: 116, group2Blocks: 7, group2DataCw: 117 },
  "29-M": { totalDataCodewords: 1267, ecCodewordsPerBlock: 28, group1Blocks: 21, group1DataCw: 45, group2Blocks: 7, group2DataCw: 46 },
  "29-Q": { totalDataCodewords: 911,  ecCodewordsPerBlock: 30, group1Blocks: 1, group1DataCw: 23,  group2Blocks: 37, group2DataCw: 24 },
  "29-H": { totalDataCodewords: 701,  ecCodewordsPerBlock: 30, group1Blocks: 19, group1DataCw: 15, group2Blocks: 26, group2DataCw: 16 },
  "30-L": { totalDataCodewords: 1735, ecCodewordsPerBlock: 30, group1Blocks: 5, group1DataCw: 115, group2Blocks: 10, group2DataCw: 116 },
  "30-M": { totalDataCodewords: 1373, ecCodewordsPerBlock: 28, group1Blocks: 19, group1DataCw: 47, group2Blocks: 10, group2DataCw: 48 },
  "30-Q": { totalDataCodewords: 985,  ecCodewordsPerBlock: 30, group1Blocks: 15, group1DataCw: 24, group2Blocks: 25, group2DataCw: 25 },
  "30-H": { totalDataCodewords: 745,  ecCodewordsPerBlock: 30, group1Blocks: 23, group1DataCw: 15, group2Blocks: 25, group2DataCw: 16 },
  "31-L": { totalDataCodewords: 1843, ecCodewordsPerBlock: 30, group1Blocks: 13, group1DataCw: 115, group2Blocks: 3, group2DataCw: 116 },
  "31-M": { totalDataCodewords: 1455, ecCodewordsPerBlock: 28, group1Blocks: 2, group1DataCw: 46,  group2Blocks: 29, group2DataCw: 47 },
  "31-Q": { totalDataCodewords: 1033, ecCodewordsPerBlock: 30, group1Blocks: 42, group1DataCw: 24, group2Blocks: 1, group2DataCw: 25 },
  "31-H": { totalDataCodewords: 793,  ecCodewordsPerBlock: 30, group1Blocks: 23, group1DataCw: 15, group2Blocks: 28, group2DataCw: 16 },
  "32-L": { totalDataCodewords: 1955, ecCodewordsPerBlock: 30, group1Blocks: 17, group1DataCw: 115, group2Blocks: 0, group2DataCw: 0 },
  "32-M": { totalDataCodewords: 1541, ecCodewordsPerBlock: 28, group1Blocks: 10, group1DataCw: 46, group2Blocks: 23, group2DataCw: 47 },
  "32-Q": { totalDataCodewords: 1115, ecCodewordsPerBlock: 30, group1Blocks: 10, group1DataCw: 24, group2Blocks: 35, group2DataCw: 25 },
  "32-H": { totalDataCodewords: 845,  ecCodewordsPerBlock: 30, group1Blocks: 19, group1DataCw: 15, group2Blocks: 35, group2DataCw: 16 },
  "33-L": { totalDataCodewords: 2071, ecCodewordsPerBlock: 30, group1Blocks: 17, group1DataCw: 115, group2Blocks: 1, group2DataCw: 116 },
  "33-M": { totalDataCodewords: 1631, ecCodewordsPerBlock: 28, group1Blocks: 14, group1DataCw: 46, group2Blocks: 21, group2DataCw: 47 },
  "33-Q": { totalDataCodewords: 1171, ecCodewordsPerBlock: 30, group1Blocks: 29, group1DataCw: 24, group2Blocks: 19, group2DataCw: 25 },
  "33-H": { totalDataCodewords: 901,  ecCodewordsPerBlock: 30, group1Blocks: 11, group1DataCw: 15, group2Blocks: 46, group2DataCw: 16 },
  "34-L": { totalDataCodewords: 2191, ecCodewordsPerBlock: 30, group1Blocks: 13, group1DataCw: 115, group2Blocks: 6, group2DataCw: 116 },
  "34-M": { totalDataCodewords: 1725, ecCodewordsPerBlock: 28, group1Blocks: 14, group1DataCw: 46, group2Blocks: 23, group2DataCw: 47 },
  "34-Q": { totalDataCodewords: 1231, ecCodewordsPerBlock: 30, group1Blocks: 44, group1DataCw: 24, group2Blocks: 7, group2DataCw: 25 },
  "34-H": { totalDataCodewords: 961,  ecCodewordsPerBlock: 30, group1Blocks: 59, group1DataCw: 16, group2Blocks: 1, group2DataCw: 17 },
  "35-L": { totalDataCodewords: 2306, ecCodewordsPerBlock: 30, group1Blocks: 12, group1DataCw: 121, group2Blocks: 7, group2DataCw: 122 },
  "35-M": { totalDataCodewords: 1812, ecCodewordsPerBlock: 28, group1Blocks: 12, group1DataCw: 47, group2Blocks: 26, group2DataCw: 48 },
  "35-Q": { totalDataCodewords: 1286, ecCodewordsPerBlock: 30, group1Blocks: 39, group1DataCw: 24, group2Blocks: 14, group2DataCw: 25 },
  "35-H": { totalDataCodewords: 986,  ecCodewordsPerBlock: 30, group1Blocks: 22, group1DataCw: 15, group2Blocks: 41, group2DataCw: 16 },
  "36-L": { totalDataCodewords: 2434, ecCodewordsPerBlock: 30, group1Blocks: 6, group1DataCw: 121, group2Blocks: 14, group2DataCw: 122 },
  "36-M": { totalDataCodewords: 1914, ecCodewordsPerBlock: 28, group1Blocks: 6, group1DataCw: 47,  group2Blocks: 34, group2DataCw: 48 },
  "36-Q": { totalDataCodewords: 1354, ecCodewordsPerBlock: 30, group1Blocks: 46, group1DataCw: 24, group2Blocks: 10, group2DataCw: 25 },
  "36-H": { totalDataCodewords: 1054, ecCodewordsPerBlock: 30, group1Blocks: 2, group1DataCw: 15,  group2Blocks: 64, group2DataCw: 16 },
  "37-L": { totalDataCodewords: 2566, ecCodewordsPerBlock: 30, group1Blocks: 17, group1DataCw: 122, group2Blocks: 4, group2DataCw: 123 },
  "37-M": { totalDataCodewords: 1992, ecCodewordsPerBlock: 28, group1Blocks: 29, group1DataCw: 46, group2Blocks: 14, group2DataCw: 47 },
  "37-Q": { totalDataCodewords: 1426, ecCodewordsPerBlock: 30, group1Blocks: 49, group1DataCw: 24, group2Blocks: 10, group2DataCw: 25 },
  "37-H": { totalDataCodewords: 1096, ecCodewordsPerBlock: 30, group1Blocks: 24, group1DataCw: 15, group2Blocks: 46, group2DataCw: 16 },
  "38-L": { totalDataCodewords: 2702, ecCodewordsPerBlock: 30, group1Blocks: 4, group1DataCw: 122, group2Blocks: 18, group2DataCw: 123 },
  "38-M": { totalDataCodewords: 2102, ecCodewordsPerBlock: 28, group1Blocks: 13, group1DataCw: 46, group2Blocks: 32, group2DataCw: 47 },
  "38-Q": { totalDataCodewords: 1502, ecCodewordsPerBlock: 30, group1Blocks: 48, group1DataCw: 24, group2Blocks: 14, group2DataCw: 25 },
  "38-H": { totalDataCodewords: 1142, ecCodewordsPerBlock: 30, group1Blocks: 42, group1DataCw: 15, group2Blocks: 32, group2DataCw: 16 },
  "39-L": { totalDataCodewords: 2812, ecCodewordsPerBlock: 30, group1Blocks: 20, group1DataCw: 117, group2Blocks: 4, group2DataCw: 118 },
  "39-M": { totalDataCodewords: 2216, ecCodewordsPerBlock: 28, group1Blocks: 40, group1DataCw: 47, group2Blocks: 7, group2DataCw: 48 },
  "39-Q": { totalDataCodewords: 1582, ecCodewordsPerBlock: 30, group1Blocks: 43, group1DataCw: 24, group2Blocks: 22, group2DataCw: 25 },
  "39-H": { totalDataCodewords: 1222, ecCodewordsPerBlock: 30, group1Blocks: 10, group1DataCw: 15, group2Blocks: 67, group2DataCw: 16 },
  "40-L": { totalDataCodewords: 2956, ecCodewordsPerBlock: 30, group1Blocks: 19, group1DataCw: 118, group2Blocks: 6, group2DataCw: 119 },
  "40-M": { totalDataCodewords: 2334, ecCodewordsPerBlock: 28, group1Blocks: 18, group1DataCw: 47, group2Blocks: 31, group2DataCw: 48 },
  "40-Q": { totalDataCodewords: 1666, ecCodewordsPerBlock: 30, group1Blocks: 34, group1DataCw: 24, group2Blocks: 34, group2DataCw: 25 },
  "40-H": { totalDataCodewords: 1276, ecCodewordsPerBlock: 30, group1Blocks: 20, group1DataCw: 15, group2Blocks: 61, group2DataCw: 16 },
};
