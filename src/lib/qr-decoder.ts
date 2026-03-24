/**
 * QR code decoder using zxing-wasm with perspective correction and grid extraction.
 * Ported from aztec-decoder.ts, adapted for QR code format.
 */

import { readBarcodes, type ReaderOptions, type ReadResult } from 'zxing-wasm/reader';

// Debug mode flag
let debugMode = false;

export function setDebugMode(enabled: boolean): void {
  debugMode = enabled;
}

function debugLog(stage: string, ...args: unknown[]): void {
  if (debugMode) {
    console.log(`[QR DEBUG] ${stage}:`, ...args);
  }
}

export interface Position {
  topLeft: { x: number; y: number };
  topRight: { x: number; y: number };
  bottomRight: { x: number; y: number };
  bottomLeft: { x: number; y: number };
}

export interface QRDecodeResult {
  text: string;
  bytes: Uint8Array;
  position: Position;
  version: number;
  ecLevel: string;
  maskPattern: number;
  rawResult: ReadResult;
}

export type DecodeResult =
  | { success: true; qr: QRDecodeResult; imageData: ImageData }
  | { success: false; error: string };

export interface GridExtractionResult {
  grid: boolean[][];
  normalizedImage: ImageData;
}

/**
 * Load an image file and return ImageData.
 */
export async function loadImage(file: File): Promise<ImageData> {
  // Validate file size (20MB max)
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image file too large (max 20MB)');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      // Validate dimensions
      if (img.width > 10000 || img.height > 10000) {
        URL.revokeObjectURL(url);
        reject(new Error('Image dimensions too large (max 10000x10000)'));
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, img.width, img.height);
      URL.revokeObjectURL(url);
      resolve(imageData);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };

    img.src = url;
  });
}

/**
 * Load an image from a URL and return ImageData.
 */
export async function loadImageFromUrl(url: string): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, img.width, img.height);
      resolve(imageData);
    };

    img.onerror = () => {
      reject(new Error('Failed to load image from URL'));
    };

    img.src = url;
  });
}

/**
 * Decode a QR code from ImageData using ZXing WASM.
 */
export async function decodeQR(imageData: ImageData): Promise<DecodeResult> {
  const options: ReaderOptions = {
    formats: ['QRCode'],
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    maxNumberOfSymbols: 1,
  };

  try {
    const results = await readBarcodes(imageData, options);

    if (results.length === 0) {
      return { success: false, error: 'No QR code found in image' };
    }

    const result = results[0];
    const pos = result.position;

    // Extract QR metadata from result properties and extra JSON
    // ZXing provides ecLevel and version as top-level ReadResult properties.
    // The mask pattern (DataMask) is in the extra JSON string.
    let version = 0;
    let ecLevel = '';
    let maskPattern = 0;

    // ecLevel is a direct property on ReadResult ("L", "M", "Q", "H")
    if (result.ecLevel) {
      ecLevel = result.ecLevel;
    }

    // version is a deprecated but available direct property (string like "17")
    if (result.version && result.version !== '') {
      version = parseInt(result.version, 10);
    }

    // DataMask is in the extra JSON
    try {
      const extra = JSON.parse(result.extra || '{}');
      if (extra.DataMask !== undefined) {
        maskPattern = typeof extra.DataMask === 'number' ? extra.DataMask : parseInt(extra.DataMask, 10);
      }
      // Fallback: get version/ecLevel from extra if not on top-level
      if (version === 0 && extra.Version) {
        version = parseInt(extra.Version, 10);
      }
      if (!ecLevel && extra.ECLevel) {
        ecLevel = extra.ECLevel;
      }
      debugLog('EXTRA', { ecLevel, version, maskPattern, extra });
    } catch {
      debugLog('WARN', 'Failed to parse extra JSON');
    }

    // Last resort: derive version from symbol size
    if (version === 0 && result.symbol) {
      version = (result.symbol.width - 17) / 4;
    }

    debugLog('DECODE', {
      text: result.text.substring(0, 50) + '...',
      version,
      ecLevel,
      maskPattern,
      symbolSize: result.symbol ? `${result.symbol.width}x${result.symbol.height}` : 'N/A',
    });

    return {
      success: true,
      qr: {
        text: result.text,
        bytes: result.bytes,
        position: {
          topLeft: { x: pos.topLeft.x, y: pos.topLeft.y },
          topRight: { x: pos.topRight.x, y: pos.topRight.y },
          bottomRight: { x: pos.bottomRight.x, y: pos.bottomRight.y },
          bottomLeft: { x: pos.bottomLeft.x, y: pos.bottomLeft.y },
        },
        version,
        ecLevel,
        maskPattern,
        rawResult: result,
      },
      imageData,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unknown decoding error',
    };
  }
}

