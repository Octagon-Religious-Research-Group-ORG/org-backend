import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { readSiteEnv } from '../config/site-env';
import { PICTURE_THROTTLE } from '../config/throttle';
import {
  OFFERING_PICTURE_TYPE,
  OfferingPicturesService,
} from './offering-pictures.service';
import { ProductsService } from './products.service';

/** An address always means the same picture, so it may be kept for good. */
export const OFFERING_PICTURE_CACHE = 'public, max-age=31536000, immutable';

@Controller()
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly config: ConfigService,
    private readonly pictures: OfferingPicturesService,
  ) {}

  @Get('products')
  async findAll(@Query('category') category?: unknown) {
    if (!category) return this.products.findAll();
    // A query can also arrive as a list or an object: only text is a category.
    if (
      typeof category !== 'string' ||
      !(await this.products.hasCategory(category))
    ) {
      throw new BadRequestException('Unknown offering category.');
    }
    return this.products.findAll(category);
  }

  @Get('products/:slug')
  findOne(@Param('slug') slug: string) {
    return this.products.findPublic(slug);
  }

  @Get('offering-categories')
  findCategories() {
    return this.products.findCategories();
  }

  @Get('offering-pictures/:id')
  @Throttle({ default: PICTURE_THROTTLE })
  async picture(@Param('id') id: string, @Res() response: Response) {
    const data = await this.pictures.read(id);
    response
      .status(200)
      .set({
        'Content-Type': OFFERING_PICTURE_TYPE,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': OFFERING_PICTURE_CACHE,
        // An image tag on the website is a cross-origin load of this server.
        'Cross-Origin-Resource-Policy': 'cross-origin',
      })
      .end(data);
  }

  /**
   * Where donations are completed. On the test site the real PayPal and Venmo
   * accounts are never returned, whatever the URL settings say: the links
   * point back to the test site and `testSite` lets the page say so.
   */
  @Get('donation-config')
  getDonationConfig() {
    const base = {
      currency: 'USD',
      suggestedShippingCents: 1500,
      verification: 'manual',
    };
    if (readSiteEnv(this.config) === 'test') {
      const testUrl = `${this.config.getOrThrow<string>('PUBLIC_APP_URL')}/offerings`;
      return {
        ...base,
        testSite: true,
        paypalUrl: testUrl,
        venmoUrl: testUrl,
        paypalHandle: '(test site: no real payment)',
        venmoHandle: '(test site: no real payment)',
      };
    }
    return {
      ...base,
      testSite: false,
      paypalUrl: this.config.getOrThrow<string>('PAYPAL_DONATION_URL'),
      venmoUrl: this.config.getOrThrow<string>('VENMO_DONATION_URL'),
      paypalHandle: '@trippaardema',
      venmoHandle: '@the_org',
    };
  }
}
