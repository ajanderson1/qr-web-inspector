import { useRef, useEffect, useState, useCallback } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import type { QRStructure, ModuleInfo, ModuleCoord } from '../lib/qr-structure.js';
import { MODULE_COLORS, computeCodewordOutline } from '../lib/qr-structure.js';
import type { QRModuleType, LayerVisibility } from '../lib/qr-constants.js';
import { ModuleTooltip } from './ModuleTooltip.js';
import type { CodewordInfo } from '../lib/qr-data-decoder.js';

interface QRCanvasProps {
  structure: QRStructure | null;
  layers: LayerVisibility;
  showOutlines: boolean;
  showCodewordOutlines: boolean;
  resolvedTheme: 'light' | 'dark';
  onHover: (module: ModuleInfo | null) => void;
  hoveredCodewordIndex: number | null;
  hoveredSymbolModules: ModuleCoord[] | null;
  hoveredModule: ModuleInfo | null;
  hoveredSymbol: CodewordInfo | null;
}

// Pre-compute RGBA color strings
const MODULE_COLORS_RGBA = Object.fromEntries(
  Object.entries(MODULE_COLORS).map(([type, hex]) => [type, hexToRgba(hex, 0.4)])
) as Record<QRModuleType, string>;

export function QRCanvas({
  structure,
  layers,
  showOutlines,
  showCodewordOutlines,
  resolvedTheme,
  onHover,
  hoveredCodewordIndex,
  hoveredSymbolModules,
  hoveredModule,
  hoveredSymbol,
}: QRCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoverCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  const lastHoveredRef = useRef<{ row: number; col: number } | null>(null);

  const getModuleSize = useCallback(() => {
    if (!structure || !containerRef.current) return 10;
    const rect = containerRef.current.getBoundingClientRect();
    const quietZoneModules = 4;
    const totalModules = structure.size + quietZoneModules;
    const maxSize = Math.min(rect.width, rect.height) * 0.9;
    return (maxSize / totalModules) * zoom;
  }, [structure, zoom]);

  // Main canvas render
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d')!;
    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    const needsResize = canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr);
    if (needsResize) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.scale(dpr, dpr);
    } else {
      ctx.clearRect(0, 0, rect.width, rect.height);
    }

    // Background
    ctx.fillStyle = resolvedTheme === 'dark' ? '#030712' : '#f3f4f6';
    ctx.fillRect(0, 0, rect.width, rect.height);

    if (!structure) return;

    const { size, modules } = structure;
    const moduleSize = getModuleSize();
    const quietZone = moduleSize * 2;
    const gridWidth = size * moduleSize;
    const startX = pan.x + (rect.width - gridWidth) / 2 - quietZone;
    const startY = pan.y + (rect.height - gridWidth) / 2 - quietZone;

    // Quiet zone with shadow
    ctx.shadowColor = resolvedTheme === 'dark' ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.1)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(startX, startY, gridWidth + quietZone * 2, gridWidth + quietZone * 2);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;

    // Black/white modules with integer coordinates
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const module = modules[row][col];
        const x = Math.round(startX + quietZone + col * moduleSize);
        const y = Math.round(startY + quietZone + row * moduleSize);
        const w = Math.round(startX + quietZone + (col + 1) * moduleSize) - x;
        const h = Math.round(startY + quietZone + (row + 1) * moduleSize) - y;

        ctx.fillStyle = module.isBlack ? '#000000' : '#ffffff';
        ctx.fillRect(x, y, w, h);
      }
    }

    // Colored overlays
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const module = modules[row][col];
        if (!layers[module.type]) continue;

        const x = Math.round(startX + quietZone + col * moduleSize);
        const y = Math.round(startY + quietZone + row * moduleSize);
        const w = Math.round(startX + quietZone + (col + 1) * moduleSize) - x;
        const h = Math.round(startY + quietZone + (row + 1) * moduleSize) - y;

        ctx.fillStyle = MODULE_COLORS_RGBA[module.type];
        ctx.fillRect(x, y, w, h);
      }
    }

    // Region outlines
    if (showOutlines && moduleSize > 3) {
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          const module = modules[row][col];
          if (!layers[module.type]) continue;

          const x = Math.round(startX + quietZone + col * moduleSize);
          const y = Math.round(startY + quietZone + row * moduleSize);
          const w = Math.round(startX + quietZone + (col + 1) * moduleSize) - x;
          const h = Math.round(startY + quietZone + (row + 1) * moduleSize) - y;
          const color = MODULE_COLORS[module.type];

          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1, moduleSize / 10);

          const needsTop = row === 0 || modules[row - 1][col].type !== module.type;
          const needsBottom = row === size - 1 || modules[row + 1][col].type !== module.type;
          const needsLeft = col === 0 || modules[row][col - 1].type !== module.type;
          const needsRight = col === size - 1 || modules[row][col + 1].type !== module.type;

          ctx.beginPath();
          if (needsTop) { ctx.moveTo(x, y); ctx.lineTo(x + w, y); }
          if (needsBottom) { ctx.moveTo(x, y + h); ctx.lineTo(x + w, y + h); }
          if (needsLeft) { ctx.moveTo(x, y); ctx.lineTo(x, y + h); }
          if (needsRight) { ctx.moveTo(x + w, y); ctx.lineTo(x + w, y + h); }
          ctx.stroke();
        }
      }
    }

    // Codeword outlines
    if (showCodewordOutlines && moduleSize > 4) {
      const dataColor = MODULE_COLORS.data;
      const eccColor = MODULE_COLORS.ecc;

      for (const [codewordIndex, cwModules] of structure.codewordModules) {
        if (cwModules.length === 0) continue;
        const isData = codewordIndex < structure.totalDataCodewords;
        if ((isData && !layers.data) || (!isData && !layers.ecc)) continue;

        const color = isData ? dataColor : eccColor;
        const outline = computeCodewordOutline(cwModules);
        if (!outline) continue;

        drawOutlinePath(ctx, outline.path, startX, startY, quietZone, moduleSize, color, Math.max(1.5, moduleSize / 6));
      }
    }

    // Grid lines when zoomed
    if (moduleSize > 15) {
      ctx.strokeStyle = resolvedTheme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (let i = 0; i <= size; i++) {
        const px = Math.round(startX + quietZone + i * moduleSize);
        ctx.moveTo(px, startY + quietZone);
        ctx.lineTo(px, startY + quietZone + size * moduleSize);
        const py = Math.round(startY + quietZone + i * moduleSize);
        ctx.moveTo(startX + quietZone, py);
        ctx.lineTo(startX + quietZone + size * moduleSize, py);
      }
      ctx.stroke();
    }
  }, [structure, layers, showOutlines, showCodewordOutlines, zoom, pan, resolvedTheme, getModuleSize]);

  // Hover overlay
  useEffect(() => {
    const hoverCanvas = hoverCanvasRef.current;
    const container = containerRef.current;
    if (!hoverCanvas || !container || !structure) return;

    const ctx = hoverCanvas.getContext('2d')!;
    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    hoverCanvas.width = Math.round(rect.width * dpr);
    hoverCanvas.height = Math.round(rect.height * dpr);
    hoverCanvas.style.width = `${rect.width}px`;
    hoverCanvas.style.height = `${rect.height}px`;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const moduleSize = getModuleSize();
    const quietZone = moduleSize * 2;
    const gridWidth = structure.size * moduleSize;
    const startX = pan.x + (rect.width - gridWidth) / 2 - quietZone;
    const startY = pan.y + (rect.height - gridWidth) / 2 - quietZone;

    const hasAnything = hoveredCodewordIndex !== null || (hoveredSymbolModules && hoveredSymbolModules.length > 0);
    if (!hasAnything) return;

    // Codeword highlight (cyan)
    if (hoveredCodewordIndex !== null) {
      const cwModules = structure.codewordModules.get(hoveredCodewordIndex);
      if (cwModules && cwModules.length > 0) {
        ctx.fillStyle = 'rgba(0, 210, 210, 0.25)';
        for (const [row, col] of cwModules) {
          const px = Math.round(startX + quietZone + col * moduleSize);
          const py = Math.round(startY + quietZone + row * moduleSize);
          const pw = Math.round(startX + quietZone + (col + 1) * moduleSize) - px;
          const ph = Math.round(startY + quietZone + (row + 1) * moduleSize) - py;
          ctx.fillRect(px, py, pw, ph);
        }

        const outline = computeCodewordOutline(cwModules);
        if (outline) {
          drawOutlinePath(ctx, outline.path, startX, startY, quietZone, moduleSize, 'rgba(0, 220, 220, 0.7)', Math.max(1.5, moduleSize / 7));
        }
      }
    }

    // Symbol highlight (amber)
    if (hoveredSymbolModules && hoveredSymbolModules.length > 0) {
      ctx.fillStyle = 'rgba(255, 160, 0, 0.35)';
      for (const [row, col] of hoveredSymbolModules) {
        const px = Math.round(startX + quietZone + col * moduleSize);
        const py = Math.round(startY + quietZone + row * moduleSize);
        const pw = Math.round(startX + quietZone + (col + 1) * moduleSize) - px;
        const ph = Math.round(startY + quietZone + (row + 1) * moduleSize) - py;
        ctx.fillRect(px, py, pw, ph);
      }

      const outline = computeCodewordOutline(hoveredSymbolModules);
      if (outline) {
        drawOutlinePath(ctx, outline.path, startX, startY, quietZone, moduleSize, 'rgba(255, 180, 0, 0.9)', Math.max(2, moduleSize / 5));
      }
    }
  }, [structure, hoveredCodewordIndex, hoveredSymbolModules, zoom, pan, getModuleSize]);

  // Mouse handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    setMousePos({ x: e.clientX, y: e.clientY });

    if (isDragging) {
      setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    } else if (structure && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const moduleSize = getModuleSize();
      const quietZone = moduleSize * 2;
      const gridWidth = structure.size * moduleSize;
      const startX = pan.x + (rect.width - gridWidth) / 2 - quietZone;
      const startY = pan.y + (rect.height - gridWidth) / 2 - quietZone;

      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const col = Math.floor((mouseX - startX - quietZone) / moduleSize);
      const row = Math.floor((mouseY - startY - quietZone) / moduleSize);

      if (row >= 0 && row < structure.size && col >= 0 && col < structure.size) {
        if (row !== lastHoveredRef.current?.row || col !== lastHoveredRef.current?.col) {
          lastHoveredRef.current = { row, col };
          onHover(structure.modules[row][col]);
        }
      } else {
        if (lastHoveredRef.current !== null) {
          lastHoveredRef.current = null;
          onHover(null);
        }
      }
    }
  };

  const handleMouseUp = () => setIsDragging(false);
  const handleMouseLeave = () => {
    setIsDragging(false);
    setMousePos(null);
    lastHoveredRef.current = null;
    onHover(null);
  };

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    if (!containerRef.current || !structure) return;

    const rect = containerRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = Math.max(0.5, Math.min(20, zoom * factor));
    if (newZoom === zoom) return;

    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const worldX = (mouseX - centerX - pan.x) / zoom;
    const worldY = (mouseY - centerY - pan.y) / zoom;
    const newPanX = mouseX - centerX - worldX * newZoom;
    const newPanY = mouseY - centerY - worldY * newZoom;

    setZoom(newZoom);
    setPan({ x: newPanX, y: newPanY });
  }, [zoom, pan, structure]);

  const resetView = () => { setZoom(1); setPan({ x: 0, y: 0 }); };
  const zoomIn = useCallback(() => setZoom(z => Math.min(20, z * 1.25)), []);
  const zoomOut = useCallback(() => setZoom(z => Math.max(0.5, z / 1.25)), []);

  return (
    <div className="relative flex-1 bg-gray-100 dark:bg-gray-950 rounded-xl overflow-hidden transition-colors" ref={containerRef}>
      <canvas
        ref={canvasRef}
        className="w-full h-full"
        style={{ cursor: isDragging ? 'grabbing' : 'crosshair' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onWheel={handleWheel}
      />
      <canvas
        ref={hoverCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Zoom controls */}
      <div className="absolute top-3 right-3 flex flex-col gap-1.5">
        <button onClick={zoomIn} className="p-2 bg-white dark:bg-gray-800 rounded-lg shadow-sm hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors border border-gray-200 dark:border-gray-700" title="Zoom in">
          <ZoomIn className="w-4 h-4 text-gray-600 dark:text-gray-300" />
        </button>
        <button onClick={zoomOut} className="p-2 bg-white dark:bg-gray-800 rounded-lg shadow-sm hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors border border-gray-200 dark:border-gray-700" title="Zoom out">
          <ZoomOut className="w-4 h-4 text-gray-600 dark:text-gray-300" />
        </button>
        <button onClick={resetView} className="p-2 bg-white dark:bg-gray-800 rounded-lg shadow-sm hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors border border-gray-200 dark:border-gray-700" title="Reset view">
          <RotateCcw className="w-4 h-4 text-gray-600 dark:text-gray-300" />
        </button>
      </div>

      {/* Zoom indicator */}
      <div className="absolute bottom-3 right-3 px-2 py-1 bg-white/90 dark:bg-gray-800/90 rounded-md text-xs font-mono text-gray-600 dark:text-gray-400 backdrop-blur-sm border border-gray-200 dark:border-gray-700">
        {Math.round(zoom * 100)}%
      </div>

      {/* Tooltip */}
      {structure && mousePos && (
        <ModuleTooltip
          hoveredModule={hoveredModule}
          hoveredSymbol={hoveredSymbol}
          structure={structure}
          mouseX={mousePos.x}
          mouseY={mousePos.y}
        />
      )}
    </div>
  );
}

// --- Helpers ---

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawOutlinePath(
  ctx: CanvasRenderingContext2D,
  path: string,
  startX: number,
  startY: number,
  quietZone: number,
  moduleSize: number,
  color: string,
  lineWidth: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const pathParts = path.split(/(?=[MLZ])/);
  ctx.beginPath();

  for (const part of pathParts) {
    const cmd = part[0];
    const coords = part.slice(1).trim().split(/\s+/).map(Number);

    if (cmd === 'M' && coords.length >= 2) {
      ctx.moveTo(startX + quietZone + coords[0] * moduleSize, startY + quietZone + coords[1] * moduleSize);
    } else if (cmd === 'L' && coords.length >= 2) {
      ctx.lineTo(startX + quietZone + coords[0] * moduleSize, startY + quietZone + coords[1] * moduleSize);
    } else if (cmd === 'Z') {
      ctx.closePath();
    }
  }

  ctx.stroke();
}
