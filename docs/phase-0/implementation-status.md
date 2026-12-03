# Finance CRM — Báo cáo triển khai nền tảng đầu tiên

> **Cập nhật trạng thái 2026-12-03 (đối chiếu mã nguồn và worktree hiện tại):** Báo cáo này là nguồn trạng thái duy nhất; các file kế hoạch P0 mô tả đặc tả, không thay thế báo cáo này.
>
> - **P0-0/P0-1:** Nền dữ liệu, auth, RBAC/audit và API quản trị đã có. Người có quyền `users.manage` toàn hệ thống có thể xóa mềm tài khoản khác; session bị thu hồi, tài khoản bị ẩn khỏi danh sách và dữ liệu liên kết/audit được giữ nguyên. Quyền thao tác vẫn phụ thuộc vào grants/scope được cấu hình và xác thực tại backend.
> - **Quản lý chi nhánh:** Chi nhánh được tạo chưa có quản lý nhưng phải ở trạng thái INACTIVE. Chỉ kích hoạt khi đã có quản lý đang hoạt động và cha (nếu có) ACTIVE. Cấp `MANAGE` chỉ qua luồng phân công quản lý; role grant thông thường không cấp được quyền này. Khi quản lý bị gỡ hoặc tài khoản quản lý bị vô hiệu hóa, chi nhánh cùng các hậu duệ ACTIVE tự chuyển INACTIVE, có audit.
> - **P0-2:** Baseline và phần mở rộng customer/loan đang hoạt động (catalog sản phẩm, công thức version bất biến, snapshot hợp đồng, bulk assignment, maker-checker, tài liệu hợp đồng, MinIO tuỳ chọn). Đã bổ sung các trường hồ sơ nullable CCCD, địa chỉ, quê quán, giới tính, nơi cấp; UI hiển thị ngày sinh `dd/MM/yyyy`, API giữ ISO. Migration `20261121170000_customer_optional_profile_fields` đã áp dụng trên PostgreSQL test cô lập và 5 cột mới đã được xác minh. Các fixture/grants nhánh demo chỉ cho demo; branch IDs và role grants đó **không** phải cấu hình production đã phê duyệt. Chính sách tài chính thực tế vẫn hoãn đến khi nhận tài liệu nguồn có thẩm quyền. Upload production fail-closed khi chưa có scanner. Có script backup/restore PostgreSQL mã hóa; chỉ kiểm tra crypto bằng dữ liệu tổng hợp, chưa tạo backup thật hoặc restore DB.
> - **P0-3:** API kế hoạch/task/kết quả theo phiên bản/xác minh có audit/KPI, danh mục KPI, duyệt/từ chối plan và bộ lọc kỳ KPI đã có; UI `/plans`, `/plans/catalog`, `/tasks`. Migration/seed đã áp dụng trên đúng database local dev/test; kiểm thử API/PostgreSQL P0-3 đạt 19 assertion. P0-3 **chưa có** API intake/download binary cho evidence (bảng `FileAsset`/`TaskResultEvidence` đã có và API chỉ liên kết metadata file `AVAILABLE`; không có endpoint nào tạo `FileAsset` trong code). UI end-to-end và dashboard KPI trực quan còn mở.
> - **P0-4:** Pipeline import đã có code đầy đủ: schema `CustomerImportBatch`/`CustomerImportRow`, RBAC `customers.import`, local temp storage trong `apps/api/import-customer-files`, ClamAV `INSTREAM` nội bộ, parser CSV/XLSX có resource cap, worker BullMQ, import atomic kèm dò trùng, audit chỉ giữ counts, UI `/customers/import`. Hai migration partial-row (`20261120121200`, `20261120161000`) và migration trường hồ sơ khách hàng (`20261121170000`) đã áp dụng trên PostgreSQL test cô lập. Integration mixed-row đã xác nhận 1 dòng hợp lệ, 1 dòng trùng và 1 dòng sai; 5 trường hồ sơ mới lưu đúng dữ liệu; batch terminal xóa staging/file key và hoàn tất `COMPLETED`. Chi tiết tại [P0-4](p0/p0-4-background-import.md).
> - **P0-5:** Bỏ khỏi kế hoạch triển khai hiện tại theo quyết định 2026-11-23. Không có `@WebSocketGateway`/socket.io server, model conversation/message trong `schema.prisma`, route hoặc component chat trong web. Tài liệu [P0-5](p0/p0-5-realtime-chat.md) chỉ giữ hồ sơ tương lai.
> - **P0-6:** Staff web đã có thêm nhật ký, lịch công việc, danh mục trạng thái khách hàng và báo cáo. Danh sách route thực tế trong `apps/web/src/app` gồm 21 route `page.tsx`, trong đó `/login`, `/change-password`, `/profile`, `/customers`, `/customers/import`, `/customers/statuses`, `/loan-products`, `/loan-contracts`, `/plans`, `/plans/catalog`, `/tasks`, `/tasks/calendar`, `/audit`, `/reports/*`, `/staff`, `/branches` và `/roles`. Không có CUSTOMER PWA/manifest/service worker. Xem [P0-6](p0/p0-6-web-pwa.md).
> - **P0-6 — cập nhật 03/12/2026:** Staff web hiện có thêm `/audit`, `/tasks/calendar`, `/customers/statuses` và các route báo cáo `/reports/summary`, `/reports/customers`, `/reports/plans`, `/reports/loans`; tổng cộng 21 route `page.tsx`. Khách hàng đã có danh mục trạng thái quản trị, số hợp đồng trong danh sách, dialog chi tiết mobile, địa chỉ tự xuống dòng, cảnh báo/hạn kế hoạch và bộ lọc theo phạm vi chi nhánh/người dùng. Trạng thái hợp đồng được đồng bộ qua một component dùng chung; hiển thị tiền tệ dùng formatter chung để loại bỏ phần thập phân `,00` không có ý nghĩa.
> - **Thông báo cấp trên — 03/12/2026:** mọi thao tác nhân viên có audit đều tạo notification cùng transaction; SSE `/notifications/stream` poll dữ liệu đã lưu trong PostgreSQL. Recipient là user ACTIVE có grant chi nhánh với quyền `roles.manage` phạm vi `BRANCH`; nếu chi nhánh chưa có grant quản lý như vậy thì fallback sang `Branch.managerUserId`. Luồng đi qua cả chi nhánh cha; setting bật/tắt áp dụng từng recipient. Danh sách chuông chỉ hiển thị tối đa 10 thông báo chưa đọc mới nhất; badge vẫn đếm toàn bộ thông báo chưa đọc. Thông báo khách hàng/hợp đồng mở trực tiếp đúng hồ sơ/đối tượng; notification-support migration đã áp dụng trên dev hiện tại và 6 notification cũ đã được xóa.
> - **Loại bỏ CUSTOMER / hoàn tất hợp đồng:** role `CUSTOMER`, mock token login, endpoint CUSTOMER loan/product/profile và endpoint hoàn tất OTP đã bị gỡ khỏi code; nhân viên có thể hoàn tất hợp đồng bằng quyền quản lý chi nhánh/toàn cục và phải ghi lý do.
> - **Quy mô code đã đối chiếu:** 28 migration Prisma; 37 model và 18 enum trong `schema.prisma`; 39 permission trong `permission-catalog.json`; 10 controller; 22 file `*.spec.ts` ở API; 21 route web.
> - **Kiểm tra chạy 2026-11-23 (DB test cô lập):** cả 3 migration đích đã áp dụng; migration `20261121170000` có đủ 5 cột; partial-row có cột retention và terminal constraint; integration P0-4 mixed-row đạt; 4 API suite tập trung đạt 37 test.
> - **Cấu hình production:** đã thêm Caddy reverse proxy trong Compose, `.env.prod` local được sinh với secret ngẫu nhiên và gitignore. Domain hiện còn là placeholder `crm.example.com`/`api.crm.example.com`; Compose và Caddyfile đã validate, chưa khởi production stack.
> - **Nhiều backend/worker:** production mặc định cấu hình 2 API replica và 2 BullMQ worker replica. Caddy round-robin tải tới API và kiểm tra `/ready`; số replica lấy từ `API_REPLICAS`/`WORKER_REPLICAS`. Script khởi production chặn placeholder domain/secret và chưa khởi stack.
> - **Cô lập môi trường:** cấu hình replica/scale chỉ nằm trong `docker-compose.prod.yml` và `.env.prod`; dev/test không định nghĩa deploy replica và giữ 1 API/1 worker.
> - **Production-local:** đã chạy chế độ production trên local bằng `.env.prod.local`, PostgreSQL/Redis volume riêng, 2 API replica, 2 worker replica và Caddy. Web/API dùng `https://localhost`; port `80` redirect sang HTTPS `443`; migration và bootstrap seed đã chạy; login bootstrap đã xác minh.
> - **HTTPS production-local:** Caddy local HTTPS dùng `tls internal`, origin duy nhất `https://localhost` trên port `443`. Caddy root CA có thể được trust bằng `npm run docker:prod-local:trust` trong PowerShell Elevated.
> - **Worktree:** thay đổi code và tài liệu của lượt này chưa commit.
> - **Còn mở:** nghiệm thu toàn bộ P0-6 (dashboard, UI end-to-end); áp dụng/kiểm chứng migration trên DB đích (lần deploy hiện tại chưa chạy được do credential DB trả P1000); grants/cây chi nhánh production; tài liệu chính sách tài chính; scanner/quarantine, retention/legal hold, RPO/RTO và restore verification.

