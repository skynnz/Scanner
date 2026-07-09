import { useEffect, useRef, useState, useCallback, ChangeEvent } from 'react';
import { Camera, RefreshCw, Upload, Sparkles, AlertCircle, Zap, ZapOff } from 'lucide-react';

interface CameraScannerProps {
  onImageCaptured: (imageSrc: string) => void;
  onCancel: () => void;
}

export default function CameraScanner({ onImageCaptured, onCancel }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);

  // Scan available camera devices
  useEffect(() => {
    async function getDevices() {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter((d) => d.kind === 'videoinput');
        setCameras(videoDevices);
        
        // Find back camera if available, otherwise pick the first one
        const backCam = videoDevices.find(
          (d) => d.label.toLowerCase().includes('back') || d.label.toLowerCase().includes('environment')
        );
        
        if (backCam) {
          setActiveCameraId(backCam.deviceId);
          setFacingMode('environment');
        } else if (videoDevices.length > 0) {
          setActiveCameraId(videoDevices[0].deviceId);
        }
      } catch (err) {
        console.warn('Error listing devices:', err);
      }
    }
    getDevices();
  }, []);

  // Initialize camera stream
  const startCamera = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    // Stop any existing stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
    }

    const constraints: MediaStreamConstraints = {
      video: activeCameraId 
        ? { 
            deviceId: { exact: activeCameraId },
            width: { ideal: 3840 },
            height: { ideal: 2160 }
          }
        : { 
            facingMode: facingMode,
            width: { ideal: 3840 },
            height: { ideal: 2160 }
          },
      audio: false,
    };

    try {
      // Prompt permissions
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      
      // Check if this camera track supports Torch (flashlight)
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities = track.getCapabilities ? track.getCapabilities() : {};
        // @ts-ignore
        if (capabilities.torch) {
          setHasTorch(true);
        } else {
          setHasTorch(false);
        }
      }

      setLoading(false);
    } catch (err: any) {
      console.error('Camera capture error:', err);
      setError(
        'No se pudo acceder a la cámara. Por favor concede permisos de cámara o sube un archivo desde tu galería.'
      );
      setLoading(false);
    }
  }, [activeCameraId, facingMode]);

  useEffect(() => {
    startCamera();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [startCamera]);

  // Handle Torch Toggle
  const toggleTorch = async () => {
    const stream = streamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (track) {
      try {
        const nextTorch = !torchOn;
        // @ts-ignore
        await track.applyConstraints({
          advanced: [{ torch: nextTorch }],
        });
        setTorchOn(nextTorch);
      } catch (e) {
        console.warn('Torch not supported or failed to apply constraint', e);
      }
    }
  };

  // Toggle active camera between front and environment
  const handleFlipCamera = () => {
    if (cameras.length > 1) {
      // If we have listed devices, toggle between them
      const currentIndex = cameras.findIndex((c) => c.deviceId === activeCameraId);
      const nextIndex = (currentIndex + 1) % cameras.length;
      setActiveCameraId(cameras[nextIndex].deviceId);
    } else {
      // Fallback toggle facingMode
      const newFacing = facingMode === 'environment' ? 'user' : 'environment';
      setFacingMode(newFacing);
    }
    setTorchOn(false);
  };

  // Capture frame
  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || loading) return;

    const canvas = document.createElement('canvas');
    // Save high resolution capture
    const width = video.videoWidth || 1920;
    const height = video.videoHeight || 1080;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      // If front camera, flip horizontally for natural mirror image
      if (facingMode === 'user') {
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, width, height);
      
      const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
      onImageCaptured(dataUrl);
    }
  };

  // Handle local image file import
  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          onImageCaptured(event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-[#0A0A0B] text-white relative select-none font-sans">
      {/* Top Header */}
      <header className="absolute top-0 inset-x-0 z-20 flex items-center justify-between px-5 py-4 bg-gradient-to-b from-black/80 to-transparent">
        <button
          onClick={onCancel}
          id="btn-scan-cancel"
          className="text-white hover:text-slate-300 text-sm font-semibold py-2 px-4 rounded-full bg-black/40 backdrop-blur-md border border-white/10 transition-colors"
        >
          Cancelar
        </button>
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-blue-500 animate-pulse" />
          <span className="text-xs font-semibold tracking-widest uppercase text-slate-300">Escáner de Hojas</span>
        </div>
        
        {/* Flashlight/Torch toggle button if supported */}
        {hasTorch ? (
          <button
            onClick={toggleTorch}
            id="btn-scan-torch"
            className={`p-2.5 rounded-full transition-colors ${
              torchOn ? 'bg-blue-600 text-white shadow-[0_0_15px_rgba(37,99,235,0.5)]' : 'bg-black/40 text-white border border-white/10 backdrop-blur-md'
            }`}
          >
            {torchOn ? <Zap size={20} /> : <ZapOff size={20} />}
          </button>
        ) : (
          <div className="w-10" />
        )}
      </header>

      {/* Main Camera Frame */}
      <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-black">
        {error ? (
          <div className="px-6 py-8 mx-4 max-w-md bg-[#111112]/95 border border-white/10 rounded-3xl text-center space-y-4 shadow-2xl">
            <AlertCircle className="mx-auto text-rose-500" size={48} />
            <h3 className="text-lg font-bold">Sin Acceso a la Cámara</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              {error}
            </p>
            <div className="pt-2 flex flex-col gap-2">
              <label 
                htmlFor="camera-fallback-upload" 
                className="flex items-center justify-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl cursor-pointer shadow-md shadow-blue-950/40 transition-colors"
              >
                <Upload size={18} />
                Subir Foto desde Galería
              </label>
              <input
                id="camera-fallback-upload"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>
        ) : (
          <>
            {/* Live Feed */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover"
            />

            {/* Scanning Guide Finder Overlay */}
            <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-8 bg-black/15">
              {/* Top border alignment */}
              <div className="flex justify-between w-full">
                <div className="w-12 h-12 border-t-[4px] border-l-[4px] border-blue-500 rounded-tl-2xl drop-shadow-md" />
                <div className="w-12 h-12 border-t-[4px] border-r-[4px] border-blue-500 rounded-tr-2xl drop-shadow-md" />
              </div>
              
              {/* Centered helpful overlay hint */}
              <div className="self-center bg-black/60 backdrop-blur-sm border border-white/15 px-4 py-2 rounded-2xl text-[11px] font-semibold text-slate-200 tracking-wider text-center uppercase shadow-lg">
                Centra el documento y toma la foto
              </div>

              {/* Bottom border alignment */}
              <div className="flex justify-between w-full">
                <div className="w-12 h-12 border-b-[4px] border-l-[4px] border-blue-500 rounded-bl-2xl drop-shadow-md" />
                <div className="w-12 h-12 border-b-[4px] border-r-[4px] border-blue-500 rounded-br-2xl drop-shadow-md" />
              </div>
            </div>

            {loading && (
              <div className="absolute inset-0 bg-black flex flex-col items-center justify-center gap-3">
                <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                <span className="text-xs text-slate-400 font-medium">Iniciando Cámara...</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Shutter Controls */}
      <footer className="bg-[#111112] pb-8 pt-4 px-6 flex items-center justify-between shrink-0 border-t border-white/10">
        {/* Gallery Upload Option */}
        <label
          htmlFor="gallery-upload"
          id="btn-scan-upload"
          className="flex flex-col items-center gap-1.5 cursor-pointer text-slate-400 hover:text-white transition-colors py-2 px-3 rounded-xl hover:bg-black/30"
        >
          <Upload size={22} />
          <span className="text-[10px] font-bold uppercase tracking-wider">Galería</span>
          <input
            id="gallery-upload"
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {/* Shutter Button */}
        <button
          onClick={handleCapture}
          disabled={loading || !!error}
          id="btn-scan-shutter"
          className="relative w-20 h-20 rounded-full bg-white border-[4px] border-[#111112] shadow-2xl flex items-center justify-center disabled:opacity-30 disabled:scale-95 transition-all duration-150 hover:scale-105 active:scale-95 focus:outline-none"
        >
          <div className="w-15 h-15 rounded-full bg-white border border-slate-200 shadow-inner flex items-center justify-center">
            <Camera size={30} className="text-slate-800" />
          </div>
        </button>

        {/* Swap Camera Switch */}
        <button
          onClick={handleFlipCamera}
          disabled={cameras.length <= 1}
          id="btn-scan-flip"
          className="flex flex-col items-center gap-1.5 text-slate-400 hover:text-white transition-colors disabled:opacity-20 py-2 px-3 rounded-xl hover:bg-black/30"
        >
          <RefreshCw size={22} className={cameras.length > 1 ? 'animate-pulse text-blue-500' : ''} />
          <span className="text-[10px] font-bold uppercase tracking-wider">Girar</span>
        </button>
      </footer>
    </div>
  );
}
