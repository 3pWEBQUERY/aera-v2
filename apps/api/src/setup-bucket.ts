import { createStorage } from '@aera/core/storage';
import { readEnv } from './env';

// Läuft vor jedem Start eines neuen Stands: Ohne diese Freigabe blockiert der Browser Uploads in den Bucket.
const env = readEnv();
await createStorage(env).setUp(env.WEB_ORIGIN);
console.log(`Bucket nimmt Uploads von ${env.WEB_ORIGIN} an`);