**Ngày báo cáo gốc:** 2026-11-05 (phần "Đã triển khai" bên dưới giữ nguyên nội dung lịch sử của lượt đó).

**Phạm vi báo cáo gốc:** Khung API/web, nền P0-0 và code P0-1 cho identity/RBAC/audit theo yêu cầu Giai đoạn 0 đã xác nhận.

**Chuẩn bị P0:** Xem [kế hoạch triển khai tổng](p0-implementation-plan.md) và [mục lục các giai đoạn P0](p0/README.md) để biết thứ tự module, tiêu chí nghiệm thu và cổng dữ liệu thật.

**Yêu cầu được bổ sung sau scaffold:** Các mục CUSTOMER read-only/PWA bên dưới là lịch sử đặc tả; quyết định hiện hành đã loại bỏ CUSTOMER login, mock auth, customer-facing API/PWA và OTP completion endpoint. CRM vẫn lưu và quản lý customer records bằng tài khoản nhân viên. Import chạy nền, quy trình kế hoạch-task-KPI với phê duyệt plan và xác minh thủ công vẫn thuộc phạm vi. P0-5 chat realtime đã bị bỏ khỏi kế hoạch.

## Đã triển khai (báo cáo gốc 2026-11-05)

- Monorepo npm workspaces với API NestJS và web Next.js TypeScript.
- API REST có prefix `/api/v1` dành cho API nghiệp vụ, validation DTO toàn cục, OpenAPI tại `/api/docs` ngoài môi trường production.
- Prisma Client qua PostgreSQL driver adapter, Prisma schema/config và lệnh generate/validate/migrate; P0-1 có migration identity/access, P0-2 có migration nghiệp vụ đã kiểm tra trên PostgreSQL Docker test, P0-3 có migration plan foundation và migration đa chi nhánh/xóa mềm đã áp dụng trên PostgreSQL development.
- Redis/BullMQ queue và worker riêng; retry/backoff, concurrency cấu hình được, healthcheck job mẫu, dừng an toàn.
- Runtime config kiểm tra NODE_ENV, API_PORT, DATABASE_URL, REDIS_URL và WORKER_CONCURRENCY; secrets không được đưa vào log khởi động.
- P0-1 thêm schema Branch/User/Role/Permission/RolePermission/UserRoleGrant/AuthSession/AuditEvent và migration PostgreSQL khởi tạo.
- Auth staff có password hash scrypt, lockout tài khoản, access token ngắn hạn, refresh token opaque hashed/rotation/reuse detection trong HttpOnly cookie, đổi mật khẩu bắt buộc với tài khoản provision mới và revoke session khi disable user.
- Guard xác thực session PostgreSQL trên mỗi request; protected route thiếu permission metadata bị fail-closed. Role catalog cố định, role/grant thay đổi có kiểm tra delegation và audit cùng transaction.
- API quản trị chi nhánh, user, role/grant và audit; nhánh kế thừa quyền xuống descendants. Hiện không còn CUSTOMER token hay customer actor.
- Probe `GET /health` cho liveness và `GET /ready` kiểm tra PostgreSQL lẫn Redis; readiness trả thông báo lỗi an toàn.
- Giao diện khởi tạo bằng tiếng Việt nêu phạm vi CRM lõi đã được xác nhận, không hiển thị dữ liệu khách hàng giả.
- PostgreSQL và Redis local qua Docker Compose, chỉ bind cổng vào loopback; `.env.example` chứa placeholder và được gitignore khi sao chép.
- Ba unit test cho liveness/readiness đã chạy thành công sau khi chuyển readiness sang Prisma và Redis.
- Role ngoài OPERATOR được seed không quyền mặc định để chủ quản trị cấu hình; cây chi nhánh thật, grants/scope trên môi trường mục tiêu, scanner/retention vẫn cần thiết lập trước khi bật chức năng tương ứng.

