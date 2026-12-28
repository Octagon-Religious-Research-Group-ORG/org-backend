import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { Viewer } from '../members/profile-access';
import { type Answer, grade } from './course-rules';
import { EamCourseService, refused } from './eam-course.service';
import type { EamLesson, EamOption } from './schemas/eam-course.schema';
import {
  EamAttempt,
  type EamAttemptDocument,
  EamRecord,
  type EamRecordDocument,
  type EamState,
} from './schemas/eam-record.schema';

/** Tests a member may finish in any 24 hours: time to read, not to guess. */
export const ATTEMPTS_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export const TRAINING_CLOSED = 'The EaM training is not open.';
export const TRAINING_NEEDS_APPROVED_PAGE =
  'The training is for members whose page has been approved.';
export const TRAINING_UPDATED =
  'The training was updated since you opened it. Reload it to take the current test.';
export const ALREADY_PASSED = 'You have already passed this test.';
export const NO_ATTEMPTS_LEFT = `You can take the test ${ATTEMPTS_PER_DAY} times in 24 hours. Please read the lessons again and come back later.`;

/** The member's own status, and the one thing a gate reads. */
export interface EamStatusView {
  /** True only while an admin's confirmation stands AND the page is approved. */
  approved: boolean;
  /** Absent before a first pass. */
  state?: EamState;
  passedAt?: string;
  decidedAt?: string;
}

/** The test without its answers: `correctOptionId` never leaves the server. */
export interface QuestionView {
  id: string;
  text: string;
  options: EamOption[];
}

export type TrainingView =
  | { open: false }
  | { open: true; block: 'needs-approved-page' }
  | {
      open: true;
      version: number;
      passPercent: number;
      lessons: EamLesson[];
      questions: QuestionView[];
      attemptsLeft: number;
      status: EamStatusView;
      /** This version's test is behind them; nothing left to take. */
      passedThisVersion: boolean;
    };

export interface AttemptResult {
  passed: boolean;
  score: number;
  total: number;
  readAgain: string[];
  attemptsLeft: number;
  status: EamStatusView;
}

type MemberViewer = Viewer & { userId: string };

interface RecordRow {
  state: EamState;
  passedAt: Date;
  passedVersion: number;
  decidedAt?: Date;
}

function isMember(viewer: Viewer) {
  return viewer.kind === 'named-member' || viewer.kind === 'anonymous-member';
}

/**
 * The member's side of the training: reading it, taking the test, and the
 * status. A pass alone is NOT the status: an admin confirms each one, since
 * ORG's own membership page asks for more than a test.
 *
 * Nothing in this backend reads the status to allow or refuse anything. A
 * gate that wants it calls `isApproved`; which gate, if any, is ORG's
 * decision.
 */
@Injectable()
export class EamRecordsService {
  constructor(
    @InjectModel(EamAttempt.name)
    private readonly attemptModel: Model<EamAttemptDocument>,
    @InjectModel(EamRecord.name)
    private readonly recordModel: Model<EamRecordDocument>,
    private readonly course: EamCourseService,
  ) {}

  /** For a gate: does this reader hold the status right now? */
  async isApproved(viewer: Viewer): Promise<boolean> {
    if (!viewer.userId || !isMember(viewer)) return false;
    return (await this.row(viewer.userId))?.state === 'approved';
  }

  async status(viewer: MemberViewer): Promise<EamStatusView> {
    return this.statusOf(viewer, await this.row(viewer.userId));
  }

  async training(viewer: MemberViewer): Promise<TrainingView> {
    const course = await this.course.openCourse();
    if (!course) return { open: false };
    if (!isMember(viewer)) return { open: true, block: 'needs-approved-page' };
    const row = await this.row(viewer.userId);
    return {
      open: true,
      version: course.version,
      passPercent: course.passPercent,
      lessons: course.lessons.map(({ id, title, body }) => ({
        id,
        title,
        body,
      })),
      // Written out by name, so the right answer cannot slip through.
      questions: course.questions.map(({ id, text, options }) => ({
        id,
        text,
        options: options.map((option) => ({
          id: option.id,
          text: option.text,
        })),
      })),
      attemptsLeft: await this.attemptsLeft(viewer.userId),
      status: this.statusOf(viewer, row),
      passedThisVersion: hasPassed(row, course.version),
    };
  }

