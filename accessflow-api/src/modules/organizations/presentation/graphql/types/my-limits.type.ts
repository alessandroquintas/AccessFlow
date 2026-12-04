import { Field, Int, ObjectType } from '@nestjs/graphql';
import { MyLimits } from '@/modules/organizations/application/use-cases/get-my-limits.use-case';

@ObjectType('MyLimits')
export class MyLimitsType {
  @Field(() => Int, {
    description:
      'Organizações em que o usuário é OWNER ativo (de organizações ativas).',
  })
  ownedOrganizations!: number;

  @Field(() => Int, {
    description: 'Quantas organizações ele pode ter como dono.',
  })
  maxOwnedOrganizations!: number;

  @Field(() => Int, { description: 'Papéis personalizados por organização.' })
  maxCustomRoles!: number;

  @Field(() => Int, {
    description: 'Permissões personalizadas por organização.',
  })
  maxCustomPermissions!: number;

  @Field(() => Int, {
    description: 'Integrações ativas ou em criação por organização.',
  })
  maxLiveIntegrations!: number;

  @Field(() => Int, { description: 'Convites pendentes por organização.' })
  maxPendingInvitations!: number;

  static from(limits: MyLimits): MyLimitsType {
    return Object.assign(new MyLimitsType(), limits);
  }
}
