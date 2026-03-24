---
title: "feat: QR Web Inspector"
type: feat
status: active
date: 2026-03-24
origin: docs/brainstorms/2026-03-24-qr-web-inspector-requirements.md
deepened: 2026-03-24
---

# feat: QR Web Inspector

## Enhancement Summary

**Deepened on:** 2026-03-24
**Sections enhanced:** 8 phases + architecture + risk analysis
**Review agents used:** TypeScript reviewer, Architecture strategist, Performance oracle, Security sentinel, Frontend races reviewer, Code simplicity reviewer, Canvas best practices researcher, QR encoding researcher

### Key Improvements
1. **Critical: Explicit unmasking step** added to pipeline — grid values must be XOR'd with mask pattern before assembling codewords (identified by architecture review)
2. **Critical: Pipeline race guard** — use monotonic request ID ref to prevent stale decode results from overwriting newer ones (identified by races review)
3. **Critical: Security — redact sensitive data** in docs before committing (TOTP key, email, Stripe ID in tickets_raw.json)
4. **Performance: Canvas optimizations** — cache codeword outlines, gate onHover on actual module change, pre-compute RGBA colors, batch grid lines
5. **TypeScript: Tighter types** — `ModuleCoord` labeled tuple, `satisfies` on all Record constants, `ParseResult` discriminated union for PassengerBarcode parser
6. **Simplification: Collapse CodewordInfo** from 6 to 4 variants (character, overhead, ecc, padding); stub Kanji/ECI modes instead of full implementation

### New Considerations Discovered
- QR codeword de-interleaving requires dual representation (interleaved for grid visualization, de-interleaved for data decoding)
- WASM should be eagerly initialized on app load to eliminate 100-500ms cold-start
- CSP policy should NOT copy third-party analytics domains from Aztec Inspector
- `ResizeObserver` needed for canvas to handle browser window resize
- Sample QR images contain real user identifiers — consider generating synthetic samples

## Overview

Build an interactive web tool for visualizing and debugging QR barcodes — specifically Edinburgh Trams PassengerBarcode QR codes. Sister project to the [Aztec Web Inspector](/Users/ajanderson/GitHub/repos/aztec-web-inspector), replicating its architecture and UX patterns for the QR code format with a domain-specific payload parser.

Upload/drag-drop a QR code image → decode it → render an interactive color-coded module grid → hover over modules to see what they encode.

## Problem Statement

Edinburgh Trams mobile tickets use PassengerBarcode QR codes that encode structured payloads (JSON identity, ECDSA signature, live TOTP). No tool exists to visualize QR module structure or decode PassengerBarcode fields. The existing Aztec Web Inspector proves this concept for Aztec barcodes — this project ports it to QR codes. (see origin: `docs/brainstorms/2026-03-24-qr-web-inspector-requirements.md`)

## Proposed Solution

Port the Aztec Inspector architecture (React 19 + Vite + TypeScript + Tailwind v4) to QR codes. Build a QR-specific module classifier and data placement mapper. Add a PassengerBarcode payload parser as the domain-specific InfoPanel feature.

