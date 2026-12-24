import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'node:stream';
import { z } from 'zod';

/** Zugang zum Bucket. Namen und Werte entsprechen den Angaben im Railway-Bucket. */
export const bucketEnv = {
  BUCKET_ENDPOINT: z.url(),
  BUCKET_NAME: z.string().min(1),
  BUCKET_REGION: z.string().default('auto'),
  BUCKET_ACCESS_KEY_ID: z.string().min(1),
  BUCKET_SECRET_ACCESS_KEY: z.string().min(1),
  /** Railway nutzt `virtual`; lokale Server brauchen `path`. */
  BUCKET_URL_STYLE: z.enum(['virtual', 'path']).default('virtual'),
};
type BucketEnv = { [K in keyof typeof bucketEnv]: z.output<(typeof bucketEnv)[K]> };

export interface Storage {
  /** Link, mit dem der Browser genau diese Datei hochladen darf: Typ und Grösse sind Teil der Signatur. */
  uploadUrl(file: { key: string; type: string; size: number; expiresIn: number }): Promise<string>;
  /** Kurzlebiger Link zum Abruf direkt aus dem Bucket. Mit `download` speichert der Browser die Datei. */
  downloadUrl(file: { key: string; type: string; download?: string; expiresIn: number }): Promise<string>;
  size(key: string): Promise<number | null>;
  get(key: string): Promise<Buffer>;
  put(key: string, body: Buffer, type: string): Promise<void>;
  /**
   * Für grosse Dateien: liest und schreibt stückweise, ohne sie ganz im Speicher zu halten. Liest auf Wunsch nur bis vor das
   * Byte `end` und erst ab `start`.
   */
  getStream(key: string, end?: number, start?: number): Promise<Readable>;
  putStream(key: string, body: Readable, type: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
  /** Löscht alles, was mit `prefix` beginnt. */
  removeFolder(prefix: string): Promise<void>;
  /** Erlaubt dem Browser Uploads von dieser Adresse und legt einen lokalen Bucket bei Bedarf an. */
  setUp(origin: string): Promise<void>;
}

export function createStorage(env: BucketEnv): Storage {
  const s3 = new S3Client({
    endpoint: env.BUCKET_ENDPOINT,
    region: env.BUCKET_REGION,
    forcePathStyle: env.BUCKET_URL_STYLE === 'path',
    credentials: { accessKeyId: env.BUCKET_ACCESS_KEY_ID, secretAccessKey: env.BUCKET_SECRET_ACCESS_KEY },
    // Sonst verlangt der signierte Link eine Prüfsumme, die der Browser nicht mitschickt.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  const Bucket = env.BUCKET_NAME;
  const storage: Storage = {
    uploadUrl: ({ key, type, size, expiresIn }) =>
      getSignedUrl(s3, new PutObjectCommand({ Bucket, Key: key, ContentType: type, ContentLength: size }), {
        expiresIn,
        signableHeaders: new Set(['content-type', 'content-length', 'host']),
      }),
    downloadUrl: ({ key, type, download, expiresIn }) =>
      getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentType: type,
          ResponseContentDisposition: download
            ? `attachment; filename*=UTF-8''${encodeURIComponent(download).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`
            : 'inline',
        }),
        { expiresIn },
      ),
    async size(key) {
      try {
        return (await s3.send(new HeadObjectCommand({ Bucket, Key: key }))).ContentLength ?? null;
      } catch (err) {
        if ((err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
          return null;
        throw err;
      }
    },
    async get(key) {
      const { Body } = await s3.send(new GetObjectCommand({ Bucket, Key: key }));
      if (!Body) throw new Error('Datei ist leer');
      return Buffer.from(await Body.transformToByteArray());
    },
    async put(key, body, type) {
      await s3.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: type }));
    },
    async getStream(key, end, start = 0) {
      const Range = end ? `bytes=${start}-${end - 1}` : undefined;
      const { Body } = await s3.send(new GetObjectCommand({ Bucket, Key: key, Range }));
      if (!Body) throw new Error('Datei ist leer');
      return Body as Readable;
    },
    async putStream(key, body, type) {
      await new Upload({
        client: s3,
        params: { Bucket, Key: key, Body: body, ContentType: type },
        // Höchstens 10 000 Teile je Datei, das reicht so für 160 GB.
        partSize: 16 * 1024 * 1024,
        queueSize: 2,
      }).done();
    },
    async remove(keys) {
      if (keys.length === 0) return;
      const { Errors } = await s3.send(
        new DeleteObjectsCommand({ Bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } }),
      );
      if (Errors?.length) throw new Error(`Löschen im Bucket gescheitert: ${Errors[0]!.Code}`);
    },
    async removeFolder(Prefix) {
      // Eine Antwort nennt höchstens 1000 Dateien.
      for (;;) {
        const { Contents = [], IsTruncated } = await s3.send(new ListObjectsV2Command({ Bucket, Prefix }));
        await storage.remove(Contents.map(({ Key }) => Key!));
        if (!IsTruncated) return;
      }
    },
    async setUp(origin) {
      if (env.BUCKET_URL_STYLE === 'path') {
        await s3.send(new CreateBucketCommand({ Bucket })).catch((err: Error) => {
          if (!/^BucketAlready/.test(err.name)) throw err;
        });
      }
      await s3.send(
        new PutBucketCorsCommand({
          Bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                // Im Forum laden Fans auch auf name.<Domain> hoch.
                AllowedOrigins: [origin, origin.replace('://', '://*.')],
                AllowedMethods: ['PUT'],
                AllowedHeaders: ['content-type'],
                MaxAgeSeconds: 3600,
              },
              // Videos holt das Skript des Players stückweise, auch auf der eigenen Domain eines Creators. Den Zugang
              // regelt allein die Signatur im Link.
              {
                AllowedOrigins: ['*'],
                AllowedMethods: ['GET', 'HEAD'],
                AllowedHeaders: ['range'],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
      );
    },
  };
  return storage;
}
