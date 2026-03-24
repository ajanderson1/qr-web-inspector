/**
 * QR code module classification, serpentine data placement, and codeword mapping.
 * Classifies every module in a QR grid by function and builds codeword-to-module mapping.
 */

import {
  ALIGNMENT_POSITIONS,
  FORMAT_INFO_COORDS_COPY1,
  getFormatInfoCoordsCopy2,
  getVersionInfoCoords,
  MASK_PATTERNS,
  REMAINDER_BITS,
  EC_BLOCKS,
} from './qr-constants.js';

import type {
  QRModuleType,
  ModuleCoord,
  ECBlockInfo,
} from './qr-constants.js';

export type { QRModuleType, ModuleCoord } from './qr-constants.js';
export { MODULE_COLORS, MODULE_NAMES, MODULE_DESCRIPTIONS } from './qr-constants.js';
export type { LayerVisibility } from './qr-constants.js';

// --- Types ---

export interface ModuleInfo {
  type: QRModuleType;
  isBlack: boolean;
  row: number;
  col: number;
  codewordIndex?: number;   // interleaved codeword index
  bitIndex?: number;        // bit position within codeword (0 = MSB)
}

export interface CodewordMapping {
  blockIndex: number;
  positionInBlock: number;
  isECC: boolean;
}

export interface QRStructure {
  size: number;
  version: number;
  ecLevel: string;
  maskPattern: number;
  modules: ModuleInfo[][];
  // Interleaved codeword values (data then ECC, in grid placement order)
  codewordValues: number[];
  // Module positions for each interleaved codeword index
  codewordModules: Map<number, ModuleCoord[]>;
  // Ordered data bit positions (serpentine order)
  dataBitPositions: ModuleCoord[];
  // De-interleave map: interleaved index → block/position
  deinterleaveMap: CodewordMapping[];
  // De-interleaved data codeword values (original block order, concatenated)
  deinterleavedDataCodewords: number[];
  // Counts
  totalDataCodewords: number;
  totalEccCodewords: number;
  totalCodewords: number;
  remainderBits: number;
}

// --- Main entry point ---

/**
 * Analyze a QR grid and classify every module.
 * The grid contains MASKED values (raw from the image).
 * This function unmarks data/ECC modules before assembling codeword values.
 */
export function analyzeQRGrid(
  grid: boolean[][],
  version: number,
  ecLevel: string,
  maskPattern: number,
): QRStructure {
  const size = grid.length;

  // Step 1: Build function pattern mask
  const isFunction = buildFunctionPatternMask(size, version);

  // Step 2: Get serpentine data bit positions (skipping function modules)
  const dataBitPositions = getDataModuleOrder(size, isFunction);

  // Step 3: Unmask data modules and read codeword values
  const maskFn = MASK_PATTERNS[maskPattern];
  const ecInfo = getECInfo(version, ecLevel);
  const totalBlocks = ecInfo.group1Blocks + ecInfo.group2Blocks;
  const totalCodewords = ecInfo.totalDataCodewords + totalBlocks * ecInfo.ecCodewordsPerBlock;
  const totalBits = totalCodewords * 8;
  const remainderBits = REMAINDER_BITS[version] ?? 0;

  // Read codeword values from the grid, applying unmask
  const codewordValues: number[] = [];
  const codewordModules = new Map<number, ModuleCoord[]>();

  for (let bitIdx = 0; bitIdx < dataBitPositions.length; bitIdx++) {
    const [row, col] = dataBitPositions[bitIdx];
    const cwIdx = Math.floor(bitIdx / 8);
    const bitPos = 7 - (bitIdx % 8);

    if (bitIdx >= totalBits) break; // remainder bits

    // Unmask: XOR with mask function
    let value = grid[row][col];
    if (maskFn(row, col)) {
      value = !value;
    }

    if (cwIdx >= codewordValues.length) {
      codewordValues.push(0);
    }

    if (value) {
      codewordValues[cwIdx] |= (1 << bitPos);
    }

    if (!codewordModules.has(cwIdx)) {
      codewordModules.set(cwIdx, []);
    }
    codewordModules.get(cwIdx)!.push([row, col]);
  }

  // Step 4: Build de-interleave map and de-interleaved data codewords
  const deinterleaveMap = buildDeinterleaveMap(ecInfo);
  const deinterleavedDataCodewords = deinterleaveDataCodewords(codewordValues, ecInfo);

  // Step 5: Classify all modules
  const modules = classifyModules(grid, size, version, isFunction, dataBitPositions, totalBits, ecInfo.totalDataCodewords, totalCodewords);

  return {
    size,
    version,
    ecLevel,
    maskPattern,
    modules,
    codewordValues,
    codewordModules,
    dataBitPositions,
    deinterleaveMap,
    deinterleavedDataCodewords,
    totalDataCodewords: ecInfo.totalDataCodewords,
    totalEccCodewords: totalBlocks * ecInfo.ecCodewordsPerBlock,
    totalCodewords,
    remainderBits,
  };
}

