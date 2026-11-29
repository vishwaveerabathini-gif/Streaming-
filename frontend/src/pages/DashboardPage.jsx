import React, { useState, useEffect, useRef } from 'react';
import Navbar from '../components/Navbar';
import ProjectCard from '../components/ProjectCard';
import LiveCameraStreamPanel from '../LiveCameraStreamPanel';
import { projectAPI } from '../api/client';
import {
  Plus,
  Upload,
  AlertCircle,
  Loader2,
  Video,
  X,
  FileVideo,
  HardDrive,
  FolderOpen,
  ChevronRight,
  Radio,
  Sparkles,
  Sliders,
  ArrowLeft
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const DashboardPage = () => {
  const [projects, setProjects] = useState([]);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Saved Projects list modal
  const [isSavedProjectsOpen, setIsSavedProjectsOpen] = useState(false);

  // New Project Flow State:
  // null (closed) | 'SELECT_MODE' | 'STREAMING' | 'SUPER_RESOLUTION' | 'BASIC_ENHANCE'
  const [newProjectFlow, setNewProjectFlow] = useState(null);

  // Video upload state (used ONLY for SUPER_RESOLUTION / BASIC_ENHANCE)
  const [projectName, setProjectName] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [modalError, setModalError] = useState(null);
  const [fileDuration, setFileDuration] = useState(null);

  const fileInputRef = useRef(null);
  const navigate = useNavigate();

  const fetchProjects = async () => {
    try {
      setLoading(true);

      const res = await projectAPI.list();

      setProjects(res.data.projects || []);
      setLimit(res.data.limit || 10);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to fetch projects');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const resetUploadForm = () => {
    setSelectedFile(null);
    setProjectName('');
    setFileDuration(null);
    setUploadProgress(0);
    setModalError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const openNewProjectOptions = () => {
    if (projects.length >= limit) {
      alert(
        `Workspace limit reached (${limit}/${limit} projects). Please delete an existing project before creating a new one.`
      );
      return;
    }

    resetUploadForm();
    setNewProjectFlow('SELECT_MODE');
  };

  const closeNewProjectFlow = () => {
    if (uploading) return;
    resetUploadForm();
    setNewProjectFlow(null);
  };

  const handleChooseMode = (mode) => {
    setModalError(null);
    if (mode === 'STREAMING') {
      resetUploadForm();
      setNewProjectFlow('STREAMING');
      return;
    }
    setNewProjectFlow(mode); // 'SUPER_RESOLUTION' or 'BASIC_ENHANCE'
  };

  // Select and validate video for upload modes
  const handleFileSelect = (file) => {
    if (!file) return;

    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();

    if (!['.mp4', '.mov', '.webm'].includes(ext)) {
      setModalError(
        'Invalid format. Only MP4, MOV, and WebM video files are supported.'
      );
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      setModalError('File exceeds 100MB limit.');
      return;
    }

    setSelectedFile(file);
    setModalError(null);

    if (!projectName) {
      setProjectName(file.name.replace(/\.[^/.]+$/, ''));
    }

    const video = document.createElement('video');
    video.preload = 'metadata';

    video.onloadedmetadata = () => {
      window.URL.revokeObjectURL(video.src);
      setFileDuration(video.duration);

      if (video.duration > 30.5) {
        setModalError(
          `Selected video is ${video.duration.toFixed(1)}s. Maximum allowed duration is 30 seconds.`
        );
      }
    };

    video.onerror = () => {
      window.URL.revokeObjectURL(video.src);
      setModalError(
        'Unable to read video metadata. Please select a valid video.'
      );
    };

    video.src = URL.createObjectURL(file);
  };

  // Create project for upload modes (SUPER_RESOLUTION / BASIC_ENHANCE)
  const handleCreateProject = async (e) => {
    e.preventDefault();

    if (!selectedFile) {
      setModalError('Please select a video file.');
      return;
    }

    if (fileDuration && fileDuration > 30.5) {
      setModalError(
        `Selected video duration (${fileDuration.toFixed(1)}s) exceeds 30 seconds.`
      );
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setModalError(null);

    const formData = new FormData();
    formData.append('video', selectedFile);
    formData.append('name', projectName.trim() || selectedFile.name);
    formData.append(
      'preferredMode',
      newProjectFlow === 'SUPER_RESOLUTION' ? 'NORMAL_SR' : 'BASIC'
    );

    try {
      const res = await projectAPI.create(formData, (progressEvent) => {
        if (progressEvent.total) {
          const percent = Math.round(
            (progressEvent.loaded * 100) / progressEvent.total
          );
          setUploadProgress(percent);
        }
      });

      const createdId = res?.data?.project?._id || res?.data?.project?.id;
      const targetTab =
        newProjectFlow === 'SUPER_RESOLUTION' ? 'NORMAL_SR' : 'BASIC';

      resetUploadForm();
      setNewProjectFlow(null);

      if (createdId) {
        navigate(`/project/${createdId}`, {
          replace: true,
          state: { initialTab: targetTab }
        });
      } else {
        fetchProjects();
      }
    } catch (err) {
      setModalError(
        err.response?.data?.error ||
          'Failed to upload video and create project.'
      );
    } finally {
      setUploading(false);
    }
  };

  // Rename project
  const handleRename = async (id, newName) => {
    try {
      await projectAPI.update(id, { name: newName });

      setProjects((prev) =>
        prev.map((p) => (p._id === id ? { ...p, name: newName } : p))
      );
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to rename project');
    }
  };

  // Delete project
  const handleDelete = async (id, name) => {
    if (
      !window.confirm(
        `Are you sure you want to delete "${name}"? This cannot be undone.`
      )
    ) {
      return;
    }

    try {
      await projectAPI.delete(id);
      setProjects((prev) => prev.filter((p) => p._id !== id));
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete project');
    }
  };

  // Open an individual project
  const handleOpenProject = (projectId) => {
    setIsSavedProjectsOpen(false);
    navigate(`/project/${projectId}`);
  };

  const isLimitReached = projects.length >= limit;
  const isUploadFlow =
    newProjectFlow === 'SUPER_RESOLUTION' ||
    newProjectFlow === 'BASIC_ENHANCE';

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Workspace banner / capacity */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-6 border-b border-[#1f1f1f]">
          <div>
            <h1 className="text-xl font-mono font-semibold uppercase tracking-wider text-white">
              Projects Workspace
            </h1>

            <p className="text-xs text-[#71717a] mt-1 font-mono">
              Independent isolated video storage and enhancement pipeline
            </p>
          </div>

          <div className="flex items-center gap-4">
            {/* Dynamic clickable Saved Projects count */}
            <button
              type="button"
              onClick={() => setIsSavedProjectsOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 border border-[#222222] bg-[#0a0a0a] hover:border-white transition-colors text-xs font-mono"
              title="View your saved projects"
            >
              <HardDrive className="w-3.5 h-3.5 text-[#a1a1aa]" />

              <span className="text-[#a1a1aa]">Saved Projects:</span>

              <span
                className={`font-semibold ${
                  isLimitReached ? 'text-red-400' : 'text-white'
                }`}
              >
                {loading ? '...' : `${projects.length} / ${limit}`}
              </span>

              <ChevronRight className="w-3 h-3 text-[#71717a]" />
            </button>

            <button
              type="button"
              onClick={openNewProjectOptions}
              disabled={isLimitReached}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white text-black hover:bg-neutral-200 text-xs font-mono font-semibold uppercase tracking-wider transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              <span>New Project</span>
            </button>
          </div>
        </div>

        {/* Limit Warning */}
        {isLimitReached && (
          <div className="mb-6 p-4 border border-yellow-800/60 bg-yellow-950/20 text-yellow-300 text-xs font-mono flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />

            <div>
              <span className="font-semibold uppercase tracking-wider">
                Workspace Limit Reached:
              </span>{' '}
              You have reached the maximum allowance of {limit} active projects.
              Delete unnecessary projects to free up workspace slots.
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="mb-6 p-4 border border-red-900/60 bg-red-950/20 text-red-400 text-xs font-mono flex items-center justify-between gap-3">
            <span>{error}</span>

            <button
              type="button"
              onClick={fetchProjects}
              className="underline hover:text-white"
            >
              Retry
            </button>
          </div>
        )}

        {/* Projects Grid or Empty State */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-[#71717a]">
            <Loader2 className="w-8 h-8 animate-spin mb-3 text-white" />
            <span className="text-xs font-mono">Loading projects...</span>
          </div>
        ) : projects.length === 0 ? (
          <div className="border border-[#1f1f1f] bg-[#080808] p-12 text-center max-w-xl mx-auto my-12">
            <div className="w-12 h-12 rounded border border-[#262626] bg-[#0f0f0f] mx-auto flex items-center justify-center mb-4">
              <FileVideo className="w-6 h-6 text-[#71717a]" />
            </div>

            <h3 className="text-sm font-mono font-semibold uppercase tracking-wider text-white mb-2">
              No Projects Found
            </h3>

            <p className="text-xs text-[#71717a] font-sans mb-6 max-w-sm mx-auto">
              Choose Streaming for live camera capture, or Super Resolution /
              Basic Enhance for video file processing.
            </p>

            <button
              type="button"
              onClick={openNewProjectOptions}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white text-black hover:bg-neutral-200 text-xs font-mono font-semibold uppercase tracking-wider transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((p) => (
              <ProjectCard
                key={p._id}
                project={p}
                onRename={handleRename}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </main>

      {/* SAVED PROJECTS LIST MODAL */}
      {isSavedProjectsOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsSavedProjectsOpen(false);
            }
          }}
        >
          <div className="w-full max-w-xl max-h-[80vh] overflow-hidden border border-[#262626] bg-[#0c0c0c] shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-[#1f1f1f]">
              <div>
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-white" />
                  <h2 className="text-sm font-mono font-semibold uppercase text-white">
                    Saved Projects
                  </h2>
                </div>

                <p className="mt-1 text-[10px] font-mono text-[#71717a]">
                  {projects.length} of {limit} projects
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsSavedProjectsOpen(false)}
                className="p-2 text-[#71717a] hover:text-white transition-colors"
                aria-label="Close saved projects"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-3 space-y-2">
              {loading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-white" />
                </div>
              ) : projects.length === 0 ? (
                <div className="py-10 text-center">
                  <FileVideo className="w-8 h-8 mx-auto mb-3 text-[#52525b]" />
                  <p className="text-xs font-mono text-[#71717a]">
                    No saved projects yet.
                  </p>
                </div>
              ) : (
                projects.map((project, index) => (
                  <button
                    key={project._id}
                    type="button"
                    onClick={() => handleOpenProject(project._id)}
                    className="w-full flex items-center gap-3 p-3 text-left border border-[#242424] bg-[#080808] hover:border-white hover:bg-[#111111] transition-colors"
                  >
                    <span className="shrink-0 text-[10px] font-mono text-[#71717a]">
                      PROJECT {String(index + 1).padStart(2, '0')}
                    </span>

                    <span className="min-w-0 flex-1 truncate text-xs font-mono text-white">
                      {project.name || 'Untitled Project'}
                    </span>

                    <span className="shrink-0 text-[10px] font-mono text-[#a1a1aa]">
                      {project.status || 'SAVED'}
                    </span>

                    <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#71717a]" />
                  </button>
                ))
              )}
            </div>

            <div className="flex justify-between items-center p-3 border-t border-[#1f1f1f]">
              <span className="text-[10px] font-mono text-[#71717a]">
                Your account projects
              </span>

              <button
                type="button"
                onClick={() => setIsSavedProjectsOpen(false)}
                className="px-3 py-1.5 border border-[#333333] text-xs font-mono text-white hover:bg-[#1a1a1a]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NEW PROJECT FLOW MODAL: OPTIONS FIRST -> STREAMING OR UPLOAD */}
      {newProjectFlow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !uploading) {
              closeNewProjectFlow();
            }
          }}
        >
          <div
            className={`border border-[#262626] bg-[#0c0c0c] w-full ${
              newProjectFlow === 'STREAMING' ? 'max-w-4xl' : 'max-w-2xl'
            } p-6 relative shadow-2xl my-8`}
          >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#1f1f1f]">
              <div className="flex items-center gap-2">
                {newProjectFlow !== 'SELECT_MODE' && (
                  <button
                    type="button"
                    onClick={() => {
                      resetUploadForm();
                      setNewProjectFlow('SELECT_MODE');
                    }}
                    disabled={uploading}
                    className="p-1 border border-[#2a2a2a] text-[#a1a1aa] hover:text-white hover:border-white transition-colors"
                    title="Back to options"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                )}

                <Video className="w-4 h-4 text-white" />

                <h2 className="text-sm font-mono font-semibold uppercase tracking-wider text-white">
                  {newProjectFlow === 'SELECT_MODE' && 'Choose Project Mode'}
                  {newProjectFlow === 'STREAMING' && 'Live Camera Streaming'}
                  {newProjectFlow === 'SUPER_RESOLUTION' &&
                    'Super Resolution — Upload Video'}
                  {newProjectFlow === 'BASIC_ENHANCE' &&
                    'Basic Enhance — Upload Video'}
                </h2>
              </div>

              <button
                type="button"
                onClick={closeNewProjectFlow}
                disabled={uploading}
                className="text-[#71717a] hover:text-white transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* STEP 1: THREE OPTIONS FIRST (NO FILE INPUT YET) */}
            {newProjectFlow === 'SELECT_MODE' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => handleChooseMode('STREAMING')}
                  className="text-left p-5 border border-[#262626] hover:border-white bg-[#080808] transition-colors space-y-2.5"
                >
                  <Radio className="w-5 h-5 text-emerald-400" />
                  <div className="text-xs font-mono font-semibold uppercase text-white">
                    1. Streaming
                  </div>
                  <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                    Direct live front/back camera stream. No video file upload.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleChooseMode('SUPER_RESOLUTION')}
                  className="text-left p-5 border border-[#262626] hover:border-white bg-[#080808] transition-colors space-y-2.5"
                >
                  <Sparkles className="w-5 h-5 text-sky-400" />
                  <div className="text-xs font-mono font-semibold uppercase text-white">
                    2. Super Resolution
                  </div>
                  <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                    Upload a video clip and run AI Super Resolution upscaling.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleChooseMode('BASIC_ENHANCE')}
                  className="text-left p-5 border border-[#262626] hover:border-white bg-[#080808] transition-colors space-y-2.5"
                >
                  <Sliders className="w-5 h-5 text-amber-400" />
                  <div className="text-xs font-mono font-semibold uppercase text-white">
                    3. Basic Enhance
                  </div>
                  <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                    Upload a video clip for brightness, contrast, saturation &
                    sharpness.
                  </p>
                </button>
              </div>
            )}

            {/* STEP 2A: STREAMING FLOW (PURE LIVE CAMERA, NO UPLOADED VIDEO) */}
            {newProjectFlow === 'STREAMING' && (
              <LiveCameraStreamPanel
                onSavedToAccount={() => {
                  fetchProjects();
                }}
              />
            )}

            {/* STEP 2B: VIDEO UPLOAD FLOW FOR SUPER RESOLUTION / BASIC ENHANCE */}
            {isUploadFlow && (
              <>
                {modalError && (
                  <div className="p-3 mb-4 border border-red-900/60 bg-red-950/20 text-red-400 text-xs font-mono flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
                  </div>
                )}

                <form onSubmit={handleCreateProject} className="space-y-4">
                  <div>
                    <label className="block text-xs font-mono text-[#a1a1aa] mb-1 uppercase">
                      Project Title
                    </label>

                    <input
                      type="text"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      disabled={uploading}
                      placeholder="e.g. Drone Shot 720p Enhancement"
                      className="w-full bg-[#141414] border border-[#2a2a2a] text-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-white transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono text-[#a1a1aa] mb-1 uppercase">
                      Source Video File
                    </label>

                    <input
                      type="file"
                      ref={fileInputRef}
                      accept="video/mp4,video/quicktime,video/webm"
                      onChange={(e) => handleFileSelect(e.target.files[0])}
                      className="hidden"
                      disabled={uploading}
                    />

                    <div
                      onClick={() => !uploading && fileInputRef.current?.click()}
                      className="border-2 border-dashed border-[#262626] hover:border-[#404040] bg-[#050505] p-6 text-center cursor-pointer transition-colors"
                    >
                      <Upload className="w-6 h-6 mx-auto mb-2 text-[#71717a]" />

                      {selectedFile ? (
                        <div className="space-y-1">
                          <div className="text-xs font-mono text-white font-medium truncate max-w-sm mx-auto">
                            {selectedFile.name}
                          </div>

                          <div className="text-[10px] font-mono text-[#71717a]">
                            {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                            {fileDuration && ` · ${fileDuration.toFixed(1)}s`}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="text-xs font-mono text-white mb-1">
                            Click to select video file
                          </div>

                          <div className="text-[11px] font-mono text-[#71717a]">
                            MP4, MOV, or WebM · Maximum 30 seconds · Up to 100MB
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {uploading && (
                    <div className="p-3 border border-[#262626] bg-[#050505]">
                      <div className="flex justify-between text-xs font-mono mb-1.5">
                        <span className="text-white flex items-center gap-1.5">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Uploading & analyzing streams...</span>
                        </span>

                        <span className="text-white font-medium">
                          {uploadProgress}%
                        </span>
                      </div>

                      <div className="w-full h-1 bg-[#1f1f1f]">
                        <div
                          className="h-full bg-white transition-all duration-200"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2 pt-2 border-t border-[#1f1f1f]">
                    <button
                      type="button"
                      onClick={closeNewProjectFlow}
                      disabled={uploading}
                      className="w-1/3 py-2 border border-[#262626] hover:bg-[#141414] text-xs font-mono uppercase text-[#a1a1aa] transition-colors"
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      disabled={uploading || !selectedFile}
                      className="w-2/3 py-2 bg-white text-black hover:bg-neutral-200 text-xs font-mono font-semibold uppercase tracking-wider transition-colors disabled:opacity-40 flex items-center justify-center gap-2"
                    >
                      {uploading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Processing Upload...</span>
                        </>
                      ) : (
                        <span>Create & Inspect Video</span>
                      )}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardPage;