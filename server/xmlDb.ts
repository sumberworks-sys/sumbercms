import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CmsPage,
  ContactSubmission,
  MediaAsset,
  SiteSettings,
  YouTubeVideo,
} from '../src/types/cms.ts';
import {
  buildXml,
  extractYouTubeId,
  hashPassword,
  parseXmlSafe,
  resolveConfinedPath,
  slugify,
  verifyPassword,
  withFileLock,
  writeFileAtomic,
} from './xmlSecurity.ts';

export const ROOT_DIR = process.cwd();
export const DATA_DIR = path.resolve(ROOT_DIR, 'data');
export const CONTACTS_DIR = path.resolve(DATA_DIR, 'contacts');
export const ASSETS_DIR = path.resolve(ROOT_DIR, 'assets');
export const IMAGES_DIR = path.resolve(ASSETS_DIR, 'images');
export const BACKGROUNDS_DIR = path.resolve(ASSETS_DIR, 'backgrounds');

export const ADMIN_XML_PATH = path.resolve(DATA_DIR, 'admin.xml');
export const PAGES_XML_PATH = path.resolve(DATA_DIR, 'pages.xml');
export const SETTINGS_XML_PATH = path.resolve(DATA_DIR, 'settings.xml');
export const VIDEOS_XML_PATH = path.resolve(DATA_DIR, 'videos.xml');

