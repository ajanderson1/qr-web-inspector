import type { QRStructure, ModuleInfo } from '../lib/qr-structure.js';
import { MODULE_COLORS, MODULE_NAMES } from '../lib/qr-constants.js';
import {
  formatHex,
  formatBinary,
  describeCodeword,
} from '../lib/qr-data-decoder.js';
import type { CodewordInfo } from '../lib/qr-data-decoder.js';

interface ModuleTooltipProps {
  hoveredModule: ModuleInfo | null;
  hoveredSymbol: CodewordInfo | null;
  structure: QRStructure;
  mouseX: number;
  mouseY: number;
}

export function ModuleTooltip({ hoveredModule, hoveredSymbol, structure, mouseX, mouseY }: ModuleTooltipProps) {
  if (!hoveredModule) return null;

  const offsetX = 16;
  const offsetY = 16;
  const tooltipWidth = 280;

  const flipX = mouseX + offsetX + tooltipWidth > window.innerWidth;
  const flipY = mouseY + offsetY + 200 > window.innerHeight;

  const style: React.CSSProperties = {
    position: 'fixed',
    left: flipX ? mouseX - offsetX - tooltipWidth : mouseX + offsetX,
    top: flipY ? undefined : mouseY + offsetY,
    bottom: flipY ? window.innerHeight - mouseY + offsetY : undefined,
    width: tooltipWidth,
    zIndex: 50,
    pointerEvents: 'none' as const,
  };

  return (
    <div
      style={style}
      className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg p-3"
    >
      <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
        Module Details
      </div>

      <div
        className="text-sm font-semibold mb-3 flex items-center gap-2"
        style={{ color: MODULE_COLORS[hoveredModule.type] }}
      >
        <div
          className="w-3 h-3 rounded-sm"
          style={{ backgroundColor: MODULE_COLORS[hoveredModule.type] }}
        />
        {MODULE_NAMES[hoveredModule.type]}
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        <span className="text-gray-500 dark:text-gray-400">Position</span>
        <span className="text-gray-800 dark:text-gray-200 font-mono text-xs">
          ({hoveredModule.row}, {hoveredModule.col})
        </span>

        <span className="text-gray-500 dark:text-gray-400">Value</span>
        <span className="text-gray-800 dark:text-gray-200 font-mono text-xs">
          {hoveredModule.isBlack ? '1 (black)' : '0 (white)'}
        </span>

        {hoveredModule.codewordIndex !== undefined && (
          <>
            <span className="text-gray-500 dark:text-gray-400">Codeword</span>
            <span className="text-gray-800 dark:text-gray-200 font-mono text-xs">
              #{hoveredModule.codewordIndex}
            </span>
          </>
        )}

        {hoveredModule.bitIndex !== undefined && (
          <>
            <span className="text-gray-500 dark:text-gray-400">Bit Index</span>
            <span className="text-gray-800 dark:text-gray-200 font-mono text-xs">
              {hoveredModule.bitIndex}
            </span>
          </>
        )}
      </div>

      {/* RS Codeword details */}
      {hoveredModule.codewordIndex !== undefined && (
        <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-700">
          <div className="text-xs font-semibold mb-2 flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-sm" style={{ backgroundColor: 'rgb(0, 210, 210)' }} />
            <span className="text-cyan-600 dark:text-cyan-400">
              {hoveredModule.codewordIndex < structure.totalDataCodewords ? 'Data' : 'ECC'} Codeword #{hoveredModule.codewordIndex}
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-gray-500 dark:text-gray-400">Raw</span>
              <span className="text-gray-800 dark:text-gray-200 font-mono">
                {formatHex(structure.codewordValues[hoveredModule.codewordIndex], 8)}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-500 dark:text-gray-400">Binary</span>
              <span className="text-gray-800 dark:text-gray-200 font-mono">
                {formatBinary(structure.codewordValues[hoveredModule.codewordIndex], 8)}
              </span>
            </div>
            {/* Block info from de-interleave map */}
            {structure.deinterleaveMap[hoveredModule.codewordIndex] && (
              <div className="flex justify-between items-center">
                <span className="text-gray-500 dark:text-gray-400">Block</span>
                <span className="text-gray-800 dark:text-gray-200 font-mono">
                  Block {structure.deinterleaveMap[hoveredModule.codewordIndex].blockIndex + 1}, pos {structure.deinterleaveMap[hoveredModule.codewordIndex].positionInBlock}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Decoded Symbol details */}
      {hoveredSymbol && (
        <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-700">
          <div className="text-xs font-semibold mb-2 flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-sm" style={{ backgroundColor: 'rgb(255, 160, 0)' }} />
            <span className="text-amber-600 dark:text-amber-400">
              {hoveredSymbol.kind === 'ecc' ? 'ECC' : 'Symbol'} #{hoveredSymbol.index}
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-gray-500 dark:text-gray-400">Decoded</span>
              <span className="text-gray-800 dark:text-gray-200 font-mono">
                {describeCodeword(hoveredSymbol)}
              </span>
            </div>

            {hoveredSymbol.kind === 'character' && (
              <>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500 dark:text-gray-400">Mode</span>
                  <span className="text-gray-800 dark:text-gray-200">
                    {hoveredSymbol.mode}
                  </span>
                </div>
                {hoveredSymbol.charPosition >= 0 && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-500 dark:text-gray-400">Char</span>
                    <span className="text-gray-800 dark:text-gray-200 font-mono">
                      position {hoveredSymbol.charPosition}
                    </span>
                  </div>
                )}
              </>
            )}

            <div className="flex justify-between items-center">
              <span className="text-gray-500 dark:text-gray-400">Bits</span>
              <span className="text-gray-800 dark:text-gray-200 font-mono">
                {hoveredSymbol.bitSize}-bit [{hoveredSymbol.startBit}..{hoveredSymbol.endBit - 1}]
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-gray-500 dark:text-gray-400">Raw</span>
              <span className="text-gray-800 dark:text-gray-200 font-mono">
                {formatHex(hoveredSymbol.rawValue, hoveredSymbol.bitSize)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
