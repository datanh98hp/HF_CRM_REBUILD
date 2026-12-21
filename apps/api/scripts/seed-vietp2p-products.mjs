import { config as loadDotEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, LoanProductStatus } from '../dist/src/generated/prisma/client.js';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryDirectory = resolve(scriptDirectory, '../../../');
const fileEnvironment = {};
loadDotEnv({ path: resolve(scriptDirectory, '../.env'), processEnv: fileEnvironment });
loadDotEnv({ path: resolve(repositoryDirectory, '.env'), processEnv: fileEnvironment });

const configuredNodeEnv = process.env.NODE_ENV ?? fileEnvironment.NODE_ENV ?? 'development';
const environmentFile = configuredNodeEnv === 'production'
  ? '.env.prod'
  : configuredNodeEnv === 'test'
    ? '.env.test'
    : '.env.dev';
loadDotEnv({ path: resolve(repositoryDirectory, environmentFile), processEnv: fileEnvironment, override: true });
for (const [key, value] of Object.entries(fileEnvironment)) {
  if ((process.env[key] === undefined || process.env[key] === '') && value !== undefined) {
    process.env[key] = value;
  }
}

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to seed VietP2P products');

const products = [
  { code: 'VIETP2P-01', loanType: 'Gói hỗ trợ ngắn hạn', source: 'Vietbank', name: 'Vay sản xuất kinh doanh', abbreviation: 'Hạn mức tín dụng', minTermMonths: 1, maxTermMonths: 12, rate: '8.45', rateText: 'Từ 8,45%/năm', description: 'Áp dụng đối với cho vay theo hạn mức hoặc cho vay từng lần.' },
  { code: 'VIETP2P-02', loanType: 'Gói sản phẩm trung, dài hạn', source: 'Vietbank', name: 'Vay mua bất động sản', abbreviation: 'Đầu tư tài sản cố định', minTermMonths: 1, maxTermMonths: 300, rate: '8.5', rateText: 'Từ 8,5%/năm', description: 'Áp dụng đối với mục đích vay mua nhà hoặc đất.' },
  { code: 'VIETP2P-03', loanType: 'Gói hỗ trợ mua sắm tiêu dùng', source: 'Vietbank', name: 'Vay tiêu dùng', abbreviation: 'Tiêu dùng', minTermMonths: 1, maxTermMonths: 120, maxAmount: '3000000000', rate: '8.5', rateText: 'Từ 8,5%/năm', description: 'Áp dụng với mục đích vay tiêu dùng mua sắm để tiêu dùng.' },
  { code: 'VIETP2P-04', loanType: 'Gói sản phẩm trung, dài hạn', source: 'SeABank', name: 'Vay chuyển nhượng BĐS, vay sửa chữa nhà, vay tiêu dùng', minTermMonths: 1, maxTermMonths: 420, rate: '8.5', rateText: 'Từ 8,5%/năm' },
  { code: 'VIETP2P-05', loanType: 'Gói hỗ trợ ngắn hạn', source: 'SeABank', name: 'Vay thấu chi (ngắn hạn)', abbreviation: 'Hạn mức thấu chi', minTermMonths: 1, maxTermMonths: 12, rate: '12', rateText: '12%/năm' },
  { code: 'VIETP2P-06', loanType: 'Gói hỗ trợ ngắn hạn', source: 'SeABank', name: 'Vay bổ sung vốn kinh doanh', abbreviation: 'Hạn mức tín dụng', minTermMonths: 1, maxTermMonths: 12, rate: '9.2', rateText: 'Từ 9,2%/năm', description: 'Áp dụng đối với hộ kinh doanh cá thể.' },
  { code: 'VIETP2P-07', loanType: 'Gói hỗ trợ ngắn hạn', source: 'VPBank', name: 'Vay bổ sung vốn kinh doanh', abbreviation: 'Hạn mức tín dụng', minTermMonths: 1, maxTermMonths: 12, rate: '9.3', rateText: 'Từ 9,3%/năm', description: 'Áp dụng đối với khoản vay ngắn hạn theo hạn mức.' },
  { code: 'VIETP2P-08', loanType: 'Gói hỗ trợ thế chấp bất động sản', source: 'VPBank', name: 'Vay bổ sung vốn kinh doanh và vay đầu tư tài sản cố định', abbreviation: 'Cấp tín dụng từng lần', minTermMonths: 1, maxTermMonths: 60, rate: '12.4', rateText: 'Từ 12,4%/năm', description: 'Áp dụng đối với hộ kinh doanh đầu tư tài sản cố định, vay bổ sung vốn kinh doanh. Tài liệu ghi kỳ hạn tối đa 48 hoặc 60 tháng; cần xác nhận kỳ hạn áp dụng.' },
  { code: 'VIETP2P-09', loanType: 'Gói sản phẩm trung, dài hạn', source: 'VPBank', name: 'Vay mua bất động sản, sửa chữa nhà', abbreviation: 'Đầu tư tài sản cố định', minTermMonths: 1, maxTermMonths: 420, rate: '13.3', rateText: 'Từ 13,3%/năm' },
  { code: 'VIETP2P-10', loanType: 'Gói hỗ trợ mua sắm tiêu dùng', source: 'VPBank', name: 'Vay tiêu dùng', abbreviation: 'Tiêu dùng', minTermMonths: 1, maxTermMonths: 60, maxAmount: '2000000000', rate: '10.9', rateText: 'Từ 10,9%/năm' },
  { code: 'VIETP2P-11', loanType: 'Gói sản phẩm trung, dài hạn', source: 'LPBank', name: 'Vay mua BĐS, sửa chữa nhà', abbreviation: 'Đầu tư tài sản cố định', minTermMonths: 1, maxTermMonths: 240, rate: '12', rateText: 'Từ 12,0%/năm' },
  { code: 'VIETP2P-12', loanType: 'Vay thế chấp mua xe ô tô', source: 'LPBank', name: 'Vay mua xe ô tô', minTermMonths: 1, maxTermMonths: 120, rate: '12', rateText: 'Từ 12,0%/năm' },
  { code: 'VIETP2P-13', loanType: 'Gói hỗ trợ ngắn hạn', source: 'LPBank', name: 'Vay bổ sung vốn kinh doanh', abbreviation: 'Hạn mức tín dụng', minTermMonths: 1, maxTermMonths: 12, rate: '12', rateText: 'Từ 12,0%/năm' },
  { code: 'VIETP2P-14', loanType: 'Gói sản phẩm trung, dài hạn', source: 'BVBank', name: 'Vay mua BĐS, sửa chữa nhà, mua ô tô', abbreviation: 'Đầu tư tài sản', minTermMonths: 1, maxTermMonths: 300, rate: '12', rateText: 'Từ 12%/năm', description: 'Được ân hạn gốc tối đa 24 tháng trừ khoản vay mua xe ô tô.' },
  { code: 'VIETP2P-15', loanType: 'Gói hỗ trợ ngắn hạn', source: 'BVBank', name: 'Vay bổ sung vốn kinh doanh', abbreviation: 'Hạn mức tín dụng', minTermMonths: 1, maxTermMonths: 12, rate: '11.3', rateText: 'Từ 11,3%/năm', description: 'Miễn phạt trả nợ trước hạn.' },
  { code: 'VIETP2P-16', loanType: 'Gói hỗ trợ ngắn hạn', source: 'BVBank', name: 'Vay bổ sung vốn kinh doanh', abbreviation: 'Hạn mức tín dụng', minTermMonths: 1, maxTermMonths: 12, rate: '11', rateText: 'Từ 11%/năm', description: 'Phí phạt trả nợ trước hạn tối thiểu 2%/số tiền trả nợ trước hạn và phong tỏa 1% số tiền vay ngay khi giải ngân.' },
  { code: 'VIETP2P-17', loanType: 'Gói sản phẩm trung, dài hạn', source: 'Bảo Việt Bank', name: 'Vay mua BĐS', abbreviation: 'Đầu tư tài sản', minTermMonths: 12, maxTermMonths: 1200, rate: '9.8', rateText: 'Từ 9,8%/năm', description: 'Tài liệu nêu kỳ hạn tối thiểu 12 tháng, không nêu kỳ hạn tối đa. Giới hạn tối đa kỹ thuật 1200 tháng cần được xác nhận trước khi kích hoạt.' },
  { code: 'VIETP2P-18', loanType: 'Vay thế chấp mua xe ô tô', source: 'Bảo Việt Bank', name: 'Vay mua ô tô', abbreviation: 'Đầu tư tài sản', minTermMonths: 36, maxTermMonths: 1200, rate: '9.3', rateText: 'Từ 9,3%/năm', description: 'Tài liệu nêu kỳ hạn tối thiểu 36 tháng, không nêu kỳ hạn tối đa. Giới hạn tối đa kỹ thuật 1200 tháng cần được xác nhận trước khi kích hoạt.' },
  { code: 'VIETP2P-19', loanType: 'Gói hỗ trợ mua sắm tiêu dùng', source: 'Bảo Việt Bank', name: 'Vay tiêu dùng', abbreviation: 'Tiêu dùng', minTermMonths: 48, maxTermMonths: 1200, rate: '9.5', rateText: 'Từ 9,5%/năm', description: 'Tài liệu nêu kỳ hạn tối thiểu 48 tháng, không nêu kỳ hạn tối đa. Giới hạn tối đa kỹ thuật 1200 tháng cần được xác nhận trước khi kích hoạt.' },
  { code: 'VIETP2P-20', loanType: 'Gói hỗ trợ ngắn hạn', source: 'Bảo Việt Bank', name: 'Hạn mức tín dụng', abbreviation: 'Hạn mức tín dụng', minTermMonths: 6, maxTermMonths: 1200, rate: '9.3', rateText: 'Từ 9,3%/năm', description: 'Tài liệu nêu kỳ hạn tối thiểu 06 tháng, không nêu kỳ hạn tối đa. Giới hạn tối đa kỹ thuật 1200 tháng cần được xác nhận trước khi kích hoạt.' },
  { code: 'VIETP2P-21', loanType: 'Gói hỗ trợ ngắn hạn', source: 'Bảo Việt Bank', name: 'Cấp tín dụng từng lần', minTermMonths: 6, maxTermMonths: 1200, rate: '9.8', rateText: 'Từ 9,8%/năm', description: 'Tài liệu nêu kỳ hạn tối thiểu 06 tháng, không nêu kỳ hạn tối đa. Giới hạn tối đa kỹ thuật 1200 tháng cần được xác nhận trước khi kích hoạt.' },
  { code: 'VIETP2P-22', loanType: 'Gói sản phẩm trung, dài hạn', source: 'MB', name: 'Vay mua BĐS, sửa chữa nhà', minTermMonths: 1, maxTermMonths: 300, rate: '10.5', rateText: 'Từ 10,5%/năm', description: 'Thời gian vay tối đa 25 năm nhưng không vượt quá 75 tuổi khi đến hết thời hạn vay.' },
  { code: 'VIETP2P-23', loanType: 'Gói hỗ trợ mua sắm tiêu dùng', source: 'MB', name: 'Vay tiêu dùng', minTermMonths: 1, maxTermMonths: 180, maxAmount: '3000000000', rate: '11', rateText: 'Từ 11%/năm' },
  { code: 'VIETP2P-24', loanType: 'Gói hỗ trợ ngắn hạn', source: 'MB', name: 'Vay sản xuất kinh doanh', abbreviation: 'Hạn mức tín dụng', minTermMonths: 1, maxTermMonths: 12, rate: '9.5', rateText: 'Từ 9,5%/năm' },
].map((product) => ({
  branchId: null,
  code: product.code,
  name: product.name,
  loanType: product.loanType,
  source: product.source,
  description: [
    product.description,
    product.abbreviation ? `Viết tắt trong danh sách nguồn: ${product.abbreviation}.` : null,
    `Lãi suất tham khảo theo danh sách nguồn: ${product.rateText}.`,
    'Sản phẩm đang ở trạng thái nháp; cần xác nhận điều kiện và cấu hình công thức được phê duyệt trước khi kích hoạt.',
  ].filter(Boolean).join(' '),
  minTermMonths: product.minTermMonths,
  maxTermMonths: product.maxTermMonths,
  minAmount: null,
  maxAmount: product.maxAmount ?? null,
  annualInterestRate: product.rate,
  status: LoanProductStatus.DRAFT,
}));

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const defaultInterestFormula = 'principal * annualRatePercent / 100 * termMonths / 12';
const defaultMonthlyPaymentFormula = '(principal + principal * annualRatePercent / 100 * termMonths / 12) / termMonths';

