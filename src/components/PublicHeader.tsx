import { ChevronDown, Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { CmsPage } from '../types/cms.ts';

interface PublicHeaderProps {
  siteName: string;
  pages: CmsPage[];
  currentRoute: string;
  onNavigate: (path: string) => void;
}

export function PublicHeader({ siteName, pages, currentRoute, onNavigate }: PublicHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryPages = pages.slice(0, 3);
  const overflowPages = pages.slice(3);

  const handleNav = (path: string) => {
    setMobileOpen(false);
    setMoreOpen(false);
    onNavigate(path);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('/')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-700 transition-colors cursor-pointer"
        >
          {siteName}
        </button>

        {/* Zone 2: Clean single-line text navigation */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => handleNav('/')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 border-b ${
              currentRoute === '/'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Home
          </button>

          {primaryPages.map((page) => {
            const target = `/page/${page.slug}`;
            const active = currentRoute === target;
            return (
              <button
                key={page.id}
                type="button"
                onClick={() => handleNav(target)}
                className={`whitespace-nowrap shrink-0 max-w-[160px] truncate transition-colors cursor-pointer pb-0.5 border-b ${
                  active
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {page.title}
              </button>
            );
          })}

          {overflowPages.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className="flex items-center gap-1 whitespace-nowrap shrink-0 hover:text-slate-900 transition-colors cursor-pointer"
              >
                <span>More</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {moreOpen && (
                <div className="absolute left-0 top-full mt-2 w-56 rounded-lg border border-slate-200 bg-white py-1.5 shadow-lg">
                  {overflowPages.map((page) => (
                    <button
                      key={page.id}
                      type="button"
                      onClick={() => handleNav(`/page/${page.slug}`)}
                      className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-900 truncate cursor-pointer"
                    >
                      {page.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => handleNav('/contact')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 border-b ${
              currentRoute === '/contact'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Contact
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('/admin')}
            className="hidden sm:inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Admin Panel
          </button>
          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex md:hidden items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 min-h-[44px] min-w-[44px]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-6 py-4 md:hidden">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => handleNav('/')}
              className="min-h-[44px] text-left text-sm font-medium text-slate-800 hover:text-blue-700"
            >
              Home
            </button>
            {pages.map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={() => handleNav(`/page/${page.slug}`)}
                className="min-h-[44px] text-left text-sm font-medium text-slate-700 hover:text-blue-700"
              >
                {page.title}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNav('/contact')}
              className="min-h-[44px] text-left text-sm font-medium text-slate-800 hover:text-blue-700"
            >
              Contact
            </button>
            <div className="pt-2 mt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => handleNav('/admin')}
                className="w-full min-h-[44px] rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Admin Panel
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
