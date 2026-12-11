export type StaffDetails = {
  firstName: string;
  lastName: string;
  phone: string;
  dob: string;
};

function validName(name: string) {
  return name.length <= 100 && /\p{L}/u.test(name) &&
    !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(name);
}

function validBirthDate(value: string, today: Date) {
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!parts) return false;
  const day = Number(parts[1]);
  const month = Number(parts[2]);
  const year = Number(parts[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;

  // Round-trip a calendar date in UTC so local time-zone transitions cannot change it.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCDate() !== day) return false;
  return date.getTime() <= Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
}

export function validateDetails(input: StaffDetails, today = new Date()) {
  const phone = input.phone.trim();
  const details: StaffDetails = {
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    phone: phone.replace(/[ ()-]/g, ''),
    dob: input.dob.trim(),
  };
  const errors: Partial<Record<keyof StaffDetails, string>> = {};
  if (!validName(details.firstName)) errors.firstName = 'Enter a first name of up to 100 characters.';
  if (!validName(details.lastName)) errors.lastName = 'Enter a last name of up to 100 characters.';
  // Validate grouping before stripping it. Keep national leading zeros and international prefixes.
  const grouped = phone.replace(/\(\d+\)/g, '0');
  if (phone.length > 40 || !/^\+?\d+(?:[ -]\d+)*$/.test(grouped) ||
      !/^(?:\+[1-9]\d{5,14}|\d{6,15})$/.test(details.phone)) {
    errors.phone = 'Enter a phone number with 6 to 15 digits.';
  }
  if (!validBirthDate(details.dob, today)) errors.dob = 'Enter a valid date of birth in DD/MM/YYYY, today or earlier.';
  return { details, errors };
}

export function parseStoredDetails(value: unknown): StaffDetails | null {
  if (!value || typeof value !== 'object' ||
      !('firstName' in value) || typeof value.firstName !== 'string' ||
      !('lastName' in value) || typeof value.lastName !== 'string' ||
      !('phone' in value) || typeof value.phone !== 'string' ||
      !('dob' in value) || typeof value.dob !== 'string') return null;

  const { firstName, lastName, phone, dob } = value;
  const result = validateDetails({ firstName, lastName, phone, dob });
  return Object.keys(result.errors).length === 0 ? result.details : null;
}
