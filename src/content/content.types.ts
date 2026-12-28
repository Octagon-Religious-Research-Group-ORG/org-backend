export const WEBSITE_PAGE_IDS = [
  'about',
  'community',
  'beliefs',
  'infrastructure',
  'research',
  'legal',
  'future',
  'donations',
  'events',
] as const;

export type WebsitePageId = (typeof WEBSITE_PAGE_IDS)[number];

export type ReferencePageId = Exclude<WebsitePageId, 'about' | 'events'>;

export type ReferenceBlockKind = 'lead' | 'heading' | 'paragraph' | 'outline';

export interface ReferenceBlock {
  id: string;
  kind: ReferenceBlockKind;
  text: string;
  marker?: string;
  depth?: number;
}

export interface ReferencePageContent {
  kind: 'reference';
  id: ReferencePageId;
  title: string;
  subtitle: string;
  blocks: ReferenceBlock[];
}

export interface AboutOutlineNode {
  id: string;
  marker: string;
  text: string;
  children: AboutOutlineNode[];
}

export interface AboutArticle {
  id: string;
  roman: string;
  eyebrow: string;
  lead: string;
  body: AboutOutlineNode[];
}

export interface ContactChannel {
  id: string;
  label: string;
  handle: string;
  href: string | null;
}

export interface AboutPageContent {
  kind: 'about';
  id: 'about';
  title: string;
  statusNote: string;
  articles: AboutArticle[];
  contact: {
    roman: string;
    eyebrow: string;
    intro: string;
    channels: ContactChannel[];
  };
}

/** The drawn marks an administrator can choose from. The site draws them; no file is uploaded. */
export const EVENT_MARKS = [
  'vapor',
  'beneath',
  'stillness',
  'circle',
  'fire',
  'octagon',
] as const;

export type EventMark = (typeof EVENT_MARKS)[number];

/**
 * One gathering on the Events and ceremonies tab. `what`, `who` and `ask` may
 * be empty: the site then says plainly that ORG's own words go there.
 */
export interface EventEntry {
  id: string;
  title: string;
  what: string;
  who: string;
  ask: string;
  linkLabel: string;
  linkHref: string;
  hidden: boolean;
}

/** One kind of gathering: a sub-tab. Its id is also its address on the site. */
export interface EventKind {
  id: string;
  label: string;
  mark: EventMark;
  hidden: boolean;
  entries: EventEntry[];
}

export interface EventsPageContent {
  kind: 'events';
  id: 'events';
  title: string;
  subtitle: string;
  kinds: EventKind[];
}

export type WebsitePageContent =
  AboutPageContent | ReferencePageContent | EventsPageContent;

export interface PublishedWebsitePage {
  pageId: WebsitePageId;
  revision: number;
  content: WebsitePageContent;
  publishedAt: string;
}

export interface WebsitePageSummary {
  pageId: WebsitePageId;
  title: string;
  publishedRevision: number;
  draftRevision: number | null;
  updatedAt: string;
}

export interface ContentRevision {
  revision: number;
  content: WebsitePageContent;
  publishedAt: string;
  publishedBy: string;
}

export interface ContentDraft {
  revision: number;
  basedOnPublishedRevision: number;
  content: WebsitePageContent;
  updatedAt: string;
  updatedBy: string;
}

export interface AdminWebsitePage {
  pageId: WebsitePageId;
  published: ContentRevision;
  draft: ContentDraft | null;
  history: ContentRevision[];
}
