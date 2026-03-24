import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { Upload, QrCode } from 'lucide-react';
import { useTheme } from './hooks/useTheme.js';
import { ThemeToggle } from './components/ThemeToggle.js';
import { QRCanvas } from './components/QRCanvas.js';
import { ControlPanel } from './components/ControlPanel.js';
import { InfoPanel } from './components/InfoPanel.js';
import { loadImage, loadImageFromUrl, decodeQR, extractNormalizedGrid, extractBinaryGridForVersion, setDebugMode } from './lib/qr-decoder.js';
import { analyzeQRGrid } from './lib/qr-structure.js';
import type { QRStructure, ModuleInfo } from './lib/qr-structure.js';
import type { LayerVisibility } from './lib/qr-constants.js';
import { decodeQRData, findSymbolAtBit, getModulesForBitRange } from './lib/qr-data-decoder.js';
import type { CodewordInfo } from './lib/qr-data-decoder.js';
import { parsePassengerBarcode } from './lib/passenger-barcode.js';
import type { ParseResult } from './lib/passenger-barcode.js';

// Debug mode via URL parameter
const isDebugMode = new URLSearchParams(window.location.search).get('debug') === '1';
if (isDebugMode) {
  setDebugMode(true);
  console.log('[QR DEBUG] Debug mode enabled');
}

