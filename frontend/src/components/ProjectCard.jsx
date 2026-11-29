
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Edit2, Trash2, Check, X, Clock, Video } from 'lucide-react';

const ProjectCard = ({ project, onRename, onDelete }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSaveRename = async (e) => {
    e.preventDefault();

    if (!name.trim() || name === project.name) {
      setIsEditing(false);
      setName(project.name);
      return;
    }

    setIsSubmitting(true);

    try {
      await onRename(project._id, name.trim());
      setIsEditing(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const formattedDate = new Date(project.createdAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });

  const durationStr = project.metadata?.duration
    ? `${project.metadata.duration.toFixed(1)}s`
    : '--';

  const resolutionStr =
    project.metadata?.resolutionLabel ||
    (project.metadata?.height ? `${project.metadata.height}p` : 'Video');

  const statusColor = {
    READY: 'bg-[#18181b] text-[#a1a1aa] border-[#27272a]',
    PROCESSING: 'bg-[#18181b] text-yellow-400 border-yellow-800/40',
    COMPLETED: 'bg-[#18181b] text-emerald-400 border-emerald-800/40',
    FAILED: 'bg-[#18181b] text-red-400 border-red-800/40',
  }[project.status] || 'bg-[#18181b] text-[#a1a1aa] border-[#27272a]';

  const thumbUrl = project.thumbnailFileName
    ? `/api/media/thumbnail/${project.thumbnailFileName}`
    : null;

  return (
    <div className="group border border-[#222222] bg-[#0a0a0a] hover:border-[#333333] transition-colors flex flex-col justify-between overflow-hidden">

      <div>
        <Link
          to={`/project/${project._id}`}
          replace
          className="block relative aspect-video bg-[#050505] overflow-hidden border-b border-[#1a1a1a]"
        >
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={project.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              onError={(e) => {
                e.target.style.display = 'none';
              }}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-[#52525b]">
              <Video className="w-8 h-8 mb-1" />
              <span className="text-xs font-mono">No Preview</span>
            </div>
          )}

          <div className="absolute top-2 left-2 flex gap-1.5 items-center">
            <span className="px-2 py-0.5 text-[10px] font-mono font-medium tracking-wide bg-black/80 backdrop-blur-sm border border-[#262626] text-white">
              {resolutionStr}
            </span>

            <span className="px-2 py-0.5 text-[10px] font-mono tracking-wide bg-black/80 backdrop-blur-sm border border-[#262626] text-[#a1a1aa]">
              {durationStr}
            </span>
          </div>

          <div className="absolute bottom-2 right-2">
            <span className={`px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider border ${statusColor}`}>
              {project.status}
            </span>
          </div>
        </Link>

        <div className="p-4">
          {isEditing ? (
            <form onSubmit={handleSaveRename} className="flex items-center gap-1.5 mb-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                disabled={isSubmitting}
                className="w-full bg-[#141414] border border-[#333333] text-white text-xs px-2.5 py-1 focus:outline-none focus:border-white font-sans"
              />

              <button
                type="submit"
                disabled={isSubmitting}
                className="p-1 bg-white text-black hover:bg-neutral-200 transition-colors"
                title="Save"
              >
                <Check className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setName(project.name);
                  setIsEditing(false);
                }}
                className="p-1 border border-[#333333] hover:bg-[#1f1f1f] text-[#a1a1aa] transition-colors"
                title="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <div className="flex items-start justify-between gap-2 mb-2">
              <Link
                to={`/project/${project._id}`}
                replace
                className="text-sm font-medium text-white hover:underline truncate"
                title={project.name}
              >
                {project.name}
              </Link>

              <button
                onClick={() => setIsEditing(true)}
                className="text-[#71717a] hover:text-white p-0.5 transition-colors"
                title="Rename project"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="text-[11px] font-mono text-[#71717a] flex items-center gap-2">
            <Clock className="w-3 h-3" />
            <span>Created {formattedDate}</span>
          </div>
        </div>
      </div>

      <div className="px-4 py-3 border-t border-[#1a1a1a] bg-[#080808] flex items-center justify-between">
        <Link
          to={`/project/${project._id}`}
          replace
          className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-white hover:text-neutral-300 transition-colors"
        >
          <Play className="w-3 h-3 fill-white" />
          <span>Open Workspace</span>
        </Link>

        <button
          onClick={() => onDelete(project._id, project.name)}
          className="text-[#71717a] hover:text-red-400 p-1 transition-colors"
          title="Delete project"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

    </div>
  );
};

export default ProjectCard;
