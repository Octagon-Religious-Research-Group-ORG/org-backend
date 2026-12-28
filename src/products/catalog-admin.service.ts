import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ModerationLogService } from '../moderation/moderation-log.service';
import {
  OFFERING_PICTURE_PATH,
  OfferingPicturesService,
} from './offering-pictures.service';
import {
  MAX_CATEGORIES,
  MAX_OFFERINGS,
  OfferingDto,
  OfferingVariantDto,
  UpdateOfferingDto,
} from './products.dto';
import {
  OfferingCategory,
  OfferingCategoryDocument,
} from './schemas/offering-category.schema';
import {
  Product,
  ProductAvailability,
  ProductDocument,
  ProductVariant,
} from './schemas/product.schema';

export const CHANGED_MEANWHILE =
  'Someone else changed this meanwhile. Reload it, then make your change again.';

/** `Glass Drip Tip` becomes `glass-drip-tip`; at most 60 characters. */
export function slugOf(name: string, fallback: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

/** The first of `slug`, `slug-2`, `slug-3`… that is not taken. */
export function freeSlug(slug: string, taken: ReadonlySet<string>): string {
  let free = slug;
  for (let n = 2; taken.has(free); n++) free = `${slug}-${n}`;
  return free;
}

/**
 * The options as stored. An option keeps its id, so dockets that hold it still
 * find it after a rename; an id this offering never had is not taken on trust.
 */
function storedVariants(
  input: OfferingVariantDto[],
  existing: ProductVariant[],
): ProductVariant[] {
  const known = new Set(existing.map((variant) => variant.id));
  const kept = input.flatMap(({ id }) => (id && known.has(id) ? [id] : []));
  const used = new Set(kept);
  if (used.size !== kept.length) {
    throw new BadRequestException('The same option was sent twice.');
  }
  // A new option never takes the id of one removed: that is another thing.
  const taken = new Set(known);
  return input.map(({ id, label, suggestedDonationCents, options }) => {
    const ownId =
      id && known.has(id) ? id : freeSlug(slugOf(label, 'option'), taken);
    taken.add(ownId);
    return {
      id: ownId,
      label,
      ...(suggestedDonationCents === undefined ||
      suggestedDonationCents === null
        ? {}
        : { suggestedDonationCents }),
      options: Object.fromEntries(
        options.map(({ name, value }) => [name, value]),
      ),
    };
  });
}

function isDuplicateKey(error: unknown) {
  return (error as { code?: unknown } | null)?.code === 11000;
}

/** Matches a revision; an offering never edited has none stored. */
function atRevision(revision: number) {
  return revision === 0 ? { $in: [0, null] } : revision;
}

/**
 * What an admin does to the offerings catalogue. Nothing here deletes: an
 * offering is paused, which takes it off the page. Every change is written to
 * the moderation log, before and after, as setting changes are.
 */
@Injectable()
export class CatalogAdminService {
  constructor(
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(OfferingCategory.name)
    private readonly categoryModel: Model<OfferingCategoryDocument>,
    private readonly pictures: OfferingPicturesService,
    private readonly log: ModerationLogService,
  ) {}

  /** Everything, paused offerings and empty categories included. */
  async catalog() {
    const [offerings, categories] = await Promise.all([
      this.productModel.find({}).sort({ position: 1, name: 1 }).lean().exec(),
      this.categoryModel.find({}).sort({ position: 1, name: 1 }).lean().exec(),
    ]);
    return {
      offerings: offerings.map((offering) => ({
        ...offering,
        revision: offering.revision ?? 0,
      })),
      categories: categories.map(({ _id, name }) => ({ slug: _id, name })),
    };
  }

  async addOffering(actorUserId: string, input: OfferingDto) {
    await this.checkReferences(input);
    const existing = await this.productModel
      .find({})
      .select({ slug: 1, position: 1 })
      .lean()
      .exec();
    if (existing.length >= MAX_OFFERINGS) {
      throw new BadRequestException(
        `The catalogue holds at most ${MAX_OFFERINGS} offerings.`,
      );
    }
    const slug = freeSlug(
      slugOf(input.name, 'offering'),
      new Set(existing.map((offering) => offering.slug)),
    );
    await this.logged(
      { actorUserId, slug, reason: 'Admin added an offering.' },
      async () => {
        try {
          await this.productModel.create({
            ...input,
            slug,
            variants: storedVariants(input.variants, []),
            position: nextPosition(existing),
            revision: 0,
          });
        } catch (error) {
          if (isDuplicateKey(error)) {
            throw new ConflictException(CHANGED_MEANWHILE);
          }
          throw error;
        }
      },
    );
    return { slug };
  }

  /** @throws ConflictException when another admin saved it first */
  async updateOffering(
    actorUserId: string,
    slug: string,
    { baseRevision, ...input }: UpdateOfferingDto,
  ) {
    const current = await this.offering(slug);
    if ((current.revision ?? 0) !== baseRevision) {
      throw new ConflictException(CHANGED_MEANWHILE);
    }
    await this.checkReferences(input);
    const variants = storedVariants(input.variants, current.variants);
    await this.logged(
      { actorUserId, slug, reason: 'Admin edited an offering.' },
      () => this.write(slug, baseRevision, { ...input, variants }),
    );
    return { slug };
  }

  async setAvailability(
    actorUserId: string,
    slug: string,
    availability: ProductAvailability,
  ) {
    const current = await this.offering(slug);
    await this.logged(
      {
        actorUserId,
        slug,
        reason: 'Admin changed whether an offering can be requested.',
        details: { from: current.availability, to: availability },
      },
      () => this.write(slug, current.revision ?? 0, { availability }),
    );
    return { slug, availability };
  }

  async orderOfferings(actorUserId: string, slugs: string[]) {
    const offerings = await this.productModel
      .find({})
      .select({ slug: 1 })
      .lean()
      .exec();
    checkSameSet(
      slugs,
      offerings.map((offering) => offering.slug),
    );
    await this.logged(
      {
        actorUserId,
        slug: 'catalogue',
        reason: 'Admin changed the order of the offerings.',
      },
      async () => {
        for (const [position, slug] of slugs.entries()) {
          await this.productModel
            .updateOne({ slug }, { $set: { position } })
            .exec();
        }
      },
    );
    return { slugs };
  }

  async addCategory(actorUserId: string, name: string) {
    const existing = await this.categories();
    if (existing.length >= MAX_CATEGORIES) {
      throw new BadRequestException(
        `The catalogue holds at most ${MAX_CATEGORIES} categories.`,
      );
    }
    checkNameIsFree(name, existing);
    const slug = freeSlug(
      slugOf(name, 'category'),
      new Set(existing.map((category) => category._id)),
    );
    await this.logged(
      { actorUserId, slug, reason: 'Admin added an offering category.' },
      async () => {
        try {
          await this.categoryModel.create({
            _id: slug,
            name,
            position: nextPosition(existing),
          });
        } catch (error) {
          if (isDuplicateKey(error)) {
            throw new ConflictException(CHANGED_MEANWHILE);
          }
          throw error;
        }
      },
      'offering-category',
    );
    return { slug, name };
  }

  /** The address stays, so the offerings in it stay in it. */
  async renameCategory(actorUserId: string, slug: string, name: string) {
    const existing = await this.categories();
    const current = existing.find((category) => category._id === slug);
    if (!current) {
      throw new NotFoundException('That category does not exist.');
    }
    checkNameIsFree(
      name,
      existing.filter((category) => category !== current),
    );
    await this.logged(
      {
        actorUserId,
        slug,
        reason: 'Admin renamed an offering category.',
        details: { from: current.name, to: name },
      },
      () =>
        this.categoryModel.updateOne({ _id: slug }, { $set: { name } }).exec(),
      'offering-category',
    );
    return { slug, name };
  }

  async orderCategories(actorUserId: string, slugs: string[]) {
    const existing = await this.categories();
    checkSameSet(
      slugs,
      existing.map((category) => category._id),
    );
    await this.logged(
      {
        actorUserId,
        slug: 'catalogue',
        reason: 'Admin changed the order of the offering categories.',
      },
      async () => {
        for (const [position, _id] of slugs.entries()) {
          await this.categoryModel
            .updateOne({ _id }, { $set: { position } })
            .exec();
        }
      },
      'offering-category',
    );
    return { slugs };
  }

  private categories() {
    return this.categoryModel.find({}).lean().exec();
  }

  private async offering(slug: string) {
    const offering = await this.productModel.findOne({ slug }).lean().exec();
    if (!offering) {
      throw new NotFoundException('That offering does not exist.');
    }
    return offering;
  }

  /** The category exists, and an uploaded picture is really there. */
  private async checkReferences(
    input: Pick<OfferingDto, 'category' | 'imageUrl'>,
  ) {
    if (!(await this.categoryModel.exists({ _id: input.category }).exec())) {
      throw new BadRequestException('Choose one of the categories.');
    }
    if (
      input.imageUrl.startsWith(OFFERING_PICTURE_PATH) &&
      !(await this.pictures.isStored(input.imageUrl))
    ) {
      throw new BadRequestException('Upload the picture again.');
    }
  }

  /** Changes an offering only while it is still at this revision. */
  private async write(
    slug: string,
    revision: number,
    fields: Partial<Product>,
  ) {
    const { matchedCount } = await this.productModel
      .updateOne(
        { slug, revision: atRevision(revision) },
        { $set: { ...fields, revision: revision + 1 } },
        { runValidators: true },
      )
      .exec();
    if (matchedCount === 0) throw new ConflictException(CHANGED_MEANWHILE);
  }

  private async logged(
    change: {
      actorUserId: string;
      slug: string;
      reason: string;
      details?: Record<string, unknown>;
    },
    apply: () => Promise<unknown>,
    targetType = 'offering',
  ) {
    const { slug, ...rest } = change;
    const entry = { ...rest, targetType, targetId: slug };
    await this.log.record({ ...entry, action: 'offering.change.requested' });
    await apply();
    await this.log.record({ ...entry, action: 'offering.change.applied' });
  }
}

function nextPosition(existing: Array<{ position?: number }>) {
  return Math.max(-1, ...existing.map(({ position }) => position ?? 0)) + 1;
}

/** A list sent from a page that has since changed would lose an entry. */
function checkSameSet(sent: string[], stored: string[]) {
  const known = new Set(stored);
  if (sent.length !== stored.length || !sent.every((slug) => known.has(slug))) {
    throw new ConflictException(CHANGED_MEANWHILE);
  }
}

function checkNameIsFree(name: string, others: Array<{ name: string }>) {
  const wanted = name.toLowerCase();
  if (others.some((other) => other.name.toLowerCase() === wanted)) {
    throw new BadRequestException('There is already a category of that name.');
  }
}
