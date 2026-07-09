import { useState, useRef, useEffect, useCallback, PointerEvent } from 'react';
import { Point } from '../types';
import { autoDetectCorners, warpPerspective } from '../lib/cvUtils';
import { ArrowLeft, RotateCw, Scan, Check, Undo } from 'lucide-react';
import { motion } from 'motion/react';

interface DocumentCropProps {
  imageSrc: string; // Base64 original image
  onCropped: (croppedImageBase64: string, corners: Point[]) => void;
  onCancel: () => void;
}

export default function DocumentCrop({ imageSrc, onCropped, onCancel }: DocumentCropProps) {
  const [corners, setCorners] = useState<Point[]>([
    { x: 0.15, y: 0.15 }, // TL
    { x: 0.85, y: 0.15 }, // TR
    { x: 0.85, y: 0.85 }, // BR
    { x: 0.15, y: 0.85 }, // BL
  ]);
  
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [rotation, setRotation] = useState<number>(0); // 0, 90, 180, 270

  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);

  // Load image and run initial auto corner detection
  useEffect(() => {
    const img = new Image();
    img.src = imageSrc;
    img.onload = () => {
      const detected = autoDetectCorners(img);
      setCorners(detected);
    };
  }, [imageSrc]);

  // Update image layout size on mount and window resize
  const updateLayoutSize = useCallback(() => {
    if (imageRef.current) {
      setImageSize({
        width: imageRef.current.clientWidth,
        height: imageRef.current.clientHeight,
      });
    }
  }, []);

  useEffect(() => {
    updateLayoutSize();
    window.addEventListener('resize', updateLayoutSize);
    return () => window.removeEventListener('resize', updateLayoutSize);
  }, [updateLayoutSize]);

  // Handler for rotating the image by 90 degrees
  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
    // After rotation, reset corners slightly to avoid being out of bounds
    setCorners([
      { x: 0.15, y: 0.15 },
      { x: 0.85, y: 0.15 },
      { x: 0.85, y: 0.85 },
      { x: 0.15, y: 0.85 },
    ]);
  };

  // Run auto corner detection on demand
  const handleAutoDetect = () => {
    if (imageRef.current) {
      const detected = autoDetectCorners(imageRef.current);
      setCorners(detected);
    }
  };

  // Convert client coordinate of pointer event to normalized image coordinates [0, 1]
  const getNormalizedPoint = (clientX: number, clientY: number): Point => {
    if (!imageRef.current) return { x: 0, y: 0 };
    const rect = imageRef.current.getBoundingClientRect();
    
    // Calculate relative coordinates in [0, 1] range
    let x = (clientX - rect.left) / rect.width;
    let y = (clientY - rect.top) / rect.height;

    // Clamp values between 0 and 1
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));

    return { x, y };
  };

  // Draw magnifying glass content
  const updateLoupe = useCallback((point: Point) => {
    const canvas = loupeCanvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width; // 120px
    ctx.clearRect(0, 0, size, size);

    // Source image dimensions
    const srcWidth = img.naturalWidth;
    const srcHeight = img.naturalHeight;

    // Convert normalized coordinate to natural pixels
    const sourceX = point.x * srcWidth;
    const sourceY = point.y * srcHeight;

    // Zoom level
    const zoom = 2.5;
    const sWidth = size / zoom;
    const sHeight = size / zoom;

    ctx.drawImage(
      img,
      sourceX - sWidth / 2,
      sourceY - sHeight / 2,
      sWidth,
      sHeight,
      0,
      0,
      size,
      size
    );

    // Draw red target crosshair in the center of the loupe
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Horizontal line
    ctx.moveTo(size / 2 - 10, size / 2);
    ctx.lineTo(size / 2 + 10, size / 2);
    // Vertical line
    ctx.moveTo(size / 2, size / 2 - 10);
    ctx.lineTo(size / 2, size / 2 + 10);
    ctx.stroke();

    // Draw center circle
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 4, 0, 2 * Math.PI);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
  }, []);

  const handlePointerDown = (index: number, e: PointerEvent) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setActiveCorner(index);
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    updateLoupe(pt);
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (activeCorner === null) return;
    e.preventDefault();
    
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    
    // Update active corner coordinates
    setCorners((prev) => {
      const next = [...prev];
      next[activeCorner] = pt;
      return next;
    });

    updateLoupe(pt);
  };

  const handlePointerUp = (e: PointerEvent) => {
    if (activeCorner === null) return;
    e.preventDefault();
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    setActiveCorner(null);
  };

  const handleSave = () => {
    if (!imageRef.current) return;

    const img = imageRef.current;
    
    // Apply rotation if needed before warping
    let workingImg: HTMLImageElement | HTMLCanvasElement = img;
    if (rotation !== 0) {
      const rotCanvas = document.createElement('canvas');
      const ctx = rotCanvas.getContext('2d');
      if (ctx) {
        if (rotation === 90 || rotation === 270) {
          rotCanvas.width = img.naturalHeight;
          rotCanvas.height = img.naturalWidth;
        } else {
          rotCanvas.width = img.naturalWidth;
          rotCanvas.height = img.naturalHeight;
        }
        
        ctx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
        workingImg = rotCanvas;
      }
    }

    // Get actual width and height of the working image (accounting for rotation)
    const srcWidth = workingImg instanceof HTMLImageElement ? workingImg.naturalWidth : workingImg.width;
    const srcHeight = workingImg instanceof HTMLImageElement ? workingImg.naturalHeight : workingImg.height;

    // Calculate actual pixel coordinates of corners in the source image
    const p0 = { x: corners[0].x * srcWidth, y: corners[0].y * srcHeight };
    const p1 = { x: corners[1].x * srcWidth, y: corners[1].y * srcHeight };
    const p2 = { x: corners[2].x * srcWidth, y: corners[2].y * srcHeight };
    const p3 = { x: corners[3].x * srcWidth, y: corners[3].y * srcHeight };

    // Calculate top and bottom widths of the cropped polygon
    const w1 = Math.sqrt(Math.pow(p1.x - p0.x, 2) + Math.pow(p1.y - p0.y, 2));
    const w2 = Math.sqrt(Math.pow(p2.x - p3.x, 2) + Math.pow(p2.y - p3.y, 2));
    const maxW = Math.max(w1, w2);

    // Calculate left and right heights of the cropped polygon
    const h1 = Math.sqrt(Math.pow(p3.x - p0.x, 2) + Math.pow(p3.y - p0.y, 2));
    const h2 = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
    const maxH = Math.max(h1, h2);

    // Set high-quality resolution (e.g. up to 1800px on the longest edge) while preserving the exact aspect ratio of the crop
    const MAX_DIM = 1800;
    let destWidth = Math.round(maxW);
    let destHeight = Math.round(maxH);

    if (destWidth > MAX_DIM || destHeight > MAX_DIM) {
      const ratio = Math.min(MAX_DIM / destWidth, MAX_DIM / destHeight);
      destWidth = Math.round(destWidth * ratio);
      destHeight = Math.round(destHeight * ratio);
    }

    // Guard against edge cases
    destWidth = Math.max(destWidth, 200);
    destHeight = Math.max(destHeight, 200);

    const warpedCanvas = warpPerspective(workingImg, corners, destWidth, destHeight);
    const base64Warped = warpedCanvas.toDataURL('image/jpeg', 0.95);
    onCropped(base64Warped, corners);
  };

  // Convert normalized corner coordinate to CSS absolute pixels
  const getPixelCoord = (pt: Point) => {
    return {
      x: pt.x * imageSize.width,
      y: pt.y * imageSize.height,
    };
  };

  const tlPixel = getPixelCoord(corners[0]);
  const trPixel = getPixelCoord(corners[1]);
  const brPixel = getPixelCoord(corners[2]);
  const blPixel = getPixelCoord(corners[3]);

  // Points path for SVG polygonal overlay
  const polygonPointsPath = `${tlPixel.x},${tlPixel.y} ${trPixel.x},${trPixel.y} ${brPixel.x},${brPixel.y} ${blPixel.x},${blPixel.y}`;

  // Get current active point normalized position for loupe positioning
  const activePt = activeCorner !== null ? corners[activeCorner] : null;

  return (
    <div className="flex flex-col h-screen bg-[#0A0A0B] text-white select-none font-sans">
      {/* Top Header */}
      <header className="flex items-center justify-between px-4 py-3 bg-[#111112] border-b border-white/10 shrink-0">
        <button 
          onClick={onCancel}
          id="btn-crop-back"
          className="p-2 hover:bg-white/5 rounded-full transition-colors flex items-center gap-1 text-slate-300 hover:text-white"
        >
          <ArrowLeft size={20} />
          <span className="text-sm font-medium">Volver</span>
        </button>
        <h1 className="text-sm font-bold tracking-wider uppercase text-slate-200 text-center flex-1">Ajustar Esquinas</h1>
        <button 
          onClick={handleSave}
          id="btn-crop-done"
          className="p-2 bg-blue-600 hover:bg-blue-500 rounded-full text-white shadow-lg shadow-blue-500/20 transition-colors flex items-center justify-center"
          title="Confirmar Recorte"
        >
          <Check size={20} className="stroke-[2.5]" />
        </button>
      </header>

      {/* Main Crop Workspace */}
      <div 
        ref={containerRef}
        className="flex-1 relative flex items-center justify-center overflow-hidden p-4 min-h-0 bg-black/30"
      >
        <div 
          className="relative max-w-full max-h-full aspect-auto transition-transform duration-300"
          style={{ transform: `rotate(${rotation}deg)` }}
        >
          {/* Document Image */}
          <img
            ref={imageRef}
            src={imageSrc}
            alt="Original Scan"
            onLoad={updateLayoutSize}
            className="max-h-[60vh] max-w-full md:max-h-[70vh] rounded-sm object-contain shadow-2xl pointer-events-none border border-white/5"
          />

          {/* Interactive SVG Overlay */}
          {imageSize.width > 0 && (
            <svg 
              className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
              viewBox={`0 0 ${imageSize.width} ${imageSize.height}`}
            >
              {/* Highlight Overlay representing dark background outside selection */}
              <defs>
                <mask id="selection-mask">
                  <rect width="100%" height="100%" fill="white" />
                  <polygon points={polygonPointsPath} fill="black" />
                </mask>
              </defs>
              <rect 
                width="100%" 
                height="100%" 
                fill="black" 
                fillOpacity="0.45" 
                mask="url(#selection-mask)" 
              />

              {/* Glowing Outline */}
              <polygon
                points={polygonPointsPath}
                fill="none"
                stroke="#3b82f6"
                strokeWidth="2.5"
                strokeDasharray="4 4"
                className="drop-shadow-[0_0_8px_rgba(59,130,246,0.6)]"
              />
              <polygon
                points={polygonPointsPath}
                fill="none"
                stroke="#3b82f6"
                strokeWidth="1"
              />
            </svg>
          )}

          {/* Draggable Corner Handles */}
          {imageSize.width > 0 && corners.map((pt, idx) => {
            const pix = getPixelCoord(pt);
            return (
              <div
                key={idx}
                id={`crop-handle-${idx}`}
                className="absolute w-12 h-12 flex items-center justify-center cursor-pointer overflow-visible pointer-events-auto animate-pulse-slow"
                style={{
                  left: pix.x - 24,
                  top: pix.y - 24,
                  touchAction: 'none'
                }}
                onPointerDown={(e) => handlePointerDown(idx, e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
              >
                {/* Glowing Outer Dot */}
                <div className="w-5.5 h-5.5 rounded-full bg-blue-500 border-[2.5px] border-white shadow-xl shadow-blue-500/30 flex items-center justify-center transition-transform hover:scale-125">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-900" />
                </div>
              </div>
            );
          })}
        </div>

        {/* Magnifying Loupe Overlay */}
        {activeCorner !== null && activePt && (
          <div 
            className="absolute z-50 pointer-events-none flex flex-col items-center"
            style={{
              // Position loupe either top-left or top-right based on active corner to avoid finger obstruction
              top: '20px',
              left: activePt.x > 0.5 ? '20px' : 'auto',
              right: activePt.x <= 0.5 ? '20px' : 'auto',
            }}
          >
            <div className="bg-[#111112] border border-white/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider rounded-lg mb-1 text-slate-300 shadow-xl">
              LUPA DE AJUSTE
            </div>
            <canvas
              ref={loupeCanvasRef}
              width={140}
              height={140}
              className="w-[140px] h-[140px] rounded-full border-[4px] border-blue-500 shadow-2xl bg-black"
            />
          </div>
        )}
      </div>

      {/* Helper Guidance Banner */}
      <div className="px-4 py-2 bg-black/40 border-t border-white/5 text-center text-xs text-slate-400 font-medium shrink-0">
        Arrastra las esquinas circulares para alinear los bordes del documento
      </div>

      {/* Bottom Control Bar */}
      <footer className="flex items-center justify-around p-4 bg-[#111112] border-t border-white/10 shrink-0">
        <button
          onClick={handleRotate}
          id="btn-crop-rotate"
          className="flex flex-col items-center justify-center text-slate-400 hover:text-white transition-colors gap-1.5 py-1 px-3 rounded-lg hover:bg-white/5"
        >
          <RotateCw size={20} />
          <span className="text-[11px] font-semibold">Rotar 90°</span>
        </button>

        <button
          onClick={handleAutoDetect}
          id="btn-crop-autodetect"
          className="flex flex-col items-center justify-center text-blue-400 hover:text-blue-300 transition-colors gap-1.5 py-2 px-5 bg-blue-950/20 border border-blue-500/20 rounded-xl shadow-[0_0_15px_rgba(37,99,235,0.1)]"
        >
          <Scan size={20} />
          <span className="text-[11px] font-semibold">Auto-Detectar</span>
        </button>

        <button
          onClick={() => {
            setCorners([
              { x: 0.1, y: 0.1 },
              { x: 0.9, y: 0.1 },
              { x: 0.9, y: 0.9 },
              { x: 0.1, y: 0.9 },
            ]);
          }}
          id="btn-crop-reset"
          className="flex flex-col items-center justify-center text-slate-400 hover:text-white transition-colors gap-1.5 py-1 px-3 rounded-lg hover:bg-white/5"
        >
          <Undo size={20} />
          <span className="text-[11px] font-semibold">Reiniciar</span>
        </button>
      </footer>
    </div>
  );
}
