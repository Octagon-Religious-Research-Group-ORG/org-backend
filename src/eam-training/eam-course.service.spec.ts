import { BadRequestException, ConflictException } from '@nestjs/common';
import { ADMIN, build, openCourse } from './eam-harness.mocks-spec';
import {
  COURSE_CHANGED,
  NOTHING_PUBLISHED,
  refused,
} from './eam-course.service';
import { SAMPLE_COURSE } from './sample-course';

const lesson = { title: 'Lesson', body: 'Text' };

describe('EamCourseService', () => {
  it('ships switched off, with the sample as the draft and nothing published', async () => {
    const { course, courses } = build();
    const view = await course.adminView();
    expect(view).toMatchObject({ ...SAMPLE_COURSE, revision: 0, open: false });
    expect(view.problems).toHaveLength(1);
    expect(view).not.toHaveProperty('publishedVersion');
    await expect(course.openCourse()).resolves.toBeNull();
    expect(courses.docs).toHaveLength(0);
  });

  it('never publishes or opens the sample', async () => {
    const { course, versions } = build();
    await expect(course.publish(ADMIN, 0)).rejects.toThrow(BadRequestException);
    const edited = await course.saveLesson(ADMIN, 0, lesson);
    await expect(course.publish(ADMIN, edited.revision)).rejects.toThrow(
      '[SAMPLE]',
    );
    await expect(course.setOpen(ADMIN, true)).rejects.toThrow(
      new ConflictException(NOTHING_PUBLISHED),
    );
    expect(versions.docs).toHaveLength(0);
    await expect(course.openCourse()).resolves.toBeNull();
  });

  it('writes, publishes, opens and closes a course, logging each step', async () => {
    const harness = build();
    const view = await openCourse(harness);
    expect(view).toMatchObject({ open: true, publishedVersion: 1 });
    expect(view.problems).toEqual([]);
    const open = await harness.course.openCourse();
    expect(open).toMatchObject({ version: 1, passPercent: 80 });
    expect(open?.questions).toHaveLength(2);

    await expect(harness.course.setOpen(ADMIN, false)).resolves.toMatchObject({
      open: false,
    });
    await expect(harness.course.openCourse()).resolves.toBeNull();
    const actions = harness.logRows.docs.map((row) => row.action);
    expect(actions.slice(-3)).toEqual([
      'eam.course.published',
      'eam.course.opened',
      'eam.course.closed',
    ]);
    expect(actions[0]).toBe('eam.course.edited');
    // The log says that the draft changed, never what it says.
    expect(JSON.stringify(harness.logRows.docs)).not.toContain('Text A');
  });

  it('keeps members on the published version while the draft moves on', async () => {
    const harness = build();
    const { revision, lessons } = await openCourse(harness);
    let view = await harness.course.saveLesson(ADMIN, revision, {
      id: lessons[0].id,
      title: 'Lesson A, second edition',
      body: 'Text',
    });
    view = await harness.course.move(
      ADMIN,
      view.revision,
      'questions',
      view.questions[0].id,
      'down',
    );
    view = await harness.course.setPassPercent(ADMIN, view.revision, 100);
    await expect(harness.course.openCourse()).resolves.toMatchObject({
      version: 1,
      passPercent: 80,
      lessons: [{ title: 'Lesson A' }],
    });
    await harness.course.publish(ADMIN, view.revision);
    await expect(harness.course.openCourse()).resolves.toMatchObject({
      version: 2,
      passPercent: 100,
      lessons: [{ title: 'Lesson A, second edition' }],
    });
    expect(harness.versions.docs).toHaveLength(2);
  });

  it('answers nothing to members if the published version is missing', async () => {
    const harness = build();
    await openCourse(harness);
    harness.versions.docs.length = 0;
    await expect(harness.course.openCourse()).resolves.toBeNull();
  });

  it('refuses a change made on an older draft', async () => {
    const { course } = build();
    await course.saveLesson(ADMIN, 0, lesson);
    const stale = new ConflictException(COURSE_CHANGED);
    await expect(course.saveLesson(ADMIN, 0, lesson)).rejects.toThrow(stale);
    await expect(course.publish(ADMIN, 0)).rejects.toThrow(stale);
  });

  it('lets one of two simultaneous changes through', async () => {
    // Both read the same revision; the other write lands in between.
    const first = build({
      course: {
        beforeWrite: (operation) => {
          if (operation === 'create') {
            throw Object.assign(new Error('E11000'), { code: 11000 });
          }
        },
      },
    });
    await expect(first.course.saveLesson(ADMIN, 0, lesson)).rejects.toThrow(
      COURSE_CHANGED,
    );

    const race = { on: false };
    const second = build({
      course: {
        beforeWrite: (operation) => {
          if (race.on && operation === 'updateOne') {
            second.courses.docs[0].revision = 99;
          }
        },
      },
    });
    const { revision } = await openCourse(second);
    race.on = true;
    await expect(
      second.course.setPassPercent(ADMIN, revision, 90),
    ).rejects.toThrow(COURSE_CHANGED);
    race.on = false;
    second.courses.docs[0].revision = revision;
    race.on = true;
    await expect(second.course.publish(ADMIN, revision)).rejects.toThrow(
      COURSE_CHANGED,
    );
  });

  it('says the same when another admin has just published that version', async () => {
    const harness = build();
    const { revision } = await openCourse(harness);
    await harness.versions.create({ _id: 2 });
    await expect(harness.course.publish(ADMIN, revision)).rejects.toThrow(
      COURSE_CHANGED,
    );
  });

  it('passes on a failure that is not a race', async () => {
    const broken = {
      beforeWrite: () => {
        throw new Error('database down');
      },
    };
    await expect(
      build({ course: broken }).course.saveLesson(ADMIN, 0, lesson),
    ).rejects.toThrow('database down');
    const harness = build({ versions: broken });
    await expect(openCourse(harness)).rejects.toThrow('database down');
    expect(() =>
      refused(() => {
        throw new TypeError('a bug');
      }),
    ).toThrow(TypeError);
  });
});
