'use client';
import { QUIZ_ANSWERS_MAX, QUIZ_PASS_PERCENT, QUIZ_QUESTIONS_MAX, type Quiz } from '@aera/core/courses';
import { useMessages } from '../i18n';
import { Icon } from '../icons';

/** Was in den Feldern steht. Leere Antworten fallen beim Sichern weg. */
export interface QuizForm {
  pass: string;
  questions: Quiz['questions'];
}
const emptyQuestion = () => ({
  question: '',
  answers: [
    { text: '', correct: false },
    { text: '', correct: false },
  ],
});
export const quizForm = (quiz?: Quiz | null): QuizForm => ({
  pass: String(quiz?.pass_percent ?? QUIZ_PASS_PERCENT),
  questions: quiz?.questions ?? [emptyQuestion()],
});

/** Das Quiz aus den Feldern oder das erste Feld, an dem etwas fehlt. */
export function readQuiz(form: QuizForm): { quiz: Quiz } | { wrong: 'pass' | number } {
  const questions = form.questions.map(({ question, answers }) => ({
    question: question.trim(),
    answers: answers
      .map((answer) => ({ ...answer, text: answer.text.trim() }))
      .filter((answer) => answer.text),
  }));
  const bad = questions.findIndex(
    ({ question, answers }) => !question || answers.length < 2 || !answers.some((answer) => answer.correct),
  );
  if (bad >= 0) return { wrong: bad };
  const pass_percent = Number(form.pass);
  if (!Number.isInteger(pass_percent) || pass_percent < 1 || pass_percent > 100) return { wrong: 'pass' };
  return { quiz: { pass_percent, questions } };
}

/** Fragen mit einer oder mehreren richtigen Antworten (K-1). */
export function QuizFields({
  value,
  wrong,
  onChange,
}: {
  value: QuizForm;
  wrong: 'pass' | number | null;
  onChange: (value: QuizForm) => void;
}) {
  const t = useMessages().courses.studio;
  const { questions } = value;
  const set = (next: Quiz['questions']) => onChange({ ...value, questions: next });
  const change = (i: number, part: Partial<Quiz['questions'][number]>) =>
    set(questions.map((item, k) => (k === i ? { ...item, ...part } : item)));
  const focus = (id: string) => setTimeout(() => document.getElementById(id)?.focus());
  return (
    <div
      className="stack wide"
      // Sonst speicherte die Eingabetaste schon nach der ersten Antwort.
      onKeyDown={(event) =>
        event.key === 'Enter' && event.target instanceof HTMLInputElement && event.preventDefault()
      }
    >
      {questions.map(({ question, answers }, i) => {
        const id = `quiz-${i}`;
        return (
          <div className="quiz-question" key={i}>
            <div className="field">
              <div className="between">
                <label htmlFor={id}>{t.question(i + 1)}</label>
                {questions.length > 1 && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t.removeQuestion(i + 1)}
                    onClick={() => {
                      set(questions.filter((_, k) => k !== i));
                      focus('quiz-0');
                    }}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                )}
              </div>
              <input
                id={id}
                maxLength={300}
                autoComplete="off"
                value={question}
                onChange={({ target }) => change(i, { question: target.value })}
                aria-invalid={wrong === i}
                aria-describedby={`${id}-error`}
              />
            </div>
            <fieldset aria-describedby={`${id}-hint`}>
              <legend className="vh">{t.answers(i + 1)}</legend>
              <p className="sub" id={`${id}-hint`}>
                {t.answersHint}
              </p>
              {answers.map((answer, k) => {
                const edit = (part: Partial<typeof answer>) =>
                  change(i, { answers: answers.map((old, n) => (n === k ? { ...old, ...part } : old)) });
                return (
                  <div className="quiz-answer" key={k}>
                    <input
                      type="checkbox"
                      aria-label={t.right(k + 1)}
                      checked={answer.correct}
                      onChange={({ target }) => edit({ correct: target.checked })}
                    />
                    <input
                      id={`${id}-${k}`}
                      aria-label={t.answer(k + 1)}
                      placeholder={t.answer(k + 1)}
                      maxLength={200}
                      autoComplete="off"
                      value={answer.text}
                      onChange={({ target }) => edit({ text: target.value })}
                    />
                    {answers.length > 2 && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={t.removeAnswer(k + 1)}
                        onClick={() => {
                          change(i, { answers: answers.filter((_, n) => n !== k) });
                          focus(`${id}-0`);
                        }}
                      >
                        <Icon name="close" size={16} />
                      </button>
                    )}
                  </div>
                );
              })}
              {answers.length < QUIZ_ANSWERS_MAX && (
                <button
                  type="button"
                  className="btn small self-start"
                  onClick={() => {
                    change(i, { answers: [...answers, { text: '', correct: false }] });
                    focus(`${id}-${answers.length}`);
                  }}
                >
                  <Icon name="plus" size={16} />
                  {t.addAnswer}
                </button>
              )}
            </fieldset>
            <p className="err" id={`${id}-error`}>
              {wrong === i && t.questionWrong}
            </p>
          </div>
        );
      })}
      {questions.length < QUIZ_QUESTIONS_MAX && (
        <button
          type="button"
          className="btn small self-start"
          onClick={() => {
            set([...questions, emptyQuestion()]);
            focus(`quiz-${questions.length}`);
          }}
        >
          <Icon name="plus" size={16} />
          {t.addQuestion}
        </button>
      )}
      <div className="field">
        <label htmlFor="quiz-pass">{t.pass}</label>
        <span className="affix short">
          <input
            id="quiz-pass"
            inputMode="numeric"
            autoComplete="off"
            value={value.pass}
            onChange={({ target }) => onChange({ ...value, pass: target.value })}
            aria-invalid={wrong === 'pass'}
            aria-describedby="quiz-pass-hint quiz-pass-error"
          />
          <span className="after">%</span>
        </span>
        <p className="sub" id="quiz-pass-hint">
          {t.passHint}
        </p>
        <p className="err" id="quiz-pass-error">
          {wrong === 'pass' && t.passWrong}
        </p>
      </div>
    </div>
  );
}
