import { IntegrationClientRepository } from '../../domain/repositories/integration-client.repository';
import { InvitationRepository } from '../../domain/repositories/invitation.repository';
import { MembershipRepository } from '../../domain/repositories/membership.repository';
import { RoleRepository } from '../../domain/repositories/role.repository';

/**
 * Contagens que o painel mostra nos cartões da organização, de papéis e de
 * permissões. Cada método é uma consulta só, para várias organizações.
 * Nenhum checa acesso: quem chama decide quem pode ver o número (os
 * resolvers conferem a permissão de quem pede antes de expô-lo).
 */
export class CountOrganizationUsageUseCase {
  constructor(
    private readonly memberships: MembershipRepository,
    private readonly invitations: InvitationRepository,
    private readonly integrations: IntegrationClientRepository,
    private readonly roles: RoleRepository,
  ) {}

  membersByOrganization(ids: string[]): Promise<Map<string, number>> {
    return this.memberships.countActiveByOrganizations(ids);
  }

  pendingInvitationsByOrganization(
    ids: string[],
  ): Promise<Map<string, number>> {
    return this.invitations.countPendingByOrganizations(ids);
  }

  activeIntegrationsByOrganization(
    ids: string[],
  ): Promise<Map<string, number>> {
    return this.integrations.countActiveByOrganizations(ids);
  }

  pendingInvitationsByRole(
    organizationId: string,
  ): Promise<Map<string, number>> {
    return this.invitations.countPendingByRole(organizationId);
  }

  rolesGrantingByPermission(
    organizationId: string,
  ): Promise<Map<string, number>> {
    return this.roles.countGrantingByPermission(organizationId);
  }
}
