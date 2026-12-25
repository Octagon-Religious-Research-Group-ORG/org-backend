import { NotFoundException } from '@nestjs/common';
import {
  fakeModel,
  type FakeModel,
} from '../test-support/fake-model.mocks-spec';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from './catalog';
import { ProductsService } from './products.service';

function serviceOf(products: FakeModel, categories = fakeModel()) {
  return new ProductsService(products as never, categories as never);
}

describe('ProductsService', () => {
  it('fills an empty database with the starting catalogue', async () => {
    const products = fakeModel();
    const categories = fakeModel();

    await serviceOf(products, categories).onApplicationBootstrap();

    expect(products.docs).toHaveLength(INITIAL_PRODUCTS.length);
    expect(products.docs[0]).toMatchObject(INITIAL_PRODUCTS[0]);
    expect(categories.docs).toEqual(INITIAL_CATEGORIES);
  });

  it('leaves what an admin changed alone when the server restarts', async () => {
    const products = fakeModel([
      { slug: 'molecule-model', name: 'Edited name', position: 5 },
    ]);
    const categories = fakeModel([
      { _id: 'laboratory-tools', name: 'Renamed', position: 9 },
    ]);

    await serviceOf(products, categories).onApplicationBootstrap();

    expect(products.docs[0]).toMatchObject({
      name: 'Edited name',
      position: 5,
    });
    expect(categories.docs[0]).toMatchObject({ name: 'Renamed', position: 9 });
  });

  it('gives a place to an offering stored before places existed', async () => {
    const products = fakeModel([{ slug: '810-plug', name: 'Kept' }]);

    await serviceOf(products).onApplicationBootstrap();

    expect(products.docs[0]).toMatchObject({ name: 'Kept', position: 4 });
  });

  it('shows the public everything but paused offerings, in order', async () => {
    const service = serviceOf(
      fakeModel([
        { slug: 'b', name: 'B', position: 1, category: 'x' },
        { slug: 'draft', position: 0, category: 'x', availability: 'paused' },
        { slug: 'a', name: 'A', position: 0, category: 'y' },
      ]),
    );

    await expect(service.findAll()).resolves.toMatchObject([
      { slug: 'a' },
      { slug: 'b' },
    ]);
    const inX = await service.findAll('x');
    expect(inX.map(({ slug }) => slug)).toEqual(['b']);
  });

  it('lists the categories in order and knows which exist', async () => {
    const service = serviceOf(
      fakeModel(),
      fakeModel([
        { _id: 'two', name: 'Two', position: 1 },
        { _id: 'one', name: 'One', position: 0 },
      ]),
    );

    await expect(service.findCategories()).resolves.toEqual([
      { slug: 'one', name: 'One' },
      { slug: 'two', name: 'Two' },
    ]);
    await expect(service.hasCategory('one')).resolves.toBe(true);
    await expect(service.hasCategory('three')).resolves.toBe(false);
  });

  it('shows one offering, unless it is missing or paused', async () => {
    const service = serviceOf(
      fakeModel([
        { slug: 'mesh-tool', availability: 'active' },
        { slug: 'draft', availability: 'paused' },
      ]),
    );

    await expect(service.findPublic('mesh-tool')).resolves.toMatchObject({
      slug: 'mesh-tool',
    });
    for (const slug of ['draft', 'missing']) {
      await expect(service.findPublic(slug)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    }
  });

  it('returns an orderable product variant', async () => {
    const product = {
      slug: 'mesh-tool',
      availability: 'active',
      variants: [{ id: 'standard' }],
    };
    const service = serviceOf(fakeModel([product]));

    await expect(
      service.findOrderableVariant('mesh-tool', 'standard'),
    ).resolves.toMatchObject({ product, variant: product.variants[0] });
  });

  it.each([
    [
      { availability: 'paused', variants: [{ id: 'standard' }] },
      'That offering is not currently orderable.',
    ],
    [
      { availability: 'active', variants: [] },
      'That offering option is not available.',
    ],
  ])('rejects an unavailable variant', async (product, message) => {
    const service = serviceOf(fakeModel([{ slug: 'mesh-tool', ...product }]));

    await expect(
      service.findOrderableVariant('mesh-tool', 'standard'),
    ).rejects.toMatchObject({ message });
  });
});
