import { CustomPermission } from '../../domain/entities/custom-permission.entity';
import { IntegrationClient } from '../../domain/entities/integration-client.entity';
import { Organization } from '../../domain/entities/organization.entity';
import { Role } from '../../domain/entities/role.entity';
import { MembershipRepository } from '../../domain/repositories/membership.repository';
import { UserDirectoryPort } from '../ports/user-directory.port';
import { MAX_PENDING_INVITATIONS_PER_ORGANIZATION } from './invite-member.use-case';

export interface MyLimits {
  /** Organizações que o usuário tem como dono, e quantas pode ter. */
  ownedOrganizations: number;
  maxOwnedOrganizations: number;
  /** Tetos por organização, os mesmos que a API aplica ao criar. */
  maxCustomRoles: number;
  maxCustomPermissions: number;
  maxLiveIntegrations: number;
  maxPendingInvitations: number;
}

/** Os limites que o painel mostra, e quanto do de organizações o usuário já usou. */
export class GetMyLimitsUseCase {
  constructor(
    private readonly memberships: MembershipRepository,
    private readonly users: UserDirectoryPort,
  ) {}

  async execute(cognitoSub: string): Promise<MyLimits> {
    const userId = await this.users.getActiveUserId(cognitoSub);

    return {
      ownedOrganizations:
        await this.memberships.countOwnedOrganizations(userId),
      maxOwnedOrganizations: Organization.MAX_OWNED_PER_USER,
      maxCustomRoles: Role.MAX_CUSTOM_PER_ORGANIZATION,
      maxCustomPermissions: CustomPermission.MAX_PER_ORGANIZATION,
      maxLiveIntegrations: IntegrationClient.MAX_LIVE_PER_ORGANIZATION,
      maxPendingInvitations: MAX_PENDING_INVITATIONS_PER_ORGANIZATION,
    };
  }
}
