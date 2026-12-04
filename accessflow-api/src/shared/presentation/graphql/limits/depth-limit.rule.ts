import {
  FieldNode,
  FragmentDefinitionNode,
  Kind,
  OperationDefinitionNode,
  SelectionSetNode,
  ValidationContext,
} from 'graphql';
import { queryLimitError } from './query-limit.error';

/**
 * Regra de validação: nenhuma operação pode aninhar campos além de
 * `maxDepth`. Fragmentos são seguidos (com proteção contra ciclo, que a regra
 * NoFragmentCycles reporta por conta própria). Campos `__typename` e
 * metacampos não contam. Sem biblioteca.
 */
export function depthLimitRule(maxDepth: number) {
  return (context: ValidationContext) => {
    const fragments = new Map<string, FragmentDefinitionNode>();
    for (const definition of context.getDocument().definitions) {
      if (definition.kind === Kind.FRAGMENT_DEFINITION) {
        fragments.set(definition.name.value, definition);
      }
    }

    function depthOf(
      selectionSet: SelectionSetNode,
      visiting: Set<string>,
    ): number {
      let deepest = 0;
      for (const selection of selectionSet.selections) {
        let depth = 0;
        if (selection.kind === Kind.FIELD) {
          const field: FieldNode = selection;
          if (field.name.value.startsWith('__') && !field.selectionSet) {
            continue;
          }
          depth =
            1 +
            (field.selectionSet ? depthOf(field.selectionSet, visiting) : 0);
        } else if (selection.kind === Kind.INLINE_FRAGMENT) {
          depth = depthOf(selection.selectionSet, visiting);
        } else {
          const name = selection.name.value;
          const fragment = fragments.get(name);
          if (fragment && !visiting.has(name)) {
            visiting.add(name);
            depth = depthOf(fragment.selectionSet, visiting);
            visiting.delete(name);
          }
        }
        deepest = Math.max(deepest, depth);
      }
      return deepest;
    }

    return {
      OperationDefinition(operation: OperationDefinitionNode): void {
        const depth = depthOf(operation.selectionSet, new Set());
        if (depth > maxDepth) {
          context.reportError(
            queryLimitError(
              'QUERY_TOO_DEEP',
              `A consulta tem profundidade ${depth}; o máximo é ${maxDepth}.`,
              [operation],
            ),
          );
        }
      },
    };
  };
}
