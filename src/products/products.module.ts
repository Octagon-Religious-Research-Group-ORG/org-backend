import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ModerationModule } from '../moderation/moderation.module';
import {
  AdminOfferingsController,
  AdminOfferingsWritesController,
} from './admin-offerings.controller';
import { CatalogAdminService } from './catalog-admin.service';
import { CatalogThrottleGuard } from './catalog-throttle.guard';
import { OfferingPicturesService } from './offering-pictures.service';
import {
  OfferingCategory,
  OfferingCategorySchema,
} from './schemas/offering-category.schema';
import {
  OfferingPicture,
  OfferingPictureSchema,
} from './schemas/offering-picture.schema';
import { Product, ProductSchema } from './schemas/product.schema';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [
    ModerationModule,
    MongooseModule.forFeature([
      { name: Product.name, schema: ProductSchema },
      { name: OfferingCategory.name, schema: OfferingCategorySchema },
      { name: OfferingPicture.name, schema: OfferingPictureSchema },
    ]),
  ],
  controllers: [
    ProductsController,
    AdminOfferingsController,
    AdminOfferingsWritesController,
  ],
  providers: [
    CatalogAdminService,
    CatalogThrottleGuard,
    OfferingPicturesService,
    ProductsService,
  ],
  exports: [ProductsService],
})
export class ProductsModule {}
