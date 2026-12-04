import { Injectable } from '@nestjs/common';
import {
  Prisma,
  MembershipStatus as PrismaMembershipStatus,
  RoleSystemKey as PrismaRoleSystemKey,
  type Membership as PrismaMembership,
} from '@prisma/client';
import { TransactionManager } from '@/shared/application/ports/transaction-manager.port';
import { PrismaClientProvider } from '@/shared/infrastructure/database/prisma-client.provider';
import { Membership } from '@/modules/organizations/domain/entities/membership.entity';
import { Role } from '@/modules/organizations/domain/entities/role.entity';
import { LastOwnerError } from '@/modules/organizations/domain/errors/last-owner.error';
import {
  MembershipCursor,
  MembershipPage,
  MembershipRepository,
} from '@/modules/organizations/domain/repositories/membership.repository';
import { PrismaMembershipMapper } from './mappers/prisma-membership.mapper';

@Injectable()
export class PrismaMembershipRepository extends MembershipRepository {
  constructor(
    private readonly clients: PrismaClientProvider,
    private readonly transactions: TransactionManager,
  ) {
    super();
  }

  async findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<Membership | null> {
    const record = await this.clients.current().membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
    });
    return record ? PrismaMembershipMapper.toDomain(record) : null;
  }

  async listActiveByUser(userId: string): Promise<Membership[]> {
    const records = await this.clients.current().membership.findMany({
      where: {
        userId,
        status: PrismaMembershipStatus.ACTIVE,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });
    return records.map(PrismaMembershipMapper.toDomain);
  }

  async listActiveByOrganization(
    organizationId: string,
    {
      first,
      after,
      roleId,
      search,
    }: {
      first: number;
      after?: MembershipCursor;
      roleId?: string;
      search?: string;
    },
  ): Promise<MembershipPage> {
    // Comparação de linha, como no auditEvents, e não o OR de antes: o
    // cursor entra no Index Cond de (organization_id, created_at, id) e a
    // página começa direto nele.
    const cursor = after
      ? Prisma.sql`AND (m.created_at, m.id) > (${after.createdAt}::timestamptz, ${after.id}::uuid)`
      : Prisma.empty;
    const role = roleId
      ? Prisma.sql`AND m.role_id = ${roleId}::uuid`
      : Prisma.empty;
    // ILIKE sem diferenciar caixa; \, % e _ do texto buscado valem como texto.
    const pattern = search ? `%${escapeLike(search)}%` : undefined;
    const text = pattern
      ? Prisma.sql`AND (u.name ILIKE ${pattern} ESCAPE '\\' OR u.email ILIKE ${pattern} ESCAPE '\\')`
      : Prisma.empty;

    // Um item a mais indica se existe próxima página, sem precisar de count.
    const records = await this.clients.current().$queryRaw<PrismaMembership[]>`
      SELECT m.id,
             m.organization_id AS "organizationId",
             m.user_id AS "userId",
             m.role_id AS "roleId",
             m.status,
             m.created_at AS "createdAt",
             m.updated_at AS "updatedAt"
      FROM memberships m
      JOIN users u ON u.id = m.user_id
      WHERE m.organization_id = ${organizationId}::uuid
        AND m.status = ${PrismaMembershipStatus.ACTIVE}::"MembershipStatus"
        ${role}
        ${text}
        ${cursor}
      ORDER BY m.created_at, m.id
      LIMIT ${first + 1}`;

    return {
      items: records.slice(0, first).map(PrismaMembershipMapper.toDomain),
      hasNextPage: records.length > first,
    };
  }

  async create(membership: Membership): Promise<void> {
    await this.clients.current().membership.create({
      data: PrismaMembershipMapper.toPersistence(membership),
    });
  }

  async lockAndCountOwnedOrganizations(userId: string): Promise<number> {
    await this.clients.current()
      .$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    return this.countOwnedOrganizations(userId);
  }

  async countOwnedOrganizations(userId: string): Promise<number> {
    const [row] = await this.clients.current().$queryRaw<{ count: bigint }[]>`
      SELECT count(*) AS count
      FROM memberships m
      JOIN roles r ON r.id = m.role_id AND r.organization_id = m.organization_id
      JOIN organizations o ON o.id = m.organization_id
      WHERE m.user_id = ${userId}::uuid
        AND m.status = ${PrismaMembershipStatus.ACTIVE}::"MembershipStatus"
        AND r.system_key = 'OWNER'::"RoleSystemKey"
        AND o.status = 'ACTIVE'::"OrganizationStatus"`;
    return Number(row.count);
  }

  async countActiveByOrganizations(
    organizationIds: string[],
  ): Promise<Map<string, number>> {
    if (organizationIds.length === 0) return new Map();

    const groups = await this.clients.current().membership.groupBy({
      by: ['organizationId'],
      where: {
        organizationId: { in: organizationIds },
        status: PrismaMembershipStatus.ACTIVE,
      },
      _count: { _all: true },
    });
    return new Map(
      groups.map((group) => [group.organizationId, group._count._all]),
    );
  }

  async countActiveByRole(
    organizationId: string,
  ): Promise<Map<string, number>> {
    const groups = await this.clients.current().membership.groupBy({
      by: ['roleId'],
      where: { organizationId, status: PrismaMembershipStatus.ACTIVE },
      _count: { _all: true },
    });
    return new Map(groups.map((group) => [group.roleId, group._count._all]));
  }

  async changeRole(
    membership: Membership,
    role: Role,
    now: Date,
  ): Promise<void> {
    await this.transactions.run(async () => {
      const tx = this.clients.current();
      // Trava a organização, como o remove: trocas e remoções concorrentes
      // nela esperam aqui e só contam os OWNERs depois da anterior.
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${membership.organizationId}::uuid FOR UPDATE`;

      if (!role.isOwner()) await this.ensureNotLastOwner(membership);

      membership.changeRole(role.id, now);
      const { roleId, updatedAt } =
        PrismaMembershipMapper.toPersistence(membership);

      await tx.membership.update({
        where: { id: membership.id },
        data: { roleId, updatedAt },
      });
    });
  }

  async remove(membership: Membership, now: Date): Promise<void> {
    await this.transactions.run(async () => {
      const tx = this.clients.current();
      // Trava a organização: remoções concorrentes nela esperam aqui e só
      // contam os OWNERs depois que a anterior terminar.
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${membership.organizationId}::uuid FOR UPDATE`;

      await this.ensureNotLastOwner(membership);

      membership.remove(now);
      const { status, updatedAt } =
        PrismaMembershipMapper.toPersistence(membership);

      await tx.membership.update({
        where: { id: membership.id },
        data: { status, updatedAt },
      });
    });
  }

  /**
   * LastOwnerError se o membership for o último OWNER ativo da organização.
   * Lê o papel no banco, e não na entidade: chamar com a organização travada.
   */
  private async ensureNotLastOwner(membership: Membership): Promise<void> {
    const tx = this.clients.current();
    // OWNER é o membership ativo cujo papel tem systemKey OWNER.
    const owner = {
      organizationId: membership.organizationId,
      status: PrismaMembershipStatus.ACTIVE,
      role: { systemKey: PrismaRoleSystemKey.OWNER },
    };
    const isOwner =
      membership.isActive() &&
      (await tx.membership.count({
        where: { ...owner, id: membership.id },
      })) > 0;
    if (!isOwner) return;

    const otherOwners = await tx.membership.count({
      where: { ...owner, id: { not: membership.id } },
    });
    if (otherOwners === 0) throw new LastOwnerError();
  }
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
