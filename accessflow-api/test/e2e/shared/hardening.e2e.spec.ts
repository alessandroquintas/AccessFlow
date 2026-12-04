import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { Env } from '@/config/env.schema';
import { PANEL_QUERIES } from '@test/fixtures/panel-queries';
import { EnvService } from '@/config/env.service';
import { hardenApp } from '@/shared/presentation/http/harden-app';
import {
  GRAPHQL_MAX_COMPLEXITY,
  GRAPHQL_MAX_DEPTH,
} from '@/shared/presentation/graphql/limits/graphql-limits';

const ORG_ID = '0b1f3c1e-6f7a-4c53-9a53-1d8a4f0a9b11';

class FakeEnv extends EnvService {
  constructor(
    config: ConfigService<Env, true>,
    private readonly production: boolean,
  ) {
    super(config);
  }

  override isProduction(): boolean {
    return this.production;
  }
}

async function createApp(production: boolean): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(EnvService)
    .useFactory({
      factory: (config: ConfigService<Env, true>) =>
        new FakeEnv(config, production),
      inject: [ConfigService],
    })
    .compile();
  const app = moduleRef.createNestApplication();
  hardenApp(app, app.get(EnvService));
  await app.init();
  return app;
}

const graphql = (app: INestApplication, query: string) =>
  request(app.getHttpServer())
    .post('/graphql')
    .set('content-type', 'application/json')
    .send({ query });

/** Consulta válida, mas com `levels` níveis de aninhamento em organizationRoles. */
function nested(levels: number): string {
  return `{ me { ${'organizations { '.repeat(levels)}id ${'} '.repeat(levels)} } }`;
}

describe('Endurecimento (e2e)', () => {
  describe('produção', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await createApp(true);
    });
    afterAll(async () => {
      await app.close();
    });

    it('desliga a introspection', async () => {
      const res = await graphql(app, '{ __schema { queryType { name } } }');

      expect(res.body.data?.__schema).toBeUndefined();
      expect(res.body.errors?.[0].message).toMatch(/introspection/i);
    });

    it('não serve a página do Apollo a um navegador', async () => {
      const res = await request(app.getHttpServer())
        .get('/graphql')
        .set('accept', 'text/html');

      expect(res.text).not.toMatch(/<html|playground|sandbox/i);
    });

    it('não publica o Swagger', async () => {
      expect((await request(app.getHttpServer()).get('/docs')).status).toBe(
        404,
      );
      expect(
        (await request(app.getHttpServer()).get('/docs-json')).status,
      ).toBe(404);
    });

    it('envia os cabeçalhos do helmet, com CSP', async () => {
      const res = await request(app.getHttpServer()).get('/health');

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['strict-transport-security']).toBeDefined();
      expect(res.headers['content-security-policy']).toBeDefined();
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('não habilita CORS', async () => {
      const res = await request(app.getHttpServer())
        .get('/health')
        .set('origin', 'https://outro-site.example');

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('desenvolvimento', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await createApp(false);
    });
    afterAll(async () => {
      await app.close();
    });

    it('mantém a introspection', async () => {
      const res = await graphql(app, '{ __schema { queryType { name } } }');

      expect(res.body.data.__schema.queryType.name).toBe('Query');
    });

    it('mantém o Swagger em /docs, sem CSP que o bloqueie, com helmet', async () => {
      const res = await request(app.getHttpServer()).get('/docs');

      expect(res.status).toBe(200);
      expect(res.headers['content-security-policy']).toBeUndefined();
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });
  });

  describe('limites do GraphQL', () => {
    let app: INestApplication;
    beforeAll(async () => {
      app = await createApp(false);
    });
    afterAll(async () => {
      await app.close();
    });

    it('recusa profundidade acima do máximo, com code e reason', async () => {
      const res = await graphql(app, nested(GRAPHQL_MAX_DEPTH + 1));

      expect(res.body.errors[0].extensions).toEqual({
        code: 'BAD_REQUEST',
        reason: 'QUERY_TOO_DEEP',
      });
    });

    it('recusa complexidade acima do máximo, com code e reason', async () => {
      const fields = Array.from(
        { length: GRAPHQL_MAX_COMPLEXITY + 1 },
        (_, i) => `a${i}: __typename`,
      ).join(' ');
      const res = await graphql(app, `{ ${fields} }`);

      expect(res.body.errors[0].extensions).toEqual({
        code: 'BAD_REQUEST',
        reason: 'QUERY_TOO_COMPLEX',
      });
    });

    it('recusa várias listas paginadas de 50 na mesma requisição', async () => {
      // Hoje nenhum campo paginado fica dentro de outro; o equivalente de
      // "50 × 50" é pedir várias páginas de 50 membros de uma vez.
      const lists = Array.from(
        { length: 5 },
        (_, i) =>
          `m${i}: organizationMembers(organizationId: "${ORG_ID}", first: 50) { nodes { userId name email joinedAt assignedRole { id name systemKey } } pageInfo { hasNextPage endCursor } }`,
      ).join(' ');
      const res = await graphql(app, `{ ${lists} }`);

      expect(res.body.errors[0].extensions).toEqual({
        code: 'BAD_REQUEST',
        reason: 'QUERY_TOO_COMPLEX',
      });
    });

    it.each(Object.entries(PANEL_QUERIES))(
      'aceita a consulta do painel %s (a validação passa; o resolver pede token)',
      async (_name, query) => {
        const res = await request(app.getHttpServer())
          .post('/graphql')
          .set('content-type', 'application/json')
          .send({
            query,
            variables: { organizationId: ORG_ID, input: { name: 'Ana' } },
          });

        const reasons = (res.body.errors ?? []).map(
          (error: any) => error.extensions?.reason,
        );
        expect(reasons).not.toContain('QUERY_TOO_COMPLEX');
        expect(reasons).not.toContain('QUERY_TOO_DEEP');
      },
    );
  });
});
