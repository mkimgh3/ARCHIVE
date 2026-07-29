import React from 'react';
import { LayoutGrid } from 'lucide-react';
import { ActiveOverlay } from '../types';

interface HeaderProps {
  activeOverlay: ActiveOverlay;
  setActiveOverlay: (overlay: ActiveOverlay) => void;
  currentIndex: number;
  totalCount: number;
  isAudioPlaying: boolean;
  toggleAudio: () => void;
  activeCategoryFilter: string;
}

export const Header: React.FC<HeaderProps> = ({
  activeOverlay,
  setActiveOverlay,
  currentIndex,
  totalCount,
  activeCategoryFilter,
}) => {
  return (
    <header className="fixed top-0 left-0 w-full z-40 pointer-events-none mix-blend-difference select-none">
      <div className="w-full px-4 py-4 md:px-10 md:py-6 flex justify-between items-center text-white">
        
        {/* Left: Brand / Title */}
        <div className="flex items-center gap-4 pointer-events-auto">
          <button
            onClick={() => setActiveOverlay(activeOverlay === 'bio' ? 'none' : 'bio')}
            className="flex flex-col text-left group cursor-pointer focus:outline-none"
            title="Artist Bio & Monograph"
          >
            <span className="text-[11px] md:text-xs tracking-[0.2em] font-bold uppercase transition-opacity group-hover:opacity-60">
              MARK KIM
            </span>
            <span className="text-[9px] tracking-[0.15em] opacity-60 uppercase font-medium">
              CERAMIC ARCHIVE
            </span>
          </button>
        </div>

        {/* Center: Active Filter Pill (if any) */}
        {activeCategoryFilter !== 'ALL' && (
          <div className="hidden sm:flex pointer-events-auto items-center gap-2 bg-white/10 backdrop-blur-md px-3 py-1 rounded-full text-[10px] tracking-[0.15em] uppercase font-bold text-white border border-white/20">
            <span>FILTER: {activeCategoryFilter}</span>
            <button
              onClick={() => setActiveOverlay('grid')}
              className="hover:underline text-xs"
              title="Change filter"
            >
              ✕
            </button>
          </div>
        )}

        {/* Right: Controls & Index Trigger */}
        <div className="pointer-events-auto flex items-center gap-3 sm:gap-5 text-[10px] sm:text-[11px] tracking-[0.15em] uppercase font-bold">
          {/* Index / Grid Toggle */}
          <button
            onClick={() => setActiveOverlay(activeOverlay === 'grid' ? 'none' : 'grid')}
            className="flex items-center gap-2 hover:opacity-70 transition-opacity cursor-pointer focus:outline-none"
            title="Toggle Index Grid"
          >
            <LayoutGrid className="w-4 h-4" />
            <span className="tabular-nums">
              {String(currentIndex + 1).padStart(2, '0')} / {String(totalCount).padStart(2, '0')}
            </span>
          </button>
        </div>

      </div>
    </header>
  );
};
