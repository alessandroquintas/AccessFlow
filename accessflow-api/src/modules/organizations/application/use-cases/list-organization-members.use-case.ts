import {
  MembershipCursor,
  MembershipRepository,
} from '../../domain/repositories/membership.repository';
import { RoleRepository } from '../../domain/repositories/role.repository';
import { OrganizationPermission } from '../../policies/organization-permission';
import { OrganizationMembersPage } from '../dto/organization-member';
import { InvalidMemberFilterError } from '../errors/invalid-member-filter.error';
import { isUuid } from '@/shared/domain/uuid';
import { UserDirectoryPort } from '../ports/user-directory.port';
import { OrganizationAccessService } from '../services/organization-access.service';
import { rolesById } from '../services/roles-by-id';

export interface ListOrganizationMembersInput {
  cognitoSub: string;
  organizationId: string;
  first: number;
  after?: MembershipCursor;
  /** Só os membros com este papel. */
  roleId?: string;
  /** Texto do nome ou do e-mail, sem diferenciar maiúsculas de minúsculas. */
  search?: string;
}

/** Teto da busca: nome e e-mail cabem com folga. */
export const MAX_MEMBER_SEARCH_LENGTH = 100;

export class ListOrganizationMembersUseCase {
  constructor(
    private readonly memberships: MembershipRepository,
    private readonly roles: RoleRepository,
    private readonly users: UserDirectoryPort,
    private readonly access: OrganizationAccessService,
  ) {}

  async execute(
    input: ListOrganizationMembersInput,
  ): Promise<OrganizationMembersPage> {
    const userId = await this.users.getActiveUserId(input.cognitoSub);

    await this.access.requirePermission(
      input.organizationId,
      userId,
      OrganizationPermission.MEMBERS_READ,
    );

    // Depois do acesso: filtro inválido não revela se a organização existe.
    const { roleId, search } = normalizeFilters(input);

    const page = await this.memberships.listActiveByOrganization(
      input.organizationId,
      { first: input.first, after: input.after, roleId, search },
    );

    const [profiles, roleById] = await Promise.all([
      this.users.getProfilesByIds(
        page.items.map((membership) => membership.userId),
      ),
      rolesById(
        this.roles,
        page.items.map((membership) => membership.roleId),
      ),
    ]);
    const byId = new Map(profiles.map((profile) => [profile.id, profile]));

    return {
      items: page.items.flatMap((membership) => {
        const profile = byId.get(membership.userId);
        const role = roleById.get(membership.roleId);
        return profile && role ? [{ membership, profile, role }] : [];
      }),
      hasNextPage: page.hasNextPage,
    };
  }
}

function normalizeFilters(input: ListOrganizationMembersInput): {
  roleId?: string;
  search?: string;
} {
  const roleId = input.roleId?.trim().toLowerCase();
  if (roleId !== undefined && !isUuid(roleId)) {
    throw new InvalidMemberFilterError('roleId deve ser um UUID.');
  }

  const search = input.search?.trim();
  if (search !== undefined && search.length > MAX_MEMBER_SEARCH_LENGTH) {
    throw new InvalidMemberFilterError(
      `A busca aceita até ${MAX_MEMBER_SEARCH_LENGTH} caracteres.`,
    );
  }

  return { roleId: roleId || undefined, search: search || undefined };
}