// --- Function Pattern Mask ---

/**
 * Build a boolean grid marking all function pattern positions (not data/ECC).
 */
function buildFunctionPatternMask(size: number, version: number): boolean[][] {
  const mask: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));

  // Finder patterns (7x7) + separators
  markFinderPattern(mask, 0, 0, size);                           // top-left
  markFinderPattern(mask, 0, size - 7, size);                    // top-right
  markFinderPattern(mask, size - 7, 0, size);                    // bottom-left

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    mask[6][i] = true;  // horizontal
    mask[i][6] = true;  // vertical
  }

  // Format info (2 copies) + dark module
  for (const [r, c] of FORMAT_INFO_COORDS_COPY1) {
    mask[r][c] = true;
  }
  for (const [r, c] of getFormatInfoCoordsCopy2(size)) {
    mask[r][c] = true;
  }
  // Dark module
  mask[size - 8][8] = true;

  // Version info (version >= 7)
  if (version >= 7) {
    const { copy1, copy2 } = getVersionInfoCoords(size);
    for (const [r, c] of copy1) mask[r][c] = true;
    for (const [r, c] of copy2) mask[r][c] = true;
  }

  // Alignment patterns
  const alignCenters = getAllAlignmentCenters(version, size);
  for (const [cr, cc] of alignCenters) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        mask[cr + dr][cc + dc] = true;
      }
    }
  }

  return mask;
}

/**
 * Mark a 7x7 finder pattern and its 1-module separator in the mask.
 */
function markFinderPattern(mask: boolean[][], startRow: number, startCol: number, size: number): void {
  // 7x7 pattern
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const mr = startRow + r;
      const mc = startCol + c;
      if (mr >= 0 && mr < size && mc >= 0 && mc < size) {
        mask[mr][mc] = true;
      }
    }
  }

  // Separator: 1 module wide on the inner-facing sides
  // Top-left finder: separator on right (col 7) and bottom (row 7)
  // Top-right finder: separator on left (col size-8) and bottom (row 7)
  // Bottom-left finder: separator on right (col 7) and top (row size-8)
  for (let i = 0; i < 8; i++) {
    // horizontal separator
    const sepRow = startRow === 0 ? 7 : startRow - 1;
    if (sepRow >= 0 && sepRow < size) {
      const c = startCol + i;
      if (c >= 0 && c < size) mask[sepRow][c] = true;
    }
    // Also the extra column for the row of the separator
    const sepCol = startCol === 0 ? 7 : startCol - 1;
    if (sepCol >= 0 && sepCol < size) {
      const r = startRow + i;
      if (r >= 0 && r < size) mask[r][sepCol] = true;
    }
  }
  // Corner of separator
  const sepRow = startRow === 0 ? 7 : startRow - 1;
  const sepCol = startCol === 0 ? 7 : startCol - 1;
  if (sepRow >= 0 && sepRow < size && sepCol >= 0 && sepCol < size) {
    mask[sepRow][sepCol] = true;
  }
}

/**
 * Get all alignment pattern centers, skipping ones that overlap finder patterns.
 */
function getAllAlignmentCenters(version: number, size: number): ModuleCoord[] {
  const coords = ALIGNMENT_POSITIONS[version];
  if (!coords || coords.length === 0) return [];
  const centers: ModuleCoord[] = [];
  for (const r of coords) {
    for (const c of coords) {
      // Skip if overlapping any finder pattern (top-left, top-right, bottom-left)
      if (r <= 8 && c <= 8) continue;
      if (r <= 8 && c >= size - 8) continue;
      if (r >= size - 8 && c <= 8) continue;
      centers.push([r, c]);
    }
  }
  return centers;
}

// --- Serpentine Data Placement ---

/**
 * Get ordered (row, col) positions for all data modules using the serpentine algorithm.
 * Nayuki's algorithm: 2-module-wide strips, right-to-left, alternating up/down.
 */
function getDataModuleOrder(size: number, isFunction: boolean[][]): ModuleCoord[] {
  const result: ModuleCoord[] = [];

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // Skip timing column

    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;

        if (row >= 0 && row < size && col >= 0 && col < size && !isFunction[row][col]) {
          result.push([row, col]);
        }
      }
    }
  }

  return result;
}

// --- Module Classification ---

/**
 * Classify all modules in the grid by their function type.
 */
