import AdmZip from 'adm-zip';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs/promises';
import multer from 'multer';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type { CmsPage, SiteSettings, YouTubeVideo } from './src/types/cms.ts';
import {
  type AuthenticatedRequest,
  checkLoginLockout,
  clearFailedLogins,
  generateCaptchaChallenge,
  getAttemptKey,
  issueAdminSession,
  recordFailedLogin,
  requireAdminAuth,
  revokeSessionToken,
  updateSessionUsername,
  verifyCaptchaChallenge,
} from './server/authAndCaptcha.ts';
import {
  ASSETS_DIR,
  BACKGROUNDS_DIR,
  CONTACTS_DIR,
  DATA_DIR,
  IMAGES_DIR,
  createContactXmlSubmission,
  createInitialAdmin,
  deleteContactSubmission,
  getAdminAuthStatus,
  getAllContactSubmissions,
  getAllPages,
  getAllVideos,
  getSiteSettings,
  initializeXmlDatabase,
  listMediaAssets,
  saveAllPages,
  saveAllVideos,
  saveSiteSettings,
  updateAdminAccount,
  updateContactStatus,
  verifyAdminCredentials,
} from './server/xmlDb.ts';
import {
  detectSafeImageType,
  extractYouTubeId,
  parseXmlSafe,
  resolveConfinedPath,
  sanitizeMediaOrLinkUrl,
  slugify,
} from './server/xmlSecurity.ts';

dotenv.config();

const PORT = 3000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ZIP_BYTES = 25 * 1024 * 1024; // 25 MB

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

const backupUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ZIP_BYTES },
});

// Basic per-IP contact submission throttling
const contactRateLimiter = new Map<string, number[]>();

function isContactRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const list = (contactRateLimiter.get(ip) ?? []).filter((ts) => now - ts < windowMs);
  if (list.length >= 6) {
    contactRateLimiter.set(ip, list);
    return true;
  }
  list.push(now);
  contactRateLimiter.set(ip, list);
  return false;
}

