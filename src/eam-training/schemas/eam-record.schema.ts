import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/**
 * - `waiting`: passed the test; an admin has not confirmed it yet;
 * - `approved`: an admin confirmed it. The only state that is the status;
 * - `withdrawn`: an admin said no, or took the status back.
 */
export const EAM_STATES = ['waiting', 'approved', 'withdrawn'] as const;
export type EamState = (typeof EAM_STATES)[number];

/**
 * One finished test. The result only: which answers a member gave is never
 * stored, in the row or in a log.
 */
@Schema({
  collection: 'eamattempts',
  autoIndex: false,
  autoCreate: false,
  versionKey: false,
})
export class EamAttempt {
  /** Clerk user id; never sent to another member. */
  @Prop({ type: String, required: true, immutable: true })
  userId: string;

  @Prop({ type: Number, required: true, immutable: true })
  courseVersion: number;

  @Prop({ type: Number, required: true, min: 0, immutable: true })
  score: number;

  @Prop({ type: Number, required: true, min: 1, immutable: true })
  total: number;

  @Prop({ type: Boolean, required: true, immutable: true })
  passed: boolean;

  /** Server time. */
  @Prop({ type: Date, required: true, immutable: true })
  at: Date;
}
export type EamAttemptDocument = HydratedDocument<EamAttempt>;
export const EamAttemptSchema = SchemaFactory.createForClass(EamAttempt);
// A member's recent attempts, the export and the purge.
EamAttemptSchema.index({ userId: 1, at: -1 });

/**
 * Where one member stands, from the first pass on: at most one row each.
 * Kept apart from the member page on purpose, so no page, directory card or
 * search result can carry it: the member and the admins are the only readers.
 */
@Schema({
  collection: 'eamrecords',
  timestamps: true,
  autoIndex: false,
  autoCreate: false,
})
export class EamRecord {
  /** Clerk user id; never sent to another member. */
  @Prop({ type: String, required: true })
  userId: string;

  @Prop({ type: String, enum: EAM_STATES, required: true })
  state: EamState;

  /** The newest pass. */
  @Prop({ type: Date, required: true })
  passedAt: Date;

  @Prop({ type: Number, required: true, min: 1 })
  passedVersion: number;

  @Prop({ type: Number, required: true, min: 0 })
  score: number;

  @Prop({ type: Number, required: true, min: 1 })
  total: number;

  /** When an admin last confirmed or withdrew it; who and why is in the log. */
  @Prop({ type: Date })
  decidedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}
export type EamRecordDocument = HydratedDocument<EamRecord>;
export const EamRecordSchema = SchemaFactory.createForClass(EamRecord);
EamRecordSchema.index({ userId: 1 }, { unique: true });
// The admins' lists, newest pass first.
EamRecordSchema.index({ state: 1, passedAt: -1 });
