import React, { useState } from 'react';
import { Sliders, RotateCcw, Download, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { projectAPI, jobAPI } from '../api/client';

const BasicEnhancePanel = ({
  projectId,
  adjustments,
  onChange,
  onReset,
  onJobCompleted,
  latestOutput
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [jobId, setJobId] = useState(null);
  const [jobStatus, setJobStatus] = useState(null);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState(null);

  const handleExport = async () => {
    setIsProcessing(true);
    setErrorMsg(null);
    setJobStatus('QUEUED');
    setProgress(0);

    try {
      const res = await projectAPI.basicEnhance(projectId, adjustments);
      const activeJobId = res.data.jobId;
      setJobId(activeJobId);

      // Start polling
      pollJob(activeJobId);
    } catch (err) {
      setIsProcessing(false);
      setJobStatus('FAILED');
      setErrorMsg(err.response?.data?.error || err.message);
    }
  };

  const pollJob = (activeJobId) => {
    const interval = setInterval(async () => {
      try {
        const res = await jobAPI.getStatus(activeJobId);
        const job = res.data.job;

        setJobStatus(job.status);
        setProgress(job.progress || 0);

        if (job.status === 'COMPLETED') {
          clearInterval(interval);
          setIsProcessing(false);
          if (onJobCompleted) {
            onJobCompleted(job);
          }
        } else if (job.status === 'FAILED') {
          clearInterval(interval);
          setIsProcessing(false);
          setErrorMsg(job.errorMessage || 'Export failed during FFmpeg processing.');
        }
      } catch (pollErr) {
        clearInterval(interval);
        setIsProcessing(false);
        setErrorMsg('Failed to poll job status: ' + pollErr.message);
      }
    }, 1000);
  };

  const downloadUrl = jobId ? jobAPI.getResultUrl(jobId) : (
    latestOutput?.fileName ? `/api/media/output/${latestOutput.fileName}` : null
  );

  return (
    <div className="border border-[#222222] bg-[#0a0a0a] p-5">
      <div className="flex items-center justify-between mb-4 pb-2 border-b border-[#1a1a1a]">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-white" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white font-mono">
            Mode 1: Basic Video Enhancement
          </h3>
        </div>
        <button
          type="button"
          onClick={onReset}
          disabled={isProcessing}
          className="inline-flex items-center gap-1.5 text-xs font-mono text-[#a1a1aa] hover:text-white px-2 py-1 rounded border border-[#222222] hover:bg-[#141414] transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      <p className="text-xs text-[#a1a1aa] mb-5 leading-relaxed font-sans">
        Real pixel-level filtering executed via hardware-accelerated FFmpeg pipeline.
        Adjustments are simulated live in preview and rendered precisely to pixels upon export. Original audio and video sync preserved.
      </p>

      {/* Adjustments Controls */}
      <div className="space-y-4 mb-6">
        {/* Brightness */}
        <div>
          <div className="flex justify-between text-xs font-mono mb-1.5">
            <span className="text-[#a1a1aa]">Brightness</span>
            <span className="text-white font-medium">{Math.round(adjustments.brightness * 100)}%</span>
          </div>
          <input
            type="range"
            min="-1.0"
            max="1.0"
            step="0.05"
            value={adjustments.brightness}
            onChange={(e) => onChange('brightness', parseFloat(e.target.value))}
            disabled={isProcessing}
            className="w-full"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#52525b] mt-0.5">
            <span>-100% (Dark)</span>
            <span>0% (Default)</span>
            <span>+100% (Bright)</span>
          </div>
        </div>

        {/* Contrast */}
        <div>
          <div className="flex justify-between text-xs font-mono mb-1.5">
            <span className="text-[#a1a1aa]">Contrast</span>
            <span className="text-white font-medium">{adjustments.contrast.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.2"
            max="2.0"
            step="0.05"
            value={adjustments.contrast}
            onChange={(e) => onChange('contrast', parseFloat(e.target.value))}
            disabled={isProcessing}
            className="w-full"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#52525b] mt-0.5">
            <span>0.2x</span>
            <span>1.0x (Default)</span>
            <span>2.0x</span>
          </div>
        </div>

        {/* Sharpness */}
        <div>
          <div className="flex justify-between text-xs font-mono mb-1.5">
            <span className="text-[#a1a1aa]">Sharpness</span>
            <span className="text-white font-medium">{adjustments.sharpness.toFixed(1)} / 10</span>
          </div>
          <input
            type="range"
            min="0.0"
            max="10.0"
            step="0.5"
            value={adjustments.sharpness}
            onChange={(e) => onChange('sharpness', parseFloat(e.target.value))}
            disabled={isProcessing}
            className="w-full"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#52525b] mt-0.5">
            <span>0 (Off)</span>
            <span>5.0 (Crisp)</span>
            <span>10.0 (High)</span>
          </div>
        </div>

        {/* Saturation */}
        <div>
          <div className="flex justify-between text-xs font-mono mb-1.5">
            <span className="text-[#a1a1aa]">Saturation</span>
            <span className="text-white font-medium">{adjustments.saturation.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.0"
            max="2.5"
            step="0.05"
            value={adjustments.saturation}
            onChange={(e) => onChange('saturation', parseFloat(e.target.value))}
            disabled={isProcessing}
            className="w-full"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#52525b] mt-0.5">
            <span>0.0 (B&W)</span>
            <span>1.0x (Original)</span>
            <span>2.5x (Vivid)</span>
          </div>
        </div>
      </div>

      {/* Progress / Status display */}
      {isProcessing && (
        <div className="p-3 mb-4 border border-[#2a2a2a] bg-[#050505]">
          <div className="flex items-center justify-between text-xs font-mono mb-2">
            <span className="flex items-center gap-2 text-white">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>FFmpeg Pixel Rendering ({jobStatus})...</span>
            </span>
            <span className="text-white font-medium">{progress}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#1f1f1f] rounded-full overflow-hidden">
            <div
              className="h-full bg-white transition-all duration-300"
              style={{ width: `${progress}%` }}
            ></div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 mb-4 border border-red-900/60 bg-red-950/20 text-red-400 text-xs font-mono flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {jobStatus === 'COMPLETED' && (
        <div className="p-3 mb-4 border border-emerald-900/60 bg-emerald-950/20 text-emerald-400 text-xs font-mono flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>Enhanced Video Rendered Successfully.</span>
          </span>
          {downloadUrl && (
            <a
              href={downloadUrl}
              download="enhanced_video.mp4"
              className="inline-flex items-center gap-1.5 text-xs bg-white text-black px-2.5 py-1 font-semibold hover:bg-neutral-200 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
          )}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#1a1a1a]">
        <button
          type="button"
          onClick={handleExport}
          disabled={isProcessing}
          className="flex-1 py-2 px-4 bg-white text-black hover:bg-neutral-200 text-xs font-semibold tracking-wide uppercase font-mono transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Rendering Frame Adjustments...</span>
            </>
          ) : (
            <span>Export Enhanced Video</span>
          )}
        </button>

        {downloadUrl && !isProcessing && (
          <a
            href={downloadUrl}
            download="enhanced_video.mp4"
            className="py-2 px-4 border border-[#333333] hover:border-white text-white text-xs font-semibold tracking-wide uppercase font-mono transition-colors flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Download</span>
          </a>
        )}
      </div>
    </div>
  );
};

export default BasicEnhancePanel;
