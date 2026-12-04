import { describe, expect, it } from 'vitest';
import { GetMyLimitsUseCase } from '@/modules/organizations/application/use-cases/get-my-limits.use-case';
import { Membership } from '@/modules/organizations/domain/entities/membership.entity';
import { RoleSystemKey } from '@/modules/organizations/domain/entities/role.entity';
import { InMemoryMembershipRepository } from '@test/in-memory/organizations/in-memory-membership-repository';
import { InMemoryRoleRepository } from '@test/in-memory/organizations/in-memory-role-repository';
import { FakeUserDirectory } from '@test/fakes/organizations/fake-user-directory';

const ANA = { sub: 'sub-ana', id: '11111111-1111-4111-8111-111111111111' };

describe('GetMyLimitsUseCase', () => {
  it('devolve os tetos e quantas organizações o usuário já tem como dono', async () => {
    const roles = new InMemoryRoleRepository();
    const memberships = new InMemoryMembershipRepository(roles);
    const users = new FakeUserDirectory();
    users.register(ANA.sub, ANA.id);
    for (const [org, key] of [
      ['org-1', RoleSystemKey.OWNER],
      ['org-2', RoleSystemKey.OWNER],
      ['org-3', RoleSystemKey.MEMBER],
    ] as const) {
      roles.seedDefaults(org);
      memberships.items.push(
        Membership.create({
          organizationId: org,
          userId: ANA.id,
          roleId: roles.systemRole(org, key).id,
        }),
      );
    }

    const limits = await new GetMyLimitsUseCase(memberships, users).execute(
      ANA.sub,
    );

    expect(limits).toEqual({
      ownedOrganizations: 2,
      maxOwnedOrganizations: 3,
      maxCustomRoles: 50,
      maxCustomPermissions: 100,
      maxLiveIntegrations: 5,
      maxPendingInvitations: 50,
    });
  });
});
