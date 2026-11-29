import React from 'react';
import { Film, Cpu, HardDrive, Clock, CheckCircle } from 'lucide-react';

const MetadataDisplay = ({ metadata, originalFileName, fileSize }) => {
  if (!metadata) return null;

  const formatBytes = (bytes) => {
    if (!bytes) return '--';
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(2)} MB`;
  };

  const items = [
    { label: 'Resolution', value: `${metadata.width} × ${metadata.height} (${metadata.resolutionLabel || 'HD'})` },
    { label: 'Frame Rate', value: `${metadata.fps || 30} FPS` },
    { label: 'Duration', value: `${(metadata.duration || 0).toFixed(2)}s / 30.0s max` },
    { label: 'Video Codec', value: metadata.codec || 'H.264' },
    { label: 'Audio Codec', value: metadata.audioCodec || 'AAC' },
    { label: 'Bitrate', value: metadata.bitrate ? `${Math.round(metadata.bitrate / 1000)} kbps` : 'Variable' },
    { label: 'File Size', value: formatBytes(fileSize || metadata.fileSize) },
    { label: 'Duration Check', value: metadata.duration <= 30 ? 'Passed (≤30s)' : 'Exceeded', valid: metadata.duration <= 30 },
  ];

  return (
    <div className="border border-[#222222] bg-[#0a0a0a] p-4">
      <div className="flex items-center justify-between mb-3 border-b border-[#1a1a1a] pb-2">
        <div className="text-xs font-mono uppercase tracking-wider text-white flex items-center gap-2">
          <Film className="w-3.5 h-3.5 text-[#a1a1aa]" />
          <span>Stream Metadata</span>
        </div>
        <span className="text-[11px] font-mono text-[#71717a] truncate max-w-[200px]" title={originalFileName}>
          {originalFileName}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
        {items.map((item, idx) => (
          <div key={idx} className="p-2 border border-[#1a1a1a] bg-[#050505]">
            <div className="text-[10px] text-[#71717a] uppercase mb-0.5">{item.label}</div>
            <div className={`text-xs ${item.valid === false ? 'text-red-400 font-bold' : 'text-[#e4e4e7]'}`}>
              {item.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default MetadataDisplay;
