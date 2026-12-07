import { ArrowLeft, ArrowRight, Mail, MapPin, Phone, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CmsPage, SiteSettings, YouTubeVideo } from '../types/cms.ts';
import { toYouTubeEmbedUrl } from '../utils/youtube.ts';
import { ContactForm } from './ContactForm.tsx';
import { PublicHeader } from './PublicHeader.tsx';
import { SafeImage } from './SafeImage.tsx';

interface PublicSiteProps {
  settings: SiteSettings;
  pages: CmsPage[];
  videos: YouTubeVideo[];
  currentRoute: string;
  onNavigate: (path: string) => void;
}

export function PublicSite({
  settings,
  pages,
  videos,
  currentRoute,
  onNavigate,
}: PublicSiteProps) {
  const isContactPage = currentRoute === '/contact';
  const pageMatch = currentRoute.startsWith('/page/')
    ? currentRoute.slice('/page/'.length)
    : null;
  const activePage = pageMatch ? pages.find((p) => p.slug === pageMatch) : null;

  const featuredVideo =
    videos.find((v) => v.featured) ??
    videos[0] ??
    (settings.featuredYoutubeUrl
      ? {
          id: 'settings-featured',
          title: settings.featuredYoutubeTitle || 'Featured Video',
          url: settings.featuredYoutubeUrl,
          embedId: '',
          description: '',
          featured: true,
          displayOrder: 1,
          createdAt: '',
        }
      : null);

  const [selectedVideoId, setSelectedVideoId] = useState<string>(featuredVideo?.id || '');

  useEffect(() => {
    if (featuredVideo && !videos.some((v) => v.id === selectedVideoId)) {
      setSelectedVideoId(featuredVideo.id);
    }
  }, [featuredVideo, videos, selectedVideoId]);

  const currentVideo =
    videos.find((v) => v.id === selectedVideoId) ?? featuredVideo;
  const currentVideoEmbed = currentVideo ? toYouTubeEmbedUrl(currentVideo.url) : null;

  // Dynamic SEO updates from XML metadata
  useEffect(() => {
    if (activePage) {
      document.title = activePage.seoTitle || `${activePage.title} — ${settings.siteName}`;
      const descEl = document.querySelector('meta[name="description"]');
      if (descEl && activePage.seoDescription) {
        descEl.setAttribute('content', activePage.seoDescription);
      }
    } else if (isContactPage) {
      document.title = `Contact — ${settings.siteName}`;
    } else {
      document.title = settings.seoTitle || settings.siteName;
      const descEl = document.querySelector('meta[name="description"]');
      if (descEl && settings.seoDescription) {
        descEl.setAttribute('content', settings.seoDescription);
      }
    }
  }, [activePage, isContactPage, settings]);

  const handleCtaClick = () => {
    if (settings.heroCtaTarget === '#contact') {
      const el = document.getElementById('contact');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      onNavigate('/contact');
      return;
    }
    if (settings.heroCtaTarget.startsWith('/')) {
      onNavigate(settings.heroCtaTarget);
      return;
    }
    onNavigate('/contact');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <PublicHeader
        siteName={settings.siteName}
        pages={pages}
        currentRoute={currentRoute}
        onNavigate={onNavigate}
      />

      <main className="flex-1">
        {/* ==================== DYNAMIC PAGE VIEW ==================== */}
        {pageMatch && activePage ? (
          <article>
            {/* Page Custom Background Hero */}
            <section className="relative overflow-hidden bg-slate-900">
              <div className="absolute inset-0">
                <SafeImage
                  src={activePage.backgroundImage || settings.heroBackground}
                  alt={activePage.title}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/30" />
              </div>

              <div className="relative mx-auto max-w-6xl px-6 py-20 sm:py-28 text-white">
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back to Home</span>
                </button>

                <div className="flex items-center gap-2 text-xs text-slate-300 tracking-wide mb-3">
                  <span>{activePage.title}</span>
                  <span aria-hidden="true">·</span>
                  <span>Published Page</span>
                </div>

                <h1
                  className="font-display font-bold tracking-tight text-white max-w-3xl"
                  style={{
                    fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                    lineHeight: 1.08,
                    textWrap: 'balance',
                  }}
                >
                  {activePage.heading || activePage.title}
                </h1>
              </div>
            </section>

            {/* Page Body & Main Image */}
            <section className="mx-auto max-w-6xl px-6 py-16">
              <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 items-start">
                <div className="lg:col-span-5 space-y-5">
                  {activePage.description
                    .split(/\n\s*\n/)
                    .filter(Boolean)
                    .map((para, idx) => (
                      <p
                        key={idx}
                        className="text-base leading-relaxed text-slate-700 whitespace-pre-line"
                      >
                        {para}
                      </p>
                    ))}

                  <div className="pt-4 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => onNavigate('/contact')}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors cursor-pointer"
                    >
                      <span>Inquire About This Work</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7">
                  {activePage.mainImage && (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <SafeImage
                        src={activePage.mainImage}
                        alt={activePage.heading || activePage.title}
                        className="aspect-[4/3] w-full object-cover"
                        fallbackTitle={activePage.title}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Gallery Images */}
              {activePage.galleryImages.length > 0 && (
                <div className="mt-16 pt-12 border-t border-slate-200">
                  <h2 className="font-display text-2xl font-semibold text-slate-900 mb-6">
                    Visual Studies
                  </h2>
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {activePage.galleryImages.map((imgUrl, idx) => (
                      <div
                        key={`${imgUrl}-${idx}`}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                      >
                        <SafeImage
                          src={imgUrl}
                          alt={`${activePage.title} detail ${idx + 1}`}
                          className="aspect-[4/3] w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Page YouTube Video */}
              {activePage.youtubeUrl && toYouTubeEmbedUrl(activePage.youtubeUrl) && (
                <div className="mt-16 pt-12 border-t border-slate-200">
                  <h2 className="font-display text-2xl font-semibold text-slate-900 mb-6">
                    Project Film
                  </h2>
                  <div className="aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                    <iframe
                      src={toYouTubeEmbedUrl(activePage.youtubeUrl) ?? ''}
                      title={`${activePage.title} video`}
                      className="h-full w-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                </div>
              )}
            </section>
          </article>
        ) : pageMatch && !activePage ? (
          <section className="mx-auto max-w-3xl px-6 py-24 text-center">
            <h1 className="font-display text-3xl font-bold text-slate-900">Page Not Found</h1>
            <p className="mt-3 text-slate-600">
              The requested page does not exist or is currently saved as an unpublished draft.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Return to Home</span>
            </button>
          </section>
        ) : isContactPage ? (
          /* ==================== DEDICATED CONTACT PAGE ==================== */
          <section className="mx-auto max-w-6xl px-6 py-16">
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 items-start">
              <div className="lg:col-span-5">
                <p className="text-sm font-medium text-blue-700">Direct Inquiry</p>
                <h1
                  className="mt-2 font-display font-bold tracking-tight text-slate-900"
                  style={{ fontSize: 'clamp(2.25rem, 3.5vw, 3rem)', lineHeight: 1.1 }}
                >
                  Start a conversation with our team.
                </h1>
                <p className="mt-4 text-base leading-relaxed text-slate-600">
                  Share your project brief, schedule requirements, or technical questions. Every submission is verified and securely stored as a dedicated XML record.
                </p>

                <div className="mt-8 space-y-4 border-t border-slate-200 pt-6 text-sm text-slate-700">
                  {settings.contactEmail && (
                    <div className="flex items-center gap-3">
                      <Mail className="h-4 w-4 text-slate-500 shrink-0" />
                      <span>{settings.contactEmail}</span>
                    </div>
                  )}
                  {settings.contactPhone && (
                    <div className="flex items-center gap-3">
                      <Phone className="h-4 w-4 text-slate-500 shrink-0" />
                      <span className="tabular-nums">{settings.contactPhone}</span>
                    </div>
                  )}
                  {settings.contactAddress && (
                    <div className="flex items-start gap-3">
                      <MapPin className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                      <span>{settings.contactAddress}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-7">
                <ContactForm />
              </div>
            </div>
          </section>
        ) : (
          /* ==================== PUBLIC HOMEPAGE ==================== */
          <>
            {/* 1. Hero Section with Background Image */}
            <section className="relative overflow-hidden bg-slate-950">
              <div className="absolute inset-0">
                <SafeImage
                  src={settings.heroBackground}
                  alt={settings.siteName}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-slate-950/25" />
              </div>

              <div className="relative mx-auto max-w-6xl px-6 py-24 sm:py-32 lg:py-40">
                <p className="text-sm font-medium text-slate-200 tracking-wide mb-3">
                  {settings.tagline}
                </p>
                <h1
                  className="font-display font-bold tracking-tight text-white max-w-3xl"
                  style={{
                    fontSize: 'clamp(2.25rem, 4vw, 3.75rem)',
                    lineHeight: 1.06,
                    textWrap: 'balance',
                  }}
                >
                  {settings.heroHeading}
                </h1>
                <p className="mt-5 max-w-2xl text-base sm:text-lg leading-relaxed text-slate-200">
                  {settings.heroSubheading}
                </p>
                <div className="mt-8">
                  <button
                    type="button"
                    onClick={handleCtaClick}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-6 py-3.5 text-sm font-semibold text-white hover:bg-blue-600 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{settings.heroCtaLabel || 'Contact Us'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </section>

            {/* 2. Dynamic Pages Showcase */}
            <section className="mx-auto max-w-6xl px-6 py-20">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-slate-200">
                <div>
                  <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                    Selected Works & Pages
                  </h2>
                  <p className="mt-2 text-base text-slate-600 max-w-2xl">
                    Published pages managed dynamically through the XML content repository.
                  </p>
                </div>
                <span className="text-sm text-slate-500 tabular-nums whitespace-nowrap">
                  {pages.length} Published {pages.length === 1 ? 'Page' : 'Pages'}
                </span>
              </div>

              {pages.length === 0 ? (
                <div className="mt-10 rounded-xl border border-slate-200 bg-white p-12 text-center">
                  <p className="text-slate-600">No published pages yet. Create and publish pages from the Admin Panel.</p>
                </div>
              ) : (
                <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2">
                  {pages.map((page, index) => {
                    const isFeaturedFirst = index === 0 && pages.length % 2 === 1;
                    return (
                      <article
                        key={page.id}
                        className={`group overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-300 ${
                          isFeaturedFirst ? 'lg:col-span-2 grid grid-cols-1 lg:grid-cols-12 items-stretch' : 'flex flex-col'
                        }`}
                      >
                        <div
                          className={
                            isFeaturedFirst
                              ? 'lg:col-span-7 overflow-hidden bg-slate-100'
                              : 'overflow-hidden bg-slate-100'
                          }
                        >
                          <SafeImage
                            src={page.mainImage || page.backgroundImage}
                            alt={page.title}
                            fallbackTitle={page.title}
                            className={
                              isFeaturedFirst
                                ? 'h-64 w-full object-cover lg:h-full transition-transform duration-300 group-hover:scale-[1.02]'
                                : 'aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]'
                            }
                          />
                        </div>

                        <div
                          className={`flex flex-col justify-between p-6 sm:p-8 ${
                            isFeaturedFirst ? 'lg:col-span-5' : 'flex-1'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                              <span className="tabular-nums">
                                {String(index + 1).padStart(2, '0')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{page.title}</span>
                            </div>

                            <h3 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                              {page.heading || page.title}
                            </h3>

                            <p className="mt-3 text-sm leading-relaxed text-slate-600 line-clamp-3">
                              {page.description}
                            </p>
                          </div>

                          <div className="mt-6 pt-4 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => onNavigate(`/page/${page.slug}`)}
                              className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 hover:text-blue-700 transition-colors cursor-pointer"
                            >
                              <span>Read Full Page</span>
                              <ArrowRight className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 3. YouTube Video Section */}
            {currentVideo && currentVideoEmbed && (
              <section className="border-y border-slate-200 bg-white py-20">
                <div className="mx-auto max-w-6xl px-6">
                  <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-start">
                    <div className="lg:col-span-4">
                      <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                        Studio Films
                      </h2>
                      <p className="mt-3 text-base text-slate-600 leading-relaxed">
                        {currentVideo.description ||
                          'Watch architectural walkthroughs and material studies curated by the studio.'}
                      </p>

                      {videos.length > 1 && (
                        <div className="mt-6 space-y-2 border-t border-slate-200 pt-5">
                          {videos.map((vid) => {
                            const active = vid.id === currentVideo.id;
                            return (
                              <button
                                key={vid.id}
                                type="button"
                                onClick={() => setSelectedVideoId(vid.id)}
                                className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer ${
                                  active
                                    ? 'border-blue-700 bg-blue-50/70 font-semibold text-blue-900'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                <Play className="h-4 w-4 shrink-0" />
                                <span className="truncate">{vid.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-8">
                      <div className="aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                        <iframe
                          src={currentVideoEmbed}
                          title={currentVideo.title}
                          className="h-full w-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                      <p className="mt-3 text-sm font-medium text-slate-800">
                        {currentVideo.title}
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* 4. About & Contact Section */}
            <section id="contact" className="mx-auto max-w-6xl px-6 py-20">
              <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 items-start">
                <div className="lg:col-span-5">
                  <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                    {settings.aboutTitle || 'About Our Practice'}
                  </h2>
                  <p className="mt-4 text-base leading-relaxed text-slate-600 whitespace-pre-line">
                    {settings.aboutBody}
                  </p>

                  <div className="mt-8 space-y-4 border-t border-slate-200 pt-6 text-sm text-slate-700">
                    {settings.contactEmail && (
                      <div className="flex items-center gap-3">
                        <Mail className="h-4 w-4 text-slate-500 shrink-0" />
                        <span>{settings.contactEmail}</span>
                      </div>
                    )}
                    {settings.contactPhone && (
                      <div className="flex items-center gap-3">
                        <Phone className="h-4 w-4 text-slate-500 shrink-0" />
                        <span className="tabular-nums">{settings.contactPhone}</span>
                      </div>
                    )}
                    {settings.contactAddress && (
                      <div className="flex items-start gap-3">
                        <MapPin className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                        <span>{settings.contactAddress}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <ContactForm />
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* 5. Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <p className="font-display text-lg font-bold text-slate-900">{settings.siteName}</p>
              <p className="mt-2 max-w-md text-sm text-slate-600">{settings.footerNote}</p>
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-900 mb-3">Pages</p>
              <ul className="space-y-2 text-sm text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Home
                  </button>
                </li>
                {pages.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/page/${p.slug}`)}
                      className="hover:text-slate-900 cursor-pointer"
                    >
                      {p.title}
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('/contact')}
                    className="hover:text-slate-900 cursor-pointer"
                  >
                    Contact
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-900 mb-3">Contact & Admin</p>
              <ul className="space-y-2 text-sm text-slate-600">
                {settings.contactEmail && <li>{settings.contactEmail}</li>}
                {settings.contactPhone && <li className="tabular-nums">{settings.contactPhone}</li>}
                <li className="pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin')}
                    className="font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Administrator Login
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