## Bổ sung sau 2026-11-05 (đối chiếu code và DB test; cập nhật 2026-12-03)

- **Migration:** 28 migration, từ `20261105000000_p0_1_access_control` đến `20261203114500_notification_support`. Notification-support migration và migration xóa role/grant `CUSTOMER` đã áp dụng trên database dev hiện tại; các migration P0-2/P0-3/P0-4 nền cũng đã áp dụng trên dev/test. Hai migration partial-row P0-4 và migration trường hồ sơ đã áp dụng/kiểm chứng trên PostgreSQL test cô lập ngày 2026-11-23.
- **Schema:** 37 model, gồm user/notification setting/notification, customer/assignment/status history/duplicate, loan product + formula version, loan request/contract + status history + document + change history + OTP challenge legacy, plan/approval/branch/metric catalog/metric, task/assignment/result/verification, `FileAsset`/`TaskResultEvidence`, `CustomerImportBatch`/`CustomerImportRow`, `AuditEvent`.
- **Enum:** 18 enum, gồm `CustomerVerificationStatus`, `DuplicateReviewStatus`, `LoanProductStatus`, `PlanApprovalDecision`, `FileScanStatus`, `CustomerImportBatchStatus`, `CustomerImportRowStatus`, `CustomerImportDuplicateDecision`, `ContractOtpChallengeStatus`.
- **Permission:** 39 mục trong `apps/api/prisma/permission-catalog.json` (nhóm organization, identity, access-control, audit, customers, loans, loan-products, plans, tasks, kpi, reports).
- **API:** 10 controller — auth, access, customers (customer/loan-product/loan-request/loan-contract), customer-imports, plans, tasks, reports, notifications, capabilities, health. Không có controller chat.
- **Web:** 21 route `page.tsx`, gồm xác thực/hồ sơ, khách hàng/trạng thái/import, sản phẩm/hợp đồng, kế hoạch/catalog, công việc/lịch, nhật ký, báo cáo, nhân viên/chi nhánh/vai trò.
- **Cập nhật giao diện 03/12/2026:** chi tiết khách hàng mobile dùng dialog có nút đóng X; chi tiết kế hoạch mobile dùng dialog; task lịch mobile mở chi tiết trong dialog; danh mục trạng thái khách hàng có màu nền dùng chung; địa chỉ và địa chỉ chăm sóc cho phép xuống dòng; lịch kế hoạch hiển thị kế hoạch đến hạn; hết phiên tự đăng xuất và báo phiên hết hạn; danh sách phụ trách theo chi nhánh/người dùng có fallback tài khoản hiện tại; bộ lọc người dùng trên nhật ký hiển thị thành viên chi nhánh cho quyền `roles.manage`, còn quyền tư vấn chỉ thấy tài khoản hiện tại; chuông thông báo giới hạn 10 thông báo chưa đọc mới nhất; trạng thái hợp đồng đồng bộ qua component dùng chung; mọi giá trị tiền tệ chính bỏ phần thập phân `,00` không cần thiết.
- **Worktree:** các thay đổi code/tài liệu được liệt kê trong báo cáo này chưa commit, gồm fix scope `/access/users`, UI khách hàng/nhật ký/import/kế hoạch, đồng bộ trạng thái hợp đồng và formatter tiền tệ.
- **Chưa có trong code:** socket gateway/chat; PWA (manifest/service worker); dashboard tổng quan hoàn chỉnh; endpoint upload/download evidence cho task result; luồng nhân viên hoàn tất hợp đồng.

