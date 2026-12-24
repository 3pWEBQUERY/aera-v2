import { createFakeDiscord } from '@aera/core/testing-discord';

/** Nachbildung von Discord samt der Seite, auf der man zustimmt. */
createFakeDiscord().listen(Number(new URL(process.env.DISCORD_URL).port));
