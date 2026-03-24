/**
 * Parser for Edinburgh Trams PassengerBarcode QR code format.
 *
 * Decoded text layout (6 dot-separated segments):
 *   {version}.{environment}.{base64_payload}.{ecdsa_signature}.{timestamp}.{totp}
 *
 * The base64_payload decodes to JSON with fields: id, user, org, prod, vtime.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A half-open validity window expressed as two unix-epoch seconds. */
export type ValidityWindow = readonly [start: number, end: number];

export interface PassengerPayload {
  id: string;
  user: string;
  org: string;
  prod: string;
  vtime: ValidityWindow[];
  /** True when the org identifier ends with "FAKE". */
  isFake: boolean;
}

export interface PassengerBarcode {
  version: string;
  environment: string;
  payload: PassengerPayload;
  /** Raw base64url ECDSA signature. */
  signature: string;
  /** Unix epoch string or the literal placeholder "{timestamp}". */
  timestamp: string;
  /** 8-digit TOTP string or the literal placeholder "{totp}". */
  totp: string;
}

export type ParseResult =
  | { readonly ok: true; readonly barcode: PassengerBarcode }
  | {
      readonly ok: false;
      readonly reason: string;
      readonly stage: 'split' | 'version' | 'base64' | 'json';
    };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fail(
  reason: string,
  stage: 'split' | 'version' | 'base64' | 'json',
): ParseResult {
  return { ok: false, reason, stage };
}

/** Decode a standard or URL-safe base64 string. */
function decodeBase64(encoded: string): string {
  // Normalise base64url to standard base64.
  const normalised = encoded.replace(/-/g, '+').replace(/_/g, '/');
  return atob(normalised);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function isValidityWindow(v: unknown): v is ValidityWindow {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number'
  );
}

// ---------------------------------------------------------------------------
// Core parser
// ---------------------------------------------------------------------------

export function parsePassengerBarcode(text: string): ParseResult {
  // 1. Split into segments
  const segments = text.split('.');
  if (segments.length !== 6) {
    return fail(
      `Expected 6 dot-separated segments, got ${segments.length}`,
      'split',
    );
  }

  const [version, environment, payloadB64, signature, timestamp, totp] =
    segments;

  // 2. Version gate – must start with "PTG"
  if (!version.startsWith('PTG')) {
    return fail(
      `Unrecognised version prefix "${version}"`,
      'version',
    );
  }

  // 3. Base64-decode the payload
  let payloadJson: string;
  try {
    payloadJson = decodeBase64(payloadB64);
  } catch {
    return fail('Failed to base64-decode the payload segment', 'base64');
  }

  // 4. Parse JSON and validate shape
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    return fail('Payload is not valid JSON', 'json');
  }

  if (!isPlainObject(parsed)) {
    return fail('Payload JSON is not a plain object', 'json');
  }

  const { id, user, org, prod, vtime } = parsed as Record<string, unknown>;

  if (typeof id !== 'string') {
    return fail('Missing or invalid "id" field in payload', 'json');
  }
  if (typeof user !== 'string') {
    return fail('Missing or invalid "user" field in payload', 'json');
  }
  if (typeof org !== 'string') {
    return fail('Missing or invalid "org" field in payload', 'json');
  }
  if (typeof prod !== 'string') {
    return fail('Missing or invalid "prod" field in payload', 'json');
  }
  if (!Array.isArray(vtime) || !vtime.every(isValidityWindow)) {
    return fail('Missing or invalid "vtime" field in payload', 'json');
  }

  const payload: PassengerPayload = {
    id,
    user,
    org,
    prod,
    vtime: vtime as ValidityWindow[],
    isFake: org.endsWith('FAKE'),
  };

  const barcode: PassengerBarcode = {
    version,
    environment,
    payload,
    signature,
    // Preserve placeholder strings as-is.
    timestamp,
    totp,
  };

  return { ok: true, barcode } as const;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/**
 * Format each ValidityWindow pair as a human-readable date range string.
 *
 * Example output: "2026-03-22 08:15:39 — 2026-03-22 09:05:39"
 */
export function formatVtime(vtime: ValidityWindow[]): string[] {
  return vtime.map(([start, end]) => {
    const fmt = (epoch: number) =>
      new Date(epoch * 1000).toISOString().replace('T', ' ').replace('Z', '');
    return `${fmt(start)} — ${fmt(end)}`;
  });
}
