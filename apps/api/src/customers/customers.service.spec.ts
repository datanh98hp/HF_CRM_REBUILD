import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import { TextDecoder } from 'node:util';
import { AccessScope, LoanContractStatus, LoanProductStatus, LoanRequestSource, LoanRequestStatus, Prisma } from '../generated/prisma/client.js';
import { CustomersService } from './customers.service.js';

describe('CustomersService contract approval', () => {
  const actor = { id: 'manager-id', type: 'STAFF' as const };
  const contract = {
    id: 'contract-id',
    customerId: 'customer-id',
    branchId: 'branch-id',
    contractNumber: 'CONTRACT-1',
    packageCode: null,
    packageName: 'Loan package',
    packageVersion: null,
    loanType: null,
    termMonths: null,
    status: LoanContractStatus.PENDING_REVIEW as LoanContractStatus,
    createdById: 'maker-id',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  let prisma: any;
  let access: any;
  let audit: any;
  let documentStorage: any;
  let tx: any;
  let customer: any;
  let service: CustomersService;

  beforeEach(() => {
    contract.status = LoanContractStatus.PENDING_REVIEW;
    contract.createdById = 'maker-id';
    customer = { id: contract.customerId, branchId: contract.branchId, createdById: 'owner-id', status: 'QUALIFIED', assignments: [] };
    tx = {
      loanProduct: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async ({ data }: any) => ({
          id: 'product-id',
          branchId: data.branchId ?? 'new-branch-id',
          branch: { id: 'new-branch-id', code: 'NEW', name: 'New Branch' },
          code: 'LP-1',
          name: data.name ?? 'Business loan',
          loanType: data.loanType ?? 'Gói hỗ trợ ngắn hạn',
          source: data.source ?? 'Internal',
          description: data.description ?? null,
          sourceUrl: data.sourceUrl ?? null,
          thumbnailUrl: data.thumbnailUrl ?? null,
          minTermMonths: data.minTermMonths ?? 1,
          maxTermMonths: data.maxTermMonths ?? 12,
          minAmount: null,
          maxAmount: null,
          annualInterestRate: new Prisma.Decimal(data.annualInterestRate ?? '8.4500'),
          status: 'ACTIVE',
          currentFormulaVersion: 1,
          createdById: actor.id,
          createdAt: new Date('2026-11-26T00:00:00.000Z'),
          updatedAt: new Date('2026-11-26T00:00:00.000Z'),
        })),
      },
      loanContractStatusHistory: { create: jest.fn(async () => undefined) },
      customerStatusDefinition: {
        findUnique: jest.fn(async ({ where }: any) => where.code === 'CONTACTED'
          ? { code: 'CONTACTED', isActive: true }
          : null),
      },
      loanContractDocument: {
        create: jest.fn(async ({ data }: any) => ({
          id: 'document-id',
          fileName: data.fileName,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          createdAt: new Date('2026-11-26T00:00:00.000Z'),
          uploadedBy: { displayName: 'Consultant', username: 'adviser' },
        })),
      },
      loanContractChangeHistory: { create: jest.fn(async () => undefined) },
      loanContract: {
        update: jest.fn(async ({ data }: any) => ({ ...contract, ...data, status: LoanContractStatus.APPROVED })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      customer: {
        findUnique: jest.fn(async () => customer),
        update: jest.fn(async ({ data }: any) => ({ ...customer, ...data })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      customerStatusHistory: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async () => undefined),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    prisma = {
      customer: {
        findUnique: jest.fn(async () => customer),
        findMany: jest.fn(async () => []),
      },
      userRoleGrant: {
        findFirst: jest.fn(async () => ({ id: 'admin-grant-id' })),
      },
      loanProduct: {
        findUnique: jest.fn(async () => null),
        findMany: jest.fn(async () => []),
      },
      branch: {
        findMany: jest.fn(async () => []),
        findFirst: jest.fn(async () => ({ id: 'new-branch-id' })),
      },
      customerStatusHistory: {
        findMany: jest.fn(async () => []),
      },
      duplicateCandidate: {
        findMany: jest.fn(async () => []),
      },
      loanContract: {
        findUnique: jest.fn(async () => ({ ...contract, customer })),
        findMany: jest.fn(async () => []),
      },
      loanRequest: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      loanContractStatusHistory: { findMany: jest.fn(async () => []) },
      loanContractChangeHistory: { findMany: jest.fn(async () => []) },
      loanContractDocument: { findMany: jest.fn(async () => []) },
      $transaction: jest.fn(async (callback: (transaction: any) => Promise<unknown>) => callback(tx)),
    };
    access = {
      hasPermission: jest.fn(async (_userId: string, _permission: string, _scope: AccessScope) => false),
      hasManagedBranches: jest.fn(async () => true),
      hasResourceAccess: jest.fn(async () => true),
      isBranchManager: jest.fn(async () => true),
      assertPermission: jest.fn(async () => undefined),
      assertResourceAccess: jest.fn(async () => undefined),
    };
    audit = { write: jest.fn(async () => undefined) };
    documentStorage = {
      assertUploadsAvailable: jest.fn(),
      put: jest.fn(async (_contractId: string, fileName: string) => `contract-id-${fileName}`),
      remove: jest.fn(async () => undefined),
      read: jest.fn(),
    };
    service = new CustomersService(prisma, access, audit, documentStorage);
  });

  it('filters customers by branch and includes the branch name', async () => {
    prisma.customer.findMany.mockResolvedValue([{
      ...customer,
      fullName: 'Nguyen Van A',
      phone: '0987000001',
      email: null,
      dateOfBirth: null,
      provenance: 'Manual',
      verificationStatus: 'UNVERIFIED',
      createdAt: new Date('2026-11-26T00:00:00.000Z'),
      updatedAt: new Date('2026-11-26T00:00:00.000Z'),
      assignments: [],
      _count: { contracts: 2 },
    }]);
    prisma.branch.findMany.mockResolvedValue([{ id: contract.branchId, name: 'Hai Phong Branch' }]);

    await expect(service.list(actor, { branchId: contract.branchId, take: 20 })).resolves.toEqual([
      expect.objectContaining({
        id: customer.id,
        branchId: contract.branchId,
        branchName: 'Hai Phong Branch',
        contractCount: 2,
      }),
    ]);
    expect(prisma.customer.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ branchId: contract.branchId, deletedAt: null }),
      include: expect.objectContaining({ _count: { select: { contracts: true } } }),
    }));
  });

  it('searches and paginates loan requests for users with global read access', async () => {
    const createdAt = new Date('2026-12-01T00:00:00.000Z');
    const row = {
      id: 'loan-request-id',
      customerId: customer.id,
      branchId: customer.branchId,
      productId: 'loan-product-id',
      requestedAmount: new Prisma.Decimal('1284500000'),
      requestedTermMonths: 60,
      source: 'ADVISING',
      topic: 'Vay bổ sung vốn lưu động',
      notes: null,
      status: 'OPEN',
      createdAt,
      updatedAt: createdAt,
      customer: {
        ...customer,
        fullName: 'Nguyễn Thị Phương Thảo',
        phone: '0901234567',
        assignments: [],
      },
      product: { name: 'Sản phẩm vốn lưu động' },
    };
    access.hasPermission.mockImplementation(async (_userId: string, permission: string, scope: AccessScope) => (
      (permission === 'loan-requests.read' && scope === AccessScope.ALL)
      || (permission === 'loan-requests.manage' && (!scope || scope === AccessScope.ALL))
    ));
    prisma.loanRequest.count.mockResolvedValue(8);
    prisma.loanRequest.findMany.mockResolvedValue([row]);

    await expect(service.listLoanRequests(actor, {
      page: 2,
      pageSize: 5,
      search: '090 123 4567',
      status: LoanRequestStatus.OPEN,
      source: LoanRequestSource.ADVISING,
    })).resolves.toEqual({
      items: [{
        id: row.id,
        customerId: row.customerId,
        branchId: row.branchId,
        productId: row.productId,
        requestedAmount: '1284500000.00',
        requestedTermMonths: 60,
        source: row.source,
        topic: row.topic,
        notes: null,
        status: row.status,
        createdAt,
        updatedAt: createdAt,
        customerName: 'Nguyễn Thị Phương Thảo',
        customerPhone: '0901234567',
        productName: 'Sản phẩm vốn lưu động',
        canManageStatus: true,
      }],
      page: 2,
      pageSize: 5,
      total: 8,
    });
    expect(prisma.loanRequest.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'OPEN',
        source: 'ADVISING',
        OR: expect.arrayContaining([
          { topic: { contains: '090 123 4567', mode: 'insensitive' } },
          { customer: { is: { fullName: { contains: '090 123 4567', mode: 'insensitive' } } } },
          { customer: { is: { phoneNormalized: { contains: '0901234567' } } } },
        ]),
      }),
    }));
    expect(prisma.loanRequest.findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 5,
      take: 5,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }));
  });

  it('requires loan-request read permission before listing requests across customers', async () => {
    access.assertPermission.mockRejectedValue(new ForbiddenException());

    await expect(service.listLoanRequests(actor, {})).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.loanRequest.findMany).not.toHaveBeenCalled();
  });

  it('paginates only accessible loan requests and reports the visible total', async () => {
    const rows = ['hidden', 'visible-1', 'visible-2'].map((ownerId, index) => ({
      id: `request-${index}`,
      customerId: `customer-${index}`,
      branchId: customer.branchId,
      productId: null,
      requestedAmount: null,
      requestedTermMonths: null,
      source: 'CUSTOMER',
      topic: `Request ${index}`,
      notes: null,
      status: 'OPEN',
      createdAt: new Date(`2026-12-0${3 - index}T00:00:00.000Z`),
      updatedAt: new Date(`2026-12-0${3 - index}T00:00:00.000Z`),
      customer: {
        ...customer,
        id: `customer-${index}`,
        createdById: ownerId,
        fullName: `Customer ${index}`,
        phone: '0901234567',
        assignments: [],
      },
      product: null,
    }));
    access.hasResourceAccess.mockImplementation(async (_userId: string, _permission: string, _scope: AccessScope, resource: { ownerId?: string | null }) => resource.ownerId !== 'hidden');
    prisma.loanRequest.findMany.mockResolvedValue(rows);

    await expect(service.listLoanRequests(actor, { page: 2, pageSize: 1 })).resolves.toMatchObject({
      items: [{ id: 'request-2', customerName: 'Customer 2' }],
      page: 2,
      pageSize: 1,
      total: 2,
    });
    expect(prisma.loanRequest.count).not.toHaveBeenCalled();
    expect(access.hasResourceAccess).toHaveBeenCalledTimes(3);
  });

  it('uses a database offset for direct page navigation with global read access', async () => {
    access.hasPermission.mockResolvedValue(true);
    prisma.customer.findMany.mockResolvedValue([{
      ...customer,
      fullName: 'Nguyen Van A',
      phone: '0987000001',
      email: null,
      dateOfBirth: null,
      provenance: 'Manual',
      verificationStatus: 'UNVERIFIED',
      createdAt: new Date('2026-11-26T00:00:00.000Z'),
      updatedAt: new Date('2026-11-26T00:00:00.000Z'),
      assignments: [],
      _count: { contracts: 2 },
    }]);
    prisma.branch.findMany.mockResolvedValue([{ id: contract.branchId, name: 'Hai Phong Branch' }]);

    const result = await service.list(actor, { page: 3, pageSize: 20, take: 21 });

    expect(prisma.customer.findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 40,
      take: 21,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }));
    expect(result).toHaveLength(1);
  });

  it('calculates direct page offsets after applying customer resource access', async () => {
    const rows = Array.from({ length: 5 }, (_, index) => ({
      ...customer,
      id: `page-customer-${index}`,
      createdById: `owner-${index}`,
      fullName: `Customer ${index}`,
      phone: `098700000${index}`,
      email: null,
      dateOfBirth: null,
      provenance: 'Manual',
      verificationStatus: 'UNVERIFIED',
      createdAt: new Date('2026-11-26T00:00:00.000Z'),
      updatedAt: new Date('2026-11-26T00:00:00.000Z'),
      assignments: [],
      _count: { contracts: 0 },
    }));
    access.hasPermission.mockResolvedValue(false);
    access.hasResourceAccess.mockImplementation(async (_userId: string, _permission: string, _scope: AccessScope, resource: { ownerId?: string | null }) => resource.ownerId !== 'owner-1');
    prisma.customer.findMany.mockResolvedValue(rows);
    prisma.branch.findMany.mockResolvedValue([{ id: contract.branchId, name: 'Hai Phong Branch' }]);

    const result = await service.list(actor, { page: 2, pageSize: 2, take: 3 });

    expect(result.map((item) => item.id)).toEqual(['page-customer-3', 'page-customer-4']);
    expect(access.hasResourceAccess).toHaveBeenCalledTimes(5);
  });

  it('normalizes legacy duplicate match reasons before returning candidates', async () => {
    prisma.duplicateCandidate.findMany.mockResolvedValue([
      {
        id: 'legacy-candidate',
        matchReasons: { normalizedName: true },
        candidateCustomer: { id: 'candidate-customer-id' },
      },
      {
        id: 'current-candidate',
        matchReasons: ['PHONE', 12, 'EMAIL', 'PHONE'],
        candidateCustomer: { id: 'another-customer-id' },
      },
    ]);

    await expect(service.duplicateCandidates(actor, customer.id)).resolves.toEqual([
      expect.objectContaining({
        id: 'legacy-candidate',
        matchReasons: ['NAME'],
      }),
      expect.objectContaining({
        id: 'current-candidate',
        matchReasons: ['PHONE', 'EMAIL'],
      }),
    ]);
  });

  it('soft-deletes a customer for a global ADMIN and retains related records', async () => {
    const result = await service.softDeleteCustomer(actor, customer.id);

    expect(result.id).toBe(customer.id);
    expect(result.deletedAt).toBeInstanceOf(Date);
    expect(prisma.userRoleGrant.findFirst).toHaveBeenCalledWith({
      where: {
        userId: actor.id,
        branchId: null,
        role: { key: 'ADMIN' },
        user: { status: 'ACTIVE', deletedAt: null },
      },
      select: { id: true },
    });
    expect(tx.customer.updateMany).toHaveBeenCalledWith({
      where: { id: customer.id, deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      action: 'customer.soft_deleted',
      targetType: 'customer',
      targetId: customer.id,
    }));
  });

  it('denies customer soft deletion to users without a global ADMIN role', async () => {
    prisma.userRoleGrant.findFirst.mockResolvedValue(null);

    await expect(service.softDeleteCustomer(actor, customer.id)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('treats soft-deleted customers as not found', async () => {
    prisma.customer.findUnique.mockResolvedValue({ ...customer, deletedAt: new Date() });

    await expect(service.detail(actor, customer.id)).rejects.toMatchObject({ response: { code: 'CUSTOMER_NOT_FOUND' } });
  });

  it('returns the latest customer status changes with their notes and actors', async () => {
    const createdAt = new Date('2026-11-25T05:30:00.000Z');
    prisma.customerStatusHistory.findMany.mockResolvedValue([{
      id: 'history-id',
      fromStatus: 'NEW',
      toStatus: 'CONTACTED',
      reason: 'Đã gọi và hẹn tư vấn',
      createdAt,
      changedBy: { displayName: 'Tư vấn viên' },
      changedByCustomer: null,
    }]);

    await expect(service.customerStatusHistory(actor, customer.id)).resolves.toEqual({
      items: [{
        id: 'history-id',
        fromStatus: 'NEW',
        toStatus: 'CONTACTED',
        reason: 'Đã gọi và hẹn tư vấn',
        changedAt: createdAt,
        changedBy: 'Tư vấn viên',
      }],
      nextCursor: null,
    });

  });

  it('audits a customer status change with the customer branch for manager notification routing', async () => {
    await service.changeStatus(actor, customer.id, {
      status: 'CONTACTED',
      reason: 'Đã liên hệ khách hàng',
    });

    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      actor,
      action: 'customer.status.changed',
      targetType: 'customer',
      targetId: customer.id,
      branchId: customer.branchId,
      reason: 'Đã liên hệ khách hàng',
    }));
  });

  it('changes customer status when no reason is provided', async () => {
    await service.changeStatus(actor, customer.id, { status: 'CONTACTED' });

    expect(tx.customerStatusHistory.create).toHaveBeenCalledWith({
      data: {
        customerId: customer.id,
        fromStatus: customer.status,
        toStatus: 'CONTACTED',
        reason: '',
        changedById: actor.id,
      },
    });
    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      action: 'customer.status.changed',
      reason: undefined,
    }));
  });

  it('records a note without changing the customer status', async () => {
    const reason = 'Đã bổ sung ghi chú tư vấn';

    await service.changeStatus(actor, customer.id, { status: customer.status, reason });

    expect(tx.customer.update).not.toHaveBeenCalled();
    expect(tx.customerStatusHistory.create).toHaveBeenCalledWith({
      data: {
        customerId: customer.id,
        fromStatus: customer.status,
        toStatus: customer.status,
        reason,
        changedById: actor.id,
      },
    });
    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      actor,
      action: 'customer.status.note_added',
      targetType: 'customer',
      targetId: customer.id,
      branchId: customer.branchId,
      reason,
      beforeState: { status: customer.status },
      afterState: { status: customer.status },
    }));
  });

  it('appends a same-status note to the latest history entry and refreshes its timestamp', async () => {
    const previousEntry = {
      id: 'note-history-id',
      fromStatus: 'NEW',
      toStatus: customer.status,
      reason: 'Ghi chú trước',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    tx.customerStatusHistory.findFirst.mockResolvedValue(previousEntry);

    await service.changeStatus(actor, customer.id, {
      status: customer.status,
      reason: 'Ghi chú mới',
    });

    expect(tx.customerStatusHistory.updateMany).toHaveBeenCalledWith({
      where: { id: previousEntry.id, reason: previousEntry.reason },
      data: {
        reason: 'Ghi chú trước\nGhi chú mới',
        createdAt: expect.any(Date),
        changedById: actor.id,
        changedByCustomerId: null,
      },
    });
    const updatedEntry = tx.customerStatusHistory.updateMany.mock.calls[0][0].data;
    expect(updatedEntry.createdAt.getTime()).toBeGreaterThan(previousEntry.createdAt.getTime());
    expect(tx.customerStatusHistory.create).not.toHaveBeenCalled();
    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      action: 'customer.status.note_updated',
      reason: 'Ghi chú mới',
    }));
  });

  it('does not overwrite a note changed concurrently', async () => {
    tx.customerStatusHistory.findFirst.mockResolvedValue({
      id: 'note-history-id',
      fromStatus: customer.status,
      toStatus: customer.status,
      reason: 'Ghi chú trước',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    tx.customerStatusHistory.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.changeStatus(actor, customer.id, {
      status: customer.status,
      reason: 'Ghi chú mới',
    })).rejects.toMatchObject({
      response: { code: 'CUSTOMER_STATUS_NOTE_CONCURRENT_UPDATE' },
    });
    expect(audit.write).not.toHaveBeenCalled();
  });

  it('rejects an unchanged customer status when no note is provided', async () => {
    await expect(service.changeStatus(actor, customer.id, { status: customer.status }))
      .rejects.toMatchObject({ response: { code: 'CUSTOMER_STATUS_UNCHANGED' } });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('paginates customer status history without dropping older entries', async () => {
    const entries = Array.from({ length: 11 }, (_, index) => ({
      id: `history-${index + 1}`,
      fromStatus: 'NEW',
      toStatus: 'CONTACTED',
      reason: `Ghi chú ${index + 1}`,
      createdAt: new Date(`2026-11-${String(25 - index).padStart(2, '0')}T05:30:00.000Z`),
      changedBy: null,
      changedByCustomer: null,
    }));
    prisma.customerStatusHistory.findMany.mockResolvedValue(entries);

    const result = await service.customerStatusHistory(actor, customer.id, 'older-cursor');

    expect(result.items).toHaveLength(10);
    expect(result.items[0].reason).toBe('Ghi chú 1');
    expect(result.nextCursor).toBe('history-10');
    expect(prisma.customerStatusHistory.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { customerId: customer.id },
      cursor: { id: 'older-cursor' },
      skip: 1,
      take: 11,
    }));
  });

  it('checks customer read access before returning status history', async () => {
    access.assertResourceAccess.mockRejectedValue(new Error('forbidden'));

    await expect(service.customerStatusHistory(actor, customer.id)).rejects.toThrow('forbidden');
    expect(prisma.customerStatusHistory.findMany).not.toHaveBeenCalled();
  });

  it('includes system-wide loan products when filtering by branch', async () => {
    access.hasPermission.mockResolvedValue(true);
    prisma.loanProduct.findMany.mockResolvedValue([{
      id: 'global-product-id',
      branchId: null,
      branch: null,
      code: 'LP-GLOBAL',
      name: 'Global loan',
      loanType: 'Gói hỗ trợ ngắn hạn',
      source: 'Internal',
      description: null,
      sourceUrl: null,
      thumbnailUrl: null,
      minTermMonths: 1,
      maxTermMonths: 12,
      minAmount: null,
      maxAmount: null,
      annualInterestRate: new Prisma.Decimal('8.4500'),
      status: 'ACTIVE',
      currentFormulaVersion: 1,
      createdById: actor.id,
      createdAt: new Date('2026-11-26T00:00:00.000Z'),
      updatedAt: new Date('2026-11-26T00:00:00.000Z'),
    }]);

    await expect(service.listLoanProducts(actor, { branchId: contract.branchId })).resolves.toEqual([
      expect.objectContaining({
        id: 'global-product-id',
        branchId: null,
        branch: null,
      }),
    ]);
    expect(prisma.loanProduct.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        OR: [{ branchId: contract.branchId }, { branchId: null }],
      }),
    }));
  });

  it('limits staff without product-management permission to active loan products', async () => {
    access.hasPermission.mockImplementation(async (_userId: string, permission: string) => permission === 'loan-products.read');

    await service.listLoanProducts(actor, { status: LoanProductStatus.INACTIVE });

    expect(prisma.loanProduct.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        deletedAt: null,
        status: LoanProductStatus.ACTIVE,
      }),
    }));
  });

  it('keeps all loan-product statuses visible to product managers', async () => {
    access.hasPermission.mockImplementation(async (_userId: string, permission: string) => (
      permission === 'loan-products.read' || permission === 'loan-products.manage'
    ));

    await service.listLoanProducts(actor, {});

    expect(prisma.loanProduct.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { deletedAt: null },
    }));
  });

  it('rejects loan product deletion for non-admin staff', async () => {
    access.hasPermission.mockResolvedValue(false);

    await expect(service.deleteLoanProduct(actor, 'product-id')).rejects.toMatchObject({
      response: { code: 'LOAN_PRODUCT_DELETE_ADMIN_ONLY' },
    });
  });

  it('allows an admin to update an active loan product including branch', async () => {
    access.hasPermission.mockResolvedValue(true);
    prisma.loanProduct.findUnique.mockResolvedValue({
      id: 'product-id',
      branchId: 'old-branch-id',
      branch: { id: 'old-branch-id', code: 'OLD', name: 'Old Branch' },
      code: 'LP-1',
      name: 'Business loan',
      loanType: 'Gói hỗ trợ ngắn hạn',
      source: 'Internal',
      description: null,
      sourceUrl: null,
      thumbnailUrl: null,
      minTermMonths: 1,
      maxTermMonths: 12,
      minAmount: null,
      maxAmount: null,
      annualInterestRate: new Prisma.Decimal('8.4500'),
      status: 'ACTIVE',
      currentFormulaVersion: 1,
      deletedAt: null,
      createdById: actor.id,
      createdAt: new Date('2026-11-26T00:00:00.000Z'),
      updatedAt: new Date('2026-11-26T00:00:00.000Z'),
    });

    await expect(service.updateLoanProduct(actor, 'product-id', {
      branchId: 'new-branch-id',
      name: 'Updated business loan',
      source: 'Updated source',
    })).resolves.toMatchObject({
      id: 'product-id',
      branchId: 'new-branch-id',
      name: 'Updated business loan',
      source: 'Updated source',
    });
  });

  it('allows an admin to soft-delete a loan product', async () => {
    access.hasPermission.mockResolvedValue(true);
    prisma.loanProduct.findUnique.mockResolvedValue({
      id: 'product-id',
      branchId: null,
      branch: null,
      code: 'LP-1',
      name: 'Business loan',
      loanType: 'Gói hỗ trợ ngắn hạn',
      source: 'Internal',
      description: null,
      sourceUrl: null,
      thumbnailUrl: null,
      minTermMonths: 1,
      maxTermMonths: 12,
      minAmount: null,
      maxAmount: null,
      annualInterestRate: new Prisma.Decimal('8.4500'),
      status: 'DRAFT',
      currentFormulaVersion: 0,
      deletedAt: null,
      createdById: actor.id,
      createdAt: new Date('2026-11-26T00:00:00.000Z'),
      updatedAt: new Date('2026-11-26T00:00:00.000Z'),
    });

    await expect(service.deleteLoanProduct(actor, 'product-id')).resolves.toMatchObject({
      id: 'product-id',
      status: 'INACTIVE',
    });
    expect(tx.loanProduct.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'product-id', deletedAt: null },
      data: expect.objectContaining({ status: 'INACTIVE', deletedAt: expect.any(Date) }),
    }));
  });

  it('converts the customer and records status history when a contract is approved', async () => {
    const result = await service.approveContract(actor, contract.id);

    expect(result.status).toBe(LoanContractStatus.APPROVED);
    expect(tx.loanContractStatusHistory.create).toHaveBeenCalledWith({
      data: {
        contractId: contract.id,
        fromStatus: LoanContractStatus.PENDING_REVIEW,
        toStatus: LoanContractStatus.APPROVED,
        reason: 'Hợp đồng đã được duyệt.',
        changedById: actor.id,
      },
    });
    expect(tx.customer.update).toHaveBeenCalledWith({
      where: { id: customer.id },
      data: { status: 'CONVERTED' },
    });
    expect(tx.customerStatusHistory.create).toHaveBeenCalledWith({
      data: {
        customerId: customer.id,
        fromStatus: 'QUALIFIED',
        toStatus: 'CONVERTED',
        reason: 'Automatically converted after a loan contract was approved',
        changedById: actor.id,
      },
    });
    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      action: 'customer.status.changed',
      targetId: customer.id,
      beforeState: { status: 'QUALIFIED' },
      afterState: { status: 'CONVERTED' },
    }));
  });

  it('does not create duplicate conversion history for an already converted customer', async () => {
    customer.status = 'CONVERTED';

    await service.approveContract(actor, contract.id);

    expect(tx.customer.update).not.toHaveBeenCalled();
    expect(tx.customerStatusHistory.create).not.toHaveBeenCalled();
  });

  it('allows a global reviewer to approve a contract they created', async () => {
    contract.createdById = actor.id;
    access.hasPermission.mockResolvedValue(true);

    const result = await service.approveContract(actor, contract.id);

    expect(result.status).toBe(LoanContractStatus.APPROVED);
  });

  it('keeps maker-checker restrictions for branch-only reviewers', async () => {
    contract.createdById = actor.id;

    await expect(service.approveContract(actor, contract.id)).rejects.toMatchObject({
      response: { code: 'CONTRACT_CREATOR_CANNOT_REVIEW' },
    });
  });

  it('lets a branch manager complete an approved contract and audits the required reason', async () => {
    contract.status = LoanContractStatus.APPROVED;

    await expect(service.completeContract(actor, contract.id, 'Đã đối chiếu hồ sơ và xác nhận hoàn tất')).resolves.toMatchObject({
      status: LoanContractStatus.COMPLETED,
      completedAt: expect.any(Date),
    });
    expect(tx.loanContract.updateMany).toHaveBeenCalledWith({
      where: { id: contract.id, status: LoanContractStatus.APPROVED },
      data: { status: LoanContractStatus.COMPLETED, completedAt: expect.any(Date) },
    });
    expect(tx.loanContractStatusHistory.create).toHaveBeenCalledWith({
      data: {
        contractId: contract.id,
        fromStatus: LoanContractStatus.APPROVED,
        toStatus: LoanContractStatus.COMPLETED,
        reason: 'Đã đối chiếu hồ sơ và xác nhận hoàn tất',
        changedById: actor.id,
      },
    });
    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      action: 'loan_contract.completed',
      reason: 'Đã đối chiếu hồ sơ và xác nhận hoàn tất',
      beforeState: { status: LoanContractStatus.APPROVED },
      afterState: expect.objectContaining({ status: LoanContractStatus.COMPLETED }),
    }));
  });

  it('accepts legacy customer-confirmation pending contracts for staff completion', async () => {
    contract.status = LoanContractStatus.AWAITING_CUSTOMER_CONFIRMATION;

    await expect(service.completeContract(actor, contract.id, 'Đã xác nhận hồ sơ')).resolves.toMatchObject({
      status: LoanContractStatus.COMPLETED,
    });
    expect(tx.loanContract.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: contract.id, status: LoanContractStatus.AWAITING_CUSTOMER_CONFIRMATION },
    }));
  });

  it('does not complete contracts that have not been approved', async () => {
    contract.status = LoanContractStatus.PENDING_REVIEW;

    await expect(service.completeContract(actor, contract.id, 'Đã xác nhận hồ sơ')).rejects.toMatchObject({
      response: { code: 'CONTRACT_NOT_READY_FOR_COMPLETION' },
    });
    expect(tx.loanContract.updateMany).not.toHaveBeenCalled();
  });

  it('exposes self-review in the contract list only to global reviewers', async () => {
    contract.createdById = actor.id;
    prisma.loanContract.findMany.mockImplementation(async () => [{
      ...contract,
      branch: { name: 'North Branch' },
      customer: { id: contract.customerId, fullName: 'Customer', assignments: [] },
    }]);

    const branchResult = await service.listLoanContracts(actor, { pageSize: 10 });
    expect(branchResult.items[0]).toHaveProperty('canReview', false);

    access.hasPermission.mockResolvedValue(true);
    const globalResult = await service.listLoanContracts(actor, { pageSize: 10 });
    expect(globalResult.items[0]).toHaveProperty('canReview', true);
  });

  it('exposes contract completion only to branch managers with the status permission', async () => {
    contract.status = LoanContractStatus.APPROVED;
    prisma.loanContract.findMany.mockImplementation(async () => [{
      ...contract,
      branch: { name: 'North Branch' },
      customer: { id: contract.customerId, fullName: 'Customer', assignments: [] },
    }]);
    access.hasPermission.mockImplementation(async (_userId: string, permission: string, scope: AccessScope) =>
      permission === 'loan-contracts.status.manage' && scope === AccessScope.BRANCH);

    const result = await service.listLoanContracts(actor, { pageSize: 10 });
    expect(result.items[0]).toHaveProperty('canComplete', true);

    access.isBranchManager.mockResolvedValue(false);
    const nonManagerResult = await service.listLoanContracts(actor, { pageSize: 10 });
    expect(nonManagerResult.items[0]).toHaveProperty('canComplete', false);
  });

  it('searches contracts by contract number, customer name, CCCD, and normalized phone', async () => {
    await service.listLoanContracts(actor, { pageSize: 10, search: '  0912 345 678  ' });

    expect(prisma.loanContract.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        OR: [
          { contractNumber: { contains: '0912 345 678', mode: 'insensitive' } },
          { customer: { is: { fullName: { contains: '0912 345 678', mode: 'insensitive' } } } },
          { customer: { is: { cccd: { contains: '0912 345 678', mode: 'insensitive' } } } },
          { customer: { is: { phoneNormalized: { contains: '0912345678' } } } },
        ],
      },
    }));
  });

  it('filters contracts by exact ID for notification deep links', async () => {
    prisma.loanContract.findMany.mockImplementation(async () => [{
      ...contract,
      branch: { name: 'North Branch' },
      customer: { id: contract.customerId, fullName: 'Customer', assignments: [] },
    }]);

    await service.listLoanContracts(actor, { pageSize: 10, contractId: contract.id });

    expect(prisma.loanContract.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: contract.id },
    }));
  });

  it('includes the full product snapshot in staff contract results', async () => {
    prisma.loanContract.findMany.mockImplementation(async () => [{
      ...contract,
      approvedAt: null,
      loanAmount: null,
      annualInterestRate: null,
      interestAmount: null,
      monthlyPayment: null,
      formulaSnapshot: {
        product: {
          code: 'LP-1',
          name: 'Short-term support',
          loanType: 'Gói hỗ trợ ngắn hạn',
          source: 'Test source',
          description: 'Snapshot description',
          minAmount: '1000000.00',
          maxAmount: '5000000.00',
          minTermMonths: 6,
          maxTermMonths: 24,
          annualInterestRate: '12.0000',
        },
      },
      branch: { name: 'North Branch' },
      customer: { id: contract.customerId, fullName: 'Customer', assignments: [] },
    }]);

    const staffResult = await service.listLoanContracts(actor, { pageSize: 10 });
    const staffItem = staffResult.items[0];
    expect(staffItem && 'loanProduct' in staffItem ? staffItem.loanProduct : null).toMatchObject({
      code: 'LP-1',
      name: 'Short-term support',
      description: 'Snapshot description',
    });

    expect(staffItem && 'loanProduct' in staffItem ? staffItem.loanProduct : null).toMatchObject({
      source: 'Test source',
      description: 'Snapshot description',
      minTermMonths: 6,
      maxTermMonths: 24,
    });

    prisma.loanContract.findMany.mockImplementation(async () => [{
      ...contract,
      approvedAt: new Date('2026-01-02T00:00:00.000Z'),
      formulaSnapshot: {
        product: {
          code: 'LP-1',
          name: 'Short-term support',
          loanType: 'Gói hỗ trợ ngắn hạn',
          source: 'Test source',
          description: 'Snapshot description',
          minAmount: '1000000.00',
          maxAmount: '5000000.00',
          minTermMonths: 6,
          maxTermMonths: 24,
          annualInterestRate: '12.0000',
        },
      },
      branch: { name: 'North Branch' },
      customer: { id: contract.customerId, fullName: 'Customer', assignments: [] },
    }]);
    const approvedResult = await service.listLoanContracts(actor, { pageSize: 10 });
    const approvedItem = approvedResult.items[0];
    expect(approvedItem && 'loanProduct' in approvedItem ? approvedItem.loanProduct : null).toMatchObject({
      code: 'LP-1',
      name: 'Short-term support',
      source: 'Test source',
      description: 'Snapshot description',
    });
  });

  it('lets an adviser manage documents and read history for an assigned customer', async () => {
    const adviser = { id: 'adviser-id', type: 'STAFF' as const };
    customer.assignments = [{ adviserId: adviser.id }];
    access.hasManagedBranches.mockResolvedValue(false);
    access.hasResourceAccess.mockImplementation(async (_userId: string, permission: string, _scope: AccessScope | undefined, resource: any) =>
      resource.assigneeId === adviser.id && ['loan-contracts.read', 'loan-contracts.manage'].includes(permission));
    access.assertResourceAccess.mockImplementation(async (userId: string, permission: string, scope: AccessScope | undefined, resource: any) => {
      if (!await access.hasResourceAccess(userId, permission, scope, resource)) {
        throw new ForbiddenException({ code: 'RESOURCE_SCOPE_DENIED' });
      }
    });

    await expect(service.getContractHistory(adviser, contract.id)).resolves.toEqual({ items: [] });

    const buffer = Buffer.from('%PDF-1.4\nLoan document');
    await expect(service.uploadContractDocument(adviser, contract.id, {
      originalname: 'loan-document.pdf',
      mimetype: 'application/pdf',
      size: buffer.length,
      buffer,
    })).resolves.toEqual(expect.objectContaining({ fileName: 'loan-document.pdf' }));
    expect(documentStorage.put).toHaveBeenCalledWith(
      contract.id,
      'loan-document.pdf',
      buffer,
      'application/pdf',
    );
    expect(tx.loanContractChangeHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'DOCUMENT_UPLOADED' }),
    }));

    await expect(service.uploadContractDocument(adviser, contract.id, {
      originalname: `${'á'.repeat(100)}.pdf`,
      mimetype: 'application/pdf',
      size: buffer.length,
      buffer,
    })).rejects.toMatchObject({
      response: { code: 'LOAN_CONTRACT_DOCUMENT_NAME_TOO_LONG' },
    });
    expect(documentStorage.put).toHaveBeenCalledTimes(1);
  });

  it('repairs previously misdecoded Vietnamese document names in the document list', async () => {
    const fileName = 'Mẫu HD Dịch Vụ CTY H- Finance.docx';
    const legacyFileName = new TextDecoder('latin1').decode(Buffer.from(fileName, 'utf8'));
    prisma.loanContractDocument.findMany.mockResolvedValue([{
      id: 'document-id',
      fileName: legacyFileName,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: 123,
      createdAt: new Date('2026-12-09T00:00:00.000Z'),
      uploadedBy: { displayName: 'Admin', username: 'admin' },
    }]);

    await expect(service.listContractDocuments(actor, contract.id)).resolves.toEqual([
      expect.objectContaining({ fileName }),
    ]);
  });

  it('denies document uploads without contract-management scope, even with customer-management access', async () => {
    const adviser = { id: 'other-adviser-id', type: 'STAFF' as const };
    customer.assignments = [{ adviserId: adviser.id }];
    access.hasManagedBranches.mockResolvedValue(false);
    access.hasResourceAccess.mockImplementation(async (_userId: string, permission: string) =>
      ['loan-contracts.read', 'customers.manage'].includes(permission));
    access.assertResourceAccess.mockImplementation(async (userId: string, permission: string, scope: AccessScope | undefined, resource: any) => {
      if (!await access.hasResourceAccess(userId, permission, scope, resource)) {
        throw new ForbiddenException({ code: 'RESOURCE_SCOPE_DENIED' });
      }
    });
    access.assertPermission.mockImplementation(async (userId: string, permission: string, scope: AccessScope | undefined, branchId?: string) => {
      if (!await access.hasPermission(userId, permission, scope, branchId)) {
        throw new ForbiddenException({ code: 'PERMISSION_DENIED' });
      }
    });

    const buffer = Buffer.from('%PDF-1.4\nLoan document');
    await expect(service.uploadContractDocument(adviser, contract.id, {
      originalname: 'loan-document.pdf',
      mimetype: 'application/pdf',
      size: buffer.length,
      buffer,
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(documentStorage.put).not.toHaveBeenCalled();
  });

  it('denies contract history outside the adviser resource scope', async () => {
    const adviser = { id: 'other-adviser-id', type: 'STAFF' as const };
    customer.assignments = [{ adviserId: 'assigned-adviser-id' }];
    access.hasManagedBranches.mockResolvedValue(false);
    access.hasResourceAccess.mockResolvedValue(false);
    access.assertResourceAccess.mockRejectedValue(new ForbiddenException({ code: 'RESOURCE_SCOPE_DENIED' }));

    await expect(service.getContractHistory(adviser, contract.id)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
