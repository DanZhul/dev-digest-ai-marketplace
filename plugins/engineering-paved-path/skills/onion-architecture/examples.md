# Onion Architecture — examples

Before/after pairs for the rules in [SKILL.md](SKILL.md), from an imaginary shop
with the modules `orders`, `customers` and `reports`. File names follow the
layout in SKILL.md; map them to your project.

## 1. A query in a route → service + port

```ts
// BEFORE — modules/reports/routes.ts
import { eq } from 'drizzle-orm';
import * as t from '../../db/schema.js';

app.get('/overview', async (req) => {
  const { tenantId } = await getContext(req);
  const orders = await container.db.select().from(t.orders).where(eq(t.orders.tenantId, tenantId));
  return { tenantId, currency: container.config.currency, orders: orders.map((o) => ({ /* … */ })) };
});
```

```ts
// AFTER — modules/reports/ports.ts: the consumer declares what it needs
export interface OrderLister {
  list(tenantId: string): Promise<Order[]>;
}

// modules/reports/service.ts: the use case, no HTTP and no SQL
export class ReportService {
  constructor(private deps: { orders: OrderLister; currency: string }) {}

  async overview(tenantId: string): Promise<Overview> {
    const orders = await this.deps.orders.list(tenantId);
    return { tenantId, currency: this.deps.currency, orders: orders.map(/* … */) };
  }
}

// modules/reports/routes.ts: wire once, then context → one call
export default async function reportRoutes(app: FastifyInstance) {
  const service = new ReportService({
    orders: app.container.orderStore,
    currency: app.container.config.currency,
  });

  app.get('/overview', async (req) => {
    const { tenantId } = await getContext(req);
    return service.overview(tenantId);
  });
}
```

Two things to copy. The service receives `currency: string`, not the whole
config. And `reports` reads orders without importing the orders module: it
declares `OrderLister`, and the container hands it the orders repository, which
fits structurally.

## 2. The container in a service → a `deps` object of ports

```ts
// BEFORE — modules/orders/service.ts
import type { Container } from '../../platform/container.js';
import { OrderRepository } from './repository.js';

export class OrderService {
  private orders: OrderRepository;
  constructor(private container: Container) {
    this.orders = new OrderRepository(container.db);
  }
  async pay(orderId: string, amount: number) {
    const { receiptId } = await this.container.payments.charge(/* … */);
    await this.orders.updateReceipt(orderId, receiptId);
  }
}
```

```ts
// AFTER — modules/orders/ports.ts
export interface OrderStore {
  findByNumber(tenantId: string, number: string): Promise<Order | undefined>;
  insert(values: NewOrder): Promise<Order>;
  markPaid(orderId: string, receiptId: string): Promise<void>;
}
export type PaymentGateway = Pick<PaymentClient, 'charge'>;

// modules/orders/service.ts
export class OrderService {
  constructor(private deps: { orders: OrderStore; payments: PaymentGateway }) {}
  async pay(orderId: string, amount: number) {
    const { receiptId } = await this.deps.payments.charge(/* … */);
    await this.deps.orders.markPaid(orderId, receiptId);
  }
}

// modules/orders/routes.ts — the composition point
const service = new OrderService({
  orders: app.container.orderStore,
  payments: app.container.payments,
});
```

`PaymentClient` does not change. It satisfies `PaymentGateway` structurally; the
port describes the one method the service calls.

## 3. A row type in a "pure" helper → the mapper moves into the repository

```ts
// BEFORE — modules/orders/helpers.ts
import * as t from '../../db/schema.js';
export function toOrder(row: typeof t.orders.$inferSelect): Order { /* … */ }
```

```ts
// AFTER — modules/orders/repository.ts: rows stop here
function toOrder(row: typeof t.orders.$inferSelect): Order { /* … */ }

export class OrderRepository implements OrderStore {
  async list(tenantId: string): Promise<Order[]> {
    const rows = await this.db.select().from(t.orders).where(eq(t.orders.tenantId, tenantId));
    return rows.map(toOrder);
  }
}
```

## 4. A service unit test with in-memory ports

No database, no container, no module mocks, no reaching into private fields.

```ts
class InMemoryOrderStore implements OrderStore {
  rows: Order[] = [];
  async findByNumber(tenantId: string, number: string) {
    return this.rows.find((o) => o.tenantId === tenantId && o.number === number);
  }
  // …
}

const orders = new InMemoryOrderStore();
const service = new OrderService({
  orders,
  payments: { charge: async () => ({ receiptId: 'r-1' }) },
});

const first = await service.add('tenant-1', 'A-100');
const second = await service.add('tenant-1', 'A-100');
expect(first.created).toBe(true);
expect(second.created).toBe(false);
expect(orders.rows).toHaveLength(1);
```

An integration test against a real database covers the repository, and
in-process requests to the app cover the HTTP surface.

## 5. Using another module

```ts
// Constants and types: through the other module's public index.ts
import { ORDER_STATUSES } from '../orders/index.js';     // OK
import { ORDER_STATUSES } from '../orders/constants.js'; // violation
```

Behaviour or data goes through a port declared by the consumer and wired at the
root (example 1). A module's `index.ts` exports types and constants only, never
the service, the repository or the routes plugin.

## 6. A transaction: one repository method, named for the use case

```ts
// BAD — the port leaks the transaction; the service now knows the ORM
interface OrderStore {
  replaceLines(tx: Tx, orderId: string, lines: OrderLine[]): Promise<void>;
  updateTotal(tx: Tx, orderId: string, total: number): Promise<void>;
}

// GOOD — modules/orders/ports.ts
interface OrderStore {
  /** Replace the order's lines and total, atomically. */
  saveLines(orderId: string, lines: OrderLine[], total: number): Promise<void>;
}

// modules/orders/repository.ts
async saveLines(orderId: string, lines: OrderLine[], total: number): Promise<void> {
  await this.db.transaction(async (tx) => {
    await tx.delete(t.orderLines).where(eq(t.orderLines.orderId, orderId));
    if (lines.length > 0) await tx.insert(t.orderLines).values(/* … */);
    await tx.update(t.orders).set({ total }).where(eq(t.orders.id, orderId));
  });
}

// modules/orders/service.ts — fetch first, then one atomic write
const prices = await this.deps.catalog.prices(skus);
await this.deps.orders.saveLines(orderId, priced(lines, prices), totalOf(lines, prices));
```

The transaction never stays open across a network call.

## 7. An adapter that depends on a changeable secret, and a logger

Inject the resolver, not an instance captured at startup. The framework's logger
reaches a service the same way: as a small port.

```ts
// modules/orders/ports.ts
export type PaymentResolver = () => Promise<PaymentGateway>;
export interface Logger {
  warn(obj: object, msg: string): void;
}

// modules/orders/routes.ts
const service = new OrderService({
  orders: container.orderStore,
  payments: () => container.payments(),
  log: app.log,
});
```

## 8. A pure rule that needs the time

An import checker cannot see `Date.now()`; the grep in SKILL.md can.

```ts
// BAD — domain.ts
export function isOverdue(dueAt: Date): boolean {
  return Date.now() > dueAt.getTime();
}

// GOOD — domain.ts: time is an argument
export function isOverdue(dueAt: Date, now: number): boolean {
  return now > dueAt.getTime();
}

// service.ts reads the clock and passes it in
const overdue = isOverdue(order.dueAt, Date.now());
```
