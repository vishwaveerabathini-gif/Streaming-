import React, { useState, useRef, useEffect } from 'react';
import { Columns, SplitSquareVertical, Eye } from 'lucide-react';

const CompareSlider = ({
  originalSrc,
  outputSrc,
  cssFilter = '',
  currentTime = 0,
  isPlaying = false,
  onTimeUpdate = null,
  onPlayPause = null
}) => {
  const [sliderPos, setSliderPos] = useState(50); // percentage 0-100
  const [viewMode, setViewMode] = useState('split'); // 'split' | 'side-by-side' | 'toggle'
  const [toggleState, setToggleState] = useState('after'); // 'before' | 'after'
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef(null);
  const origVideoRef = useRef(null);
  const outputVideoRef = useRef(null);

  // Sync playback state between the two video elements
  useEffect(() => {
    if (origVideoRef.current && outputVideoRef.current) {
      if (isPlaying) {
        origVideoRef.current.play().catch(() => {});
        outputVideoRef.current.play().catch(() => {});
      } else {
        origVideoRef.current.pause();
        outputVideoRef.current.pause();
      }
    }
  }, [isPlaying]);

  // Sync seek position
  useEffect(() => {
    if (origVideoRef.current && Math.abs(origVideoRef.current.currentTime - currentTime) > 0.3) {
      origVideoRef.current.currentTime = currentTime;
    }
    if (outputVideoRef.current && Math.abs(outputVideoRef.current.currentTime - currentTime) > 0.3) {
      outputVideoRef.current.currentTime = currentTime;
    }
  }, [currentTime]);

  const handlePointerDown = (e) => {
    setIsDragging(true);
    updateSlider(e);
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    updateSlider(e);
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const updateSlider = (e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const percent = Math.round((x / rect.width) * 100);
    setSliderPos(percent);
  };

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
    }
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isDragging]);

  const activeOutputSrc = outputSrc || originalSrc;

  return (
    <div className="flex flex-col gap-2">
      {/* Mode bar */}
      <div className="flex items-center justify-between text-xs font-mono text-[#a1a1aa] px-1">
        <div className="flex items-center gap-1.5 bg-[#0a0a0a] border border-[#222222] p-0.5 rounded">
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`px-2 py-1 flex items-center gap-1 rounded text-[11px] ${
              viewMode === 'split' ? 'bg-[#222222] text-white' : 'hover:text-white'
            }`}
            title="Split-Screen Slider"
          >
            <SplitSquareVertical className="w-3 h-3" />
            <span>Split</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('side-by-side')}
            className={`px-2 py-1 flex items-center gap-1 rounded text-[11px] ${
              viewMode === 'side-by-side' ? 'bg-[#222222] text-white' : 'hover:text-white'
            }`}
            title="Side-by-Side Comparison"
          >
            <Columns className="w-3 h-3" />
            <span>Side-by-Side</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('toggle')}
            className={`px-2 py-1 flex items-center gap-1 rounded text-[11px] ${
              viewMode === 'toggle' ? 'bg-[#222222] text-white' : 'hover:text-white'
            }`}
            title="Toggle Quick Switch"
          >
            <Eye className="w-3 h-3" />
            <span>Toggle</span>
          </button>
        </div>

        {viewMode === 'toggle' && (
          <div className="flex gap-1 bg-[#0a0a0a] border border-[#222222] p-0.5 rounded">
            <button
              onClick={() => setToggleState('before')}
              className={`px-2 py-0.5 text-[10px] uppercase font-mono ${
                toggleState === 'before' ? 'bg-white text-black' : 'text-[#a1a1aa]'
              }`}
            >
              Original
            </button>
            <button
              onClick={() => setToggleState('after')}
              className={`px-2 py-0.5 text-[10px] uppercase font-mono ${
                toggleState === 'after' ? 'bg-white text-black' : 'text-[#a1a1aa]'
              }`}
            >
              Enhanced
            </button>
          </div>
        )}

        <div className="text-[11px]">
          {outputSrc ? (
            <span className="text-emerald-400">● Processed Output Loaded</span>
          ) : (
            <span className="text-[#71717a]">Live Parameter Simulation</span>
          )}
        </div>
      </div>

      {/* VIEWPORT: SPLIT-SCREEN SLIDER */}
      {viewMode === 'split' && (
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          className="relative w-full aspect-video bg-black overflow-hidden border border-[#222222] select-none cursor-ew-resize"
        >
          {/* Base Layer: Enhanced / Output Video */}
          <div className="absolute inset-0 w-full h-full">
            <video
              ref={outputVideoRef}
              src={activeOutputSrc}
              className="w-full h-full object-contain"
              style={{ filter: outputSrc ? 'none' : cssFilter }}
              playsInline
              muted
              onTimeUpdate={(e) => onTimeUpdate && onTimeUpdate(e.target.currentTime)}
              onClick={onPlayPause}
            />
            <div className="absolute bottom-3 right-3 px-2 py-0.5 bg-black/80 border border-[#333333] text-[10px] font-mono text-white pointer-events-none">
              AFTER {outputSrc ? '(RENDERED)' : '(PREVIEW)'}
            </div>
          </div>

          {/* Top Layer: Original Video (Clipped to Slider Position) */}
          <div
            className="absolute inset-0 w-full h-full overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
          >
            <video
              ref={origVideoRef}
              src={originalSrc}
              className="w-full h-full object-contain"
              playsInline
              muted
              onClick={onPlayPause}
            />
            <div className="absolute bottom-3 left-3 px-2 py-0.5 bg-black/80 border border-[#333333] text-[10px] font-mono text-[#a1a1aa] pointer-events-none">
              BEFORE (ORIGINAL)
            </div>
          </div>

          {/* Vertical Divider Line and Handle */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white pointer-events-none z-10 shadow-[0_0_8px_rgba(0,0,0,0.8)]"
            style={{ left: `${sliderPos}%` }}
          >
            <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-black border border-white flex items-center justify-center shadow-lg">
              <div className="flex gap-0.5">
                <span className="w-0.5 h-3 bg-white"></span>
                <span className="w-0.5 h-3 bg-white"></span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEWPORT: SIDE-BY-SIDE */}
      {viewMode === 'side-by-side' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div className="relative aspect-video bg-black border border-[#222222] overflow-hidden">
            <video
              ref={origVideoRef}
              src={originalSrc}
              className="w-full h-full object-contain"
              playsInline
              muted
              onClick={onPlayPause}
            />
            <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/80 border border-[#333333] text-[10px] font-mono text-[#a1a1aa]">
              BEFORE (ORIGINAL)
            </div>
          </div>
          <div className="relative aspect-video bg-black border border-[#222222] overflow-hidden">
            <video
              ref={outputVideoRef}
              src={activeOutputSrc}
              className="w-full h-full object-contain"
              style={{ filter: outputSrc ? 'none' : cssFilter }}
              playsInline
              muted
              onClick={onPlayPause}
            />
            <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-black/80 border border-[#333333] text-[10px] font-mono text-white">
              AFTER {outputSrc ? '(RENDERED)' : '(PREVIEW)'}
            </div>
          </div>
        </div>
      )}

      {/* VIEWPORT: TOGGLE SWITCH */}
      {viewMode === 'toggle' && (
        <div className="relative aspect-video bg-black border border-[#222222] overflow-hidden">
          {toggleState === 'before' ? (
            <video
              ref={origVideoRef}
              src={originalSrc}
              className="w-full h-full object-contain"
              playsInline
              muted
              onClick={onPlayPause}
            />
          ) : (
            <video
              ref={outputVideoRef}
              src={activeOutputSrc}
              className="w-full h-full object-contain"
              style={{ filter: outputSrc ? 'none' : cssFilter }}
              playsInline
              muted
              onClick={onPlayPause}
            />
          )}
          <div className="absolute bottom-3 left-3 px-2 py-0.5 bg-black/80 border border-[#333333] text-[10px] font-mono text-white">
            VIEWING: {toggleState === 'before' ? 'BEFORE (ORIGINAL)' : 'AFTER (ENHANCED)'}
          </div>
        </div>
      )}
    </div>
  );
};

export default CompareSlider;
