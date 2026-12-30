import { createServer } from 'node:http';

const models = ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-5.4-mini'];
const usage = {
  input_tokens: 45,
  input_tokens_details: { cached_tokens: 8 },
  output_tokens: 27,
  output_tokens_details: { reasoning_tokens: 5 },
  total_tokens: 72,
};

/** Nachbildung von OpenAI: Aus je drei Sätzen des Transkripts wird ein Clip. */
createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/v1/models') {
    return res.end(JSON.stringify({ object: 'list', data: models.map((id) => ({ id, object: 'model' })) }));
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const { input, model, text } = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  if (!input) return res.end('{}');
  if (!models.includes(model)) {
    res.statusCode = 404;
    return res.end(JSON.stringify({ error: { message: 'Unbekanntes Modell' } }));
  }
  const count = String(input).match(/^\d+ \[/gm)?.length ?? 0;
  const clips = Array.from({ length: Math.min(2, Math.floor(count / 3)) }, (_, i) => ({
    first: i * 3 + 1,
    last: i * 3 + 3,
    title: ['Warum ich jeden Morgen zeichne', 'Der beste Rat meiner Lehrerin'][i],
    reason: 'Macht in den ersten Sekunden neugierig und endet mit einer Antwort.',
    post_text: 'Fünf Minuten am Morgen verändern alles. #zeichnen #atelier #kunst',
  }));
  const astra = text?.format?.name;
  const site =
    astra?.startsWith('astra_') && JSON.parse(input).message.startsWith('Nenne die Website Studio ');
  const output =
    astra === 'astra_select'
      ? JSON.stringify({ answer: '', areas: [site ? 'website' : 'profile'] })
      : astra === 'astra_plan'
        ? JSON.stringify({
            answer: 'Meine Idee für dein Profil liegt bereit.',
            actions: [
              {
                area: site ? 'website' : 'profile',
                op: site ? 'save' : 'edit',
                target: '',
                args: JSON.stringify(
                  site
                    ? {
                        edits: [
                          {
                            op: 'set',
                            path: 'brand',
                            value: JSON.parse(input).message.slice('Nenne die Website '.length),
                          },
                        ],
                      }
                    : { bio: JSON.parse(input).message },
                ),
              },
            ],
          })
        : text?.format?.type === 'json_schema'
          ? JSON.stringify({ clips })
          : 'Hallo {name}, hier ist dein Entwurf für ' + input;
  res.end(
    JSON.stringify({
      id: 'resp_e2e',
      object: 'response',
      status: 'completed',
      model,
      usage,
      output: [
        {
          id: 'msg_e2e',
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: output, annotations: [] }],
        },
      ],
    }),
  );
}).listen(Number(new URL(process.env.OPENAI_BASE_URL).port));
