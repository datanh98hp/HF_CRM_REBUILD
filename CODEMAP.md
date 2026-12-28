# Finance CRM — bản đồ mã nguồn

**Cập nhật:** 2026-12-28  
**Mục đích:** giúp agent tìm đúng module, symbol và test trước khi đọc code. Đây là chỉ mục điều hướng, không thay thế [yêu cầu sản phẩm](docs/REQUIRES.md).

## Bắt đầu nhanh

1. Đọc đúng phần liên quan trong [docs/REQUIRES.md](docs/REQUIRES.md).
2. Xác định module trong bảng dưới, tìm symbol cụ thể bằng code intelligence hoặc `rg`.
3. Đọc hàm/symbol, call site trực tiếp và test gần nhất; chỉ mở rộng trace khi cần.
4. Chạy test phù hợp với thay đổi. Không quét `data/`, `backup/`, `.env*`, `node_modules/` hoặc generated output để tìm hiểu nghiệp vụ.

## Cấu trúc repository

| Khu vực | Vai trò | Bắt đầu tra cứu |
|---|---|---|
| `apps/api/src/` | NestJS API và worker | `main.ts`, `app.module.ts`, `worker.ts` |
| `apps/api/prisma/` | PostgreSQL schema, migrations, permission catalog | `schema.prisma`, `permission-catalog.json`, `migrations/` |
| `apps/api/scripts/` | Seed, backup/restore, load test | `package.json` để xem lệnh chính thức |
| `apps/web/src/app/` | Next.js App Router pages | route `page.tsx` tương ứng |
| `apps/web/src/lib/` | API client và helper nghiệp vụ phía web | `crm-api.ts`, `crm-access.ts` |
| `apps/web/src/components/` | Component dùng chung và feature UI | tìm component theo tên/symbol |
| `docs/` | Yêu cầu tổng hợp và chỉ mục tài liệu | `REQUIRES.md`, `README.md` |

## API: module và điểm vào

| Chủ đề | Khu vực chính |
|---|---|
| Khởi động HTTP API | `apps/api/src/main.ts`, `app.module.ts` |
| Worker, queue và job nền | `apps/api/src/worker.ts`, `worker/`, `background-queue/` |
| Cấu hình runtime và health | `runtime-config/`, `health/` |
| Đăng nhập và session staff | `auth/` |
| Role, permission, branch, user và scope | `access-control/` |
| Audit | `audit/` |
| Khách hàng, trạng thái, trùng lặp, sản phẩm vay, yêu cầu và hợp đồng | `customers/` |
| Import khách hàng CSV/XLSX | `customer-imports/` |
| Kế hoạch, task, kết quả, xác minh, KPI và evidence | `plans/` |
| Dashboard và báo cáo | `dashboard/`, `reports/` |
| Notification và SSE | `notifications/` |

Trong một module API, trace theo thứ tự phù hợp với thay đổi: `*.controller.ts` → DTO/validation → `*.service.ts` → module/dependency → `*.spec.ts`. Không phải mọi module đều có đủ các lớp này.

## Web: route hiện có

Các page được quan sát trong `apps/web/src/app/`:

- `/`, `/login`, `/change-password`, `/profile`
- `/customers`, `/customers/statuses`, `/customers/import`
- `/loan-requests`, `/loan-products`, `/loan-contracts`
- `/plans`, `/plans/catalog`
- `/tasks`, `/tasks/calendar`
- `/dashboard`
- `/reports/summary`, `/reports/customers`, `/reports/plans`, `/reports/loans`, `/reports/tasks`
- `/staff`, `/branches`, `/roles`, `/audit`

API request và quyền UI thường nằm ở `apps/web/src/lib/crm-api.ts` và `crm-access.ts`; kiểm tra page/component gọi API trước khi sửa helper dùng chung. Quy tắc giao diện bổ sung nằm trong [apps/web/AGENTS.md](apps/web/AGENTS.md).

## Database và test

- Prisma schema: `apps/api/prisma/schema.prisma`.
- Permission catalog: `apps/api/prisma/permission-catalog.json`.
- Migration: `apps/api/prisma/migrations/`; không sửa migration đã áp dụng.
- Prisma Client được generate trong `apps/api/src/generated/`; không sửa code generated bằng tay.
- API unit tests đặt cạnh source dưới `apps/api/src/` với hậu tố `.spec.ts`; cấu hình Jest tại `apps/api/jest.config.cjs`.
- Web có typecheck/build scripts; `apps/web/package.json` hiện không khai báo test runner riêng.

## Lệnh thường dùng

Chạy từ repository root:

| Mục đích | Lệnh |
|---|---|
| Một API test cụ thể | `npm test --workspace @finance-crm/api -- src/customers/customers.service.spec.ts` |
| Toàn bộ API tests | `npm test --workspace @finance-crm/api` |
| API typecheck | `npm run typecheck --workspace @finance-crm/api` |
| Web typecheck | `npm run typecheck --workspace @finance-crm/web` |
| Kiểm tra Prisma schema | `npm run db:validate --workspace @finance-crm/api` |
| Typecheck cả hai workspace (kèm generate Prisma Client) | `npm run typecheck` |
| Build cả hai workspace (kèm generate Prisma Client) | `npm run build` |

`npm run db:migrate:dev`, `npm run db:migrate:deploy`, `npm run db:seed` và lệnh Docker có thể tác động database/môi trường. Đọc script và xác nhận đúng environment trước khi chạy; không chạy trên production nếu chưa được cho phép.

## Tìm kiếm tiết kiệm ngữ cảnh

- Symbol đã biết: dùng symbol lookup/usages trước khi tìm văn bản.
- Từ khóa nghiệp vụ: giới hạn vào module trong `apps/api/src/<module>/` hoặc route web tương ứng.
- Khi sửa API, đọc test gần nhất trước; tìm tất cả call site của symbol thay vì mở mọi service.
- Mở schema chỉ khi thay đổi chạm persistence hoặc data contract.
- Không đọc toàn bộ migration history; tìm migration gần nhất liên quan đến model/field.
- Không lấy số lượng route, test hoặc migration trong tài liệu này làm cam kết cố định; kiểm tra lại khi cần số liệu hiện hành.
