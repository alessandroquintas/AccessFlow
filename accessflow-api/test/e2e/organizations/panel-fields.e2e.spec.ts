import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '@/shared/infrastructure/database/prisma.service';
import { MembershipRepository } from '@/modules/organizations/domain/repositories/membership.repository';
import { InvitationRepository } from '@/modules/organizations/domain/repositories/invitation.repository';
import { FakeTokenVerifier } from '@test/fakes/identity/fake-token-verifier';
import { createTestApp } from '@test/e2e/setup/create-test-e2e-app';
import {
  seedMembership,
  seedOrganization,
} from '@test/factory/organizations/seed-organization';

let app: INestApplication;
let prisma: PrismaService;
let tokens: FakeTokenVerifier;

function graphql(
  query: string,
  variables: Record<string, unknown> = {},
  token?: string,
) {
  const req = request(app.getHttpServer())
    .post('/graphql')
    .set('Content-Type', 'application/json');
  if (token) req.set('Authorization', `Bearer ${token}`);
  return req.send({ query, variables });
}

async function createUser(sub: string) {
  tokens.register(`token-${sub}`, { sub });
  return prisma.user.create({
    data: { cognitoSub: sub, name: sub, email: `${sub}@example.com` },
  });
}

const ORG_COUNTS = `{ myOrganizations { slug memberCount pendingInvitationCount activeIntegrationCount } }`;

