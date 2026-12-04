import { DomainError } from '@/shared/domain/errors/domain.error';

/** O provedor de identidade não conhece o usuário do token (removido do pool). */
export class IdentityUserNotFoundError extends DomainError {
  readonly code = 'IDENTITY_USER_NOT_FOUND';

  constructor() {
    super('Usuário não encontrado no provedor de identidade.');
  }
}
