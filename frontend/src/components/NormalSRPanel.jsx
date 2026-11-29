import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Sparkles, RefreshCw, Download, Bookmark, CheckCircle2, History } from 'lucide-react';
import { projectAPI, jobAPI } from '../api/client';
import ResolutionAdvisor from './ResolutionAdvisor';

const FASTAPI_BASE = 'http://127.0.0.1:8000';
const MAX_DIMENSION_PX = 1440;
const BASE_SCALES = [1.1, 1.2, 1.25, 1.35, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5, 4];
const SAVED_VIDEOS_KEY = 'lightweight_vsr_saved_videos_v1';

const toEven = (n) => {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded + 1;
};

const loadSavedVideos = () => {
  try {
    const raw = localStorage.getItem(SAVED_VIDEOS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
};

const NormalSRPanel = ({ project, onJobCompleted }) => {
  const inW = project?.metadata?.width || 1280;
  const inH = project?.metadata?.height || 720;

  const availableScales = useMemo(() => {
    const maxScaleByW = MAX_DIMENSION_PX / inW;
    const maxScaleByH = MAX_DIMENSION_PX / inH;
    const maxAllowed = Math.max(1.02, Math.min(maxScaleByW, maxScaleByH, 4));

    const fitsLimit = (s) => {
      const w = toEven(inW * s);
      const h = toEven(inH * s);
      return s <= maxAllowed + 1e-6 && w <= MAX_DIMENSION_PX && h <= MAX_DIMENSION_PX;
    };

    const scaleSet = new Map();

    for (const s of BASE_SCALES) {
      if (fitsLimit(s)) {
        const roundedScale = Number(s.toFixed(2));
        scaleSet.set(roundedScale, roundedScale);
      }
    }

    const stepsCount = 5;
    const startStep = Math.min(1.05, maxAllowed);
    if (maxAllowed > startStep) {
      for (let i = 0; i <= stepsCount; i += 1) {
        const ratio = i / stepsCount;
        const candidate = startStep + (maxAllowed - startStep) * ratio;
        if (fitsLimit(candidate)) {
          const roundedScale = Number(candidate.toFixed(2));
          scaleSet.set(roundedScale, roundedScale);
        }
      }
    }

    const exactMax = Number(maxAllowed.toFixed(2));
    if (exactMax > 1 && fitsLimit(exactMax)) {
      scaleSet.set(exactMax, exactMax);
    }

    const sortedScales = Array.from(scaleSet.values()).sort((a, b) => a - b);
    const uniqueByDimensions = [];
    const seenDims = new Set();

    for (const s of sortedScales) {
      const w = toEven(inW * s);
      const h = toEven(inH * s);
      const key = `${w}x${h}`;
      if (!seenDims.has(key) && w <= MAX_DIMENSION_PX && h <= MAX_DIMENSION_PX) {
        seenDims.add(key);
        uniqueByDimensions.push({ scale: s, width: w, height: h });
      }
    }

    if (uniqueByDimensions.length === 0) {
      return [{ scale: 1.05, width: toEven(inW * 1.05), height: toEven(inH * 1.05) }];
    }

    return uniqueByDimensions;
  }, [inW, inH]);

  const maxScaleOption = availableScales[availableScales.length - 1];

  const [scale, setScale] = useState(() => {
    const midIndex = Math.floor(availableScales.length / 2);
    return availableScales[midIndex]?.scale ?? availableScales[0].scale;
  });

  useEffect(() => {
    const stillValid = availableScales.some((opt) => opt.scale === scale);
    if (!stillValid) {
      const midIndex = Math.floor(availableScales.length / 2);
      setScale(availableScales[midIndex]?.scale ?? availableScales[0].scale);
    }
  }, [availableScales, scale]);

  const [mode, setMode] = useState('fast');
  const [model, setModel] = useState('FlashVSR-Compact-2x');
  const [fastapiOnline, setFastapiOnline] = useState(false);
  const [checkingWorker, setCheckingWorker] = useState(false);
  const [jobState, setJobState] = useState(null);
  const [completedOutput, setCompletedOutput] = useState(null);
  const [actionFeedback, setActionFeedback] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [savedVideos, setSavedVideos] = useState(() => loadSavedVideos());

  const pollTimerRef = useRef(null);

  const clearPollTimer = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearPollTimer();
  }, []);

  const selectedOption =
    availableScales.find((opt) => opt.scale === scale) || availableScales[0];
  const outW = selectedOption.width;
  const outH = selectedOption.height;

  const checkFastapiStatus = async () => {
    setCheckingWorker(true);
    try {
      const res = await fetch(`${FASTAPI_BASE}/docs`);
      setFastapiOnline(res.ok);
    } catch {
      setFastapiOnline(false);
    }
    setCheckingWorker(false);
  };

  useEffect(() => {
    checkFastapiStatus();
  }, []);

  const triggerBrowserDownload = (url, fileName) => {
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName || 'enhanced_video.mp4';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const persistVideoToWebsite = (outputItem) => {
    setSavedVideos((prev) => {
      const filtered = prev.filter((item) => item.id !== outputItem.id);
      const next = [outputItem, ...filtered].slice(0, 10);
      try {
        localStorage.setItem(SAVED_VIDEOS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const handleDownloadOnly = () => {
    if (!completedOutput) return;
    triggerBrowserDownload(completedOutput.downloadUrl, completedOutput.outputFileName);
    setActionFeedback('Downloaded to device.');
  };

  const handleDownloadAndSave = () => {
    if (!completedOutput) return;
    persistVideoToWebsite(completedOutput);
    triggerBrowserDownload(completedOutput.downloadUrl, completedOutput.outputFileName);
    setActionFeedback('Downloaded to device & saved in website.');
  };

  const handleSaveOnly = () => {
    if (!completedOutput) return;
    persistVideoToWebsite(completedOutput);
    setActionFeedback('Saved in website only.');
  };

  const markJobComplete = (activeJobId, jobObj) => {
    clearPollTimer();
    setIsSubmitting(false);

    const finalRes =
      jobObj?.result?.outputResolution ||
      jobObj?.outputResolution ||
      `${outW}x${outH}`;
    const outputFile =
      jobObj?.outputFileName ||
      jobObj?.result?.outputFileName ||
      `normal_sr_${activeJobId}.mp4`;
    const downloadUrl = `/api/media/output/${outputFile}`;

    setCompletedOutput({
      id: `${activeJobId}-${Date.now()}`,
      jobId: activeJobId,
      projectId: project?._id || '',
      projectName: project?.name || project?.originalFileName || 'Enhanced Video',
      outputFileName: outputFile,
      downloadUrl,
      mode,
      model,
      scale,
      resolution: finalRes,
      savedAt: new Date().toLocaleTimeString(),
    });
    setActionFeedback('');

    if (onJobCompleted) {
      try {
        onJobCompleted(jobObj);
      } catch {
        // Keep panel working even if parent callback fails
      }
    }
  };

  const pollNodeJob = (activeJobId) => {
    clearPollTimer();
    pollTimerRef.current = setInterval(async () => {
      try {
        const res = await jobAPI.getStatus(activeJobId);
        const j = res.data?.job || res.data;
        if (!j) return;

        const statusVal = String(j.status || '').toUpperCase();
        const progressVal =
          typeof j.progress === 'number'
            ? j.progress
            : statusVal === 'COMPLETED'
            ? 100
            : 25;

        setJobState({ ...j, status: statusVal || 'PROCESSING', progress: progressVal });

        if (statusVal === 'COMPLETED') {
          markJobComplete(activeJobId, j);
        } else if (statusVal === 'FAILED') {
          clearPollTimer();
          setIsSubmitting(false);
          setNotice({
            type: 'error',
            title: 'Processing Failed',
            message: j.error || 'Video super resolution failed.',
          });
        }
      } catch (err) {
        clearPollTimer();
        setIsSubmitting(false);
        setNotice({
          type: 'error',
          title: 'Status Check Failed',
          message: err.response?.data?.error || err.message,
        });
      }
    }, 1200);
  };

  const handleStartSR = async () => {
    if (!project?._id) {
      setNotice({
        type: 'error',
        title: 'Missing Project',
        message: 'Project ID dorakaledhu. Project open chesi try cheyyi.',
      });
      return;
    }

    clearPollTimer();
    setIsSubmitting(true);
    setNotice(null);
    setCompletedOutput(null);
    setActionFeedback('');
    setJobState({ jobId: 'starting', status: 'QUEUED', progress: 5 });

    try {
      const res = await projectAPI.superResolution(project._id, {
        scale,
        targetWidth: outW,
        targetHeight: outH,
        maxDimension: MAX_DIMENSION_PX,
        model,
        mode,
      });

      const returnedJobId = res.data?.jobId || res.data?.job?.id || res.data?.job?._id;
      const immediateJob = res.data?.job;

      if (immediateJob && String(immediateJob.status).toUpperCase() === 'COMPLETED') {
        setJobState({ ...immediateJob, status: 'COMPLETED', progress: 100 });
        markJobComplete(returnedJobId || 'job', immediateJob);
        return;
      }

      if (returnedJobId) {
        setJobState({ jobId: returnedJobId, status: 'QUEUED', progress: 15 });
        pollNodeJob(returnedJobId);
        return;
      }

      setIsSubmitting(false);
      setNotice({
        type: 'error',
        title: 'Job Start Failed',
        message: 'Job ID raledhu. :5000 backend response check cheyyi.',
      });
    } catch (err) {
      setIsSubmitting(false);
      setNotice({
        type: 'error',
        title: 'Super Resolution Error',
        message: err.response?.data?.error || err.message,
      });
    }
  };

  const isAlreadySaved = completedOutput
    ? savedVideos.some((v) => v.jobId === completedOutput.jobId)
    : false;

  return (
    <div className="border border-[#222222] bg-[#0a0a0a] p-5">
      <div className="flex items-center justify-between mb-4 pb-2 border-b border-[#1a1a1a]">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-white" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white font-mono">
            Mode 2: Video Super Resolution
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={checkFastapiStatus}
            disabled={checkingWorker}
            className="p-1 hover:bg-[#1a1a1a] text-[#71717a] hover:text-white transition-colors"
            title="Refresh Engine Status"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingWorker ? 'animate-spin' : ''}`} />
          </button>
          <span className="px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border border-emerald-800 bg-emerald-950/40 text-emerald-400">
            Engine Ready ({fastapiOnline ? ':5000 + :8000' : ':5000 Local'})
          </span>
        </div>
      </div>

      <ResolutionAdvisor
        inputWidth={inW}
        inputHeight={inH}
        selectedScale={scale}
        mode="Normal SR"
        recommendedProfiles={project?.recommendedProfiles}
      />

      <div className="border border-[#1f1f1f] bg-[#050505] p-3 mb-4 text-xs font-mono flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[10px] uppercase text-[#71717a] block">Input</span>
          <span className="text-white font-semibold">
            {inW} × {inH} (1×)
          </span>
        </div>
        <div>
          <span className="text-[10px] uppercase text-[#71717a] block">Dynamic Options</span>
          <span className="text-emerald-400 font-semibold">
            {availableScales.length} modes ({availableScales.map((s) => `${s.scale}×`).join(', ')})
          </span>
        </div>
        <div>
          <span className="text-[10px] uppercase text-[#71717a] block">
            Max Limit ({MAX_DIMENSION_PX}px)
          </span>
          <span className="text-white font-semibold">
            {maxScaleOption.scale}× ({maxScaleOption.width} × {maxScaleOption.height})
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 text-xs font-mono">
        <div className="border border-[#1f1f1f] bg-[#050505] p-3">
          <label className="text-[10px] uppercase text-[#71717a] block mb-2">
            Dynamic Scaling Options (Max {MAX_DIMENSION_PX}px)
          </label>
          <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
            {availableScales.map((opt) => (
              <button
                key={`${opt.scale}-${opt.width}x${opt.height}`}
                type="button"
                onClick={() => setScale(opt.scale)}
                className={`py-2 px-2 text-xs border font-mono transition-colors ${
                  scale === opt.scale
                    ? 'border-white bg-white text-black font-semibold'
                    : 'border-[#262626] bg-[#0c0c0c] text-white hover:border-[#404040]'
                }`}
              >
                {opt.scale}× ({opt.width}×{opt.height})
              </button>
            ))}
          </div>
          <div className="mt-2 text-[10px] text-[#71717a]">
            Selected Output:{' '}
            <span className="text-white font-medium">
              {outW} × {outH}
            </span>
          </div>
        </div>

        <div className="border border-[#1f1f1f] bg-[#050505] p-3 space-y-3">
          <div>
            <label className="text-[10px] uppercase text-[#71717a] block mb-2">
              Model Architecture
            </label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full bg-[#0c0c0c] border border-[#262626] text-white p-2 text-xs focus:outline-none focus:border-white"
            >
              <option value="FlashVSR-Compact-2x">FlashVSR-Compact-2x (Fast / Memory Safe)</option>
              <option value="RealESRGAN-Video-Compact">RealESRGAN-Video-Compact (Sharper Edges)</option>
              <option value="FlashVSR-Full">FlashVSR-Full (High Detail)</option>
            </select>
          </div>

          <div>
            <label className="text-[10px] uppercase text-[#71717a] block mb-2">
              Processing Profile
            </label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="w-full bg-[#0c0c0c] border border-[#262626] text-white p-2 text-xs focus:outline-none focus:border-white"
            >
              <option value="fast">fast — Fast Streaming (Low Latency)</option>
              <option value="hq">hq — High Quality (Edge-Preserving)</option>
            </select>
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3 mb-4 border border-red-900/60 bg-red-950/20 text-red-400 text-xs font-mono">
          <div className="font-semibold uppercase mb-1">{notice.title}</div>
          <div>{notice.message}</div>
        </div>
      )}

      {jobState && (
        <div className="p-3 mb-4 border border-[#262626] bg-[#050505] text-xs font-mono">
          <div className="flex justify-between mb-1">
            <span className="text-white">Status: {jobState.status}</span>
            <span className="text-white">{jobState.progress}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#1f1f1f]">
            <div
              className="h-full bg-white transition-all"
              style={{ width: `${jobState.progress}%` }}
            />
          </div>
        </div>
      )}

      {completedOutput && (
        <div className="p-4 mb-4 border border-emerald-900/60 bg-emerald-950/15 text-xs font-mono space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1.5 text-emerald-400 font-semibold uppercase">
              <CheckCircle2 className="w-4 h-4" />
              Enhancement Complete ({completedOutput.resolution})
            </div>
            {isAlreadySaved && (
              <span className="px-2 py-0.5 text-[10px] border border-emerald-700 bg-emerald-950/50 text-emerald-300">
                Saved in Website
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleDownloadOnly}
              className="flex items-center justify-center gap-1.5 py-2 px-3 bg-white text-black hover:bg-neutral-200 font-semibold uppercase transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>

            <button
              type="button"
              onClick={handleDownloadAndSave}
              className="flex items-center justify-center gap-1.5 py-2 px-3 bg-emerald-500 text-black hover:bg-emerald-400 font-semibold uppercase transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download & Save
            </button>

            <button
              type="button"
              onClick={handleSaveOnly}
              className="flex items-center justify-center gap-1.5 py-2 px-3 bg-[#141414] border border-[#3a3a3a] text-white hover:border-white font-semibold uppercase transition-colors"
            >
              <Bookmark className="w-3.5 h-3.5" />
              Save Only
            </button>
          </div>

          {actionFeedback && (
            <div className="text-[11px] text-emerald-300">{actionFeedback}</div>
          )}
        </div>
      )}

      <div className="pt-2 border-t border-[#1a1a1a]">
        <button
          type="button"
          onClick={handleStartSR}
          disabled={isSubmitting}
          className="w-full py-2.5 px-4 bg-white text-black hover:bg-neutral-200 text-xs font-semibold tracking-wide uppercase font-mono transition-colors disabled:opacity-50"
        >
          {isSubmitting ? 'Processing Super Resolution...' : 'Execute Super Resolution'}
        </button>
      </div>

      {savedVideos.length > 0 && (
        <div className="mt-5 pt-4 border-t border-[#1a1a1a] text-xs font-mono">
          <div className="flex items-center gap-1.5 text-[11px] uppercase text-[#a1a1aa] mb-2">
            <History className="w-3.5 h-3.5" />
            Saved Videos in Website ({savedVideos.length} / 10)
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {savedVideos.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 border border-[#1a1a1a] bg-[#050505] px-2.5 py-1.5 text-[11px]"
              >
                <div className="truncate">
                  <span className="text-white font-medium">{item.projectName}</span>{' '}
                  <span className="text-[#71717a]">
                    [{item.mode} • {item.scale}× • {item.resolution} • {item.savedAt}]
                  </span>
                </div>
                <a
                  href={item.downloadUrl}
                  download={item.outputFileName}
                  className="text-emerald-400 hover:underline shrink-0"
                >
                  Download
                </a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default NormalSRPanel;