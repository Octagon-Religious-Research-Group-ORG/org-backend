import {
  ANSWER_EVERY_QUESTION,
  EMPTY_TEXT,
  grade,
  moveItem,
  NO_RIGHT_ANSWER,
  NO_SUCH_ITEM,
  NO_SUCH_LESSON,
  publishProblems,
  removeItem,
  saveLesson,
  saveQuestion,
  TOO_MANY_LESSONS,
  TOO_MANY_QUESTIONS,
} from './course-rules';
import {
  type CourseContent,
  SAMPLE_COURSE,
  SAMPLE_MARK,
} from './sample-course';
import { MAX_LESSONS, MAX_QUESTIONS } from './schemas/eam-course.schema';

/** Synthetic: letters, not training. */
const question = (id: string, lessonId?: string) => ({
  id,
  text: `Question ${id}`,
  options: [
    { id: `${id}-yes`, text: 'Yes' },
    { id: `${id}-no`, text: 'No' },
  ],
  correctOptionId: `${id}-yes`,
  ...(lessonId ? { lessonId } : {}),
});
const course = (): CourseContent => ({
  lessons: [
    { id: 'l1', title: 'Lesson A', body: 'Text A' },
    { id: 'l2', title: 'Lesson B', body: 'Text B' },
  ],
  questions: [question('q1', 'l1'), question('q2', 'l2'), question('q3')],
  passPercent: 66,
});
const answers = (...wrong: string[]) =>
  course().questions.map(({ id }) => ({
    questionId: id,
    optionId: wrong.includes(id) ? `${id}-no` : `${id}-yes`,
  }));

describe('the sample course', () => {
  it('is marked in every text a reader would take for training', () => {
    for (const { title, body } of SAMPLE_COURSE.lessons) {
      expect(title).toContain(SAMPLE_MARK);
      expect(body).toContain(SAMPLE_MARK);
    }
    for (const { text } of SAMPLE_COURSE.questions) {
      expect(text).toContain(SAMPLE_MARK);
    }
  });

  it('cannot be published, nor can a course that kept any part of it', () => {
    expect(publishProblems(SAMPLE_COURSE)).toHaveLength(1);
    const own = course();
    expect(publishProblems(own)).toEqual([]);
    own.questions[2].options[1].text = '[sample] left over';
    expect(publishProblems(own)[0]).toContain(SAMPLE_MARK);
  });
});

