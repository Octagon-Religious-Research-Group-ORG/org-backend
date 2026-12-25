/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
// The catalogue over real HTTP: the real pipe and the real admin guard, with
// only the sign-in, the admin lookup and the storage faked.
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AdminAccessService } from '../src/auth/admin-access.service';
import { ClerkAuthGuard } from '../src/auth/auth.guard';
import { configureHttpApp } from '../src/config/http-app';
import {
  AdminOfferingsController,
  AdminOfferingsWritesController,
} from '../src/products/admin-offerings.controller';
import { CatalogAdminService } from '../src/products/catalog-admin.service';
import { CatalogThrottleGuard } from '../src/products/catalog-throttle.guard';
import {
  MAX_OFFERING_PICTURE_BYTES,
  OfferingPicturesService,
} from '../src/products/offering-pictures.service';
import {
  OFFERING_PICTURE_CACHE,
  ProductsController,
} from '../src/products/products.controller';
import { ProductsService } from '../src/products/products.service';

const catalog = {
  catalog: jest.fn().mockResolvedValue({ offerings: [], categories: [] }),
  addOffering: jest.fn().mockResolvedValue({ slug: 'new' }),
  updateOffering: jest.fn().mockResolvedValue({ slug: 'mesh' }),
  setAvailability: jest.fn().mockResolvedValue({}),
  orderOfferings: jest.fn().mockResolvedValue({}),
  addCategory: jest.fn().mockResolvedValue({}),
  renameCategory: jest.fn().mockResolvedValue({}),
  orderCategories: jest.fn().mockResolvedValue({}),
};
const pictures = {
  store: jest.fn().mockResolvedValue({ imageUrl: '/offering-pictures/x' }),
  read: jest.fn().mockResolvedValue(Buffer.from('webp')),
};

const offering = {
  name: ' Sample ',
  category: 'tools',
  summary: 'A sample.',
  description: 'Longer.',
  specifications: [' One '],
  imageUrl: '/offerings/sample.webp',
  imageAlt: 'A sample',
  availability: 'paused',
  variants: [
    { label: 'Standard', options: [{ name: 'size', value: 'Small' }] },
  ],
};
const clean = { ...offering, name: 'Sample', specifications: ['One'] };

/** `Bearer admin`, or a member whose token claims every order permission. */
const signIn: CanActivate = {
  canActivate(context: ExecutionContext) {
    const http = context.switchToHttp().getRequest();
    const who = String(http.headers.authorization ?? '').slice(7);
    if (!who) throw new UnauthorizedException();
    http.auth = {
      payload: {
        sub: `user_${who}`,
        permissions: ['read:orders', 'update:orders', 'update:content'],
      },
    };
    return true;
  },
};

