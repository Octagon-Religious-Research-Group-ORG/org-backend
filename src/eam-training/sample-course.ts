import {
  DEFAULT_PASS_PERCENT,
  type EamLesson,
  type EamQuestion,
} from './schemas/eam-course.schema';

/**
 * Marks text that is only here to show the shape of a course. A course with
 * this mark anywhere in it cannot be published (`publishProblems`), so the
 * sample can never reach a member, whole or in part.
 */
export const SAMPLE_MARK = '[SAMPLE]';

export interface CourseContent {
  lessons: EamLesson[];
  questions: EamQuestion[];
  passPercent: number;
}

/**
 * What the admin editor shows before anybody has written a course. It
 * teaches nothing on purpose: the training and its questions are ORG's own
 * to write, after its own medical and legal review.
 */
export const SAMPLE_COURSE: CourseContent = {
  lessons: [
    {
      id: 'sample-lesson-1',
      title: `${SAMPLE_MARK} First lesson`,
      body: `${SAMPLE_MARK} This is placeholder text, not training. It shows where a lesson goes.\n\nORG's own words go here.`,
    },
    {
      id: 'sample-lesson-2',
      title: `${SAMPLE_MARK} Second lesson`,
      body: `${SAMPLE_MARK} A second placeholder, so you can try moving lessons up and down.\n\nORG's own words go here.`,
    },
  ],
  questions: [
    {
      id: 'sample-question-1',
      text: `${SAMPLE_MARK} A placeholder question. Which option did the editor mark as right?`,
      options: [
        { id: 'a', text: 'This one' },
        { id: 'b', text: 'Not this one' },
      ],
      correctOptionId: 'a',
      lessonId: 'sample-lesson-1',
    },
  ],
  passPercent: DEFAULT_PASS_PERCENT,
};