function classifyModules(
  grid: boolean[][],
  size: number,
  version: number,
  isFunction: boolean[][],
  dataBitPositions: ModuleCoord[],
  totalDataBits: number,
  totalDataCodewords: number,
  totalCodewords: number,
): ModuleInfo[][] {
  const modules: ModuleInfo[][] = Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => ({
      type: 'padding' as QRModuleType,
      isBlack: grid[row][col],
      row,
      col,
    }))
  );

  // 1. Finder patterns + separators
  markFinderRegion(modules, 0, 0, size);
  markFinderRegion(modules, 0, size - 7, size);
  markFinderRegion(modules, size - 7, 0, size);

  // 2. Alignment patterns
  const alignCenters = getAllAlignmentCenters(version, size);
  for (const [cr, cc] of alignCenters) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        modules[cr + dr][cc + dc].type = 'alignment';
      }
    }
  }

  // 3. Timing patterns
  for (let i = 8; i < size - 8; i++) {
    modules[6][i].type = 'timing';
    modules[i][6].type = 'timing';
  }

  // 4. Format info + dark module
  for (const [r, c] of FORMAT_INFO_COORDS_COPY1) {
    modules[r][c].type = 'format';
  }
  for (const [r, c] of getFormatInfoCoordsCopy2(size)) {
    modules[r][c].type = 'format';
  }
  modules[size - 8][8].type = 'format'; // dark module

  // 5. Version info
  if (version >= 7) {
    const { copy1, copy2 } = getVersionInfoCoords(size);
    for (const [r, c] of copy1) modules[r][c].type = 'format';
    for (const [r, c] of copy2) modules[r][c].type = 'format';
  }

  // 6. Data, ECC, and remainder via serpentine positions
  for (let bitIdx = 0; bitIdx < dataBitPositions.length; bitIdx++) {
    const [row, col] = dataBitPositions[bitIdx];
    const cwIdx = Math.floor(bitIdx / 8);

    if (bitIdx >= totalDataBits + (REMAINDER_BITS[version] ?? 0)) {
      // Past all codewords and remainder — should not happen, but safety
      break;
    }

    if (bitIdx >= totalDataBits) {
      // Remainder bits
      modules[row][col].type = 'padding';
    } else if (cwIdx < totalDataCodewords) {
      modules[row][col].type = 'data';
      modules[row][col].codewordIndex = cwIdx;
      modules[row][col].bitIndex = bitIdx % 8;
    } else if (cwIdx < totalCodewords) {
      modules[row][col].type = 'ecc';
      modules[row][col].codewordIndex = cwIdx;
      modules[row][col].bitIndex = bitIdx % 8;
    } else {
      modules[row][col].type = 'padding';
    }
  }

  // Any remaining non-function modules not covered by serpentine are padding
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!isFunction[row][col] && modules[row][col].type === 'padding') {
        // Already classified as padding, that's correct
      }
    }
  }

  return modules;
}

/**
 * Mark a finder pattern region (7x7 + separator) as 'finder'.
 */
function markFinderRegion(modules: ModuleInfo[][], startRow: number, startCol: number, size: number): void {
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const mr = startRow + r;
      const mc = startCol + c;
      if (mr >= 0 && mr < size && mc >= 0 && mc < size) {
        modules[mr][mc].type = 'finder';
      }
    }
  }

  // Separator
  for (let i = 0; i < 8; i++) {
    const sepRow = startRow === 0 ? 7 : startRow - 1;
    if (sepRow >= 0 && sepRow < size) {
      const c = startCol + i;
      if (c >= 0 && c < size) modules[sepRow][c].type = 'finder';
    }
    const sepCol = startCol === 0 ? 7 : startCol - 1;
    if (sepCol >= 0 && sepCol < size) {
      const r = startRow + i;
      if (r >= 0 && r < size) modules[r][sepCol].type = 'finder';
    }
  }
  const sepRow = startRow === 0 ? 7 : startRow - 1;
  const sepCol = startCol === 0 ? 7 : startCol - 1;
  if (sepRow >= 0 && sepRow < size && sepCol >= 0 && sepCol < size) {
    modules[sepRow][sepCol].type = 'finder';
  }
}

// --- De-interleaving ---

/**
 * Build the de-interleave map: for each interleaved codeword position,
 * returns the block index and position within that block.
 */
