import { UseGuards } from '@nestjs/common';
import {
  Args,
  Context,
  ID,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import type { AuthenticatedIdentity } from '@/modules/identity/application/ports/token-verifier.port';
import { JwtAuthGuard } from '@/modules/identity/presentation/auth/guards/jwt-auth.guard';
import { CurrentIdentity } from '@/modules/identity/presentation/auth/decorators/current-identity.decorator';
import { ListOrganizationRolesUseCase } from '@/modules/organizations/application/use-cases/list-organization-roles.use-case';
import { GetMyPermissionsUseCase } from '@/modules/organizations/application/use-cases/get-my-permissions.use-case';
import { CreateRoleUseCase } from '@/modules/organizations/application/use-cases/create-role.use-case';
import { UpdateRoleUseCase } from '@/modules/organizations/application/use-cases/update-role.use-case';
import { DeleteRoleUseCase } from '@/modules/organizations/application/use-cases/delete-role.use-case';
import { AssignRoleUseCase } from '@/modules/organizations/application/use-cases/assign-role.use-case';
import { CountMembersByRoleUseCase } from '@/modules/organizations/application/use-cases/count-members-by-role.use-case';
import { GetPermissionCatalogUseCase } from '@/modules/organizations/application/use-cases/get-permission-catalog.use-case';
import {
  PERMISSION_CATALOG,
  PermissionCatalog,
} from '@/modules/organizations/policies/organization-permission';
import { CreateRoleInput } from '../inputs/create-role.input';
import { UpdateRoleInput } from '../inputs/update-role.input';
import { AssignRoleInput } from '../inputs/assign-role.input';
import { OrganizationRoleType } from '../types/organization-role.type';
import { PermissionDefinitionType } from '../types/permission-definition.type';
import { OrganizationMemberType } from '../types/organization-member.type';
import { CountOrganizationUsageUseCase } from '@/modules/organizations/application/use-cases/count-organization-usage.use-case';
import { PerRequestCache } from './per-request-cache';

@Resolver(() => OrganizationRoleType)
@UseGuards(JwtAuthGuard)
export class RolesResolver {
  private readonly memberCounts: PerRequestCache<Map<string, number>>;
  private readonly catalogs: PerRequestCache<PermissionCatalog>;
  private readonly pendingInvitations: PerRequestCache<Map<string, number>>;

  constructor(
    private readonly listOrganizationRolesUseCase: ListOrganizationRolesUseCase,
    private readonly getMyPermissionsUseCase: GetMyPermissionsUseCase,
    private readonly createRoleUseCase: CreateRoleUseCase,
    private readonly updateRoleUseCase: UpdateRoleUseCase,
    private readonly deleteRoleUseCase: DeleteRoleUseCase,
    private readonly assignRoleUseCase: AssignRoleUseCase,
    countMembersByRoleUseCase: CountMembersByRoleUseCase,
    getPermissionCatalogUseCase: GetPermissionCatalogUseCase,
    usage: CountOrganizationUsageUseCase,
  ) {
    this.pendingInvitations = new PerRequestCache((organizationId) =>
      usage.pendingInvitationsByRole(organizationId),
    );
    this.memberCounts = new PerRequestCache((organizationId) =>
      countMembersByRoleUseCase.execute(organizationId),
    );
    this.catalogs = new PerRequestCache((organizationId) =>
      getPermissionCatalogUseCase.execute(organizationId),
    );
  }

  @Query(() => [OrganizationRoleType], {
    description:
      'Papéis da organização, sem os apagados: os de sistema primeiro, depois por nome. Exige roles:read.',
  })
  async organizationRoles(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('organizationId', { type: () => ID }) organizationId: string,
  ): Promise<OrganizationRoleType[]> {
    const roles = await this.listOrganizationRolesUseCase.execute({
      cognitoSub: identity.sub,
      organizationId,
    });

    return roles.map(OrganizationRoleType.fromOrganizationRole);
  }

  @Query(() => [PermissionDefinitionType], {
    description: 'Catálogo das permissões que um papel pode ter.',
  })
  permissionCatalog(): PermissionDefinitionType[] {
    return PERMISSION_CATALOG.map(PermissionDefinitionType.from);
  }

  @Query(() => [String], {
    description:
      'Permissões efetivas do usuário autenticado na organização; o OWNER recebe o catálogo inteiro.',
  })
  myPermissions(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('organizationId', { type: () => ID }) organizationId: string,
  ): Promise<readonly string[]> {
    return this.getMyPermissionsUseCase.execute({
      cognitoSub: identity.sub,
      organizationId,
    });
  }

  @Mutation(() => OrganizationRoleType, {
    description: 'Cria um papel personalizado. Exige roles:manage.',
  })
  async createRole(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('organizationId', { type: () => ID }) organizationId: string,
    @Args('input') input: CreateRoleInput,
  ): Promise<OrganizationRoleType> {
    const role = await this.createRoleUseCase.execute({
      cognitoSub: identity.sub,
      organizationId,
      name: input.name,
      permissions: input.permissions,
    });

    return OrganizationRoleType.fromOrganizationRole(role);
  }

  @Mutation(() => OrganizationRoleType, {
    description:
      'Renomeia um papel ou troca as permissões dele. O OWNER não muda; o MEMBER só muda as permissões. Exige roles:manage.',
  })
  async updateRole(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('organizationId', { type: () => ID }) organizationId: string,
    @Args('input') input: UpdateRoleInput,
  ): Promise<OrganizationRoleType> {
    const role = await this.updateRoleUseCase.execute({
      cognitoSub: identity.sub,
      organizationId,
      roleId: input.roleId,
      name: input.name ?? undefined,
      permissions: input.permissions ?? undefined,
    });

    return OrganizationRoleType.fromOrganizationRole(role);
  }

  @Mutation(() => Boolean, {
    description:
      'Apaga um papel personalizado sem membros ativos nem convites pendentes. Exige roles:manage.',
  })
  async deleteRole(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('organizationId', { type: () => ID }) organizationId: string,
    @Args('roleId', { type: () => ID }) roleId: string,
  ): Promise<boolean> {
    await this.deleteRoleUseCase.execute({
      cognitoSub: identity.sub,
      organizationId,
      roleId,
    });

    return true;
  }

  @Mutation(() => OrganizationMemberType, {
    description:
      'Troca o papel de um membro. Só é possível atribuir e tirar papéis cujas permissões você tem. Exige roles:assign.',
  })
  async assignRole(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('organizationId', { type: () => ID }) organizationId: string,
    @Args('input') input: AssignRoleInput,
  ): Promise<OrganizationMemberType> {
    const member = await this.assignRoleUseCase.execute({
      cognitoSub: identity.sub,
      organizationId,
      userId: input.userId,
      roleId: input.roleId,
    });

    return OrganizationMemberType.from(member);
  }

  /**
   * Pronto quando o caso de uso já contou (organizationRoles, createRole,
   * updateRole); senão, uma consulta por organização e requisição,
   * compartilhada por todos os papéis dela (ex.: os viewerAssignedRole de
   * myOrganizations).
   */
  @ResolveField(() => Int, { description: 'Membros ativos com o papel.' })
  async memberCount(
    @Parent() role: OrganizationRoleType,
    @Context() context: object,
  ): Promise<number> {
    if (role.knownMemberCount !== undefined) return role.knownMemberCount;

    const counts = await this.memberCounts.get(context, role.organizationId);
    return counts.get(role.id) ?? 0;
  }

  /**
   * Só nas operações de papel, que já checaram roles:read ou roles:manage (o
   * mesmo sinal do memberCount já calculado). No papel do próprio viewer, em
   * organization e myOrganizations, é nulo: quem não administra papéis não
   * vê quantos convites estão pendentes.
   */
  @ResolveField(() => Int, {
    nullable: true,
    description:
      'Convites pendentes (expirados incluídos) com o papel. Nulo fora das operações de papel.',
  })
  async pendingInvitationCount(
    @Parent() role: OrganizationRoleType,
    @Context() context: object,
  ): Promise<number | null> {
    if (role.knownMemberCount === undefined) return null;

    const counts = await this.pendingInvitations.get(
      context,
      role.organizationId,
    );
    return counts.get(role.id) ?? 0;
  }

  /**
   * Os demais papéis têm as gravadas; só o OWNER depende do catálogo
   * efetivo, carregado uma vez por organização e requisição.
   */
  @ResolveField(() => [String], {
    description:
      'Permissões efetivas, na ordem do catálogo. O OWNER tem o catálogo inteiro.',
  })
  async permissions(
    @Parent() role: OrganizationRoleType,
    @Context() context: object,
  ): Promise<readonly string[]> {
    if (!role.source.isOwner()) return role.source.permissions;

    const catalog = await this.catalogs.get(context, role.organizationId);
    return role.source.effectivePermissions(catalog);
  }
}
