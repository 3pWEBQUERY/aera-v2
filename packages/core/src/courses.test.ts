import { describe, expect, it } from 'vitest';
import { gradeQuiz, quizInput, quizQuestions, type Quiz } from './courses';

const answers = (...correct: boolean[]) => correct.map((c, i) => ({ text: `Antwort ${i}`, correct: c }));
const quiz: Quiz = {
  pass_percent: 66,
  questions: [
    { question: 'Eine', answers: answers(true, false) },
    { question: 'Zwei', answers: answers(true, true, false) },
    { question: 'Drei', answers: answers(false, true) },
  ],
};

describe('Quiz', () => {
  it('wertet eine Frage nur, wenn genau die richtigen Antworten gewählt sind', () => {
    expect(gradeQuiz(quiz, [[0], [0, 1], [1]])).toEqual({
      correct: [true, true, true],
      score: 100,
      passed: true,
    });
    expect(gradeQuiz(quiz, [[0], [0, 1], [0]])).toEqual({
      correct: [true, true, false],
      score: 66,
      passed: true,
    });
    expect(gradeQuiz(quiz, [[0], [0], [0, 1]])).toEqual({
      correct: [true, false, false],
      score: 33,
      passed: false,
    });
    expect(gradeQuiz(quiz, [])).toMatchObject({ score: 0, passed: false });
  });

  it('besteht nicht durch Aufrunden', () => {
    expect(gradeQuiz({ ...quiz, pass_percent: 67 }, [[0], [0, 1], [0]]).passed).toBe(false);
  });

  it('verrät die Lösung nicht', () => {
    expect(JSON.stringify(quizQuestions(quiz))).not.toContain('correct');
    expect(quizQuestions(quiz).questions.map((q) => q.multiple)).toEqual([false, true, false]);
  });

  it('verlangt je Frage eine richtige Antwort', () => {
    const wrong = { pass_percent: 70, questions: [{ question: 'Eine', answers: answers(false, false) }] };
    expect(quizInput.safeParse(wrong).success).toBe(false);
    expect(quizInput.safeParse(quiz).success).toBe(true);
  });
});
