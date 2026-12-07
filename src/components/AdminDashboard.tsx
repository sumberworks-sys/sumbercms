import {
  Archive,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Pencil,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type {
  AdminSessionInfo,
  CmsPage,
  ContactSubmission,
  DashboardStats,
  MediaAsset,
  SiteSettings,
  YouTubeVideo,
} from '../types/cms.ts';
import { toYouTubeEmbedUrl } from '../utils/youtube.ts';
import { AdminPageEditor } from './AdminPageEditor.tsx';
import { SafeImage } from './SafeImage.tsx';

type AdminTab =
  | 'dashboard'
  | 'pages'
  | 'media'
  | 'videos'
  | 'contacts'
  | 'backup'
  | 'settings';

interface AdminDashboardProps {
  session: AdminSessionInfo & { token: string };
  onSessionUpdate: (username: string) => void;
  onLogout: () => void;
  onViewPublic: () => void;
  onPublicDataChanged: () => void;
}

export function AdminDashboard({
  session,
  onSessionUpdate,
  onLogout,
  onViewPublic,
  onPublicDataChanged,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [pages, setPages] = useState<CmsPage[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [contacts, setContacts] = useState<ContactSubmission[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Page Editor state
  const [editingPage, setEditingPage] = useState<CmsPage | null | undefined>(undefined);
  const [pageSearch, setPageSearch] = useState('');
  const [pageFilter, setPageFilter] = useState<'all' | 'published' | 'draft'>('all');

  // Media state
  const [mediaFilter, setMediaFilter] = useState<'all' | 'images' | 'backgrounds'>('all');
  const [uploadCategory, setUploadCategory] = useState<'images' | 'backgrounds'>('images');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Video form state
  const [videoTitle, setVideoTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoDesc, setVideoDesc] = useState('');
  const [videoFeatured, setVideoFeatured] = useState(false);
  const [savingVideo, setSavingVideo] = useState(false);

  // Contact inspection state
  const [contactFilter, setContactFilter] = useState<'all' | 'unread' | 'read' | 'archived'>('all');
  const [selectedContact, setSelectedContact] = useState<ContactSubmission | null>(null);
  const [showRawXml, setShowRawXml] = useState(false);

  // Admin Account settings state
  const [accountUsername, setAccountUsername] = useState(session.username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);

  // Backup state
  const [restoringBackup, setRestoringBackup] = useState(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${session.token}`);
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes((init.method || 'GET').toUpperCase())) {
        headers.set('X-CSRF-Token', session.csrfToken);
      }
      const res = await fetch(url, { ...init, headers });
      if (res.status === 401) {
        onLogout();
      }
      return res;
    },
    [session.token, session.csrfToken, onLogout]
  );

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, pagesRes, mediaRes, videosRes, contactsRes, settingsRes] = await Promise.all([
        authFetch('/api/admin/dashboard'),
        authFetch('/api/admin/pages'),
        authFetch('/api/admin/media'),
        authFetch('/api/admin/videos'),
        authFetch('/api/admin/contacts'),
        authFetch('/api/admin/settings'),
      ]);

      if (dashRes.ok) setStats((await dashRes.json()) as DashboardStats);
      if (pagesRes.ok) setPages(((await pagesRes.json()) as { pages: CmsPage[] }).pages);
      if (mediaRes.ok) setMedia(((await mediaRes.json()) as { assets: MediaAsset[] }).assets);
      if (videosRes.ok) setVideos(((await videosRes.json()) as { videos: YouTubeVideo[] }).videos);
      if (contactsRes.ok) {
        setContacts(((await contactsRes.json()) as { contacts: ContactSubmission[] }).contacts);
      }
      if (settingsRes.ok) {
        setSettings(((await settingsRes.json()) as { settings: SiteSettings }).settings);
      }
    } catch {
      showToast('error', 'Failed to refresh admin data.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, showToast]);

  useEffect(() => {
    void loadAllAdminData();
  }, [loadAllAdminData]);

  /* ==================== HANDLERS ==================== */

  const handleUploadMedia = async (
    file: File,
    category: 'images' | 'backgrounds'
  ): Promise<MediaAsset> => {
    const formData = new FormData();
    formData.append('category', category);
    formData.append('file', file);

    const res = await authFetch('/api/admin/media/upload', {
      method: 'POST',
      body: formData,
    });
    const data = (await res.json()) as { asset?: MediaAsset; error?: string };
    if (!res.ok || !data.asset) {
      throw new Error(data.error || 'Image upload failed');
    }
    setMedia((prev) => [data.asset!, ...prev]);
    return data.asset;
  };

  const handleMediaInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingMedia(true);
    try {
      const asset = await handleUploadMedia(file, uploadCategory);
      showToast('success', `Uploaded ${asset.filename} to /assets/${asset.category}/`);
      void loadAllAdminData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleDeleteMedia = async (asset: MediaAsset) => {
    const res = await authFetch(`/api/admin/media/${asset.category}/${encodeURIComponent(asset.filename)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast('success', `Deleted ${asset.filename}`);
      await loadAllAdminData();
    } else {
      showToast('error', 'Unable to delete asset.');
    }
  };

  const handleSavePage = async (payload: Partial<CmsPage>, existingId?: string) => {
    const url = existingId ? `/api/admin/pages/${existingId}` : '/api/admin/pages';
    const method = existingId ? 'PUT' : 'POST';
    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { error?: string; page?: CmsPage };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to save page');
    }
    setEditingPage(undefined);
    showToast('success', existingId ? 'Page updated in pages.xml' : 'Page created in pages.xml');
    await loadAllAdminData();
    onPublicDataChanged();
  };

  const handleTogglePageStatus = async (page: CmsPage) => {
    const nextStatus = page.status === 'published' ? 'draft' : 'published';
    const res = await authFetch(`/api/admin/pages/${page.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      showToast('success', `Page "${page.title}" marked as ${nextStatus}.`);
      await loadAllAdminData();
      onPublicDataChanged();
    } else {
      showToast('error', 'Failed to update page status.');
    }
  };

  const handleDeletePage = async (page: CmsPage) => {
    const res = await authFetch(`/api/admin/pages/${page.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('success', `Deleted "${page.title}" from pages.xml`);
      await loadAllAdminData();
      onPublicDataChanged();
    } else {
      showToast('error', 'Failed to delete page.');
    }
  };

  const handleCreateVideo = async (e: FormEvent) => {
    e.preventDefault();
    setSavingVideo(true);
    try {
      const res = await authFetch('/api/admin/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: videoTitle,
          url: videoUrl,
          description: videoDesc,
          featured: videoFeatured,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast('error', data.error || 'Failed to add video');
        return;
      }
      setVideoTitle('');
      setVideoUrl('');
      setVideoDesc('');
      setVideoFeatured(false);
      showToast('success', 'YouTube video saved to videos.xml');
      await loadAllAdminData();
      onPublicDataChanged();
    } finally {
      setSavingVideo(false);
    }
  };

  const handleSetFeaturedVideo = async (video: YouTubeVideo) => {
    const res = await authFetch(`/api/admin/videos/${video.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ featured: true }),
    });
    if (res.ok) {
      showToast('success', `"${video.title}" set as homepage featured video.`);
      await loadAllAdminData();
      onPublicDataChanged();
    }
  };

  const handleDeleteVideo = async (video: YouTubeVideo) => {
    const res = await authFetch(`/api/admin/videos/${video.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('success', `Removed "${video.title}"`);
      await loadAllAdminData();
      onPublicDataChanged();
    }
  };

  const handleContactStatus = async (
    contact: ContactSubmission,
    status: 'unread' | 'read' | 'archived'
  ) => {
    const res = await authFetch(
      `/api/admin/contacts/${encodeURIComponent(contact.filename)}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      }
    );
    if (res.ok) {
      const data = (await res.json()) as { contact: ContactSubmission };
      setContacts((prev) =>
        prev.map((c) => (c.filename === contact.filename ? data.contact : c))
      );
      if (selectedContact?.filename === contact.filename) {
        setSelectedContact(data.contact);
      }
      void loadAllAdminData();
    }
  };

  const handleDownloadContactXml = async (contact: ContactSubmission) => {
    const res = await authFetch(
      `/api/admin/contacts/${encodeURIComponent(contact.filename)}/download`
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = contact.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteContact = async (contact: ContactSubmission) => {
    const res = await authFetch(
      `/api/admin/contacts/${encodeURIComponent(contact.filename)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      showToast('success', `Deleted ${contact.filename}`);
      if (selectedContact?.filename === contact.filename) {
        setSelectedContact(null);
      }
      await loadAllAdminData();
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const res = await authFetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = (await res.json()) as { settings?: SiteSettings; error?: string };
      if (!res.ok) {
        showToast('error', data.error || 'Failed to save settings');
        return;
      }
      if (data.settings) setSettings(data.settings);
      showToast('success', 'Website configuration saved to settings.xml');
      onPublicDataChanged();
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const res = await authFetch('/api/admin/account', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          newUsername: accountUsername,
          newPassword: newPassword || undefined,
        }),
      });
      const data = (await res.json()) as { username?: string; message?: string; error?: string };
      if (!res.ok) {
        showToast('error', data.error || 'Failed to update admin account');
        return;
      }
      if (data.username) {
        onSessionUpdate(data.username);
        setAccountUsername(data.username);
      }
      setCurrentPassword('');
      setNewPassword('');
      showToast('success', data.message || 'Admin credentials updated in admin.xml');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleExportBackup = async () => {
    const res = await authFetch('/api/admin/backup/export');
    if (!res.ok) {
      showToast('error', 'Failed to export backup.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xml-cms-backup-${new Date().toISOString().slice(0, 10)}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Backup ZIP archive downloaded.');
  };

  const handleRestoreBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoringBackup(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await authFetch('/api/admin/backup/restore', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        showToast('error', data.error || 'Restore failed.');
        return;
      }
      showToast('success', data.message || 'Backup restored.');
      await loadAllAdminData();
      onPublicDataChanged();
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleLogoutClick = async () => {
    try {
      await authFetch('/api/admin/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    onLogout();
  };

  /* ==================== DERIVED FILTERS ==================== */

  const filteredPages = pages.filter((p) => {
    if (pageFilter !== 'all' && p.status !== pageFilter) return false;
    if (pageSearch.trim()) {
      const q = pageSearch.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.heading.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredMedia = media.filter((m) =>
    mediaFilter === 'all' ? true : m.category === mediaFilter
  );

  const filteredContacts = contacts.filter((c) =>
    contactFilter === 'all' ? true : c.status === contactFilter
  );

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'pages', label: 'Manage Pages', icon: FileText },
    { id: 'media', label: 'Manage Images', icon: ImageIcon },
    { id: 'videos', label: 'YouTube Videos', icon: Video },
    { id: 'contacts', label: 'Contact Messages', icon: Mail },
    { id: 'backup', label: 'Backup & Restore', icon: FolderArchive },
    { id: 'settings', label: 'Admin Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex bg-slate-100 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[260px] shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="px-6 py-5 border-b border-slate-200">
          <p className="font-display text-lg font-bold tracking-tight text-slate-900">
            {settings?.siteName || 'XML CMS'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Administration Console</p>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setEditingPage(undefined);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'contacts' && stats && stats.unreadMessages > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-blue-300' : 'text-blue-700 font-semibold'
                    }`}
                  >
                    {stats.unreadMessages}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => void handleLogoutClick()}
            className="flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 flex w-[260px] flex-col bg-white border-r border-slate-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <span className="font-display text-base font-bold">Admin Menu</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setEditingPage(undefined);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-medium ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => void handleLogoutClick()}
                className="flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-700"
              aria-label="Open admin menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span>Admin</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500">
              Signed in as <strong className="text-slate-800">{session.username}</strong>
            </span>
            <button
              type="button"
              onClick={onViewPublic}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>View Public Site</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Toast Feedback */}
        {toast && (
          <div className="px-6 pt-4">
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                toast.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{toast.text}</span>
              </div>
              <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">
          {loading && !stats ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse" />
                ))}
              </div>
              <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
            </div>
          ) : (
            <>
              {/* ==================== 1. DASHBOARD OVERVIEW ==================== */}
              {activeTab === 'dashboard' && stats && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">Published Pages</p>
                      <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
                        {stats.publishedPages}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">Live in navigation</p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">Draft Pages</p>
                      <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
                        {stats.draftPages}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">Stored in pages.xml</p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">Contact Messages</p>
                      <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
                        {stats.totalMessages}
                      </p>
                      <p className="mt-1 text-xs text-blue-700 font-medium tabular-nums">
                        {stats.unreadMessages} unread XML files
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">Media Assets</p>
                      <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
                        {stats.totalMedia}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 tabular-nums">
                        {stats.totalVideos} YouTube videos
                      </p>
                    </div>
                  </div>

                  {/* Latest Contact Submissions */}
                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                      <div>
                        <h2 className="font-display text-lg font-bold text-slate-900">
                          Latest Contact Submissions
                        </h2>
                        <p className="text-xs text-slate-500">
                          Individual XML records stored in /data/contacts/
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('contacts')}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        Manage All Messages
                      </button>
                    </div>

                    {stats.latestMessages.length === 0 ? (
                      <div className="p-8 text-center text-sm text-slate-500">
                        No contact submissions recorded yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <tr>
                              <th className="px-6 py-3">Sender</th>
                              <th className="px-6 py-3">Email</th>
                              <th className="px-6 py-3">XML File</th>
                              <th className="px-6 py-3">Date & Time</th>
                              <th className="px-6 py-3 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {stats.latestMessages.map((msg) => (
                              <tr
                                key={msg.filename}
                                onClick={() => {
                                  setSelectedContact(msg);
                                  setActiveTab('contacts');
                                }}
                                className="hover:bg-slate-50 cursor-pointer"
                              >
                                <td className="px-6 py-3.5 font-medium text-slate-900">{msg.name}</td>
                                <td className="px-6 py-3.5 text-slate-600">{msg.email}</td>
                                <td className="px-6 py-3.5 font-mono text-xs text-slate-600">
                                  {msg.filename}
                                </td>
                                <td className="px-6 py-3.5 font-mono text-xs text-slate-500 tabular-nums">
                                  {msg.submissionDate} {msg.submissionTime}
                                </td>
                                <td className="px-6 py-3.5 text-right text-xs font-medium">
                                  <span
                                    className={
                                      msg.status === 'unread'
                                        ? 'text-blue-700'
                                        : 'text-slate-500'
                                    }
                                  >
                                    {msg.status === 'unread' ? 'Unread' : 'Read'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ==================== 2. MANAGE PAGES (CRUD) ==================== */}
              {activeTab === 'pages' && (
                <>
                  {editingPage !== undefined ? (
                    <AdminPageEditor
                      initialPage={editingPage}
                      mediaAssets={media}
                      onUploadMedia={handleUploadMedia}
                      onSave={handleSavePage}
                      onCancel={() => setEditingPage(undefined)}
                    />
                  ) : (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h1 className="font-display text-2xl font-bold text-slate-900">
                            Manage Pages
                          </h1>
                          <p className="text-sm text-slate-500">
                            Create, edit, preview, publish, or remove dynamic website pages in pages.xml.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingPage(null)}
                          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="h-4 w-4" />
                          <span>New Page</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                        <div className="relative flex-1 min-w-[220px]">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <input
                            type="text"
                            value={pageSearch}
                            onChange={(e) => setPageSearch(e.target.value)}
                            placeholder="Search pages by title or slug..."
                            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                          {(['all', 'published', 'draft'] as const).map((tab) => (
                            <button
                              key={tab}
                              type="button"
                              onClick={() => setPageFilter(tab)}
                              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                                pageFilter === tab
                                  ? 'bg-white text-slate-900 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {tab}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        {filteredPages.length === 0 ? (
                          <div className="p-12 text-center">
                            <p className="text-sm text-slate-600">No pages match your filter.</p>
                            <button
                              type="button"
                              onClick={() => setEditingPage(null)}
                              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Create First Page</span>
                            </button>
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                                <tr>
                                  <th className="px-5 py-3">Order</th>
                                  <th className="px-5 py-3">Page Title & Slug</th>
                                  <th className="px-5 py-3">Status</th>
                                  <th className="px-5 py-3">Updated</th>
                                  <th className="px-5 py-3 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {filteredPages.map((page) => (
                                  <tr key={page.id} className="hover:bg-slate-50">
                                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500 tabular-nums">
                                      {page.displayOrder}
                                    </td>
                                    <td className="px-5 py-3.5">
                                      <p className="font-semibold text-slate-900">{page.title}</p>
                                      <p className="font-mono text-xs text-slate-500">
                                        /page/{page.slug}
                                      </p>
                                    </td>
                                    <td className="px-5 py-3.5">
                                      <button
                                        type="button"
                                        onClick={() => void handleTogglePageStatus(page)}
                                        className={`text-xs font-semibold cursor-pointer ${
                                          page.status === 'published'
                                            ? 'text-emerald-700 hover:underline'
                                            : 'text-amber-700 hover:underline'
                                        }`}
                                      >
                                        {page.status === 'published' ? 'Published' : 'Draft'}
                                      </button>
                                    </td>
                                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500 tabular-nums">
                                      {page.updatedAt.slice(0, 10)}
                                    </td>
                                    <td className="px-5 py-3.5 text-right">
                                      <div className="inline-flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setEditingPage(page)}
                                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                          <span>Edit</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleDeletePage(page)}
                                          className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                          <span>Delete</span>
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ==================== 3. MANAGE IMAGES (MEDIA LIBRARY) ==================== */}
              {activeTab === 'media' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-slate-900">
                        Manage Images & Media Library
                      </h1>
                      <p className="text-sm text-slate-500">
                        Uploaded JPG, PNG, WebP, and GIF images validated by binary header and stored in /assets/.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={uploadCategory}
                        onChange={(e) =>
                          setUploadCategory(e.target.value as 'images' | 'backgrounds')
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                      >
                        <option value="images">Folder: /assets/images</option>
                        <option value="backgrounds">Folder: /assets/backgrounds</option>
                      </select>
                      <label className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer whitespace-nowrap">
                        <Upload className="h-4 w-4" />
                        <span>{uploadingMedia ? 'Uploading...' : 'Upload Image'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => void handleMediaInputChange(e)}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 rounded-lg bg-white border border-slate-200 p-1 w-fit">
                    {(['all', 'images', 'backgrounds'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setMediaFilter(cat)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                          mediaFilter === cat
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredMedia.map((asset) => (
                      <div
                        key={asset.url}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                      >
                        <SafeImage
                          src={asset.url}
                          alt={asset.filename}
                          className="aspect-[4/3] w-full object-cover bg-slate-100"
                        />
                        <div className="p-4">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {asset.filename}
                          </p>
                          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                            <span>/{asset.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {(asset.sizeBytes / 1024).toFixed(1)} KB
                            </span>
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(asset.url);
                                showToast('success', `Copied path: ${asset.url}`);
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-blue-700 cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy URL</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteMedia(asset)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ==================== 4. YOUTUBE VIDEOS ==================== */}
              {activeTab === 'videos' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-slate-900">
                      YouTube Video Integration
                    </h1>
                    <p className="text-sm text-slate-500">
                      Manage trusted YouTube video links stored in videos.xml for homepage playback.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                    <form
                      onSubmit={handleCreateVideo}
                      className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                    >
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        Add YouTube Video
                      </h2>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Video Title
                        </label>
                        <input
                          type="text"
                          required
                          value={videoTitle}
                          onChange={(e) => setVideoTitle(e.target.value)}
                          placeholder="e.g. Studio Walkthrough Film"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          YouTube URL
                        </label>
                        <input
                          type="url"
                          required
                          value={videoUrl}
                          onChange={(e) => setVideoUrl(e.target.value)}
                          placeholder="https://www.youtube.com/watch?v=..."
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Description
                        </label>
                        <textarea
                          rows={3}
                          value={videoDesc}
                          onChange={(e) => setVideoDesc(e.target.value)}
                          placeholder="Short summary displayed beside the video player"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={videoFeatured}
                          onChange={(e) => setVideoFeatured(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        <span>Set as featured homepage video</span>
                      </label>
                      <button
                        type="submit"
                        disabled={savingVideo}
                        className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                      >
                        {savingVideo ? 'Saving...' : 'Save YouTube Video'}
                      </button>
                    </form>

                    <div className="lg:col-span-7 space-y-4">
                      {videos.map((vid) => {
                        const embed = toYouTubeEmbedUrl(vid.url);
                        return (
                          <div
                            key={vid.id}
                            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2 text-xs text-slate-500">
                                  <span>{vid.featured ? 'Featured on Homepage' : 'Library Video'}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">{vid.embedId}</span>
                                </div>
                                <h3 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                                  {vid.title}
                                </h3>
                              </div>
                              <div className="flex items-center gap-2">
                                {!vid.featured && (
                                  <button
                                    type="button"
                                    onClick={() => void handleSetFeaturedVideo(vid)}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                  >
                                    <Star className="h-3.5 w-3.5" />
                                    <span>Feature</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteVideo(vid)}
                                  className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>

                            {embed && (
                              <div className="aspect-video w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                                <iframe
                                  src={embed}
                                  title={vid.title}
                                  className="h-full w-full"
                                  allowFullScreen
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== 5. CONTACT MESSAGES (INDIVIDUAL XML FILES) ==================== */}
              {activeTab === 'contacts' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-slate-900">
                        Contact Messages
                      </h1>
                      <p className="text-sm text-slate-500">
                        Each submission is stored as an individual XML file in /data/contacts/.
                      </p>
                    </div>

                    <div className="flex items-center gap-1 rounded-lg bg-white border border-slate-200 p-1">
                      {(['all', 'unread', 'read', 'archived'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setContactFilter(st)}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                            contactFilter === st
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                    <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
                      {filteredContacts.length === 0 ? (
                        <div className="p-10 text-center text-sm text-slate-500">
                          No contact submissions match this filter.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {filteredContacts.map((c) => {
                            const selected = selectedContact?.filename === c.filename;
                            return (
                              <button
                                key={c.filename}
                                type="button"
                                onClick={() => {
                                  setSelectedContact(c);
                                  setShowRawXml(false);
                                  if (c.status === 'unread') {
                                    void handleContactStatus(c, 'read');
                                  }
                                }}
                                className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                                  selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`text-sm ${
                                      c.status === 'unread'
                                        ? 'font-bold text-slate-900'
                                        : 'font-medium text-slate-800'
                                    }`}
                                  >
                                    {c.name}
                                  </span>
                                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                                    {c.submissionDate} {c.submissionTime}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs text-slate-600 truncate">{c.email}</p>
                                <p className="mt-1.5 font-mono text-[11px] text-slate-400 truncate">
                                  {c.filename}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6">
                      {!selectedContact ? (
                        <div className="py-16 text-center text-sm text-slate-500">
                          Select a contact submission to inspect its details and XML file.
                        </div>
                      ) : (
                        <div className="space-y-5">
                          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                            <div>
                              <h2 className="font-display text-xl font-bold text-slate-900">
                                {selectedContact.name}
                              </h2>
                              <p className="font-mono text-xs text-slate-500 mt-1">
                                {selectedContact.filename}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setShowRawXml((v) => !v)}
                                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <FileCode2 className="h-3.5 w-3.5" />
                                <span>{showRawXml ? 'View Formatted' : 'View XML'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDownloadContactXml(selectedContact)}
                                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>XML</span>
                              </button>
                            </div>
                          </div>

                          {showRawXml ? (
                            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                              {selectedContact.rawXml}
                            </pre>
                          ) : (
                            <div className="space-y-4 text-sm">
                              <div className="grid grid-cols-2 gap-4">
                                <div>
                                  <p className="text-xs text-slate-500">Telephone</p>
                                  <p className="font-medium text-slate-900 tabular-nums mt-0.5">
                                    {selectedContact.telephone}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs text-slate-500">Email</p>
                                  <p className="font-medium text-slate-900 mt-0.5">
                                    {selectedContact.email}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs text-slate-500">Submitted</p>
                                  <p className="font-mono text-xs text-slate-700 tabular-nums mt-0.5">
                                    {selectedContact.submissionDate} {selectedContact.submissionTime}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs text-slate-500">Status</p>
                                  <p className="font-medium capitalize text-slate-900 mt-0.5">
                                    {selectedContact.status}
                                  </p>
                                </div>
                              </div>

                              <div className="pt-3 border-t border-slate-100">
                                <p className="text-xs text-slate-500 mb-1.5">Message</p>
                                <p className="leading-relaxed text-slate-800 whitespace-pre-line">
                                  {selectedContact.description}
                                </p>
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleContactStatus(
                                    selectedContact,
                                    selectedContact.status === 'archived' ? 'read' : 'archived'
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Archive className="h-3.5 w-3.5" />
                                <span>
                                  {selectedContact.status === 'archived' ? 'Unarchive' : 'Archive'}
                                </span>
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteContact(selectedContact)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete XML File</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== 6. BACKUP & RESTORE ==================== */}
              {activeTab === 'backup' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-slate-900">
                      Backup & Restore
                    </h1>
                    <p className="text-sm text-slate-500">
                      Download a complete archive of your XML database and uploaded media assets, or restore from a previous backup.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
                      <div>
                        <h2 className="font-display text-lg font-bold text-slate-900">
                          Export Complete XML Backup
                        </h2>
                        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                          Packages <span className="font-mono text-xs">/data/*.xml</span>,{' '}
                          <span className="font-mono text-xs">/data/contacts/*.xml</span>, and all uploaded images in{' '}
                          <span className="font-mono text-xs">/assets/</span> into a single downloadable ZIP archive.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleExportBackup()}
                        className="mt-6 inline-flex w-fit items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
                      >
                        <Download className="h-4 w-4" />
                        <span>Download Backup (.zip)</span>
                      </button>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
                      <div>
                        <h2 className="font-display text-lg font-bold text-slate-900">
                          Restore From Backup Archive
                        </h2>
                        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                          Upload a previously exported ZIP backup. All XML documents are validated against malformed syntax and external entity injection before writing.
                        </p>
                      </div>
                      <label className="mt-6 inline-flex w-fit items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                        <Upload className="h-4 w-4" />
                        <span>{restoringBackup ? 'Restoring...' : 'Upload Backup (.zip)'}</span>
                        <input
                          type="file"
                          accept=".zip,application/zip"
                          className="hidden"
                          onChange={(e) => void handleRestoreBackup(e)}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== 7. ADMIN SETTINGS & ACCOUNT ==================== */}
              {activeTab === 'settings' && settings && (
                <div className="space-y-8">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-slate-900">
                      Admin & Website Settings
                    </h1>
                    <p className="text-sm text-slate-500">
                      Configure site metadata in settings.xml and manage administrator credentials in admin.xml.
                    </p>
                  </div>

                  {/* Website Settings Form */}
                  <form
                    onSubmit={handleSaveSettings}
                    className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6"
                  >
                    <h2 className="font-display text-lg font-bold text-slate-900 border-b border-slate-200 pb-3">
                      Public Website Configuration (settings.xml)
                    </h2>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Website Name
                        </label>
                        <input
                          type="text"
                          required
                          value={settings.siteName}
                          onChange={(e) =>
                            setSettings({ ...settings, siteName: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Tagline
                        </label>
                        <input
                          type="text"
                          value={settings.tagline}
                          onChange={(e) =>
                            setSettings({ ...settings, tagline: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Homepage Hero Heading
                        </label>
                        <input
                          type="text"
                          value={settings.heroHeading}
                          onChange={(e) =>
                            setSettings({ ...settings, heroHeading: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Homepage Hero Introduction
                        </label>
                        <textarea
                          rows={2}
                          value={settings.heroSubheading}
                          onChange={(e) =>
                            setSettings({ ...settings, heroSubheading: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Hero Background Asset Path
                        </label>
                        <select
                          value={settings.heroBackground}
                          onChange={(e) =>
                            setSettings({ ...settings, heroBackground: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm"
                        >
                          <option value="">Select background asset</option>
                          {media.map((m) => (
                            <option key={m.url} value={m.url}>
                              {m.category}/{m.filename}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Hero CTA Label
                        </label>
                        <input
                          type="text"
                          value={settings.heroCtaLabel}
                          onChange={(e) =>
                            setSettings({ ...settings, heroCtaLabel: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 pt-4 border-t border-slate-200">
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Contact Email
                        </label>
                        <input
                          type="email"
                          value={settings.contactEmail}
                          onChange={(e) =>
                            setSettings({ ...settings, contactEmail: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Contact Phone
                        </label>
                        <input
                          type="text"
                          value={settings.contactPhone}
                          onChange={(e) =>
                            setSettings({ ...settings, contactPhone: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Office Address
                        </label>
                        <input
                          type="text"
                          value={settings.contactAddress}
                          onChange={(e) =>
                            setSettings({ ...settings, contactAddress: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-4 border-t border-slate-200">
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Homepage SEO Title
                        </label>
                        <input
                          type="text"
                          value={settings.seoTitle}
                          onChange={(e) =>
                            setSettings({ ...settings, seoTitle: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Footer Notice
                        </label>
                        <input
                          type="text"
                          value={settings.footerNote}
                          onChange={(e) =>
                            setSettings({ ...settings, footerNote: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                      >
                        {savingSettings ? 'Saving...' : 'Save Website Settings'}
                      </button>
                    </div>
                  </form>

                  {/* Admin Account Credentials Form */}
                  <form
                    onSubmit={handleSaveAccount}
                    className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5"
                  >
                    <h2 className="font-display text-lg font-bold text-slate-900 border-b border-slate-200 pb-3">
                      Administrator Account & Password (admin.xml)
                    </h2>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Admin Username
                        </label>
                        <input
                          type="text"
                          required
                          value={accountUsername}
                          onChange={(e) => setAccountUsername(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          Current Password
                        </label>
                        <input
                          type="password"
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Required to verify identity"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1">
                          New Password (Optional)
                        </label>
                        <input
                          type="password"
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Leave blank to keep current"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingAccount}
                        className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                      >
                        {savingAccount ? 'Updating Hash...' : 'Update Admin Credentials'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
