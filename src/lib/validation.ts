// Mirrors the database constraints, to explain mistakes before sending.

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export const isSlug = (value: string) => /^[a-z0-9][a-z0-9-]{2,59}$/.test(value);

export const isJerseyNumber = (value: string) => /^(0|00|[1-9][0-9]?)$/.test(value);

export const isPositiveInteger = (value: string) => /^[1-9][0-9]{0,2}$/.test(value);

export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

/** A calendar day ('YYYY-MM-DD') as "sáb, 6 mar", without shifting it by time zone. */
export const formatDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** Sorts "00", "0", "4", "12" the way they are read on a sheet. */
export const byJersey = (a: string, b: string) => Number(a) - Number(b) || b.length - a.length;

/** The one address that signs in with a password, for the app store reviewers. */
export const isReviewEmail = (email: string, review = process.env.EXPO_PUBLIC_REVIEW_EMAIL) =>
  Boolean(review) && email.trim().toLowerCase() === review!.trim().toLowerCase();
