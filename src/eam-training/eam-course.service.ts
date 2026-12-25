import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import { inTransaction } from '../db/transactions';
import { ModerationLogService } from '../moderation/moderation-log.service';
import {
  CourseRuleError,
  type ItemKind,
  type LessonInput,
  moveItem,
  type MoveDirection,
  publishProblems,
  type QuestionInput,
  removeItem,
  saveLesson,
  saveQuestion,
} from './course-rules';
import { type CourseContent, SAMPLE_COURSE } from './sample-course';
import {
  COURSE_ID,
  EamCourse,
  type EamCourseDocument,
  EamCourseVersion,
  type EamCourseVersionDocument,
} from './schemas/eam-course.schema';

export const COURSE_CHANGED =
  'The training was changed in another window. Reload to see it, then try again.';
export const NOTHING_PUBLISHED =
  'Publish the training first: there is nothing for members to read yet.';

/** The course as the admin editor sees it, right answers included. */
export interface AdminCourseView extends CourseContent {
  /** 0 while nobody has written anything and the sample is shown. */
  revision: number;
  open: boolean;
  publishedVersion?: number;
  /** What still stops it being published; empty when nothing does. */
  problems: string[];
}

/** A published course with its version number. */
export interface PublishedCourse extends CourseContent {
  version: number;
}

type CourseRow = CourseContent & {
  revision: number;
  open: boolean;
  publishedVersion?: number;
};

function isDuplicateKey(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 11000;
}