function App() {
  const { theme, resolvedTheme, setTheme } = useTheme();

  const [structure, setStructure] = useState<QRStructure | null>(null);
  const [codewordInfos, setCodewordInfos] = useState<CodewordInfo[]>([]);
  const [decodedText, setDecodedText] = useState('');
  const [passengerBarcode, setPassengerBarcode] = useState<ParseResult | null>(null);
  const [hoveredModule, setHoveredModule] = useState<ModuleInfo | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [layers, setLayers] = useState<LayerVisibility>({
    finder: true,
    alignment: true,
    timing: true,
    format: true,
    data: true,
    ecc: true,
    padding: true,
  });

  const [showOutlines, setShowOutlines] = useState(false);
  const [showCodewordOutlines, setShowCodewordOutlines] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pipelineIdRef = useRef(0);

  const processImageData = useCallback(async (imageData: ImageData) => {
    const thisId = ++pipelineIdRef.current;
    setIsLoading(true);
    setError(null);
    setHoveredModule(null);

    try {
      if (isDebugMode) {
        console.log('[QR DEBUG] Processing image', { width: imageData.width, height: imageData.height });
      }

      const result = await decodeQR(imageData);

      // Race guard: abort if a newer pipeline started
      if (pipelineIdRef.current !== thisId) return;

      if (!result.success) {
        setError(result.error);
        setStructure(null);
        setCodewordInfos([]);
        setDecodedText('');
        setPassengerBarcode(null);
        return;
      }

      const { qr } = result;
      const gridSize = qr.version * 4 + 17;

      if (isDebugMode) {
        console.log('[QR DEBUG] Decoded', {
          text: qr.text.substring(0, 50) + '...',
          version: qr.version,
          ecLevel: qr.ecLevel,
          maskPattern: qr.maskPattern,
          gridSize,
        });
      }

      // Extract normalized grid
      const { normalizedImage } = extractNormalizedGrid(imageData, qr.position, 512);

      if (pipelineIdRef.current !== thisId) return;

      // Resample at QR grid resolution
      const grid = extractBinaryGridForVersion(normalizedImage, gridSize);

      if (isDebugMode) {
        console.log('[QR DEBUG] Grid extracted', { gridSize, gridRows: grid.length, gridCols: grid[0]?.length });
      }

      // Analyze structure
      const analyzedStructure = analyzeQRGrid(grid, qr.version, qr.ecLevel, qr.maskPattern);

      if (pipelineIdRef.current !== thisId) return;

      if (isDebugMode) {
        console.log('[QR DEBUG] Structure analyzed', {
          totalDataCW: analyzedStructure.totalDataCodewords,
          totalEccCW: analyzedStructure.totalEccCodewords,
          codewordValues: analyzedStructure.codewordValues.length,
        });
        (window as unknown as Record<string, unknown>)._structure = analyzedStructure;
        (window as unknown as Record<string, unknown>)._grid = grid;
      }

      // Decode data
      const { codewordInfos: decodedInfos, decodedText: text } = decodeQRData(
        analyzedStructure.deinterleavedDataCodewords,
        qr.version,
        analyzedStructure.totalDataCodewords,
      );

      if (pipelineIdRef.current !== thisId) return;

      // Use ZXing's decoded text (more reliable) but keep our codewordInfos for hover
      const finalText = qr.text;

      // Parse PassengerBarcode
      const pbResult = parsePassengerBarcode(finalText);

      if (isDebugMode) {
        console.log('[QR DEBUG] PassengerBarcode parse:', pbResult);
        (window as unknown as Record<string, unknown>)._codewordInfos = decodedInfos;
      }

      setStructure(analyzedStructure);
      setCodewordInfos(decodedInfos);
      setDecodedText(finalText);
      setPassengerBarcode(pbResult);

      // Also try our decoded text if ZXing text doesn't match
      if (!pbResult.ok && text) {
        const pbResult2 = parsePassengerBarcode(text);
        if (pbResult2.ok) {
          setPassengerBarcode(pbResult2);
        }
      }
    } catch (err) {
      if (pipelineIdRef.current !== thisId) return;
      console.error('[QR DEBUG] Processing error', err);
      setError(err instanceof Error ? err.message : 'Failed to process image');
      setStructure(null);
      setCodewordInfos([]);
      setDecodedText('');
      setPassengerBarcode(null);
    } finally {
      if (pipelineIdRef.current === thisId) {
        setIsLoading(false);
      }
    }
  }, []);

  const processFile = useCallback(async (file: File) => {
    const imageData = await loadImage(file);
    await processImageData(imageData);
  }, [processImageData]);

  // Debug mode: auto-load sample on mount
  useEffect(() => {
    if (isDebugMode) {
      console.log('[QR DEBUG] Auto-loading sample-1.png...');
      loadImageFromUrl('/samples/sample-1.png')
        .then(imageData => processImageData(imageData))
        .catch(err => {
          console.error('[QR DEBUG] Failed to load sample', err);
          setError('Debug mode: Failed to load sample image.');
        });
    }
  }, [processImageData]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  }, [processFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      processFile(file);
    } else {
      setError('Please drop an image file');
    }
  }, [processFile]);

  const handleClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const sampleBarcodes = [
    { src: '/samples/sample-1.png', label: 'Sample 1' },
    { src: '/samples/sample-2.png', label: 'Sample 2' },
    { src: '/samples/sample-3.png', label: 'Sample 3' },
    { src: '/samples/sample-4.png', label: 'Sample 4' },
    { src: '/samples/sample-5.png', label: 'Sample 5' },
  ];

  const handleSampleClick = useCallback((e: React.MouseEvent, src: string) => {
    e.stopPropagation();
    loadImageFromUrl(src)
      .then(imageData => processImageData(imageData))
      .catch(() => setError('Failed to load sample image.'));
  }, [processImageData]);

  // Derive hovered symbol from hovered module's bit position
  const hoveredSymbol = useMemo((): CodewordInfo | null => {
    if (!hoveredModule || !structure || hoveredModule.codewordIndex === undefined || hoveredModule.bitIndex === undefined) {
      return null;
    }
    const dataBitIndex = hoveredModule.codewordIndex * 8 + hoveredModule.bitIndex;
    return findSymbolAtBit(dataBitIndex, codewordInfos) ?? null;
  }, [hoveredModule, structure, codewordInfos]);

  const hoveredSymbolModules = useMemo(() => {
    if (!hoveredSymbol || !structure) return null;
    return getModulesForBitRange(hoveredSymbol.startBit, hoveredSymbol.endBit, structure.dataBitPositions);
  }, [hoveredSymbol, structure]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors duration-200">
      {/* Header */}
      <header>
        <div className="h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500" />
        <div className="h-14 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 transition-colors duration-200">
          <div className="h-full flex items-center justify-between max-w-[1920px] mx-auto px-4">
            <div className="flex items-center gap-2.5">
              <QrCode className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <div>
                <span className="font-semibold text-gray-900 dark:text-white text-sm leading-tight block tracking-tight">
                  QR Inspector
                </span>
                <span className="text-[11px] text-gray-400 dark:text-gray-500 leading-tight">
                  Barcode Structure Viewer
                </span>
              </div>
            </div>
            <ThemeToggle theme={theme} setTheme={setTheme} />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex h-[calc(100vh-60px)]">
        {/* Left Panel - Controls */}
        <aside className="w-72 border-r border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-y-auto transition-colors duration-200">
          <div className="p-4">
            <ControlPanel
              layers={layers}
              setLayers={setLayers}
              showOutlines={showOutlines}
              setShowOutlines={setShowOutlines}
              showCodewordOutlines={showCodewordOutlines}
              setShowCodewordOutlines={setShowCodewordOutlines}
            />
          </div>
        </aside>

        {/* Center - Canvas */}
        <div
          className="flex-1 flex flex-col p-4 relative bg-gray-100 dark:bg-gray-950 transition-colors duration-200"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          style={{ pointerEvents: isLoading ? 'none' : 'auto' }}
        >
          {/* Upload Area */}
          {!structure && !isLoading && (
            <div
              className={`absolute inset-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed transition-all duration-200 cursor-pointer ${
                isDragging
                  ? 'border-gray-400 dark:border-gray-500 bg-gray-50 dark:bg-gray-800/50 scale-[1.01]'
                  : 'border-gray-300 dark:border-gray-700 hover:border-gray-400 dark:hover:border-gray-600 bg-white dark:bg-gray-900'
              }`}
              onClick={handleClick}
            >
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 transition-colors ${
                isDragging ? 'bg-gray-200 dark:bg-gray-700' : 'bg-gray-100 dark:bg-gray-800'
              }`}>
                <Upload className={`w-8 h-8 transition-colors ${
                  isDragging ? 'text-gray-600 dark:text-gray-300' : 'text-gray-400 dark:text-gray-500'
                }`} />
              </div>
              <p className="text-base font-medium text-gray-700 dark:text-gray-200 mb-1">
                Drop a QR code image here
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-500">
                or click to browse
              </p>
              <div className="mt-6 flex flex-col items-center gap-2" onClick={e => e.stopPropagation()}>
                <p className="text-xs text-gray-400 dark:text-gray-600">Try a sample</p>
                <div className="flex gap-2">
                  {sampleBarcodes.map((sample) => (
                    <button
                      key={sample.src}
                      onClick={(e) => handleSampleClick(e, sample.src)}
                      title={sample.label}
                      className="w-11 h-11 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-gray-400 dark:hover:border-gray-500 hover:shadow-sm transition-all duration-150 overflow-hidden p-0.5"
                    >
                      <img
                        src={sample.src}
                        alt={sample.label}
                        className="w-full h-full object-contain"
                        draggable={false}
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Loading State */}
          {isLoading && (
            <div className="absolute inset-4 flex flex-col items-center justify-center rounded-2xl bg-white/90 dark:bg-gray-900/90 backdrop-blur-sm z-10 transition-colors">
              <div className="w-12 h-12 border-4 border-gray-300 dark:border-gray-600 border-t-gray-600 dark:border-t-gray-300 rounded-full animate-spin mb-4" />
              <p className="text-gray-600 dark:text-gray-300 font-medium">Analyzing QR code...</p>
            </div>
          )}

          {/* Error State */}
          {error && !isLoading && (
            <div className="absolute inset-x-4 top-4 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 rounded-xl transition-colors z-20">
              <p className="text-red-600 dark:text-red-400 text-center text-sm">{error}</p>
              <button
                onClick={() => setError(null)}
                className="mt-2 mx-auto block text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Canvas */}
          {structure && (
            <QRCanvas
              structure={structure}
              layers={layers}
              showOutlines={showOutlines}
              showCodewordOutlines={showCodewordOutlines}
              resolvedTheme={resolvedTheme}
              onHover={setHoveredModule}
              hoveredCodewordIndex={hoveredModule?.codewordIndex ?? null}
              hoveredSymbolModules={hoveredSymbolModules}
              hoveredModule={hoveredModule}
              hoveredSymbol={hoveredSymbol}
            />
          )}

          {/* Drag overlay */}
          {isDragging && structure && (
            <div className="absolute inset-4 flex items-center justify-center rounded-2xl border-2 border-dashed border-gray-400 dark:border-gray-500 bg-gray-50/80 dark:bg-gray-800/80 backdrop-blur-sm pointer-events-none transition-colors">
              <p className="text-gray-600 dark:text-gray-300 font-medium">Drop to load new QR code</p>
            </div>
          )}
        </div>

        {/* Right Panel - Info */}
        <aside className="w-80 border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-y-auto transition-colors duration-200">
          <div className="p-4 space-y-4">
            {structure && (
              <button
                onClick={handleClick}
                className="w-full py-2.5 px-4 bg-gray-900 dark:bg-gray-100 hover:bg-gray-800 dark:hover:bg-white rounded-lg text-white dark:text-gray-900 text-sm font-medium transition-colors flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" />
                Load New Image
              </button>
            )}

            <InfoPanel
              structure={structure}
              decodedText={decodedText}
              passengerBarcode={passengerBarcode}
            />
          </div>
        </aside>
      </main>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}

export default App;
