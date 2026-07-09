import { useState, MouseEvent } from 'react';
import { Document } from '../types';
import { 
  FileText, 
  Search, 
  Plus, 
  Trash2, 
  Calendar, 
  ChevronRight, 
  Sparkles, 
  HelpCircle,
  Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface DocumentListProps {
  documents: Document[];
  onSelectDocument: (doc: Document) => void;
  onNewDocument: () => void;
  onDeleteDocument: (id: string) => void;
}

export default function DocumentList({
  documents,
  onSelectDocument,
  onNewDocument,
  onDeleteDocument,
}: DocumentListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [docToDelete, setDocToDelete] = useState<string | null>(null);

  // Filter documents based on query
  const filteredDocs = documents.filter((doc) =>
    doc.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Helper to format date in Spanish
  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleDeleteClick = (e: MouseEvent, id: string) => {
    e.stopPropagation();
    setDocToDelete(id);
  };

  const confirmDelete = () => {
    if (docToDelete) {
      onDeleteDocument(docToDelete);
      setDocToDelete(null);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-[#0A0A0B] text-slate-100 select-none overflow-hidden font-sans">
      
      {/* Primary Landing Page Header */}
      <header className="bg-[#111112] border-b border-white/10 px-6 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
            <FileText size={20} className="stroke-[2.5]" />
          </div>
          <div>
            <h1 className="text-md font-bold text-white tracking-tight">SCANNER.PRO</h1>
            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-500">Escáner 100% Local <span className="text-[8px] bg-blue-500/10 text-blue-400 px-1 py-0.5 rounded ml-1 border border-blue-500/20">V2.0</span></p>
          </div>
        </div>

        {/* Floating Scanner Action */}
        <button
          onClick={onNewDocument}
          id="btn-list-newdoc"
          className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-full shadow-[0_0_20px_rgba(37,99,235,0.3)] hover:scale-[1.02] transition-all"
        >
          <Plus size={16} className="stroke-[2.5]" />
          <span>Nuevo Escaneo</span>
        </button>
      </header>

      {/* Search Input Filter */}
      <div className="bg-[#111112]/50 border-b border-white/5 px-6 py-3.5 shrink-0">
        <div className="relative max-w-md mx-auto">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Buscar documentos..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            id="input-list-search"
            className="w-full pl-10 pr-4 py-2.5 bg-black/40 border border-white/5 rounded-2xl text-sm font-medium text-slate-200 placeholder-slate-500 outline-none focus:border-blue-500 focus:bg-black/60 focus:ring-4 focus:ring-blue-500/10 transition-all"
          />
        </div>
      </div>

      {/* Main Document Scroll Feed */}
      <main className="flex-1 overflow-y-auto px-6 py-6 min-h-0 bg-black/20">
        {filteredDocs.length === 0 ? (
          /* Empty State */
          <div className="flex flex-col items-center justify-center text-center py-16 px-4 max-w-sm mx-auto h-full space-y-5">
            <div className="w-20 h-20 bg-blue-950/30 text-blue-400 rounded-3xl flex items-center justify-center shadow-inner border border-blue-500/20">
              <Sparkles size={36} className="animate-pulse" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-200">
                {searchQuery ? 'No se encontraron resultados' : 'Tus Documentos Locales'}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {searchQuery 
                  ? 'Intenta buscar con otro nombre o borra el filtro actual.' 
                  : 'Escanea hojas físicas con la cámara de tu móvil para digitalizarlas al instante con realce de tinta y exportar en PDF.'
                }
              </p>
            </div>
            
            {!searchQuery && (
              <button
                onClick={onNewDocument}
                id="btn-list-empty-cta"
                className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-full shadow-[0_0_20px_rgba(37,99,235,0.25)] transition-all"
              >
                <Plus size={18} />
                Comenzar a Escanear
              </button>
            )}
          </div>
        ) : (
          /* Grid of Saved Scans */
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="text-[10px] uppercase tracking-[0.2em] text-white/40 mb-2 font-semibold">
              DOCUMENTOS RECIENTES ({filteredDocs.length})
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredDocs.map((doc) => {
                const hasPages = doc.pages.length > 0;
                const coverImage = hasPages ? doc.pages[0].processedImage : null;

                return (
                  <div
                    key={doc.id}
                    onClick={() => onSelectDocument(doc)}
                    id={`doc-card-${doc.id}`}
                    className="flex bg-[#0F0F10] border border-white/5 hover:border-white/15 rounded-2xl p-3 shadow-2xl hover:shadow-[0_0_20px_rgba(37,99,235,0.05)] cursor-pointer transition-all gap-4 group"
                  >
                    {/* Document Thumbnail Preview */}
                    <div className="w-18 h-22 shrink-0 bg-black/40 rounded-xl border border-white/5 overflow-hidden flex items-center justify-center relative">
                      {coverImage ? (
                        <img 
                          src={coverImage} 
                          alt={doc.name} 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <FileText size={24} className="text-white/20" />
                      )}
                      
                      {/* Page Counter Badge */}
                      <div className="absolute bottom-1 right-1 bg-black/80 backdrop-blur-sm px-1.5 py-0.5 rounded-md text-[9px] font-extrabold text-white">
                        {doc.pages.length} Pág{doc.pages.length === 1 ? '' : 's'}
                      </div>
                    </div>

                    {/* Metadata Content */}
                    <div className="flex-1 flex flex-col justify-between min-w-0 py-0.5">
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-slate-100 truncate group-hover:text-blue-400 transition-colors">
                          {doc.name}
                        </h3>
                        
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 font-medium">
                          <Clock size={12} />
                          <span>{formatDate(doc.updatedAt)}</span>
                        </div>
                      </div>

                      {/* Card Action Buttons */}
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] font-bold text-blue-500 flex items-center gap-0.5 uppercase tracking-wide">
                          Ver Carpeta <ChevronRight size={10} className="stroke-[3]" />
                        </span>
                        
                        <button
                          onClick={(e) => handleDeleteClick(e, doc.id)}
                          id={`btn-list-delete-${doc.id}`}
                          className="p-1.5 text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors"
                          title="Eliminar documento completo"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Helpful Quick Instructions footer */}
      <footer className="bg-[#0A0A0B] border-t border-white/5 p-3.5 shrink-0 flex items-center justify-between px-8 text-[10px] font-mono text-white/30">
        <div className="flex items-center gap-1.5">
          <HelpCircle size={12} className="text-blue-500" />
          <span>Tus archivos procesados nunca salen de este navegador (100% privado)</span>
        </div>
        <div className="flex gap-4 uppercase">
          <span className="text-blue-400">● Vercel-Optimized</span>
          <span>Buffer: 100%</span>
        </div>
      </footer>

      {/* Interactive Delete Confirmation Dialog Modal */}
      <AnimatePresence>
        {docToDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 15 }}
              className="bg-[#111112] border border-white/10 rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4 text-white"
            >
              <div className="w-12 h-12 bg-rose-500/10 text-rose-500 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
                <Trash2 size={22} />
              </div>
              
              <div className="text-center space-y-1.5">
                <h3 className="text-base font-bold text-white">¿Eliminar Documento?</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Esta acción es irreversible y eliminará de forma permanente todas las páginas de este documento de tu almacenamiento local.
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => setDocToDelete(null)}
                  id="btn-delete-modal-cancel"
                  className="flex-1 py-3 text-xs font-semibold text-slate-300 hover:bg-white/5 border border-white/10 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={confirmDelete}
                  id="btn-delete-modal-confirm"
                  className="flex-1 py-3 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl shadow-md shadow-rose-950/10 transition-colors"
                >
                  Sí, Eliminar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
