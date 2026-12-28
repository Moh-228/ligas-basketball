import assert from 'node:assert/strict';
import { test } from 'node:test';
import { t } from '../src/i18n/es.ts';
import { errorMessage } from '../src/lib/errors.ts';
import { byJersey, isEmail, isJerseyNumber, isSlug, slugify } from '../src/lib/validation.ts';

test('slugs are built from Spanish names', () => {
  assert.equal(slugify('  Liga Peñón & Niños 3x3 '), 'liga-penon-ninos-3x3');
  assert.ok(isSlug(slugify('Liga del Norte')));
  assert.ok(!isSlug('ab'));
});

test('jersey numbers and emails', () => {
  for (const ok of ['0', '00', '7', '99']) assert.ok(isJerseyNumber(ok), ok);
  for (const bad of ['', '07', '100', 'a']) assert.ok(!isJerseyNumber(bad), bad);
  assert.ok(isEmail(' a@b.mx '));
  assert.ok(!isEmail('a@b'));
  assert.deepEqual(['12', '0', '00', '4'].sort(byJersey), ['00', '0', '4', '12']);
});

test('database errors become actionable Spanish messages', () => {
  const duplicate = (name: string) => ({ message: `duplicate key value violates unique constraint "${name}"` });
  assert.equal(errorMessage(duplicate('roster_entries_team_id_jersey_number_idx')), t.errors.numberTaken);
  assert.equal(errorMessage(duplicate('roster_entries_division_id_player_id_idx')), t.errors.alreadyInDivision);
  assert.equal(errorMessage(duplicate('organizations_slug_key')), t.errors.slugTaken);
  assert.equal(errorMessage(new TypeError('Network request failed')), t.errors.offline);
  assert.equal(errorMessage({ message: 'Error sending confirmation email' }), t.errors.emailNotSent);
  assert.equal(
    errorMessage({ message: 'violates foreign key constraint "divisions_organization_id_category_id_fkey"' }),
    t.errors.categoryInUse,
  );
  assert.equal(errorMessage({ message: 'Not allowed to read file under given URL.' }), t.pdf.failed);
  assert.equal(errorMessage('boom'), t.errors.generic);
});