function buildDeinterleaveMap(ecInfo: ECBlockInfo): CodewordMapping[] {
  const blocks: { dataLen: number; eccLen: number }[] = [];

  for (let i = 0; i < ecInfo.group1Blocks; i++) {
    blocks.push({ dataLen: ecInfo.group1DataCw, eccLen: ecInfo.ecCodewordsPerBlock });
  }
  for (let i = 0; i < ecInfo.group2Blocks; i++) {
    blocks.push({ dataLen: ecInfo.group2DataCw, eccLen: ecInfo.ecCodewordsPerBlock });
  }

  const map: CodewordMapping[] = [];

  // Data codewords interleaving
  const maxDataLen = Math.max(...blocks.map(b => b.dataLen));
  for (let i = 0; i < maxDataLen; i++) {
    for (let blockIdx = 0; blockIdx < blocks.length; blockIdx++) {
      if (i < blocks[blockIdx].dataLen) {
        map.push({ blockIndex: blockIdx, positionInBlock: i, isECC: false });
      }
    }
  }

  // ECC codewords interleaving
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

/**
 * De-interleave data codewords from interleaved order back to original block order.
 * Returns concatenated data codewords (block 0 data, block 1 data, ...).
 */
function deinterleaveDataCodewords(interleavedValues: number[], ecInfo: ECBlockInfo): number[] {
  const blocks: { dataLen: number }[] = [];
  for (let i = 0; i < ecInfo.group1Blocks; i++) {
    blocks.push({ dataLen: ecInfo.group1DataCw });
  }
  for (let i = 0; i < ecInfo.group2Blocks; i++) {
    blocks.push({ dataLen: ecInfo.group2DataCw });
  }

  // Allocate block data arrays
  const blockData: number[][] = blocks.map(b => new Array(b.dataLen).fill(0));

  // Walk the interleaving pattern and place each data codeword back
  let interleavedIdx = 0;
  const maxDataLen = Math.max(...blocks.map(b => b.dataLen));

  for (let i = 0; i < maxDataLen; i++) {
    for (let blockIdx = 0; blockIdx < blocks.length; blockIdx++) {
      if (i < blocks[blockIdx].dataLen) {
        if (interleavedIdx < interleavedValues.length) {
          blockData[blockIdx][i] = interleavedValues[interleavedIdx];
        }
        interleavedIdx++;
      }
    }
  }

  // Concatenate all blocks' data
  return blockData.flat();
}

// --- Helpers ---

function getECInfo(version: number, ecLevel: string): ECBlockInfo {
  const key = `${version}-${ecLevel}`;
  const info = EC_BLOCKS[key];
  if (!info) {
    throw new Error(`Unknown QR version/EC level: ${key}`);
  }
  return info;
}

// --- Codeword Outline ---

/**
 * Compute an outline path around a group of adjacent modules.
 * Returns an SVG-style path string. Ported from Aztec Inspector.
 */
export function computeCodewordOutline(modules: ModuleCoord[]): { path: string } | null {
  if (modules.length === 0) return null;

  // Build a set of occupied cells
  const occupied = new Set<string>();
  for (const [row, col] of modules) {
    occupied.add(`${row},${col}`);
  }

  // Collect boundary edges
  const edges: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  for (const [row, col] of modules) {
    // Top edge
    if (!occupied.has(`${row - 1},${col}`)) {
      edges.push({ x1: col, y1: row, x2: col + 1, y2: row });
    }
    // Bottom edge
    if (!occupied.has(`${row + 1},${col}`)) {
      edges.push({ x1: col, y1: row + 1, x2: col + 1, y2: row + 1 });
    }
    // Left edge
    if (!occupied.has(`${row},${col - 1}`)) {
      edges.push({ x1: col, y1: row, x2: col, y2: row + 1 });
    }
    // Right edge
    if (!occupied.has(`${row},${col + 1}`)) {
      edges.push({ x1: col + 1, y1: row, x2: col + 1, y2: row + 1 });
    }
  }

  if (edges.length === 0) return null;

  // Build path by connecting edges
  const pathParts: string[] = [];
  const used = new Set<number>();

  for (let startIdx = 0; startIdx < edges.length; startIdx++) {
    if (used.has(startIdx)) continue;

    const start = edges[startIdx];
    used.add(startIdx);
    pathParts.push(`M${start.x1} ${start.y1}`);
    pathParts.push(`L${start.x2} ${start.y2}`);

    let currentX = start.x2;
    let currentY = start.y2;
    const endX = start.x1;
    const endY = start.y1;

    let safety = edges.length + 1;
    while ((currentX !== endX || currentY !== endY) && safety-- > 0) {
      let found = false;
      for (let i = 0; i < edges.length; i++) {
        if (used.has(i)) continue;
        const e = edges[i];
        if (e.x1 === currentX && e.y1 === currentY) {
          used.add(i);
          pathParts.push(`L${e.x2} ${e.y2}`);
          currentX = e.x2;
          currentY = e.y2;
          found = true;
          break;
        }
        if (e.x2 === currentX && e.y2 === currentY) {
          used.add(i);
          pathParts.push(`L${e.x1} ${e.y1}`);
          currentX = e.x1;
          currentY = e.y1;
          found = true;
          break;
        }
      }
      if (!found) break;
    }

    pathParts.push('Z');
  }

  return { path: pathParts.join('') };
}
