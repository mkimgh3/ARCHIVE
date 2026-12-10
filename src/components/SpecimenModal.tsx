import React, { useState, useEffect, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Specimen } from '../types';
import { X, ChevronLeft, ChevronRight, ZoomIn, Flame } from 'lucide-react';

// three.js + the strand engine only load once someone opens a living view
const LivingAsciiView = lazy(() => import('./LivingAsciiView'));

type ViewMode = 'photo' | 'flow' | 'ascii';
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'photo', label: 'PHOTO' },
  { id: 'flow', label: 'FLOW' },
  { id: 'ascii', label: 'ASCII' },
];

interface SpecimenModalProps {
  specimen: Specimen | null;
  onClose: () => void;
  onOpenMaterialLab: () => void;
}

export const SpecimenModal: React.FC<SpecimenModalProps> = ({
  specimen,
  onClose,
  onOpenMaterialLab,
}) => {
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<'overview' | 'firing' | 'material' | 'exhibitions'>('overview');
  const [isZoomed, setIsZoomed] = useState(false);
  // kept across specimens, so the archive can be browsed in one view
  const [viewMode, setViewMode] = useState<ViewMode>('photo');

  useEffect(() => {
    setActiveImageIndex(0);
    setIsZoomed(false);
  }, [specimen]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!specimen) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') prevImage();
      if (e.key === 'ArrowRight') nextImage();
      if (e.key === 'v' || e.key === 'V') {
        setViewMode((m) => VIEW_MODES[(VIEW_MODES.findIndex((v) => v.id === m) + 1) % VIEW_MODES.length].id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [specimen, activeImageIndex]);

  if (!specimen) return null;

  const images = specimen.images && specimen.images.length > 0 ? specimen.images : [];

  const nextImage = () => {
    setActiveImageIndex((prev) => (prev + 1) % images.length);
  };

  const prevImage = () => {
    setActiveImageIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 bg-white/95 backdrop-blur-2xl flex flex-col text-zinc-900 select-none overflow-hidden">
        
        {/* Header */}
        <div className="w-full px-6 py-4 md:px-10 md:py-6 flex justify-between items-center border-b border-zinc-200 shrink-0">
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs font-bold text-zinc-400 bg-zinc-100 px-2.5 py-1 rounded-full border border-zinc-200">
              #{specimen.id}
            </span>
            <div>
              <h2 className="text-sm md:text-base font-bold tracking-[0.2em] uppercase">
                {specimen.title}
              </h2>
              <p className="text-[10px] tracking-[0.15em] text-zinc-500 uppercase">
                {specimen.subtitle} — {specimen.year}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-900 transition-colors font-bold text-[11px] tracking-[0.2em] uppercase flex items-center gap-2 cursor-pointer focus:outline-none"
          >
            <span>CLOSE</span>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Workspace: Left Horizontal Image Carousel, Right Details Panel */}
        <div className="flex-1 min-h-0 w-full overflow-y-auto lg:overflow-hidden no-scrollbar flex flex-col lg:flex-row">
          
          {/* Left Column: Horizontal Image Carousel with Multi-angle Selector & Zoom */}
          <div className="h-[72dvh] shrink-0 lg:h-auto lg:shrink lg:flex-1 lg:min-h-0 bg-zinc-100/60 p-4 pt-14 md:p-10 md:pt-16 flex flex-col items-center justify-between relative overflow-hidden">
            
            {/* Carousel Navigation Buttons */}
            {images.length > 1 && (
              <>
                <button
                  onClick={prevImage}
                  className="absolute left-4 top-1/2 -translate-y-1/2 z-20 p-3 bg-white/80 hover:bg-white text-zinc-900 rounded-full shadow-lg backdrop-blur-md transition-all cursor-pointer border border-zinc-200"
                  title="Previous Angle"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <button
                  onClick={nextImage}
                  className="absolute right-4 top-1/2 -translate-y-1/2 z-20 p-3 bg-white/80 hover:bg-white text-zinc-900 rounded-full shadow-lg backdrop-blur-md transition-all cursor-pointer border border-zinc-200"
                  title="Next Angle"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {/* View Mode Toggle: photograph, or the living strand / ASCII renderings */}
            <div
              role="radiogroup"
              aria-label="Specimen view"
              className="absolute top-4 left-4 md:top-6 md:left-6 z-20 flex items-center bg-white/80 backdrop-blur-md border border-zinc-200 rounded-full p-0.5 text-[9px] tracking-[0.2em] font-bold uppercase shadow-sm"
            >
              {VIEW_MODES.map((v) => (
                <button
                  key={v.id}
                  role="radio"
                  aria-checked={viewMode === v.id}
                  onClick={() => {
                    setViewMode(v.id);
                    setIsZoomed(false);
                  }}
                  className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                    viewMode === v.id ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {/* Main Specimen Image Container */}
            {viewMode === 'photo' ? (
              <div
                className={`relative flex-1 w-full flex items-center justify-center overflow-hidden cursor-[zoom-in] ${
                  isZoomed ? 'cursor-[zoom-out]' : ''
                }`}
                onClick={() => setIsZoomed(!isZoomed)}
              >
                <motion.img
                  key={`specimen-img-${activeImageIndex}`}
                  initial={{ opacity: 0.8, scale: 0.98 }}
                  animate={{ opacity: 1, scale: isZoomed ? 1.4 : 1 }}
                  transition={{ duration: 0.3 }}
                  src={images[activeImageIndex]}
                  alt={`${specimen.title} View ${activeImageIndex + 1}`}
                  referrerPolicy="no-referrer"
                  className="max-h-[50vh] lg:max-h-[65vh] w-auto max-w-full object-contain grayscale contrast-105 shadow-2xl rounded-sm transition-transform duration-300"
                />

                <div className="absolute top-4 right-4 bg-zinc-900/80 text-white text-[9px] tracking-[0.2em] uppercase font-bold px-3 py-1 rounded-full backdrop-blur-md flex items-center gap-1.5 pointer-events-none">
                  <ZoomIn className="w-3 h-3" />
                  <span>{isZoomed ? 'RESET ZOOM' : 'CLICK TO ZOOM'}</span>
                </div>
              </div>
            ) : (
              <div className="relative flex-1 w-full min-h-[200px] overflow-hidden">
                <Suspense
                  fallback={
                    <div className="absolute inset-0 flex items-center justify-center text-[10px] tracking-[0.25em] text-zinc-400 uppercase font-bold animate-pulse">
                      LOADING ENGINE…
                    </div>
                  }
                >
                  <LivingAsciiView
                    key={images[activeImageIndex]}
                    src={images[activeImageIndex]}
                    alt={`${specimen.title} View ${activeImageIndex + 1}`}
                    mode={viewMode}
                  />
                </Suspense>
              </div>
            )}

            {/* Bottom Multi-Angle Thumbnail Strip / Horizontal Strip */}
            <div className="mt-4 shrink-0 max-w-full flex items-center gap-3 overflow-x-auto no-scrollbar py-2">
              {images.map((img, idx) => (
                <button
                  key={`thumb-${idx}`}
                  onClick={() => setActiveImageIndex(idx)}
                  className={`w-14 h-14 shrink-0 rounded-sm overflow-hidden border-2 transition-all cursor-pointer ${
                    activeImageIndex === idx ? 'border-zinc-900 scale-105 shadow-md' : 'border-transparent opacity-50 hover:opacity-100'
                  }`}
                >
                  <img
                    src={img}
                    alt={`Thumb ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover grayscale"
                  />
                </button>
              ))}
            </div>

            {/* Carousel Indicator */}
            <div className="mt-2 text-[10px] font-mono tracking-widest text-zinc-500 uppercase">
              ANGLE {String(activeImageIndex + 1).padStart(2, '0')} / {String(images.length).padStart(2, '0')}
            </div>
          </div>

          {/* Right Column: Specimen Metadata & Curatorial Specs */}
          <div className="w-full lg:w-[480px] xl:w-[540px] shrink-0 lg:shrink bg-white border-t lg:border-t-0 lg:border-l border-zinc-200 p-6 md:p-10 flex flex-col justify-between overflow-y-auto no-scrollbar">
            
            <div className="space-y-6">
              
              {/* Tab Navigation */}
              <div className="flex border-b border-zinc-200 text-[10px] tracking-[0.15em] font-bold uppercase overflow-x-auto no-scrollbar pb-1">
                <button
                  onClick={() => setActiveTab('overview')}
                  className={`px-3 py-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeTab === 'overview'
                      ? 'border-zinc-900 text-zinc-900 font-bold'
                      : 'border-transparent text-zinc-400 hover:text-zinc-700'
                  }`}
                >
                  STATEMENT
                </button>
                <button
                  onClick={() => setActiveTab('firing')}
                  className={`px-3 py-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeTab === 'firing'
                      ? 'border-zinc-900 text-zinc-900 font-bold'
                      : 'border-transparent text-zinc-400 hover:text-zinc-700'
                  }`}
                >
                  FIRING & CLAY
                </button>
                <button
                  onClick={() => setActiveTab('material')}
                  className={`px-3 py-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                    activeTab === 'material'
                      ? 'border-zinc-900 text-zinc-900 font-bold'
                      : 'border-transparent text-zinc-400 hover:text-zinc-700'
                  }`}
                >
                  SURFACE & GLAZE
                </button>
                {specimen.exhibitionHistory && (
                  <button
                    onClick={() => setActiveTab('exhibitions')}
                    className={`px-3 py-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                      activeTab === 'exhibitions'
                        ? 'border-zinc-900 text-zinc-900 font-bold'
                        : 'border-transparent text-zinc-400 hover:text-zinc-700'
                    }`}
                  >
                    EXHIBITIONS
                  </button>
                )}
              </div>

              {/* Tab 1: Statement & Overview */}
              {activeTab === 'overview' && (
                <div className="space-y-4 text-xs leading-relaxed text-zinc-700">
                  <p className="font-medium text-justify">
                    {specimen.description}
                  </p>

                  <div className="pt-4 border-t border-zinc-100 space-y-2">
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider">DIMENSIONS</span>
                      <span className="font-mono font-bold text-zinc-900">{specimen.dimensions.width} × {specimen.dimensions.depth} × {specimen.dimensions.height} MM</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider">WEIGHT</span>
                      <span className="font-mono font-bold text-zinc-900">{specimen.weight}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-100">
                      <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider">PROVENANCE</span>
                      <span className="font-medium text-zinc-900 text-right">{specimen.provenance}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Firing & Clay */}
              {activeTab === 'firing' && (
                <div className="space-y-4 text-xs text-zinc-700">
                  <div className="bg-zinc-50 p-4 border border-zinc-200 rounded-sm space-y-3">
                    <div>
                      <span className="text-[9px] uppercase font-bold text-zinc-400 tracking-widest block">CLAY BODY MATRIX</span>
                      <span className="text-xs font-bold text-zinc-900 uppercase">{specimen.clayBody}</span>
                    </div>
                    <div>
                      <span className="text-[9px] uppercase font-bold text-zinc-400 tracking-widest block">ATMOSPHERE</span>
                      <span className="text-xs font-bold text-zinc-900 uppercase">{specimen.atmosphere}</span>
                    </div>
                    <div>
                      <span className="text-[9px] uppercase font-bold text-zinc-400 tracking-widest block">FIRING PROCESS</span>
                      <span className="text-xs font-bold text-zinc-900 uppercase">{specimen.firingProcess}</span>
                    </div>
                    <div>
                      <span className="text-[9px] uppercase font-bold text-zinc-400 tracking-widest block">PEAK TEMPERATURE</span>
                      <span className="text-xs font-mono font-bold text-zinc-900">{specimen.firingTemperature}</span>
                    </div>
                  </div>

                  <button
                    onClick={onOpenMaterialLab}
                    className="w-full py-2.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 rounded-sm text-[10px] tracking-[0.15em] font-bold uppercase transition-colors flex items-center justify-center gap-2 cursor-pointer border border-zinc-300"
                  >
                    <Flame className="w-3.5 h-3.5 text-amber-600" />
                    <span>EXPLORE IN MATERIAL LAB</span>
                  </button>
                </div>
              )}

              {/* Tab 3: Glaze & Surface */}
              {activeTab === 'material' && (
                <div className="space-y-4 text-xs text-zinc-700">
                  <div className="space-y-3">
                    <div className="flex justify-between py-1.5 border-b border-zinc-100">
                      <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider">GLAZE TYPE</span>
                      <span className="font-bold text-zinc-900 text-right">{specimen.glazeDetails.type}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-zinc-100">
                      <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider">FINISH</span>
                      <span className="font-bold text-zinc-900 text-right">{specimen.glazeDetails.finish}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-zinc-100">
                      <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider">SURFACE TEXTURE</span>
                      <span className="font-bold text-zinc-900 text-right">{specimen.glazeDetails.texture}</span>
                    </div>
                  </div>

                  {/* Surface Palette Swatches */}
                  <div>
                    <span className="text-[9px] uppercase font-bold text-zinc-400 tracking-widest block mb-2">SURFACE CHROMATIC PALETTE</span>
                    <div className="flex gap-2">
                      {specimen.glazeDetails.colorPalette.map((colorHex, idx) => (
                        <div key={`swatch-${idx}`} className="flex-1 flex flex-col items-center">
                          <div
                            className="w-full h-8 rounded-xs border border-zinc-300 shadow-inner"
                            style={{ backgroundColor: colorHex }}
                          />
                          <span className="text-[8px] font-mono text-zinc-400 mt-1">{colorHex}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: Exhibition History */}
              {activeTab === 'exhibitions' && specimen.exhibitionHistory && (
                <div className="space-y-3 text-xs text-zinc-700">
                  <span className="text-[9px] uppercase font-bold text-zinc-400 tracking-widest block">SELECTED EXHIBITION RECORD</span>
                  <ul className="space-y-2">
                    {specimen.exhibitionHistory.map((exh, idx) => (
                      <li key={`exh-${idx}`} className="p-3 bg-zinc-50 border border-zinc-200 rounded-sm font-medium">
                        • {exh}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            </div>

          </div>

        </div>

      </div>
    </AnimatePresence>
  );
};
