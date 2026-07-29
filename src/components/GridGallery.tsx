import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Specimen, SpecimenCategory } from '../types';
import { Search, X, Filter, ArrowUpDown } from 'lucide-react';

interface GridGalleryProps {
  specimens: Specimen[];
  isOpen: boolean;
  onClose: () => void;
  onSelectSpecimen: (specimen: Specimen) => void;
  selectedCategory: string;
  setSelectedCategory: (cat: string) => void;
}

export const GridGallery: React.FC<GridGalleryProps> = ({
  specimens,
  isOpen,
  onClose,
  onSelectSpecimen,
  selectedCategory,
  setSelectedCategory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'id' | 'year' | 'title'>('id');

  const categories = ['ALL', 'Vessel', 'Monolith', 'Basin', 'Cylinder', 'Sculpture', 'Architectural'];

  const filteredSpecimens = useMemo(() => {
    return specimens
      .filter((s) => {
        const matchesCategory = selectedCategory === 'ALL' || s.category === selectedCategory;
        const matchesSearch =
          s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.material.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.id.includes(searchQuery) ||
          s.firingProcess.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesCategory && matchesSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'id') return a.id.localeCompare(b.id);
        if (sortBy === 'year') return b.year - a.year;
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        return 0;
      });
  }, [specimens, selectedCategory, searchQuery, sortBy]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        className="fixed inset-0 z-50 bg-white/95 backdrop-blur-2xl flex flex-col text-zinc-900 select-none overflow-hidden"
      >
        {/* Top Header Controls */}
        <div className="w-full px-6 py-6 md:px-12 md:py-8 flex justify-between items-center border-b border-zinc-200 shrink-0">
          <div>
            <h2 className="text-sm md:text-base font-bold tracking-[0.2em] uppercase">
              SPECIMEN INDEX / GALLERY
            </h2>
            <p className="text-[10px] tracking-[0.15em] text-zinc-500 uppercase mt-0.5">
              SHOWING {filteredSpecimens.length} OF {specimens.length} CATALOGED WORKS
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-900 transition-colors font-bold text-[11px] tracking-[0.2em] uppercase flex items-center gap-2 cursor-pointer focus:outline-none"
          >
            <span>CLOSE</span>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters & Search Toolbar */}
        <div className="w-full px-6 py-4 md:px-12 border-b border-zinc-100 bg-zinc-50/50 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center shrink-0">
          
          {/* Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar w-full md:w-auto pb-2 md:pb-0">
            <span className="text-[10px] tracking-[0.15em] text-zinc-400 uppercase font-bold mr-2 shrink-0 flex items-center gap-1">
              <Filter className="w-3 h-3" /> CATEGORY:
            </span>
            {categories.map((cat) => (
              <button
                key={`cat-${cat}`}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-[10px] tracking-[0.15em] uppercase font-bold whitespace-nowrap transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-zinc-900 text-white'
                    : 'bg-zinc-200/60 hover:bg-zinc-300 text-zinc-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search & Sort Controls */}
          <div className="flex items-center gap-3 w-full md:w-auto">
            {/* Search Input */}
            <div className="relative flex-1 md:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                placeholder="SEARCH MATERIAL, ID, TITLE..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.value ? e.target.value : e.target.value)}
                className="w-full bg-white border border-zinc-200 rounded-full pl-8 pr-4 py-1.5 text-[10px] tracking-[0.1em] text-zinc-900 placeholder:text-zinc-400 uppercase focus:outline-none focus:border-zinc-900"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Sort Selector */}
            <div className="flex items-center gap-1 bg-white border border-zinc-200 rounded-full px-3 py-1.5 text-[10px] tracking-[0.1em] font-bold text-zinc-700 shrink-0">
              <ArrowUpDown className="w-3 h-3 text-zinc-400" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-transparent focus:outline-none cursor-pointer uppercase"
              >
                <option value="id">SORT: CATALOG ID</option>
                <option value="year">SORT: RECENT YEAR</option>
                <option value="title">SORT: TITLE A-Z</option>
              </select>
            </div>
          </div>
        </div>

        {/* Grid Scroll Container */}
        <div className="flex-1 w-full overflow-y-auto no-scrollbar p-6 md:p-12">
          {filteredSpecimens.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center">
              <p className="text-xs tracking-[0.2em] uppercase font-bold text-zinc-400">
                NO SPECIMENS MATCHED YOUR FILTER CRITERIA
              </p>
              <button
                onClick={() => {
                  setSelectedCategory('ALL');
                  setSearchQuery('');
                }}
                className="mt-4 px-4 py-2 bg-zinc-900 text-white rounded-full text-[10px] tracking-[0.15em] font-bold uppercase hover:bg-zinc-800 transition-all cursor-pointer"
              >
                RESET FILTERS
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 md:gap-8 max-w-7xl mx-auto pb-16">
              {filteredSpecimens.map((item) => (
                <motion.div
                  key={`grid-item-${item.id}`}
                  whileHover={{ y: -4 }}
                  onClick={() => {
                    onSelectSpecimen(item);
                    onClose();
                  }}
                  className="group cursor-pointer flex flex-col bg-zinc-50 border border-zinc-200/80 rounded-sm overflow-hidden p-3 transition-shadow hover:shadow-xl"
                >
                  <div className="w-full aspect-[3/4] bg-zinc-100 overflow-hidden relative rounded-xs">
                    <img
                      src={item.images[0]}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover grayscale contrast-105 transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute top-2 left-2 bg-zinc-900/80 text-zinc-300 font-mono text-[9px] tracking-widest px-2 py-0.5 rounded-full backdrop-blur-md">
                      #{item.id}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-col">
                    <div className="flex justify-between items-baseline">
                      <h3 className="text-xs font-bold tracking-[0.18em] uppercase text-zinc-900 group-hover:text-zinc-600 transition-colors">
                        {item.title}
                      </h3>
                      <span className="text-[10px] font-mono text-zinc-400">{item.year}</span>
                    </div>
                    <p className="text-[10px] tracking-[0.1em] text-zinc-500 uppercase mt-1 line-clamp-1 font-medium">
                      {item.material}
                    </p>
                    <p className="text-[9px] tracking-[0.1em] text-zinc-400 font-mono mt-1">
                      {item.dimensions.width}×{item.dimensions.depth}×{item.dimensions.height} MM
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>

      </motion.div>
    </AnimatePresence>
  );
};