  /**
   * Marks a finished test. The result is kept; the answers are not.
   *
   * @throws ForbiddenException while closed or without an approved page
   * @throws ConflictException for an older version, a test already passed,
   *   or no attempts left (counted before the write: two tests sent at the
   *   very same moment can go one over, which costs nothing)
   * @throws BadRequestException for a test not fully answered
   */
  async submit(
    viewer: MemberViewer,
    version: number,
    answers: Answer[],
  ): Promise<AttemptResult> {
    const course = await this.course.openCourse();
    if (!course) throw new ForbiddenException(TRAINING_CLOSED);
    if (!isMember(viewer)) {
      throw new ForbiddenException(TRAINING_NEEDS_APPROVED_PAGE);
    }
    if (course.version !== version) {
      throw new ConflictException(TRAINING_UPDATED);
    }
    const { userId } = viewer;
    if (hasPassed(await this.row(userId), version)) {
      throw new ConflictException(ALREADY_PASSED);
    }
    const left = await this.attemptsLeft(userId);
    if (left === 0) throw new ConflictException(NO_ATTEMPTS_LEFT);
    const result = refused(() => grade(course, answers));
    const at = new Date();
    const { score, total, passed } = result;
    await this.attemptModel.create({
      userId,
      courseVersion: version,
      score,
      total,
      passed,
      at,
    });
    if (passed) {
      await this.recordPass(userId, {
        passedAt: at,
        passedVersion: version,
        score,
        total,
      });
    }
    return {
      ...result,
      attemptsLeft: left - 1,
      status: this.statusOf(viewer, await this.row(userId)),
    };
  }

  /** The account purge (Chunk 17): nothing about the person stays here. */
  async purgeForAccount(userId: string): Promise<void> {
    await this.attemptModel.deleteMany({ userId }).exec();
    await this.recordModel.deleteMany({ userId }).exec();
  }

  /** "Download my data": the member's own results and status. */
  async exportFor(userId: string) {
    const attempts = (await this.attemptModel
      .find({ userId })
      .sort({ at: 1 })
      .lean()
      .exec()) as unknown as EamAttempt[];
    const row = await this.row(userId);
    return {
      testsTaken: attempts.map((attempt) => ({
        takenAt: attempt.at.toISOString(),
        trainingVersion: attempt.courseVersion,
        score: attempt.score,
        outOf: attempt.total,
        passed: attempt.passed,
      })),
      ...(row ? { status: rowView(row) } : {}),
    };
  }

  private async row(userId: string): Promise<RecordRow | null> {
    return await this.recordModel
      .findOne({ userId })
      .select({ state: 1, passedAt: 1, passedVersion: 1, decidedAt: 1 })
      .lean()
      .exec();
  }

  private statusOf(viewer: Viewer, row: RecordRow | null): EamStatusView {
    return {
      approved: isMember(viewer) && row?.state === 'approved',
      ...(row ? rowView(row) : {}),
    };
  }

  private async attemptsLeft(userId: string): Promise<number> {
    const recent = await this.attemptModel
      .countDocuments({ userId, at: { $gt: new Date(Date.now() - DAY_MS) } })
      .exec();
    return Math.max(0, ATTEMPTS_PER_DAY - recent);
  }

  /**
   * A pass on a newer version keeps a standing approval; any other pass
   * waits for an admin.
   */
  private async recordPass(
    userId: string,
    pass: Pick<EamRecord, 'passedAt' | 'passedVersion' | 'score' | 'total'>,
  ) {
    const keepApproval = async () =>
      (
        await this.recordModel
          .updateOne({ userId, state: 'approved' }, { $set: pass })
          .exec()
      ).matchedCount === 1;
    if (await keepApproval()) return;
    try {
      await this.recordModel
        .updateOne(
          { userId, state: { $ne: 'approved' } },
          { $set: { ...pass, state: 'waiting' } },
          { upsert: true, runValidators: true },
        )
        .exec();
    } catch (error) {
      // An admin approved an earlier pass in between: that approval stands.
      if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
      await keepApproval();
    }
  }
}

function hasPassed(row: RecordRow | null, version: number): boolean {
  return (
    row !== null && row.state !== 'withdrawn' && row.passedVersion >= version
  );
}

function rowView(row: RecordRow) {
  return {
    state: row.state,
    passedAt: row.passedAt.toISOString(),
    ...(row.decidedAt ? { decidedAt: row.decidedAt.toISOString() } : {}),
  };
}
