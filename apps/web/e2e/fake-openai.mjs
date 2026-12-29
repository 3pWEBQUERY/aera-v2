import { createServer } from 'node:http';

/** Nachbildung von OpenAI: Aus je drei Sätzen des Transkripts wird ein Clip. */
createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const { input, model } = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  res.setHeader('content-type', 'application/json');
  if (!input) return res.end('{}');
  if (model === 'creator-draft-e2e') {
    return res.end(
      JSON.stringify({
        id: 'resp_draft',
        object: 'response',
        status: 'completed',
        model,
        output: [
          {
            id: 'msg_draft',
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [
              {
                type: 'output_text',
                text: 'Hallo {name}, hier ist dein Entwurf für ' + input,
                annotations: [],
              },
            ],
          },
        ],
      }),
    );
  }
  const count = input.match(/^\d+ \[/gm).length;
  const clips = Array.from({ length: Math.min(2, Math.floor(count / 3)) }, (_, i) => ({
    first: i * 3 + 1,
    last: i * 3 + 3,
    title: ['Warum ich jeden Morgen zeichne', 'Der beste Rat meiner Lehrerin'][i],
    reason: 'Macht in den ersten Sekunden neugierig und endet mit einer Antwort.',
    post_text: 'Fünf Minuten am Morgen verändern alles. #zeichnen #atelier #kunst',
  }));
  res.end(
    JSON.stringify({
      id: 'resp_e2e',
      object: 'response',
      status: 'completed',
      model,
      output: [
        {
          id: 'msg_e2e',
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: JSON.stringify({ clips }), annotations: [] }],
        },
      ],
    }),
  );
}).listen(Number(new URL(process.env.OPENAI_BASE_URL).port));
