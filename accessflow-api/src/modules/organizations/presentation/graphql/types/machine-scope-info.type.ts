import { Field, ObjectType } from '@nestjs/graphql';
import {
  MACHINE_SCOPE_DESCRIPTIONS,
  MachineScope,
} from '@/shared/domain/machine-scope';
import { PERMISSIONS_REQUIRED_BY_SCOPE } from '@/modules/organizations/policies/privilege-escalation';

@ObjectType('MachineScopeInfo')
export class MachineScopeInfoType {
  @Field({ description: 'O identificador, o mesmo de `scopes` ao criar.' })
  scope!: string;

  @Field()
  description!: string;

  @Field(() => [String], {
    description:
      'Permissões que quem cria a integração precisa ter para concedê-lo (anti-escalada).',
  })
  requiredPermissions!: string[];

  static from(scope: MachineScope): MachineScopeInfoType {
    const type = new MachineScopeInfoType();
    type.scope = scope;
    type.description = MACHINE_SCOPE_DESCRIPTIONS[scope];
    type.requiredPermissions = [...PERMISSIONS_REQUIRED_BY_SCOPE[scope]];
    return type;
  }
}
