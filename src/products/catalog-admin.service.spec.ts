import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { fakeModel } from '../test-support/fake-model.mocks-spec';
import { CatalogAdminService, freeSlug, slugOf } from './catalog-admin.service';
import { MAX_CATEGORIES, MAX_OFFERINGS } from './products.dto';

const ADMIN = 'user_admin';
const PICTURE = `/offering-pictures/${'a'.repeat(64)}`;

const input = (overrides: Record<string, unknown> = {}) => ({
  name: 'Sample Tool',
  category: 'tools',
  summary: 'A sample.',
  description: 'A longer sample.',
  specifications: ['Made to order'],
  imageUrl: '/offerings/sample.webp',
  imageAlt: 'A sample tool',
  availability: 'paused' as const,
  variants: [
    {
      label: 'Small size',
      suggestedDonationCents: 500,
      options: [{ name: 'size', value: 'Small' }],
    },
  ],
  ...overrides,
});

const stored = (slug: string, overrides: Record<string, unknown> = {}) => ({
  slug,
  name: slug,
  category: 'tools',
  availability: 'active',
  variants: [{ id: 'standard', label: 'Standard', options: {} }],
  ...overrides,
});

function setup({
  offerings = [] as Array<Record<string, unknown>>,
  categories = [{ _id: 'tools', name: 'Tools', position: 0 }] as Array<
    Record<string, unknown>
  >,
  beforeWrite = undefined as ((operation: string) => void) | undefined,
} = {}) {
  const products = fakeModel(offerings, { unique: [['slug']], beforeWrite });
  const categoryModel = fakeModel(categories, {
    unique: [['_id']],
    beforeWrite,
  });
  const pictures = { isStored: jest.fn().mockResolvedValue(true) };
  const log = { record: jest.fn().mockResolvedValue({}) };
  const service = new CatalogAdminService(
    products as never,
    categoryModel as never,
    pictures as never,
    log as never,
  );
  return { service, products, categoryModel, pictures, log };
}

function duplicateOnCreate(operation: string) {
  if (operation === 'create') {
    throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
  }
}
function brokenOnCreate(operation: string) {
  if (operation === 'create') throw new Error('database down');
}

describe('addresses', () => {
  it('makes one from a name, and finds a free one', () => {
    expect(slugOf('  Glass Drip-Tip (510) é ', 'x')).toBe(
      'glass-drip-tip-510-e',
    );
    expect(slugOf('✨', 'offering')).toBe('offering');
    expect(freeSlug('a', new Set())).toBe('a');
    expect(freeSlug('a', new Set(['a', 'a-2']))).toBe('a-3');
  });
});

