import React, { useState, useEffect, useMemo } from 'react';
import { SPECIMENS } from './data/specimens';
import { Specimen, ActiveOverlay } from './types';
import { Header } from './components/Header';
import { VerticalRolodex } from './components/VerticalRolodex';
import { GridGallery } from './components/GridGallery';
import { SpecimenModal } from './components/SpecimenModal';
import { BioOverlay } from './components/BioOverlay';
import { MaterialLabModal } from './components/MaterialLabModal';
import { kilnAudio } from './utils/audio';

export default function App() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>('none');
  const [selectedSpecimen, setSelectedSpecimen] = useState<Specimen | null>(null);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('ALL');
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Initial loader curtain timeout
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  // Filtered specimens list if category is applied
  const activeSpecimens = useMemo(() => {
    if (activeCategoryFilter === 'ALL') return SPECIMENS;
    return SPECIMENS.filter((s) => s.category === activeCategoryFilter);
  }, [activeCategoryFilter]);

  const toggleAudio = () => {
    const playing = kilnAudio.toggle();
    setIsAudioPlaying(playing);
  };

  const handleOpenSpecimen = (specimen: Specimen) => {
    setSelectedSpecimen(specimen);
    setActiveOverlay('specimen');
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-white selection:bg-zinc-900 selection:text-white">
      
      {/* Loading Curtain */}
      {isLoading && (
        <div className="fixed inset-0 bg-white z-50 flex items-center justify-center transition-opacity duration-700 pointer-events-none">
          <div className="text-[10px] tracking-[0.25em] text-zinc-400 uppercase font-bold animate-pulse">
            LOADING ARCHIVE // MARK KIM
          </div>
        </div>
      )}

      {/* Swiss Minimalist HUD Header */}
      <Header
        activeOverlay={activeOverlay}
        setActiveOverlay={setActiveOverlay}
        currentIndex={currentIndex}
        totalCount={activeSpecimens.length}
        isAudioPlaying={isAudioPlaying}
        toggleAudio={toggleAudio}
        activeCategoryFilter={activeCategoryFilter}
      />

      {/* Primary Vertical Infinite Snap Rolodex Viewport */}
      <VerticalRolodex
        specimens={activeSpecimens}
        currentIndex={currentIndex}
        setCurrentIndex={setCurrentIndex}
        onOpenSpecimen={handleOpenSpecimen}
      />

      {/* Grid Index Gallery Overlay */}
      <GridGallery
        specimens={SPECIMENS}
        isOpen={activeOverlay === 'grid'}
        onClose={() => setActiveOverlay('none')}
        onSelectSpecimen={handleOpenSpecimen}
        selectedCategory={activeCategoryFilter}
        setSelectedCategory={setActiveCategoryFilter}
      />

      {/* Specimen Inspection Lightbox / Horizontal Multi-Angle Carousel */}
      <SpecimenModal
        specimen={selectedSpecimen}
        onClose={() => {
          setSelectedSpecimen(null);
          setActiveOverlay('none');
        }}
        onOpenMaterialLab={() => setActiveOverlay('materialLab')}
      />

      {/* Monograph & Bio Overlay */}
      <BioOverlay
        isOpen={activeOverlay === 'bio'}
        onClose={() => setActiveOverlay('none')}
      />

      {/* Ceramic Material & Process Lab Modal */}
      <MaterialLabModal
        isOpen={activeOverlay === 'materialLab'}
        onClose={() => setActiveOverlay('none')}
        specimens={SPECIMENS}
        onSelectSpecimen={handleOpenSpecimen}
      />

    </div>
  );
}
