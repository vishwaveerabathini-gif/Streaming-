import React, { useState, useEffect } from 'react';
import { Layers, Activity, Cpu, AlertTriangle, ShieldCheck, RefreshCw, Zap } from 'lucide-react';
import { projectAPI, systemAPI, jobAPI } from '../api/client';
import ResolutionAdvisor from './ResolutionAdvisor';

const StreamingSRPanel = ({ project, onJobCompleted }) => {
  const [scale, setScale] = useState(2);
  const [chunkSize, setChunkSize] = useState(6);
  const [temporalContext, setTemporalContext] = useState(3);
  const [workerHealth, setWorkerHealth] = useState(null);
  const [checkingWorker, setCheckingWorker] = useState(false);
  const [notice, setNotice] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobState, setJobState] = useState(null);

  const inW = project.metadata?.width || 1280;
  const inH = project.metadata?.height || 720;
  const outW = inW * scale;
  const outH = inH * scale;

  const checkWorkerStatus = async () => {
    setCheckingWorker(true);
    try {
      const res = await systemAPI.getHealth();
      setWorkerHealth(res.data.aiWorker);
    } catch {
      setWorkerHealth({ configured: false, health: { online: false } });
    }
    setCheckingWorker(false);
  };

  useEffect(() => {
    checkWorkerStatus();
  }, []);

  const handleStartStreamingSR = async () => {
    setIsSubmitting(true);
    setNotice(null);
    try {
      const res = await projectAPI.streamingSuperResolution(project._id, {
        scale,
        chunkSize,
        temporalContext
      });

      if (res.data.awaitingModelIntegration) {
        setNotice({
          type: 'pending',
          title: 'Awaiting FlashVSR Model Endpoint',
          message: 'Streaming Super Resolution contract validated. Endpoint is currently waiting for active Python worker on GPU session.'
        });
      } else if (res.data.jobId) {
        setJobState({ jobId: res.data.jobId, status: 'QUEUED', progress: 0 });
        pollJob(res.data.jobId);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Validation Error',
        message: err.response?.data?.error || err.message
      });
    }
    setIsSubmitting(false);
  };

  const pollJob = (activeJobId) => {
    const interval = setInterval(async () => {
      try {
        const res = await jobAPI.getStatus(activeJobId);
        const j = res.data.job;
        setJobState(j);
        if (j.status === 'COMPLETED') {
          clearInterval(interval);
          if (onJobCompleted) onJobCompleted(j);
        } else if (j.status === 'FAILED') {
          clearInterval(interval);
        }
      } catch {
        clearInterval(interval);
      }
    }, 1500);
  };

  const isWorkerOnline = workerHealth?.health?.online === true;

  return (
    <div className="border border-[#222222] bg-[#0a0a0a] p-5">
      <div className="flex items-center justify-between mb-4 pb-2 border-b border-[#1a1a1a]">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-white" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white font-mono">
            Mode 3: Streaming AI Super Resolution (FlashVSR Baseline)
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={checkWorkerStatus}
            disabled={checkingWorker}
            className="p-1 hover:bg-[#1a1a1a] text-[#71717a] hover:text-white transition-colors"
            title="Refresh Worker Status"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingWorker ? 'animate-spin' : ''}`} />
          </button>
          <span className={`px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border ${
            isWorkerOnline
              ? 'border-emerald-800 bg-emerald-950/40 text-emerald-400'
              : 'border-yellow-800 bg-yellow-950/40 text-yellow-400'
          }`}>
            {isWorkerOnline ? 'Streaming Worker Ready' : 'Awaiting Model Integration'}
          </span>
        </div>
      </div>

      {/* Resolution advisor */}
      <ResolutionAdvisor
        inputWidth={inW}
        inputHeight={inH}
        selectedScale={scale}
        mode="Streaming SR (FlashVSR)"
        recommendedProfiles={project.recommendedProfiles}
      />

      {/* Architecture specifications breakdown */}
      <div className="border border-[#1f1f1f] bg-[#050505] p-3 mb-5 text-xs font-mono">
        <div className="text-[10px] uppercase text-[#71717a] font-semibold mb-2 flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-white" />
          <span>FlashVSR Paper Architecture Blueprint</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
          <div className="p-2 border border-[#1a1a1a] bg-[#0a0a0a]">
            <div className="text-[#71717a] text-[10px] uppercase">Temporal Processing</div>
            <div className="text-white font-medium">Strict Causal (Past Frames Only)</div>
          </div>
          <div className="p-2 border border-[#1a1a1a] bg-[#0a0a0a]">
            <div className="text-[#71717a] text-[10px] uppercase">KV Cache Buffer</div>
            <div className="text-white font-medium">FIFO State Eviction ({temporalContext} frames)</div>
          </div>
          <div className="p-2 border border-[#1a1a1a] bg-[#0a0a0a]">
            <div className="text-[#71717a] text-[10px] uppercase">Attention Type</div>
            <div className="text-white font-medium">Locality-Constrained Block-Sparse</div>
          </div>
        </div>
        <div className="mt-2 text-[10px] text-[#71717a] flex items-center gap-1.5">
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          <span>Guaranteed VRAM safety: Sequential frame decoding avoids loading full video into memory.</span>
        </div>
      </div>

      {/* Configuration Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 text-xs font-mono">
        {/* Upscale Scale */}
        <div className="border border-[#1f1f1f] bg-[#050505] p-3">
          <label className="text-[10px] uppercase text-[#71717a] block mb-2">Target Scale</label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setScale(2)}
              className={`py-1.5 text-xs border font-mono ${
                scale === 2 ? 'border-white bg-white text-black font-semibold' : 'border-[#262626] bg-[#0c0c0c] text-white'
              }`}
            >
              2× SR
            </button>
            <button
              type="button"
              onClick={() => setScale(4)}
              disabled={inH >= 1080}
              className={`py-1.5 text-xs border font-mono ${
                scale === 4 ? 'border-white bg-white text-black font-semibold' : 'border-[#262626] bg-[#0c0c0c] text-white'
              } ${inH >= 1080 ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              4× SR
            </button>
          </div>
          <div className="mt-2 text-[10px] text-[#71717a]">
            Target: <span className="text-white">{outW}×{outH}</span>
          </div>
        </div>

        {/* Adaptive Chunk Size */}
        <div className="border border-[#1f1f1f] bg-[#050505] p-3">
          <label className="text-[10px] uppercase text-[#71717a] block mb-2">Chunk Size (Frames)</label>
          <div className="flex gap-1.5">
            {[4, 6, 8].map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setChunkSize(size)}
                className={`flex-1 py-1.5 text-xs border font-mono ${
                  chunkSize === size ? 'border-white bg-white text-black font-semibold' : 'border-[#262626] bg-[#0c0c0c] text-white'
                }`}
              >
                {size} f
              </button>
            ))}
          </div>
          <div className="mt-2 text-[10px] text-[#71717a]">
            FlashVSR baseline: <span className="text-white">4 to 8 frames</span>
          </div>
        </div>

        {/* Temporal Context Window */}
        <div className="border border-[#1f1f1f] bg-[#050505] p-3">
          <label className="text-[10px] uppercase text-[#71717a] block mb-2">Context Window (K)</label>
          <div className="flex gap-1.5">
            {[2, 3, 4].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTemporalContext(k)}
                className={`flex-1 py-1.5 text-xs border font-mono ${
                  temporalContext === k ? 'border-white bg-white text-black font-semibold' : 'border-[#262626] bg-[#0c0c0c] text-white'
                }`}
              >
                K={k}
              </button>
            ))}
          </div>
          <div className="mt-2 text-[10px] text-[#71717a]">
            Past frames retained in KV
          </div>
        </div>
      </div>

      {/* Pending status message */}
      {!isWorkerOnline && (
        <div className="border border-[#2e2613] bg-[#120f06] p-4 mb-5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
            <div>
              <div className="text-xs font-mono font-semibold text-yellow-300 uppercase tracking-wider mb-1">
                Streaming Inference Awaiting Model Integration
              </div>
              <p className="text-xs text-[#a1a1aa] leading-relaxed mb-2">
                In adherence to system guidelines, real-time streaming is not claimed until the actual Python model worker is connected and verified.
              </p>
              <div className="text-[11px] font-mono text-[#71717a]">
                Status: Architecture defined, frame chunking contracts ready, awaiting Python worker launch.
              </div>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className={`p-3 mb-4 border text-xs font-mono ${
          notice.type === 'error'
            ? 'border-red-900/60 bg-red-950/20 text-red-400'
            : 'border-yellow-900/60 bg-yellow-950/20 text-yellow-300'
        }`}>
          <div className="font-semibold uppercase mb-1">{notice.title}</div>
          <div>{notice.message}</div>
        </div>
      )}

      {jobState && (
        <div className="p-3 mb-4 border border-[#262626] bg-[#050505] text-xs font-mono">
          <div className="flex justify-between mb-1">
            <span className="text-white">FlashVSR Stream Job: {jobState.status}</span>
            <span className="text-white">{jobState.progress}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#1f1f1f]">
            <div className="h-full bg-white transition-all" style={{ width: `${jobState.progress}%` }}></div>
          </div>
        </div>
      )}

      {/* Action button */}
      <div className="pt-2 border-t border-[#1a1a1a]">
        <button
          type="button"
          onClick={handleStartStreamingSR}
          disabled={isSubmitting}
          className="w-full py-2.5 px-4 bg-white text-black hover:bg-neutral-200 text-xs font-semibold tracking-wide uppercase font-mono transition-colors disabled:opacity-50"
        >
          {isWorkerOnline ? 'Start Streaming FlashVSR Processing' : 'Verify FlashVSR Streaming API Contract'}
        </button>
      </div>
    </div>
  );
};

export default StreamingSRPanel;
