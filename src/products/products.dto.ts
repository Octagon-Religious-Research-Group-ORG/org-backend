import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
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
import {
  AVAILABILITIES,
  type ProductAvailability,
} from './schemas/product.schema';

/** The address part of an offering, a category or an option. */
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_SLUG_LENGTH = 100;

export const MAX_OFFERINGS = 200;
export const MAX_CATEGORIES = 20;

/**
 * Where a picture may come from: a file the website ships in its own
 * `/offerings/` folder, or one uploaded here. Never another site's address.
 */
export const OFFERING_IMAGE_URL =
  /^(?:\/offerings\/[a-z0-9][a-z0-9-]*\.(?:webp|png|jpe?g)|\/offering-pictures\/[a-f0-9]{64})$/;

/** Letter first, so no key can be `__proto__` or a `$` operator. */
const OPTION_NAME = /^[A-Za-z][A-Za-z0-9 _-]{0,39}$/;

function trimmed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(trimmed);
  return typeof value === 'string' ? value.trim() : value;
}

const Trimmed = () =>
  Transform(({ value }: { value: unknown }) => trimmed(value));

export class OfferingOptionDto {
  @Trimmed()
  @Matches(OPTION_NAME, {
    message:
      'The name of a detail starts with a letter and holds letters, digits, spaces, - and _ (at most 40).',
  })
  name: string;

  @Trimmed()
  @IsString()
  @Utf16Length(1, 120)
  value: string;
}

export class OfferingVariantDto {
  /** Absent for a new option; the server makes one from the label. */
  @IsOptional()
  @Matches(SLUG)
  @Utf16Length(1, MAX_SLUG_LENGTH)
  id?: string;

  @Trimmed()
  @IsString()
  @Utf16Length(1, 120)
  label: string;

  /** Whole cents; absent means "optional donation". */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  suggestedDonationCents?: number;

  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique((option: OfferingOptionDto) => option?.name, {
    message: 'Each detail of an option needs its own name.',
  })
  @ValidateNested({ each: true })
  @Type(() => OfferingOptionDto)
  options: OfferingOptionDto[];
}

export class OfferingDto {
  @Trimmed()
  @IsString()
  @Utf16Length(1, 120)
  name: string;

  @Matches(SLUG)
  @Utf16Length(1, MAX_SLUG_LENGTH)
  category: string;

  @Trimmed()
  @IsString()
  @Utf16Length(1, 300)
  summary: string;

  @Trimmed()
  @IsString()
  @Utf16Length(1, 4_000)
  description: string;

  @IsArray()
  @ArrayMaxSize(20)
  @Trimmed()
  @IsString({ each: true })
  @Utf16Length(1, 200, { each: true })
  specifications: string[];

  @Matches(OFFERING_IMAGE_URL, {
    message:
      'The picture must be one uploaded here, or a file in the site’s own /offerings/ folder.',
  })
  imageUrl: string;

  /** What the picture shows, for people who cannot see it. */
  @Trimmed()
  @IsString()
  @Utf16Length(1, 300)
  imageAlt: string;

  @IsIn(AVAILABILITIES)
  availability: ProductAvailability;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => OfferingVariantDto)
  variants: OfferingVariantDto[];
}

export class UpdateOfferingDto extends OfferingDto {
  /** The revision the admin was looking at. */
  @IsInt()
  @Min(0)
  baseRevision: number;
}

export class AvailabilityDto {
  @IsIn(AVAILABILITIES)
  availability: ProductAvailability;
}

export class CategoryDto {
  @Trimmed()
  @IsString()
  @Utf16Length(1, 60)
  name: string;
}

export class OrderDto {
  /** Every address, in the order wanted. */
  @IsArray()
  @ArrayMaxSize(MAX_OFFERINGS)
  @ArrayUnique()
  @Matches(SLUG, { each: true })
  slugs: string[];
}
