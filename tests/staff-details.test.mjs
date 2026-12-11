import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStoredDetails, validateDetails } from '../src/staff-details.ts';

const today = new Date(2024, 1, 29, 12);
const person = { firstName: 'आर्या', lastName: 'Ng', phone: '+1 (202) 555-0147', dob: '29/02/2000' };

test('signup preserves international names and canonicalizes telephone formatting', () => {
  const { details, errors } = validateDetails({ ...person, firstName: '  आर्या ', lastName: 'D’Arcy-Lê ' }, today);
  assert.deepEqual(errors, {});
  assert.deepEqual(details, { ...person, lastName: 'D’Arcy-Lê', phone: '+12025550147' });
  assert.equal(validateDetails({ ...person, phone: '020 7946 0000' }, today).details.phone, '02079460000');
});

test('birth date must exist on the calendar and may be today or any earlier year', () => {
  for (const dob of ['29/02/2024', '29/02/2000', '01/01/0001', '31/12/1800']) {
    assert.equal(validateDetails({ ...person, dob }, today).errors.dob, undefined, dob);
  }
  for (const dob of ['01/03/2024', '29/02/1900', '29/02/2023', '31/04/2000', '00/00/0000', '01/01/0000', '2/3/2000', '2000-02-29']) {
    assert.ok(validateDetails({ ...person, dob }, today).errors.dob, dob);
  }
});

test('each missing field gets an error; names and phone inputs have bounds', () => {
  const empty = { firstName: '  ', lastName: '', phone: '', dob: '' };
  assert.deepEqual(Object.keys(validateDetails(empty, today).errors).sort(), Object.keys(empty).sort());
  for (const firstName of ['a'.repeat(101), 'a\nb', 'a\u202eb', '.', '123']) {
    assert.ok(validateDetails({ ...person, firstName }, today).errors.firstName);
  }
  for (const phone of ['123', '++91 1234567', '+01234567', '202()-555-0147', '202) 555-0147',
    '202---555-0147', '202-555-0147 ext. 1', '1'.repeat(16), '202\n5550147']) {
    assert.ok(validateDetails({ ...person, phone }, today).errors.phone);
  }
});

test('stored details are narrowed to the four valid fields before display', () => {
  assert.deepEqual(parseStoredDetails({ ...person, roleId: 99 }), { ...person, phone: '+12025550147' });
  for (const stored of [null, [], {}, { ...person, phone: 1 }, { ...person, dob: '31/02/2000' }]) {
    assert.equal(parseStoredDetails(stored), null);
  }
});
