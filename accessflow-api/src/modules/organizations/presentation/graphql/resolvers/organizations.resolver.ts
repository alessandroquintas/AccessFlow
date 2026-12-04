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
import { ListMyOrganizationsUseCase } from '@/modules/organizations/application/use-cases/list-my-organizations.use-case';
import { GetOrganizationUseCase } from '@/modules/organizations/application/use-cases/get-organization.use-case';

import { CreateOrganizationInput } from '../inputs/create-organization.input';
import { OrganizationType } from '../types/organization.type';
import { CreateOrganizationUseCase } from '@/modules/organizations/application/use-cases/create-organization.use-case';
import { UpdateOrganizationUseCase } from '@/modules/organizations/application/use-cases/update-organization.use-case';
import { UpdateOrganizationInput } from '../inputs/update-organization.input';
import { CountOrganizationUsageUseCase } from '@/modules/organizations/application/use-cases/count-organization-usage.use-case';
import { GetMyLimitsUseCase } from '@/modules/organizations/application/use-cases/get-my-limits.use-case';
import { OrganizationPermission } from '@/modules/organizations/policies/organization-permission';
import { MyLimitsType } from '../types/my-limits.type';
import { PerRequestBatchLoader } from './per-request-batch-loader';

@Resolver(() => OrganizationType)
@UseGuards(JwtAuthGuard)
export class OrganizationsResolver {
  private readonly members: PerRequestBatchLoader<number>;
  private readonly pendingInvitations: PerRequestBatchLoader<number>;
  private readonly activeIntegrations: PerRequestBatchLoader<number>;

  constructor(
    private readonly createOrganizationUseCase: CreateOrganizationUseCase,
    private readonly listMyOrganizationsUseCase: ListMyOrganizationsUseCase,
    private readonly getOrganizationUseCase: GetOrganizationUseCase,
    private readonly updateOrganizationUseCase: UpdateOrganizationUseCase,
    private readonly getMyLimitsUseCase: GetMyLimitsUseCase,
    usage: CountOrganizationUsageUseCase,
  ) {
    this.members = new PerRequestBatchLoader(
      (ids) => usage.membersByOrganization(ids),
      0,
    );
    this.pendingInvitations = new PerRequestBatchLoader(
      (ids) => usage.pendingInvitationsByOrganization(ids),
      0,
    );
    this.activeIntegrations = new PerRequestBatchLoader(
      (ids) => usage.activeIntegrationsByOrganization(ids),
      0,
    );
  }

  @ResolveField(() => Int, {
    description:
      'Membros ativos da organização. Qualquer membro da organização vê o total.',
  })
  memberCount(
    @Parent() organization: OrganizationType,
    @Context() context: object,
  ): Promise<number> {
    return this.members.get(context, organization.id);
  }

  @ResolveField(() => Int, {
    nullable: true,
    description:
      'Convites pendentes (expirados incluídos). Nulo sem a permissão members:invite.',
  })
  async pendingInvitationCount(
    @Parent() organization: OrganizationType,
    @Context() context: object,
  ): Promise<number | null> {
    if (!viewerGrants(organization, OrganizationPermission.MEMBERS_INVITE)) {
      return null;
    }
    return this.pendingInvitations.get(context, organization.id);
  }

  @ResolveField(() => Int, {
    nullable: true,
    description:
      'Integrações ativas (as em criação não entram). Nulo sem a permissão integrations:read.',
  })
  async activeIntegrationCount(
    @Parent() organization: OrganizationType,
    @Context() context: object,
  ): Promise<number | null> {
    if (!viewerGrants(organization, OrganizationPermission.INTEGRATIONS_READ)) {
      return null;
    }
    return this.activeIntegrations.get(context, organization.id);
  }

  @Query(() => MyLimitsType, {
    description:
      'Os limites que o painel mostra e quanto do de organizações o usuário já usou.',
  })
  async myLimits(
    @CurrentIdentity() identity: AuthenticatedIdentity,
  ): Promise<MyLimitsType> {
    return MyLimitsType.from(
      await this.getMyLimitsUseCase.execute(identity.sub),
    );
  }

  @Mutation(() => OrganizationType, {
    description: 'Cria uma organização. O usuário autenticado se torna OWNER.',
  })
  async createOrganization(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('input') input: CreateOrganizationInput,
  ): Promise<OrganizationType> {
    const result = await this.createOrganizationUseCase.execute({
      cognitoSub: identity.sub,
      name: input.name,
      slug: input.slug,
    });
    return OrganizationType.from(result);
  }

  @Query(() => [OrganizationType], {
    description: 'Organizações das quais o usuário autenticado é membro ativo.',
  })
  async myOrganizations(
    @CurrentIdentity() identity: AuthenticatedIdentity,
  ): Promise<OrganizationType[]> {
    const results = await this.listMyOrganizationsUseCase.execute(identity.sub);
    return results.map(OrganizationType.from);
  }

  @Query(() => OrganizationType, {
    description: 'Uma organização da qual o usuário autenticado é membro.',
  })
  async organization(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('organizationId', { type: () => ID }) organizationId: string,
  ): Promise<OrganizationType> {
    const result = await this.getOrganizationUseCase.execute({
      cognitoSub: identity.sub,
      organizationId,
    });
    return OrganizationType.from(result);
  }

  @Mutation(() => OrganizationType, {
    description: 'Atualiza os dados da organização. ',
  })
  async updateOrganization(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Args('organizationId', { type: () => ID }) organizationId: string,
    @Args('input') input: UpdateOrganizationInput,
  ): Promise<OrganizationType> {
    const result = await this.updateOrganizationUseCase.execute({
      cognitoSub: identity.sub,
      organizationId,
      name: input.name,
    });

    return OrganizationType.from(result);
  }
}

/** O papel do viewer na organização concede a permissão (o OWNER tem todas). */
function viewerGrants(
  organization: OrganizationType,
  permission: OrganizationPermission,
): boolean {
  return organization.viewerAssignedRole.source.grants(permission);
}
