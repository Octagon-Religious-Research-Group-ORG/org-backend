import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AdminRoleGuard } from '../auth/admin-role.guard';
import { ClerkAuthGuard } from '../auth/auth.guard';
import { AccountNotDeletedGuard } from '../members/account-not-deleted.guard';
import { MemberWriteThrottleGuard } from '../members/member-write-throttle.guard';
import { ModerationThrottleGuard } from '../members/moderation/moderation-throttle.guard';
import {
  AdminEamTrainingController,
  AdminEamTrainingWritesController,
  MyEamTestController,
  MyEamTrainingController,
} from './eam-training.controller';

const ADMIN = 'user_admin';
const request = (sub: string) => ({ auth: { payload: { sub } } }) as never;
const said = (value: string) => jest.fn(() => Promise.resolve(value));

function setup() {
  const viewer = { kind: 'named-member', userId: 'user_m', isAdmin: false };
  const members = { resolveViewer: jest.fn(() => Promise.resolve(viewer)) };
  const records = {
    training: said('training'),
    status: said('status'),
    submit: said('result'),
  };
  const course = {
    adminView: said('course'),
    saveLesson: said('lesson'),
    saveQuestion: said('question'),
    setPassPercent: said('mark'),
    remove: said('removed'),
    move: said('moved'),
    publish: said('published'),
    setOpen: said('opened'),
  };
  const holders = {
    list: said('list'),
    approve: said('approved'),
    withdraw: said('withdrawn'),
  };
  return { viewer, members, records, course, holders };
}

describe('EaM training controllers', () => {
  it('guard every route: sign-in, the real admin role, and a ration on writes', () => {
    const guards = (controller: object) =>
      Reflect.getMetadata(GUARDS_METADATA, controller) as unknown;
    expect(guards(MyEamTrainingController)).toEqual([ClerkAuthGuard]);
    expect(guards(MyEamTestController)).toEqual([
      ClerkAuthGuard,
      AccountNotDeletedGuard,
      MemberWriteThrottleGuard,
    ]);
    expect(guards(AdminEamTrainingController)).toEqual([
      ClerkAuthGuard,
      AdminRoleGuard,
    ]);
    expect(guards(AdminEamTrainingWritesController)).toEqual([
      ClerkAuthGuard,
      AdminRoleGuard,
      ModerationThrottleGuard,
    ]);
  });

  it('answer a member about themselves only', async () => {
    const s = setup();
    const reads = new MyEamTrainingController(
      s.members as never,
      s.records as never,
    );
    const me = request('user_m');
    await expect(reads.training(me)).resolves.toBe('training');
    await expect(reads.status(me)).resolves.toBe('status');
    expect(s.records.status).toHaveBeenCalledWith(s.viewer);
    const test = new MyEamTestController(
      s.members as never,
      s.records as never,
    );
    const answers = [{ questionId: 'q', optionId: 'o' }];
    await expect(test.submit(me, { version: 2, answers })).resolves.toBe(
      'result',
    );
    expect(s.records.submit).toHaveBeenCalledWith(s.viewer, 2, answers);
  });

  it('read the course and the waiting list by default', async () => {
    const s = setup();
    const reads = new AdminEamTrainingController(
      s.course as never,
      s.holders as never,
    );
    await expect(reads.view()).resolves.toBe('course');
    await reads.list({});
    expect(s.holders.list).toHaveBeenCalledWith('waiting', 1);
    await reads.list({ state: 'approved', page: 3 });
    expect(s.holders.list).toHaveBeenLastCalledWith('approved', 3);
  });

  it('pass the admin from the token to every write', async () => {
    const s = setup();
    const writes = new AdminEamTrainingWritesController(
      s.course as never,
      s.holders as never,
    );
    const r = request(ADMIN);
    const lesson = { title: 'T', body: 'B' };
    await writes.saveLesson(r, { baseRevision: 1, ...lesson });
    expect(s.course.saveLesson).toHaveBeenCalledWith(ADMIN, 1, lesson);
    const question = { text: 'Q', options: ['a', 'b'], correct: 0 };
    await writes.saveQuestion(r, { baseRevision: 2, ...question });
    expect(s.course.saveQuestion).toHaveBeenCalledWith(ADMIN, 2, question);
    await writes.setPassPercent(r, { baseRevision: 3, passPercent: 90 });
    expect(s.course.setPassPercent).toHaveBeenCalledWith(ADMIN, 3, 90);
    const item = { kind: 'lessons', id: 'l1' } as const;
    await writes.remove(r, item, { baseRevision: 4 });
    expect(s.course.remove).toHaveBeenCalledWith(ADMIN, 4, 'lessons', 'l1');
    await writes.move(r, item, { baseRevision: 5, direction: 'up' });
    expect(s.course.move).toHaveBeenCalledWith(ADMIN, 5, 'lessons', 'l1', 'up');
    await writes.publish(r, { baseRevision: 6 });
    expect(s.course.publish).toHaveBeenCalledWith(ADMIN, 6);
    await writes.setOpen(r, { open: true });
    expect(s.course.setOpen).toHaveBeenCalledWith(ADMIN, true);
    await writes.approve(r, { recordId: 'r1' });
    expect(s.holders.approve).toHaveBeenCalledWith(ADMIN, 'r1');
    await writes.withdraw(r, { recordId: 'r1' }, { reason: 'why' });
    expect(s.holders.withdraw).toHaveBeenCalledWith(ADMIN, 'r1', 'why');
  });
});
