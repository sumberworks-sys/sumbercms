export type PageStatus = 'published' | 'draft';

export interface CmsPage {
  id: string;
  title: string;
  slug: string;
  heading: string;
  description: string;
  backgroundImage: string;
  mainImage: string;
  galleryImages: string[];
  youtubeUrl: string;
  displayOrder: number;
  status: PageStatus;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  createdAt: string;
  updatedAt: string;
}

export interface SiteSettings {
  siteName: string;
  tagline: string;
  heroHeading: string;
  heroSubheading: string;
  heroBackground: string;
  heroCtaLabel: string;
  heroCtaTarget: string;
  aboutTitle: string;
  aboutBody: string;
  featuredYoutubeUrl: string;
  featuredYoutubeTitle: string;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  footerNote: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  updatedAt: string;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  url: string;
  embedId: string;
  description: string;
  featured: boolean;
  displayOrder: number;
  createdAt: string;
}

export interface ContactSubmission {
  filename: string;
  id: string;
  name: string;
  telephone: string;
  email: string;
  description: string;
  submissionDate: string;
  submissionTime: string;
  status: 'unread' | 'read' | 'archived';
  rawXml?: string;
}

export interface MediaAsset {
  filename: string;
  category: 'images' | 'backgrounds';
  url: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface DashboardStats {
  publishedPages: number;
  draftPages: number;
  totalMessages: number;
  unreadMessages: number;
  totalMedia: number;
  totalVideos: number;
  latestMessages: ContactSubmission[];
}

export interface AdminSessionInfo {
  username: string;
  role: string;
  csrfToken: string;
}
