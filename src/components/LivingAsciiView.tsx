import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { createLivingAscii, loadImage, webglAvailable } from '../lib/living-ascii/engine.js';

export type LivingMode = 'ascii' | 'flow';

interface LivingAsciiViewProps {
  src: string;
  alt: string;
  mode: LivingMode;
}

type Engine = ReturnType<typeof createLivingAscii>;
type Status = 'loading' | 'ready' | 'error';

// Glyphs are 5×7 backing pixels, so the canvas is never rendered wider than
// this; beyond it the view just scales up (pixelated, so glyphs stay crisp).
const MAX_WIDTH = 1080;
const CAPTION_H = 18;
const MAX_DENSITY = 2;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Renders one specimen photograph as a live living-ascii loop: the image is
 * rebuilt as tens of thousands of strands that sway, and every 5×7 cell draws
 * a stroke glyph turned to the strands beneath it.
 */
export default function LivingAsciiView({ src, alt, mode }: LivingAsciiViewProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const modeRef = useRef<LivingMode>(mode);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(prefersReducedMotion);
  const [strands, setStrands] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  // 1. load the photograph (CORS-clean, so WebGL may sample it)
  useEffect(() => {
    let cancelled = false;
    setImage(null);
    setStatus('loading');
    if (!webglAvailable()) {
      setStatus('error');
      setError('WEBGL2 NOT AVAILABLE');
      return;
    }
    loadImage(src).then(
      (img: HTMLImageElement) => !cancelled && setImage(img),
      () => {
        if (cancelled) return;
        setStatus('error');
        setError('IMAGE COULD NOT BE READ');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [src]);

  // 2. track the space available, debounced so a resize rebuilds once
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    let timer = 0;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 180);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  // 3. build the strand field for this image at this size
  useEffect(() => {
    if (!image || !box || box.w < 40 || box.h < 40) return;
    const aspect = image.naturalWidth / image.naturalHeight;
    const room = box.h - CAPTION_H * 2; // keep the caption clear of the canvas
    let w = box.w;
    let h = w / aspect;
    if (h > room) {
      h = room;
      w = h * aspect;
    }
    // on dense screens render a little finer than CSS pixels, but not at full
    // density: glyphs must stay big enough to read as characters on a phone
    const density = Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
    const scale = Math.min(density, MAX_WIDTH / w);
    const cssW = Math.floor(w);
    const cssH = Math.floor(h);
    const pxW = Math.floor(w * scale);
    const pxH = Math.floor(h * scale);

    const host = hostRef.current;
    if (!host) return;
    setStatus('loading');

    // a fresh canvas per build: a canvas whose context was released can't
    // hand out a new one
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${alt}, rendered as animated ASCII`);
    Object.assign(canvas.style, {
      width: `${cssW}px`,
      height: `${cssH}px`,
      display: 'block',
      imageRendering: 'pixelated',
    });

    let engine: Engine | null = null;
    // let the loading state paint before the (blocking) map + shader build
    const raf = requestAnimationFrame(() => {
      try {
        host.appendChild(canvas);
        engine = createLivingAscii(canvas, {
          image,
          width: pxW,
          height: pxH,
          mode: modeRef.current,
          still: prefersReducedMotion() ? 0.25 : null,
        });
        engineRef.current = engine;
        setStrands(engine.strands);
        setSize({ w: engine.width, h: engine.height });
        setPaused(engine.paused);
        setStatus('ready');
      } catch (e) {
        console.error('living-ascii:', e);
        canvas.remove();
        setStatus('error');
        setError('RENDERER FAILED TO START');
      }
    });

    return () => {
      cancelAnimationFrame(raf);
      engine?.dispose();
      if (engineRef.current === engine) engineRef.current = null;
      canvas.remove();
    };
  }, [image, box, alt]);

  // mode switches reuse the running field; no rebuild
  useEffect(() => {
    modeRef.current = mode;
    engineRef.current?.setMode(mode);
  }, [mode]);

  const togglePause = (e: React.MouseEvent) => {
    e.stopPropagation();
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.paused) engine.play();
    else engine.pause();
    setPaused(engine.paused);
  };

  return (
    <div ref={frameRef} className="absolute inset-0 flex items-center justify-center">
      <div ref={hostRef} className="relative shadow-2xl rounded-sm overflow-hidden bg-black" />

      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="text-[10px] tracking-[0.25em] text-zinc-400 uppercase font-bold animate-pulse">
            SPINNING STRANDS…
          </span>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            className="max-h-[50vh] lg:max-h-[65vh] w-auto max-w-full object-contain grayscale contrast-105 shadow-2xl rounded-sm opacity-60"
          />
          <span className="text-[9px] tracking-[0.2em] uppercase font-bold text-zinc-500">
            ASCII VIEW UNAVAILABLE — {error}
          </span>
        </div>
      )}

      {status === 'ready' && (
        <>
          <button
            onClick={togglePause}
            className="absolute top-4 right-4 bg-zinc-900/80 hover:bg-zinc-900 text-white text-[9px] tracking-[0.2em] uppercase font-bold px-3 py-1 rounded-full backdrop-blur-md flex items-center gap-1.5 cursor-pointer"
            aria-label={paused ? 'Play animation' : 'Pause animation'}
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{paused ? 'PLAY' : 'PAUSE'}</span>
          </button>
          <div className="absolute bottom-0 left-0 right-0 text-center text-[9px] font-mono tracking-widest text-zinc-500 uppercase pointer-events-none">
            {mode === 'ascii' ? '5×7 STROKE GLYPHS' : 'STRAND FIELD'} · {strands.toLocaleString()} STRANDS
            {size && ` · ${size.w}×${size.h}`} · 12S LOOP
          </div>
        </>
      )}
    </div>
  );
}
