import { useState, useEffect } from 'react';
import { Document, Page, FilterType } from '../types';
import { saveDocument } from '../lib/indexedDb';
import { applyFilter } from '../lib/filterUtils';
import { jsPDF } from 'jspdf';
import { 
  ArrowLeft, 
  Trash2, 
  FileText, 
  Plus, 
  ChevronLeft, 
  ChevronRight, 
  Download, 
  Crop, 
  Check, 
  SlidersHorizontal,
  Edit,
  Loader2,
  Copy,
  Languages,
  Sparkles,
  FileDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Tesseract from 'tesseract.js';

interface DocumentEditorProps {
  document: Document;
  onBack: () => void;
  onAddPage: () => void;
  onRecropPage: (pageIndex: number) => void;
  onDocumentUpdated: (doc: Document) => void;
}

export default function DocumentEditor({
  document: initialDoc,
  onBack,
  onAddPage,
  onRecropPage,
  onDocumentUpdated,
}: DocumentEditorProps) {
  const [doc, setDoc] = useState<Document>(initialDoc);
  const [selectedPageIndex, setSelectedPageIndex] = useState<number>(0);
  const [docName, setDocName] = useState<string>(initialDoc.name);
  const [isEditingName, setIsEditingName] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [exporting, setExporting] = useState(false);

  // OCR state variables
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusText, setOcrStatusText] = useState('');
  const [ocrLanguage, setOcrLanguage] = useState<'spa' | 'eng'>('spa');
  const [copied, setCopied] = useState(false);

  // OCR execution function
  const handleRunOcr = async () => {
    if (doc.pages.length === 0 || isOcrRunning) return;
    const currentPage = doc.pages[selectedPageIndex];
    if (!currentPage) return;

    setIsOcrRunning(true);
    setOcrProgress(0);
    setOcrStatusText('Cargando motor de OCR...');

    try {
      const result = await Tesseract.recognize(
        currentPage.processedImage,
        ocrLanguage,
        {
          logger: (m) => {
            if (m.status === 'recognizing text') {
              setOcrStatusText('Reconociendo texto...');
              setOcrProgress(m.progress);
            } else if (m.status === 'loading tesseract api') {
              setOcrStatusText('Iniciando motor...');
              setOcrProgress(m.progress * 0.3);
            } else if (m.status === 'loading language traineddata') {
              setOcrStatusText('Cargando idioma...');
              setOcrProgress(0.3 + m.progress * 0.3);
            } else if (m.status === 'initializing api') {
              setOcrStatusText('Inicializando...');
              setOcrProgress(0.6 + m.progress * 0.1);
            }
          }
        }
      );

      const text = result.data.text;
      
      const updatedPages = [...doc.pages];
      updatedPages[selectedPageIndex] = {
        ...currentPage,
        extractedText: text,
      };

      const updatedDoc = {
        ...doc,
        pages: updatedPages,
        updatedAt: Date.now(),
      };

      await updateAndSaveDoc(updatedDoc);
    } catch (error) {
      console.error('Error during OCR:', error);
      setOcrStatusText('Error al procesar texto');
    } finally {
      setIsOcrRunning(false);
    }
  };

  const handleTextChange = async (newText: string) => {
    if (doc.pages.length === 0) return;
    const currentPage = doc.pages[selectedPageIndex];
    if (!currentPage) return;

    const updatedPages = [...doc.pages];
    updatedPages[selectedPageIndex] = {
      ...currentPage,
      extractedText: newText,
    };

    const updatedDoc = {
      ...doc,
      pages: updatedPages,
      updatedAt: Date.now(),
    };

    await updateAndSaveDoc(updatedDoc);
  };

  const handleCopyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadText = (text: string) => {
    const element = document.createElement("a");
    const file = new Blob([text], {type: 'text/plain;charset=utf-8'});
    element.href = URL.createObjectURL(file);
    element.download = `${doc.name}_pág_${selectedPageIndex + 1}.txt`;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  // Keep internal state in sync with props changes
  useEffect(() => {
    setDoc(initialDoc);
    setDocName(initialDoc.name);
    // Auto-select the last page if a page was just added
    if (initialDoc.pages.length > 0) {
      setSelectedPageIndex(initialDoc.pages.length - 1);
    }
  }, [initialDoc]);

  // Save changes to db and notify parent
  const updateAndSaveDoc = async (newDoc: Document) => {
    setDoc(newDoc);
    onDocumentUpdated(newDoc);
    try {
      await saveDocument(newDoc);
    } catch (e) {
      console.error('Error saving updated document:', e);
    }
  };

  const handleRename = () => {
    if (docName.trim() === '') return;
    const updated = {
      ...doc,
      name: docName.trim(),
      updatedAt: Date.now(),
    };
    updateAndSaveDoc(updated);
    setIsEditingName(false);
  };

  // Run the filter algorithm on a canvas asynchronously to keep UI fast
  const handleFilterChange = async (filter: FilterType) => {
    if (doc.pages.length === 0) return;
    setFiltering(true);

    const currentPage = doc.pages[selectedPageIndex];
    
    // Create image from base64 original to load into a canvas
    const img = new Image();
    img.src = currentPage.originalImage;
    
    img.onload = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        
        // Execute pixel filtering inside filterUtils
        const filteredBase64 = applyFilter(canvas, filter);

        const updatedPages = [...doc.pages];
        updatedPages[selectedPageIndex] = {
          ...currentPage,
          filter,
          processedImage: filteredBase64,
        };

        const updatedDoc = {
          ...doc,
          pages: updatedPages,
          updatedAt: Date.now(),
        };

        await updateAndSaveDoc(updatedDoc);
      }
      setFiltering(false);
    };
  };

  // Reorder page index
  const handleMovePage = (direction: 'left' | 'right') => {
    const pages = [...doc.pages];
    const currentIndex = selectedPageIndex;
    const targetIndex = direction === 'left' ? currentIndex - 1 : currentIndex + 1;

    if (targetIndex < 0 || targetIndex >= pages.length) return;

    // Swap pages
    const temp = pages[currentIndex];
    pages[currentIndex] = pages[targetIndex];
    pages[targetIndex] = temp;

    const updatedDoc = {
      ...doc,
      pages,
      updatedAt: Date.now(),
    };

    updateAndSaveDoc(updatedDoc);
    setSelectedPageIndex(targetIndex);
  };

  // Delete current page
  const handleDeletePage = () => {
    const pages = doc.pages.filter((_, idx) => idx !== selectedPageIndex);
    
    const updatedDoc = {
      ...doc,
      pages,
      updatedAt: Date.now(),
    };

    updateAndSaveDoc(updatedDoc);
    
    // Adjust active selected index
    if (pages.length === 0) {
      setSelectedPageIndex(0);
    } else if (selectedPageIndex >= pages.length) {
      setSelectedPageIndex(pages.length - 1);
    }
  };

  // PDF Export
  const handleExportPDF = async () => {
    if (doc.pages.length === 0) return;
    setExporting(true);

    try {
      // Load all image dimensions in parallel to know their exact proportions
      const pagesData = await Promise.all(
        doc.pages.map(async (page) => {
          const img = new Image();
          img.src = page.processedImage;
          await new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
          return {
            processedImage: page.processedImage,
            width: img.naturalWidth || 1200,
            height: img.naturalHeight || 1700,
          };
        })
      );

      // Base width is standard 210mm (A4 width). Height is calculated dynamically.
      const baseWidth = 210;
      const firstPageHeight = baseWidth / (pagesData[0].width / pagesData[0].height);

      // Initialize PDF with the correct dimensions for the first page
      const pdf = new jsPDF({
        orientation: firstPageHeight >= baseWidth ? 'portrait' : 'landscape',
        unit: 'mm',
        format: [baseWidth, firstPageHeight],
      });

      for (let i = 0; i < pagesData.length; i++) {
        const pageData = pagesData[i];
        const pageW = baseWidth;
        const pageH = baseWidth / (pageData.width / pageData.height);

        if (i > 0) {
          pdf.addPage([pageW, pageH], pageH >= pageW ? 'portrait' : 'landscape');
        }

        // Add page image fitting perfectly to the dynamically calculated page bounds
        pdf.addImage(
          pageData.processedImage, 
          'JPEG', 
          0, 
          0, 
          pageW, 
          pageH, 
          undefined, 
          'FAST'
        );
      }

      // Download compiled PDF
      const filename = `${doc.name.toLowerCase().replace(/\s+/g, '_')}_scanned.pdf`;
      pdf.save(filename);
    } catch (e) {
      console.error('Failed to export PDF:', e);
    } finally {
      setExporting(false);
    }
  };

  const currentPage = doc.pages[selectedPageIndex];

  return (
    <div className="flex flex-col h-screen bg-[#0A0A0B] text-slate-100 select-none overflow-hidden font-sans">
      {/* Top Header */}
      <header className="flex items-center justify-between px-4 py-3 bg-[#111112] border-b border-white/10 shrink-0 z-10">
        <button 
          onClick={onBack}
          id="btn-edit-back"
          className="p-2 hover:bg-white/5 rounded-full transition-colors flex items-center gap-1 text-slate-300 hover:text-white"
        >
          <ArrowLeft size={20} />
          <span className="text-sm font-semibold">Carpeta</span>
        </button>

        {/* Inline Name Editor */}
        <div className="flex-1 px-4 max-w-xs md:max-w-md">
          {isEditingName ? (
            <div className="flex items-center gap-1 bg-black/40 border border-white/10 px-2.5 py-1 rounded-xl">
              <input
                type="text"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                onBlur={handleRename}
                onKeyDown={(e) => e.key === 'Enter' && handleRename()}
                id="input-edit-docname"
                className="w-full bg-transparent text-sm font-bold text-slate-200 outline-none"
                autoFocus
              />
              <button 
                onClick={handleRename}
                id="btn-edit-docname-save"
                className="text-blue-500 p-1 hover:bg-white/5 rounded"
              >
                <Check size={16} />
              </button>
            </div>
          ) : (
            <div 
              onClick={() => setIsEditingName(true)}
              id="btn-edit-docname-trigger"
              className="flex items-center justify-center gap-2 cursor-pointer hover:bg-white/5 py-1 px-2 rounded-lg transition-colors mx-auto w-fit"
            >
              <h2 className="text-sm font-bold truncate max-w-[150px] md:max-w-[250px] text-white">
                {doc.name}
              </h2>
              <Edit size={14} className="text-slate-500 shrink-0" />
            </div>
          )}
        </div>

        {/* Compile Export Button */}
        <button
          onClick={handleExportPDF}
          disabled={doc.pages.length === 0 || exporting}
          id="btn-edit-export"
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold rounded-full shadow-lg shadow-blue-500/20 transition-all active:scale-[0.98]"
        >
          {exporting ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Download size={15} />
          )}
          <span>{exporting ? 'Compilando' : 'Exportar PDF'}</span>
        </button>
      </header>

      {/* Main Screen Layout */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 bg-[#0A0A0B]">
        
        {/* Left Side (Desktop: Thumbnails Sidebar, Mobile: Top Carousel) */}
        <div className="bg-[#0F0F10] border-b md:border-b-0 md:border-r border-white/10 p-4 md:w-60 flex flex-col gap-2.5 overflow-auto shrink-0">
          <div className="flex items-center justify-between px-1 mb-1">
            <span className="text-[10px] font-bold text-white/40 uppercase tracking-wider">
              Páginas ({doc.pages.length})
            </span>
            <button
              onClick={onAddPage}
              id="btn-edit-addpage"
              className="p-1.5 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 rounded-lg transition-colors flex items-center justify-center border border-blue-500/20"
              title="Añadir nueva página"
            >
              <Plus size={16} className="stroke-[2.5]" />
            </button>
          </div>

          {/* Grid list of thumbnails */}
          <div className="flex flex-row md:flex-col gap-2.5 overflow-x-auto md:overflow-x-visible pb-2 md:pb-0 scrollbar-none">
            {doc.pages.map((page, idx) => (
              <div
                key={page.id}
                onClick={() => setSelectedPageIndex(idx)}
                id={`thumb-page-${idx}`}
                className={`relative shrink-0 w-16 h-20 md:w-full md:h-24 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-center bg-black/40 overflow-hidden ${
                  idx === selectedPageIndex 
                    ? 'border-blue-500 ring-4 ring-blue-500/15 bg-blue-950/10' 
                    : 'border-white/5 hover:border-white/15'
                }`}
              >
                <img 
                  src={page.processedImage} 
                  alt={`Page ${idx + 1}`} 
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-1 right-1 bg-black/80 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-md backdrop-blur-sm border border-white/5">
                  {idx + 1}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Center: Large Preview Area */}
        <div className="flex-1 flex flex-col items-center justify-center relative p-4 md:p-8 min-h-0 bg-black/15">
          {doc.pages.length === 0 ? (
            <div className="text-center space-y-5 max-w-sm px-4">
              <div className="w-16 h-16 bg-[#0F0F10] border border-white/10 shadow-2xl rounded-2xl flex items-center justify-center mx-auto text-slate-400">
                <FileText size={32} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-200">Sin Páginas</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Este documento está vacío. Toma fotos o importa imágenes de tu galería para empezar.
                </p>
              </div>
              <button
                onClick={onAddPage}
                id="btn-edit-empty-add"
                className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-full shadow-lg shadow-blue-500/20 transition-all"
              >
                <Plus size={18} />
                Escanear Primera Página
              </button>
            </div>
          ) : (
            <div className="relative max-w-full max-h-full flex flex-col items-center">
              
              {/* Interactive Page Selector Navigation */}
              <div className="flex items-center justify-between w-full max-w-[320px] md:max-w-[400px] mb-3">
                <button
                  disabled={selectedPageIndex === 0}
                  onClick={() => setSelectedPageIndex(prev => prev - 1)}
                  id="btn-edit-prevpage"
                  className="p-1.5 bg-[#0F0F10] hover:bg-white/5 border border-white/10 text-slate-300 disabled:opacity-20 rounded-lg transition-colors"
                >
                  <ChevronLeft size={18} />
                </button>
                <span className="text-xs font-bold text-slate-400">
                  Página {selectedPageIndex + 1} de {doc.pages.length}
                </span>
                <button
                  disabled={selectedPageIndex === doc.pages.length - 1}
                  onClick={() => setSelectedPageIndex(prev => prev + 1)}
                  id="btn-edit-nextpage"
                  className="p-1.5 bg-[#0F0F10] hover:bg-white/5 border border-white/10 text-slate-300 disabled:opacity-20 rounded-lg transition-colors"
                >
                  <ChevronRight size={18} />
                </button>
              </div>

              {/* Large Page Preview Canvas Card */}
              <div className="relative border border-white/10 bg-black/40 p-2 rounded-2xl shadow-2xl max-h-[50vh] md:max-h-[62vh] aspect-[1/1.414]">
                <img
                  src={currentPage.processedImage}
                  alt={`Current Page ${selectedPageIndex + 1}`}
                  className="h-full w-full object-contain rounded-xl"
                />

                {/* Processing Overlay Spinner */}
                <AnimatePresence>
                  {filtering && (
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 bg-black/80 backdrop-blur-sm rounded-2xl flex flex-col items-center justify-center gap-2"
                    >
                      <Loader2 size={24} className="text-blue-500 animate-spin" />
                      <span className="text-xs font-bold text-blue-300">Mejorando Imagen...</span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Quick Actions overlay for the active page */}
              <div className="flex items-center gap-3 mt-4">
                <button
                  disabled={selectedPageIndex === 0}
                  onClick={() => handleMovePage('left')}
                  id="btn-edit-moveleft"
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F0F10] hover:bg-white/5 border border-white/10 rounded-xl text-xs font-semibold text-slate-300 disabled:opacity-25 transition-colors"
                  title="Mover a la izquierda"
                >
                  <ChevronLeft size={14} /> Mover
                </button>
                
                <button
                  onClick={() => onRecropPage(selectedPageIndex)}
                  id="btn-edit-recrop"
                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0F0F10] hover:bg-white/5 border border-white/10 rounded-xl text-xs font-semibold text-slate-300 transition-colors"
                  title="Recortar y ajustar esquinas de nuevo"
                >
                  <Crop size={14} /> Recortar
                </button>

                <button
                  onClick={handleDeletePage}
                  id="btn-edit-deletepage"
                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#ef4444]/10 hover:bg-[#ef4444]/20 text-rose-500 border border-rose-500/20 rounded-xl text-xs font-semibold transition-colors"
                  title="Eliminar esta página"
                >
                  <Trash2 size={14} /> Eliminar
                </button>

                <button
                  disabled={selectedPageIndex === doc.pages.length - 1}
                  onClick={() => handleMovePage('right')}
                  id="btn-edit-moveright"
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F0F10] hover:bg-white/5 border border-white/10 rounded-xl text-xs font-semibold text-slate-300 disabled:opacity-25 transition-colors"
                  title="Mover a la derecha"
                >
                  Mover <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Side: OCR Panel */}
        {doc.pages.length > 0 && (
          <div className="md:w-80 lg:w-96 bg-[#111112] border-t md:border-t-0 md:border-l border-white/10 flex flex-col shrink-0 overflow-auto h-96 md:h-auto">
            {/* Panel Title */}
            <div className="p-4 border-b border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-blue-500 animate-pulse" />
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Extraer Texto (OCR)
                </span>
              </div>
              <span className="text-[10px] bg-blue-500/10 text-blue-400 border border-blue-500/20 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">
                100% Local
              </span>
            </div>

            {/* Language Selector */}
            <div className="p-3 bg-black/25 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
                <Languages size={14} /> Idioma:
              </span>
              <div className="flex bg-[#1E1E20] p-0.5 rounded-lg border border-white/5">
                <button
                  onClick={() => setOcrLanguage('spa')}
                  disabled={isOcrRunning}
                  id="btn-ocr-lang-spa"
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all ${
                    ocrLanguage === 'spa'
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Español
                </button>
                <button
                  onClick={() => setOcrLanguage('eng')}
                  disabled={isOcrRunning}
                  id="btn-ocr-lang-eng"
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all ${
                    ocrLanguage === 'eng'
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Inglés
                </button>
              </div>
            </div>

            {/* OCR Main Body Content */}
            <div className="flex-1 p-4 flex flex-col justify-between min-h-0">
              {isOcrRunning ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
                  <div className="relative flex items-center justify-center">
                    <Loader2 size={36} className="text-blue-500 animate-spin" />
                    <Sparkles size={14} className="text-blue-400 absolute animate-pulse" />
                  </div>
                  <div className="space-y-1.5 w-full max-w-[200px]">
                    <p className="text-sm font-bold text-slate-200">{ocrStatusText}</p>
                    <p className="text-xs font-semibold text-blue-400">{Math.round(ocrProgress * 100)}%</p>
                    <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden">
                      <div 
                        className="bg-blue-500 h-1.5 rounded-full transition-all duration-300"
                        style={{ width: `${ocrProgress * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
              ) : currentPage?.extractedText !== undefined ? (
                <div className="flex-1 flex flex-col gap-3 min-h-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-white/40 uppercase tracking-wider flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Texto Extraído
                    </span>
                    <button
                      onClick={() => handleTextChange('')}
                      id="btn-ocr-clear"
                      className="text-[10px] font-bold text-rose-400 hover:text-rose-300 transition-colors"
                    >
                      Borrar texto
                    </button>
                  </div>
                  <textarea
                    value={currentPage.extractedText}
                    onChange={(e) => handleTextChange(e.target.value)}
                    placeholder="El texto extraído aparecerá aquí. Puedes editarlo o corregirlo directamente..."
                    id="textarea-ocr-result"
                    className="flex-1 w-full bg-black/45 border border-white/10 rounded-xl p-3 text-xs text-slate-300 font-mono focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none resize-none min-h-[160px] md:min-h-[220px]"
                  />
                  
                  {/* Action Buttons */}
                  <div className="flex flex-col gap-2 pt-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => handleCopyText(currentPage.extractedText || '')}
                        id="btn-ocr-copy"
                        className="flex items-center justify-center gap-1.5 py-2 px-3 bg-[#1A1A1C] hover:bg-white/5 border border-white/10 rounded-xl text-xs font-semibold text-slate-300 hover:text-white transition-all active:scale-[0.98]"
                      >
                        {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                        <span>{copied ? '¡Copiado!' : 'Copiar'}</span>
                      </button>
                      <button
                        onClick={() => handleDownloadText(currentPage.extractedText || '')}
                        id="btn-ocr-download"
                        className="flex items-center justify-center gap-1.5 py-2 px-3 bg-[#1A1A1C] hover:bg-white/5 border border-white/10 rounded-xl text-xs font-semibold text-slate-300 hover:text-white transition-all active:scale-[0.98]"
                      >
                        <FileDown size={14} />
                        <span>Descargar</span>
                      </button>
                    </div>
                    <button
                      onClick={handleRunOcr}
                      id="btn-ocr-retry"
                      className="flex items-center justify-center gap-1.5 py-2.5 px-4 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-500/20 rounded-xl text-xs font-bold transition-all"
                    >
                      <Sparkles size={13} />
                      Re-escanear Texto
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-5">
                  <div className="w-14 h-14 bg-white/5 border border-white/10 shadow-2xl rounded-2xl flex items-center justify-center text-slate-400">
                    <FileText size={24} className="text-blue-400" />
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Extraer Texto (OCR)</h4>
                    <p className="text-[11px] text-slate-400 leading-relaxed max-w-[200px] mx-auto">
                      Reconoce y extrae todo el texto impreso o escrito en esta página de forma instantánea.
                    </p>
                  </div>
                  <button
                    onClick={handleRunOcr}
                    id="btn-ocr-start"
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-full shadow-lg shadow-blue-500/25 transition-all active:scale-[0.98]"
                  >
                    <Sparkles size={14} />
                    Escanear Texto
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Filter/Enhancer Options Bar */}
      {doc.pages.length > 0 && (
        <footer className="bg-[#111112] border-t border-white/10 p-4 shrink-0 shadow-2xl">
          <div className="max-w-md mx-auto">
            <div className="flex items-center gap-2 mb-2.5 justify-center md:justify-start">
              <SlidersHorizontal size={14} className="text-blue-500" />
              <span className="text-[10px] font-bold text-white/40 uppercase tracking-wider">
                Filtros de Realce Digital
              </span>
            </div>
            
            {/* Horizontal Filter Presets buttons */}
            <div className="grid grid-cols-4 gap-2">
              {[
                { type: 'original', name: 'Original', desc: 'Sin filtro' },
                { type: 'magic', name: 'Mágico', desc: 'Limpia sombras' },
                { type: 'grayscale', name: 'Gris', desc: 'Monocromo' },
                { type: 'bw', name: 'B&W Texto', desc: 'Alto contraste' },
              ].map((f) => {
                const isActive = currentPage?.filter === f.type;
                return (
                  <button
                    key={f.type}
                    onClick={() => handleFilterChange(f.type as FilterType)}
                    id={`btn-filter-${f.type}`}
                    className={`flex flex-col items-center justify-center p-2 rounded-xl border transition-all text-center cursor-pointer ${
                      isActive 
                        ? 'border-blue-500 bg-blue-500/10 text-blue-400 font-bold ring-4 ring-blue-500/10' 
                        : 'border-white/5 hover:border-white/15 bg-black/30 text-slate-400'
                    }`}
                  >
                    <span className="text-[11px] font-bold">{f.name}</span>
                    <span className="text-[8px] opacity-70 block mt-0.5">{f.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
