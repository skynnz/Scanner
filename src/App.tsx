import { useState, useEffect } from 'react';
import { Document, Page, Point } from './types';
import { getAllDocuments, deleteDocument, saveDocument } from './lib/indexedDb';
import { applyFilter } from './lib/filterUtils';
import DocumentList from './components/DocumentList';
import CameraScanner from './components/CameraScanner';
import DocumentCrop from './components/DocumentCrop';
import DocumentEditor from './components/DocumentEditor';
import { Loader2 } from 'lucide-react';

export default function App() {
  const [view, setView] = useState<'loading' | 'list' | 'camera' | 'crop' | 'editor'>('loading');
  const [documents, setDocuments] = useState<Document[]>([]);
  const [activeDocument, setActiveDocument] = useState<Document | null>(null);
  
  // Temporal state for image processing pipeline
  const [tempCapturedImage, setTempCapturedImage] = useState<string>('');
  const [recropPageIndex, setRecropPageIndex] = useState<number | null>(null);

  // Load all documents on app start
  useEffect(() => {
    async function loadData() {
      try {
        const list = await getAllDocuments();
        setDocuments(list);
        setView('list');
      } catch (e) {
        console.error('Error opening database, falling back to empty state:', e);
        setView('list');
      }
    }
    loadData();
  }, []);

  const refreshDocumentsList = async () => {
    try {
      const list = await getAllDocuments();
      setDocuments(list);
    } catch (e) {
      console.error('Failed to reload documents:', e);
    }
  };

  const handleSelectDocument = (doc: Document) => {
    setActiveDocument(doc);
    setView('editor');
  };

  const handleNewDocument = () => {
    setActiveDocument(null);
    setRecropPageIndex(null);
    setView('camera');
  };

  const handleDeleteDocument = async (id: string) => {
    try {
      await deleteDocument(id);
      await refreshDocumentsList();
      if (activeDocument?.id === id) {
        setActiveDocument(null);
        setView('list');
      }
    } catch (e) {
      console.error('Failed to delete document:', e);
    }
  };

  const handleImageCaptured = (imageSrc: string) => {
    setTempCapturedImage(imageSrc);
    setView('crop');
  };

  const handleCropped = async (croppedImageBase64: string, corners: Point[]) => {
    const isRecropping = recropPageIndex !== null;

    if (isRecropping && activeDocument) {
      // Re-crop an existing page in the active document
      const pageToUpdate = activeDocument.pages[recropPageIndex];
      
      // If there was a filter on this page, let's re-apply it over the new crop
      let finalCropped = croppedImageBase64;
      if (pageToUpdate.filter !== 'original') {
        const img = new Image();
        img.src = croppedImageBase64;
        await new Promise<void>((resolve) => {
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0);
              finalCropped = applyFilter(canvas, pageToUpdate.filter);
            }
            resolve();
          };
        });
      }

      const updatedPages = [...activeDocument.pages];
      updatedPages[recropPageIndex] = {
        ...pageToUpdate,
        corners,
        processedImage: finalCropped,
      };

      const updatedDoc = {
        ...activeDocument,
        pages: updatedPages,
        updatedAt: Date.now(),
      };

      setActiveDocument(updatedDoc);
      await saveDocument(updatedDoc);
      await refreshDocumentsList();
      setRecropPageIndex(null);
      setView('editor');
    } else {
      // Standard new page scan pipeline (either first page of a new doc or appending to existing)
      const newPage: Page = {
        id: crypto.randomUUID(),
        originalImage: tempCapturedImage,
        processedImage: croppedImageBase64,
        corners,
        filter: 'original',
        createdAt: Date.now(),
      };

      if (activeDocument) {
        // Appending page to existing document
        const updatedDoc = {
          ...activeDocument,
          pages: [...activeDocument.pages, newPage],
          updatedAt: Date.now(),
        };

        setActiveDocument(updatedDoc);
        await saveDocument(updatedDoc);
        await refreshDocumentsList();
        setView('editor');
      } else {
        // Creating a brand new document
        const newDocNum = documents.length + 1;
        const newDoc: Document = {
          id: crypto.randomUUID(),
          name: `Documento ${newDocNum}`,
          pages: [newPage],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

        setActiveDocument(newDoc);
        await saveDocument(newDoc);
        await refreshDocumentsList();
        setView('editor');
      }
    }
  };

  // Nav back navigation routes
  const handleCancelCrop = () => {
    if (recropPageIndex !== null) {
      setRecropPageIndex(null);
      setView('editor');
    } else {
      setView('camera');
    }
  };

  const handleCancelCamera = () => {
    if (activeDocument) {
      setView('editor');
    } else {
      setView('list');
    }
  };

  const handleRecropPage = (index: number) => {
    if (!activeDocument) return;
    setRecropPageIndex(index);
    setTempCapturedImage(activeDocument.pages[index].originalImage);
    setView('crop');
  };

  // Render correct screen using a declarative router state machine
  return (
    <div className="w-full h-screen overflow-hidden bg-[#0A0A0B]">
      {view === 'loading' && (
        <div className="flex flex-col items-center justify-center h-full gap-3 bg-[#0A0A0B]">
          <Loader2 size={36} className="text-blue-500 animate-spin" />
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Iniciando Aplicación...</span>
        </div>
      )}

      {view === 'list' && (
        <DocumentList
          documents={documents}
          onSelectDocument={handleSelectDocument}
          onNewDocument={handleNewDocument}
          onDeleteDocument={handleDeleteDocument}
        />
      )}

      {view === 'camera' && (
        <CameraScanner
          onImageCaptured={handleImageCaptured}
          onCancel={handleCancelCamera}
        />
      )}

      {view === 'crop' && (
        <DocumentCrop
          imageSrc={tempCapturedImage}
          onCropped={handleCropped}
          onCancel={handleCancelCrop}
        />
      )}

      {view === 'editor' && activeDocument && (
        <DocumentEditor
          document={activeDocument}
          onBack={async () => {
            await refreshDocumentsList();
            setView('list');
          }}
          onAddPage={() => {
            setRecropPageIndex(null);
            setView('camera');
          }}
          onRecropPage={handleRecropPage}
          onDocumentUpdated={async (updated) => {
            setActiveDocument(updated);
            await refreshDocumentsList();
          }}
        />
      )}
    </div>
  );
}
