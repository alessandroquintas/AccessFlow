import { DomainError } from '@/shared/domain/errors/domain.error';

export class OrganizationLimitReachedError extends DomainError {
  readonly code = 'ORGANIZATION_LIMIT_REACHED';

  constructor() {
    super('Você atingiu o limite de organizações das quais é dono.');
  }
}
