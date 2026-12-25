import type { Viewer } from '../members/profile-access';
import { ANSWER_EVERY_QUESTION } from './course-rules';
import { ADMIN, build, openCourse } from './eam-harness.mocks-spec';
import {
  ALREADY_PASSED,
  ATTEMPTS_PER_DAY,
  NO_ATTEMPTS_LEFT,
  TRAINING_CLOSED,
  TRAINING_NEEDS_APPROVED_PAGE,
  TRAINING_UPDATED,
} from './eam-records.service';

const ME = 'user_me';
const viewer = (kind: Viewer['kind'] = 'named-member', userId = ME) => ({
  kind,
  userId,
  isAdmin: false,
});

async function opened(options?: Parameters<typeof build>[0]) {
  const harness = build(options);
  await openCourse(harness);
  const { questions } = (await harness.course.openCourse())!;
  const answers = (right: number) =>
    questions.map((question, at) => ({
      questionId: question.id,
      optionId: question.options[at < right ? 0 : 1].id,
    }));
  return { ...harness, answers };
}

describe('EamRecordsService', () => {
  it('shows nothing and takes nothing while the switch is off', async () => {
    const { member } = build();
    await expect(member.training(viewer())).resolves.toEqual({ open: false });
    await expect(member.submit(viewer(), 1, [])).rejects.toThrow(
      TRAINING_CLOSED,
    );
    await expect(member.status(viewer())).resolves.toEqual({ approved: false });
    await expect(member.isApproved(viewer())).resolves.toBe(false);
  });

  it('is for members with an approved page', async () => {
    const { member, answers } = await opened();
    await expect(member.training(viewer('signed-in'))).resolves.toEqual({
      open: true,
      block: 'needs-approved-page',
    });
    await expect(
      member.submit(viewer('signed-in'), 1, answers(2)),
    ).rejects.toThrow(TRAINING_NEEDS_APPROVED_PAGE);
  });

  it('gives a member the lessons and the questions, never the right answers', async () => {
    const { member } = await opened();
    const view = await member.training(viewer('anonymous-member'));
    expect(view).toMatchObject({
      open: true,
      version: 1,
      passPercent: 80,
      attemptsLeft: ATTEMPTS_PER_DAY,
      passedThisVersion: false,
      status: { approved: false },
      lessons: [{ title: 'Lesson A', body: 'Text A' }],
    });
    expect(JSON.stringify(view)).not.toMatch(/correct|lessonId/);
  });

  it('keeps a failed test as a result only, and names what to read again', async () => {
    const { member, attempts, records, answers } = await opened();
    await expect(member.submit(viewer(), 1, answers(1))).resolves.toEqual({
      passed: false,
      score: 1,
      total: 2,
      readAgain: ['Lesson A'],
      attemptsLeft: 2,
      status: { approved: false },
    });
    expect(Object.keys(attempts.docs[0]).sort()).toEqual([
      '_id',
      'at',
      'courseVersion',
      'passed',
      'score',
      'total',
      'userId',
    ]);
    expect(records.docs).toHaveLength(0);
  });

  it('allows a few tests a day and an unfinished one costs none', async () => {
    const { member, attempts, answers } = await opened();
    await expect(
      member.submit(viewer(), 1, answers(1).slice(1)),
    ).rejects.toThrow(ANSWER_EVERY_QUESTION);
    for (let i = 0; i < ATTEMPTS_PER_DAY; i++) {
      await member.submit(viewer(), 1, answers(0));
    }
    await expect(member.submit(viewer(), 1, answers(2))).rejects.toThrow(
      NO_ATTEMPTS_LEFT,
    );
    // Another member's count is their own, and a day later there are more.
    await expect(
      member.submit(viewer('named-member', 'user_other'), 1, answers(0)),
    ).resolves.toMatchObject({ attemptsLeft: 2 });
    for (const row of attempts.docs) row.at = new Date(0);
    await expect(member.submit(viewer(), 1, answers(2))).resolves.toMatchObject(
      { passed: true },
    );
  });

  it('a pass waits for an admin: it is not the status', async () => {
    const { member, records, holders, answers } = await opened({
      pages: [
        {
          ownerUserId: ME,
          slug: 'me',
          displayName: 'Me',
          reviewStatus: 'approved',
        },
      ],
    });
    const result = await member.submit(viewer(), 1, answers(2));
    expect(result).toMatchObject({
      passed: true,
      status: { approved: false, state: 'waiting' },
    });
    await expect(member.isApproved(viewer())).resolves.toBe(false);
    await expect(member.submit(viewer(), 1, answers(2))).rejects.toThrow(
      ALREADY_PASSED,
    );

    await holders.approve(ADMIN, String(records.docs[0]._id));
    await expect(member.isApproved(viewer())).resolves.toBe(true);
    const status = await member.status(viewer());
    expect(status).toMatchObject({ approved: true, state: 'approved' });
    expect(status.decidedAt).toBeDefined();
    // Only while the member's own page is approved, and never for a guest.
    await expect(member.isApproved(viewer('signed-in'))).resolves.toBe(false);
    await expect(
      member.isApproved({ kind: 'guest', isAdmin: false }),
    ).resolves.toBe(false);
    await expect(member.status(viewer('signed-in'))).resolves.toMatchObject({
      approved: false,
    });
  });

  it('a newer version may be taken; passing it keeps a standing approval', async () => {
    const { member, course, records, answers } = await opened();
    await member.submit(viewer(), 1, answers(2));
    records.docs[0].state = 'approved';
    const { revision } = await course.adminView();
    await course.publish(ADMIN, revision);
    await expect(member.submit(viewer(), 1, answers(2))).rejects.toThrow(
      TRAINING_UPDATED,
    );
    await expect(member.submit(viewer(), 2, answers(2))).resolves.toMatchObject(
      { status: { approved: true } },
    );
    expect(records.docs).toHaveLength(1);
    expect(records.docs[0]).toMatchObject({
      state: 'approved',
      passedVersion: 2,
    });
  });

  it('a withdrawn member may take the test again, and waits again', async () => {
    const { member, records, answers } = await opened();
    await member.submit(viewer(), 1, answers(2));
    records.docs[0].state = 'withdrawn';
    await expect(member.submit(viewer(), 1, answers(2))).resolves.toMatchObject(
      { status: { state: 'waiting' } },
    );
  });

  it('an approval that lands during a pass stands', async () => {
    let calls = 0;
    const { member, records, answers } = await opened({
      records: {
        beforeWrite: () => {
          calls += 1;
          if (calls !== 2) return;
          // Between "already approved?" and the upsert.
          records.docs.push({
            userId: ME,
            state: 'approved',
            passedAt: new Date(0),
            passedVersion: 0,
          });
        },
      },
    });
    await expect(member.submit(viewer(), 1, answers(2))).resolves.toMatchObject(
      { status: { approved: true } },
    );
    expect(records.docs).toHaveLength(1);
    expect(records.docs[0].passedVersion).toBe(1);
  });

  it('passes on any other failure', async () => {
    let calls = 0;
    const { member, answers } = await opened({
      records: {
        beforeWrite: () => {
          calls += 1;
          if (calls === 2) throw new Error('database down');
        },
      },
    });
    await expect(member.submit(viewer(), 1, answers(2))).rejects.toThrow(
      'database down',
    );
  });

  it('exports the member’s own results, and the purge leaves nothing', async () => {
    const { member, attempts, records, answers } = await opened();
    await expect(member.exportFor(ME)).resolves.toEqual({ testsTaken: [] });
    await member.submit(viewer(), 1, answers(0));
    await member.submit(viewer(), 1, answers(2));
    await member.submit(viewer('named-member', 'user_other'), 1, answers(2));
    const mine = await member.exportFor(ME);
    expect(mine.testsTaken).toHaveLength(2);
    expect(mine.testsTaken[1]).toMatchObject({
      trainingVersion: 1,
      score: 2,
      outOf: 2,
      passed: true,
    });
    expect(mine.status?.state).toBe('waiting');
    expect(JSON.stringify(mine)).not.toContain('user_');

    await member.purgeForAccount(ME);
    expect(attempts.docs.map((row) => row.userId)).toEqual(['user_other']);
    expect(records.docs.map((row) => row.userId)).toEqual(['user_other']);
  });
});