/**
 * Extract a normalized binary grid from the barcode region using perspective transform.
 * The grid contains the MASKED values (raw from the image) — unmasking happens in qr-structure.ts.
 */
export function extractNormalizedGrid(
  imageData: ImageData,
  position: Position,
  outputSize: number,
): GridExtractionResult {
  let { topLeft, topRight, bottomRight, bottomLeft } = position;

  debugLog('GRID STAGE 1', 'Original corners', { topLeft, topRight, bottomRight, bottomLeft });

  // Normalize corner ordering by quadrant relative to centroid
  const corners = [topLeft, topRight, bottomRight, bottomLeft];
  const cx = corners.reduce((s, c) => s + c.x, 0) / 4;
  const cy = corners.reduce((s, c) => s + c.y, 0) / 4;

  const classified = corners.map(c => ({
    corner: c,
    isLeft: c.x < cx,
    isTop: c.y < cy,
  }));

  topLeft = classified.find(c => c.isLeft && c.isTop)?.corner || topLeft;
  topRight = classified.find(c => !c.isLeft && c.isTop)?.corner || topRight;
  bottomRight = classified.find(c => !c.isLeft && !c.isTop)?.corner || bottomRight;
  bottomLeft = classified.find(c => c.isLeft && !c.isTop)?.corner || bottomLeft;

  debugLog('GRID STAGE 2', 'Normalized corners', { topLeft, topRight, bottomRight, bottomLeft });

  // Perspective transform using homography (maps dest square → source quadrilateral)
  const H = computeHomography(
    [topLeft, topRight, bottomRight, bottomLeft],
    [
      { x: 0, y: 0 },
      { x: outputSize - 1, y: 0 },
      { x: outputSize - 1, y: outputSize - 1 },
      { x: 0, y: outputSize - 1 },
    ]
  );

  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d')!;
  const destImageData = ctx.createImageData(outputSize, outputSize);
  const srcData = imageData.data;
  const destData = destImageData.data;

  for (let dy = 0; dy < outputSize; dy++) {
    for (let dx = 0; dx < outputSize; dx++) {
      const w = H[6] * dx + H[7] * dy + H[8];
      const sx = (H[0] * dx + H[1] * dy + H[2]) / w;
      const sy = (H[3] * dx + H[4] * dy + H[5]) / w;
      const sx0 = Math.floor(sx);
      const sy0 = Math.floor(sy);

      if (sx0 >= 0 && sx0 < imageData.width && sy0 >= 0 && sy0 < imageData.height) {
        const srcIdx = (sy0 * imageData.width + sx0) * 4;
        const destIdx = (dy * outputSize + dx) * 4;
        destData[destIdx] = srcData[srcIdx];
        destData[destIdx + 1] = srcData[srcIdx + 1];
        destData[destIdx + 2] = srcData[srcIdx + 2];
        destData[destIdx + 3] = 255;
      }
    }
  }

  ctx.putImageData(destImageData, 0, 0);

  debugLog('GRID STAGE 3', 'Perspective transform complete');

  return { grid: extractBinaryGrid(destImageData, outputSize), normalizedImage: destImageData };
}

/**
 * Extract a binary grid from normalized image using Otsu thresholding.
 * Grid size is derived from the QR version (known from ZXing metadata).
 */
