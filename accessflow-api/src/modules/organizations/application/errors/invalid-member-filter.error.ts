import { DomainError } from '@/shared/domain/errors/domain.error';

/** Filtro de papel ou busca da lista de membros fora do formato: 400. */
export class InvalidMemberFilterError extends DomainError {
  readonly code = 'INVALID_MEMBER_FILTER';
}
