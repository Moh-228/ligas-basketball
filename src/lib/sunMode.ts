// Whether the scoresheet is shown light, for the sun. Kept on this phone.
// localStorage is the SQLite-backed one installed by the Supabase client.
import './supabase';

const key = 'sheet-sun-mode';

export const storedSunMode = () => localStorage.getItem(key) === 'true';
export const saveSunMode = (on: boolean) => localStorage.setItem(key, String(on));
