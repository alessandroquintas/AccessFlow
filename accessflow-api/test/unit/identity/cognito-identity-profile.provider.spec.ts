import { describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { AdminGetUserCommand } from '@aws-sdk/client-cognito-identity-provider';
import { CognitoIdentityProfileProvider } from '@/modules/identity/infrastructure/cognito/cognito-identity-profile.provider';
import { InvalidAccessTokenError } from '@/modules/identity/application/errors/invalid-access-token.error';
import { IdentityUserNotFoundError } from '@/modules/identity/application/errors/identity-user-not-found.error';
import { IdentityProviderThrottledError } from '@/modules/identity/application/errors/identity-provider-throttled.error';
import { IdentityProviderPermissionDeniedError } from '@/modules/identity/application/errors/identity-provider-permission-denied.error';

const POOL = 'us-east-1_TestPool1';

function tokenWith(payload: object): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256' })}.${encode(payload)}.assinatura`;
}

function awsError(name: string): Error {
  const error = new Error(`detalhe interno de ${name}`);
  error.name = name;
  return error;
}

function setup(send: (command: AdminGetUserCommand) => Promise<unknown>) {
  const client = { send: vi.fn(send) };
  const sut = new CognitoIdentityProfileProvider(client as never, POOL);
  return { client, sut };
}

const USER = {
  UserAttributes: [
    { Name: 'sub', Value: 'sub-ana' },
    { Name: 'email', Value: 'ana@example.com' },
    { Name: 'email_verified', Value: 'true' },
  ],
};

describe('CognitoIdentityProfileProvider (AdminGetUser)', () => {
  it('chama AdminGetUser no pool, com o claim username do token', async () => {
    const { client, sut } = setup(async () => USER);

    const profile = await sut.getProfile(
      tokenWith({ sub: 'sub-ana', username: 'ana-username' }),
    );

    const command = client.send.mock.calls[0][0];
    expect(command).toBeInstanceOf(AdminGetUserCommand);
    expect(command.input).toEqual({
      UserPoolId: POOL,
      Username: 'ana-username',
    });
    expect(profile).toEqual({
      sub: 'sub-ana',
      email: 'ana@example.com',
      emailVerified: true,
    });
  });

  it('e-mail sem a marca email_verified=true não é verificado', async () => {
    const { sut } = setup(async () => ({
      UserAttributes: [
        { Name: 'sub', Value: 'sub-ana' },
        { Name: 'email', Value: 'ana@example.com' },
      ],
    }));

    expect(
      (await sut.getProfile(tokenWith({ username: 'u' }))).emailVerified,
    ).toBe(false);
  });

  it.each([
    ['sem payload', 'nao-e-jwt'],
    ['sem username', tokenWith({ sub: 'sub-ana' })],
    ['username vazio', tokenWith({ username: '  ' })],
    ['username não textual', tokenWith({ username: 42 })],
  ])(
    'token %s: INVALID_ACCESS_TOKEN, sem chamar o Cognito',
    async (_n, token) => {
      const { client, sut } = setup(async () => USER);

      await expect(sut.getProfile(token)).rejects.toBeInstanceOf(
        InvalidAccessTokenError,
      );
      expect(client.send).not.toHaveBeenCalled();
    },
  );

  it('resposta sem sub ou e-mail é erro inesperado', async () => {
    const { sut } = setup(async () => ({ UserAttributes: [] }));

    await expect(sut.getProfile(tokenWith({ username: 'u' }))).rejects.toThrow(
      /sub ou email/,
    );
  });

  describe('erros do Cognito viram erros de domínio', () => {
    it.each([
      ['UserNotFoundException', IdentityUserNotFoundError],
      ['TooManyRequestsException', IdentityProviderThrottledError],
      ['ThrottlingException', IdentityProviderThrottledError],
      ['AccessDeniedException', IdentityProviderPermissionDeniedError],
      ['NotAuthorizedException', IdentityProviderPermissionDeniedError],
    ])('%s', async (name, expected) => {
      vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      vi.spyOn(Logger.prototype, 'error').mockReturnValue();
      const { sut } = setup(async () => {
        throw awsError(name);
      });

      const error = await sut
        .getProfile(tokenWith({ username: 'u' }))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(expected);
      // O cliente não vê o detalhe interno do Cognito.
      expect((error as Error).message).not.toContain('detalhe interno');
    });

    it('o log traz só o nome da exceção, nunca token, usuário ou e-mail', async () => {
      const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
      const token = tokenWith({ username: 'ana-username' });
      const { sut } = setup(async () => {
        throw awsError('TooManyRequestsException');
      });

      await sut.getProfile(token).catch(() => undefined);

      const logged = JSON.stringify(warn.mock.calls);
      expect(logged).toContain('TooManyRequestsException');
      expect(logged).not.toContain(token);
      expect(logged).not.toContain('ana-username');
      expect(logged).not.toContain('detalhe interno');
    });

    it('erro desconhecido (rede, por exemplo) segue como está, para virar 500 mascarado', async () => {
      const { sut } = setup(async () => {
        throw new Error('ECONNRESET');
      });

      await expect(
        sut.getProfile(tokenWith({ username: 'u' })),
      ).rejects.toThrow('ECONNRESET');
    });
  });
});