try {
  const result = await prisma.loanProduct.createMany({ data: products, skipDuplicates: true });
  const seededProducts = await prisma.loanProduct.findMany({
    where: {
      code: { in: products.map((product) => product.code) },
      status: LoanProductStatus.DRAFT,
      deletedAt: null,
      contracts: { none: {} },
    },
    include: { formulaVersions: { orderBy: { version: 'desc' }, take: 1 } },
  });

  let formulasUpdated = 0;
  let customizedProductsSkipped = 0;
  for (const product of seededProducts) {
    const currentFormula = product.formulaVersions[0];
    const hasDefaultFormula = !currentFormula || (
      currentFormula.interestFormula === defaultInterestFormula &&
      currentFormula.monthlyPaymentFormula === defaultMonthlyPaymentFormula &&
      Array.isArray(currentFormula.variables) && currentFormula.variables.length === 0
    );
    if (!hasDefaultFormula) {
      customizedProductsSkipped += 1;
      continue;
    }

    const createdById = product.createdById ?? (await prisma.user.findFirstOrThrow({
      where: { roleGrants: { some: { role: { key: 'OPERATOR' }, scopeAnchor: 'GLOBAL' } } },
      select: { id: true },
    })).id;
    await prisma.$transaction(async (tx) => {
      const version = product.currentFormulaVersion + 1;
      await tx.loanProductFormulaVersion.create({
        data: {
          productId: product.id,
          version,
          interestFormula: defaultInterestFormula,
          monthlyPaymentFormula: defaultMonthlyPaymentFormula,
          variables: [],
          createdById,
        },
      });
      await tx.loanProduct.update({ where: { id: product.id }, data: { currentFormulaVersion: version } });
    });
    formulasUpdated += 1;
  }

  process.stdout.write(
    `VietP2P product seed: inserted ${result.count} of ${products.length}; ` +
    `updated ${formulasUpdated} default formulas; skipped ${customizedProductsSkipped} customized products.\n`,
  );
} finally {
  await prisma.$disconnect();
}