export function extractBinaryGridForVersion(
  normalizedImage: ImageData,
  gridSize: number,
): boolean[][] {
  const outputSize = normalizedImage.width;
  const data = normalizedImage.data;
  const threshold = calculateOtsuThreshold(normalizedImage);
  const moduleSize = outputSize / gridSize;
  const grid: boolean[][] = [];

  for (let row = 0; row < gridSize; row++) {
    const gridRow: boolean[] = [];
    for (let col = 0; col < gridSize; col++) {
      // Sample at module center with 0.5px margin for boundary modules
      const x = Math.floor((col + 0.5) * moduleSize);
      const y = Math.floor((row + 0.5) * moduleSize);

      if (x >= 0 && x < outputSize && y >= 0 && y < outputSize) {
        const idx = (y * outputSize + x) * 4;
        const luminance = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        gridRow.push(luminance < threshold);
      } else {
        gridRow.push(false);
      }
    }
    grid.push(gridRow);
  }

  return grid;
}

// --- Internal helpers ---

/**
 * Extract binary grid using auto-detected grid size from the normalized image.
 */
function extractBinaryGrid(imageData: ImageData, outputSize: number): boolean[][] {
  // For QR codes, we extract a dense pixel grid. The caller will resample
  // at the correct module positions using extractBinaryGridForVersion.
  // Here we produce a raw binarized image for fallback.
  const data = imageData.data;
  const threshold = calculateOtsuThreshold(imageData);
  const grid: boolean[][] = [];

  // Use outputSize as the grid dimension (1:1 pixel mapping)
  for (let y = 0; y < outputSize; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < outputSize; x++) {
      const idx = (y * outputSize + x) * 4;
      const luminance = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      row.push(luminance < threshold);
    }
    grid.push(row);
  }

  return grid;
}

/**
 * Compute Otsu's threshold for binarization.
 */
function calculateOtsuThreshold(imageData: ImageData): number {
  const data = imageData.data;
  const histogram = new Array(256).fill(0);
  const total = imageData.width * imageData.height;

  for (let i = 0; i < data.length; i += 4) {
    const luminance = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    histogram[luminance]++;
  }

  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i];

  let sumB = 0;
  let wB = 0;
  let maxVariance = 0;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * histogram[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const variance = wB * wF * (mB - mF) * (mB - mF);

    if (variance > maxVariance) {
      maxVariance = variance;
      threshold = t;
    }
  }

  return threshold;
}

/**
 * Compute a 3x3 homography matrix mapping dest→src (inverse).
 * Ported from aztec-decoder.ts.
 */
function computeHomography(
  src: Array<{ x: number; y: number }>,
  dst: Array<{ x: number; y: number }>
): number[] {
  const A: number[][] = [];

  for (let i = 0; i < 4; i++) {
    const dx = dst[i].x, dy = dst[i].y;
    const sx = src[i].x, sy = src[i].y;
    A.push([dx, dy, 1, 0, 0, 0, -dx * sx, -dy * sx, -sx]);
    A.push([0, 0, 0, dx, dy, 1, -dx * sy, -dy * sy, -sy]);
  }

  const M: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 8; i++) {
    M.push(A[i].slice(0, 8));
    b.push(-A[i][8]);
  }

  const h = solveLinearSystem(M, b);
  if (!h) {
    debugLog('WARN', 'Homography solve failed, using fallback');
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }

  return [...h, 1];
}

/**
 * Solve Ax=b via Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = A.length;
  const aug: number[][] = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(aug[col][col]);
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(aug[row][col]) > maxVal) {
        maxVal = Math.abs(aug[row][col]);
        maxRow = row;
      }
    }

    if (maxRow !== col) {
      [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];
    }

    if (Math.abs(aug[col][col]) < 1e-10) return null;

    for (let row = col + 1; row < n; row++) {
      const factor = aug[row][col] / aug[col][col];
      for (let j = col; j <= n; j++) {
        aug[row][j] -= factor * aug[col][j];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = aug[row][n];
    for (let col = row + 1; col < n; col++) {
      sum -= aug[row][col] * x[col];
    }
    x[row] = sum / aug[row][row];
  }

  return x;
}
