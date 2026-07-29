import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MATERIAL_PROCESSES } from '../data/materials';
import { Specimen } from '../types';
import { X, Flame, Layers, Thermometer, Sparkles, ArrowRight } from 'lucide-react';

interface MaterialLabModalProps {
  isOpen: boolean;
  onClose: () => void;
  specimens: Specimen[];
  onSelectSpecimen: (specimen: Specimen) => void;
}

export const MaterialLabModal: React.FC<MaterialLabModalProps> = ({
  isOpen,
  onClose,
  specimens,
  onSelectSpecimen,
}) => {
  const [selectedProcessId, setSelectedProcessId] = useState<string>(MATERIAL_PROCESSES[0].id);

  if (!isOpen) return null;

  const activeProcess = MATERIAL_PROCESSES.find((p) => p.id === selectedProcessId) || MATERIAL_PROCESSES[0];
  const relatedSpecimens = specimens.filter((s) => activeProcess.associatedSpecimenIds.includes(s.id));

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
          <div>
            <h2 className="text-sm md:text-base font-bold tracking-[0.2em] uppercase flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-600" />
              <span>CERAMIC MATERIAL & PROCESS LAB</span>
            </h2>
            <p className="text-[10px] tracking-[0.15em] text-zinc-500 uppercase mt-0.5">
              TECHNICAL RESEARCH & ATMOSPHERIC FIRING PARAMETERS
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

        {/* Workspace */}
        <div className="flex-1 w-full overflow-hidden flex flex-col md:flex-row">
          
          {/* Left Column: Process List */}
          <div className="w-full md:w-80 border-r border-zinc-200 p-6 bg-zinc-50/50 overflow-y-auto no-scrollbar shrink-0 space-y-2">
            <span className="text-[10px] tracking-[0.2em] uppercase font-bold text-zinc-400 block mb-3">
              SELECT MATERIAL SYSTEM
            </span>

            {MATERIAL_PROCESSES.map((proc) => (
              <button
                key={proc.id}
                onClick={() => setSelectedProcessId(proc.id)}
                className={`w-full text-left p-3.5 rounded-sm border transition-all cursor-pointer flex flex-col ${
                  selectedProcessId === proc.id
                    ? 'bg-zinc-900 text-white border-zinc-900 shadow-md'
                    : 'bg-white text-zinc-800 border-zinc-200 hover:border-zinc-400'
                }`}
              >
                <span className={`text-[9px] tracking-widest uppercase font-bold ${
                  selectedProcessId === proc.id ? 'text-amber-400' : 'text-zinc-400'
                }`}>
                  {proc.category}
                </span>
                <span className="text-xs font-bold uppercase tracking-wider mt-1">
                  {proc.name}
                </span>
              </button>
            ))}
          </div>

          {/* Right Column: Technical Deep Dive */}
          <div className="flex-1 p-6 md:p-12 overflow-y-auto no-scrollbar space-y-8">
            
            {/* Active Process Overview */}
            <div className="space-y-4 border-b border-zinc-200 pb-8">
              <span className="text-[10px] tracking-[0.2em] font-bold text-amber-600 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full uppercase">
                {activeProcess.category}
              </span>
              <h1 className="text-2xl md:text-4xl font-bold tracking-[0.18em] uppercase text-zinc-900">
                {activeProcess.name}
              </h1>
              <p className="text-xs md:text-sm text-zinc-700 leading-relaxed font-medium">
                {activeProcess.summary}
              </p>
            </div>

            {/* Technical Parameters Matrix */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 bg-zinc-50 border border-zinc-200 p-5 rounded-sm">
              {activeProcess.technicalData.firingPeak && (
                <div>
                  <span className="text-[9px] tracking-widest uppercase font-bold text-zinc-400 block">PEAK TEMP</span>
                  <span className="text-xs font-mono font-bold text-zinc-900">{activeProcess.technicalData.firingPeak}</span>
                </div>
              )}
              {activeProcess.technicalData.shrinkageRate && (
                <div>
                  <span className="text-[9px] tracking-widest uppercase font-bold text-zinc-400 block">SHRINKAGE</span>
                  <span className="text-xs font-mono font-bold text-zinc-900">{activeProcess.technicalData.shrinkageRate}</span>
                </div>
              )}
              {activeProcess.technicalData.ironContent && (
                <div>
                  <span className="text-[9px] tracking-widest uppercase font-bold text-zinc-400 block">IRON CONTENT</span>
                  <span className="text-xs font-mono font-bold text-zinc-900">{activeProcess.technicalData.ironContent}</span>
                </div>
              )}
              {activeProcess.technicalData.grogSize && (
                <div>
                  <span className="text-[9px] tracking-widest uppercase font-bold text-zinc-400 block">GROG / MESH</span>
                  <span className="text-xs font-mono font-bold text-zinc-900">{activeProcess.technicalData.grogSize}</span>
                </div>
              )}
            </div>

            {/* Full Process Description */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-zinc-400">
                GEOLOGICAL & FIRING MECHANISM
              </h3>
              <p className="text-xs md:text-sm text-zinc-700 leading-relaxed font-medium text-justify">
                {activeProcess.details}
              </p>
            </div>

            {/* Associated Specimens in Archive */}
            <div className="space-y-4 border-t border-zinc-200 pt-8">
              <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-zinc-900">
                SPECIMENS CREATED WITH THIS SYSTEM ({relatedSpecimens.length})
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {relatedSpecimens.map((spec) => (
                  <div
                    key={`mat-spec-${spec.id}`}
                    onClick={() => {
                      onClose();
                      onSelectSpecimen(spec);
                    }}
                    className="group bg-white border border-zinc-200 p-3 rounded-sm flex items-center gap-3 cursor-pointer hover:shadow-lg transition-all"
                  >
                    <img
                      src={spec.images[0]}
                      alt={spec.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-16 object-cover grayscale rounded-xs border border-zinc-200"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-mono text-zinc-400 block">#{spec.id}</span>
                      <h4 className="text-xs font-bold uppercase text-zinc-900 truncate group-hover:text-amber-700 transition-colors">
                        {spec.title}
                      </h4>
                      <span className="text-[9px] font-mono text-zinc-400 block mt-0.5">
                        {spec.dimensions.width}×{spec.dimensions.height} MM
                      </span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-zinc-300 group-hover:text-zinc-900 group-hover:translate-x-1 transition-all" />
                  </div>
                ))}
              </div>
            </div>

          </div>

        </div>

      </motion.div>
    </AnimatePresence>
  );
};