/** Runs a rule, answering a refusal as a 400 with the rule's own words. */
export function refused<T>(rule: () => T): T {
  try {
    return rule();
  } catch (error) {
    if (error instanceof CourseRuleError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}

/**
 * The training course (priority: the "entheogen-approved" path): one draft
 * the admins edit, published versions that never change, and a switch.
 *
 * Shipped OFF, and it stays off by itself: opening needs a published
 * version, and publishing refuses the sample.
 */
@Injectable()
export class EamCourseService {
  constructor(
    @InjectModel(EamCourse.name)
    private readonly courseModel: Model<EamCourseDocument>,
    @InjectModel(EamCourseVersion.name)
    private readonly versionModel: Model<EamCourseVersionDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly log: ModerationLogService,
  ) {}

  async adminView(): Promise<AdminCourseView> {
    const {
      lessons,
      questions,
      passPercent,
      revision,
      open,
      publishedVersion,
    } = await this.read();
    const content = { lessons, questions, passPercent };
    return {
      ...content,
      revision,
      open,
      ...(publishedVersion === undefined ? {} : { publishedVersion }),
      problems: publishProblems(content),
    };
  }

  /** What members get now, or null while the switch is off. */
  async openCourse(): Promise<PublishedCourse | null> {
    const { open, publishedVersion } = await this.read();
    if (!open || publishedVersion === undefined) return null;
    const row = (await this.versionModel
      .findOne({ _id: publishedVersion })
      .lean()
      .exec()) as unknown as CourseContent | null;
    return (
      row && {
        version: publishedVersion,
        lessons: row.lessons,
        questions: row.questions,
        passPercent: row.passPercent,
      }
    );
  }

  saveLesson(adminId: string, base: number, input: LessonInput) {
    return this.edit(adminId, base, 'lesson-saved', (course) =>
      saveLesson(course, input),
    );
  }

  saveQuestion(adminId: string, base: number, input: QuestionInput) {
    return this.edit(adminId, base, 'question-saved', (course) =>
      saveQuestion(course, input),
    );
  }

  remove(adminId: string, base: number, kind: ItemKind, id: string) {
    return this.edit(
      adminId,
      base,
      kind === 'lessons' ? 'lesson-removed' : 'question-removed',
      (course) => removeItem(course, kind, id),
    );
  }

  move(
    adminId: string,
    base: number,
    kind: ItemKind,
    id: string,
    direction: MoveDirection,
  ) {
    return this.edit(adminId, base, 'moved', (course) =>
      moveItem(course, kind, id, direction),
    );
  }

  setPassPercent(adminId: string, base: number, passPercent: number) {
    return this.edit(adminId, base, 'pass-mark-set', (course) => ({
      ...course,
      passPercent,
    }));
  }

  /**
   * Freezes the draft as the next version; members get it from now on when
   * the switch is on.
   *
   * @throws BadRequestException while anything stands in the way, the sample
   *   included / ConflictException for a stale screen
   */
  async publish(adminId: string, base: number): Promise<AdminCourseView> {
    await inTransaction(this.connection, async (session) => {
      const course = await this.at(base);
      const { lessons, questions, passPercent } = course;
      const problems = publishProblems({ lessons, questions, passPercent });
      if (problems.length > 0) {
        throw new BadRequestException(problems.join(' '));
      }
      const version = (course.publishedVersion ?? 0) + 1;
      try {
        await this.versionModel.create(
          [
            {
              _id: version,
              lessons,
              questions,
              passPercent,
              publishedAt: new Date(),
            },
          ],
          { session },
        );
      } catch (error) {
        // Two admins at once: the other one's version is already there.
        if (isDuplicateKey(error)) throw new ConflictException(COURSE_CHANGED);
        throw error;
      }
      const done = await this.courseModel
        .updateOne(
          { _id: COURSE_ID, revision: base },
          { $set: { publishedVersion: version, revision: base + 1 } },
          { session },
        )
        .exec();
      if (done.matchedCount !== 1) throw new ConflictException(COURSE_CHANGED);
      await this.record(
        adminId,
        'eam.course.published',
        `Admin published version ${version} of the EaM training.`,
        `version-${version}`,
        session,
      );
    });
    return this.adminView();
  }

  /** @throws ConflictException when opening before anything is published */
  async setOpen(adminId: string, open: boolean): Promise<AdminCourseView> {
    await inTransaction(this.connection, async (session) => {
      const done = await this.courseModel
        .updateOne(
          { _id: COURSE_ID, publishedVersion: { $exists: true } },
          { $set: { open } },
          { session },
        )
        .exec();
      if (done.matchedCount !== 1) {
        throw new ConflictException(NOTHING_PUBLISHED);
      }
      await this.record(
        adminId,
        open ? 'eam.course.opened' : 'eam.course.closed',
        open
          ? 'Admin opened the EaM training to members.'
          : 'Admin closed the EaM training.',
        open ? 'open' : 'closed',
        session,
      );
    });
    return this.adminView();
  }

  private async read(): Promise<CourseRow> {
    const row = (await this.courseModel
      .findOne({ _id: COURSE_ID })
      .lean()
      .exec()) as unknown as CourseRow | null;
    return row ?? { ...SAMPLE_COURSE, revision: 0, open: false };
  }

  /** @throws ConflictException unless the course is still at `base` */
  private async at(base: number): Promise<CourseRow> {
    const course = await this.read();
    if (course.revision !== base) throw new ConflictException(COURSE_CHANGED);
    return course;
  }

  /** One change to the draft, on top of the revision the admin was looking at. */
  private async edit(
    adminId: string,
    base: number,
    kind: string,
    change: (course: CourseContent) => CourseContent,
  ): Promise<AdminCourseView> {
    const { lessons, questions, passPercent } = await this.at(base);
    const next = refused(() => change({ lessons, questions, passPercent }));
    if (base === 0) {
      try {
        await this.courseModel.create({
          _id: COURSE_ID,
          ...next,
          revision: 1,
          open: false,
        });
      } catch (error) {
        if (isDuplicateKey(error)) throw new ConflictException(COURSE_CHANGED);
        throw error;
      }
    } else {
      const done = await this.courseModel
        .updateOne(
          { _id: COURSE_ID, revision: base },
          { $set: { ...next, revision: base + 1 } },
          { runValidators: true },
        )
        .exec();
      if (done.matchedCount !== 1) throw new ConflictException(COURSE_CHANGED);
    }
    await this.record(
      adminId,
      'eam.course.edited',
      'Admin edited the draft of the EaM training.',
      kind,
    );
    return this.adminView();
  }

  private record(
    actorUserId: string,
    action: string,
    reason: string,
    kind: string,
    session?: Parameters<ModerationLogService['record']>[1],
  ) {
    return this.log.record(
      {
        actorUserId,
        action,
        targetType: 'eam-course',
        targetId: COURSE_ID,
        reason,
        details: { kind },
      },
      session,
    );
  }
}
