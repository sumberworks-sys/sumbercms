import { Eye, Image as ImageIcon, Plus, Trash2, Upload, X } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { CmsPage, MediaAsset, PageStatus } from '../types/cms.ts';
import { toYouTubeEmbedUrl } from '../utils/youtube.ts';
import { SafeImage } from './SafeImage.tsx';

interface AdminPageEditorProps {
  initialPage: CmsPage | null;
  mediaAssets: MediaAsset[];
  onUploadMedia: (file: File, category: 'images' | 'backgrounds') => Promise<MediaAsset>;
  onSave: (payload: Partial<CmsPage>, existingId?: string) => Promise<void>;
  onCancel: () => void;
}

function makeSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function AdminPageEditor({
  initialPage,
  mediaAssets,
  onUploadMedia,
  onSave,
  onCancel,
}: AdminPageEditorProps) {
  const [title, setTitle] = useState(initialPage?.title || '');
  const [slug, setSlug] = useState(initialPage?.slug || '');
  const [slugTouched, setSlugTouched] = useState(Boolean(initialPage));
  const [heading, setHeading] = useState(initialPage?.heading || '');
  const [description, setDescription] = useState(initialPage?.description || '');
  const [backgroundImage, setBackgroundImage] = useState(initialPage?.backgroundImage || '');
  const [mainImage, setMainImage] = useState(initialPage?.mainImage || '');
  const [galleryImages, setGalleryImages] = useState<string[]>(initialPage?.galleryImages || []);
  const [youtubeUrl, setYoutubeUrl] = useState(initialPage?.youtubeUrl || '');
  const [displayOrder, setDisplayOrder] = useState<number>(initialPage?.displayOrder || 1);
  const [status, setStatus] = useState<PageStatus>(initialPage?.status || 'published');
  const [seoTitle, setSeoTitle] = useState(initialPage?.seoTitle || '');
  const [seoDescription, setSeoDescription] = useState(initialPage?.seoDescription || '');
  const [seoKeywords, setSeoKeywords] = useState(initialPage?.seoKeywords || '');

  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mediaPickerTarget, setMediaPickerTarget] = useState<
    'background' | 'main' | 'gallery' | null
  >(null);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugTouched) {
      setSlug(makeSlug(val));
    }
  };

  const handleFileUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'background' | 'main' | 'gallery'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setUploadingField(target);
    try {
      const category = target === 'background' ? 'backgrounds' : 'images';
      const uploaded = await onUploadMedia(file, category);
      if (target === 'background') setBackgroundImage(uploaded.url);
      if (target === 'main') setMainImage(uploaded.url);
      if (target === 'gallery') setGalleryImages((prev) => [...prev, uploaded.url]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim()) {
      setErrorMsg('Page title is required.');
      return;
    }
    if (youtubeUrl.trim() && !toYouTubeEmbedUrl(youtubeUrl)) {
      setErrorMsg('YouTube URL is invalid. Use a standard youtube.com or youtu.be link.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          title: title.trim(),
          slug: slug.trim() || makeSlug(title),
          heading: heading.trim() || title.trim(),
          description: description.trim(),
          backgroundImage,
          mainImage,
          galleryImages,
          youtubeUrl: youtubeUrl.trim(),
          displayOrder,
          status,
          seoTitle: seoTitle.trim() || title.trim(),
          seoDescription: seoDescription.trim(),
          seoKeywords: seoKeywords.trim(),
        },
        initialPage?.id
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save page.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {initialPage ? `Edit Page: ${initialPage.title}` : 'Create New Dynamic Page'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Public URL: <span className="font-mono">/page/{slug || 'your-slug'}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Eye className="h-4 w-4" />
            <span>Preview Page</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <X className="h-4 w-4" />
            <span>Cancel</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        {/* Core Fields */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">Page Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="e.g. Studio & Craft"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Page URL / Slug
            </label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(makeSlug(e.target.value));
              }}
              placeholder="studio-and-craft"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Text / Main Heading
            </label>
            <input
              type="text"
              value={heading}
              onChange={(e) => setHeading(e.target.value)}
              placeholder="Main display heading rendered on the page"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">Order</label>
              <input
                type="number"
                min={1}
                value={displayOrder}
                onChange={(e) => setDisplayOrder(Number(e.target.value) || 1)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PageStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            Description / Page Content
          </label>
          <textarea
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Write the page narrative. Separate paragraphs with a blank line."
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed focus:border-blue-700 focus:outline-none"
          />
        </div>

        {/* Images: Background & Main */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 pt-2 border-t border-slate-200">
          {/* Background Image */}
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-2">
              Background Image
            </label>
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <SafeImage
                src={backgroundImage}
                alt="Background preview"
                className="h-36 w-full object-cover"
                fallbackTitle="No background image selected"
              />
              <div className="flex flex-wrap items-center gap-2 p-3 border-t border-slate-200 bg-white">
                <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingField === 'background' ? 'Uploading...' : 'Upload'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleFileUpload(e, 'background')}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setMediaPickerTarget('background')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Media Library</span>
                </button>
                {backgroundImage && (
                  <button
                    type="button"
                    onClick={() => setBackgroundImage('')}
                    className="ml-auto text-xs text-red-600 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Main Image */}
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-2">
              Main Content Image
            </label>
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <SafeImage
                src={mainImage}
                alt="Main content preview"
                className="h-36 w-full object-cover"
                fallbackTitle="No main image selected"
              />
              <div className="flex flex-wrap items-center gap-2 p-3 border-t border-slate-200 bg-white">
                <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingField === 'main' ? 'Uploading...' : 'Upload'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleFileUpload(e, 'main')}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setMediaPickerTarget('main')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Media Library</span>
                </button>
                {mainImage && (
                  <button
                    type="button"
                    onClick={() => setMainImage('')}
                    className="ml-auto text-xs text-red-600 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Multiple Content Images (Gallery) */}
        <div className="pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <label className="text-sm font-medium text-slate-800">
              Additional Content Images ({galleryImages.length})
            </label>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Plus className="h-3.5 w-3.5" />
                <span>{uploadingField === 'gallery' ? 'Uploading...' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => void handleFileUpload(e, 'gallery')}
                />
              </label>
              <button
                type="button"
                onClick={() => setMediaPickerTarget('gallery')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Add from Library</span>
              </button>
            </div>
          </div>

          {galleryImages.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {galleryImages.map((imgUrl, idx) => (
                <div
                  key={`${imgUrl}-${idx}`}
                  className="group relative overflow-hidden rounded-lg border border-slate-200"
                >
                  <SafeImage
                    src={imgUrl}
                    alt={`Gallery ${idx + 1}`}
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Remove gallery image"
                    onClick={() =>
                      setGalleryImages((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="absolute right-1.5 top-1.5 rounded-md bg-slate-900/80 p-1.5 text-white hover:bg-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* YouTube URL */}
        <div className="pt-2 border-t border-slate-200">
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            YouTube Video URL (Optional)
          </label>
          <input
            type="url"
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-700 focus:outline-none"
          />
          {youtubeUrl.trim() && (
            <p
              className={`mt-1.5 text-xs ${
                toYouTubeEmbedUrl(youtubeUrl) ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {toYouTubeEmbedUrl(youtubeUrl)
                ? 'Valid trusted YouTube URL recognized.'
                : 'Unrecognized YouTube URL format.'}
            </p>
          )}
        </div>

        {/* SEO Management */}
        <div className="pt-4 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">SEO Metadata</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SEO Title</label>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="Custom browser & search title"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SEO Keywords</label>
              <input
                type="text"
                value={seoKeywords}
                onChange={(e) => setSeoKeywords(e.target.value)}
                placeholder="architecture, pavilion, timber"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                SEO Meta Description
              </label>
              <input
                type="text"
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="Concise summary for search engines"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving to XML...' : initialPage ? 'Save Page Changes' : 'Create Page'}
          </button>
        </div>
      </form>

      {/* Media Library Picker Modal */}
      {mediaPickerTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-white flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Select from Media Library
              </h3>
              <button
                type="button"
                onClick={() => setMediaPickerTarget(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {mediaAssets.map((asset) => (
                <button
                  key={asset.url}
                  type="button"
                  onClick={() => {
                    if (mediaPickerTarget === 'background') setBackgroundImage(asset.url);
                    if (mediaPickerTarget === 'main') setMainImage(asset.url);
                    if (mediaPickerTarget === 'gallery') {
                      setGalleryImages((prev) => [...prev, asset.url]);
                    }
                    setMediaPickerTarget(null);
                  }}
                  className="group overflow-hidden rounded-lg border border-slate-200 text-left hover:border-blue-700 cursor-pointer"
                >
                  <SafeImage
                    src={asset.url}
                    alt={asset.filename}
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <div className="p-2 bg-white">
                    <p className="truncate text-xs font-medium text-slate-800">{asset.filename}</p>
                    <p className="text-[11px] text-slate-500">{asset.category}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Live Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-xl border border-slate-200 bg-white flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
              <span className="text-sm font-semibold text-slate-800">
                Page Preview · {status === 'published' ? 'Published' : 'Draft'}
              </span>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto">
              <div className="relative bg-slate-900 px-6 py-16 text-white">
                {backgroundImage && (
                  <img
                    src={backgroundImage}
                    alt={title}
                    className="absolute inset-0 h-full w-full object-cover opacity-55"
                  />
                )}
                <div className="relative">
                  <p className="text-xs text-slate-200 mb-2">{title || 'Untitled Page'}</p>
                  <h2 className="font-display text-3xl font-bold">{heading || title || 'Heading'}</h2>
                </div>
              </div>
              <div className="p-6 space-y-6">
                {mainImage && (
                  <img
                    src={mainImage}
                    alt={title}
                    className="max-h-72 w-full rounded-lg object-cover border border-slate-200"
                  />
                )}
                <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {description || 'No description entered yet.'}
                </p>
                {youtubeUrl && toYouTubeEmbedUrl(youtubeUrl) && (
                  <div className="aspect-video w-full overflow-hidden rounded-lg border border-slate-200">
                    <iframe
                      src={toYouTubeEmbedUrl(youtubeUrl) ?? ''}
                      title="YouTube preview"
                      className="h-full w-full"
                      allowFullScreen
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
