import React, { useRef, useEffect, useState } from 'react';
import { Specimen } from '../types';
import { Eye, ChevronUp, ChevronDown } from 'lucide-react';

interface VerticalRolodexProps {
  specimens: Specimen[];
  currentIndex: number;
  setCurrentIndex: (index: number) => void;
  onOpenSpecimen: (specimen: Specimen) => void;
}

export const VerticalRolodex: React.FC<VerticalRolodexProps> = ({
  specimens,
  currentIndex,
  setCurrentIndex,
  onOpenSpecimen,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragDistance, setDragDistance] = useState(0);
  const startYRef = useRef(0);
  const startScrollTopRef = useRef(0);
  const wheelDebounceRef = useRef(false);

  // Maintain infinite looping triple set
  const tripleSet = [...specimens, ...specimens, ...specimens];

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    // Scroll to center set initially
    const firstSection = viewport.querySelector('section');
    if (firstSection) {
      const h = firstSection.getBoundingClientRect().height;
      const offset = (viewport.clientHeight - h) / 2;
      const startScroll = h * specimens.length - offset;
      viewport.scrollTop = startScroll;
    }
  }, [specimens.length]);

  // Handle scroll events & updates current index
  const handleScroll = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const section = viewport.querySelector('section');
    if (!section) return;

    const h = section.getBoundingClientRect().height;
    const offset = (viewport.clientHeight - h) / 2;

    const scrollY = viewport.scrollTop;
    const centeredScrollY = scrollY + offset;
    const singleSetHeight = specimens.length * h;

    const rawIndex = Math.round(centeredScrollY / h);
    const relativeIndex = ((rawIndex % specimens.length) + specimens.length) % specimens.length;

    if (relativeIndex !== currentIndex) {
      setCurrentIndex(relativeIndex);
    }

    // Silent Infinite Scroll Reset Boundaries
    if (centeredScrollY < h * 0.5) {
      viewport.style.scrollSnapType = 'none';
      viewport.scrollTop = scrollY + singleSetHeight;
      viewport.offsetHeight; // reflow
      viewport.style.scrollSnapType = 'y mandatory';
    } else if (centeredScrollY > singleSetHeight * 2.5) {
      viewport.style.scrollSnapType = 'none';
      viewport.scrollTop = scrollY - singleSetHeight;
      viewport.offsetHeight; // reflow
      viewport.style.scrollSnapType = 'y mandatory';
    }
  };

  // Wheel hijacker for crisp discrete wheel jumps
  const handleWheel = (e: React.WheelEvent) => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const isDiscreteWheel = Math.abs(e.deltaY) > 30 || e.deltaMode !== 0;

    if (isDiscreteWheel) {
      e.preventDefault();

      if (wheelDebounceRef.current) return;
      wheelDebounceRef.current = true;

      const section = viewport.querySelector('section');
      if (!section) {
        wheelDebounceRef.current = false;
        return;
      }

      const h = section.getBoundingClientRect().height;
      const offset = (viewport.clientHeight - h) / 2;

      const currIdx = Math.round((viewport.scrollTop + offset) / h);
      const targetIndex = e.deltaY > 0 ? currIdx + 1 : currIdx - 1;

      viewport.scrollTo({
        top: targetIndex * h - offset,
        behavior: 'smooth',
      });

      setTimeout(() => {
        wheelDebounceRef.current = false;
      }, 450);
    }
  };

  // Drag listeners for desktop
  const handleMouseDown = (e: React.MouseEvent) => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    setIsDragging(true);
    setDragDistance(0);
    startYRef.current = e.pageY;
    startScrollTopRef.current = viewport.scrollTop;
    viewport.style.scrollSnapType = 'none';
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !viewportRef.current) return;
    e.preventDefault();
    const y = e.pageY;
    const walk = (y - startYRef.current) * 1.5;
    viewportRef.current.scrollTop = startScrollTopRef.current - walk;
    setDragDistance(Math.abs(y - startYRef.current));
  };

  const handleMouseUp = () => {
    if (!isDragging || !viewportRef.current) return;
    setIsDragging(false);
    viewportRef.current.style.scrollSnapType = 'y mandatory';
  };

  // Quick navigation helpers
  const scrollToNext = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const section = viewport.querySelector('section');
    if (!section) return;
    const h = section.getBoundingClientRect().height;
    viewport.scrollBy({ top: h, behavior: 'smooth' });
  };

  const scrollToPrev = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const section = viewport.querySelector('section');
    if (!section) return;
    const h = section.getBoundingClientRect().height;
    viewport.scrollBy({ top: -h, behavior: 'smooth' });
  };

  const currentSpecimen = specimens[currentIndex] || specimens[0];

  return (
    <div className="relative h-screen w-screen bg-white select-none overflow-hidden">
      
      {/* Scroll Viewport */}
      <main
        ref={viewportRef}
        onScroll={handleScroll}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className={`h-screen w-screen overflow-y-auto no-scrollbar snap-y snap-mandatory relative ${
          isDragging ? 'cursor-grabbing' : 'grab-cursor'
        }`}
      >
        {tripleSet.map((item, index) => {
          return (
            <section
              key={`rolodex-item-${item.id}-${index}`}
              className="h-[80vh] md:h-[84vh] w-full relative shrink-0 snap-center px-4 py-4 md:py-8 flex items-center justify-center"
            >
              <div
                onClick={(e) => {
                  if (dragDistance > 8) {
                    e.preventDefault();
                    return;
                  }
                  onOpenSpecimen(item);
                }}
                className="h-full w-full max-w-sm md:max-w-md lg:max-w-lg aspect-[3/4] relative overflow-hidden bg-zinc-100 shadow-2xl transition-all duration-500 hover:scale-[1.01] cursor-pointer group rounded-sm border border-zinc-200/80"
              >
                {/* Image */}
                <img
                  src={item.images[0]}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover grayscale contrast-105 pointer-events-none transition-transform duration-700 group-hover:scale-105"
                />

                {/* Year tag */}
                <div className="absolute top-4 right-4 z-20 font-mono text-[10px] tracking-widest text-zinc-400 bg-zinc-900/70 backdrop-blur-md px-2.5 py-1 rounded-full border border-zinc-700/40">
                  {item.year}
                </div>

                {/* Title Overlay */}
                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-zinc-950 via-zinc-950/70 to-transparent pt-16 pb-6 px-6 z-20 text-center flex flex-col items-center">
                  <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold tracking-[0.2em] uppercase text-white drop-shadow-md">
                    {item.title}
                  </h2>
                  <p className="text-[10px] md:text-[11px] tracking-[0.15em] text-zinc-300 uppercase mt-1.5 font-medium line-clamp-1">
                    {item.material} — {item.dimensions.width}×{item.dimensions.height} MM
                  </p>
                  
                  {/* Subtle Inspect Callout */}
                  <div className="mt-3 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center gap-1.5 text-[9px] tracking-[0.2em] uppercase font-bold text-zinc-200 bg-white/20 backdrop-blur-md px-3 py-1 rounded-full border border-white/30">
                    <Eye className="w-3 h-3" />
                    <span>INSPECT SPECIMEN</span>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </main>

      {/* Side Navigation Chevron Controls (Desktop) */}
      <div className="hidden md:flex fixed right-8 top-1/2 -translate-y-1/2 flex-col gap-3 z-30">
        <button
          onClick={scrollToPrev}
          className="p-3 bg-zinc-900/80 text-white rounded-full hover:bg-zinc-900 transition-all border border-zinc-700/50 shadow-lg cursor-pointer hover:scale-110 active:scale-95"
          title="Previous Specimen"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
        <button
          onClick={scrollToNext}
          className="p-3 bg-zinc-900/80 text-white rounded-full hover:bg-zinc-900 transition-all border border-zinc-700/50 shadow-lg cursor-pointer hover:scale-110 active:scale-95"
          title="Next Specimen"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

    </div>
  );
};
