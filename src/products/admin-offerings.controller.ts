import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { AdminRoleGuard } from '../auth/admin-role.guard';
import { ClerkAuthGuard } from '../auth/auth.guard';
import { getUserSub } from '../auth/auth.helpers';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { CATALOG_WRITE_THROTTLE, WriteThrottle } from '../config/throttle';
import { NoStoreWhenSignedInInterceptor } from '../members/no-store.interceptor';
import { CatalogAdminService } from './catalog-admin.service';
import { CatalogThrottleGuard } from './catalog-throttle.guard';
import {
  MAX_OFFERING_PICTURE_BYTES,
  OfferingPicturesService,
} from './offering-pictures.service';
import {
  AvailabilityDto,
  CategoryDto,
  OfferingDto,
  OrderDto,
  UpdateOfferingDto,
} from './products.dto';

/**
 * The offerings catalogue as an admin sees it. The real Clerk admin role, as
 * the rest of the admin dashboard: a token claim that opens the order queue
 * does not open this.
 */
@Controller('admin/offerings')
@UseGuards(ClerkAuthGuard, AdminRoleGuard)
@UseInterceptors(NoStoreWhenSignedInInterceptor)
export class AdminOfferingsController {
  constructor(private readonly catalog: CatalogAdminService) {}

  @Get()
  all() {
    return this.catalog.catalog();
  }
}

/** The catalogue's writes: each logged, and on a daily ration of their own. */
@Controller('admin/offerings')
@UseGuards(ClerkAuthGuard, AdminRoleGuard, CatalogThrottleGuard)
@UseInterceptors(NoStoreWhenSignedInInterceptor)
@Throttle({ default: CATALOG_WRITE_THROTTLE })
export class AdminOfferingsWritesController {
  constructor(
    private readonly catalog: CatalogAdminService,
    private readonly pictures: OfferingPicturesService,
  ) {}

  @Post('items')
  add(@Req() request: AuthenticatedRequest, @Body() body: OfferingDto) {
    return this.catalog.addOffering(getUserSub(request), body);
  }

  @Put('items/:slug')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('slug') slug: string,
    @Body() body: UpdateOfferingDto,
  ) {
    return this.catalog.updateOffering(getUserSub(request), slug, body);
  }

  @Put('items/:slug/availability')
  setAvailability(
    @Req() request: AuthenticatedRequest,
    @Param('slug') slug: string,
    @Body() body: AvailabilityDto,
  ) {
    return this.catalog.setAvailability(
      getUserSub(request),
      slug,
      body.availability,
    );
  }

  @Put('item-order')
  orderItems(@Req() request: AuthenticatedRequest, @Body() body: OrderDto) {
    return this.catalog.orderOfferings(getUserSub(request), body.slugs);
  }

  @Post('categories')
  addCategory(@Req() request: AuthenticatedRequest, @Body() body: CategoryDto) {
    return this.catalog.addCategory(getUserSub(request), body.name);
  }

  @Put('categories/:slug')
  renameCategory(
    @Req() request: AuthenticatedRequest,
    @Param('slug') slug: string,
    @Body() body: CategoryDto,
  ) {
    return this.catalog.renameCategory(getUserSub(request), slug, body.name);
  }

  @Put('category-order')
  orderCategories(
    @Req() request: AuthenticatedRequest,
    @Body() body: OrderDto,
  ) {
    return this.catalog.orderCategories(getUserSub(request), body.slugs);
  }

  @Post('pictures')
  @WriteThrottle()
  @UseInterceptors(
    FileInterceptor('picture', {
      limits: { fileSize: MAX_OFFERING_PICTURE_BYTES, files: 1, fields: 0 },
    }),
  )
  addPicture(@UploadedFile() file: { buffer: Buffer } | undefined) {
    return this.pictures.store(file?.buffer);
  }
}
