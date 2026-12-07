import { X } from 'lucide-react';
import { useState } from 'react';
import { LIMITS, type ProjectStatus, type WritingProject } from '../types/writing';

interface ProjectModalProps {
  open: boolean;
  editingProject?: WritingProject;
  onClose: () => void;
  onSave: (
    payload: {
      title: string;
      genre: string;
      description: string;
      targetWords: number;
      currentWords: number;
      deadline: string;
      status: ProjectStatus;
    },
    editingId?: string
  ) => Promise<void>;
}

export function ProjectModal({ open, editingProject, onClose, onSave }: ProjectModalProps) {
  const [title, setTitle] = useState(editingProject?.title ?? '');
  const [genre, setGenre] = useState(editingProject?.genre ?? 'Novel');
  const [description, setDescription] = useState(editingProject?.description ?? '');
  const [targetWords, setTargetWords] = useState(String(editingProject?.targetWords ?? 50000));
  const [currentWords, setCurrentWords] = useState(String(editingProject?.currentWords ?? 0));
  const [deadline, setDeadline] = useState(editingProject?.deadline ?? '');
  const [status, setStatus] = useState<ProjectStatus>(editingProject?.status ?? 'active');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave(
        {
          title,
          genre,
          description,
          targetWords: parseInt(targetWords, 10) || 50000,
          currentWords: parseInt(currentWords, 10) || 0,
          deadline,
          status,
        },
        editingProject?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720] p-6">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
          <h2 className="font-serif text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {editingProject ? 'Edit Writing Project' : 'New Writing Project'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Project Title
              </label>
              <input
                type="text"
                required
                maxLength={LIMITS.PROJECT_TITLE_MAX}
                placeholder="e.g. The Quiet Cartographer"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Format / Genre
              </label>
              <input
                type="text"
                maxLength={LIMITS.PROJECT_GENRE_MAX}
                placeholder="Novel, Essay, Thesis"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Target Words
              </label>
              <input
                type="number"
                min={LIMITS.PROJECT_TARGET_MIN}
                max={LIMITS.PROJECT_TARGET_MAX}
                required
                value={targetWords}
                onChange={(e) => setTargetWords(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Current Words
              </label>
              <input
                type="number"
                min={0}
                max={LIMITS.PROJECT_CURRENT_MAX}
                value={currentWords}
                onChange={(e) => setCurrentWords(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Target Date
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {editingProject && (
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed (Finalizes &amp; Locks Project)</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Synopsis / Notes
            </label>
            <textarea
              rows={3}
              maxLength={LIMITS.PROJECT_DESC_MAX}
              placeholder="Brief premise or milestone notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0E14] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {saving ? 'Saving...' : editingProject ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
