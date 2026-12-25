import {
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from './catalog';
import {
  OfferingCategory,
  OfferingCategoryDocument,
} from './schemas/offering-category.schema';
import {
  Product,
  ProductCategory,
  ProductDocument,
} from './schemas/product.schema';

@Injectable()
export class ProductsService implements OnApplicationBootstrap {
  constructor(
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(OfferingCategory.name)
    private readonly categoryModel: Model<OfferingCategoryDocument>,
  ) {}

  /**
   * Fills in what the database does not hold yet, and only that: admins edit
   * the catalogue now, so a restart must not put the first wording back.
   */
  async onApplicationBootstrap() {
    const upsert = { upsert: true, setDefaultsOnInsert: true };
    await Promise.all([
      ...INITIAL_CATEGORIES.map(({ _id, ...category }) =>
        this.categoryModel
          .updateOne({ _id }, { $setOnInsert: category }, upsert)
          .exec(),
      ),
      ...INITIAL_PRODUCTS.map(async (product) => {
        const { slug, position } = product;
        await this.productModel
          .updateOne({ slug }, { $setOnInsert: product }, upsert)
          .exec();
        // Stored before offerings had a place on the page.
        await this.productModel
          .updateOne(
            { slug, position: { $exists: false } },
            { $set: { position } },
          )
          .exec();
      }),
    ]);
  }

  /** The tabs of the offerings page, in order. */
  async findCategories() {
    const categories = await this.categoryModel
      .find({})
      .sort({ position: 1, name: 1 })
      .lean()
      .exec();
    return categories.map(({ _id, name }) => ({ slug: _id, name }));
  }

  async hasCategory(slug: ProductCategory) {
    return (await this.categoryModel.exists({ _id: slug }).exec()) !== null;
  }

  /** What the public page shows: everything that is not paused. */
  async findAll(category?: ProductCategory) {
    return this.productModel
      .find({
        availability: { $ne: 'paused' },
        ...(category ? { category } : {}),
      })
      .sort({ position: 1, name: 1 })
      .lean()
      .exec();
  }

  async findBySlug(slug: string) {
    const product = await this.productModel.findOne({ slug }).lean().exec();
    if (!product) {
      throw new NotFoundException('That offering is not available.');
    }
    return product;
  }

  /** As {@link findBySlug}, but a paused offering (or a draft) is not shown. */
  async findPublic(slug: string) {
    const product = await this.findBySlug(slug);
    if (product.availability === 'paused') {
      throw new NotFoundException('That offering is not available.');
    }
    return product;
  }

  async findOrderableVariant(slug: string, variantId: string) {
    const product = await this.findBySlug(slug);
    if (product.availability === 'paused') {
      throw new NotFoundException('That offering is not currently orderable.');
    }
    const variant = product.variants.find((item) => item.id === variantId);
    if (!variant) {
      throw new NotFoundException('That offering option is not available.');
    }
    return { product, variant };
  }
}
