import { z } from 'zod';
import { richContent } from './rich-text';

/** Regeln für Kurse (K-1 bis K-4), die API und Web gemeinsam nutzen. */

export const LESSON_KINDS = ['video', 'text', 'file', 'quiz'] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];

export const COURSE_NAME_MAX = 80;
export const COURSE_TEXT_MAX = 4000;
export const COURSE_TITLE_MAX = 120;
export const COURSE_MODULES_MAX = 50;
export const COURSE_LESSONS_MAX = 300;
/** So viele Tage nach dem Beginn öffnet ein Modul spätestens (K-3). */
export const RELEASE_DAYS_MAX = 365;
export const HOLDER_NAME_MAX = 80;

export const QUIZ_QUESTIONS_MAX = 50;
export const QUIZ_ANSWERS_MAX = 8;
/** So viel muss stimmen, wenn der Creator nichts anderes festlegt. */
export const QUIZ_PASS_PERCENT = 70;

const block = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('paragraph'), content: richContent.paragraph }),
  z.strictObject({ kind: z.literal('quote'), content: richContent.quote }),
  z.strictObject({ kind: z.literal('heading'), content: richContent.heading }),
  z.strictObject({ kind: z.literal('list'), content: richContent.list }),
]);
/** Text einer Lektion, formatiert wie ein Beitrag. */
export const lessonBlocks = z.array(block).max(500);

const question = z
  .strictObject({
    question: z.string().trim().min(1).max(300),
    answers: z
      .array(z.strictObject({ text: z.string().trim().min(1).max(200), correct: z.boolean() }))
      .min(2)
      .max(QUIZ_ANSWERS_MAX),
  })
  .refine((q) => q.answers.some((a) => a.correct), {
    path: ['answers'],
    message: 'Keine Antwort ist richtig',
  });
export const quizInput = z.strictObject({
  pass_percent: z.int().min(1).max(100),
  questions: z.array(question).min(1).max(QUIZ_QUESTIONS_MAX),
});
export type Quiz = z.infer<typeof quizInput>;

/** Das Quiz ohne Lösung. `multiple` sagt nur, ob mehrere Antworten richtig sein können. */
export const quizQuestions = (quiz: Quiz) => ({
  pass_percent: quiz.pass_percent,
  questions: quiz.questions.map(({ question, answers }) => ({
    question,
    multiple: answers.filter((a) => a.correct).length > 1,
    answers: answers.map((a) => a.text),
  })),
});

/** Eine Frage zählt nur, wenn genau die richtigen Antworten gewählt sind. */
export function gradeQuiz(quiz: Quiz, chosen: number[][]) {
  const correct = quiz.questions.map(({ answers }, i) =>
    answers.every((answer, at) => answer.correct === Boolean(chosen[i]?.includes(at))),
  );
  const share = (correct.filter(Boolean).length / correct.length) * 100;
  return { correct, score: Math.floor(share), passed: share >= quiz.pass_percent };
}
