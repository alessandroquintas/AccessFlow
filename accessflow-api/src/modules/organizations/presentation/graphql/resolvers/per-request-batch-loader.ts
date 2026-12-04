interface Waiting<T> {
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

interface Batch<T> {
  cache: Map<string, Promise<T>>;
  waiting: Map<string, Waiting<T>>;
  scheduled: boolean;
}

/**
 * Junta num só `loadMany` as chaves pedidas pelos campos de uma mesma
 * resposta (uma por item da lista) e guarda o resultado pela requisição
 * GraphQL: o `memberCount` de dez organizações é uma consulta, não dez.
 * Como um DataLoader, sem a biblioteca. A chave externa é o contexto
 * GraphQL, novo a cada requisição; chave sem linha em `loadMany` vale `empty`.
 */
export class PerRequestBatchLoader<T> {
  private readonly byContext = new WeakMap<object, Batch<T>>();

  constructor(
    private readonly loadMany: (keys: string[]) => Promise<Map<string, T>>,
    private readonly empty: T,
  ) {}

  get(context: object, key: string): Promise<T> {
    let batch = this.byContext.get(context);
    if (!batch) {
      batch = { cache: new Map(), waiting: new Map(), scheduled: false };
      this.byContext.set(context, batch);
    }

    const cached = batch.cache.get(key);
    if (cached) return cached;

    const value = new Promise<T>((resolve, reject) => {
      batch.waiting.set(key, { resolve, reject });
    });
    batch.cache.set(key, value);

    if (!batch.scheduled) {
      batch.scheduled = true;
      // setImmediate, e não microtask: o Nest espera guards e interceptors
      // entre um item da lista e o seguinte; todos já pediram até aqui.
      setImmediate(() => void this.flush(batch));
    }
    return value;
  }

  private async flush(batch: Batch<T>): Promise<void> {
    const waiting = [...batch.waiting.entries()];
    batch.waiting.clear();
    batch.scheduled = false;

    try {
      const loaded = await this.loadMany(waiting.map(([key]) => key));
      for (const [key, { resolve }] of waiting) {
        resolve(loaded.get(key) ?? this.empty);
      }
    } catch (error) {
      for (const [, { reject }] of waiting) reject(error);
    }
  }
}
