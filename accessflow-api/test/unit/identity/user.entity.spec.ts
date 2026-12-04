import { describe, expect, it } from 'vitest';
import { InvalidEmailError } from '@/shared/domain/errors/invalid-email.error';
import { makeUser } from '@test/factory/identity/make-user';

describe('User.changeEmail', () => {
  it('troca e normaliza o e-mail, atualiza updatedAt e devolve true', () => {
    const user = makeUser({ email: 'ana@example.com' });
    const now = new Date('2026-05-01');

    expect(user.changeEmail('  Nova@Example.com ', now)).toBe(true);
    expect(user.email).toBe('nova@example.com');
    expect(user.updatedAt).toEqual(now);
  });

  it('o mesmo e-mail (mesmo com outra caixa) não muda nada', () => {
    const user = makeUser({ email: 'ana@example.com' });
    const before = user.updatedAt;

    expect(user.changeEmail('ANA@example.com')).toBe(false);
    expect(user.updatedAt).toEqual(before);
  });

  it('recusa e-mail inválido sem alterar o atual', () => {
    const user = makeUser({ email: 'ana@example.com' });

    expect(() => user.changeEmail('sem-arroba')).toThrow(InvalidEmailError);
    expect(user.email).toBe('ana@example.com');
  });
});
