import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type ClientSession, type Connection, Model, Types } from 'mongoose';
import { inTransaction } from '../db/transactions';
import { cleanMemberTitle, hasVisibleText } from '../membership/member-text';
import { ModerationLogService } from '../moderation/moderation-log.service';
import {
  SocialProfile,
  type SocialProfileDocument,
} from '../social/schemas/social-profile.schema';
import {
  EamRecord,
  type EamRecordDocument,
  type EamState,
} from './schemas/eam-record.schema';

export const HOLDERS_PAGE_SIZE = 25;
export const NO_SUCH_RECORD = 'That training record does not exist.';
export const OWN_RECORD =
  'Another admin must decide about your own training record.';
export const NOT_WAITING =
  'This record is not waiting for a decision any more. Reload the list.';
export const ALREADY_WITHDRAWN = 'This status was already withdrawn.';
export const REASON_NEEDED = 'Please say why, for the admins’ log.';
export const PAGE_NOT_APPROVED =
  'This member has no approved page, so the status cannot be given.';

/** One member's training record, as an admin sees it. */
export interface HolderView {
  recordId: string;
  state: EamState;
  userId: string;
  /** The member's page, while they have an approved one. */
  page?: { slug: string; displayName: string };
  passedAt: string;
  passedVersion: number;
  score: number;
  total: number;
  decidedAt?: string;
}

type RecordRow = EamRecord & { _id: Types.ObjectId };

/** The admins' view of who passed and who holds the status. */
@Injectable()
export class EamHoldersService {
  constructor(
    @InjectModel(EamRecord.name)
    private readonly recordModel: Model<EamRecordDocument>,
    @InjectModel(SocialProfile.name)
    private readonly profileModel: Model<SocialProfileDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly log: ModerationLogService,
  ) {}

  async list(
    state: EamState,
    page: number,
  ): Promise<{ members: HolderView[]; hasMore: boolean }> {
    const rows = (await this.recordModel
      .find({ state })
      .sort({ passedAt: -1, _id: -1 })
      .skip((page - 1) * HOLDERS_PAGE_SIZE)
      .limit(HOLDERS_PAGE_SIZE + 1)
      .lean()
      .exec()) as unknown as RecordRow[];
    const shown = rows.slice(0, HOLDERS_PAGE_SIZE);
    const pages = await this.profileModel
      .find({
        ownerUserId: { $in: shown.map((row) => row.userId) },
        reviewStatus: 'approved',
        deletedAt: { $exists: false },
      })
      .select({ ownerUserId: 1, slug: 1, displayName: 1 })
      .lean()
      .exec();
    const pageOf = new Map(pages.map((row) => [row.ownerUserId, row]));
    return {
      members: shown.map((row) => {
        const own = pageOf.get(row.userId);
        return {
          recordId: String(row._id),
          state: row.state,
          userId: row.userId,
          ...(own
            ? { page: { slug: own.slug, displayName: own.displayName } }
            : {}),
          passedAt: row.passedAt.toISOString(),
          passedVersion: row.passedVersion,
          score: row.score,
          total: row.total,
          ...(row.decidedAt ? { decidedAt: row.decidedAt.toISOString() } : {}),
        };
      }),
      hasMore: rows.length > HOLDERS_PAGE_SIZE,
    };
  }

  /** Confirms a pass: from now on the member holds the status. */
  approve(adminId: string, recordId: string) {
    return this.decide(
      adminId,
      recordId,
      'approved',
      'Admin confirmed the Entheogen-approved status.',
      async (row, session) => {
        if (row.state !== 'waiting') throw new ConflictException(NOT_WAITING);
        const page = await this.profileModel
          .findOne({
            ownerUserId: row.userId,
            reviewStatus: 'approved',
            deletedAt: { $exists: false },
          })
          .select({ _id: 1 })
          .session(session)
          .lean()
          .exec();
        if (!page) throw new ConflictException(PAGE_NOT_APPROVED);
      },
    );
  }

  /** Says no to a pass, or takes the status back. The reason is logged. */
  async withdraw(adminId: string, recordId: string, reason: string) {
    const why = cleanMemberTitle(reason);
    if (!hasVisibleText(why)) throw new BadRequestException(REASON_NEEDED);
    return this.decide(adminId, recordId, 'withdrawn', why, (row) => {
      if (row.state === 'withdrawn') {
        throw new ConflictException(ALREADY_WITHDRAWN);
      }
    });
  }

  private async decide(
    adminId: string,
    recordId: string,
    to: EamState,
    reason: string,
    check: (row: RecordRow, session: ClientSession) => void | Promise<void>,
  ): Promise<{ state: EamState }> {
    const _id = new Types.ObjectId(recordId);
    await inTransaction(this.connection, async (session) => {
      const row = (await this.recordModel
        .findOne({ _id })
        .session(session)
        .lean()
        .exec()) as unknown as RecordRow | null;
      if (!row) throw new NotFoundException(NO_SUCH_RECORD);
      if (row.userId === adminId) throw new ForbiddenException(OWN_RECORD);
      await check(row, session);
      // The state it was read in: of two admins at once, one gets a 409.
      const done = await this.recordModel
        .updateOne(
          { _id, state: row.state },
          { $set: { state: to, decidedAt: new Date() } },
          { session },
        )
        .exec();
      if (done.matchedCount !== 1) throw new ConflictException(NOT_WAITING);
      await this.log.record(
        {
          actorUserId: adminId,
          action: to === 'approved' ? 'eam.approved' : 'eam.withdrawn',
          targetType: 'eam-record',
          targetId: recordId,
          reason,
          details: { userId: row.userId, from: row.state, to },
        },
        session,
      );
    });
    return { state: to };
  }
}
