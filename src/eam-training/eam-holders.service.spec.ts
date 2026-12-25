import { Types } from 'mongoose';
import { ADMIN, build } from './eam-harness.mocks-spec';
import {
  ALREADY_WITHDRAWN,
  HOLDERS_PAGE_SIZE,
  NO_SUCH_RECORD,
  NOT_WAITING,
  OWN_RECORD,
  PAGE_NOT_APPROVED,
  REASON_NEEDED,
} from './eam-holders.service';

const page = (n: number, extra: Record<string, unknown> = {}) => ({
  ownerUserId: `user_${n}`,
  slug: `page-${n}`,
  displayName: `Member ${n}`,
  reviewStatus: 'approved',
  ...extra,
});

async function setup(
  count = 1,
  options: Parameters<typeof build>[0] = { pages: [page(1)] },
) {
  const harness = build(options);
  const ids: string[] = [];
  for (let n = 1; n <= count; n++) {
    const row = await harness.records.create({
      userId: `user_${n}`,
      state: 'waiting',
      passedAt: new Date(n * 1000),
      passedVersion: 1,
      score: 2,
      total: 2,
    });
    ids.push(String(row._id));
  }
  return { ...harness, ids };
}

describe('EamHoldersService', () => {
  it('lists one state, newest pass first, a page at a time', async () => {
    const { holders } = await setup(HOLDERS_PAGE_SIZE + 1, {
      pages: [page(1), page(2), page(3, { deletedAt: new Date() })],
    });
    const first = await holders.list('waiting', 1);
    expect(first.hasMore).toBe(true);
    expect(first.members).toHaveLength(HOLDERS_PAGE_SIZE);
    const byUser = new Map(first.members.map((row) => [row.userId, row]));
    expect(byUser.get('user_2')?.page).toEqual({
      slug: 'page-2',
      displayName: 'Member 2',
    });
    expect(byUser.get('user_3')).not.toHaveProperty('page');
    const second = await holders.list('waiting', 2);
    expect(second).toMatchObject({
      hasMore: false,
      members: [{ userId: 'user_1' }],
    });
    await expect(holders.list('approved', 1)).resolves.toEqual({
      members: [],
      hasMore: false,
    });
  });

  it('confirms a waiting pass once, and logs who about whom', async () => {
    const { holders, ids, logRows } = await setup();
    await expect(holders.approve(ADMIN, ids[0])).resolves.toEqual({
      state: 'approved',
    });
    const { members } = await holders.list('approved', 1);
    expect(members[0].decidedAt).toBeDefined();
    expect(logRows.docs[0]).toMatchObject({
      actorUserId: ADMIN,
      action: 'eam.approved',
      targetId: ids[0],
      details: { userId: 'user_1', from: 'waiting', to: 'approved' },
    });
    await expect(holders.approve(ADMIN, ids[0])).rejects.toThrow(NOT_WAITING);
  });

  it('gives no status to a member without an approved page', async () => {
    const { holders, ids } = await setup(1, {
      pages: [page(1, { reviewStatus: 'removed' })],
    });
    await expect(holders.approve(ADMIN, ids[0])).rejects.toThrow(
      PAGE_NOT_APPROVED,
    );
  });

  it('withdraws a pass or a status, with a reason', async () => {
    const { holders, ids, logRows } = await setup();
    await expect(holders.withdraw(ADMIN, ids[0], ' \u200b ')).rejects.toThrow(
      REASON_NEEDED,
    );
    await holders.withdraw(ADMIN, ids[0], ' Talked it\nover ');
    expect(logRows.docs[0]).toMatchObject({
      action: 'eam.withdrawn',
      reason: 'Talked it over',
    });
    await expect(holders.withdraw(ADMIN, ids[0], 'again')).rejects.toThrow(
      ALREADY_WITHDRAWN,
    );
  });

  it('never lets an admin decide about themselves, nor about nobody', async () => {
    const { holders, ids } = await setup();
    await expect(holders.approve('user_1', ids[0])).rejects.toThrow(OWN_RECORD);
    await expect(
      holders.approve(ADMIN, String(new Types.ObjectId())),
    ).rejects.toThrow(NO_SUCH_RECORD);
  });

  it('lets one of two admins through', async () => {
    const harness = await setup(1, {
      pages: [page(1)],
      records: {
        beforeWrite: (operation) => {
          if (operation === 'updateOne') {
            harness.records.docs[0].state = 'withdrawn';
          }
        },
      },
    });
    await expect(
      harness.holders.approve(ADMIN, harness.ids[0]),
    ).rejects.toThrow(NOT_WAITING);
    expect(harness.logRows.docs).toHaveLength(0);
  });
});
