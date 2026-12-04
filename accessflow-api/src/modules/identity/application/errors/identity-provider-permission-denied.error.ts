import { DomainError } from '@/shared/domain/errors/domain.error';

/**
 * A API não tem permissão para consultar o provedor de identidade
 * (configuração da role). A mensagem não traz o motivo, que vai para o log.
 */
export class IdentityProviderPermissionDeniedError extends DomainError {
  readonly code = 'IDENTITY_PROVIDER_PERMISSION_DENIED';

  constructor() {
    super('O serviço de identidade não está disponível agora.');
  }
}
