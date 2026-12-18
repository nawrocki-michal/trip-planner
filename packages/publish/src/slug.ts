const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'; // no 0/o/1/l: readable when typed
const SUFFIX_LEN = 10; // 32^10 ≈ 1.1e15 – not guessable

const PL_MAP: Record<string, string> = {
  ą: 'a',
  ć: 'c',
  ę: 'e',
  ł: 'l',
  ń: 'n',
  ó: 'o',
  ś: 's',
  ź: 'z',
  ż: 'z',
};

export function kebab(title: string): string {
  return title
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => PL_MAP[c]!)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '');
}

/** "Kronplatz 2027" → "kronplatz-2027-7hq2m9xkce". The suffix is the secret part. */
export function createSlug(
  title: string,
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  const bytes = random(SUFFIX_LEN);
  let suffix = '';
  for (const b of bytes) suffix += ALPHABET[b % ALPHABET.length];
  const base = kebab(title);
  return base ? `${base}-${suffix}` : suffix;
}

export const SLUG_RE = /^[a-z0-9-]{4,64}$/;
export const isSlug = (s: string) => SLUG_RE.test(s);
