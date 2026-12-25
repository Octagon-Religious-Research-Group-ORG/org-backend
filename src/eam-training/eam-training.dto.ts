import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Utf16Length } from '../membership/utf16-length';
import { ITEM_KINDS, type ItemKind, type MoveDirection } from './course-rules';
import {
  MAX_LESSON_BODY_LENGTH,
  MAX_LESSON_TITLE_LENGTH,
  MAX_OPTION_LENGTH,
  MAX_OPTIONS,
  MAX_QUESTION_LENGTH,
  MAX_QUESTIONS,
  MIN_OPTIONS,
  MIN_PASS_PERCENT,
} from './schemas/eam-course.schema';
import { EAM_STATES, type EamState } from './schemas/eam-record.schema';

/** A lesson's, question's or option's id. */
const ITEM_ID = /^[A-Za-z0-9-]{1,40}$/;
/** What the moderation log holds. */
const MAX_WITHDRAW_REASON_LENGTH = 500;
const MAX_REVISION = 1_000_000_000;

/** The draft's revision the admin was looking at. */
export class BaseRevisionDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_REVISION)
  baseRevision: number;
}

export class SaveLessonDto extends BaseRevisionDto {
  @IsOptional()
  @IsString()
  @Matches(ITEM_ID)
  id?: string;

  @IsString()
  @Utf16Length(1, MAX_LESSON_TITLE_LENGTH)
  title: string;

  @IsString()
  @Utf16Length(1, MAX_LESSON_BODY_LENGTH)
  body: string;
}

export class SaveQuestionDto extends BaseRevisionDto {
  @IsOptional()
  @IsString()
  @Matches(ITEM_ID)
  id?: string;

  @IsString()
  @Utf16Length(1, MAX_QUESTION_LENGTH)
  text: string;

  @IsArray()
  @ArrayMinSize(MIN_OPTIONS)
  @ArrayMaxSize(MAX_OPTIONS)
  @IsString({ each: true })
  @Utf16Length(1, MAX_OPTION_LENGTH, { each: true })
  options: string[];

  /** Which option is right, counted from 0. */
  @IsInt()
  @Min(0)
  @Max(MAX_OPTIONS - 1)
  correct: number;

  @IsOptional()
  @IsString()
  @Matches(ITEM_ID)
  lessonId?: string;
}

export class ItemParamsDto {
  @IsIn(ITEM_KINDS)
  kind: ItemKind;

  @IsString()
  @Matches(ITEM_ID)
  id: string;
}

export class MoveItemDto extends BaseRevisionDto {
  @IsIn(['up', 'down'])
  direction: MoveDirection;
}

export class PassPercentDto extends BaseRevisionDto {
  @IsInt()
  @Min(MIN_PASS_PERCENT)
  @Max(100)
  passPercent: number;
}

export class OpenDto {
  @IsBoolean()
  open: boolean;
}

export class HoldersQueryDto {
  @IsOptional()
  @IsIn(EAM_STATES)
  state?: EamState;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000)
  page?: number;
}

export class RecordParamsDto {
  @IsString()
  @Matches(/^[0-9a-f]{24}$/i)
  recordId: string;
}

/** Why a status was withheld or taken back; for the admins' log. */
export class WithdrawDto {
  @IsString()
  @Utf16Length(1, MAX_WITHDRAW_REASON_LENGTH)
  reason: string;
}

export class AnswerDto {
  @IsString()
  @Matches(ITEM_ID)
  questionId: string;

  @IsString()
  @Matches(ITEM_ID)
  optionId: string;
}

export class SubmitTestDto {
  @IsInt()
  @Min(1)
  @Max(MAX_REVISION)
  version: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_QUESTIONS)
  @ValidateNested({ each: true })
  @Type(() => AnswerDto)
  answers: AnswerDto[];
}