describe('CatalogAdminService: offerings', () => {
  it('shows everything, paused offerings included, with a revision', async () => {
    const { service } = setup({
      offerings: [
        stored('b', { position: 1, revision: 3 }),
        stored('a', { position: 0, availability: 'paused' }),
      ],
    });

    const catalog = await service.catalog();

    expect(
      catalog.offerings.map(({ slug, revision }) => [slug, revision]),
    ).toEqual([
      ['a', 0],
      ['b', 3],
    ]);
    expect(catalog.categories).toEqual([{ slug: 'tools', name: 'Tools' }]);
  });

  it('adds one at the end, with ids the server makes, and logs it', async () => {
    const { service, products, log } = setup({
      offerings: [
        stored('sample-tool', { position: 4 }),
        stored('older', { position: undefined }),
      ],
    });

    await expect(
      service.addOffering(
        ADMIN,
        input({
          variants: [
            { label: 'Same', options: [] },
            { id: 'made-up', label: 'Same', options: [] },
            { label: '✨', suggestedDonationCents: 0, options: [] },
          ],
        }),
      ),
    ).resolves.toEqual({ slug: 'sample-tool-2' });

    expect(products.docs[2]).toMatchObject({
      slug: 'sample-tool-2',
      position: 5,
      revision: 0,
      variants: [
        { id: 'same', label: 'Same', options: {} },
        { id: 'same-2' },
        { id: 'option', suggestedDonationCents: 0 },
      ],
    });
    expect(log.record.mock.calls).toEqual([
      [
        {
          actorUserId: ADMIN,
          targetType: 'offering',
          targetId: 'sample-tool-2',
          reason: 'Admin added an offering.',
          action: 'offering.change.requested',
        },
      ],
      [expect.objectContaining({ action: 'offering.change.applied' })],
    ]);
  });

  it('puts the first offering of an empty catalogue first', async () => {
    const { service, products } = setup();
    await service.addOffering(ADMIN, input());
    expect(products.docs[0]).toMatchObject({
      position: 0,
      variants: [{ id: 'small-size', options: { size: 'Small' } }],
    });
  });

  it('refuses an unknown category, a picture not stored, and one too many', async () => {
    const { service, pictures, products } = setup({
      offerings: Array.from({ length: MAX_OFFERINGS }, (_, n) =>
        stored(`o-${n}`),
      ),
    });

    await expect(
      service.addOffering(ADMIN, input({ category: 'nowhere' })),
    ).rejects.toThrow('Choose one of the categories.');
    pictures.isStored.mockResolvedValueOnce(false);
    await expect(
      service.addOffering(ADMIN, input({ imageUrl: PICTURE })),
    ).rejects.toThrow('Upload the picture again.');
    await expect(
      service.addOffering(ADMIN, input({ imageUrl: PICTURE })),
    ).rejects.toThrow('at most 200 offerings');
    expect(products.docs).toHaveLength(MAX_OFFERINGS);
  });

  it('reads a clash as "changed meanwhile", and lets any other fault through', async () => {
    await expect(
      setup({ beforeWrite: duplicateOnCreate }).service.addOffering(
        ADMIN,
        input(),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    const { service, log } = setup({ beforeWrite: brokenOnCreate });
    await expect(service.addOffering(ADMIN, input())).rejects.toThrow(
      'database down',
    );
    // The log never says "applied" for a write that failed.
    expect(log.record).toHaveBeenCalledTimes(1);
  });

  it('edits one, keeping the ids of its options', async () => {
    const { service, products } = setup({ offerings: [stored('mesh')] });

    await service.updateOffering(ADMIN, 'mesh', {
      ...input({
        name: 'New name',
        variants: [
          { label: 'Standard', options: [] },
          { id: 'standard', label: 'Renamed', options: [] },
        ],
      }),
      baseRevision: 0,
    });

    expect(products.docs[0]).toMatchObject({
      slug: 'mesh',
      name: 'New name',
      revision: 1,
      variants: [
        { id: 'standard-2', label: 'Standard' },
        { id: 'standard', label: 'Renamed' },
      ],
    });
    expect(products.docs[0]).not.toHaveProperty('baseRevision');
  });

  it('refuses the same option twice, an old revision, and an unknown offering', async () => {
    const { service, products } = setup({
      offerings: [stored('mesh', { revision: 2 })],
    });
    const twice = [
      { id: 'standard', label: 'A', options: [] },
      { id: 'standard', label: 'B', options: [] },
    ];

    await expect(
      service.updateOffering(ADMIN, 'mesh', {
        ...input({ variants: twice }),
        baseRevision: 2,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.updateOffering(ADMIN, 'mesh', { ...input(), baseRevision: 1 }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.updateOffering(ADMIN, 'gone', { ...input(), baseRevision: 0 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(products.docs[0]).toMatchObject({ name: 'mesh', revision: 2 });
  });

  it('refuses a save that another admin overtook between read and write', async () => {
    const { service, products, log } = setup({
      offerings: [stored('mesh', { revision: 2 })],
    });
    log.record.mockImplementationOnce(() => {
      products.docs[0].revision = 3;
      return Promise.resolve({});
    });

    await expect(
      service.updateOffering(ADMIN, 'mesh', { ...input(), baseRevision: 2 }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(products.docs[0]).toMatchObject({ name: 'mesh', revision: 3 });
    expect(log.record).toHaveBeenCalledTimes(1);
  });

  it('pauses and offers again, saying from what to what', async () => {
    const { service, products, log } = setup({ offerings: [stored('mesh')] });

    await service.setAvailability(ADMIN, 'mesh', 'paused');
    expect(products.docs[0]).toMatchObject({
      availability: 'paused',
      revision: 1,
    });
    await service.setAvailability(ADMIN, 'mesh', 'made-to-order');

    expect(products.docs[0]).toMatchObject({
      availability: 'made-to-order',
      revision: 2,
    });
    expect(log.record).toHaveBeenLastCalledWith(
      expect.objectContaining({
        details: { from: 'paused', to: 'made-to-order' },
      }),
    );
  });

  it('reorders the whole list, and refuses one that is out of date', async () => {
    const { service, products } = setup({
      offerings: [stored('a'), stored('b')],
    });

    await service.orderOfferings(ADMIN, ['b', 'a']);
    expect(products.docs.map(({ slug, position }) => [slug, position])).toEqual(
      [
        ['a', 1],
        ['b', 0],
      ],
    );
    for (const slugs of [['a'], ['a', 'c']]) {
      await expect(service.orderOfferings(ADMIN, slugs)).rejects.toBeInstanceOf(
        ConflictException,
      );
    }
  });
});

describe('CatalogAdminService: categories', () => {
  it('adds one, and refuses a name already used', async () => {
    const { service, categoryModel, log } = setup();

    await expect(service.addCategory(ADMIN, 'Tools!')).resolves.toEqual({
      slug: 'tools-2',
      name: 'Tools!',
    });
    expect(categoryModel.docs[1]).toEqual({
      _id: 'tools-2',
      name: 'Tools!',
      position: 1,
    });
    expect(log.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ targetType: 'offering-category' }),
    );
    await expect(service.addCategory(ADMIN, 'TOOLS')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuses one too many, a clash, and passes any other fault on', async () => {
    await expect(
      setup({
        categories: Array.from({ length: MAX_CATEGORIES }, (_, n) => ({
          _id: `c-${n}`,
          name: `C ${n}`,
        })),
      }).service.addCategory(ADMIN, 'More'),
    ).rejects.toThrow('at most 20 categories');
    await expect(
      setup({ beforeWrite: duplicateOnCreate }).service.addCategory(ADMIN, 'N'),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      setup({ beforeWrite: brokenOnCreate }).service.addCategory(ADMIN, 'N'),
    ).rejects.toThrow('database down');
  });

  it('renames one without moving its offerings', async () => {
    const { service, categoryModel } = setup();

    await service.renameCategory(ADMIN, 'tools', 'TOOLS');
    expect(categoryModel.docs[0]).toMatchObject({
      _id: 'tools',
      name: 'TOOLS',
    });
    await expect(
      service.renameCategory(ADMIN, 'gone', 'X'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reorders them', async () => {
    const { service, categoryModel } = setup({
      categories: [
        { _id: 'a', name: 'A', position: 0 },
        { _id: 'b', name: 'B', position: 1 },
      ],
    });
    await service.orderCategories(ADMIN, ['b', 'a']);
    expect(categoryModel.docs.map(({ position }) => position)).toEqual([1, 0]);
    await expect(service.orderCategories(ADMIN, ['b'])).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
