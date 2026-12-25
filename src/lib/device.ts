// Identifies this phone and the order of what it captures. localStorage is the
// SQLite-backed one installed by the Supabase client.
import * as Crypto from 'expo-crypto';
import './supabase';

export const newId = () => Crypto.randomUUID();

export function deviceId() {
  let id = localStorage.getItem('device-id');
  if (!id) {
    id = newId();
    localStorage.setItem('device-id', id);
  }
  return id;
}

export function nextSequence() {
  const next = Number(localStorage.getItem('device-seq') ?? 0) + 1;
  localStorage.setItem('device-seq', String(next));
  return next;
}
