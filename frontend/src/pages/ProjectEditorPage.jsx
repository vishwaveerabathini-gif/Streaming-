import React, { useState, useEffect } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import Navbar from '../components/Navbar';
import CompareSlider from '../components/CompareSlider';
import MetadataDisplay from '../components/MetadataDisplay';
import BasicEnhancePanel from '../components/BasicEnhancePanel';
import NormalSRPanel from '../components/NormalSRPanel';
import LiveCameraStreamPanel from '../LiveCameraStreamPanel';
import { projectAPI } from '../api/client';
import {
  ArrowLeft,
  Sliders,
  Sparkles,
  Layers,
  Play,
  Pause,
  Loader2,
  AlertCircle,
  FileCheck,
  Download,
  Bookmark,
  Video,
  HardDrive,
  Info,
  FileVideo
} from 'lucide-react';

const BASIC_SAVED_KEY = 'vsr_saved_basic_outputs_v1';
const SR_SAVED_KEY = 'vsr_saved_sr_outputs_v1';

const formatFileSize = (bytes) => {
  if (bytes === undefined || bytes === null || !Number.isFinite(Number(bytes))) {
    return '--';
  }
  const size = Number(bytes);
  if (size === 0) return '0 Bytes';
  const units = ['Bytes', 'KB', 'MB', 'GB'];
  const index = Math.min(
    Math.floor(Math.log(size) / Math.log(1024)),
    units.length - 1
  );
  return `${(size / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
};

const formatDate = (date) => {
  if (!date) return '--';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '--';
  return parsed.toLocaleString();
};

const formatDuration = (seconds) => {
  if (seconds === undefined || seconds === null || !Number.isFinite(Number(seconds))) {
    return '--';
  }
  const value = Number(seconds);
  const minutes = Math.floor(value / 60);
  const remainingSeconds = Math.floor(value % 60);
  return `${minutes}:${String(remainingSeconds).padStart(2, '0')} (${value.toFixed(2)} sec)`;
};

const loadList = (storageKey) => {
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
};

const DetailItem = ({ label, value }) => (
  <div className="min-w-0">
    <p className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] mb-1">
      {label}
    </p>
    <p className="text-xs text-white font-mono break-words">
      {value === undefined || value === null || value === '' ? '--' : value}
    </p>
  </div>
);

const DetailGrid = ({ metadata = {}, fileSize, fileName, lockResolutionLabel }) => {
  const frameCount = metadata.frames;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-5">
      <DetailItem label="File Name" value={fileName} />

      <DetailItem
        label="File Size"
        value={formatFileSize(fileSize ?? metadata.fileSize)}
      />

      <DetailItem
        label="Resolution"
        value={
          lockResolutionLabel ||
          (metadata.width && metadata.height
            ? `${metadata.width} × ${metadata.height} (${metadata.resolutionLabel || 'Unknown'})`
            : metadata.resolutionLabel || '--')
        }
      />

      <DetailItem
        label="Duration"
        value={formatDuration(metadata.duration)}
      />

      <DetailItem
        label="FPS"
        value={metadata.fps ? `${metadata.fps} FPS` : '--'}
      />

      <DetailItem
        label="Frame Count"
        value={
          frameCount !== undefined && frameCount !== null
            ? `${Number(frameCount).toLocaleString()} ${
                metadata.frameCountEstimated ? '(Approx.)' : ''
              }`
            : '--'
        }
      />

      <DetailItem label="Video Codec" value={metadata.codec} />
      <DetailItem label="Audio Codec" value={metadata.audioCodec} />
      <DetailItem label="Format" value={metadata.formatName} />

      <DetailItem
        label="Bitrate"
        value={
          metadata.bitrate
            ? `${(Number(metadata.bitrate) / 1000000).toFixed(2)} Mbps`
            : '--'
        }
      />
    </div>
  );
};

const ProjectEditorPage = () => {
  const { id } = useParams();
  const location = useLocation();

  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Separate persisted outputs per mode so Enhancement and Resolution never mix
  const [basicOutput, setBasicOutput] = useState(null);
  const [srOutput, setSrOutput] = useState(null);

  const [savedBasicList, setSavedBasicList] = useState(() => loadList(BASIC_SAVED_KEY));
  const [savedSrList, setSavedSrList] = useState(() => loadList(SR_SAVED_KEY));
  const [saveNotice, setSaveNotice] = useState('');

  const [activeTab, setActiveTab] = useState(() => {
    const requestedTab = location.state?.initialTab;
    return ['BASIC', 'NORMAL_SR', 'STREAMING_SR'].includes(requestedTab)
      ? requestedTab
      : 'BASIC';
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [adjustments, setAdjustments] = useState({
    brightness: 0.0,
    contrast: 1.0,
    sharpness: 0.0,
    saturation: 1.0
  });

  const syncModeOutputs = (projectData) => {
    const latest = projectData?.latestOutput || null;
    if (!latest?.fileName) return;

    const modeName = String(latest.mode || '').toUpperCase();
    if (modeName === 'BASIC') {
      setBasicOutput(latest);
    } else if (modeName === 'NORMAL_SR') {
      setSrOutput(latest);
    }
  };

  const fetchProject = async () => {
    try {
      setLoading(true);
      const res = await projectAPI.get(id);
      const projectData = res.data.project;

      setProject(projectData);
      syncModeOutputs(projectData);

      if (projectData.metadata?.duration) {
        setDuration(projectData.metadata.duration);
      }

      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load project');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProject();
  }, [id]);

  useEffect(() => {
    const requestedTab = location.state?.initialTab;
    if (['BASIC', 'NORMAL_SR', 'STREAMING_SR'].includes(requestedTab)) {
      setActiveTab(requestedTab);
    }
  }, [location.state]);

  useEffect(() => {
    setSaveNotice('');
  }, [activeTab]);

  const handleAdjustmentChange = (key, val) => {
    setAdjustments((prev) => ({
      ...prev,
      [key]: val
    }));
  };

  const handleResetAdjustments = () => {
    setAdjustments({
      brightness: 0.0,
      contrast: 1.0,
      sharpness: 0.0,
      saturation: 1.0
    });
  };

  const handleJobCompleted = async () => {
    setSaveNotice('');
    try {
      const res = await projectAPI.get(id);
      const projectData = res.data.project;
      setProject(projectData);
      syncModeOutputs(projectData);
    } catch {
      fetchProject();
    }
  };

  const isBasicTab = activeTab === 'BASIC';
  const isNormalSrTab = activeTab === 'NORMAL_SR';
  const isStreamingTab = activeTab === 'STREAMING_SR';

  // Strictly isolated output per tab (no link between BASIC and NORMAL_SR)
  const activeModeOutput = isBasicTab
    ? basicOutput
    : isNormalSrTab
    ? srOutput
    : null;

  const activeOutputSrc = activeModeOutput?.fileName
    ? `/api/media/output/${activeModeOutput.fileName}`
    : null;

  const liveCssFilter = isBasicTab
    ? `brightness(${1 + adjustments.brightness}) contrast(${adjustments.contrast}) saturate(${adjustments.saturation})`
    : '';

  if (loading) {
    return (
      <div className="min-h-screen bg-black text-white flex flex-col">
        <Navbar />
        <div className="flex-1 flex flex-col items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-white mb-2" />
          <span className="text-xs font-mono text-[#71717a]">
            Loading project workspace...
          </span>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="min-h-screen bg-black text-white flex flex-col">
        <Navbar />
        <div className="flex-1 max-w-xl mx-auto px-4 py-16 text-center">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-3" />
          <h2 className="text-sm font-mono font-semibold uppercase text-white mb-2">
            Project Load Error
          </h2>
          <p className="text-xs text-[#a1a1aa] mb-6">
            {error || 'Project not found'}
          </p>
          <Link
            to="/"
            replace
            className="inline-flex items-center gap-2 px-4 py-2 bg-white text-black text-xs font-mono font-semibold uppercase"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Workspace</span>
          </Link>
        </div>
      </div>
    );
  }

  const originalVideoSrc = `/api/media/video/${project.storedFileName}`;
  const originalMetadata = project.metadata || {};
  const modeMetadata = activeModeOutput?.metadata || {};

  const originalResText =
    originalMetadata.width && originalMetadata.height
      ? `${originalMetadata.width} × ${originalMetadata.height}`
      : originalMetadata.resolutionLabel || '--';

  const outputResText = isNormalSrTab
    ? modeMetadata.width && modeMetadata.height
      ? `${modeMetadata.width} × ${modeMetadata.height}`
      : modeMetadata.resolutionLabel || '--'
    : `${originalResText} (Unchanged — Enhancement Only)`;

  const activeSavedList = isBasicTab ? savedBasicList : savedSrList;
  const activeStorageKey = isBasicTab ? BASIC_SAVED_KEY : SR_SAVED_KEY;
  const setActiveSavedList = isBasicTab ? setSavedBasicList : setSavedSrList;

  const isCurrentSaved =
    activeModeOutput?.fileName
      ? activeSavedList.some(
          (item) => item.id === `${project._id}-${activeTab}-${activeModeOutput.fileName}`
        )
      : false;

  const triggerDownload = () => {
    if (!activeOutputSrc) return;
    const link = document.createElement('a');
    link.href = activeOutputSrc;
    link.download = activeModeOutput?.fileName || 'output_video.mp4';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleOnlySave = () => {
    if (!activeOutputSrc || !activeModeOutput?.fileName) return;
    const entry = {
      id: `${project._id}-${activeTab}-${activeModeOutput.fileName}`,
      projectId: project._id,
      projectName: project.name,
      tabMode: activeTab,
      fileName: activeModeOutput.fileName,
      url: activeOutputSrc,
      resolution: outputResText,
      savedAt: new Date().toLocaleTimeString(),
    };

    setActiveSavedList((prev) => {
      const deduped = prev.filter((item) => item.id !== entry.id);
      const next = [entry, ...deduped].slice(0, 10);
      try {
        localStorage.setItem(activeStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });

    setSaveNotice('Saved in website only.');
  };

  const handleSaveAndDownload = () => {
    if (!activeOutputSrc || !activeModeOutput?.fileName) return;
    handleOnlySave();
    triggerDownload();
    setSaveNotice('Saved in website & downloaded.');
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      <Navbar />

      {/* Project Subheader */}
      <div className="border-b border-[#1f1f1f] bg-[#070707]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              replace
              className="p-1.5 border border-[#262626] hover:bg-[#141414] text-[#a1a1aa] hover:text-white transition-colors"
              title="Back to Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <div>
              <h1 className="text-sm font-mono font-semibold text-white tracking-wide truncate max-w-md">
                {project.name}
              </h1>

              <div className="text-[10px] font-mono text-[#71717a] flex items-center gap-2 flex-wrap">
                <span>{originalMetadata.resolutionLabel || '--'}</span>
                <span>•</span>
                <span>{originalMetadata.duration?.toFixed(1) ?? '--'}s</span>
                <span>•</span>
                <span>{originalMetadata.fps || '--'} FPS</span>
                <span>•</span>
                <span>{originalMetadata.codec || '--'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeModeOutput && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-mono border border-emerald-800 bg-emerald-950/40 text-emerald-400">
                <FileCheck className="w-3 h-3" />
                <span>{isBasicTab ? 'Enhancement Ready' : 'Resolution Ready'}</span>
              </span>
            )}

            <span className="px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border border-[#2a2a2a] bg-[#0f0f0f] text-[#a1a1aa]">
              {project.status}
            </span>
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Mode Navigation */}
        <div className="border border-[#222222] bg-[#0a0a0a] p-1 grid grid-cols-3 gap-1 mb-6">
          <button
            type="button"
            onClick={() => setActiveTab('BASIC')}
            className={`py-2 px-2 text-center text-xs font-mono transition-colors flex flex-col items-center gap-1 ${
              isBasicTab
                ? 'bg-white text-black font-semibold'
                : 'text-[#a1a1aa] hover:text-white hover:bg-[#141414]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>1. Basic</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('NORMAL_SR')}
            className={`py-2 px-2 text-center text-xs font-mono transition-colors flex flex-col items-center gap-1 ${
              isNormalSrTab
                ? 'bg-white text-black font-semibold'
                : 'text-[#a1a1aa] hover:text-white hover:bg-[#141414]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>2. Normal SR</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('STREAMING_SR')}
            className={`py-2 px-2 text-center text-xs font-mono transition-colors flex flex-col items-center gap-1 ${
              isStreamingTab
                ? 'bg-white text-black font-semibold'
                : 'text-[#a1a1aa] hover:text-white hover:bg-[#141414]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>3. Streaming</span>
          </button>
        </div>

        {isStreamingTab ? (
          <div className="max-w-4xl mx-auto">
            <LiveCameraStreamPanel
              onSavedToAccount={() => {
                fetchProject();
              }}
            />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT COLUMN */}
              <div className="lg:col-span-7 space-y-4">
                <CompareSlider
                  originalSrc={originalVideoSrc}
                  outputSrc={activeOutputSrc}
                  cssFilter={liveCssFilter}
                  currentTime={currentTime}
                  isPlaying={isPlaying}
                  onTimeUpdate={(t) => setCurrentTime(t)}
                  onPlayPause={() => setIsPlaying(!isPlaying)}
                />

                <div className="border border-[#222222] bg-[#0a0a0a] p-3 flex items-center gap-4 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => setIsPlaying(!isPlaying)}
                    className="p-2 border border-[#333333] hover:border-white bg-[#121212] text-white transition-colors"
                    title={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 fill-white" />
                    )}
                  </button>

                  <div className="flex-1 flex items-center gap-3">
                    <span className="text-[#a1a1aa] min-w-[40px] text-right">
                      {currentTime.toFixed(1)}s
                    </span>

                    <input
                      type="range"
                      min="0"
                      max={duration || 30}
                      step="0.05"
                      value={currentTime}
                      onChange={(e) => setCurrentTime(parseFloat(e.target.value))}
                      className="w-full"
                    />

                    <span className="text-[#71717a] min-w-[40px]">
                      {(duration || 30).toFixed(1)}s
                    </span>
                  </div>
                </div>

                <MetadataDisplay
                  metadata={project.metadata}
                  originalFileName={project.originalFileName}
                  fileSize={project.fileSize}
                />
              </div>

              {/* RIGHT COLUMN */}
              <div className="lg:col-span-5 space-y-4">
                {isBasicTab && (
                  <BasicEnhancePanel
                    projectId={project._id}
                    adjustments={adjustments}
                    onChange={handleAdjustmentChange}
                    onReset={handleResetAdjustments}
                    onJobCompleted={handleJobCompleted}
                    latestOutput={basicOutput}
                  />
                )}

                {isNormalSrTab && (
                  <NormalSRPanel
                    project={project}
                    onJobCompleted={handleJobCompleted}
                  />
                )}
              </div>
            </div>

            {/* PROJECT INFORMATION */}
            <section className="mt-8 border border-[#242424] bg-[#080808]">
              <div className="p-4 border-b border-[#242424] flex items-center gap-2">
                <Info className="w-4 h-4 text-[#a1a1aa]" />
                <h2 className="text-sm font-mono font-semibold uppercase tracking-wider">
                  Project Information
                </h2>
              </div>

              <div className="p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
                <DetailItem label="Project Name" value={project.name} />
                <DetailItem label="Project ID" value={project._id} />
                <DetailItem label="Status" value={project.status} />
                <DetailItem label="Created At" value={formatDate(project.createdAt)} />
                <DetailItem label="Updated At" value={formatDate(project.updatedAt)} />
                <DetailItem
                  label="Current Tab Mode"
                  value={isBasicTab ? 'ENHANCEMENT (NO PIXEL SCALE)' : 'RESOLUTION (SR)'}
                />
                <DetailItem
                  label="Processing Completed"
                  value={formatDate(activeModeOutput?.completedAt)}
                />
              </div>
            </section>

            {/* ORIGINAL VIDEO */}
            <section className="mt-6 border border-[#242424] bg-[#080808]">
              <div className="p-4 border-b border-[#242424] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-[#a1a1aa]" />
                  <h2 className="text-sm font-mono font-semibold uppercase tracking-wider">
                    Original Video
                  </h2>
                </div>

                <a
                  href={originalVideoSrc}
                  download={project.originalFileName || project.storedFileName}
                  className="inline-flex items-center gap-2 px-3 py-2 border border-[#333] text-xs font-mono hover:bg-white hover:text-black transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Original
                </a>
              </div>

              <div className="p-4 space-y-5">
                <video
                  src={originalVideoSrc}
                  controls
                  preload="metadata"
                  className="w-full max-h-[480px] bg-black border border-[#222]"
                >
                  Your browser does not support video playback.
                </video>

                <DetailGrid
                  metadata={originalMetadata}
                  fileSize={project.fileSize}
                  fileName={project.originalFileName || project.storedFileName}
                />
              </div>
            </section>

            {/* ISOLATED OUTPUT VIDEO PER TAB */}
            <section className="mt-6 border border-[#242424] bg-[#080808]">
              <div className="p-4 border-b border-[#242424] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileVideo className="w-4 h-4 text-[#a1a1aa]" />
                  <h2 className="text-sm font-mono font-semibold uppercase tracking-wider">
                    {isBasicTab ? 'Enhancement Output (No Resolution Change)' : 'Super Resolution Output'}
                  </h2>
                  {isCurrentSaved && (
                    <span className="px-2 py-0.5 text-[10px] font-mono border border-emerald-800 bg-emerald-950/40 text-emerald-400">
                      Saved in Website
                    </span>
                  )}
                </div>

                {activeOutputSrc && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleOnlySave}
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#333] bg-[#111] text-xs font-mono text-white hover:border-white transition-colors"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      Only Save
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveAndDownload}
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-emerald-600 bg-emerald-500 text-black font-semibold text-xs font-mono hover:bg-emerald-400 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Save &amp; Download
                    </button>

                    <button
                      type="button"
                      onClick={triggerDownload}
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#333] text-xs font-mono hover:bg-white hover:text-black transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {isBasicTab ? 'Download Enhanced' : 'Download SR Video'}
                    </button>
                  </div>
                )}
              </div>

              {activeOutputSrc ? (
                <div className="p-4 space-y-5">
                  {saveNotice && (
                    <div className="text-xs font-mono text-emerald-400">
                      {saveNotice} ({activeSavedList.length} / 10 saved in website)
                    </div>
                  )}

                  <video
                    key={activeOutputSrc}
                    src={activeOutputSrc}
                    controls
                    preload="metadata"
                    className="w-full max-h-[480px] bg-black border border-[#222]"
                  >
                    Your browser does not support video playback.
                  </video>

                  <DetailGrid
                    metadata={modeMetadata}
                    fileSize={modeMetadata.fileSize}
                    fileName={activeModeOutput?.fileName}
                    lockResolutionLabel={isBasicTab ? outputResText : null}
                  />

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-5 pt-4 border-t border-[#222]">
                    <DetailItem
                      label="Processing Mode"
                      value={isBasicTab ? 'ENHANCEMENT_ONLY' : 'RESOLUTION_ONLY'}
                    />
                    <DetailItem
                      label="Completed At"
                      value={formatDate(activeModeOutput?.completedAt)}
                    />
                    <DetailItem
                      label="Output Resolution"
                      value={outputResText}
                    />
                  </div>
                </div>
              ) : (
                <div className="p-10 flex flex-col items-center justify-center text-center">
                  <HardDrive className="w-8 h-8 text-[#52525b] mb-3" />
                  <p className="text-sm font-mono text-[#a1a1aa]">
                    NOT PROCESSED
                  </p>
                  <p className="text-xs text-[#71717a] mt-2">
                    {isBasicTab
                      ? 'Run enhancement adjustments here (sharpness/contrast/brightness/saturation) without changing resolution.'
                      : 'Run super resolution scaling here to generate a resolution-upscaled video.'}
                  </p>
                </div>
              )}
            </section>

            {/* PROCESSING SETTINGS */}
            {activeModeOutput?.config && (
              <section className="mt-6 border border-[#242424] bg-[#080808]">
                <div className="p-4 border-b border-[#242424] flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#a1a1aa]" />
                  <h2 className="text-sm font-mono font-semibold uppercase tracking-wider">
                    Processing Settings
                  </h2>
                </div>

                <div className="p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
                  {Object.entries(activeModeOutput.config)
                    .filter(([key]) =>
                      isBasicTab
                        ? !['scale', 'targetWidth', 'targetHeight', 'targetPixels', 'outputResolution'].includes(key)
                        : !['brightness', 'contrast', 'sharpness', 'saturation'].includes(key)
                    )
                    .map(([key, value]) => (
                      <DetailItem
                        key={key}
                        label={key.replace(/([A-Z])/g, ' $1')}
                        value={
                          typeof value === 'object'
                            ? JSON.stringify(value)
                            : String(value)
                        }
                      />
                    ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default ProjectEditorPage;