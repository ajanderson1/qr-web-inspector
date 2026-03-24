/**
 * Tests for the PassengerBarcode QR parser.
 */

const SAMPLE_BARCODE =
  'PTG1.PTG.eyJpZCI6IjhkNTNlYTdhLTI3ODMtMTFmMS1iNzkzLTBhMjQ0MjNjNzc1OSIsInVzZXIiOiI2OWMyODUxYTk5OGYxNWU2N2IwMDRjNDMiLCJvcmciOiJlZGluYnVyZ2h0cmFtc0ZBS0UiLCJwcm9kIjoiMDAxMCIsInZ0aW1lIjpbWzE3NzQzNTgxMzksMTc3NDM2MTEzOV1dfQ==.gsjs1AKzHigUUELU1SG4OCxgELW9UTlKWSnN8ltB8Hm2t5zw8ye4L9EP2xVKEscSy8zg3uE0FaNrOQpGzGplAw==.1711234567.12345678';

import {
  parsePassengerBarcode,
  formatVtime,
} from './passenger-barcode';
import type {
  ValidityWindow,
} from './passenger-barcode';

describe('parsePassengerBarcode', () => {
  it('parses a valid PassengerBarcode correctly', () => {
    const result = parsePassengerBarcode(SAMPLE_BARCODE);
    expect(result.ok).toBe(true);

    if (!result.ok) throw new Error('expected ok');
    const b = result.barcode;

    expect(b.version).toBe('PTG1');
    expect(b.environment).toBe('PTG');
    expect(b.payload.id).toBe('8d53ea7a-2783-11f1-b793-0a24423c7759');
    expect(b.payload.user).toBe('69c2851a998f15e67b004c43');
    expect(b.payload.org).toBe('edinburghtramsFAKE');
    expect(b.payload.prod).toBe('0010');
    expect(b.payload.vtime).toEqual([[1774358139, 1774361139]]);
    expect(b.signature).toBe(
      'gsjs1AKzHigUUELU1SG4OCxgELW9UTlKWSnN8ltB8Hm2t5zw8ye4L9EP2xVKEscSy8zg3uE0FaNrOQpGzGplAw==',
    );
    expect(b.timestamp).toBe('1711234567');
    expect(b.totp).toBe('12345678');
  });

  it('detects FAKE orgs via isFake flag', () => {
    const result = parsePassengerBarcode(SAMPLE_BARCODE);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.barcode.payload.isFake).toBe(true);
  });

  it('sets isFake to false for non-FAKE orgs', () => {
    // Build a barcode with a non-FAKE org
    const payload = {
      id: 'abc',
      user: 'def',
      org: 'edinburghtrams',
      prod: '0010',
      vtime: [[1000, 2000]],
    };
    const b64 = btoa(JSON.stringify(payload));
    const raw = `PTG1.PTG.${b64}.sig.123.456`;
    const result = parsePassengerBarcode(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.barcode.payload.isFake).toBe(false);
  });

  it('handles {timestamp} and {totp} placeholder values', () => {
    const payload = {
      id: 'abc',
      user: 'def',
      org: 'trams',
      prod: '0010',
      vtime: [[1000, 2000]],
    };
    const b64 = btoa(JSON.stringify(payload));
    const raw = `PTG1.PTG.${b64}.sig.{timestamp}.{totp}`;
    const result = parsePassengerBarcode(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.barcode.timestamp).toBe('{timestamp}');
    expect(result.barcode.totp).toBe('{totp}');
  });
});

describe('parsePassengerBarcode – error cases', () => {
  it('rejects input with wrong number of segments (stage: split)', () => {
    const result = parsePassengerBarcode('one.two.three');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.stage).toBe('split');
    expect(result.reason).toContain('3');
  });

  it('rejects unrecognised version prefix (stage: version)', () => {
    const result = parsePassengerBarcode('XXX1.PTG.payload.sig.ts.totp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.stage).toBe('version');
  });

  it('rejects invalid base64 payload (stage: base64)', () => {
    const result = parsePassengerBarcode('PTG1.PTG.!!!invalid.sig.ts.totp');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.stage).toBe('base64');
  });

  it('rejects payload that is not valid JSON (stage: json)', () => {
    const notJson = btoa('this is not json');
    const result = parsePassengerBarcode(`PTG1.PTG.${notJson}.sig.ts.totp`);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.stage).toBe('json');
  });

  it('rejects payload JSON that is an array instead of object (stage: json)', () => {
    const arr = btoa('[1,2,3]');
    const result = parsePassengerBarcode(`PTG1.PTG.${arr}.sig.ts.totp`);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.stage).toBe('json');
    expect(result.reason).toContain('plain object');
  });

  it('rejects payload with missing required fields (stage: json)', () => {
    const incomplete = btoa(JSON.stringify({ id: 'a' }));
    const result = parsePassengerBarcode(`PTG1.PTG.${incomplete}.sig.ts.totp`);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.stage).toBe('json');
  });

  it('returns ok: false for non-PassengerBarcode text', () => {
    const result = parsePassengerBarcode('https://example.com');
    expect(result.ok).toBe(false);
  });

  it('returns ok: false for empty string', () => {
    const result = parsePassengerBarcode('');
    expect(result.ok).toBe(false);
  });
});

describe('formatVtime', () => {
  it('formats a single validity window as a human-readable date range', () => {
    const vtime: ValidityWindow[] = [[1774358139, 1774361139]];
    const [formatted] = formatVtime(vtime);
    // Verify ISO-style date format with space separator
    expect(formatted).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
    expect(formatted).toContain(' — ');
  });

  it('formats multiple validity windows', () => {
    const vtime: ValidityWindow[] = [
      [1000000000, 1000003600],
      [1700000000, 1700003600],
    ];
    const result = formatVtime(vtime);
    expect(result).toHaveLength(2);
    result.forEach((s) => {
      expect(s).toContain(' — ');
    });
  });

  it('returns an empty array for empty input', () => {
    expect(formatVtime([])).toEqual([]);
  });

  it('produces correct dates for known epoch values', () => {
    // 2001-09-09 01:46:40 UTC
    const vtime: ValidityWindow[] = [[1000000000, 1000003600]];
    const [formatted] = formatVtime(vtime);
    expect(formatted).toContain('2001-09-09 01:46:40');
    expect(formatted).toContain('2001-09-09 02:46:40');
  });
});
