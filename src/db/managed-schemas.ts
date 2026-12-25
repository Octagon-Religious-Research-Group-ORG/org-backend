import type { Schema } from 'mongoose';
import { AdminInboxEntrySchema } from '../admin-inbox/schemas/admin-inbox.schema';
import { AnchorLeafSchema } from '../anchoring/schemas/anchor-leaf.schema';
import { AnchorRunLockSchema } from '../anchoring/schemas/anchor-run-lock.schema';
import {
  AnchorLogCheckpointSchema,
  AnchorLogLeafSchema,
} from '../anchoring/schemas/anchor-log.schema';
import { TimestampAnchorSchema } from '../anchoring/schemas/timestamp-anchor.schema';
import { ConsentRecordSchema } from '../membership/schemas/consent-record.schema';
import { MemberContactsSchema } from '../membership/schemas/member-contacts.schema';
import { VisitRecordSchema } from '../membership/schemas/visit-record.schema';
import { OrgSettingSchema } from '../members/schemas/org-setting.schema';
import { ModerationLogEntrySchema } from '../moderation/schemas/moderation-log.schema';
import { ReportSchema } from '../moderation/schemas/report.schema';
import { ReportQuotaSchema } from '../moderation/schemas/report-quota.schema';
import { BeliefTabSchema } from '../social/schemas/belief-tab.schema';
import { BeliefVoteSchema } from '../social/schemas/belief-vote.schema';
import { BlockVersionSchema } from '../social/schemas/block-version.schema';
import { ClaimSchema } from '../social/schemas/claim.schema';
import { CommentSchema } from '../social/schemas/comment.schema';
import { CommentVersionSchema } from '../social/schemas/comment-version.schema';
import { ImportRecordSchema } from '../social/schemas/import-record.schema';
import { ProfileBlockSchema } from '../social/schemas/profile-block.schema';
import { SocialProfileSchema } from '../social/schemas/social-profile.schema';
import { VoteHistoryEntrySchema } from '../social/schemas/vote-history.schema';
import { VoteTallySchema } from '../social/schemas/vote-tally.schema';
import { EmailBudgetDaySchema } from '../member-notifications/schemas/email-budget.schema';
import { NotificationDigestRowSchema } from '../member-notifications/schemas/notification-digest.schema';
import { NotificationPrefsRowSchema } from '../member-notifications/schemas/notification-prefs.schema';
import { NotificationQueueRowSchema } from '../member-notifications/schemas/notification-queue.schema';
import { SearchEntrySchema } from '../search/schemas/search-entry.schema';
import { SearchFragmentHideSchema } from '../search/schemas/search-fragment-hide.schema';
import { SearchFragmentPairSchema } from '../search/schemas/search-fragment-pair.schema';
import { SearchTermWindowSchema } from '../search/schemas/search-term-window.schema';
import { AccountDeletionSchema } from '../member-data/schemas/account-deletion.schema';
import { PurgeRunLockSchema } from '../member-data/schemas/purge-run-lock.schema';
import { WebhookEventSchema } from '../member-data/schemas/webhook-event.schema';
import { UserWriteGateSchema } from '../member-data/schemas/user-write-gate.schema';
import { ConnectionBlockSchema } from '../connections/schemas/connection-block.schema';
import { ConnectionSettingsSchema } from '../connections/schemas/connection-settings.schema';
import { MemberConnectionSchema } from '../connections/schemas/connection.schema';
import {
  EamCourseSchema,
  EamCourseVersionSchema,
} from '../eam-training/schemas/eam-course.schema';
import {
  EamAttemptSchema,
  EamRecordSchema,
} from '../eam-training/schemas/eam-record.schema';

/**
 * Every collection whose indexes are created deliberately (`autoIndex: false`).
 *
 * The ONE list read by the startup check, the `db:indexes` CLI and the module
 * that registers the models, so a new collection cannot be indexed in one place
 * and forgotten in another. `managed-schemas.spec.ts` fails if a schema with
 * `autoIndex: false` is missing from it.
 */
export const MANAGED_SCHEMAS: ReadonlyArray<{ name: string; schema: Schema }> =
  [
    { name: 'SocialProfile', schema: SocialProfileSchema },
    { name: 'ProfileBlock', schema: ProfileBlockSchema },
    { name: 'BlockVersion', schema: BlockVersionSchema },
    { name: 'BeliefTab', schema: BeliefTabSchema },
    { name: 'Comment', schema: CommentSchema },
    { name: 'CommentVersion', schema: CommentVersionSchema },
    { name: 'ImportRecord', schema: ImportRecordSchema },
    { name: 'ModerationLogEntry', schema: ModerationLogEntrySchema },
    { name: 'ConsentRecord', schema: ConsentRecordSchema },
    { name: 'MemberContacts', schema: MemberContactsSchema },
    { name: 'VisitRecord', schema: VisitRecordSchema },
    { name: 'OrgSetting', schema: OrgSettingSchema },
    { name: 'BeliefVote', schema: BeliefVoteSchema },
    { name: 'VoteHistoryEntry', schema: VoteHistoryEntrySchema },
    { name: 'VoteTally', schema: VoteTallySchema },
    { name: 'Claim', schema: ClaimSchema },
    { name: 'AdminInboxEntry', schema: AdminInboxEntrySchema },
    { name: 'Report', schema: ReportSchema },
    { name: 'ReportQuota', schema: ReportQuotaSchema },
    { name: 'NotificationPrefsRow', schema: NotificationPrefsRowSchema },
    { name: 'NotificationQueueRow', schema: NotificationQueueRowSchema },
    { name: 'NotificationDigestRow', schema: NotificationDigestRowSchema },
    { name: 'EmailBudgetDay', schema: EmailBudgetDaySchema },
    { name: 'SearchEntry', schema: SearchEntrySchema },
    { name: 'SearchTermWindow', schema: SearchTermWindowSchema },
    { name: 'SearchFragmentHide', schema: SearchFragmentHideSchema },
    { name: 'SearchFragmentPair', schema: SearchFragmentPairSchema },
    { name: 'TimestampAnchor', schema: TimestampAnchorSchema },
    { name: 'AnchorLeaf', schema: AnchorLeafSchema },
    { name: 'AnchorRunLock', schema: AnchorRunLockSchema },
    { name: 'AnchorLogLeaf', schema: AnchorLogLeafSchema },
    { name: 'AnchorLogCheckpoint', schema: AnchorLogCheckpointSchema },
    { name: 'WebhookEvent', schema: WebhookEventSchema },
    { name: 'PurgeRunLock', schema: PurgeRunLockSchema },
    { name: 'AccountDeletion', schema: AccountDeletionSchema },
    { name: 'UserWriteGate', schema: UserWriteGateSchema },
    { name: 'MemberConnection', schema: MemberConnectionSchema },
    { name: 'ConnectionBlock', schema: ConnectionBlockSchema },
    { name: 'ConnectionSettings', schema: ConnectionSettingsSchema },
    { name: 'EamCourse', schema: EamCourseSchema },
    { name: 'EamCourseVersion', schema: EamCourseVersionSchema },
    { name: 'EamAttempt', schema: EamAttemptSchema },
    { name: 'EamRecord', schema: EamRecordSchema },
  ];
