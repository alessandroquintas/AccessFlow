import { Membership } from '../entities/membership.entity';
import { Role } from '../entities/role.entity';

export interface MembershipCursor {
  createdAt: Date;
  id: string;
}

export interface MembershipPage {
  items: Membership[];
  hasNextPage: boolean;
}

export abstract class MembershipRepository {
  abstract findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<Membership | null>;

  abstract listActiveByUser(userId: string): Promise<Membership[]>;

  /**
   * Memberships ativos da organização, ordenados por `createdAt` e `id`
   * ascendentes. Com `after`, começa logo depois dessa posição.
   * - `roleId`: só os que têm esse papel.
   * - `search`: texto já normalizado (sem espaços nas pontas, sem vazio) que
   *   aparece no nome ou no e-mail do usuário, sem diferenciar maiúsculas de
   *   minúsculas. Os curingas do LIKE valem como texto comum.
   * Os filtros se combinam (E) e a paginação continua valendo.
   */
  abstract listActiveByOrganization(
    organizationId: string,
    options: {
      first: number;
      after?: MembershipCursor;
      roleId?: string;
      search?: string;
    },
  ): Promise<MembershipPage>;

  abstract create(membership: Membership): Promise<void>;

  /**
   * Quantas organizações ativas o usuário tem como OWNER ativo. Trava o
   * usuário até o fim da transação em curso: duas criações dele ao mesmo
   * tempo contam uma depois da outra. Chamar dentro de uma transação.
   */
  abstract lockAndCountOwnedOrganizations(userId: string): Promise<number>;

  /** Como o anterior, sem travar: só para exibir o uso do limite. */
  abstract countOwnedOrganizations(userId: string): Promise<number>;

  /** Membros ativos de cada organização informada, numa consulta só. Sem linha: 0. */
  abstract countActiveByOrganizations(
    organizationIds: string[],
  ): Promise<Map<string, number>>;

  /** Quantos memberships ativos cada papel da organização tem, por id. */
  abstract countActiveByRole(
    organizationId: string,
  ): Promise<Map<string, number>>;

  /**
   * Troca o papel de um membership ativo para `role` em `now`. Mesma
   * invariante e mesma atomicidade de `remove`: se ele é o último OWNER e
   * `role` não é OWNER, lança LastOwnerError e nada muda. Se ele é OWNER ou
   * não, lê-se no banco, depois de travar a organização.
   */
  abstract changeRole(
    membership: Membership,
    role: Role,
    now: Date,
  ): Promise<void>;

  /**
   * Marca o membership como REMOVED em `now` (a linha nunca é apagada).
   * Invariante: toda organização mantém pelo menos um OWNER ativo, isto é,
   * um membership ativo cujo papel tem systemKey OWNER. Se o membership for
   * o último, lança LastOwnerError e nada muda. A checagem e a escrita são
   * atômicas, mesmo com remoções concorrentes na mesma organização.
   */
  abstract remove(membership: Membership, now: Date): Promise<void>;
}
