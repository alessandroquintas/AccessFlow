/**
 * Cópia das consultas que o painel (accessflow-web) envia hoje, em
 * src/modules/*\/graphql. Serve para provar que os limites do GraphQL as
 * deixam passar; atualize aqui quando o painel ganhar consultas.
 */
export const PANEL_QUERIES = {
  Me: `query Me { me { id name email } }`,
  ProvisionMe: `mutation ProvisionMe($input: ProvisionMeInput!) { provisionMe(input: $input) { id name } }`,
  OrganizationMember: `
    query OrganizationMember($organizationId: ID!, $first: Int, $after: String) {
      organizationMembers(organizationId: $organizationId, first: $first, after: $after) {
        nodes { userId name email joinedAt assignedRole { id name systemKey } }
        pageInfo { hasNextPage endCursor }
      }
    }`,
} as const;