Key decision from origin: **PassengerBarcode is first-class** — the InfoPanel is tailored to display PassengerBarcode fields. Non-PassengerBarcode QR codes fall back to QR metadata + raw text display (matching the Aztec Inspector's InfoPanel pattern).

## Technical Approach

### Architecture

Replicate the Aztec Inspector's proven architecture with QR-specific internals:

```
src/
  main.tsx                        # React entry (StrictMode + createRoot)
  index.css                       # Tailwind v4 import + dark mode + scrollbar
  App.tsx                         # State management, pipeline orchestration, layout
  components/
    QRCanvas.tsx                  # Dual-canvas rendering, zoom/pan, hover, tooltips
    ControlPanel.tsx              # Layer visibility toggles
    InfoPanel.tsx                 # QR metadata + PassengerBarcode breakdown
    ModuleTooltip.tsx             # Follow-cursor tooltip with contextual sections
    ThemeToggle.tsx               # Light/dark/system segmented control
  hooks/
    useTheme.ts                   # Theme with localStorage persistence
  lib/
    qr-decoder.ts                 # ZXing WASM integration, image loading, grid extraction
    qr-decoder.test.ts            # Grid extraction tests
    qr-structure.ts               # QR module classification, codeword mapping
    qr-structure.test.ts          # Module classification tests
    qr-data-decoder.ts            # QR data mode decoding (Numeric/Alphanumeric/Byte/Kanji)
    qr-data-decoder.test.ts       # Data decoder tests
    passenger-barcode.ts          # PassengerBarcode format parser
    passenger-barcode.test.ts     # Parser tests
public/
  samples/
    sample-1.png ... sample-5.png # Renamed from CleanShot filenames
  favicon.svg
test/
  fixtures/                       # Test barcode images
```

### Pipeline (mirrors Aztec Inspector)

```
Image Upload/Drag/Sample Click
  ↓
loadImage(file) → ImageData
  ↓
decodeQR(imageData) → ZXing WASM detection (format: 'QRCode')
  ↓
extractNormalizedGrid(imageData, position, outputSize, symbol)
  → Perspective correction via homography
  → Otsu binarization
  → boolean[][] grid (MASKED — raw from image)
  ↓
analyzeQRGrid(grid, version, ecLevel, maskPattern)
  → Module classification (finder/alignment/timing/format/version-info/data/ecc/padding)
  → Data placement serpentine traversal
  → ★ UNMASK data modules (XOR with mask pattern function) ★
  → Assemble unmasked codeword values
  → Codeword de-interleaving (interleaved → original block order)
  → QRStructure (contains BOTH interleaved and de-interleaved views)
  ↓
decodeQRData(deinterleavedDataCodewords, version)
  → Mode indicator parsing (Numeric/Alphanumeric/Byte/Kanji/ECI)
  → Character-level CodewordInfo[] for hover mapping
  ↓
parsePassengerBarcode(decodedText)
  → Structured payload breakdown (or null for non-PassengerBarcode)
  ↓
Render (QRCanvas) + Display (InfoPanel)
```

#### Research Insights: Pipeline Architecture

**Unmasking step (Architecture review — HIGH priority):** The Aztec Inspector did not need an unmasking step because Aztec codes are not masked. QR codes apply one of 8 mask patterns to data/ECC modules. The grid extracted from the image is *masked*. Before assembling codeword values, each data/ECC module bit must be XOR'd with the mask function result: `unmaskedBit = gridBit XOR maskFunction(row, col)`. This is the single most likely source of bugs — without it, every data bit could be wrong but the module classification overlay would look correct.

**Dual codeword representation (Architecture review):** The data decoder must receive codewords in *de-interleaved* order (original block sequence, concatenated), because mode indicators and data segments are written contiguously across the de-interleaved stream. However, the *interleaved* codeword order is what maps to contiguous module groups on the grid. Both representations must coexist in `QRStructure`:
- `interleavedCodewords[]` — for codeword-level hover (cyan highlight shows contiguous modules)
- `deinterleavedDataCodewords[]` — for data decoding (feeds into `decodeQRData`)

**Pipeline race guard (Races review — CRITICAL):** Use a monotonic request ID ref to prevent stale decode results:
```typescript
const pipelineIdRef = useRef(0);
const processImageData = useCallback(async (imageData: ImageData) => {
  const thisId = ++pipelineIdRef.current;
  setIsLoading(true);
  // ... after each await, check: if (pipelineIdRef.current !== thisId) return;
}, []);
```

**WASM eager initialization (Performance review):** Pre-initialize ZXing WASM on app mount, not on first decode. This eliminates 100-500ms cold-start:
```typescript
const wasmReadyRef = useRef<Promise<void> | null>(null);
useEffect(() => { wasmReadyRef.current = initializeZXing(); }, []);
```

### Implementation Phases

#### Phase 1: Project Scaffolding & Infrastructure

**Goal:** Bootable React app with the Aztec Inspector's exact toolchain.

- [ ] Initialize Vite + React + TypeScript project (`npm create vite@latest . -- --template react-ts`)
- [ ] Install dependencies matching Aztec Inspector versions:
  - `react@^19.2.0`, `react-dom@^19.2.0`
  - `zxing-wasm@^2.2.4`
  - `lucide-react@^0.563.0`
  - `tailwindcss@^4.1.18`, `@tailwindcss/vite@^4.1.18`
  - `vitest@^4.0.18`, `jsdom@^28.0.0`
  - `typescript@~5.9.3`
  - `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`
- [ ] Configure `vite.config.ts` with `react()`, `tailwindcss()`, and `optimizeDeps: { exclude: ['zxing-wasm'] }`
- [ ] Configure `vitest.config.ts` with jsdom, globals, includes
- [ ] Configure `tsconfig.json` with project references (app + node), matching Aztec settings
- [ ] Configure `eslint.config.js` flat config matching Aztec
- [ ] Set up `src/index.css` with Tailwind v4 import, dark variant, scrollbar styles
- [ ] Create `index.html` with CSP allowing `wasm-unsafe-eval` and `worker-src 'self' blob:`
- [ ] Rename sample images: `CleanShot 2026-03-24 at 15.00.32@2x.png` → `sample-1.png`, etc.
- [ ] Create favicon.svg (grid icon, QR-themed)
- [ ] Verify `npm run dev`, `npm run build`, `npm run lint` all pass
- [ ] Redact sensitive data in `docs/` files before committing (see Security Insights below)

**Files:** `package.json`, `vite.config.ts`, `vitest.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `eslint.config.js`, `index.html`, `src/main.tsx`, `src/index.css`, `public/favicon.svg`

#### Research Insights: Phase 1

**Security (HIGH — before first commit):**
- `docs/tickets_raw.json` contains real PII: email (`ajanderson1@yahoo.com`), Stripe charge ID, TOTP secret key, MongoDB user ID. Add to `.gitignore` or redact before committing.
- `docs/barcode_analysis_2026-03-24.json` contains the same TOTP key and user identifiers. Redact or gitignore.
- Sample QR images in `public/samples/` encode real user identifiers. Consider generating synthetic samples with fabricated payload data.

**CSP policy (Security review):** Do NOT copy third-party analytics domains from Aztec Inspector. Minimal CSP:
```html
<meta http-equiv="Content-Security-Policy" content="
  default-src 'self';
  script-src 'self' 'wasm-unsafe-eval';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:;
  worker-src 'self' blob:;
  frame-ancestors 'none';
  base-uri 'self';
">
```

**ESLint (Security review):** Add `"react/no-danger": "error"` to prevent `dangerouslySetInnerHTML` usage — ensures decoded QR content is never rendered as raw HTML.

#### Phase 2: ZXing WASM Integration & Grid Extraction (`qr-decoder.ts`)

**Goal:** Decode QR images and extract normalized module grids.

Port from `aztec-decoder.ts`, changing:
- ZXing format: `'QRCode'` instead of `'Aztec'`
- Extract QR metadata from `result.extra` JSON: `{ DataMask, Version, ECLevel }`
- Use `result.symbol` for grid dimensions as validation
- Same homography-based perspective correction pipeline
- Same Otsu binarization and grid sampling

- [ ] `loadImage(file: File): Promise<ImageData>` — File → canvas → ImageData
- [ ] `decodeQR(imageData: ImageData): Promise<QRDecodeResult>` — ZXing WASM with `formats: ['QRCode']`, extract version/ecLevel/maskPattern from `extra` JSON
- [ ] `extractNormalizedGrid(imageData, position, outputSize, symbol?)` — Homography + binarization + grid sampling (port from Aztec)
- [ ] `setDebugMode(enabled: boolean)` — Toggle verbose console logging
- [ ] Types: `QRDecodeResult`, `GridExtractionResult`, `PipelineDebugInfo`
- [ ] Tests: Grid extraction from synthetic QR patterns, corner normalization

**Key difference from Aztec:** ZXing returns `extra` JSON string for QR metadata, not separate fields. Parse with `JSON.parse(result.extra || '{}')`. The `result.symbol` grid is the demasked grid — but we need the masked (raw image) grid for visualization, so we must sample from the image, not use `symbol.data`.

**Critical learning (from `docs/solutions/logic-errors/aztec-grid-size-detection.md`):** Use ZXing for structural metadata (version, EC level, mask). Sample actual module values from the image, not from `symbol.data` (which is regenerated). Add 0.5px edge margins for boundary modules.

**Files:** `src/lib/qr-decoder.ts`, `src/lib/qr-decoder.test.ts`

#### Research Insights: Phase 2

**ZXing WASM QR-specific API (Framework research):**
```typescript
import { readBarcodes } from 'zxing-wasm/reader'; // NOT readBarcodesFromImageData (deprecated)
const results = await readBarcodes(imageData, {
  formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1,
});
// QR metadata from extra JSON:
const extra = JSON.parse(result.extra || '{}');
const version = parseInt(extra.Version);     // 1-40
const ecLevel = extra.ECLevel;               // "L", "M", "Q", "H"
const maskPattern = extra.DataMask;           // 0-7
// result.symbol.data is DEMASKED — do NOT use for visualization
// result.position gives 4 corner coordinates for homography
```

**Fallback if `extra` is missing (Architecture review):** If ZXing's `extra` JSON is unavailable, derive version from grid size (`version = (size - 17) / 4`), decode format info from the grid at known bit positions using BCH comparison against all 32 valid format strings.

**Image validation (Security review):** Add maximum file size check (20MB) and image dimension validation (reject > 10000x10000) before processing to prevent browser tab crash from maliciously large images.

#### Phase 3: QR Module Classification (`qr-structure.ts`)

**Goal:** Classify every module in the grid by function, build codeword-to-module mapping.

This is the most QR-specific and technically complex file. Reference: `docs/qr-spec-reference.md`.

**Module types (8 total, adapted from origin R3 + SpecFlow analysis):**

| Color  | Type         | Description                               |
|--------|-------------|-------------------------------------------|
| Orange | finder      | 3 finder patterns (7x7) + separators      |
| Red    | alignment   | Alignment patterns (5x5, version 2+)      |
| Green  | timing      | Timing patterns (row 6 + col 6)           |
| Blue   | format      | Format info (15 bits × 2) + dark module + version info (versions 7+) |
| Yellow | data        | Encoded payload codewords                 |
| Purple | ecc         | Reed-Solomon error correction codewords   |
| Gray   | padding     | Quiet zone, remainder bits, padding       |

Design decisions:
- **Version Info grouped with Format (blue)** — both encode structural metadata, not user data. Keeps the layer count at 7, matching the origin spec's color table.
- **Dark module classified as Format (blue)** — it's part of the format information area per QR spec.
- **Finder separators classified as Finder (orange)** — functionally part of finder detection.

- [ ] `ALIGNMENT_POSITIONS` lookup table (versions 1-40, from QR spec reference section 2.3)
- [ ] `FORMAT_INFO_COORDS_COPY1` and `getFormatInfoCoordsCopy2(size)` coordinate arrays
- [ ] `getVersionInfoCoords(size)` for versions 7+ (section 2.6)
- [ ] `getAllAlignmentCenters(version)` — grid of centers, skipping finder overlaps
- [ ] `classifyModules(grid, version, ecLevel, maskPattern): QRStructure` — main classification:
  1. Mark finder patterns (3 corners × 7x7 + separators)
  2. Mark alignment patterns (5x5 at each center)
  3. Mark timing patterns (row 6, col 6)
  4. Mark format info (2 × 15 positions + dark module)
  5. Mark version info (2 × 18 positions, version 7+ only)
  6. Mark data+ECC via serpentine traversal
- [ ] `extractDataBitPositions(version): [number, number][]` — serpentine traversal algorithm:
  - Right-to-left in 2-column strips
  - Alternating up/down direction
  - Skip column 6 (timing)
  - Skip all function pattern modules
  - Returns ordered list of (row, col) for each data bit
- [ ] `buildCodewordMap(bitPositions, version, ecLevel)` — map codeword index to module positions:
  - Determine block structure from EC table (data codewords per block, ECC codewords per block, number of blocks)
  - Assign first N bits as data codewords (8 bits each), remaining as ECC codewords
  - Track interleaving: QR places codewords in interleaved order (codeword 0 from block 1, codeword 0 from block 2, ..., then codeword 1 from block 1, etc.)
  - Build de-interleave map: for each interleaved codeword index, store the original block number and position within that block
- [ ] `computeCodewordOutline(modules: [number, number][]): string` — SVG path for codeword boundary (port from Aztec)
- [ ] `EC_BLOCK_TABLE` — complete error correction block table (all 40 versions × 4 EC levels), from QR spec reference section 7
- [ ] Types: `QRStructure`, `ModuleInfo`, `ModuleType`, `LayerVisibility`, `DeinterleaveMap`
- [ ] Constants: `MODULE_COLORS`, `MODULE_NAMES`, `MODULE_DESCRIPTIONS`
- [ ] Tests: Classification of known QR version grids, serpentine order validation, interleave/de-interleave round-trip

**Serpentine data placement algorithm (from QR spec reference section 6):**
```
Start at bottom-right corner.
Process 2-column strips right-to-left (rightCol = size-1, size-3, size-5, ...).
Skip column 6 entirely (shift left by 1 when rightCol <= 6).
For each strip:
  If going upward: row from (size-1) to 0
  If going downward: row from 0 to (size-1)
  For each row: read right column first, then left column (rightCol, rightCol-1)
  Skip if module is a function pattern
Alternate direction after each strip.
```

**Codeword interleaving (from QR spec reference section 7):**
```
QR interleaves codewords across RS blocks:
  1. Place data: codeword 0 from each block, then codeword 1 from each block, etc.
  2. Place ECC: same pattern for error correction codewords
  3. Short blocks (Group 1) have one fewer data codeword than long blocks (Group 2)
  4. Skip short-block positions during interleaving

De-interleave map: for hover, given a module's position in the serpentine order,
determine which interleaved codeword it belongs to, then map back to the original
block and position for meaningful display.
```

**Files:** `src/lib/qr-structure.ts`, `src/lib/qr-structure.test.ts`

#### Research Insights: Phase 3

**Extract constants to separate file (TypeScript review):** Split pure data tables into `qr-constants.ts` and algorithms into `qr-structure.ts`. Constants file contains: `ALIGNMENT_POSITIONS`, `EC_BLOCK_TABLE`, `FORMAT_INFO_COORDS`, `MODULE_COLORS`, `MODULE_NAMES`, `MODULE_DESCRIPTIONS`. Algorithms file contains: `classifyModules`, `extractDataBitPositions`, `buildCodewordMap`, `computeCodewordOutline`.

**Use `satisfies` for compile-time validation (TypeScript review):**
```typescript
type QRModuleType = 'finder' | 'alignment' | 'timing' | 'format' | 'data' | 'ecc' | 'padding';
type LayerVisibility = Record<QRModuleType, boolean>; // Derived, stays in sync automatically
type ModuleCoord = readonly [row: number, col: number]; // Labeled tuple for readability

const MODULE_COLORS = {
  finder: '#ff6b00', alignment: '#ff0000', timing: '#00ff00',
  format: '#0066ff', data: '#ffcc00', ecc: '#b400ff', padding: '#666666',
} as const satisfies Record<QRModuleType, string>;
```

**EC_BLOCK_TABLE structure (TypeScript review):**
```typescript
interface ECBlockGroup {
  readonly count: number;
  readonly dataCodewords: number;
  readonly eccCodewords: number;
}
interface ECVersionInfo {
  readonly totalDataCodewords: number;
  readonly groups: readonly [ECBlockGroup] | readonly [ECBlockGroup, ECBlockGroup];
}
// Tuple union prevents accidentally adding a third group
```

**Keep full EC table (Simplicity review):** All 40×4 = 160 entries. It's copy-pasted from the spec reference (zero effort), costs ~7.5KB memory, and subsetting creates runtime failure modes. A partial table requires more code (version guards + error messages) than the full table.

**Serpentine algorithm — use Nayuki's code verbatim (Architecture + QR encoding research):**
```typescript
for (let right = size - 1; right >= 1; right -= 2) {
  if (right === 6) right = 5; // One-time skip of timing column
  for (let vert = 0; vert < size; vert++) {
    for (let j = 0; j < 2; j++) {
      const x = right - j;
      const upward = ((right + 1) & 2) === 0;
      const y = upward ? size - 1 - vert : vert;
      if (!isFunction[y][x]) { /* process data bit */ }
    }
  }
}
```

**De-interleave map — add block metadata (Architecture review):**
```typescript
interface CodewordMapping {
  blockIndex: number;       // RS block number
  positionInBlock: number;  // Position within that block
  isECC: boolean;
}
// Enables tooltip: "Data codeword 5 of block 2" instead of just "Codeword #47"
```

**Remainder bits (Architecture review):** After all interleaved codeword bytes, the serpentine continues for `REMAINDER_BITS[version]` additional positions (0, 3, 4, or 7 bits depending on version). These must be classified as "padding", not "data".

**Pre-compute codeword outlines (Performance review):** Compute all codeword outlines once in `analyzeQRGrid` and store in `QRStructure.codewordOutlines: Map<number, OutlineData>`. Eliminates per-frame recomputation. Return structured data (coordinate arrays) instead of SVG path strings to avoid regex parsing on every render.

#### Phase 4: QR Data Decoder (`qr-data-decoder.ts`)

**Goal:** Decode the QR data bitstream into characters with bit-level position tracking for hover highlighting.

QR text encoding is fundamentally different from Aztec. Instead of Aztec's UPPER/LOWER/MIXED/PUNCT/DIGIT mode state machine, QR uses mode indicators followed by character count indicators and data segments:

**QR Data Modes:**
| Mode | Indicator | Bits/char | Character set |
|------|-----------|-----------|---------------|
| Numeric | 0001 | 10 per 3 chars | 0-9 |
| Alphanumeric | 0010 | 11 per 2 chars | 0-9, A-Z, space, $%*+-./:  |
| Byte | 0100 | 8 per char | ISO 8859-1 / UTF-8 |
| Kanji | 1000 | 13 per char | Shift JIS |
| ECI | 0111 | variable | Extended Channel Interpretation |
| Terminator | 0000 | — | End of data |

Character count indicator bit lengths vary by version range:
| Mode | V1-9 | V10-26 | V27-40 |
|------|------|--------|--------|
| Numeric | 10 | 12 | 14 |
| Alphanumeric | 9 | 11 | 13 |
| Byte | 8 | 16 | 16 |
| Kanji | 8 | 10 | 12 |

- [ ] `BitStream` class — reads variable-width fields from 8-bit codeword stream, tracks absolute bit offset (port pattern from Aztec's BitStream)
- [ ] `decodeQRData(codewordValues: number[], version: number): QRDataResult` — parse mode indicators + character count + data segments
- [ ] `CodewordInfo` discriminated union (adapted from Aztec):
  - `character` — decoded char(s), position, mode, bit range
  - `mode-indicator` — 4-bit mode switch
  - `count-indicator` — character count field
  - `ecc` — Reed-Solomon codeword
  - `padding` — padding codewords (0xEC/0x11 alternating)
  - `terminator` — 0000 terminator
- [ ] `findSymbolAtBit(bitIndex, codewordInfos)` — find decoded symbol containing a bit
- [ ] `getModulesForBitRange(startBit, endBit, dataBitPositions)` — get grid positions for a symbol
- [ ] `formatHex`, `formatBinary`, `describeCodeword` — display helpers
- [ ] Tests: Numeric decoding, Alphanumeric decoding, Byte mode (the PassengerBarcode data will be Byte mode), mode transitions, ECC marking

**PassengerBarcode data will likely use Byte mode** since the content includes base64 characters, dots, and curly braces that aren't in the Alphanumeric character set.

**Files:** `src/lib/qr-data-decoder.ts`, `src/lib/qr-data-decoder.test.ts`

#### Research Insights: Phase 4

**Simplify CodewordInfo to 4 variants (Simplicity review — saves ~30 LOC):**
```typescript
type CodewordInfo =
  | { readonly kind: 'character'; decodedChars: string; charPosition: number; mode: QRDataMode; ... }
  | { readonly kind: 'overhead'; label: string; description: string; ... }  // mode/count/terminator
  | { readonly kind: 'ecc'; blockIndex: number; positionInBlock: number; ... }
  | { readonly kind: 'padding'; expectedValue: 0xEC | 0x11; ... }
```
Collapse `mode-indicator`, `count-indicator`, and `terminator` into a single `overhead` variant. The tooltip displays `label` and `description` without branching on three separate kinds. Add `remainder` as a 5th variant only if needed.

**Add `blockIndex`/`positionInBlock` to ECC (TypeScript review):** Enables tooltip "ECC codeword 3 in RS block 2" instead of just "ECC".

**BitStream — flatten to boolean array (TypeScript review):**
```typescript
class QRBitStream {
  private offset = 0;
  private readonly bits: readonly boolean[];
  constructor(codewordValues: readonly number[]) {
    this.bits = codewordValues.flatMap(v =>
      Array.from({ length: 8 }, (_, i) => ((v >> (7 - i)) & 1) === 1)
    );
  }
  get bitOffset(): number { return this.offset; }
  read(numBits: number): number { /* ... */ }
}
```
Simpler than the Aztec version's bit buffer management. Max ~23K bits for QR V40-L — negligible memory.

**Stub Kanji/ECI modes (Simplicity review — saves ~60 LOC):** Parse mode indicator, emit `overhead` CodewordInfo with label "Unsupported mode: Kanji", skip data bytes. No Shift JIS table needed. PassengerBarcode uses Byte mode exclusively.

**Use lowercase mode names (TypeScript review):** `type QRDataMode = 'numeric' | 'alphanumeric' | 'byte' | 'kanji' | 'eci'` for consistency with `QRModuleType`.

#### Phase 5: PassengerBarcode Parser (`passenger-barcode.ts`)

**Goal:** Parse PassengerBarcode format and extract structured fields for display.

Format: `{version}.{environment}.{base64_payload}.{ecdsa_signature}.{timestamp}.{totp}` (6 dot-separated segments) (see origin: R7)

- [ ] `parsePassengerBarcode(text: string): PassengerBarcode | null` — returns structured result or null for non-matching text
- [ ] `PassengerBarcode` type:
  ```typescript
  interface PassengerBarcode {
    version: string;         // e.g., "PTG1"
    environment: string;     // "PTG" = production, "TEST" = mock
    payload: PassengerPayload;
    signature: string;       // base64url ECDSA signature (raw)
    timestamp: string;       // unix epoch or "{timestamp}" placeholder
    totp: string;            // 8-digit TOTP or "{totp}" placeholder
  }
  interface PassengerPayload {
    id: string;              // UUID
    user: string;            // MongoDB ObjectId
    org: string;             // Operator code
    prod: string;            // Product reference
    vtime: [number, number][]; // Validity windows
    isFake: boolean;         // org.endsWith('FAKE')
    raw: Record<string, unknown>; // Full parsed JSON for unknown fields
  }
  ```
- [ ] Parsing stages with try/catch at each level:
  1. Split on `.` — validate exactly 6 segments
  2. Check version prefix (starts with `PTG` or known prefix)
  3. Decode base64 payload → `JSON.parse`
  4. Extract known fields, flag `FAKE` suffix
  5. Pass through timestamp and TOTP (may be placeholders like `{timestamp}`)
- [ ] `formatVtime(vtime: [number, number][]): string[]` — convert unix pairs to human-readable date ranges in user's local timezone
- [ ] If parsing fails at any stage, return `null` (InfoPanel falls back to plain text)
- [ ] Tests: Valid PassengerBarcode parsing, FAKE detection, vtime formatting, malformed input handling, non-PassengerBarcode text

**Files:** `src/lib/passenger-barcode.ts`, `src/lib/passenger-barcode.test.ts`

#### Research Insights: Phase 5

**Return discriminated union, not null (TypeScript review):** Preserves error context for debugging:
```typescript
type ParseResult =
  | { readonly ok: true; readonly barcode: PassengerBarcode }
  | { readonly ok: false; readonly reason: string; readonly stage: 'split' | 'version' | 'base64' | 'json' };
// InfoPanel can show "Failed at base64 decode stage" in debug mode
```

**Tighten types (TypeScript review):**
- Replace `Record<string, unknown>` for `raw` field — extract only whitelisted fields (`id`, `user`, `org`, `prod`, `vtime`), do not store full parsed JSON (avoids prototype pollution risk)
- Use named tuple: `type ValidityWindow = readonly [start: number, end: number]`
- Add type guards: `typeof payload.id === 'string'` for each extracted field

**XSS prevention (Security review — MEDIUM):** A crafted QR code could encode `<img src=x onerror=alert(1)>` in JSON field values. Never use `innerHTML` or `dangerouslySetInnerHTML`. All decoded text must be rendered via React JSX interpolation (`{value}`), which auto-escapes. When displaying payload fields, use `JSON.stringify()` for any values being shown raw.

**JSON.parse safety (Security review):** Validate `JSON.parse` result is a plain object before extracting fields: `typeof result === 'object' && result !== null && !Array.isArray(result)`. Never spread or merge the parsed object into other objects.

#### Phase 6: UI Components

**Goal:** Build the three-panel layout with all interactive features.

##### 6a: Theme Toggle & Hook (direct port)

- [ ] `useTheme.ts` — 3-state theme with localStorage, media query listener (port from Aztec)
- [ ] `ThemeToggle.tsx` — Sun/Monitor/Moon segmented control (port from Aztec)

**Files:** `src/hooks/useTheme.ts`, `src/components/ThemeToggle.tsx`

##### 6b: ControlPanel

- [ ] Layer toggles for 7 QR module types with color swatches
- [ ] All/None quick buttons
- [ ] Display options: Region Outlines, Codeword Outlines
- [ ] QR-specific `MODULE_COLORS`, `MODULE_NAMES`, `MODULE_DESCRIPTIONS`

**Files:** `src/components/ControlPanel.tsx`

##### 6c: QRCanvas (port from AztecCanvas)

- [ ] Dual-canvas system (main + hover overlay)
- [ ] DPR-aware sizing for crisp rendering
- [ ] Rendering pipeline:
  1. Background fill (theme-dependent)
  2. Quiet zone
  3. Black/white modules
  4. Colored overlays per visible layer (0.4 alpha)
  5. Region outlines (when moduleSize > 3)
  6. Codeword outlines (when moduleSize > 4)
  7. Grid lines (when moduleSize > 15)
- [ ] Hover overlay: cyan codeword highlight + amber symbol highlight
- [ ] Zoom: scroll wheel (0.5x–20x), buttons (+/-/reset), zoom to cursor
- [ ] Pan: click-drag with cursor state changes
- [ ] Hit testing: screen coords → grid position → `onHover(module)`

**Files:** `src/components/QRCanvas.tsx`

#### Research Insights: Phase 6c (QRCanvas)

**Gate onHover on actual module change (Performance — P0):**
```typescript
const lastHoveredRef = useRef<{ row: number; col: number } | null>(null);
// In handleMouseMove:
if (row !== lastHoveredRef.current?.row || col !== lastHoveredRef.current?.col) {
  lastHoveredRef.current = { row, col };
  onHover(structure.modules[row][col]);
}
```
The Aztec code calls `onHover` on every mousemove pixel — many redundant state updates when cursor is still over the same cell.

**Store mousePos in a ref, not state (Performance — P0):** Tooltip position doesn't need to trigger canvas re-render. Use a ref and update tooltip DOM directly.

**Pre-compute RGBA color strings (Performance — P2):**
```typescript
const MODULE_COLORS_RGBA = Object.fromEntries(
  Object.entries(MODULE_COLORS).map(([type, hex]) => [type, hexToRgba(hex, 0.4)])
) as Record<QRModuleType, string>;
```
Eliminates ~31K string operations per frame at V40.

**Batch grid lines into single path (Performance — P2):**
```typescript
ctx.beginPath();
for (let i = 0; i <= size; i++) {
  ctx.moveTo(...); ctx.lineTo(...); // horizontal
  ctx.moveTo(...); ctx.lineTo(...); // vertical
}
ctx.stroke(); // ONE stroke() call instead of 354
```

**Conditional canvas resize (Canvas research):** Only set `canvas.width`/`height` when container size actually changes. When dimensions are unchanged, use `clearRect` instead — avoids resetting context state:
```typescript
const needsResize = canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr;
if (needsResize) { canvas.width = ...; canvas.height = ...; ctx.scale(dpr, dpr); }
else { ctx.clearRect(0, 0, rect.width, rect.height); }
```

**Integer coordinates for modules (Canvas research):** Use `Math.round` for fillRect positions to avoid sub-pixel gaps between adjacent modules:
```typescript
const x = Math.round(startX + quietZone + col * moduleSize);
const y = Math.round(startY + quietZone + row * moduleSize);
const w = Math.round(startX + quietZone + (col + 1) * moduleSize) - x;
const h = Math.round(startY + quietZone + (row + 1) * moduleSize) - y;
```

**Disable hover during loading (Races review):** Add `pointerEvents: isLoading ? 'none' : 'auto'` to canvas container. Prevents stale hover against old barcode while new one is decoding.

**ResizeObserver (Races review):** Add a ResizeObserver on the container to handle browser window resize:
```typescript
useEffect(() => {
  const observer = new ResizeObserver(() => setContainerSize({ w, h }));
  observer.observe(containerRef.current);
  return () => observer.disconnect();
}, []);
```

**Clear hover on structure change (Races review):** When new barcode is loaded, clear stale hover: `setHoveredModule(null)` alongside `setStructure(newStructure)`.

##### 6d: ModuleTooltip

- [ ] Follow-cursor tooltip with viewport edge flipping (port from Aztec)
- [ ] Contextual sections by module type:
  - **Finder:** Ring position, expected value
  - **Alignment:** Center coordinates
  - **Timing:** Position in pattern
  - **Format:** Bit index, decoded EC level + mask pattern
  - **Data/ECC:** Codeword index, bit index, raw hex/binary value
  - **Data with decode:** Decoded character, mode, char position, bit range

**Files:** `src/components/ModuleTooltip.tsx`

##### 6e: InfoPanel

- [ ] **QR Info section** (always shown when barcode loaded):
  - Version, EC Level, Mask Pattern, Module Count
  - Data Codewords, ECC Codewords, Total Bits
- [ ] **PassengerBarcode section** (when format matches):
  - Header: Version badge, Environment badge (with PTG=production / TEST=mock labels)
  - Payload fields: id, user, org (with FAKE warning badge), prod, vtime (as formatted date ranges)
  - Signature: truncated with copy button
  - Live fields: timestamp, TOTP
- [ ] **Plain text fallback** (when format doesn't match):
  - Scrollable monospace text block (max 600 chars + "...")
- [ ] "Load New Image" button

**Files:** `src/components/InfoPanel.tsx`

#### Research Insights: Phase 6e (InfoPanel)

**Clipboard API (Security review):** Use `navigator.clipboard.writeText()` for the signature copy button (not `document.execCommand('copy')`). Wrap in try/catch — requires secure context (HTTPS or localhost).

**localStorage validation (Security review):** Validate theme value against allowed set before using:
```typescript
const valid: Theme[] = ['light', 'dark', 'system'];
return valid.includes(stored as Theme) ? (stored as Theme) : 'system';
```

#### Phase 7: App.tsx — Orchestration & Layout

**Goal:** Wire everything together with the three-panel layout.

- [ ] State management (mirrors Aztec):
  - `structure: QRStructure | null`
  - `codewordInfos: CodewordInfo[]`
  - `decodedText: string`
  - `passengerBarcode: PassengerBarcode | null`
  - `hoveredModule: ModuleInfo | null`
  - `layers: LayerVisibility` (7 QR types)
  - `showOutlines: boolean`, `showCodewordOutlines: boolean`
  - `isLoading: boolean`, `error: string | null`, `isDragging: boolean`
- [ ] Pipeline orchestration in `processImageData` callback
- [ ] Derived state via `useMemo`: `hoveredSymbol`, `hoveredSymbolModules`
- [ ] Three-panel layout: header + (aside-left w-72 | center flex-1 | aside-right w-80)
- [ ] Upload area with drag-drop and 5 sample thumbnails
- [ ] Loading spinner overlay, error banner
- [ ] Debug mode via `?debug=1` — auto-load `sample-1.png`, expose globals
- [ ] Hidden file input for image selection

**Files:** `src/App.tsx`

#### Research Insights: Phase 7

**Pipeline race guard (Races review — CRITICAL):** Implement the request ID pattern from the Pipeline Insights section. Check `pipelineIdRef.current !== thisId` after every `await` boundary. In `finally`, only set `isLoading(false)` if `thisId` is still current.

**App state — document the invariant (TypeScript review):** `structure`, `codewordInfos`, `decodedText`, and `passengerBarcode` are always set/cleared together. Consider grouping into a discriminated union:
```typescript
type AppState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'loaded'; structure: QRStructure; codewordInfos: CodewordInfo[]; ... }
  | { status: 'error'; message: string };
