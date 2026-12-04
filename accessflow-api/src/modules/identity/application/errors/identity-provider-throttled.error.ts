import { DomainError } from '@/shared/domain/errors/domain.error';

/** O provedor de identidade limitou as chamadas. Tentar de novo resolve. */
export class IdentityProviderThrottledError extends DomainError {
  readonly code = 'IDENTITY_PROVIDER_THROTTLED';

  constructor() {
    super('O serviço de identidade está ocupado. Tente de novo em instantes.');
  }
}
