import { User } from '../../domain/entities/user.entity';
import { UserAlreadyExistsError } from '../../domain/errors/user-already-exists.error';
import { UserInactiveError } from '../../domain/errors/user-inactive.error';
import { UserRepository } from '../../domain/repositories/user.repository';
import { EmailNotVerifiedError } from '../errors/email-not-verified.error';
import { InvalidAccessTokenError } from '../errors/invalid-access-token.error';
import { DomainError } from '@/shared/domain/errors/domain.error';
import { LoggerPort } from '@/shared/application/ports/logger.port';
import { IdentityProfilePort } from '../ports/identity-profile.port';

export interface ProvisionUserInput {
  cognitoSub: string;
  accessToken: string;
  name: string;
}

export class ProvisionUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly identityProfile: IdentityProfilePort,
    private readonly logger: LoggerPort,
  ) {}

  async execute(input: ProvisionUserInput): Promise<User> {
    const existing = await this.users.findByCognitoSub(input.cognitoSub);
    if (existing) {
      const user = this.ensureActive(existing);
      await this.syncEmail(user, input);
      return user;
    }

    const profile = await this.identityProfile.getProfile(input.accessToken);

    if (profile.sub !== input.cognitoSub) {
      throw new InvalidAccessTokenError();
    }

    if (!profile.emailVerified) {
      throw new EmailNotVerifiedError();
    }

    const user = User.create({
      cognitoSub: input.cognitoSub,
      name: input.name,
      email: profile.email,
    });

    try {
      await this.users.create(user);

      return user;
    } catch (error) {
      if (!(error instanceof UserAlreadyExistsError)) throw error;

      // Outra requisição criou o perfil entre a busca e o insert.
      const created = await this.users.findByCognitoSub(input.cognitoSub);
      if (!created) {
        throw error;
      }

      return this.ensureActive(created);
    }
  }

  /**
   * O e-mail é do provedor de identidade: se mudou desde o último
   * provisionamento, o perfil local o acompanha. Só vale e-mail verificado e
   * do mesmo `sub`. É por conveniência: se o provedor falhar, o perfil que já
   * existe volta como estava (a falha vai para o log, sem dados pessoais).
   */
  private async syncEmail(
    user: User,
    input: ProvisionUserInput,
  ): Promise<void> {
    try {
      const profile = await this.identityProfile.getProfile(input.accessToken);

      if (profile.sub !== input.cognitoSub || !profile.emailVerified) return;
      if (!user.changeEmail(profile.email)) return;

      await this.users.save(user);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      this.logger.warn(
        `Sincronia do e-mail ignorada: ${error.code} (usuário ${user.id}).`,
      );
    }
  }

  private ensureActive(user: User): User {
    if (!user.isActive()) {
      throw new UserInactiveError();
    }

    return user;
  }
}
