import { createServer } from 'node:http';

/** Nachbildung von Claude: Aus je drei Sätzen des Transkripts wird ein Clip. */
createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const { messages, model } = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  res.setHeader('content-type', 'application/json');
  if (!messages) return res.end('{}');
  const count = messages[0].content.match(/^\d+ \[/gm).length;
  const clips = Array.from({ length: Math.min(2, Math.floor(count / 3)) }, (_, i) => ({
    first: i * 3 + 1,
    last: i * 3 + 3,
    title: ['Warum ich jeden Morgen zeichne', 'Der beste Rat meiner Lehrerin'][i],
    reason: 'Macht in den ersten Sekunden neugierig und endet mit einer Antwort.',
    post_text: 'Fünf Minuten am Morgen verändern alles. #zeichnen #atelier #kunst',
  }));
  res.end(
    JSON.stringify({
      id: 'msg_e2e',
      type: 'message',
      role: 'assistant',
      model,
      content: [{ type: 'text', text: JSON.stringify({ clips }) }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    }),
  );
}).listen(Number(new URL(process.env.ANTHROPIC_BASE_URL).port));