describe('Campos do painel (e2e)', () => {
  let ana: { id: string };
  let bruno: { id: string };
  let acme: Awaited<ReturnType<typeof seedOrganization>>;

  beforeAll(async () => {
    tokens = new FakeTokenVerifier();
    app = await createTestApp(tokens);
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    tokens.reset();
    vi.restoreAllMocks();
    await prisma.$executeRaw`TRUNCATE TABLE "invitations", "memberships", "organizations", "users", "integration_clients" CASCADE`;

    ana = await createUser('ana');
    bruno = await createUser('bruno');
    acme = await seedOrganization(prisma, {
      slug: 'acme',
      owner: ana.id,
      members: [{ userId: bruno.id }],
    });
    // Convites: dois pendentes (um expirado), um aceito. Integrações: uma
    // ativa, uma em criação e uma revogada.
    const invite = (
      email: string,
      status: 'PENDING' | 'ACCEPTED',
      roleId: string,
      expiresAt: Date,
    ) =>
      prisma.invitation.create({
        data: {
          organizationId: acme.id,
          email,
          roleId,
          status,
          invitedByUserId: ana.id,
          expiresAt,
        },
      });
    const future = new Date(Date.now() + 86_400_000);
    const past = new Date(Date.now() - 86_400_000);
    await invite('a@example.com', 'PENDING', acme.roleIds.MEMBER, future);
    await invite('b@example.com', 'PENDING', acme.roleIds.MEMBER, past);
    await invite('c@example.com', 'ACCEPTED', acme.roleIds.MEMBER, future);
    const integration = (
      name: string,
      status: 'ACTIVE' | 'PROVISIONING' | 'REVOKED',
      clientId: string | null,
    ) =>
      prisma.$executeRaw`INSERT INTO integration_clients (id, client_id, organization_id, name, scopes, status, revoked_at, created_at, updated_at)
        VALUES (gen_random_uuid(), ${clientId}, ${acme.id}::uuid, ${name}, ARRAY['accessflow-api/members.read'], ${status}::"IntegrationClientStatus",
                ${status === 'REVOKED' ? new Date() : null}, now(), now())`;
    await integration('ativa', 'ACTIVE', 'client-ativa');
    await integration('criando', 'PROVISIONING', null);
    await integration('revogada', 'REVOKED', 'client-revogada');
  });

  describe('Organization: memberCount, pendingInvitationCount, activeIntegrationCount', () => {
    it('OWNER vê as três contagens', async () => {
      const res = await graphql(ORG_COUNTS, {}, 'token-ana');

      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.myOrganizations).toEqual([
        {
          slug: 'acme',
          memberCount: 2,
          // Pendentes incluem o expirado; o aceito não entra.
          pendingInvitationCount: 2,
          // Só ativas: a em criação e a revogada ficam de fora.
          activeIntegrationCount: 1,
        },
      ]);
    });

    it('MEMBER vê o total de membros; as contagens administrativas vêm nulas', async () => {
      const res = await graphql(ORG_COUNTS, {}, 'token-bruno');

      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.myOrganizations).toEqual([
        {
          slug: 'acme',
          memberCount: 2,
          pendingInvitationCount: null,
          activeIntegrationCount: null,
        },
      ]);
    });

    it('papel personalizado com members:invite vê os convites, e só eles', async () => {
      const role = await prisma.role.create({
        data: {
          organizationId: acme.id,
          name: 'Recrutador',
          permissions: { create: [{ permissionKey: 'members:invite' }] },
        },
      });
      await prisma.membership.update({
        where: {
          organizationId_userId: { organizationId: acme.id, userId: bruno.id },
        },
        data: { roleId: role.id },
      });

      const res = await graphql(ORG_COUNTS, {}, 'token-bruno');

      expect(res.body.data.myOrganizations[0]).toMatchObject({
        pendingInvitationCount: 2,
        activeIntegrationCount: null,
      });
    });

    it('o cache vale por requisição: a segunda requisição vê o valor novo', async () => {
      const first = await graphql(ORG_COUNTS, {}, 'token-ana');
      expect(first.body.data.myOrganizations[0]).toMatchObject({
        memberCount: 2,
        pendingInvitationCount: 2,
      });

      // Entre as duas requisições, entra um membro e sai um convite.
      const carla = await createUser('carla');
      await seedMembership(prisma, {
        organizationId: acme.id,
        userId: carla.id,
      });
      await prisma.invitation.updateMany({
        where: { organizationId: acme.id, email: 'a@example.com' },
        data: { status: 'REVOKED' },
      });

      const second = await graphql(ORG_COUNTS, {}, 'token-ana');
      const third = await graphql(ORG_COUNTS, {}, 'token-ana');

      for (const res of [second, third]) {
        expect(res.body.data.myOrganizations[0]).toMatchObject({
          memberCount: 3,
          pendingInvitationCount: 1,
        });
      }
    });

    it('dentro de uma requisição, o mesmo dado é lido uma vez, mesmo pedido por dois campos', async () => {
      const members = vi.spyOn(
        app.get(MembershipRepository),
        'countActiveByOrganizations',
      );

      const res = await graphql(
        '{ a: myOrganizations { memberCount } b: myOrganizations { memberCount } }',
        {},
        'token-ana',
      );

      expect(res.body.data.a).toEqual([{ memberCount: 2 }]);
      expect(res.body.data.b).toEqual([{ memberCount: 2 }]);
      expect(members).toHaveBeenCalledTimes(1);
    });

    it('sem N+1: com várias organizações, cada contagem é uma consulta só', async () => {
      for (const slug of ['beta', 'gama', 'delta']) {
        const org = await seedOrganization(prisma, {
          slug,
          owner: ana.id,
        });
        await seedMembership(prisma, {
          organizationId: org.id,
          userId: bruno.id,
        });
      }
      const members = vi.spyOn(
        app.get(MembershipRepository),
        'countActiveByOrganizations',
      );
      const invitations = vi.spyOn(
        app.get(InvitationRepository),
        'countPendingByOrganizations',
      );

      const res = await graphql(ORG_COUNTS, {}, 'token-ana');

      expect(res.body.data.myOrganizations).toHaveLength(4);
      expect(members).toHaveBeenCalledTimes(1);
      expect(invitations).toHaveBeenCalledTimes(1);
      expect(members.mock.calls[0][0]).toHaveLength(4);
    });
  });

  describe('OrganizationRole.pendingInvitationCount', () => {
    const ROLES = `query($id: ID!) { organizationRoles(organizationId: $id) { name memberCount pendingInvitationCount } }`;

    it('conta os convites pendentes por papel nas operações de papel', async () => {
      const res = await graphql(ROLES, { id: acme.id }, 'token-ana');

      expect(res.body.errors).toBeUndefined();
      const byName = Object.fromEntries(
        res.body.data.organizationRoles.map((r: any) => [r.name, r]),
      );
      expect(byName.Member).toMatchObject({
        memberCount: 1,
        pendingInvitationCount: 2,
      });
      expect(byName.Owner).toMatchObject({
        memberCount: 1,
        pendingInvitationCount: 0,
      });
    });

    it('no papel do próprio viewer (organization) é nulo: não é operação de papel', async () => {
      const res = await graphql(
        `
          query ($id: ID!) {
            organization(organizationId: $id) {
              viewerAssignedRole {
                pendingInvitationCount
              }
            }
          }
        `,
        { id: acme.id },
        'token-bruno',
      );

      expect(
        res.body.data.organization.viewerAssignedRole.pendingInvitationCount,
      ).toBeNull();
    });
  });

  describe('OrganizationPermission.roleCount', () => {
    it('conta os papéis que concedem, sem o OWNER', async () => {
      await prisma.role.create({
        data: {
          organizationId: acme.id,
          name: 'Leitor',
          permissions: { create: [{ permissionKey: 'members:read' }] },
        },
      });
      const deleted = await prisma.role.create({
        data: {
          organizationId: acme.id,
          name: 'Antigo',
          deletedAt: new Date(),
          permissions: { create: [{ permissionKey: 'members:read' }] },
        },
      });
      expect(deleted.id).toBeTruthy();

      const res = await graphql(
        `
          query ($id: ID!) {
            organizationPermissions(organizationId: $id) {
              key
              roleCount
            }
          }
        `,
        { id: acme.id },
        'token-ana',
      );

      expect(res.body.errors).toBeUndefined();
      const counts = Object.fromEntries(
        res.body.data.organizationPermissions.map((p: any) => [
          p.key,
          p.roleCount,
        ]),
      );
      // Member (padrão) e Leitor; o apagado e o OWNER não entram.
      expect(counts['members:read']).toBe(2);
      expect(counts['roles:manage']).toBe(0);
    });
  });

  describe('myLimits', () => {
    it('devolve os tetos e o uso do limite de organizações', async () => {
      const res = await graphql(
        '{ myLimits { ownedOrganizations maxOwnedOrganizations maxCustomRoles maxCustomPermissions maxLiveIntegrations maxPendingInvitations } }',
        {},
        'token-ana',
      );

      expect(res.body.data.myLimits).toEqual({
        ownedOrganizations: 1,
        maxOwnedOrganizations: 3,
        maxCustomRoles: 50,
        maxCustomPermissions: 100,
        maxLiveIntegrations: 5,
        maxPendingInvitations: 50,
      });
    });

    it('quem é só MEMBER usou 0', async () => {
      const res = await graphql(
        '{ myLimits { ownedOrganizations } }',
        {},
        'token-bruno',
      );

      expect(res.body.data.myLimits.ownedOrganizations).toBe(0);
    });

    it('exige autenticação', async () => {
      const res = await graphql('{ myLimits { ownedOrganizations } }');

      expect(res.body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('machineScopes', () => {
    it('lista o catálogo com descrição e permissões exigidas', async () => {
      const res = await graphql(
        '{ machineScopes { scope description requiredPermissions } }',
        {},
        'token-bruno',
      );

      expect(res.body.data.machineScopes).toEqual([
        {
          scope: 'accessflow-api/members.read',
          description: 'Consultar se um usuário é membro',
          requiredPermissions: ['members:read'],
        },
        {
          scope: 'accessflow-api/authorize',
          description: 'Perguntar se um usuário pode executar uma ação',
          requiredPermissions: ['members:read', 'roles:read'],
        },
      ]);
    });

    it('exige autenticação', async () => {
      const res = await graphql('{ machineScopes { scope } }');

      expect(res.body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
    });
  });
});