describe('editing the draft', () => {
  it('adds a lesson at the end, and replaces one in its place', () => {
    const added = saveLesson(course(), { title: ' New \n one ', body: ' T ' });
    expect(added.lessons).toHaveLength(3);
    expect(added.lessons[2]).toMatchObject({ title: 'New   one', body: 'T' });
    expect(added.lessons[2].id).not.toBe('');
    const saved = saveLesson(course(), { id: 'l1', title: 'A2', body: 'T2' });
    expect(saved.lessons.map(({ title }) => title)).toEqual(['A2', 'Lesson B']);
  });

  it('refuses an empty lesson, an unknown one and one too many', () => {
    expect(() => saveLesson(course(), { title: ' ', body: 'T' })).toThrow(
      EMPTY_TEXT,
    );
    expect(() => saveLesson(course(), { title: 'T', body: '\n\n' })).toThrow(
      EMPTY_TEXT,
    );
    expect(() =>
      saveLesson(course(), { id: 'gone', title: 'T', body: 'T' }),
    ).toThrow(NO_SUCH_ITEM);
    const full = {
      ...course(),
      lessons: Array.from({ length: MAX_LESSONS }, (_, i) => ({
        id: `l${i}`,
        title: 'T',
        body: 'T',
      })),
    };
    expect(() => saveLesson(full, { title: 'T', body: 'T' })).toThrow(
      TOO_MANY_LESSONS,
    );
  });

  it('saves a question with its right answer and its lesson', () => {
    const input = { text: 'Q', options: ['One', 'Two'], correct: 1 };
    const added = saveQuestion(course(), { ...input, lessonId: 'l2' });
    const last = added.questions[3];
    expect(last.lessonId).toBe('l2');
    expect(last.correctOptionId).toBe(last.options[1].id);
    expect(last.options.map(({ text }) => text)).toEqual(['One', 'Two']);
    const saved = saveQuestion(course(), { ...input, id: 'q1' });
    expect(saved.questions).toHaveLength(3);
    expect(saved.questions[0]).not.toHaveProperty('lessonId');
  });

  it('refuses a question with no right answer, no such lesson, or one too many', () => {
    const input = { text: 'Q', options: ['One', 'Two'], correct: 2 };
    expect(() => saveQuestion(course(), input)).toThrow(NO_RIGHT_ANSWER);
    expect(() =>
      saveQuestion(course(), { ...input, correct: 0, lessonId: 'gone' }),
    ).toThrow(NO_SUCH_LESSON);
    const full = {
      ...course(),
      questions: Array.from({ length: MAX_QUESTIONS }, (_, i) =>
        question(`q${i}`),
      ),
    };
    expect(() => saveQuestion(full, { ...input, correct: 0 })).toThrow(
      TOO_MANY_QUESTIONS,
    );
  });

  it('removes a question alone, and a lesson with the pointers to it', () => {
    expect(
      removeItem(course(), 'questions', 'q2').questions.map(({ id }) => id),
    ).toEqual(['q1', 'q3']);
    const without = removeItem(course(), 'lessons', 'l1');
    expect(without.lessons.map(({ id }) => id)).toEqual(['l2']);
    expect(without.questions.map(({ lessonId }) => lessonId)).toEqual([
      undefined,
      'l2',
      undefined,
    ]);
    expect(() => removeItem(course(), 'lessons', 'gone')).toThrow(NO_SUCH_ITEM);
  });

  it('moves one place, and stays put at either end', () => {
    const ids = (c: CourseContent) => c.questions.map(({ id }) => id);
    expect(ids(moveItem(course(), 'questions', 'q3', 'up'))).toEqual([
      'q1',
      'q3',
      'q2',
    ]);
    expect(ids(moveItem(course(), 'questions', 'q1', 'down'))).toEqual([
      'q2',
      'q1',
      'q3',
    ]);
    expect(ids(moveItem(course(), 'questions', 'q1', 'up'))).toEqual(
      ids(course()),
    );
    expect(ids(moveItem(course(), 'questions', 'q3', 'down'))).toEqual(
      ids(course()),
    );
    expect(() => moveItem(course(), 'lessons', 'gone', 'up')).toThrow(
      NO_SUCH_ITEM,
    );
  });

  it('names what is missing before publication', () => {
    expect(
      publishProblems({ lessons: [], questions: [], passPercent: 80 }),
    ).toEqual(['Add at least one lesson.', 'Add at least one question.']);
  });
});

describe('marking a test', () => {
  it('passes at the mark and fails under it, naming the lessons to read again', () => {
    expect(grade(course(), answers())).toEqual({
      score: 3,
      total: 3,
      passed: true,
      readAgain: [],
    });
    // 2 of 3 is 66.67 percent: over a mark of 66, under one of 67.
    expect(grade(course(), answers('q2'))).toEqual({
      score: 2,
      total: 3,
      passed: true,
      readAgain: ['Lesson B'],
    });
    expect(
      grade({ ...course(), passPercent: 67 }, answers('q3')),
    ).toMatchObject({ passed: false, readAgain: [] });
  });

  it('needs every question answered once with one of its own options', () => {
    const [a, b, c] = answers();
    for (const bad of [
      [a, b],
      [a, b, b],
      [a, b, c, c],
      [a, b, { ...c, optionId: 'q1-yes' }],
      [a, b, { ...c, questionId: 'other' }],
    ]) {
      expect(() => grade(course(), bad)).toThrow(ANSWER_EVERY_QUESTION);
    }
  });
});