interface AdminRecord {
  username: string;
  passwordHash: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

interface AdminXmlShape {
  AdminConfig?: {
    Initialized?: string;
    Admins?: {
      Admin?: Array<{
        Username?: string;
        PasswordHash?: string;
        Role?: string;
        CreatedAt?: string;
        UpdatedAt?: string;
      }>;
    };
  };
}

interface PagesXmlShape {
  Pages?: {
    Page?: Array<{
      Id?: string;
      Title?: string;
      Slug?: string;
      Heading?: string;
      Description?: string;
      BackgroundImage?: string;
      MainImage?: string;
      GalleryImages?: { Image?: string[] };
      YouTubeUrl?: string;
      DisplayOrder?: string;
      Status?: string;
      SeoTitle?: string;
      SeoDescription?: string;
      SeoKeywords?: string;
      CreatedAt?: string;
      UpdatedAt?: string;
    }>;
  };
}

interface SettingsXmlShape {
  SiteSettings?: {
    SiteName?: string;
    Tagline?: string;
    HeroHeading?: string;
    HeroSubheading?: string;
    HeroBackground?: string;
    HeroCtaLabel?: string;
    HeroCtaTarget?: string;
    AboutTitle?: string;
    AboutBody?: string;
    FeaturedYouTubeUrl?: string;
    FeaturedYouTubeTitle?: string;
    ContactEmail?: string;
    ContactPhone?: string;
    ContactAddress?: string;
    FooterNote?: string;
    SeoTitle?: string;
    SeoDescription?: string;
    SeoKeywords?: string;
    UpdatedAt?: string;
  };
}

interface VideosXmlShape {
  YouTubeVideos?: {
    Video?: Array<{
      Id?: string;
      Title?: string;
      Url?: string;
      EmbedId?: string;
      Description?: string;
      Featured?: string;
      DisplayOrder?: string;
      CreatedAt?: string;
    }>;
  };
}

interface ContactXmlShape {
  ContactSubmission?: {
    Id?: string;
    Name?: string;
    Telephone?: string;
    Email?: string;
    Description?: string;
    SubmissionDate?: string;
    SubmissionTime?: string;
    Status?: string;
  };
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function seedAssetsFromGeneratedImages(): Promise<void> {
  const srcImagesDir = path.resolve(ROOT_DIR, 'src', 'assets', 'images');
  if (!(await fileExists(srcImagesDir))) return;

  const entries = await fs.readdir(srcImagesDir);
  for (const file of entries) {
    if (!/\.(jpg|jpeg|png|webp)$/i.test(file)) continue;
    const srcPath = path.join(srcImagesDir, file);
    if (file.startsWith('hero_') || file.startsWith('page_urban_masterplan')) {
      const destBg = path.join(BACKGROUNDS_DIR, file);
      if (!(await fileExists(destBg))) {
        await fs.copyFile(srcPath, destBg);
      }
    } else {
      const destImg = path.join(IMAGES_DIR, file);
      if (!(await fileExists(destImg))) {
        await fs.copyFile(srcPath, destImg);
      }
    }
  }
}

async function findAssetByPrefix(dir: string, prefix: string, fallbackUrl: string): Promise<string> {
  try {
    const files = await fs.readdir(dir);
    const match = files.find((f) => f.startsWith(prefix));
    if (match) {
      const folder = dir === BACKGROUNDS_DIR ? 'backgrounds' : 'images';
      return `/assets/${folder}/${match}`;
    }
  } catch {
    // ignore
  }
  return fallbackUrl;
}

export async function initializeXmlDatabase(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(CONTACTS_DIR, { recursive: true });
  await fs.mkdir(IMAGES_DIR, { recursive: true });
  await fs.mkdir(BACKGROUNDS_DIR, { recursive: true });

  await seedAssetsFromGeneratedImages();

  const heroBg = await findAssetByPrefix(
    BACKGROUNDS_DIR,
    'hero_architecture_pavilion',
    '/assets/backgrounds/hero_architecture_pavilion_1796640784726.jpg'
  );
  const museumBg = await findAssetByPrefix(
    BACKGROUNDS_DIR,
    'page_urban_masterplan',
    '/assets/backgrounds/page_urban_masterplan_1796640784522.jpg'
  );
  const studioImg = await findAssetByPrefix(
    IMAGES_DIR,
    'page_interior_gallery',
    '/assets/images/page_interior_gallery_1796640784518.jpg'
  );
  const materialImg = await findAssetByPrefix(
    IMAGES_DIR,
    'page_pavilion_detail',
    '/assets/images/page_pavilion_detail_1796640785711.jpg'
  );

  // 1. admin.xml
  if (!(await fileExists(ADMIN_XML_PATH))) {
    const xml = buildXml({
      AdminConfig: {
        Initialized: 'false',
        Admins: { Admin: [] },
      },
    });
    await writeFileAtomic(ADMIN_XML_PATH, xml);
  }

  // 2. settings.xml
  if (!(await fileExists(SETTINGS_XML_PATH))) {
    const now = new Date().toISOString();
    const xml = buildXml({
      SiteSettings: {
        SiteName: 'Meridian Atelier',
        Tagline: 'Architecture, Timber Craft & Cultural Spaces',
        HeroHeading: 'Quiet architecture shaped by light, timber, and permanence.',
        HeroSubheading:
          'We design civic pavilions, cultural galleries, and bespoke timber residences grounded in regional craft and environmental stewardship.',
        HeroBackground: heroBg,
        HeroCtaLabel: 'Start a Project Inquiry',
        HeroCtaTarget: '#contact',
        AboutTitle: 'Practice & Methodology',
        AboutBody:
          'Every Meridian commission begins with site topography, solar geometry, and local material provenance. From early physical scale models to timber joinery supervision, our studio maintains complete continuity from concept through handover.',
        FeaturedYouTubeUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        FeaturedYouTubeTitle: 'Studio Monograph & Material Study Film',
        ContactEmail: 'studio@meridian-atelier.example',
        ContactPhone: '+1 (415) 555-0194',
        ContactAddress: '480 Mercer Wharf, Suite 300, San Francisco, CA',
        FooterNote: 'Meridian Atelier Architectural Practice. Powered by XML Document Storage.',
        SeoTitle: 'Meridian Atelier — Architecture & Cultural Spaces',
        SeoDescription:
          'Contemporary architectural studio specializing in timber pavilions, cultural museums, and sustainable spatial design.',
        SeoKeywords: 'architecture, timber pavilion, cultural museum, sustainable design, meridian atelier',
        UpdatedAt: now,
      },
    });
    await writeFileAtomic(SETTINGS_XML_PATH, xml);
  }

  // 3. pages.xml
  if (!(await fileExists(PAGES_XML_PATH))) {
    const now = new Date().toISOString();
    const initialPages: CmsPage[] = [
      {
        id: 'page-studio-craft',
        title: 'Studio & Craft',
        slug: 'studio-and-craft',
        heading: 'Physical Models, Solar Studies & Collaborative Fabrication',
        description:
          'Inside our daylighted studio, architects and joinery specialists work side by side over full-scale timber mockups and 1:50 basswood models.\n\nRather than relying purely on abstract renderings, every spatial threshold is tested physically under shifting daylight angles before structural drawings are issued.',
        backgroundImage: heroBg,
        mainImage: studioImg,
        galleryImages: [materialImg],
        youtubeUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        displayOrder: 1,
        status: 'published',
        seoTitle: 'Studio & Craft — Meridian Atelier',
        seoDescription: 'Explore how our studio combines physical scale modeling with timber fabrication.',
        seoKeywords: 'architectural studio, scale models, timber joinery, design process',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'page-material-provenance',
        title: 'Material Provenance',
        slug: 'material-provenance',
        heading: 'Honed Travertine, Western Red Cedar & Unlacquered Bronze',
        description:
          'Materials are selected not for short-lived visual polish, but for how they weather across decades. Our assemblies pair breathable lime plaster with FSC-certified cedar and hand-patinated bronze hardware.\n\nEach material palette is archived in our physical library alongside acoustic performance metrics and lifecycle carbon inventories.',
        backgroundImage: museumBg,
        mainImage: materialImg,
        galleryImages: [studioImg],
        youtubeUrl: '',
        displayOrder: 2,
        status: 'published',
        seoTitle: 'Material Provenance — Meridian Atelier',
        seoDescription: 'Timber, travertine, and bronze material philosophy at Meridian Atelier.',
        seoKeywords: 'travertine, cedar joinery, sustainable materials, architecture',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'page-cultural-pavilion',
        title: 'Meridian Museum',
        slug: 'meridian-museum',
        heading: 'The Meridian Cultural Pavilion & Reflecting Basin',
        description:
          'Conceived as a porous civic threshold between an urban park and a quiet waterfront basin, the Meridian Cultural Pavilion anchors three daylight galleries beneath a cantilevered limestone roof.\n\nAt twilight, low-iron structural glazing dissolves the boundary between exhibition rooms and the surrounding landscape.',
        backgroundImage: museumBg,
        mainImage: museumBg,
        galleryImages: [heroBg, studioImg],
        youtubeUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        displayOrder: 3,
        status: 'published',
        seoTitle: 'Meridian Cultural Pavilion — Selected Work',
        seoDescription: 'Case study of the Meridian limestone and glass cultural museum.',
        seoKeywords: 'cultural pavilion, museum architecture, limestone glass',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'page-coastal-residence-draft',
        title: 'Coastal Courtyard House',
        slug: 'coastal-courtyard-house',
        heading: 'Upcoming 2027 Monograph: Wind-Sheltered Timber Residence',
        description:
          'Currently in schematic engineering. This draft page outlines structural wind-bracing details and rainwater cistern integration for an upcoming coastal residential commission.',
        backgroundImage: heroBg,
        mainImage: heroBg,
        galleryImages: [],
        youtubeUrl: '',
        displayOrder: 4,
        status: 'draft',
        seoTitle: 'Coastal Courtyard House (Draft)',
        seoDescription: 'Draft monograph page.',
        seoKeywords: 'courtyard house, residential architecture',
        createdAt: now,
        updatedAt: now,
      },
    ];
    await saveAllPages(initialPages);
  }

  // 4. videos.xml
  if (!(await fileExists(VIDEOS_XML_PATH))) {
    const now = new Date().toISOString();
    const initialVideos: YouTubeVideo[] = [
      {
        id: 'vid-studio-film',
        title: 'Timber Pavilion & Daylight Monograph',
        url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        embedId: 'aqz-KE-bpKQ',
        description: 'An architectural walkthrough examining passive solar overhangs, courtyard water reflection, and natural ventilation.',
        featured: true,
        displayOrder: 1,
        createdAt: now,
      },
      {
        id: 'vid-material-craft',
        title: 'Joinery & Travertine Craftsmanship',
        url: 'https://www.youtube.com/watch?v=YE7VzlLtp-4',
        embedId: 'YE7VzlLtp-4',
        description: 'Behind-the-scenes study of custom bronze window mullions and precision CNC-milled cedar ceiling coffers.',
        featured: false,
        displayOrder: 2,
        createdAt: now,
      },
    ];
    await saveAllVideos(initialVideos);
  }

  // 5. Sample contact XML files if contacts directory is empty
  const existingContacts = await fs.readdir(CONTACTS_DIR);
  if (existingContacts.filter((f) => f.endsWith('.xml')).length === 0) {
    const sample1 = buildXml({
      ContactSubmission: {
        Id: 'contact-sample-1',
        Name: 'John Smith',
        Telephone: '0612345678',
        Email: 'john@example.com',
        Description: 'We are planning a timber exhibition pavilion for Q3 2027 and would like to request a preliminary consultation.',
        SubmissionDate: '2026-12-07',
        SubmissionTime: '09:15:30',
        Status: 'unread',
      },
    });
    await writeFileAtomic(path.join(CONTACTS_DIR, 'john-smith-20261207-091530.xml'), sample1);

    const sample2 = buildXml({
      ContactSubmission: {
        Id: 'contact-sample-2',
        Name: 'Claire Bennett',
        Telephone: '+1 415 555 0142',
        Email: 'claire.bennett@civicarts.org',
        Description: 'Requesting architectural portfolio credentials and structural timber capabilities for our municipal library annex.',
        SubmissionDate: '2026-12-07',
        SubmissionTime: '10:30:00',
        Status: 'read',
      },
    });
    await writeFileAtomic(path.join(CONTACTS_DIR, 'claire-bennett-20261207-103000.xml'), sample2);
  }
}

/* ==================== ADMIN XML OPERATIONS ==================== */

export async function getAdminAuthStatus(): Promise<{
  initialized: boolean;
  envOverride: boolean;
  adminUsername: string | null;
}> {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  const envUser = process.env.ADMIN_USERNAME?.trim() || 'admin';

  const admins = await readAdmins();
  return {
    initialized: admins.length > 0 || Boolean(envPass),
    envOverride: Boolean(envPass),
    adminUsername: envPass ? envUser : admins[0]?.username ?? null,
  };
}

export async function readAdmins(): Promise<AdminRecord[]> {
  if (!(await fileExists(ADMIN_XML_PATH))) return [];
  const raw = await fs.readFile(ADMIN_XML_PATH, 'utf8');
  const parsed = parseXmlSafe<AdminXmlShape>(raw);
  const list = parsed.AdminConfig?.Admins?.Admin ?? [];
  return list
    .filter((a) => a && a.Username && a.PasswordHash)
    .map((a) => ({
      username: String(a.Username),
      passwordHash: String(a.PasswordHash),
      role: String(a.Role || 'administrator'),
      createdAt: String(a.CreatedAt || ''),
      updatedAt: String(a.UpdatedAt || ''),
    }));
}

export async function createInitialAdmin(username: string, password: string): Promise<AdminRecord> {
  return withFileLock(ADMIN_XML_PATH, async () => {
    const existing = await readAdmins();
    if (existing.length > 0 || process.env.ADMIN_PASSWORD?.trim()) {
      throw new Error('Admin account has already been initialized');
    }
    const now = new Date().toISOString();
    const record: AdminRecord = {
      username: username.trim(),
      passwordHash: hashPassword(password),
      role: 'administrator',
      createdAt: now,
      updatedAt: now,
    };
    const xml = buildXml({
      AdminConfig: {
        Initialized: 'true',
        Admins: {
          Admin: [
            {
              Username: record.username,
              PasswordHash: record.passwordHash,
              Role: record.role,
              CreatedAt: record.createdAt,
              UpdatedAt: record.updatedAt,
            },
          ],
        },
      },
    });
    await writeFileAtomic(ADMIN_XML_PATH, xml);
    return record;
  });
}

export async function verifyAdminCredentials(
  username: string,
  password: string
): Promise<{ valid: boolean; username: string; role: string }> {
  const trimmedUser = username.trim();
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  const envUser = process.env.ADMIN_USERNAME?.trim() || 'admin';

  if (envPass) {
    const userMatches = trimmedUser.toLowerCase() === envUser.toLowerCase();
    const passBufA = Buffer.from(password);
    const passBufB = Buffer.from(envPass);
    const passMatches =
      passBufA.length === passBufB.length && crypto.timingSafeEqual(passBufA, passBufB);
    if (userMatches && passMatches) {
      return { valid: true, username: envUser, role: 'administrator' };
    }
  }

  const admins = await readAdmins();
  const match = admins.find((a) => a.username.toLowerCase() === trimmedUser.toLowerCase());
  if (!match) {
    // Perform dummy scrypt work to mitigate timing user enumeration
    verifyPassword(password, 'scrypt:00000000000000000000000000000000:' + '00'.repeat(64));
    return { valid: false, username: trimmedUser, role: '' };
  }

  const ok = verifyPassword(password, match.passwordHash);
  return { valid: ok, username: match.username, role: match.role };
}

export async function updateAdminAccount(
  currentUsername: string,
  currentPassword: string,
  newUsername: string,
  newPassword?: string
): Promise<{ username: string }> {
  return withFileLock(ADMIN_XML_PATH, async () => {
    const check = await verifyAdminCredentials(currentUsername, currentPassword);
    if (!check.valid) {
      throw new Error('Current password is incorrect');
    }

    const admins = await readAdmins();
    const now = new Date().toISOString();
    const idx = admins.findIndex((a) => a.username.toLowerCase() === currentUsername.toLowerCase());

    const updatedRecord: AdminRecord = {
      username: newUsername.trim() || currentUsername,
      passwordHash: newPassword?.trim()
        ? hashPassword(newPassword.trim())
        : idx >= 0
          ? admins[idx].passwordHash
          : hashPassword(currentPassword),
      role: 'administrator',
      createdAt: idx >= 0 ? admins[idx].createdAt : now,
      updatedAt: now,
    };

    if (idx >= 0) {
      admins[idx] = updatedRecord;
    } else {
      admins.push(updatedRecord);
    }

    const xml = buildXml({
      AdminConfig: {
        Initialized: 'true',
        Admins: {
          Admin: admins.map((a) => ({
            Username: a.username,
            PasswordHash: a.passwordHash,
            Role: a.role,
            CreatedAt: a.createdAt,
            UpdatedAt: a.updatedAt,
          })),
        },
      },
    });
    await writeFileAtomic(ADMIN_XML_PATH, xml);
    return { username: updatedRecord.username };
  });
}

/* ==================== PAGES XML OPERATIONS ==================== */

export async function getAllPages(): Promise<CmsPage[]> {
  if (!(await fileExists(PAGES_XML_PATH))) return [];
  const raw = await fs.readFile(PAGES_XML_PATH, 'utf8');
  const parsed = parseXmlSafe<PagesXmlShape>(raw);
  const rawPages = parsed.Pages?.Page ?? [];
  return rawPages
    .map((p) => ({
      id: String(p.Id || ''),
      title: String(p.Title || ''),
      slug: String(p.Slug || ''),
      heading: String(p.Heading || ''),
      description: String(p.Description || ''),
      backgroundImage: String(p.BackgroundImage || ''),
      mainImage: String(p.MainImage || ''),
      galleryImages: Array.isArray(p.GalleryImages?.Image)
        ? p.GalleryImages.Image.map((img) => String(img)).filter(Boolean)
        : [],
      youtubeUrl: String(p.YouTubeUrl || ''),
      displayOrder: Number(p.DisplayOrder || 0) || 0,
      status: (p.Status === 'draft' ? 'draft' : 'published') as CmsPage['status'],
      seoTitle: String(p.SeoTitle || ''),
      seoDescription: String(p.SeoDescription || ''),
      seoKeywords: String(p.SeoKeywords || ''),
      createdAt: String(p.CreatedAt || ''),
      updatedAt: String(p.UpdatedAt || ''),
    }))
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export async function saveAllPages(pages: CmsPage[]): Promise<void> {
  return withFileLock(PAGES_XML_PATH, async () => {
    const xml = buildXml({
      Pages: {
        Page: pages.map((p) => ({
          Id: p.id,
          Title: p.title,
          Slug: p.slug,
          Heading: p.heading,
          Description: p.description,
          BackgroundImage: p.backgroundImage,
          MainImage: p.mainImage,
          GalleryImages: {
            Image: p.galleryImages,
          },
          YouTubeUrl: p.youtubeUrl,
          DisplayOrder: String(p.displayOrder),
          Status: p.status,
          SeoTitle: p.seoTitle,
          SeoDescription: p.seoDescription,
          SeoKeywords: p.seoKeywords,
          CreatedAt: p.createdAt,
          UpdatedAt: p.updatedAt,
        })),
      },
    });
    await writeFileAtomic(PAGES_XML_PATH, xml);
  });
}

/* ==================== SETTINGS XML OPERATIONS ==================== */

export async function getSiteSettings(): Promise<SiteSettings> {
  const raw = await fs.readFile(SETTINGS_XML_PATH, 'utf8');
  const parsed = parseXmlSafe<SettingsXmlShape>(raw);
  const s = parsed.SiteSettings ?? {};
  return {
    siteName: String(s.SiteName || 'Meridian Atelier'),
    tagline: String(s.Tagline || ''),
    heroHeading: String(s.HeroHeading || ''),
    heroSubheading: String(s.HeroSubheading || ''),
    heroBackground: String(s.HeroBackground || ''),
    heroCtaLabel: String(s.HeroCtaLabel || 'Contact Us'),
    heroCtaTarget: String(s.HeroCtaTarget || '#contact'),
    aboutTitle: String(s.AboutTitle || ''),
    aboutBody: String(s.AboutBody || ''),
    featuredYoutubeUrl: String(s.FeaturedYouTubeUrl || ''),
    featuredYoutubeTitle: String(s.FeaturedYouTubeTitle || ''),
    contactEmail: String(s.ContactEmail || ''),
    contactPhone: String(s.ContactPhone || ''),
    contactAddress: String(s.ContactAddress || ''),
    footerNote: String(s.FooterNote || ''),
    seoTitle: String(s.SeoTitle || ''),
    seoDescription: String(s.SeoDescription || ''),
    seoKeywords: String(s.SeoKeywords || ''),
    updatedAt: String(s.UpdatedAt || ''),
  };
}

export async function saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
  return withFileLock(SETTINGS_XML_PATH, async () => {
    const updated: SiteSettings = {
      ...settings,
      updatedAt: new Date().toISOString(),
    };
    const xml = buildXml({
      SiteSettings: {
        SiteName: updated.siteName,
        Tagline: updated.tagline,
        HeroHeading: updated.heroHeading,
        HeroSubheading: updated.heroSubheading,
        HeroBackground: updated.heroBackground,
        HeroCtaLabel: updated.heroCtaLabel,
        HeroCtaTarget: updated.heroCtaTarget,
        AboutTitle: updated.aboutTitle,
        AboutBody: updated.aboutBody,
        FeaturedYouTubeUrl: updated.featuredYoutubeUrl,
        FeaturedYouTubeTitle: updated.featuredYoutubeTitle,
        ContactEmail: updated.contactEmail,
        ContactPhone: updated.contactPhone,
        ContactAddress: updated.contactAddress,
        FooterNote: updated.footerNote,
        SeoTitle: updated.seoTitle,
        SeoDescription: updated.seoDescription,
        SeoKeywords: updated.seoKeywords,
        UpdatedAt: updated.updatedAt,
      },
    });
    await writeFileAtomic(SETTINGS_XML_PATH, xml);
    return updated;
  });
}

/* ==================== YOUTUBE VIDEOS XML OPERATIONS ==================== */

export async function getAllVideos(): Promise<YouTubeVideo[]> {
  if (!(await fileExists(VIDEOS_XML_PATH))) return [];
  const raw = await fs.readFile(VIDEOS_XML_PATH, 'utf8');
  const parsed = parseXmlSafe<VideosXmlShape>(raw);
  const items = parsed.YouTubeVideos?.Video ?? [];
  return items
    .map((v) => ({
      id: String(v.Id || ''),
      title: String(v.Title || ''),
      url: String(v.Url || ''),
      embedId: String(v.EmbedId || extractYouTubeId(String(v.Url || '')) || ''),
      description: String(v.Description || ''),
      featured: v.Featured === 'true',
      displayOrder: Number(v.DisplayOrder || 0) || 0,
      createdAt: String(v.CreatedAt || ''),
    }))
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export async function saveAllVideos(videos: YouTubeVideo[]): Promise<void> {
  return withFileLock(VIDEOS_XML_PATH, async () => {
    const xml = buildXml({
      YouTubeVideos: {
        Video: videos.map((v) => ({
          Id: v.id,
          Title: v.title,
          Url: v.url,
          EmbedId: v.embedId,
          Description: v.description,
          Featured: v.featured ? 'true' : 'false',
          DisplayOrder: String(v.displayOrder),
          CreatedAt: v.createdAt,
        })),
      },
    });
    await writeFileAtomic(VIDEOS_XML_PATH, xml);
  });
}

/* ==================== CONTACTS INDIVIDUAL XML OPERATIONS ==================== */

export async function createContactXmlSubmission(input: {
  name: string;
  telephone: string;
  email: string;
  description: string;
}): Promise<ContactSubmission> {
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');

  const submissionDate = `${yyyy}-${mm}-${dd}`;
  const submissionTime = `${hh}:${min}:${ss}`;
  const dateStamp = `${yyyy}${mm}${dd}-${hh}${min}${ss}`;
  const safeNameSlug = slugify(input.name) || 'visitor';

  let filename = `${safeNameSlug}-${dateStamp}.xml`;
  let targetPath = resolveConfinedPath(CONTACTS_DIR, filename);

  if (await fileExists(targetPath)) {
    const uniqueSuffix = crypto.randomBytes(2).toString('hex');
    filename = `${safeNameSlug}-${dateStamp}-${uniqueSuffix}.xml`;
    targetPath = resolveConfinedPath(CONTACTS_DIR, filename);
  }

  const id = `contact-${dateStamp}-${crypto.randomBytes(3).toString('hex')}`;
  const submission: ContactSubmission = {
    filename,
    id,
    name: input.name.trim(),
    telephone: input.telephone.trim(),
    email: input.email.trim(),
    description: input.description.trim(),
    submissionDate,
    submissionTime,
    status: 'unread',
  };

  const xml = buildXml({
    ContactSubmission: {
      Id: submission.id,
      Name: submission.name,
      Telephone: submission.telephone,
      Email: submission.email,
      Description: submission.description,
      SubmissionDate: submission.submissionDate,
      SubmissionTime: submission.submissionTime,
      Status: submission.status,
    },
  });

  await writeFileAtomic(targetPath, xml);
  return { ...submission, rawXml: xml };
}

export async function getAllContactSubmissions(): Promise<ContactSubmission[]> {
  await fs.mkdir(CONTACTS_DIR, { recursive: true });
  const files = await fs.readdir(CONTACTS_DIR);
  const xmlFiles = files.filter((f) => f.endsWith('.xml'));
  const submissions: ContactSubmission[] = [];

  for (const filename of xmlFiles) {
    try {
      const fullPath = resolveConfinedPath(CONTACTS_DIR, filename);
      const rawXml = await fs.readFile(fullPath, 'utf8');
      const parsed = parseXmlSafe<ContactXmlShape>(rawXml);
      const c = parsed.ContactSubmission;
      if (!c) continue;
      submissions.push({
        filename,
        id: String(c.Id || filename),
        name: String(c.Name || ''),
        telephone: String(c.Telephone || ''),
        email: String(c.Email || ''),
        description: String(c.Description || ''),
        submissionDate: String(c.SubmissionDate || ''),
        submissionTime: String(c.SubmissionTime || ''),
        status:
          c.Status === 'read' ? 'read' : c.Status === 'archived' ? 'archived' : 'unread',
        rawXml,
      });
    } catch {
      // Skip malformed external file safely
    }
  }

  return submissions.sort((a, b) => {
    const stampA = `${a.submissionDate}T${a.submissionTime}`;
    const stampB = `${b.submissionDate}T${b.submissionTime}`;
    return stampB.localeCompare(stampA);
  });
}

export async function updateContactStatus(
  filename: string,
  status: 'unread' | 'read' | 'archived'
): Promise<ContactSubmission> {
  const targetPath = resolveConfinedPath(CONTACTS_DIR, filename);
  return withFileLock(targetPath, async () => {
    const rawXml = await fs.readFile(targetPath, 'utf8');
    const parsed = parseXmlSafe<ContactXmlShape>(rawXml);
    const c = parsed.ContactSubmission;
    if (!c) {
      throw new Error('Contact submission not found');
    }
    const updatedXml = buildXml({
      ContactSubmission: {
        Id: String(c.Id || filename),
        Name: String(c.Name || ''),
        Telephone: String(c.Telephone || ''),
        Email: String(c.Email || ''),
        Description: String(c.Description || ''),
        SubmissionDate: String(c.SubmissionDate || ''),
        SubmissionTime: String(c.SubmissionTime || ''),
        Status: status,
      },
    });
    await writeFileAtomic(targetPath, updatedXml);
    return {
      filename,
      id: String(c.Id || filename),
      name: String(c.Name || ''),
      telephone: String(c.Telephone || ''),
      email: String(c.Email || ''),
      description: String(c.Description || ''),
      submissionDate: String(c.SubmissionDate || ''),
      submissionTime: String(c.SubmissionTime || ''),
      status,
      rawXml: updatedXml,
    };
  });
}

export async function deleteContactSubmission(filename: string): Promise<void> {
  const targetPath = resolveConfinedPath(CONTACTS_DIR, filename);
  await withFileLock(targetPath, async () => {
    await fs.unlink(targetPath);
  });
}

/* ==================== MEDIA LIBRARY OPERATIONS ==================== */

export async function listMediaAssets(): Promise<MediaAsset[]> {
  const assets: MediaAsset[] = [];
  for (const category of ['backgrounds', 'images'] as const) {
    const dir = category === 'backgrounds' ? BACKGROUNDS_DIR : IMAGES_DIR;
    await fs.mkdir(dir, { recursive: true });
    const files = await fs.readdir(dir);
    for (const filename of files) {
      if (!/\.(jpg|jpeg|png|gif|webp)$/i.test(filename)) continue;
      const fullPath = resolveConfinedPath(dir, filename);
      const stat = await fs.stat(fullPath);
      assets.push({
        filename,
        category,
        url: `/assets/${category}/${filename}`,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      });
    }
  }
  return assets.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}
