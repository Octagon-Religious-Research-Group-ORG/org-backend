import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export const MAX_LESSONS = 40;
export const MAX_QUESTIONS = 100;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;
export const MAX_LESSON_TITLE_LENGTH = 160;
/** Fits the API's 100 kB body limit even when every character needs 3 bytes. */
export const MAX_LESSON_BODY_LENGTH = 20_000;
export const MAX_QUESTION_LENGTH = 1_000;
export const MAX_OPTION_LENGTH = 500;
export const MIN_PASS_PERCENT = 50;
export const DEFAULT_PASS_PERCENT = 80;

/** There is one course: its row's `_id`. */
export const COURSE_ID = 'course';

@Schema({ _id: false, versionKey: false })
export class EamLesson {
  @Prop({ type: String, required: true })
  id: string;

  @Prop({ type: String, required: true, maxlength: MAX_LESSON_TITLE_LENGTH })
  title: string;

  /** Paragraphs separated by a blank line; plain text. */
  @Prop({ type: String, required: true, maxlength: MAX_LESSON_BODY_LENGTH })
  body: string;
}
export const EamLessonSchema = SchemaFactory.createForClass(EamLesson);

@Schema({ _id: false, versionKey: false })
export class EamOption {
  @Prop({ type: String, required: true })
  id: string;

  @Prop({ type: String, required: true, maxlength: MAX_OPTION_LENGTH })
  text: string;
}
export const EamOptionSchema = SchemaFactory.createForClass(EamOption);

@Schema({ _id: false, versionKey: false })
export class EamQuestion {
  @Prop({ type: String, required: true })
  id: string;

  @Prop({ type: String, required: true, maxlength: MAX_QUESTION_LENGTH })
  text: string;

  @Prop({ type: [EamOptionSchema], required: true })
  options: EamOption[];

  /** The right option's id. Admins only: no member response may include it. */
  @Prop({ type: String, required: true })
  correctOptionId: string;

  /** The lesson to read again after a wrong answer. */
  @Prop({ type: String })
  lessonId?: string;
}
export const EamQuestionSchema = SchemaFactory.createForClass(EamQuestion);

/**
 * The one training course: what the admins are writing (the draft), which
 * version members get, and the switch. No row means nobody has written
 * anything: the code's sample is the draft, nothing is published and the
 * switch is off.
 *
 * It names no person; who changed what is in the moderation log.
 */
@Schema({
  collection: 'eamcourses',
  timestamps: true,
  autoIndex: false,
  autoCreate: false,
})
export class EamCourse {
  @Prop({ type: String, required: true })
  _id: string;

  /** Rises by one with every change, so a stale screen cannot overwrite. */
  @Prop({ type: Number, required: true, min: 1 })
  revision: number;

  @Prop({ type: [EamLessonSchema], default: [] })
  lessons: EamLesson[];

  @Prop({ type: [EamQuestionSchema], default: [] })
  questions: EamQuestion[];

  @Prop({ type: Number, required: true, min: MIN_PASS_PERCENT, max: 100 })
  passPercent: number;

  /** The version members read; absent until the first publication. */
  @Prop({ type: Number, min: 1 })
  publishedVersion?: number;

  /** The switch. Off unless an admin turned it on. */
  @Prop({ type: Boolean, required: true, default: false })
  open: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}
export type EamCourseDocument = HydratedDocument<EamCourse>;
export const EamCourseSchema = SchemaFactory.createForClass(EamCourse);

/**
 * A published course, kept as it was: a member's record says which version
 * they passed, and this is what that version said. Never changed.
 */
@Schema({
  collection: 'eamcourseversions',
  autoIndex: false,
  autoCreate: false,
  versionKey: false,
})
export class EamCourseVersion {
  /** The version number. */
  @Prop({ type: Number, required: true, min: 1, immutable: true })
  _id: number;

  @Prop({ type: [EamLessonSchema], required: true, immutable: true })
  lessons: EamLesson[];

  @Prop({ type: [EamQuestionSchema], required: true, immutable: true })
  questions: EamQuestion[];

  @Prop({ type: Number, required: true, immutable: true })
  passPercent: number;

  @Prop({ type: Date, required: true, immutable: true })
  publishedAt: Date;
}
export type EamCourseVersionDocument = HydratedDocument<EamCourseVersion>;
export const EamCourseVersionSchema =
  SchemaFactory.createForClass(EamCourseVersion);
