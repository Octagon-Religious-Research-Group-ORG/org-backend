import type {
  StoredPublishedRevision,
  StoredWebsitePage,
} from './content.models';
import type {
  AdminWebsitePage,
  ContentRevision,
  PublishedWebsitePage,
  WebsitePageContent,
  WebsitePageSummary,
} from './content.types';

export function toPublicWebsitePage(
  page: StoredWebsitePage,
): PublishedWebsitePage {
  return {
    pageId: page.pageId,
    revision: page.published.revision,
    content: withoutHidden(page.published.content),
    publishedAt: toIso(page.published.publishedAt),
  };
}

/** What an administrator hid stays in the workbench; it never leaves by the public address. */
function withoutHidden(content: WebsitePageContent): WebsitePageContent {
  if (content.kind !== 'events') return content;
  return {
    ...content,
    kinds: content.kinds
      .filter((eventKind) => !eventKind.hidden)
      .map((eventKind) => ({
        ...eventKind,
        entries: eventKind.entries.filter((entry) => !entry.hidden),
      })),
  };
}

export function toWebsitePageSummary(
  page: StoredWebsitePage,
): WebsitePageSummary {
  return {
    pageId: page.pageId,
    title: page.published.content.title,
    publishedRevision: page.published.revision,
    draftRevision: page.draft?.revision ?? null,
    updatedAt: toIso(page.draft?.updatedAt ?? page.published.publishedAt),
  };
}

export function toAdminWebsitePage(page: StoredWebsitePage): AdminWebsitePage {
  return {
    pageId: page.pageId,
    published: toContentRevision(page.published),
    draft: page.draft
      ? {
          revision: page.draft.revision,
          basedOnPublishedRevision: page.draft.basedOnPublishedRevision,
          content: page.draft.content,
          updatedAt: toIso(page.draft.updatedAt),
          updatedBy: page.draft.updatedBy,
        }
      : null,
    history: (page.history ?? []).map(toContentRevision),
  };
}

function toContentRevision(revision: StoredPublishedRevision): ContentRevision {
  return {
    revision: revision.revision,
    content: revision.content,
    publishedAt: toIso(revision.publishedAt),
    publishedBy: revision.publishedBy,
  };
}

function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
