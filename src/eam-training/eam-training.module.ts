import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AccountDeletion,
  AccountDeletionSchema,
} from '../member-data/schemas/account-deletion.schema';
import { AccountNotDeletedGuard } from '../members/account-not-deleted.guard';
import { MemberWriteThrottleGuard } from '../members/member-write-throttle.guard';
import { MembersModule } from '../members/members.module';
import { ModerationThrottleGuard } from '../members/moderation/moderation-throttle.guard';
import { ModerationModule } from '../moderation/moderation.module';
import {
  SocialProfile,
  SocialProfileSchema,
} from '../social/schemas/social-profile.schema';
import { EamCourseService } from './eam-course.service';
import { EamHoldersService } from './eam-holders.service';
import { EamRecordsService } from './eam-records.service';
import {
  AdminEamTrainingController,
  AdminEamTrainingWritesController,
  MyEamTestController,
  MyEamTrainingController,
} from './eam-training.controller';
import {
  EamCourse,
  EamCourseSchema,
  EamCourseVersion,
  EamCourseVersionSchema,
} from './schemas/eam-course.schema';
import {
  EamAttempt,
  EamAttemptSchema,
  EamRecord,
  EamRecordSchema,
} from './schemas/eam-record.schema';

/**
 * The training and test behind the "Entheogen-approved Member" status: the
 * step after "Request EaM" (Chunk 12). It asks the members module who is
 * reading; nothing imports it but the member-data module (the export and the
 * purge), so there is no cycle.
 */
@Module({
  imports: [
    MembersModule,
    ModerationModule,
    MongooseModule.forFeature([
      { name: EamCourse.name, schema: EamCourseSchema },
      { name: EamCourseVersion.name, schema: EamCourseVersionSchema },
      { name: EamAttempt.name, schema: EamAttemptSchema },
      { name: EamRecord.name, schema: EamRecordSchema },
      { name: SocialProfile.name, schema: SocialProfileSchema },
      { name: AccountDeletion.name, schema: AccountDeletionSchema },
    ]),
  ],
  controllers: [
    MyEamTrainingController,
    MyEamTestController,
    AdminEamTrainingController,
    AdminEamTrainingWritesController,
  ],
  providers: [
    EamCourseService,
    EamRecordsService,
    EamHoldersService,
    AccountNotDeletedGuard,
    MemberWriteThrottleGuard,
    ModerationThrottleGuard,
  ],
  exports: [EamRecordsService],
})
export class EamTrainingModule {}
