/** Feste IDs für die zehn Beispielseiten. Ein frei gewählter Name oder Handle macht niemanden zur Demo. */
export const DEMO_CREATORS = {
  'demo-mira': '90359e30-54bf-4d0b-9b06-52a8368fa341',
  'demo-yuna': 'b81a14f2-0511-4630-ac91-8ba3bb30990d',
  'demo-kobalt': 'ada4d73a-609e-400e-914d-9fbd85111894',
  'demo-zimmer': '0d535852-cc8c-4edb-bf25-64b62fc0a59e',
  'demo-kika': 'c6665a18-e151-4340-99f1-cb84a48371bf',
  'demo-elias': '745b1009-7d45-4d50-8e38-e3424e9a64ad',
  'demo-amina': 'eecf64af-a9c8-4812-8006-8eb4a9a940d5',
  'demo-kruste': 'a3bfc0eb-b1ca-4508-b3cf-a30f9028e035',
  'demo-noel': '33730d46-d98f-49b6-baf7-1bbd7b7d47ef',
  'demo-dachbeet': '9fc2fff9-8325-455a-8490-4b4846a86f8c',
} as const;

const ids = new Set<string>(Object.values(DEMO_CREATORS));
export const isDemoCreator = (id: string) => ids.has(id);
