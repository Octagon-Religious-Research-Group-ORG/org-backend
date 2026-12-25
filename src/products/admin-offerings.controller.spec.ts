import type { AuthenticatedRequest } from '../auth/auth.types';
import {
  AdminOfferingsController,
  AdminOfferingsWritesController,
} from './admin-offerings.controller';
import {
  OFFERING_PICTURE_CACHE,
  ProductsController,
} from './products.controller';

const request = {
  auth: { payload: { sub: 'user_admin' } },
} as unknown as AuthenticatedRequest;

/** Answers any call with its name and arguments. */
const echo = new Proxy(
  {},
  {
    get:
      (_target, name) =>
      (...args: unknown[]) => [name, ...args],
  },
) as never;

// Who may call these, and what they accept, is proved over real HTTP in
// test/offerings-admin.e2e-spec.ts.
describe('offerings catalogue controllers', () => {
  it('pass each change on with the admin who made it', () => {
    const writes = new AdminOfferingsWritesController(echo, echo);
    const body = { name: 'New' } as never;

    expect(new AdminOfferingsController(echo).all()).toEqual(['catalog']);
    expect(writes.add(request, body)).toEqual([
      'addOffering',
      'user_admin',
      body,
    ]);
    expect(writes.update(request, 'mesh', body)).toEqual([
      'updateOffering',
      'user_admin',
      'mesh',
      body,
    ]);
    expect(
      writes.setAvailability(request, 'mesh', { availability: 'paused' }),
    ).toEqual(['setAvailability', 'user_admin', 'mesh', 'paused']);
    expect(writes.orderItems(request, { slugs: ['a'] })).toEqual([
      'orderOfferings',
      'user_admin',
      ['a'],
    ]);
    expect(writes.addCategory(request, { name: 'New' })).toEqual([
      'addCategory',
      'user_admin',
      'New',
    ]);
    expect(writes.renameCategory(request, 'tools', { name: 'New' })).toEqual([
      'renameCategory',
      'user_admin',
      'tools',
      'New',
    ]);
    expect(writes.orderCategories(request, { slugs: ['a'] })).toEqual([
      'orderCategories',
      'user_admin',
      ['a'],
    ]);
    const buffer = Buffer.from('x');
    expect(writes.addPicture({ buffer })).toEqual(['store', buffer]);
    expect(writes.addPicture(undefined)).toEqual(['store', undefined]);
  });

  it('serve a stored picture, to be kept for good', async () => {
    const response = {
      status: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      end: jest.fn(),
    };
    const pictures = { read: jest.fn().mockResolvedValue('bytes') };

    await new ProductsController(echo, echo, pictures as never).picture(
      'id',
      response as never,
    );

    expect(response.set).toHaveBeenCalledWith(
      expect.objectContaining({ 'Cache-Control': OFFERING_PICTURE_CACHE }),
    );
    expect(response.end).toHaveBeenCalledWith('bytes');
  });
});
