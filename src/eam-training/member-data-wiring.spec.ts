// Training results are personal data: "Download my data" and the five-year
// account purge (Chunk 17) must both reach them. Synthetic data only.
import { MODULE_METADATA } from '@nestjs/common/constants';
import { strFromU8, unzipSync } from 'fflate';
import { MemberDataModule } from '../member-data/member-data.module';
import { MemberExportService } from '../member-data/member-export.service';
import { MemberPurgeService } from '../member-data/member-purge.service';
import { fakeModel } from '../test-support/fake-model.mocks-spec';
import { EamTrainingModule } from './eam-training.module';

const ME = 'user_me';
const models = (count: number) =>
  Array.from({ length: count }, () => fakeModel());

describe('training results in the member-data chunk', () => {
  it('the module that exports and purges imports the training module', () => {
    expect(
      Reflect.getMetadata(MODULE_METADATA.IMPORTS, MemberDataModule),
    ).toContain(EamTrainingModule);
  });

  it('are in the member’s download', async () => {
    const eam = {
      exportFor: jest.fn(() => Promise.resolve({ testsTaken: ['synthetic'] })),
    };
    const connections = {
      exportFor: () =>
        Promise.resolve({
          connected: [],
          requestsSent: [],
          requestsReceived: [],
          blocksMade: [],
        }),
    };
    const service = Reflect.construct(MemberExportService, [
      ...models(13),
      {},
      {},
      {},
      connections,
      eam,
    ]) as MemberExportService;
    const { zip } = await service.build(ME, {
      kind: 'signed-in',
      userId: ME,
      isAdmin: false,
    });
    expect(eam.exportFor).toHaveBeenCalledWith(ME);
    expect(JSON.parse(strFromU8(unzipSync(zip)['my-data.json']))).toMatchObject(
      { eamTraining: { testsTaken: ['synthetic'] } },
    );
  });

  it('go with the account’s purge', async () => {
    const eam = { purgeForAccount: jest.fn(() => Promise.resolve()) };
    const now = new Date('2032-01-01T00:00:00Z');
    const accounts = fakeModel([
      {
        userId: ME,
        at: new Date('2026-12-01T00:00:00Z'),
        purgeAfter: new Date('2031-12-01T00:00:00Z'),
      },
    ]);
    const service = Reflect.construct(MemberPurgeService, [
      ...models(20),
      accounts,
      {},
      { record: () => Promise.resolve({}) },
      fakeModel(),
      { purgeForAccount: () => Promise.resolve() },
      eam,
    ]) as MemberPurgeService;
    service.lockClock = () => now;
    await expect(service.run(now)).resolves.toMatchObject({
      state: 'ran',
      failed: [],
    });
    expect(eam.purgeForAccount).toHaveBeenCalledWith(ME);
  });
});
