// The EaM training routes through the real controllers, validation pipe,
// guards and services, over in-memory storage: who may reach which route,
// what a request may carry, and the whole path from an empty course to a
// confirmed status. Synthetic data only.
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { AdminAccessService } from '../src/auth/admin-access.service';
import { AdminRoleGuard } from '../src/auth/admin-role.guard';
import { ClerkAuthGuard } from '../src/auth/auth.guard';
import { configureHttpApp } from '../src/config/http-app';
import { DEFAULT_THROTTLE } from '../src/config/throttle';
import { EamCourseService } from '../src/eam-training/eam-course.service';
import { EamHoldersService } from '../src/eam-training/eam-holders.service';
import { fakeConnection } from '../src/eam-training/eam-harness.mocks-spec';
import { EamRecordsService } from '../src/eam-training/eam-records.service';
import {
  AdminEamTrainingController,
  AdminEamTrainingWritesController,
  MyEamTestController,
  MyEamTrainingController,
} from '../src/eam-training/eam-training.controller';
import {
  EamCourse,
  EamCourseVersion,
} from '../src/eam-training/schemas/eam-course.schema';
import {
  EamAttempt,
  EamRecord,
} from '../src/eam-training/schemas/eam-record.schema';
import { MemberExportService } from '../src/member-data/member-export.service';
import { MemberPurgeService } from '../src/member-data/member-purge.service';
import { AccountDeletion } from '../src/member-data/schemas/account-deletion.schema';
import { MemberWriteThrottleGuard } from '../src/members/member-write-throttle.guard';
import { MembersService } from '../src/members/members.service';
import { ModerationThrottleGuard } from '../src/members/moderation/moderation-throttle.guard';
import { ModerationLogService } from '../src/moderation/moderation-log.service';
import { SocialProfile } from '../src/social/schemas/social-profile.schema';
import { fakeModel } from '../src/test-support/fake-model.mocks-spec';
import { required } from './members-test-app';

const ADMIN = 'user_admin_a';
const MEMBER = 'user_member';

interface CourseBody {
  revision: number;
  problems: string[];
  lessons: Array<{ id: string }>;
  questions: Array<{ id: string }>;
}
interface TrainingBody {
  version: number;
  questions: Array<{ id: string; options: Array<{ id: string }> }>;
}