## Kiểm tra đã chạy

| Lệnh/kiểm tra | Kết quả |
|---|---|
| `npm install` (lượt nền trước) | Thành công; khi đó npm báo 26 advisory (5 low, 19 moderate, 2 high) |
| `npm run db:generate` | Thành công với Prisma Client 7.10.1 (lượt nền trước) |
| `npm run db:validate` | Thành công với schema P0-1; sau đó tiếp tục đạt qua các lượt P0-2/P0-3/P0-4 |
| `npm run typecheck` | Thành công cho API và web (các lượt P0-2/P0-3/P0-4 đã ghi nhận) |
| `npm run build` | Thành công cho NestJS API và Next.js web (các lượt đã ghi nhận) |
| P0-1 tests | 8 suite/49 test đạt (lượt P0-1) |
| P0-1 xóa mềm tài khoản (2026-11-23) | Prisma validate, API/web typecheck và build đạt; 2 suite/14 test đạt. Migration mới chưa áp dụng trên PostgreSQL. |
| P0-2 focused tests | 4 suite/37 test (2026-11-21); 10/10 customer/storage test (2026-11-19) |
| P0-3 integration | 19 assertion qua API/PostgreSQL trên DB test riêng |
| P0-4 API suite | 17 suite/108 test đạt trên stack test cô lập (lượt 2026-11-20) |
| `npm test --workspace @finance-crm/api` (host, lượt rà soát 2026-11-20) | 11/17 suite nạp được, 72 test đạt; 6 suite không nạp được do thiếu dependency trên host và Prisma Client cũ (xem ghi chú đầu báo cáo) |
| Kiểm tra cập nhật 2026-11-23 | 3 migration đích áp dụng trong stack test; 5 cột hồ sơ và constraint terminal xác minh; integration mixed-row P0-4 đạt; 4 suite/37 test đạt |
| Production-local 2026-11-23 | 23 migration áp dụng; seed bootstrap đạt; login bootstrap đạt; 2 API/2 worker healthy; web/API probe qua Caddy đạt |
| API self-only `/access/users` 2026-12-03 | Jest access-admin suite: 11/11 test đạt; API typecheck và Nest build đạt; fix phạm vi `OWN`/`ASSIGNED` đã được thêm test hồi quy |
| Web currency/status sync 2026-12-03 | Web typecheck và Next.js production build đạt; `git diff --check` đạt; đã đối chiếu route `/customers` và `/loan-contracts` trên trình duyệt đang đăng nhập |
| Thông báo theo quản lý chi nhánh 2026-12-03 | API typecheck và 27 test tập trung đạt; API container đã build lại, healthcheck 200; notification-support migration đã áp dụng; đã xác minh định tuyến theo grant quản lý chi nhánh trên dữ liệu dev và xóa 6 thông báo cũ. |
| `git diff --check` | Exit 0 sau nghiệm thu migration và tích hợp |