```
Pragmatic alternative: keep separate `useState` calls for consistency with Aztec Inspector, but document the invariant.

**Debug mode (Security review — LOW):** Consider gating behind `import.meta.env.DEV` instead of URL param so debug globals are stripped from production builds. At minimum, log a console warning when debug mode is active.

**StrictMode double-fire (Races review):** React 19 StrictMode double-fires effects in development. The pipeline race guard (request ID pattern) handles this automatically — the first pipeline run gets discarded when the second one starts.

#### Phase 8: Integration Testing & Validation

**Goal:** All 10 success criteria pass.

- [ ] Decode all 5 sample images and verify PassengerBarcode parsing
- [ ] Verify module classification produces correct color overlays
- [ ] Verify hover highlighting (codeword + symbol dual highlight)
- [ ] Verify zoom/pan interaction
- [ ] Verify theme toggle (light/dark/system)
- [ ] Verify layer toggles show/hide correct module types
- [ ] Verify FAKE warning appears for org field
- [ ] Verify vtime displays as human-readable dates
- [ ] `npm run build` — zero TypeScript errors
- [ ] `npm run test:run` — all tests pass
- [ ] `npm run lint` — passes

## System-Wide Impact

### Interaction Graph

Self-contained client-side SPA. No backend, no external APIs at runtime. Build-time only: Vite dev server, TypeScript compiler, ESLint. ZXing WASM loads its `.wasm` binary from the package at runtime.

### Error & Failure Propagation

- ZXing WASM decode failure → caught in `processImageData` → sets `error` state → error banner displayed
- PassengerBarcode parse failure → returns `null` → InfoPanel falls back to plain text
- Image load failure → caught → error banner
- No uncaught exceptions should propagate — all pipeline stages are wrapped in try/catch

### State Lifecycle Risks

No persistent state beyond localStorage theme preference. No server-side state. No risk of orphaned data.

### API Surface Parity

N/A — standalone tool, no API.

### Integration Test Scenarios

1. Load each of the 5 sample images → verify decoding + PassengerBarcode parsing + module overlay rendering
2. Load a non-PassengerBarcode QR code → verify fallback to plain text display
3. Load a non-QR image → verify error handling (graceful error banner)
4. Toggle all layers off → verify canvas shows only raw black/white modules
5. Zoom to maximum (20x) and hover → verify tooltip still shows correct module info

## Acceptance Criteria

### Functional Requirements (from origin R1-R17)

- [ ] R1: Upload/drag-drop QR code images
- [ ] R2: Decode QR codes via ZXing WASM
- [ ] R3: Classify and color-code QR modules (7 types)
- [ ] R4: Interactive canvas with zoom (0.5x–20x) and pan
- [ ] R5: Module hover shows type, position, value, codeword/bit info, decoded character
- [ ] R6: Dual highlighting — RS codeword (cyan) + decoded symbol (amber)
- [ ] R7: Parse PassengerBarcode 6-segment format
- [ ] R8: Display structured breakdown (header, payload, signature, live fields)
- [ ] R9: Visual warning when org contains "FAKE" suffix
- [ ] R10: Display vtime as human-readable dates
- [ ] R11: Three-panel layout matching Aztec Inspector
- [ ] R12: Layer toggles with All/None
- [ ] R13: Theme toggle (light/dark/system)
- [ ] R14: Sample barcode gallery (5 samples)
- [ ] R15: Loading state and error handling
- [ ] R16: React 19, Vite, TypeScript, Tailwind v4
- [ ] R17: Debug mode via `?debug=1`

### Quality Gates

- [ ] `npm run build` — zero TypeScript errors
- [ ] `npm run test:run` — all tests pass
- [ ] `npm run lint` — passes
- [ ] All 5 sample QR images decode successfully
- [ ] Dark mode works

## Dependencies & Prerequisites

- **ZXing WASM 2.2.4** supports QR codes — confirmed via research. Returns version, EC level, mask pattern via `extra` JSON field. Returns position coordinates for perspective correction.
- **ZXing does NOT return codeword-level data** — must implement own QR data extraction from the grid using the serpentine algorithm and de-interleaving.
- **Sample images need renaming** — current `CleanShot` filenames contain spaces and `@` which break URL loading. Rename to `sample-1.png` through `sample-5.png` in Phase 1.
- **QR spec reference** already generated at `docs/qr-spec-reference.md` with all lookup tables, algorithms, and formulas needed for implementation.

## Risk Analysis & Mitigation

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| **Missing unmasking step** corrupts all data bits | High (if forgotten) | Critical | Explicit `unmaskDataModules()` function in Phase 3. Unit test: unmask + re-mask should produce original grid. |
| **Pipeline race** — stale decode overwrites newer result | High | High | Monotonic request ID ref pattern (see Pipeline Insights). Test: rapid image drops. |
| **Sensitive data committed** to repo | High (if unaddressed) | High | Redact `docs/tickets_raw.json` and `barcode_analysis_2026-03-24.json` before first commit. |
| Serpentine data placement produces wrong codeword mapping | Medium | High | Unit test against known QR code with manually verified bit positions. Use Nayuki's algorithm verbatim. |
| Codeword interleaving mapping is incorrect for multi-block QR codes | Medium | High | Unit test the de-interleave map against the QR spec's example. Verify with sample images. |
| ZXing can't decode retina screenshots | Low | High | ZXing has `tryHarder`, `tryDownscale`, `tryRotate`. If needed, add preprocessing to crop/downscale. |
| **XSS via decoded QR content** | Low | Medium | Never use `innerHTML`. All values via React JSX interpolation. ESLint rule `react/no-danger: error`. |
| Homography correction fails for heavily skewed screenshots | Low | Medium | Port proven code from Aztec Inspector. Emulator screenshots are well-aligned. |
| PassengerBarcode format changes | Low | Low | Parser returns null on mismatch → graceful fallback to plain text. |

## Sources & References

### Origin

- **Origin document:** [docs/brainstorms/2026-03-24-qr-web-inspector-requirements.md](docs/brainstorms/2026-03-24-qr-web-inspector-requirements.md) — Key decisions: port Aztec architecture, QR module classification, ZXing WASM for decoding, PassengerBarcode as first-class feature.

### Internal References

- Reference implementation: `/Users/ajanderson/GitHub/repos/aztec-web-inspector/`
- QR spec reference: `docs/qr-spec-reference.md` (alignment tables, format info coords, serpentine algorithm, EC block table, mask patterns)
- Barcode analysis: `docs/barcode_analysis_2026-03-24.json` (decoded PassengerBarcode structure)
- Raw ticket data: `docs/tickets_raw.json` (full API response with barcode body template)
- Aztec grid detection bug: `docs/solutions/logic-errors/aztec-grid-size-detection.md` (use ZXing for metadata, sample from image)

### External References

- [Thonky QR Code Tutorial](https://www.thonky.com/qr-code-tutorial/) — alignment positions, EC tables, format/version tables
- [Nayuki QR Code Generator](https://github.com/nayuki/QR-Code-generator) — reference TypeScript implementation for data placement, serpentine algorithm, alignment positions
- [Nayuki "Creating a QR Code Step by Step"](https://www.nayuki.io/page/creating-a-qr-code-step-by-step) — interactive encoder visualizer with module classification
- [amodm.com QR Visual Explainer](https://amodm.com/blog/2024/05/28/qr-codes-a-visual-explainer) — closest existing decoder visualizer with hover module roles
- [zxing-wasm npm](https://www.npmjs.com/package/zxing-wasm) — v2.2.x API, `readBarcodes()` (not deprecated `readBarcodesFromImageData`), `extra` JSON for QR metadata
- [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) — underlying C++ library, BarcodeExtra fields (DataMask, Version, ECLevel)
- [@paulmillr/qr](https://github.com/paulmillr/qr) — minimal zero-dependency encoder/decoder with transparent pipeline
- [High DPI Canvas — web.dev](https://web.dev/articles/canvas-hidipi) — DPR scaling pattern
- [Canvas Performance — web.dev](https://web.dev/articles/canvas-performance) — optimization patterns (layering, batching, pre-rendering)
