import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { validate } from 'class-validator';
import { CreateCustomerStatusDto, UpdateCustomerStatusDto } from './customer.dto.js';
import { CustomersService } from './customers.service.js';

describe('Customer status color DTO validation', () => {
  it('accepts custom six-digit hex colors and existing named colors', async () => {
    const customColor = Object.assign(new CreateCustomerStatusDto(), {
      name: 'Theo dõi',
      color: '#A1b2C3',
    });
    const namedColor = Object.assign(new UpdateCustomerStatusDto(), { color: 'green' });

    await expect(validate(customColor)).resolves.toEqual([]);
    await expect(validate(namedColor)).resolves.toEqual([]);
  });

  it('rejects malformed custom colors', async () => {
    const invalidColor = Object.assign(new UpdateCustomerStatusDto(), { color: '#12GG89' });

    await expect(validate(invalidColor)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ property: 'color' })]),
    );
  });
});

describe('CustomersService customer status catalog', () => {
  const admin = { id: 'admin-id', type: 'STAFF' as const };
  let prisma: any;
  let tx: any;
  let access: any;
  let service: CustomersService;

  beforeEach(() => {
    tx = {
      customerStatusDefinition: {
        findMany: jest.fn(async () => []),
        findUnique: jest.fn(async () => null),
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: any) => data),
        update: jest.fn(async ({ where, data }: any) => ({ code: where.code, ...data })),
        delete: jest.fn(async ({ where }: any) => ({ code: where.code })),
      },
      customer: {
        count: jest.fn(async () => 0),
        groupBy: jest.fn(async () => []),
        update: jest.fn(async ({ data }: any) => data),
      },
      customerStatusHistory: {
        count: jest.fn(async () => 0),
        groupBy: jest.fn(async () => []),
        create: jest.fn(async ({ data }: any) => data),
      },
    };
    prisma = {
      userRoleGrant: { findFirst: jest.fn(async () => ({ id: 'admin-grant' })) },
      customerStatusDefinition: { findMany: jest.fn(async () => []) },
      customer: { groupBy: jest.fn(async () => []) },
      customerStatusHistory: { groupBy: jest.fn(async () => []) },
      $transaction: jest.fn(async (operation: any) => (
        typeof operation === 'function' ? operation(tx) : Promise.all(operation)
      )),
    };
    access = { assertPermission: jest.fn(async () => undefined) };
    service = new CustomersService(prisma, access, { write: jest.fn(async () => undefined) } as any, {} as any);
  });

  it('combines current customer and history usage for catalog rows', async () => {
    prisma.customerStatusDefinition.findMany.mockResolvedValue([
      { code: 'NEW', name: 'Mới', sortOrder: 0, isActive: true, isSystem: false },
    ]);
    prisma.customer.groupBy.mockResolvedValue([{ status: 'NEW', _count: { _all: 2 } }]);
    prisma.customerStatusHistory.groupBy
      .mockResolvedValueOnce([{ fromStatus: 'NEW', _count: { _all: 3 } }])
      .mockResolvedValueOnce([{ toStatus: 'NEW', _count: { _all: 4 } }]);

    await expect(service.listCustomerStatuses(admin)).resolves.toEqual([
      expect.objectContaining({ code: 'NEW', customerCount: 2, historyCount: 7, usageCount: 9 }),
    ]);
  });

  it('uses the ASSIGNED status when a customer is assigned', async () => {
    tx.customerStatusDefinition.findUnique.mockResolvedValue({
      code: 'ASSIGNED',
      name: 'Phân công',
      isActive: true,
    });

    await (service as any).setAssignedCustomerStatus(
      tx,
      admin,
      { id: 'customer-id', branchId: 'branch-id', status: 'NEW' },
    );

    expect(tx.customer.update).toHaveBeenCalledWith({
      where: { id: 'customer-id' },
      data: { status: 'ASSIGNED' },
    });
    expect(tx.customerStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerId: 'customer-id',
        fromStatus: 'NEW',
        toStatus: 'ASSIGNED',
      }),
    });
  });

  it('blocks catalog management for accounts without a global ADMIN or OPERATOR role', async () => {
    prisma.userRoleGrant.findFirst.mockResolvedValue(null);

    await expect(service.createCustomerStatus(admin, { name: 'Đã nhắc lại' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.userRoleGrant.findFirst).toHaveBeenCalledWith({
      where: {
        userId: admin.id,
        branchId: null,
        role: { key: { in: ['ADMIN', 'OPERATOR'] } },
        user: { status: 'ACTIVE', deletedAt: null },
      },
      select: { id: true },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('allows the global OPERATOR role to manage the catalog', async () => {
    prisma.userRoleGrant.findFirst.mockResolvedValue({ id: 'operator-grant' });

    await expect(service.createCustomerStatus(admin, { name: 'Đã nhắc lại' }))
      .resolves.toEqual(expect.objectContaining({ code: 'DA_NHAC_LAI', name: 'Đã nhắc lại' }));
  });

  it('does not allow hiding the system conversion status', async () => {
    await expect(service.updateCustomerStatus(admin, 'CONVERTED', { isActive: false }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow renaming the system assigned status', async () => {
    await expect(service.updateCustomerStatus(admin, 'ASSIGNED', { name: 'Khác' }))
      .rejects.toMatchObject({ response: { code: 'CUSTOMER_STATUS_REQUIRED' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('appends a status to the workflow when it is re-enabled', async () => {
    tx.customerStatusDefinition.findUnique.mockResolvedValue({
      code: 'FOLLOW_UP',
      name: 'Cần theo dõi',
      color: 'gray',
      sortOrder: 2,
      isActive: false,
      isSystem: false,
    });
    tx.customerStatusDefinition.findFirst.mockResolvedValue({ sortOrder: 7 });

    await service.updateCustomerStatus(admin, 'FOLLOW_UP', { isActive: true });

    expect(tx.customerStatusDefinition.update).toHaveBeenCalledWith({
      where: { code: 'FOLLOW_UP' },
      data: { isActive: true, sortOrder: 8 },
    });
  });

  it('prevents deleting a status referenced by a current customer', async () => {
    tx.customerStatusDefinition.findUnique.mockResolvedValue({
      code: 'FOLLOW_UP',
      name: 'Cần theo dõi',
      isActive: true,
      isSystem: false,
    });
    tx.customer.count.mockResolvedValue(1);

    await expect(service.deleteCustomerStatus(admin, 'FOLLOW_UP'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.customerStatusDefinition.delete).not.toHaveBeenCalled();
  });
});
