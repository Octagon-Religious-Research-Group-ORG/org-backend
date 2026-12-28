import { randomUUID } from 'node:crypto';
import {
  cleanMemberParagraphs,
  cleanMemberTitle,
  hasVisibleText,
} from '../membership/member-text';
import { type CourseContent, SAMPLE_MARK } from './sample-course';
import {
  type EamLesson,
  type EamQuestion,
  MAX_LESSONS,
  MAX_QUESTIONS,
} from './schemas/eam-course.schema';

/** A change the rules refuse, in words an admin or a member can act on. */
export class CourseRuleError extends Error {}

export const ITEM_KINDS = ['lessons', 'questions'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export type MoveDirection = 'up' | 'down';

export const EMPTY_TEXT = 'Please fill in every field.';
export const NO_SUCH_ITEM = 'That lesson or question is no longer there.';
export const TOO_MANY_LESSONS = `A course can hold at most ${MAX_LESSONS} lessons.`;
export const TOO_MANY_QUESTIONS = `A test can hold at most ${MAX_QUESTIONS} questions.`;
export const NO_SUCH_LESSON =
  'The lesson this question points to is no longer there.';
export const NO_RIGHT_ANSWER = 'Mark one of the options as the right answer.';
export const ANSWER_EVERY_QUESTION =
  'Please answer every question, each one once.';

export interface LessonInput {
  /** Absent for a new lesson. */
  id?: string;
  title: string;
  body: string;
}

export interface QuestionInput {
  /** Absent for a new question. */
  id?: string;
  text: string;
  options: string[];
  /** Which of `options` is right, counted from 0. */
  correct: number;
  lessonId?: string;
}

export interface Answer {
  questionId: string;
  optionId: string;
}

export interface Grade {
  score: number;
  total: number;
  passed: boolean;
  /** Titles of the lessons behind the wrong answers, in course order. */
  readAgain: string[];
}

function visible(text: string): string {
  if (!hasVisibleText(text)) throw new CourseRuleError(EMPTY_TEXT);
  return text;
}

/** Replaces the item with this id, or adds it at the end when it is new. */
function put<T extends { id: string }>(
  items: T[],
  item: T,
  isNew: boolean,
  max: number,
  tooMany: string,
): T[] {
  if (isNew) {
    if (items.length >= max) throw new CourseRuleError(tooMany);
    return [...items, item];
  }
  if (!items.some(({ id }) => id === item.id)) {
    throw new CourseRuleError(NO_SUCH_ITEM);
  }
  return items.map((old) => (old.id === item.id ? item : old));
}

export function saveLesson(
  course: CourseContent,
  input: LessonInput,
): CourseContent {
  const lesson: EamLesson = {
    id: input.id ?? randomUUID(),
    title: visible(cleanMemberTitle(input.title)),
    body: visible(cleanMemberParagraphs(input.body).trim()),
  };
  return {
    ...course,
    lessons: put(
      course.lessons,
      lesson,
      input.id === undefined,
      MAX_LESSONS,
      TOO_MANY_LESSONS,
    ),
  };
}

export function saveQuestion(
  course: CourseContent,
  input: QuestionInput,
): CourseContent {
  const options = input.options.map((text) => ({
    id: randomUUID(),
    text: visible(cleanMemberTitle(text)),
  }));
  const right = options.at(input.correct);
  if (!right) throw new CourseRuleError(NO_RIGHT_ANSWER);
  if (
    input.lessonId !== undefined &&
    !course.lessons.some(({ id }) => id === input.lessonId)
  ) {
    throw new CourseRuleError(NO_SUCH_LESSON);
  }
  const question: EamQuestion = {
    id: input.id ?? randomUUID(),
    text: visible(cleanMemberParagraphs(input.text).trim()),
    options,
    correctOptionId: right.id,
    ...(input.lessonId === undefined ? {} : { lessonId: input.lessonId }),
  };
  return {
    ...course,
    questions: put(
      course.questions,
      question,
      input.id === undefined,
      MAX_QUESTIONS,
      TOO_MANY_QUESTIONS,
    ),
  };
}

/** Off the draft. Published versions keep what they held. */
export function removeItem(
  course: CourseContent,
  kind: ItemKind,
  id: string,
): CourseContent {
  const items: Array<{ id: string }> = course[kind];
  if (!items.some((item) => item.id === id)) {
    throw new CourseRuleError(NO_SUCH_ITEM);
  }
  if (kind === 'questions') {
    return {
      ...course,
      questions: course.questions.filter((question) => question.id !== id),
    };
  }
  return {
    ...course,
    lessons: course.lessons.filter((lesson) => lesson.id !== id),
    // A question outlives its lesson, but no longer points to it.
    questions: course.questions.map((question) => {
      if (question.lessonId !== id) return question;
      const { text, options, correctOptionId } = question;
      return { id: question.id, text, options, correctOptionId };
    }),
  };
}

/** One place up or down; at the end of the list it stays where it is. */
export function moveItem(
  course: CourseContent,
  kind: ItemKind,
  id: string,
  direction: MoveDirection,
): CourseContent {
  const items: Array<{ id: string }> = [...course[kind]];
  const from = items.findIndex((item) => item.id === id);
  if (from === -1) throw new CourseRuleError(NO_SUCH_ITEM);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (to < 0 || to >= items.length) return course;
  [items[from], items[to]] = [items[to], items[from]];
  return { ...course, [kind]: items };
}

/** Everything that stops this draft being published, in an admin's words. */
export function publishProblems(course: CourseContent): string[] {
  const problems: string[] = [];
  if (course.lessons.length === 0) problems.push('Add at least one lesson.');
  if (course.questions.length === 0) {
    problems.push('Add at least one question.');
  }
  const marked = [
    ...course.lessons.flatMap(({ title, body }) => [title, body]),
    ...course.questions.flatMap(({ text, options }) => [
      text,
      ...options.map((option) => option.text),
    ]),
  ].some((text) => text.toUpperCase().includes(SAMPLE_MARK));
  if (marked) {
    problems.push(
      `Replace or remove everything marked ${SAMPLE_MARK}: it is a placeholder, not training.`,
    );
  }
  return problems;
}

/**
 * Marks a finished test. Every question must be answered once, with one of
 * its own options.
 *
 * @throws CourseRuleError for anything else
 */
export function grade(course: CourseContent, answers: Answer[]): Grade {
  const given = new Map(answers.map((a) => [a.questionId, a.optionId]));
  const complete =
    answers.length === course.questions.length &&
    course.questions.every((question) =>
      question.options.some((option) => option.id === given.get(question.id)),
    );
  if (!complete) throw new CourseRuleError(ANSWER_EVERY_QUESTION);
  const wrong = course.questions.filter(
    (question) => given.get(question.id) !== question.correctOptionId,
  );
  const total = course.questions.length;
  const score = total - wrong.length;
  const lessonsBehind = new Set(wrong.map((question) => question.lessonId));
  return {
    score,
    total,
    // Whole numbers on both sides: no rounding decides a pass.
    passed: score * 100 >= course.passPercent * total,
    readAgain: course.lessons
      .filter((lesson) => lessonsBehind.has(lesson.id))
      .map((lesson) => lesson.title),
  };
}
