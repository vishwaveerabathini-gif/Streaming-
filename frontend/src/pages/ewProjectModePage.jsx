import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import LiveCameraStreamPanel from '../LiveCameraStreamPanel';
import { projectAPI } from '../api/client';
import {
  ArrowLeft,
  Radio,
  Sparkles,
  Sliders,
  Upload,
  Loader2,
  AlertCircle
} from 'lucide-react';

const NewProjectModePage = () => {
  const navigate = useNavigate();

  // null | 'STREAMING' | 'SUPER_RESOLUTION' | 'BASIC_ENHANCE'
  const [selectedFlow, setSelectedFlow] = useState(null);

  // For uploaded video flows (SUPER_RESOLUTION / BASIC_ENHANCE)
  const [file, setFile] = useState(null);
  const [projectName, setProjectName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = (e) => {
    const picked = e.target.files?.[0] || null;
    setFile(picked);
    if (picked && !projectName) {
      setProjectName(picked.name.replace(/\.[^/.]+$/, ''));
    }
    setError('');
  };

  const handleCreateUploadProject = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please select a video file first.');
      return;
    }

    setUploading(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('video', file);
      if (projectName.trim()) {
        formData.append('name', projectName.trim());
      }
      formData.append(
        'preferredMode',
        selectedFlow === 'SUPER_RESOLUTION' ? 'NORMAL_SR' : 'BASIC'
      );

      const res = await projectAPI.create(formData);
      const createdProject = res?.data?.project || res?.data;
      const projectId = createdProject?._id || createdProject?.id;

      if (!projectId) {
        throw new Error('Project created, but project ID was not returned.');
      }

      const targetTab =
        selectedFlow === 'SUPER_RESOLUTION' ? 'NORMAL_SR' : 'BASIC';

      navigate(`/project/${projectId}`, {
        state: { initialTab: targetTab }
      });
    } catch (err) {
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err.message ||
        'Failed to create project';
      setError(msg);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      <Navbar />

      <div className="border-b border-[#1f1f1f] bg-[#070707]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              replace
              className="p-1.5 border border-[#262626] hover:bg-[#141414] text-[#a1a1aa] hover:text-white transition-colors"
              title="Back to Projects"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-sm font-mono font-semibold uppercase tracking-wider text-white">
                New Project — Choose Mode
              </h1>
              <p className="text-[11px] font-mono text-[#71717a]">
                Select an independent workflow to start
              </p>
            </div>
          </div>

          {selectedFlow && (
            <button
              type="button"
              onClick={() => {
                setSelectedFlow(null);
                setError('');
              }}
              className="px-3 py-1.5 border border-[#2c2c2c] hover:border-white text-xs font-mono text-[#d4d4d8]"
            >
              Change Option
            </button>
          )}
        </div>
      </div>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Step 1: Three Independent Options */}
        {!selectedFlow && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <button
              type="button"
              onClick={() => setSelectedFlow('STREAMING')}
              className="text-left p-6 border border-[#262626] hover:border-white bg-[#090909] transition-colors space-y-3"
            >
              <Radio className="w-5 h-5 text-emerald-400" />
              <div className="text-sm font-mono font-semibold text-white">
                1. Streaming
              </div>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                Live front/back camera streaming with live FPS, duration, pixel
                resolution, pause/end, and download / save / both / delete.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedFlow('SUPER_RESOLUTION')}
              className="text-left p-6 border border-[#262626] hover:border-white bg-[#090909] transition-colors space-y-3"
            >
              <Sparkles className="w-5 h-5 text-sky-400" />
              <div className="text-sm font-mono font-semibold text-white">
                2. Super Resolution
              </div>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                Upload a video clip and run AI Super Resolution upscaling with
                before/after comparison and output metadata.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedFlow('BASIC_ENHANCE')}
              className="text-left p-6 border border-[#262626] hover:border-white bg-[#090909] transition-colors space-y-3"
            >
              <Sliders className="w-5 h-5 text-amber-400" />
              <div className="text-sm font-mono font-semibold text-white">
                3. Basic Enhance
              </div>
              <p className="text-xs text-[#a1a1aa] leading-relaxed">
                Upload a video clip and adjust brightness, contrast, sharpness,
                and saturation.
              </p>
            </button>
          </div>
        )}

        {/* Option 1 Flow: Pure Live Camera Streaming (No uploaded video / SR / Basic) */}
        {selectedFlow === 'STREAMING' && (
          <div className="max-w-4xl mx-auto">
            <LiveCameraStreamPanel
              onSavedToAccount={() => {
                navigate('/');
              }}
            />
          </div>
        )}

        {/* Option 2 & 3 Flow: Video Upload for Super Resolution or Basic Enhance */}
        {(selectedFlow === 'SUPER_RESOLUTION' ||
          selectedFlow === 'BASIC_ENHANCE') && (
          <form
            onSubmit={handleCreateUploadProject}
            className="max-w-xl mx-auto border border-[#262626] bg-[#090909] p-6 space-y-5"
          >
            <div>
              <h2 className="text-sm font-mono font-semibold uppercase tracking-wider text-white">
                {selectedFlow === 'SUPER_RESOLUTION'
                  ? 'Super Resolution — Upload Video'
                  : 'Basic Enhance — Upload Video'}
              </h2>
              <p className="text-xs text-[#a1a1aa] mt-1">
                Choose a video file to create a project in this mode.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-[#a1a1aa] mb-1.5">
                Project Name (Optional)
              </label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="My Video Project"
                className="w-full px-3 py-2 bg-black border border-[#2c2c2c] text-xs font-mono text-white focus:outline-none focus:border-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-[#a1a1aa] mb-1.5">
                Video File
              </label>
              <label className="flex flex-col items-center justify-center border border-dashed border-[#333] hover:border-white p-6 cursor-pointer bg-black/50 transition-colors">
                <Upload className="w-5 h-5 text-[#a1a1aa] mb-2" />
                <span className="text-xs font-mono text-white">
                  {file ? file.name : 'Click to select MP4 / MOV / WEBM video'}
                </span>
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {error && (
              <div className="flex items-center gap-2 text-xs font-mono text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={uploading || !file}
              className="w-full py-2.5 px-4 bg-white text-black disabled:opacity-50 text-xs font-mono font-semibold uppercase flex items-center justify-center gap-2"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating Project...</span>
                </>
              ) : (
                <span>Continue to Workspace</span>
              )}
            </button>
          </form>
        )}
      </main>
    </div>
  );
};

export default NewProjectModePage;