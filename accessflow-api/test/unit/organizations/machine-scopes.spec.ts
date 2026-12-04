import { describe, expect, it } from 'vitest';
import {
  MACHINE_SCOPE_DESCRIPTIONS,
  MachineScope,
} from '@/shared/domain/machine-scope';
import { PERMISSIONS_REQUIRED_BY_SCOPE } from '@/modules/organizations/policies/privilege-escalation';
import { MachineScopeInfoType } from '@/modules/organizations/presentation/graphql/types/machine-scope-info.type';

describe('catálogo de escopos de máquina', () => {
  it('todo escopo do catálogo tem descrição e permissões exigidas', () => {
    for (const scope of Object.values(MachineScope)) {
      expect(MACHINE_SCOPE_DESCRIPTIONS[scope]).toBeTruthy();
      expect(PERMISSIONS_REQUIRED_BY_SCOPE[scope].length).toBeGreaterThan(0);
    }
  });

  it('o tipo sai da fonte única, sem lista própria', () => {
    const info = MachineScopeInfoType.from(MachineScope.AUTHORIZE);

    expect(info).toMatchObject({
      scope: 'accessflow-api/authorize',
      description: 'Perguntar se um usuário pode executar uma ação',
      requiredPermissions: ['members:read', 'roles:read'],
    });
  });
});