async function startServer(): Promise<void> {
  await initializeXmlDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Baseline security headers (avoid X-Frame-Options because preview runs inside iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Explicitly block direct public access to XML database directory
  app.use('/data', (_req, res) => {
    res.status(403).json({ error: 'Direct access to XML data files is prohibited' });
  });

  // Serve uploaded media assets safely
  app.use(
    '/assets',
    express.static(ASSETS_DIR, {
      dotfiles: 'deny',
      index: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=3600');
      },
    })
  );

  /* ==================== PUBLIC WEBSITE API ==================== */

  app.get('/api/public/site', async (_req, res) => {
    try {
      const [settings, pages, videos] = await Promise.all([
        getSiteSettings(),
        getAllPages(),
        getAllVideos(),
      ]);
      const publishedPages = pages.filter((p) => p.status === 'published');
      res.json({ settings, pages: publishedPages, videos });
    } catch (err) {
      console.error('Public site load error:', err);
      res.status(500).json({ error: 'Failed to load website content' });
    }
  });

  app.get('/api/public/pages/:slug', async (req, res) => {
    try {
      const slug = slugify(String(req.params.slug || ''));
      const pages = await getAllPages();
      const page = pages.find((p) => p.slug === slug && p.status === 'published');
      if (!page) {
        res.status(404).json({ error: 'Page not found' });
        return;
      }
      res.json({ page });
    } catch {
      res.status(500).json({ error: 'Failed to load page' });
    }
  });

  app.get('/api/contact/captcha', (_req, res) => {
    const challenge = generateCaptchaChallenge();
    res.json(challenge);
  });

  app.post('/api/contact', async (req, res) => {
    try {
      const ip = req.ip || 'unknown';
      if (isContactRateLimited(ip)) {
        res.status(429).json({ error: 'Too many submissions. Please wait a minute and try again.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      // Honeypot check
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        res.status(400).json({ error: 'Invalid form submission.' });
        return;
      }

      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const telephone = typeof body.telephone === 'string' ? body.telephone.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      const captchaToken =
        typeof body.captchaToken === 'string' ? body.captchaToken.trim() : '';
      const captchaAnswer =
        typeof body.captchaAnswer === 'string' ? body.captchaAnswer.trim() : '';

      if (!name || name.length < 2 || name.length > 120) {
        res.status(400).json({ error: 'Please enter a valid full name (2-120 characters).' });
        return;
      }
      if (!telephone || !/^[+\d\s().-]{6,30}$/.test(telephone)) {
        res.status(400).json({ error: 'Please enter a valid telephone number.' });
        return;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!description || description.length < 10 || description.length > 4000) {
        res.status(400).json({ error: 'Please provide a message of at least 10 characters.' });
        return;
      }

      if (!verifyCaptchaChallenge(captchaToken, captchaAnswer)) {
        res.status(400).json({ error: 'CAPTCHA verification failed or expired. Please try again.' });
        return;
      }

      const saved = await createContactXmlSubmission({
        name,
        telephone,
        email,
        description,
      });

      res.status(201).json({
        message: 'Thank you. Your inquiry has been recorded successfully.',
        filename: saved.filename,
        submissionDate: saved.submissionDate,
        submissionTime: saved.submissionTime,
      });
    } catch (err) {
      console.error('Contact submission error:', err);
      res.status(500).json({ error: 'Unable to save contact submission.' });
    }
  });

  /* ==================== ADMIN AUTH ROUTES ==================== */

  app.get('/api/admin/auth/status', async (_req, res) => {
    try {
      const status = await getAdminAuthStatus();
      res.json(status);
    } catch {
      res.status(500).json({ error: 'Failed to check admin initialization status' });
    }
  });

  app.post('/api/admin/auth/setup', async (req, res) => {
    try {
      const { username, password } = req.body as { username?: string; password?: string };
      const cleanUser = typeof username === 'string' ? username.trim() : '';
      const cleanPass = typeof password === 'string' ? password : '';

      if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 40 || !/^[a-zA-Z0-9_.-]+$/.test(cleanUser)) {
        res.status(400).json({
          error: 'Username must be 3-40 characters (letters, numbers, dot, underscore, hyphen).',
        });
        return;
      }
      if (cleanPass.length < 8 || cleanPass.length > 128) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }

      const admin = await createInitialAdmin(cleanUser, cleanPass);
      const session = issueAdminSession(admin.username, admin.role);
      res.status(201).json(session);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Setup failed';
      res.status(403).json({ error: msg });
    }
  });

  app.post('/api/admin/auth/login', async (req, res) => {
    try {
      const { username, password } = req.body as { username?: string; password?: string };
      const cleanUser = typeof username === 'string' ? username.trim() : '';
      const cleanPass = typeof password === 'string' ? password : '';

      if (!cleanUser || !cleanPass) {
        res.status(400).json({ error: 'Username and password are required.' });
        return;
      }

      const key = getAttemptKey(req.ip || 'unknown', cleanUser);
      const lockout = checkLoginLockout(key);
      if (lockout.locked) {
        res.setHeader('Retry-After', String(lockout.retryAfterSec));
        res.status(429).json({
          error: `Too many failed login attempts. Try again in ${Math.ceil(lockout.retryAfterSec / 60)} minute(s).`,
        });
        return;
      }

      const result = await verifyAdminCredentials(cleanUser, cleanPass);
      if (!result.valid) {
        const recorded = recordFailedLogin(key);
        if (recorded.locked) {
          res.setHeader('Retry-After', String(recorded.retryAfterSec));
          res.status(429).json({
            error: 'Account temporarily locked for 15 minutes after repeated failed attempts.',
          });
          return;
        }
        res.status(401).json({
          error: `Invalid username or password. ${recorded.attemptsRemaining} attempt(s) remaining.`,
        });
        return;
      }

      clearFailedLogins(key);
      const session = issueAdminSession(result.username, result.role);
      res.json(session);
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Authentication error' });
    }
  });

  app.post('/api/admin/auth/logout', requireAdminAuth, (req: AuthenticatedRequest, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.slice('Bearer '.length).trim();
    revokeSessionToken(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/auth/me', requireAdminAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      username: req.adminSession!.username,
      role: req.adminSession!.role,
      csrfToken: req.adminSession!.csrfToken,
    });
  });

  /* ==================== PROTECTED ADMIN DASHBOARD & CRUD ==================== */

  app.get('/api/admin/dashboard', requireAdminAuth, async (_req, res) => {
    try {
      const [pages, contacts, media, videos] = await Promise.all([
        getAllPages(),
        getAllContactSubmissions(),
        listMediaAssets(),
        getAllVideos(),
      ]);

      res.json({
        publishedPages: pages.filter((p) => p.status === 'published').length,
        draftPages: pages.filter((p) => p.status === 'draft').length,
        totalMessages: contacts.length,
        unreadMessages: contacts.filter((c) => c.status === 'unread').length,
        totalMedia: media.length,
        totalVideos: videos.length,
        latestMessages: contacts.slice(0, 5),
      });
    } catch {
      res.status(500).json({ error: 'Failed to load dashboard metrics' });
    }
  });

  /* ---- PAGES CRUD ---- */

  app.get('/api/admin/pages', requireAdminAuth, async (_req, res) => {
    try {
      const pages = await getAllPages();
      res.json({ pages });
    } catch {
      res.status(500).json({ error: 'Failed to read pages.xml' });
    }
  });

  app.post('/api/admin/pages', requireAdminAuth, async (req, res) => {
    try {
      const body = req.body as Partial<CmsPage>;
      const title = String(body.title || '').trim();
      if (!title) {
        res.status(400).json({ error: 'Page title is required.' });
        return;
      }

      const pages = await getAllPages();
      let baseSlug = slugify(String(body.slug || title)) || `page-${Date.now()}`;
      let uniqueSlug = baseSlug;
      let counter = 2;
      while (pages.some((p) => p.slug === uniqueSlug)) {
        uniqueSlug = `${baseSlug}-${counter++}`;
      }

      const ytUrl = String(body.youtubeUrl || '').trim();
      if (ytUrl && !extractYouTubeId(ytUrl)) {
        res.status(400).json({ error: 'Please provide a valid YouTube URL.' });
        return;
      }

      const now = new Date().toISOString();
      const newPage: CmsPage = {
        id: `page-${crypto.randomBytes(4).toString('hex')}`,
        title,
        slug: uniqueSlug,
        heading: String(body.heading || title).trim(),
        description: String(body.description || '').trim(),
        backgroundImage: sanitizeMediaOrLinkUrl(String(body.backgroundImage || '')),
        mainImage: sanitizeMediaOrLinkUrl(String(body.mainImage || '')),
        galleryImages: Array.isArray(body.galleryImages)
          ? body.galleryImages.map((u) => sanitizeMediaOrLinkUrl(String(u))).filter(Boolean)
          : [],
        youtubeUrl: ytUrl,
        displayOrder: Number(body.displayOrder) || pages.length + 1,
        status: body.status === 'published' ? 'published' : 'draft',
        seoTitle: String(body.seoTitle || title).trim(),
        seoDescription: String(body.seoDescription || '').trim(),
        seoKeywords: String(body.seoKeywords || '').trim(),
        createdAt: now,
        updatedAt: now,
      };

      pages.push(newPage);
      await saveAllPages(pages);
      res.status(201).json({ page: newPage });
    } catch (err) {
      console.error('Create page error:', err);
      res.status(500).json({ error: 'Failed to create page in pages.xml' });
    }
  });

  app.put('/api/admin/pages/:id', requireAdminAuth, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const body = req.body as Partial<CmsPage>;
      const pages = await getAllPages();
      const idx = pages.findIndex((p) => p.id === id);
      if (idx < 0) {
        res.status(404).json({ error: 'Page not found.' });
        return;
      }

      const title = String(body.title ?? pages[idx].title).trim();
      if (!title) {
        res.status(400).json({ error: 'Page title is required.' });
        return;
      }

      const requestedSlug = slugify(String(body.slug ?? pages[idx].slug)) || pages[idx].slug;
      if (pages.some((p, i) => i !== idx && p.slug === requestedSlug)) {
        res.status(409).json({ error: `Slug "${requestedSlug}" is already used by another page.` });
        return;
      }

      const ytUrl = String(body.youtubeUrl ?? pages[idx].youtubeUrl).trim();
      if (ytUrl && !extractYouTubeId(ytUrl)) {
        res.status(400).json({ error: 'Please provide a valid YouTube URL.' });
        return;
      }

      const updated: CmsPage = {
        ...pages[idx],
        title,
        slug: requestedSlug,
        heading: String(body.heading ?? pages[idx].heading).trim(),
        description: String(body.description ?? pages[idx].description).trim(),
        backgroundImage: sanitizeMediaOrLinkUrl(
          String(body.backgroundImage ?? pages[idx].backgroundImage)
        ),
        mainImage: sanitizeMediaOrLinkUrl(String(body.mainImage ?? pages[idx].mainImage)),
        galleryImages: Array.isArray(body.galleryImages)
          ? body.galleryImages.map((u) => sanitizeMediaOrLinkUrl(String(u))).filter(Boolean)
          : pages[idx].galleryImages,
        youtubeUrl: ytUrl,
        displayOrder:
          body.displayOrder !== undefined ? Number(body.displayOrder) || 0 : pages[idx].displayOrder,
        status: body.status === 'draft' ? 'draft' : body.status === 'published' ? 'published' : pages[idx].status,
        seoTitle: String(body.seoTitle ?? pages[idx].seoTitle).trim(),
        seoDescription: String(body.seoDescription ?? pages[idx].seoDescription).trim(),
        seoKeywords: String(body.seoKeywords ?? pages[idx].seoKeywords).trim(),
        updatedAt: new Date().toISOString(),
      };

      pages[idx] = updated;
      await saveAllPages(pages);
      res.json({ page: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update page' });
    }
  });

  app.patch('/api/admin/pages/:id/status', requireAdminAuth, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const { status } = req.body as { status?: string };
      if (status !== 'published' && status !== 'draft') {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }
      const pages = await getAllPages();
      const idx = pages.findIndex((p) => p.id === id);
      if (idx < 0) {
        res.status(404).json({ error: 'Page not found.' });
        return;
      }
      pages[idx].status = status;
      pages[idx].updatedAt = new Date().toISOString();
      await saveAllPages(pages);
      res.json({ page: pages[idx] });
    } catch {
      res.status(500).json({ error: 'Failed to update page status' });
    }
  });

  app.delete('/api/admin/pages/:id', requireAdminAuth, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const pages = await getAllPages();
      const filtered = pages.filter((p) => p.id !== id);
      if (filtered.length === pages.length) {
        res.status(404).json({ error: 'Page not found.' });
        return;
      }
      await saveAllPages(filtered);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete page' });
    }
  });

  /* ---- MEDIA LIBRARY & SECURE IMAGE UPLOAD ---- */

  app.get('/api/admin/media', requireAdminAuth, async (_req, res) => {
    try {
      const assets = await listMediaAssets();
      res.json({ assets });
    } catch {
      res.status(500).json({ error: 'Failed to list media assets' });
    }
  });

  app.post(
    '/api/admin/media/upload',
    requireAdminAuth,
    imageUpload.single('file'),
    async (req, res) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'No image file provided.' });
          return;
        }

        const detected = detectSafeImageType(req.file.buffer);
        if (!detected) {
          res.status(400).json({
            error: 'Unsupported or invalid image file. Only verified JPG, PNG, WebP, and GIF binaries are allowed.',
          });
          return;
        }

        const category = req.body.category === 'backgrounds' ? 'backgrounds' : 'images';
        const targetDir = category === 'backgrounds' ? BACKGROUNDS_DIR : IMAGES_DIR;
        const originalStem = path.basename(
          req.file.originalname,
          path.extname(req.file.originalname)
        );
        const safeStem = slugify(originalStem) || 'media';
        const filename = `${safeStem}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}${detected.ext}`;
        const destPath = resolveConfinedPath(targetDir, filename);

        await fs.mkdir(targetDir, { recursive: true });
        await fs.writeFile(destPath, req.file.buffer);

        res.status(201).json({
          asset: {
            filename,
            category,
            url: `/assets/${category}/${filename}`,
            sizeBytes: req.file.size,
            modifiedAt: new Date().toISOString(),
          },
        });
      } catch (err) {
        console.error('Upload error:', err);
        res.status(500).json({ error: 'Image upload failed' });
      }
    }
  );

  app.delete('/api/admin/media/:category/:filename', requireAdminAuth, async (req, res) => {
    try {
      const category = req.params.category === 'backgrounds' ? 'backgrounds' : 'images';
      const targetDir = category === 'backgrounds' ? BACKGROUNDS_DIR : IMAGES_DIR;
      const targetPath = resolveConfinedPath(targetDir, String(req.params.filename || ''));
      await fs.unlink(targetPath);
      res.json({ ok: true });
    } catch {
      res.status(404).json({ error: 'Media asset not found' });
    }
  });

  /* ---- YOUTUBE VIDEOS CRUD ---- */

  app.get('/api/admin/videos', requireAdminAuth, async (_req, res) => {
    try {
      const videos = await getAllVideos();
      res.json({ videos });
    } catch {
      res.status(500).json({ error: 'Failed to load videos.xml' });
    }
  });

  app.post('/api/admin/videos', requireAdminAuth, async (req, res) => {
    try {
      const { title, url, description, featured } = req.body as Partial<YouTubeVideo>;
      const cleanTitle = String(title || '').trim();
      const cleanUrl = String(url || '').trim();
      const embedId = extractYouTubeId(cleanUrl);

      if (!cleanTitle) {
        res.status(400).json({ error: 'Video title is required.' });
        return;
      }
      if (!embedId) {
        res.status(400).json({ error: 'Please provide a valid trusted YouTube URL.' });
        return;
      }

      const videos = await getAllVideos();
      const isFeatured = Boolean(featured);
      if (isFeatured) {
        for (const v of videos) v.featured = false;
      }

      const newVideo: YouTubeVideo = {
        id: `vid-${crypto.randomBytes(4).toString('hex')}`,
        title: cleanTitle,
        url: cleanUrl,
        embedId,
        description: String(description || '').trim(),
        featured: isFeatured || videos.length === 0,
        displayOrder: videos.length + 1,
        createdAt: new Date().toISOString(),
      };

      videos.push(newVideo);
      await saveAllVideos(videos);

      if (newVideo.featured) {
        const settings = await getSiteSettings();
        await saveSiteSettings({
          ...settings,
          featuredYoutubeUrl: newVideo.url,
          featuredYoutubeTitle: newVideo.title,
        });
      }

      res.status(201).json({ video: newVideo });
    } catch {
      res.status(500).json({ error: 'Failed to save YouTube video' });
    }
  });

  app.put('/api/admin/videos/:id', requireAdminAuth, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const { title, url, description, featured } = req.body as Partial<YouTubeVideo>;
      const videos = await getAllVideos();
      const idx = videos.findIndex((v) => v.id === id);
      if (idx < 0) {
        res.status(404).json({ error: 'Video not found' });
        return;
      }

      const nextUrl = String(url ?? videos[idx].url).trim();
      const embedId = extractYouTubeId(nextUrl);
      if (!embedId) {
        res.status(400).json({ error: 'Please provide a valid trusted YouTube URL.' });
        return;
      }

      if (featured) {
        for (const v of videos) v.featured = false;
      }

      videos[idx] = {
        ...videos[idx],
        title: String(title ?? videos[idx].title).trim() || videos[idx].title,
        url: nextUrl,
        embedId,
        description: String(description ?? videos[idx].description).trim(),
        featured: featured !== undefined ? Boolean(featured) : videos[idx].featured,
      };

      await saveAllVideos(videos);

      if (videos[idx].featured) {
        const settings = await getSiteSettings();
        await saveSiteSettings({
          ...settings,
          featuredYoutubeUrl: videos[idx].url,
          featuredYoutubeTitle: videos[idx].title,
        });
      }

      res.json({ video: videos[idx] });
    } catch {
      res.status(500).json({ error: 'Failed to update YouTube video' });
    }
  });

  app.delete('/api/admin/videos/:id', requireAdminAuth, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const videos = await getAllVideos();
      const filtered = videos.filter((v) => v.id !== id);
      if (filtered.length === videos.length) {
        res.status(404).json({ error: 'Video not found' });
        return;
      }
      await saveAllVideos(filtered);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete YouTube video' });
    }
  });

  /* ---- CONTACT SUBMISSIONS (INDIVIDUAL XML FILES) ---- */

  app.get('/api/admin/contacts', requireAdminAuth, async (_req, res) => {
    try {
      const contacts = await getAllContactSubmissions();
      res.json({ contacts });
    } catch {
      res.status(500).json({ error: 'Failed to read contact XML files' });
    }
  });

  app.get('/api/admin/contacts/:filename/download', requireAdminAuth, async (req, res) => {
    try {
      const filename = String(req.params.filename || '');
      const targetPath = resolveConfinedPath(CONTACTS_DIR, filename);
      const xml = await fs.readFile(targetPath, 'utf8');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(targetPath)}"`);
      res.send(xml);
    } catch {
      res.status(404).json({ error: 'Contact XML file not found' });
    }
  });

  app.patch('/api/admin/contacts/:filename/status', requireAdminAuth, async (req, res) => {
    try {
      const filename = String(req.params.filename || '');
      const { status } = req.body as { status?: 'unread' | 'read' | 'archived' };
      if (status !== 'unread' && status !== 'read' && status !== 'archived') {
        res.status(400).json({ error: 'Invalid status' });
        return;
      }
      const updated = await updateContactStatus(filename, status);
      res.json({ contact: updated });
    } catch {
      res.status(404).json({ error: 'Contact XML file not found' });
    }
  });

  app.delete('/api/admin/contacts/:filename', requireAdminAuth, async (req, res) => {
    try {
      await deleteContactSubmission(String(req.params.filename || ''));
      res.json({ ok: true });
    } catch {
      res.status(404).json({ error: 'Contact XML file not found' });
    }
  });

  /* ---- SETTINGS & ADMIN ACCOUNT ---- */

  app.get('/api/admin/settings', requireAdminAuth, async (_req, res) => {
    try {
      const settings = await getSiteSettings();
      res.json({ settings });
    } catch {
      res.status(500).json({ error: 'Failed to load settings.xml' });
    }
  });

  app.put('/api/admin/settings', requireAdminAuth, async (req, res) => {
    try {
      const current = await getSiteSettings();
      const body = req.body as Partial<SiteSettings>;
      const ytUrl = String(body.featuredYoutubeUrl ?? current.featuredYoutubeUrl).trim();
      if (ytUrl && !extractYouTubeId(ytUrl)) {
        res.status(400).json({ error: 'Featured YouTube URL must be a valid YouTube link.' });
        return;
      }

      const next: SiteSettings = {
        siteName: String(body.siteName ?? current.siteName).trim() || current.siteName,
        tagline: String(body.tagline ?? current.tagline).trim(),
        heroHeading: String(body.heroHeading ?? current.heroHeading).trim(),
        heroSubheading: String(body.heroSubheading ?? current.heroSubheading).trim(),
        heroBackground: sanitizeMediaOrLinkUrl(
          String(body.heroBackground ?? current.heroBackground)
        ),
        heroCtaLabel: String(body.heroCtaLabel ?? current.heroCtaLabel).trim(),
        heroCtaTarget: String(body.heroCtaTarget ?? current.heroCtaTarget).trim(),
        aboutTitle: String(body.aboutTitle ?? current.aboutTitle).trim(),
        aboutBody: String(body.aboutBody ?? current.aboutBody).trim(),
        featuredYoutubeUrl: ytUrl,
        featuredYoutubeTitle: String(
          body.featuredYoutubeTitle ?? current.featuredYoutubeTitle
        ).trim(),
        contactEmail: String(body.contactEmail ?? current.contactEmail).trim(),
        contactPhone: String(body.contactPhone ?? current.contactPhone).trim(),
        contactAddress: String(body.contactAddress ?? current.contactAddress).trim(),
        footerNote: String(body.footerNote ?? current.footerNote).trim(),
        seoTitle: String(body.seoTitle ?? current.seoTitle).trim(),
        seoDescription: String(body.seoDescription ?? current.seoDescription).trim(),
        seoKeywords: String(body.seoKeywords ?? current.seoKeywords).trim(),
        updatedAt: new Date().toISOString(),
      };

      const saved = await saveSiteSettings(next);
      res.json({ settings: saved });
    } catch {
      res.status(500).json({ error: 'Failed to save settings.xml' });
    }
  });

  app.put('/api/admin/account', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { currentPassword, newUsername, newPassword } = req.body as {
        currentPassword?: string;
        newUsername?: string;
        newPassword?: string;
      };
      if (!currentPassword) {
        res.status(400).json({ error: 'Current password is required to save account changes.' });
        return;
      }

      const cleanNewUser = String(newUsername || req.adminSession!.username).trim();
      if (cleanNewUser.length < 3 || cleanNewUser.length > 40 || !/^[a-zA-Z0-9_.-]+$/.test(cleanNewUser)) {
        res.status(400).json({
          error: 'Username must be 3-40 alphanumeric characters (dot, underscore, or hyphen allowed).',
        });
        return;
      }

      if (newPassword && (newPassword.length < 8 || newPassword.length > 128)) {
        res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
        return;
      }

      const updated = await updateAdminAccount(
        req.adminSession!.username,
        currentPassword,
        cleanNewUser,
        newPassword
      );
      const authHeader = req.headers.authorization || '';
      const token = authHeader.slice('Bearer '.length).trim();
      updateSessionUsername(token, updated.username);

      res.json({ username: updated.username, message: 'Admin credentials updated in admin.xml.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update admin account';
      res.status(400).json({ error: msg });
    }
  });

  /* ---- BACKUP & RESTORE (XML + MEDIA ZIP) ---- */

  app.get('/api/admin/backup/export', requireAdminAuth, async (_req, res) => {
    try {
      const zip = new AdmZip();

      const addDirToZip = async (diskDir: string, zipPrefix: string): Promise<void> => {
        const entries = await fs.readdir(diskDir, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(diskDir, entry.name);
          const zipPath = `${zipPrefix}/${entry.name}`;
          if (entry.isDirectory()) {
            await addDirToZip(full, zipPath);
          } else if (entry.isFile()) {
            const buf = await fs.readFile(full);
            zip.addFile(zipPath, buf);
          }
        }
      };

      await addDirToZip(DATA_DIR, 'data');
      await addDirToZip(ASSETS_DIR, 'assets');

      const buffer = zip.toBuffer();
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="xml-cms-backup-${stamp}.zip"`);
      res.send(buffer);
    } catch (err) {
      console.error('Backup export error:', err);
      res.status(500).json({ error: 'Failed to generate backup archive' });
    }
  });

  app.post(
    '/api/admin/backup/restore',
    requireAdminAuth,
    backupUpload.single('file'),
    async (req, res) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'No backup ZIP file provided.' });
          return;
        }

        const zip = new AdmZip(req.file.buffer);
        const entries = zip.getEntries();
        let restoredXml = 0;
        let restoredMedia = 0;

        for (const entry of entries) {
          if (entry.isDirectory) continue;
          const normalized = entry.entryName.replace(/\\/g, '/');
          if (normalized.includes('..') || normalized.startsWith('/')) {
            continue;
          }

          if (normalized.startsWith('data/contacts/') && normalized.endsWith('.xml')) {
            const filename = path.basename(normalized);
            const rawXml = entry.getData().toString('utf8');
            parseXmlSafe(rawXml); // Reject XXE or malformed XML
            const dest = resolveConfinedPath(CONTACTS_DIR, filename);
            await fs.writeFile(dest, rawXml, 'utf8');
            restoredXml++;
          } else if (
            ['data/pages.xml', 'data/settings.xml', 'data/videos.xml', 'data/admin.xml'].includes(
              normalized
            )
          ) {
            const filename = path.basename(normalized);
            const rawXml = entry.getData().toString('utf8');
            parseXmlSafe(rawXml); // Reject XXE or malformed XML
            const dest = resolveConfinedPath(DATA_DIR, filename);
            await fs.writeFile(dest, rawXml, 'utf8');
            restoredXml++;
          } else if (
            normalized.startsWith('assets/images/') ||
            normalized.startsWith('assets/backgrounds/')
          ) {
            const buf = entry.getData();
            if (!detectSafeImageType(buf)) continue;
            const category = normalized.startsWith('assets/backgrounds/')
              ? BACKGROUNDS_DIR
              : IMAGES_DIR;
            const dest = resolveConfinedPath(category, path.basename(normalized));
            await fs.writeFile(dest, buf);
            restoredMedia++;
          }
        }

        res.json({
          message: `Restored ${restoredXml} XML file(s) and ${restoredMedia} media asset(s).`,
          restoredXml,
          restoredMedia,
        });
      } catch (err) {
        console.error('Backup restore error:', err);
        res.status(400).json({ error: 'Invalid or corrupted backup archive.' });
      }
    }
  );

  // Vite middleware in dev, static serving in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XML CMS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start XML CMS server:', err);
  process.exit(1);
});
