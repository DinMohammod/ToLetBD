import { describe, expect, it } from 'vitest';
import { maskPhone, normalizeBdPhone } from './phone.js';
import { passwordSchema, registerSchema } from './schemas/auth.js';

describe('normalizeBdPhone', () => {
  it.each([
    ['01712345678', '01712345678'],
    ['+8801712345678', '01712345678'],
    ['8801712345678', '01712345678'],
    ['017-1234 5678', '01712345678'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeBdPhone(input)).toBe(expected);
  });

  it.each(['01212345678', '0171234567', '1712345678', 'abc', '', '+44 7700 900123'])(
    'rejects %s',
    (input) => {
      expect(normalizeBdPhone(input)).toBeNull();
    },
  );
});

describe('maskPhone', () => {
  it('keeps only the prefix and last two digits', () => {
    expect(maskPhone('01712345678')).toBe('017******78');
  });
});

describe('schemas', () => {
  it('requires a letter and a number in passwords', () => {
    expect(passwordSchema.safeParse('abcdefgh').success).toBe(false);
    expect(passwordSchema.safeParse('abcd1234').success).toBe(true);
  });

  it('does not allow self-registration as admin', () => {
    const result = registerSchema.safeParse({
      name: 'Test',
      phone: '01712345678',
      password: 'abcd1234',
      accountType: 'admin',
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields', () => {
    const result = registerSchema.safeParse({
      name: 'Test',
      phone: '01712345678',
      password: 'abcd1234',
      roles: ['admin'],
    });
    expect(result.success).toBe(false);
  });
});
