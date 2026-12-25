import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { seconds, Throttle } from '@nestjs/throttler';
import { AdminRoleGuard } from '../auth/admin-role.guard';
import { ClerkAuthGuard } from '../auth/auth.guard';
import { getUserSub } from '../auth/auth.helpers';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { WriteThrottle } from '../config/throttle';
import { AccountNotDeletedGuard } from '../members/account-not-deleted.guard';
import { MemberWriteThrottleGuard } from '../members/member-write-throttle.guard';
import { MembersService } from '../members/members.service';
import { ModerationThrottleGuard } from '../members/moderation/moderation-throttle.guard';
import { NoStoreWhenSignedInInterceptor } from '../members/no-store.interceptor';
import { EamCourseService } from './eam-course.service';
import { EamHoldersService } from './eam-holders.service';
import { EamRecordsService } from './eam-records.service';
import {
  BaseRevisionDto,
  HoldersQueryDto,
  ItemParamsDto,
  MoveItemDto,
  OpenDto,
  PassPercentDto,
  RecordParamsDto,
  SaveLessonDto,
  SaveQuestionDto,
  SubmitTestDto,
  WithdrawDto,
} from './eam-training.dto';

/**
 * Editing a course is many small saves: more a minute than a member's write,
 * and on the moderators' daily ration, not the member one.
 */
const EDIT_THROTTLE = { ttl: seconds(60), limit: 60 };

/** The signed-in member's training and status. No route takes an account id. */
@Controller('me/eam-training')
@UseGuards(ClerkAuthGuard)
@UseInterceptors(NoStoreWhenSignedInInterceptor)
export class MyEamTrainingController {
  constructor(
    private readonly members: MembersService,
    private readonly records: EamRecordsService,
  ) {}

  @Get()
  async training(@Req() request: AuthenticatedRequest) {
    const viewer = await this.members.resolveViewer(request);
    return this.records.training({ ...viewer, userId: getUserSub(request) });
  }

  /** What a member gate reads: `{ approved }` and the member's own dates. */
  @Get('status')
  async status(@Req() request: AuthenticatedRequest) {
    const viewer = await this.members.resolveViewer(request);
    return this.records.status({ ...viewer, userId: getUserSub(request) });
  }
}

@Controller('me/eam-training')
@UseGuards(ClerkAuthGuard, AccountNotDeletedGuard, MemberWriteThrottleGuard)
@UseInterceptors(NoStoreWhenSignedInInterceptor)
export class MyEamTestController {
  constructor(
    private readonly members: MembersService,
    private readonly records: EamRecordsService,
  ) {}

  @Post('attempts')
  @WriteThrottle()
  async submit(
    @Req() request: AuthenticatedRequest,
    @Body() body: SubmitTestDto,
  ) {
    const viewer = await this.members.resolveViewer(request);
    return this.records.submit(
      { ...viewer, userId: getUserSub(request) },
      body.version,
      body.answers,
    );
  }
}

/** The admin reads: the real Clerk admin role, never a token claim. */
@Controller('admin/eam-training')
@UseGuards(ClerkAuthGuard, AdminRoleGuard)
@UseInterceptors(NoStoreWhenSignedInInterceptor)
export class AdminEamTrainingController {
  constructor(
    private readonly course: EamCourseService,
    private readonly holders: EamHoldersService,
  ) {}

  @Get()
  view() {
    return this.course.adminView();
  }

  @Get('members')
  list(@Query() query: HoldersQueryDto) {
    return this.holders.list(query.state ?? 'waiting', query.page ?? 1);
  }
}

/** The admin writes: each one logged. */
@Controller('admin/eam-training')
@UseGuards(ClerkAuthGuard, AdminRoleGuard, ModerationThrottleGuard)
@UseInterceptors(NoStoreWhenSignedInInterceptor)
@Throttle({ default: EDIT_THROTTLE })
export class AdminEamTrainingWritesController {
  constructor(
    private readonly course: EamCourseService,
    private readonly holders: EamHoldersService,
  ) {}

  @Put('draft/lessons')
  saveLesson(
    @Req() request: AuthenticatedRequest,
    @Body() { baseRevision, ...lesson }: SaveLessonDto,
  ) {
    return this.course.saveLesson(getUserSub(request), baseRevision, lesson);
  }

  @Put('draft/questions')
  saveQuestion(
    @Req() request: AuthenticatedRequest,
    @Body() { baseRevision, ...question }: SaveQuestionDto,
  ) {
    return this.course.saveQuestion(
      getUserSub(request),
      baseRevision,
      question,
    );
  }

  @Put('draft/pass-percent')
  setPassPercent(
    @Req() request: AuthenticatedRequest,
    @Body() body: PassPercentDto,
  ) {
    return this.course.setPassPercent(
      getUserSub(request),
      body.baseRevision,
      body.passPercent,
    );
  }

  @Delete('draft/:kind/:id')
  remove(
    @Req() request: AuthenticatedRequest,
    @Param() item: ItemParamsDto,
    @Query() query: BaseRevisionDto,
  ) {
    return this.course.remove(
      getUserSub(request),
      query.baseRevision,
      item.kind,
      item.id,
    );
  }

  @Post('draft/:kind/:id/move')
  move(
    @Req() request: AuthenticatedRequest,
    @Param() item: ItemParamsDto,
    @Body() body: MoveItemDto,
  ) {
    return this.course.move(
      getUserSub(request),
      body.baseRevision,
      item.kind,
      item.id,
      body.direction,
    );
  }

  @Post('publish')
  publish(@Req() request: AuthenticatedRequest, @Body() body: BaseRevisionDto) {
    return this.course.publish(getUserSub(request), body.baseRevision);
  }

  @Put('open')
  setOpen(@Req() request: AuthenticatedRequest, @Body() body: OpenDto) {
    return this.course.setOpen(getUserSub(request), body.open);
  }

  @Post('members/:recordId/approve')
  approve(
    @Req() request: AuthenticatedRequest,
    @Param() { recordId }: RecordParamsDto,
  ) {
    return this.holders.approve(getUserSub(request), recordId);
  }

  @Post('members/:recordId/withdraw')
  withdraw(
    @Req() request: AuthenticatedRequest,
    @Param() { recordId }: RecordParamsDto,
    @Body() body: WithdrawDto,
  ) {
    return this.holders.withdraw(getUserSub(request), recordId, body.reason);
  }
}