describe('offerings catalogue over HTTP', () => {
  let app: NestExpressApplication;
  const call = (
    method: 'get' | 'post' | 'put',
    path: string,
    who: string | null = 'admin',
  ) => {
    const sent = request(app.getHttpServer())[method](`/api/v1${path}`);
    return who ? sent.set('Authorization', `Bearer ${who}`) : sent;
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [
        ProductsController,
        AdminOfferingsController,
        AdminOfferingsWritesController,
      ],
      providers: [
        CatalogThrottleGuard,
        { provide: ProductsService, useValue: {} },
        { provide: ConfigService, useValue: {} },
        { provide: CatalogAdminService, useValue: catalog },
        { provide: OfferingPicturesService, useValue: pictures },
        {
          provide: AdminAccessService,
          useValue: {
            hasAdminAccess: (http: { auth: { payload: { sub: string } } }) =>
              Promise.resolve(http.auth.payload.sub === 'user_admin'),
          },
        },
      ],
    })
      .overrideGuard(ClerkAuthGuard)
      .useValue(signIn)
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
    configureHttpApp(app, { origins: [], trustProxyHops: 1 });
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  const ROUTES = [
    ['get', '/admin/offerings'],
    ['post', '/admin/offerings/items'],
    ['put', '/admin/offerings/items/mesh'],
    ['put', '/admin/offerings/items/mesh/availability'],
    ['put', '/admin/offerings/item-order'],
    ['post', '/admin/offerings/categories'],
    ['put', '/admin/offerings/categories/tools'],
    ['put', '/admin/offerings/category-order'],
    ['post', '/admin/offerings/pictures'],
  ] as const;

  it.each(ROUTES)(
    'refuses %s %s to a guest, and to a member even with order claims',
    async (method, path) => {
      await call(method, path, null).expect(401);
      await call(method, path, 'member').expect(403);
      for (const mock of [...Object.values(catalog), pictures.store]) {
        expect(mock).not.toHaveBeenCalled();
      }
    },
  );

  it('passes an admin through to each action, with the text trimmed', async () => {
    const read = await call('get', '/admin/offerings').expect(200);
    expect(read.headers['cache-control']).toBe('private, no-store');
    await call('post', '/admin/offerings/items').send(offering).expect(201);
    expect(catalog.addOffering).toHaveBeenCalledWith('user_admin', clean);
    await call('put', '/admin/offerings/items/mesh')
      .send({ ...offering, baseRevision: 0 })
      .expect(200);
    expect(catalog.updateOffering).toHaveBeenCalledWith('user_admin', 'mesh', {
      ...clean,
      baseRevision: 0,
    });
    await call('put', '/admin/offerings/items/mesh/availability')
      .send({ availability: 'paused' })
      .expect(200);
    expect(catalog.setAvailability).toHaveBeenCalledWith(
      'user_admin',
      'mesh',
      'paused',
    );
    await call('put', '/admin/offerings/item-order')
      .send({ slugs: ['b', 'a'] })
      .expect(200);
    expect(catalog.orderOfferings).toHaveBeenCalledWith('user_admin', [
      'b',
      'a',
    ]);
    await call('post', '/admin/offerings/categories')
      .send({ name: ' New ' })
      .expect(201);
    expect(catalog.addCategory).toHaveBeenCalledWith('user_admin', 'New');
    await call('put', '/admin/offerings/categories/tools')
      .send({ name: 'New' })
      .expect(200);
    expect(catalog.renameCategory).toHaveBeenCalledWith(
      'user_admin',
      'tools',
      'New',
    );
    await call('put', '/admin/offerings/category-order')
      .send({ slugs: ['tools'] })
      .expect(200);
    expect(catalog.orderCategories).toHaveBeenCalledWith('user_admin', [
      'tools',
    ]);
  });

  it.each([
    ['a picture on another site', { imageUrl: 'https://example.test/a.webp' }],
    ['a script as a picture', { imageUrl: 'javascript:alert(1)' }],
    ['a way out of the folder', { imageUrl: '/offerings/../secret.webp' }],
    ['no words for the picture', { imageAlt: '  ' }],
    ['no option', { variants: [] }],
    ['an empty option', { variants: [null] }],
    [
      'part of a cent',
      { variants: [{ label: 'A', suggestedDonationCents: 1.5, options: [] }] },
    ],
    [
      'a detail named as an operator',
      { variants: [{ label: 'A', options: [{ name: '$where', value: 'x' }] }] },
    ],
    [
      'two details of one name',
      {
        variants: [
          {
            label: 'A',
            options: [
              { name: 'size', value: '1' },
              { name: 'size', value: '2' },
            ],
          },
        ],
      },
    ],
    ['an empty detail', { variants: [{ label: 'A', options: [null] }] }],
    ['a number for a name', { name: 7 }],
    ['a field nobody asked for', { slug: 'chosen' }],
  ])('refuses %s', async (_name, change) => {
    await call('post', '/admin/offerings/items')
      .send({ ...offering, ...change })
      .expect(400);
    expect(catalog.addOffering).not.toHaveBeenCalled();
  });

  it('takes a picture file, and refuses one over the limit', async () => {
    await call('post', '/admin/offerings/pictures')
      .attach('picture', Buffer.from('small'), 'a.png')
      .expect(201);
    expect(pictures.store).toHaveBeenLastCalledWith(Buffer.from('small'));
    await call('post', '/admin/offerings/pictures').expect(201);
    expect(pictures.store).toHaveBeenLastCalledWith(undefined);
    await call('post', '/admin/offerings/pictures')
      .attach('picture', Buffer.alloc(MAX_OFFERING_PICTURE_BYTES + 1), 'b.png')
      .expect(413);
    expect(pictures.store).toHaveBeenCalledTimes(2);
  });

  it('serves a stored picture to anyone, for the website to show', async () => {
    const answer = await call('get', '/offering-pictures/abc', null).expect(
      200,
    );
    expect(answer.headers).toMatchObject({
      'content-type': 'image/webp',
      'x-content-type-options': 'nosniff',
      'cache-control': OFFERING_PICTURE_CACHE,
      'cross-origin-resource-policy': 'cross-origin',
    });
    expect(answer.body).toEqual(Buffer.from('webp'));
  });
});
