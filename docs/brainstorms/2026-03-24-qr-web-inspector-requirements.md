---
date: 2026-03-24
topic: qr-web-inspector
---

# QR Web Inspector

## Problem Frame

Edinburgh Trams uses PassengerBarcode QR codes for mobile tickets. These encode a structured payload (JSON identity, ECDSA signature, live TOTP) but there's no tool to visualize QR structure or decode PassengerBarcode fields. The existing Aztec Web Inspector provides this capability for Aztec barcodes — this project ports the same UX to QR codes with a domain-specific payload parser.

## Requirements

### Core Pipeline
- R1. Upload or drag-drop a QR code image to decode it
- R2. Decode QR codes using ZXing WASM (same integration pattern as Aztec Inspector)
- R3. Extract and classify QR modules into functional layers: Finder (orange), Alignment (red), Timing (green), Format (blue), Data (yellow), ECC (purple), Padding/Quiet (gray)
- R4. Render an interactive color-coded module grid on HTML5 canvas with zoom (scroll wheel, 0.5x–20x range) and pan (click-drag)

### Module Hover Interaction
- R5. Hover over any module to see: module type, position, value, codeword index, bit position, whether data or ECC, and corresponding decoded character/byte
- R6. Dual highlighting: highlight the RS codeword (cyan) and decoded symbol (amber) containing the hovered module

### PassengerBarcode Parser
- R7. Parse the dot-separated PassengerBarcode format: `{version}.{environment}.{base64_payload}.{ecdsa_signature}.{timestamp}.{totp}` (6 segments)
- R8. Display structured breakdown in InfoPanel:
  - **Header**: Version (e.g. `PTG1`), Environment (`PTG` = production, `TEST` = mock/demo)
  - **Payload**: Decode base64 JSON and display all fields: `id`, `user`, `org`, `prod`, `vtime`
  - **Signature**: Truncated base64url with copy button
  - **Live fields**: Timestamp and TOTP values
- R9. Flag the `org` field with a visual warning when it contains the "FAKE" suffix (antifraud marker)
- R10. Display `vtime` unix timestamp pairs as human-readable dates

### UI/Layout
- R11. Three-panel layout: ControlPanel (left), Canvas (center), InfoPanel (right) — matching Aztec Inspector patterns
- R12. Layer visibility toggles with All/None quick buttons
- R13. Theme toggle: light/dark/system with localStorage persistence
- R14. Sample barcode gallery for quick loading (5 samples in `public/samples/`)
- R15. Loading state and error handling

### Tech Stack
- R16. React 19, Vite, TypeScript, Tailwind CSS v4 — matching Aztec Inspector
- R17. Debug mode via `?debug=1` URL param

## Success Criteria

- All 5 sample QR images in `public/samples/` decode successfully
- `npm run build` with zero TypeScript errors
- `npm run test:run` passes all tests
- `npm run lint` passes
- PassengerBarcode parser correctly extracts all fields from decoded text
- Interactive canvas renders with zoom/pan and module hover working
- Dark mode works

## Scope Boundaries

- QR codes only (not Aztec, DataMatrix, etc.)
- PassengerBarcode format parsing only — no TOTP verification or signature validation
- No backend or API — purely client-side
- No mobile-responsive layout (desktop tool, same as Aztec Inspector)

## Key Decisions

- **Port Aztec Inspector architecture**: Reuse the same project structure, component patterns, canvas rendering approach, and UX conventions rather than designing from scratch. This is a sister project.
- **QR module classification**: Build a QR-specific structure analyzer (equivalent to `aztec-structure.ts`) that classifies modules by QR spec: finder patterns, alignment patterns, timing patterns, format info, version info, data, and ECC regions.
- **ZXing WASM for decoding**: Same library as Aztec Inspector but configured for QR format detection.
- **PassengerBarcode as first-class feature**: The InfoPanel is tailored to display PassengerBarcode fields, not generic QR content. Generic QR content falls back to plain text display.

## Dependencies / Assumptions

- ZXing WASM supports QR code detection and returns position data sufficient for grid extraction
- The 5 sample images are 2x retina screenshots that ZXing can decode
- PassengerBarcode format is stable (6 dot-separated segments)

## Outstanding Questions

### Deferred to Planning
- [Affects R3][Needs research] QR module classification algorithm — research QR code spec for exact positions of finder, alignment, timing, format, and version info modules per QR version
- [Affects R2][Technical] Whether ZXing WASM returns enough structural data (version, error correction level, mask pattern) for module classification, or if these need to be re-derived from the grid
- [Affects R6][Technical] Codeword-to-module mapping for QR codes — the data placement algorithm differs from Aztec (QR uses a 2-module-wide upward/downward serpentine pattern)

## Next Steps

→ `/ce:plan` for structured implementation planning
