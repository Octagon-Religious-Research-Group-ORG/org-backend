// The training services over in-memory models, shared by their specs.
import { ModerationLogService } from '../moderation/moderation-log.service';
import {
  fakeModel,
  type FakeModelOptions,
} from '../test-support/fake-model.mocks-spec';
import { EamCourseService } from './eam-course.service';
import { EamHoldersService } from './eam-holders.service';
import { EamRecordsService } from './eam-records.service';

export const ADMIN = 'user_admin';

/** A connection whose transactions simply run their work. */
export function fakeConnection() {
  return {
    startSession: () =>
      Promise.resolve({
        withTransaction: (work: () => Promise<unknown>) => work(),
        endSession: () => Promise.resolve(),
      }),
  };
}

export function build(
  options: {
    course?: FakeModelOptions;
    versions?: FakeModelOptions;
    records?: FakeModelOptions;
    pages?: Array<Record<string, unknown>>;
  } = {},
) {
  const courses = fakeModel([], { unique: [['_id']], ...options.course });
  const versions = fakeModel([], { unique: [['_id']], ...options.versions });
  const attempts = fakeModel();
  const records = fakeModel([], { unique: [['userId']], ...options.records });
  const profiles = fakeModel(options.pages ?? []);
  const logRows = fakeModel();
  // The real log service: under test it throws for an unregistered key.
  const log = new ModerationLogService(logRows as never);
  const connection = fakeConnection() as never;
  const course = new EamCourseService(
    courses as never,
    versions as never,
    connection,
    log,
  );
  return {
    courses,
    versions,
    attempts,
    records,
    logRows,
    course,
    member: new EamRecordsService(attempts as never, records as never, course),
    holders: new EamHoldersService(
      records as never,
      profiles as never,
      connection,
      log,
    ),
  };
}

/** Writes, publishes and opens a two-question course through the service. */
export async function openCourse({ course }: ReturnType<typeof build>) {
  let view = await course.adminView();
  for (const kind of ['lessons', 'questions'] as const) {
    for (const { id } of view[kind]) {
      view = await course.remove(ADMIN, view.revision, kind, id);
    }
  }
  view = await course.saveLesson(ADMIN, view.revision, {
    title: 'Lesson A',
    body: 'Text A',
  });
  const lessonId = view.lessons[0].id;
  for (const text of ['Question 1', 'Question 2']) {
    view = await course.saveQuestion(ADMIN, view.revision, {
      text,
      options: ['Yes', 'No'],
      correct: 0,
      lessonId,
    });
  }
  await course.publish(ADMIN, view.revision);
  return course.setOpen(ADMIN, true);
}
