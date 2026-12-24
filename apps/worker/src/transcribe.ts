import { open } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { quietCut, SAMPLE_RATE, toWords, WINDOW, type Tokens } from './windows';

/*
 * Eigenes Programm, das der Worker für jedes Video startet: node transcribe.js <Modellordner> <Tondatei> <Kerne>. Das
 * Modell belegt über ein Gigabyte; endet das Programm, ist der Speicher sofort wieder frei.
 *
 * Der Ton kommt roh herein, 16 kHz, mono, 16 Bit. Je Stück geht eine Zeile JSON hinaus: bis zu welcher Stelle es reicht und
 * die Wörter darin.
 */

interface Stream {
  acceptWaveform(sound: { sampleRate: number; samples: Float32Array }): void;
}
interface Recognizer {
  createStream(): Stream;
  decode(stream: Stream): void;
  getResult(stream: Stream): Tokens;
}
const { OfflineRecognizer } = createRequire(import.meta.url)('sherpa-onnx-node') as {
  OfflineRecognizer: new (config: object) => Recognizer;
};

const [model, sound, threads] = process.argv.slice(2) as [string, string, string];
const recognizer = new OfflineRecognizer({
  featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
  modelConfig: {
    transducer: {
      encoder: join(model, 'encoder.int8.onnx'),
      decoder: join(model, 'decoder.int8.onnx'),
      joiner: join(model, 'joiner.int8.onnx'),
    },
    tokens: join(model, 'tokens.txt'),
    numThreads: Number(threads),
    modelType: 'nemo_transducer',
  },
});

const file = await open(sound);
const { size } = await file.stat();
const total = Math.floor(size / 2);
const bytes = Buffer.alloc(WINDOW * 2);
for (let at = 0; at < total;) {
  const { bytesRead } = await file.read(bytes, 0, bytes.length, at * 2);
  let samples = Float32Array.from(
    { length: Math.floor(bytesRead / 2) },
    (_, i) => bytes.readInt16LE(i * 2) / 32768,
  );
  if (samples.length === WINDOW && at + WINDOW < total) samples = samples.slice(0, quietCut(samples));
  if (!samples.length) break;
  const stream = recognizer.createStream();
  stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples });
  recognizer.decode(stream);
  const words = toWords(recognizer.getResult(stream), (at / SAMPLE_RATE) * 1000);
  at += samples.length;
  process.stdout.write(`${JSON.stringify({ done_ms: Math.round((at / SAMPLE_RATE) * 1000), words })}\n`);
}
await file.close();
