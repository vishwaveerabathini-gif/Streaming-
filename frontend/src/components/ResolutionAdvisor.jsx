import React from 'react';
import { AlertCircle, CheckCircle, Info } from 'lucide-react';

const ResolutionAdvisor = ({
  inputWidth = 1280,
  inputHeight = 720,
  selectedScale = 2,
  mode = 'NORMAL_SR',
  recommendedProfiles = []
}) => {
  const targetWidth = Math.round(inputWidth * selectedScale);
  const targetHeight = Math.round(inputHeight * selectedScale);
  const targetPixels = targetWidth * targetHeight;
  const maxSafePixels = 2560 * 1440; // 1440p ceiling

  const isExceeded = targetPixels > maxSafePixels;
  const isHighInput = inputHeight >= 1080 && selectedScale > 2;

  let adviceStatus = 'supported';
  let message = `Target: ${targetWidth}×${targetHeight} (${targetHeight}p). Fits within platform GPU processing envelope.`;

  if (isExceeded) {
    adviceStatus = 'unsupported';
    message = `Target: ${targetWidth}×${targetHeight} exceeds 1440p ceiling. High risk of CUDA Out of Memory (OOM). Recommended: switch to 2x or 1.5x profile.`;
  } else if (isHighInput) {
    adviceStatus = 'warning';
    message = `Input is already 1080p. Upscaling beyond 2x requires cluster memory. 1440p target recommended.`;
  }

  return (
    <div className={`p-3 border text-xs font-mono mb-4 ${
      adviceStatus === 'unsupported'
        ? 'border-red-900/60 bg-red-950/20 text-red-300'
        : adviceStatus === 'warning'
        ? 'border-yellow-900/60 bg-yellow-950/20 text-yellow-300'
        : 'border-[#262626] bg-[#0d0d0d] text-[#d4d4d4]'
    }`}>
      <div className="flex items-start gap-2">
        {adviceStatus === 'unsupported' ? (
          <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
        ) : adviceStatus === 'warning' ? (
          <AlertCircle className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
        ) : (
          <CheckCircle className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
        )}
        <div className="flex-1">
          <div className="font-semibold uppercase tracking-wider text-[11px] mb-1">
            Resolution-Aware Resource Assessment ({mode})
          </div>
          <div>{message}</div>

          {/* Profile Quick Targets */}
          {recommendedProfiles && recommendedProfiles.length > 0 && (
            <div className="mt-2 pt-2 border-t border-[#1f1f1f] flex flex-wrap gap-1.5 items-center">
              <span className="text-[10px] text-[#71717a] uppercase">Sensible Profiles:</span>
              {recommendedProfiles.map((p, idx) => (
                <span
                  key={idx}
                  className={`px-1.5 py-0.5 text-[10px] border ${
                    p.recommended
                      ? 'border-white/40 bg-white/10 text-white font-medium'
                      : 'border-[#2a2a2a] bg-[#141414] text-[#a1a1aa]'
                  }`}
                >
                  {p.description}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ResolutionAdvisor;