## Audit phụ thuộc và giới hạn

- Kiểm tra `npm audit --omit=dev` hiện báo **4 moderate** từ `shadcn@4.23.0 → ts-morph@26 → @ts-morph/common@0.27 → minimatch@10.2.6`. Npm chỉ đề xuất `shadcn@1.0.0` qua `npm audit fix --force` (breaking downgrade); không thực hiện và không đổi shadcn. Không có bản vá minimatch 10.x trong registry; nâng transitive lên minimatch 11 là major ngoài range khai báo của `@ts-morph/common`, nên chưa áp override chưa xác minh. Audit/install lượt này không xóa devDependencies và không tạo diff package-lock; manifest/lockfile được giữ nguyên.
- `npm install @nestjs/jwt@^11.0.2 --workspace @finance-crm/api` thất bại `EACCES` khi truy cập registry; manifest/lockfile không đổi. P0-1 dùng Node crypto cho HS256 và giữ kiểm thử bảo mật token thành việc còn lại.
- Lượt kiểm tra 2026-11-20 ghi nhận `node_modules` trên host thiếu `exceljs`, `unzipper`, `@aws-sdk/client-s3` và Prisma Client cũ. Sau đó Prisma generate và 4 suite tập trung/37 test đã đạt trên host; kết quả DB test được xác minh riêng 2026-11-23.
- Kết quả audit dependency được ghi nhận 2026-11-20; chưa chạy lại audit trong cập nhật trạng thái 2026-11-23.
- Upload contract document có local storage dev/test và MinIO/S3 tương thích tùy chọn; ClamAV quét nội dung trước khi ghi vào storage ở mọi môi trường. File nhiễm bị từ chối, không lưu; scanner lỗi/không sẵn sàng thì upload fail-closed. Import khách hàng tiếp tục quét ở staging riêng và xóa tệp sau xử lý. Chưa có cơ chế giữ quarantine để duyệt/phát hành lại.
- npm cảnh báo install scripts chưa được phê duyệt (gồm `@parcel/watcher`, `@scarf/scarf`, Prisma engines và tùy chọn native); Prisma client generation/typecheck/build vẫn chạy thành công trong môi trường toolbox.
- PostgreSQL backup/restore scripts dùng AES-256-GCM và đường dẫn `<repoRoot>/backup/`; crypto tests chỉ dùng payload tổng hợp trong memory. Chưa tạo backup thật, chưa restore DB và chưa xác minh recovery. RPO/RTO, retention/legal hold và restore verification chưa được chốt/triển khai.

