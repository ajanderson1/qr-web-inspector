import { Copy, AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import type { QRStructure } from '../lib/qr-structure.js';
import type { PassengerBarcode } from '../lib/passenger-barcode.js';
import { formatVtime } from '../lib/passenger-barcode.js';
import type { ParseResult } from '../lib/passenger-barcode.js';

interface InfoPanelProps {
  structure: QRStructure | null;
  decodedText: string;
  passengerBarcode: ParseResult | null;
}

export function InfoPanel({ structure, decodedText, passengerBarcode }: InfoPanelProps) {
  if (!structure) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-gray-500 dark:text-gray-400">No barcode loaded</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* QR Info */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-3 px-1">
          QR Info
        </h2>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <InfoItem label="Version" value={structure.version.toString()} />
          <InfoItem label="Size" value={`${structure.size}×${structure.size}`} />
          <InfoItem label="EC Level" value={structure.ecLevel} />
          <InfoItem label="Mask" value={`Pattern ${structure.maskPattern}`} />
          <InfoItem label="Data CW" value={structure.totalDataCodewords.toString()} />
          <InfoItem label="ECC CW" value={structure.totalEccCodewords.toString()} />
          <InfoItem label="Total CW" value={structure.totalCodewords.toString()} />
          {structure.remainderBits > 0 && (
            <InfoItem label="Remainder" value={`${structure.remainderBits} bits`} />
          )}
        </div>
      </div>

      {/* PassengerBarcode breakdown */}
      {passengerBarcode?.ok && (
        <PassengerBarcodeSection barcode={passengerBarcode.barcode} />
      )}

      {/* Plain text fallback */}
      {(!passengerBarcode?.ok) && decodedText && (
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-3 px-1">
            Content
            <span className="ml-2 font-normal normal-case text-gray-400 dark:text-gray-500">
              {decodedText.length} chars
            </span>
          </h2>
          <div className="text-xs font-mono text-gray-700 dark:text-gray-300 break-all max-h-64 overflow-y-auto p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
            {decodedText.length > 600 ? decodedText.slice(0, 600) + '...' : decodedText}
          </div>
        </div>
      )}
    </div>
  );
}

function PassengerBarcodeSection({ barcode }: { barcode: PassengerBarcode }) {
  const [copied, setCopied] = useState(false);

  const copySignature = async () => {
    try {
      await navigator.clipboard.writeText(barcode.signature);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API requires secure context
    }
  };

  const vtimeFormatted = formatVtime(barcode.payload.vtime);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-3 px-1">
          PassengerBarcode
        </h2>
        <div className="flex gap-2 mb-3">
          <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
            {barcode.version}
          </span>
          <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${
            barcode.environment === 'PTG'
              ? 'bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300'
              : 'bg-yellow-100 dark:bg-yellow-900/50 text-yellow-700 dark:text-yellow-300'
          }`}>
            {barcode.environment === 'PTG' ? 'Production' : barcode.environment}
          </span>
        </div>
      </div>

      {/* Payload */}
      <div>
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-2 px-1">
          Payload
        </h3>
        <div className="space-y-2">
          <PayloadField label="ID" value={barcode.payload.id} mono />
          <PayloadField label="User" value={barcode.payload.user} mono />
          <div className="flex items-start gap-2 text-xs">
            <span className="text-gray-500 dark:text-gray-400 w-12 flex-shrink-0 pt-0.5">Org</span>
            <div className="flex items-center gap-1.5">
              <span className="text-gray-800 dark:text-gray-200 font-mono break-all">
                {barcode.payload.org}
              </span>
              {barcode.payload.isFake && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-xs font-medium rounded bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300">
                  <AlertTriangle className="w-3 h-3" />
                  FAKE
                </span>
              )}
            </div>
          </div>
          <PayloadField label="Prod" value={barcode.payload.prod} mono />

          {/* Validity Windows */}
          <div className="flex items-start gap-2 text-xs">
            <span className="text-gray-500 dark:text-gray-400 w-12 flex-shrink-0 pt-0.5">Valid</span>
            <div className="space-y-1">
              {vtimeFormatted.map((range, i) => (
                <div key={i} className="text-gray-800 dark:text-gray-200 font-mono text-[11px]">
                  {range}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Signature */}
      <div>
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-2 px-1">
          Signature
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-gray-700 dark:text-gray-300 truncate flex-1">
            {barcode.signature.substring(0, 24)}...
          </span>
          <button
            onClick={copySignature}
            className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
            title="Copy full signature"
          >
            {copied ? (
              <span className="text-xs text-green-600 dark:text-green-400">Copied</span>
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Live Fields */}
      <div>
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-2 px-1">
          Live Fields
        </h3>
        <div className="space-y-2">
          <PayloadField label="Time" value={barcode.timestamp} mono />
          <PayloadField label="TOTP" value={barcode.totp} mono />
        </div>
      </div>
    </div>
  );
}

function PayloadField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="text-gray-500 dark:text-gray-400 w-12 flex-shrink-0 pt-0.5">{label}</span>
      <span className={`text-gray-800 dark:text-gray-200 break-all ${mono ? 'font-mono' : ''}`}>
        {value}
      </span>
    </div>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-gray-500 dark:text-gray-400 mb-0.5">{label}</div>
      <div className="text-base font-semibold text-gray-900 dark:text-gray-100 tabular-nums">
        {value}
      </div>
    </div>
  );
}
