type Identity = [pattern: RegExp, name: string, logo: string];

// Spezifische Browser zuerst. Viele nennen zusätzlich Chrome und Safari.
const browsers: Identity[] = [
  [/SamsungBrowser/i, 'Samsung Internet', 'samsung-internet'],
  [/MiuiBrowser|MiBrowser/i, 'Mi Browser', 'mi-browser'],
  [/Edg(?:e|A|iOS)?\//i, 'Edge', 'edge'],
  [/OPR\/|Opera|OPiOS/i, 'Opera', 'opera'],
  [/Vivaldi\//i, 'Vivaldi', 'vivaldi'],
  [/Brave\//i, 'Brave', 'brave'],
  [/Firefox|FxiOS/i, 'Firefox', 'firefox'],
  [/Chrome|CriOS/i, 'Chrome', 'chrome'],
  [/Safari/i, 'Safari', 'safari'],
];

const systems: Identity[] = [
  [/iPhone/i, 'iPhone', 'apple'],
  [/iPad/i, 'iPad', 'apple'],
  [/iPod/i, 'iPod', 'apple'],
  [/Mac OS X|Macintosh/i, 'Mac', 'apple'],
  [/Windows/i, 'Windows', 'windows'],
  [/CrOS/i, 'ChromeOS', 'google'],
  [/Android/i, 'Android', 'android'],
  [/Ubuntu/i, 'Ubuntu', 'ubuntu'],
  [/Linux/i, 'Linux', 'linux'],
];

// Eine gekürzte Kennung wie „Android 10; K“ verrät den Hersteller nicht.
const manufacturers: Identity[] = [
  [/\bSamsung\b|\b(?:SM|GT|SCH)-[A-Z0-9]+/i, 'Samsung', 'samsung'],
  [/\b(?:Xiaomi|Redmi|POCO|Mi [A-Z0-9])/i, 'Xiaomi', 'xiaomi'],
  [/\bPixel\b/i, 'Google Pixel', 'google'],
  [/\bOnePlus/i, 'OnePlus', 'oneplus'],
  [/\bHuawei/i, 'Huawei', 'huawei'],
  [/\bHonor/i, 'Honor', 'honor'],
  [/\bMotorola|\bmoto\b/i, 'Motorola', 'motorola'],
  [/\bOPPO/i, 'OPPO', 'oppo'],
  [/\bvivo/i, 'vivo', 'vivo'],
  [/\bASUS/i, 'ASUS', 'asus'],
];

export function deviceInfo(userAgent: string | null) {
  const find = (list: Identity[]) => list.find(([pattern]) => pattern.test(userAgent ?? ''));
  const browser = find(browsers);
  const system = find(systems);
  const maker = system?.[1] === 'Android' ? find(manufacturers) : undefined;
  return {
    name: [browser?.[1], maker?.[1], system?.[1]].filter(Boolean).join(', ') || null,
    logo: maker?.[2] ?? system?.[2],
    browser: browser?.[2],
  };
}

export const deviceName = (userAgent: string | null) => deviceInfo(userAgent).name;