## Chưa triển khai / còn chặn

- **P0-5 chat realtime:** bỏ khỏi kế hoạch hiện tại; không tạo mã nguồn, socket gateway, model conversation/message hay UI.
- **P0-4 bản mở rộng partial-row và hồ sơ khách hàng:** hai migration partial-row và migration `20261121170000_customer_optional_profile_fields` đã áp dụng/kiểm chứng trên PostgreSQL test cô lập; integration mixed-row đạt. Production chưa được migrate và chưa chạy restore/migration với dữ liệu thật.
- **P0-6:** dashboard tổng quan chưa hoàn chỉnh; CUSTOMER PWA/PWA shell đã bị loại khỏi phạm vi. Mobile dialog và các lát cắt staff cần kiểm thử end-to-end lại trên desktop/mobile. Sidebar hiển thị theo effective permissions nhưng không phải kiểm soát bảo mật.
- **Task evidence binary:** chưa có endpoint upload/download/xoá; `FileAsset` chỉ được liên kết metadata và hiện không có chỗ nào tạo bản ghi `FileAsset` trong code.
- **Production:** xác nhận/cấu hình ma trận role permission và cây chi nhánh trên PostgreSQL production; môi trường production chưa được migrate/seed trong bất kỳ lượt nào.
- **Chính sách tài chính:** đợi tài liệu nguồn có thẩm quyền trước khi công bố số tiền/lãi suất/dư nợ/lịch trả như thông tin tài chính đã phê duyệt.
- **File/PII:** import khách hàng và tài liệu hợp đồng đã quét trước khi xử lý/lưu; file nhiễm bị loại bỏ ngay. Binary task evidence chưa có luồng upload/download; quarantine lưu giữ để duyệt/phát hành lại, retention/legal hold, quyền xóa, RPO/RTO và diễn tập restore còn mở; chưa tạo backup thật.
- **Vận hành:** CI pipeline nằm ngoài phạm vi theo yêu cầu; vulnerability/container scan và migration/backup/restore checks chưa có.
- **Cấu hình còn thiếu:** dashboard KPI catalog/công thức/kỳ/quyền xuất, retention audit và điều kiện vận hành production.

## Kết luận trạng thái

P0-0, P0-1, P0-2, P0-3 và P0-4 có code cùng các mức kiểm chứng đã ghi nhận. Migration hồ sơ P0-2 và migration partial-row P0-4 đã áp dụng/kiểm chứng trên PostgreSQL test cô lập, integration mixed-row đạt. P0-5 đã bị bỏ khỏi kế hoạch hiện tại. P0-6 có 21 route staff, báo cáo/lịch/nhật ký/danh mục trạng thái khách hàng, dialog mobile và responsive đã được tiếp tục triển khai. Import khách hàng và tài liệu hợp đồng đã có quét ClamAV trước xử lý/lưu; file nhiễm bị loại bỏ, scanner lỗi thì fail-closed. Binary task evidence, quarantine lưu giữ để duyệt/phát hành lại, retention/legal hold, RPO/RTO và restore verification vẫn chưa triển khai. Hiện trạng worktree chưa commit và cần nghiệm thu lại các thay đổi mới; chưa có migration/seed production thật với dữ liệu thật và chưa có diễn tập backup/restore thật. Demo fixtures/grants không được xem là phê duyệt production; financial policy đợi tài liệu nguồn. **Hệ thống chưa production-ready.**
