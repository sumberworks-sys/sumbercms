import { useCallback, useEffect, useState } from 'react';
import { AdminAuth } from './components/AdminAuth.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { PublicSite } from './components/PublicSite.tsx';
import type { AdminSessionInfo, CmsPage, SiteSettings, YouTubeVideo } from './types/cms.ts';

function normalizeRoute(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '') || '/';
  return cleaned;
}

export default function App() {
  const [route, setRoute] = useState<string>(() => normalizeRoute(window.location.pathname));
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [pages, setPages] = useState<CmsPage[]>([]);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);

  // Admin session kept strictly in React memory (never localStorage/sessionStorage)
  const [adminSession, setAdminSession] = useState<(AdminSessionInfo & { token: string }) | null>(
    null
  );

  const loadPublicSite = useCallback(async () => {
    try {
      const res = await fetch('/api/public/site');
      if (res.ok) {
        const data = (await res.json()) as {
          settings: SiteSettings;
          pages: CmsPage[];
          videos: YouTubeVideo[];
        };
        setSettings(data.settings);
        setPages(data.pages);
        setVideos(data.videos);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicSite();
  }, [loadPublicSite]);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(normalizeRoute(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((targetPath: string) => {
    const next = normalizeRoute(targetPath);
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  if (route === '/admin' || route.startsWith('/admin/')) {
    if (!adminSession) {
      return (
        <AdminAuth
          onAuthenticated={(sess) => setAdminSession(sess)}
          onReturnPublic={() => navigate('/')}
        />
      );
    }

    return (
      <AdminDashboard
        session={adminSession}
        onSessionUpdate={(username) =>
          setAdminSession((prev) => (prev ? { ...prev, username } : null))
        }
        onLogout={() => setAdminSession(null)}
        onViewPublic={() => navigate('/')}
        onPublicDataChanged={() => void loadPublicSite()}
      />
    );
  }

  if (loadingPublic || !settings) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-8 w-8 rounded-full border-2 border-slate-300 border-t-blue-700 animate-spin" />
          <p className="text-sm text-slate-500">Loading XML content...</p>
        </div>
      </div>
    );
  }

  return (
    <PublicSite
      settings={settings}
      pages={pages}
      videos={videos}
      currentRoute={route}
      onNavigate={navigate}
    />
  );
}