describe('EaM training API (e2e)', () => {
  let app: INestApplication<App>;
  let address = 0;
  const call = (
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    user?: string,
  ) => {
    address++;
    const req = request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Origin', 'http://localhost')
      .set('X-Forwarded-For', `198.51.100.${address % 250}`);
    return user ? req.set('Authorization', `Bearer ${user}`) : req;
  };

  beforeAll(async () => {
    const isAdmin = (req: { auth: { payload: { sub: string } } }) =>
      Promise.resolve(req.auth.payload.sub.startsWith('user_admin'));
    const store = (
      name: string,
      docs: Array<Record<string, unknown>> = [],
    ) => ({
      provide: getModelToken(name),
      useValue: fakeModel(docs, { unique: [['_id'], ['userId']] }),
    });
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([DEFAULT_THROTTLE])],
      controllers: [
        MyEamTrainingController,
        MyEamTestController,
        AdminEamTrainingController,
        AdminEamTrainingWritesController,
      ],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        Reflector,
        AdminRoleGuard,
        MemberWriteThrottleGuard,
        ModerationThrottleGuard,
        EamCourseService,
        EamRecordsService,
        EamHoldersService,
        store(EamCourse.name),
        store(EamCourseVersion.name),
        {
          provide: getModelToken(EamAttempt.name),
          useValue: fakeModel(),
        },
        store(EamRecord.name),
        store(AccountDeletion.name, [{ userId: 'user_deleted' }]),
        {
          provide: getModelToken(SocialProfile.name),
          useValue: fakeModel([
            {
              ownerUserId: MEMBER,
              slug: 'a-member',
              displayName: 'A Member',
              reviewStatus: 'approved',
            },
          ]),
        },
        { provide: getConnectionToken(), useValue: fakeConnection() },
        {
          provide: ModerationLogService,
          useValue: { record: () => Promise.resolve({}) },
        },
        {
          provide: AdminAccessService,
          useValue: { hasAdminAccess: isAdmin, isAdminForRead: isAdmin },
        },
        {
          provide: MembersService,
          useValue: {
            resolveViewer: (req: { auth: { payload: { sub: string } } }) =>
              Promise.resolve({
                kind:
                  req.auth.payload.sub === MEMBER
                    ? 'named-member'
                    : 'signed-in',
                userId: req.auth.payload.sub,
                isAdmin: false,
              }),
          },
        },
      ],
    })
      .overrideGuard(ClerkAuthGuard)
      .useValue(required)
      .compile();
    const nest = moduleRef.createNestApplication<NestExpressApplication>();
    configureHttpApp(nest, {
      origins: ['http://localhost'],
      trustProxyHops: 1,
    });
    await nest.init();
    app = nest;
  });
  afterAll(() => app.close());

  it('keeps every route from guests and every admin route from members', async () => {
    for (const path of ['/me/eam-training', '/me/eam-training/status']) {
      await call('get', path).expect(401);
    }
    await call('post', '/me/eam-training/attempts').expect(401);
    const admin = [
      ['get', '/admin/eam-training'],
      ['get', '/admin/eam-training/members'],
      ['put', '/admin/eam-training/draft/lessons'],
      ['put', '/admin/eam-training/draft/questions'],
      ['put', '/admin/eam-training/draft/pass-percent'],
      ['delete', '/admin/eam-training/draft/lessons/x?baseRevision=0'],
      ['post', '/admin/eam-training/draft/lessons/x/move'],
      ['post', '/admin/eam-training/publish'],
      ['put', '/admin/eam-training/open'],
      ['post', `/admin/eam-training/members/${'a'.repeat(24)}/approve`],
      ['post', `/admin/eam-training/members/${'a'.repeat(24)}/withdraw`],
    ] as const;
    for (const [method, path] of admin) {
      await call(method, path).expect(401);
      await call(method, path, MEMBER).expect(403);
    }
  });

  it('is off as shipped, and stores nothing in any cache', async () => {
    const answer = await call('get', '/me/eam-training', MEMBER).expect(200);
    expect(answer.body).toEqual({ open: false });
    expect(answer.headers['cache-control']).toBe('private, no-store');
    await call('put', '/admin/eam-training/open', ADMIN)
      .send({ open: true })
      .expect(409);
    await call('post', '/admin/eam-training/publish', ADMIN)
      .send({ baseRevision: 0 })
      .expect(400);
  });

  it('refuses what it does not know', async () => {
    const bad: Array<[string, object]> = [
      ['draft/lessons', { baseRevision: 0, title: 'T', body: 'B', x: 1 }],
      ['draft/lessons', { baseRevision: 0, title: '', body: 'B' }],
      ['draft/lessons', { title: 'T', body: 'B' }],
      [
        'draft/questions',
        { baseRevision: 0, text: 'Q', options: ['one'], correct: 0 },
      ],
      [
        'draft/questions',
        { baseRevision: 0, text: 'Q', options: ['a', ''], correct: 0 },
      ],
      ['draft/pass-percent', { baseRevision: 0, passPercent: 10 }],
      ['open', { open: 'yes' }],
    ];
    for (const [path, body] of bad) {
      await call('put', `/admin/eam-training/${path}`, ADMIN)
        .send(body)
        .expect(400);
    }
    await call('delete', '/admin/eam-training/draft/people/x', ADMIN).expect(
      400,
    );
    await call(
      'post',
      '/admin/eam-training/members/not-an-id/approve',
      ADMIN,
    ).expect(400);
    await call('get', '/admin/eam-training/members?state=all', ADMIN).expect(
      400,
    );
  });

  it('goes from the sample to a confirmed status', async () => {
    let course = (await call('get', '/admin/eam-training', ADMIN).expect(200))
      .body as CourseBody;
    for (const kind of ['lessons', 'questions'] as const) {
      for (const { id } of course[kind]) {
        course = (
          await call(
            'delete',
            `/admin/eam-training/draft/${kind}/${id}?baseRevision=${course.revision}`,
            ADMIN,
          ).expect(200)
        ).body as CourseBody;
      }
    }
    course = (
      await call('put', '/admin/eam-training/draft/lessons', ADMIN)
        .send({ baseRevision: course.revision, title: 'A', body: 'Text' })
        .expect(200)
    ).body as CourseBody;
    course = (
      await call('put', '/admin/eam-training/draft/questions', ADMIN)
        .send({
          baseRevision: course.revision,
          text: 'Q',
          options: ['Yes', 'No'],
          correct: 1,
          lessonId: course.lessons[0].id,
        })
        .expect(200)
    ).body as CourseBody;
    expect(course.problems).toEqual([]);
    await call('post', '/admin/eam-training/publish', ADMIN)
      .send({ baseRevision: course.revision })
      .expect(201);
    await call('put', '/admin/eam-training/open', ADMIN)
      .send({ open: true })
      .expect(200);

    const seen = await call('get', '/me/eam-training', MEMBER).expect(200);
    expect(JSON.stringify(seen.body)).not.toContain('correct');
    const { version, questions } = seen.body as TrainingBody;
    const send = (user: string, option: number) =>
      call('post', '/me/eam-training/attempts', user).send({
        version,
        answers: [
          {
            questionId: questions[0].id,
            optionId: questions[0].options[option].id,
          },
        ],
      });
    await send('user_deleted', 1).expect(403);
    await send('user_no_page', 1).expect(403);
    const failed = await send(MEMBER, 0).expect(201);
    expect(failed.body).toMatchObject({ passed: false, readAgain: ['A'] });
    const passed = await send(MEMBER, 1).expect(201);
    expect(passed.body).toMatchObject({
      passed: true,
      status: { approved: false, state: 'waiting' },
    });

    const waiting = await call(
      'get',
      '/admin/eam-training/members',
      ADMIN,
    ).expect(200);
    const [{ recordId, page }] = (
      waiting.body as {
        members: Array<{ recordId: string; page: { slug: string } }>;
      }
    ).members;
    expect(page.slug).toBe('a-member');
    await call('post', `/admin/eam-training/members/${recordId}/approve`, ADMIN)
      .send({})
      .expect(201);
    const status = await call('get', '/me/eam-training/status', MEMBER).expect(
      200,
    );
    expect(status.body).toMatchObject({ approved: true, state: 'approved' });

    await call(
      'post',
      `/admin/eam-training/members/${recordId}/withdraw`,
      ADMIN,
    )
      .send({ reason: 'Synthetic reason' })
      .expect(201);
    const after = await call('get', '/me/eam-training/status', MEMBER);
    expect(after.body).toMatchObject({ approved: false, state: 'withdrawn' });
  });

  it('is what Nest gives the export and the purge (their last parameter)', () => {
    for (const service of [MemberExportService, MemberPurgeService]) {
      const types = Reflect.getMetadata(
        'design:paramtypes',
        service,
      ) as unknown[];
      expect(types.at(-1)).toBe(EamRecordsService);
    }
  });
});
