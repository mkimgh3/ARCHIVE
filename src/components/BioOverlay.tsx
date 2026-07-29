import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Mail, MapPin, Download } from 'lucide-react';

interface BioOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BioOverlay: React.FC<BioOverlayProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const handleDownloadCV = () => {
    const cvContent = `
===================================================================
MARK KIM // CURRICULUM VITAE
===================================================================
Studio: Toronto, ON, Canada
Email: studio@markkim.com
Website: https://markkim-archive.com

ARTIST STATEMENT:
-----------------
Mark Kim is a ceramic artist exploring the intersection of brutalist architecture 
and organic decay. Utilizing raw, heavily grogged stoneware and intense atmospheric 
firings, his work captures the physical memory of structural stress, heat, and time. 
Based in Toronto, his practice emphasizes the austere beauty of unrefined materials.

EDUCATION:
----------
- BFA Ceramic Sculpture, OCAD University, Toronto (2018)
- Residency: Shigaraki Ceramic Cultural Park, Japan (2021)

SELECTED EXHIBITIONS:
---------------------
- 2026: "Atmospheric Firings & Brutalist Forms", Design Gallery Toronto (Solo)
- 2025: "Brutalist Ceramics Triennial", Montreal Museum of Fine Arts
- 2025: "Material Memory Survey", Craft Ontario Gallery, Toronto
- 2024: "Modern Monoliths", Art Gallery of Ontario
- 2024: "Architectural Ceramics Biennial", Chicago Architecture Center
- 2023: "Anagama & Elemental Fire", Kyoto Craft Center, Japan

PERMANENT COLLECTIONS:
----------------------
- Art Gallery of Ontario (AGO Craft Collection), Toronto
- Montreal Museum of Fine Arts (Design & Craft Archive)
- Private Collections in Toronto, Vancouver, New York, London, Tokyo
===================================================================
    `;

    const blob = new Blob([cvContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Mark_Kim_CV_2026.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        className="fixed inset-0 z-50 bg-white/95 backdrop-blur-2xl flex flex-col text-zinc-900 select-none overflow-hidden"
      >
        {/* Header */}
        <div className="w-full px-6 py-6 md:px-12 md:py-8 flex justify-between items-center border-b border-zinc-200 shrink-0">
          <span className="text-xs font-bold tracking-[0.2em] uppercase text-zinc-900">
            MARK KIM // MONOGRAPH & BIOGRAPHY
          </span>
          <button
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-900 transition-colors font-bold text-[11px] tracking-[0.2em] uppercase flex items-center gap-2 cursor-pointer focus:outline-none"
          >
            <span>CLOSE</span>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Container */}
        <div className="flex-1 w-full overflow-y-auto no-scrollbar p-6 md:p-12 lg:p-16">
          <div className="max-w-4xl mx-auto space-y-12 pb-16">
            
            {/* Title & Headline */}
            <div className="space-y-4 border-b border-zinc-200 pb-8">
              <h1 className="text-3xl md:text-5xl font-bold tracking-[0.2em] uppercase text-zinc-900">
                MARK KIM
              </h1>
              <p className="text-xs md:text-sm tracking-[0.15em] text-zinc-500 uppercase font-mono">
                CERAMIC SCULPTOR & ATMOSPHERIC FIRING RESEARCHER — TORONTO, CANADA
              </p>
            </div>

            {/* Artist Statement */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="text-[10px] tracking-[0.2em] uppercase font-bold text-zinc-400">
                ARTIST STATEMENT & PRACTICE
              </div>
              <div className="md:col-span-2 space-y-4 text-xs md:text-sm leading-relaxed text-zinc-700 font-medium text-justify">
                <p>
                  Mark Kim is a ceramic artist exploring the intersection of brutalist architecture and organic decay. Utilizing raw, heavily grogged stoneware and intense atmospheric firings, his work captures the physical memory of structural stress, heat, and time. Based in Toronto, his practice emphasizes the austere beauty of unrefined materials.
                </p>
                <p>
                  By harvesting shale and iron-rich clays directly from quarry deposits, Kim rejects commercial glazes in favor of self-glazuring slag deposits, fly ash melts, and wood reduction soot. Each vessel and monolith serves as a geological record of volcanic force, thermal fracture, and carbon deposition.
                </p>
              </div>
            </div>

            {/* Selected Exhibitions */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-zinc-200 pt-8">
              <div className="text-[10px] tracking-[0.2em] uppercase font-bold text-zinc-400">
                SELECTED EXHIBITIONS (2022–2026)
              </div>
              <div className="md:col-span-2 space-y-3 text-xs text-zinc-800">
                <div className="flex justify-between py-2 border-b border-zinc-100">
                  <span className="font-bold uppercase">Atmospheric Firings & Brutalist Forms (Solo)</span>
                  <span className="font-mono text-zinc-400">2026 — Design Gallery, Toronto</span>
                </div>
                <div className="flex justify-between py-2 border-b border-zinc-100">
                  <span className="font-bold uppercase">Brutalist Ceramics Triennial</span>
                  <span className="font-mono text-zinc-400">2025 — MMFA, Montreal</span>
                </div>
                <div className="flex justify-between py-2 border-b border-zinc-100">
                  <span className="font-bold uppercase">Material Memory Survey</span>
                  <span className="font-mono text-zinc-400">2025 — Craft Ontario, Toronto</span>
                </div>
                <div className="flex justify-between py-2 border-b border-zinc-100">
                  <span className="font-bold uppercase">Modern Monoliths</span>
                  <span className="font-mono text-zinc-400">2024 — Art Gallery of Ontario</span>
                </div>
                <div className="flex justify-between py-2 border-b border-zinc-100">
                  <span className="font-bold uppercase">Architectural Ceramics Biennial</span>
                  <span className="font-mono text-zinc-400">2024 — CAC, Chicago</span>
                </div>
              </div>
            </div>

            {/* Collections & Representation */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-zinc-200 pt-8">
              <div className="text-[10px] tracking-[0.2em] uppercase font-bold text-zinc-400">
                PERMANENT COLLECTIONS
              </div>
              <div className="md:col-span-2 space-y-2 text-xs text-zinc-700 font-medium">
                <p>• Art Gallery of Ontario (Craft & Design Permanent Collection)</p>
                <p>• Montreal Museum of Fine Arts (Design Archive)</p>
                <p>• Private Collections in Toronto, Vancouver, New York, London, and Tokyo</p>
              </div>
            </div>

            {/* Studio Contact & Action Links */}
            <div className="border-t border-zinc-200 pt-8 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="space-y-1 text-center sm:text-left">
                <div className="flex items-center gap-2 text-xs font-bold tracking-[0.15em] uppercase text-zinc-900">
                  <MapPin className="w-4 h-4 text-zinc-400" />
                  <span>STUDIO LOCATION: TORONTO, ON, CANADA</span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold tracking-[0.15em] uppercase text-zinc-500">
                  <Mail className="w-4 h-4 text-zinc-400" />
                  <a href="mailto:studio@markkim.com" className="hover:text-zinc-900 transition-colors">
                    STUDIO@MARKKIM.COM
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  onClick={handleDownloadCV}
                  className="py-3 px-5 bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 rounded-sm text-[10px] tracking-[0.15em] font-bold uppercase transition-all flex items-center justify-center gap-2 cursor-pointer text-zinc-900"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>DOWNLOAD CV (.TXT)</span>
                </button>
              </div>
            </div>

          </div>
        </div>

      </motion.div>
    </AnimatePresence>
  );
};
