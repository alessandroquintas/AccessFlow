import { Logger } from '@nestjs/common';
import {
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import {
  IdentityProfile,
  IdentityProfilePort,
} from '../../application/ports/identity-profile.port';
import { InvalidAccessTokenError } from '../../application/errors/invalid-access-token.error';
import { IdentityUserNotFoundError } from '../../application/errors/identity-user-not-found.error';
import { IdentityProviderThrottledError } from '../../application/errors/identity-provider-throttled.error';
import { IdentityProviderPermissionDeniedError } from '../../application/errors/identity-provider-permission-denied.error';

export type CognitoProfileClient = Pick<CognitoIdentityProviderClient, 'send'>;

/**
 * Perfil do usuário pelo AdminGetUser, com as credenciais da própria API (a
 * task role em produção; o perfil da AWS em desenvolvimento). O token do
 * usuário só informa quem é: o `username` dele, que o verificador já validou.
 *
 * Permissão IAM, no ARN do pool: cognito-idp:AdminGetUser.
 */
export class CognitoIdentityProfileProvider extends IdentityProfilePort {
  private readonly logger = new Logger(CognitoIdentityProfileProvider.name);

  constructor(
    private readonly client: CognitoProfileClient,
    private readonly userPoolId: string,
  ) {
    super();
  }

  static fromUserPoolId(userPoolId: string): CognitoIdentityProfileProvider {
    const region = userPoolId.split('_')[0];

    return new CognitoIdentityProfileProvider(
      new CognitoIdentityProviderClient({
        region,
        requestHandler: { connectionTimeout: 3_000, requestTimeout: 10_000 },
      }),
      userPoolId,
    );
  }

  async getProfile(accessToken: string): Promise<IdentityProfile> {
    const username = usernameFrom(accessToken);

    try {
      const output = await this.client.send(
        new AdminGetUserCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        }),
      );
      const attribute = (name: string) =>
        output.UserAttributes?.find((attr) => attr.Name === name)?.Value;

      const sub = attribute('sub');
      const email = attribute('email');

      if (!sub || !email)
        throw new Error('Cognito AdminGetUser não retornou sub ou email.');

      return {
        sub,
        email,
        emailVerified: attribute('email_verified') === 'true',
      };
    } catch (error) {
      throw this.translate(error);
    }
  }

  /** Só o nome da exceção vai para o log: nunca o usuário, o e-mail ou o token. */
  private translate(error: unknown): unknown {
    const name = error instanceof Error ? error.name : undefined;

    switch (name) {
      case 'UserNotFoundException':
        this.logger.warn('AdminGetUser: usuário não encontrado no pool.');
        return new IdentityUserNotFoundError();
      case 'TooManyRequestsException':
      case 'ThrottlingException':
        this.logger.warn(`AdminGetUser limitado pelo Cognito (${name}).`);
        return new IdentityProviderThrottledError();
      case 'NotAuthorizedException':
      case 'AccessDeniedException':
        this.logger.error(
          `AdminGetUser sem permissão (${name}): confira a task role.`,
        );
        return new IdentityProviderPermissionDeniedError();
      default:
        return error;
    }
  }
}

/**
 * O claim `username` do access token. O token já passou pelo
 * CognitoTokenVerifier (assinatura, emissor, client e validade); aqui só se
 * lê o payload, sem verificar de novo.
 */
function usernameFrom(accessToken: string): string {
  try {
    const payload = JSON.parse(
      Buffer.from(accessToken.split('.')[1] ?? '', 'base64url').toString(
        'utf8',
      ),
    ) as { username?: unknown };

    if (typeof payload.username === 'string' && payload.username.trim()) {
      return payload.username;
    }
  } catch {
    // cai no erro abaixo
  }
  throw new InvalidAccessTokenError();
}
