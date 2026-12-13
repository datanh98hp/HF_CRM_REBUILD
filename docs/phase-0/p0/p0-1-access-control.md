# P0-1 — Tổ chức, auth, RBAC và audit

**Trạng thái (cập nhật 2026-12-04):** Backend auth/RBAC/audit và giao diện quản trị truy cập đã được triển khai từng phần. Role editor chuẩn hóa ma trận permission/scope; tài khoản có thể được xóa mềm bởi người có quyền toàn hệ thống, thu hồi session và ghi audit. Role hệ thống `MANAGE` hiện không seed quyền chức năng mặc định; grants chức năng phải được cấp bằng role tùy chỉnh. `prisma migrate status` với `.env.dev` xác nhận cả hai migration dọn grants đã áp dụng trên database dev (30/30, up to date); trạng thái production chưa kiểm tra. P1000 trước đó do chạy lệnh host không nạp `.env.dev` và rơi về URL fallback. Sidebar và route ẩn tính năng theo permission cùng scope (ví dụ `roles.read` ở `ALL`); đây chỉ là UX, API vẫn là lớp kiểm soát. API tests, Prisma validate, web typecheck/build đạt theo lượt kiểm tra gần nhất; repo chưa có suite integration/security riêng cho P0-1. Còn cổng security/production và xác nhận cấu hình môi trường thật.

## Mục tiêu

Tạo identity và quyền backend trước khi mở bất kỳ API nghiệp vụ nào có dữ liệu khách hàng.

## Phạm vi

- Cây `BRANCH` tổng → chi nhánh con và người dùng thuộc đơn vị.
- Role chuẩn `OPERATOR`, `ADMIN`, `MANAGE`, `ADVISING`; role tùy chỉnh chỉ ghép permission từ catalog và grantable set.
- `MANAGE` là role định danh quản lý chi nhánh nhưng không cấp permission chức năng mặc định; quyền quản lý cần được cấu hình qua role tùy chỉnh. Seed đã cập nhật; hai migration `20261204102200_remove_loan_products_manage_from_manage_role` và `20261204104800_clear_default_manage_permissions` đã được xác nhận trên database dev, chưa kiểm tra production.
- Permission theo nhóm chức năng × scope `OWN`, `ASSIGNED`, `BRANCH`, `ALL` × node tổ chức.
- Quyền `permissions.delegate` tách riêng tập quyền được ủy quyền: global delegate có thể cấu hình catalog; branch delegate chỉ cấp scope tối đa trong node/descendants được giao, không cấp `ALL`.
- Đăng nhập/session nhân viên theo baseline auth trong `AGENT.md`.
- Actor context, API `/api/v1/auth/me`, backend policy guards, permission delegation và audit.
- Role và luồng đăng nhập/mock token `CUSTOMER` đã bị loại bỏ khỏi hệ thống; API access token chỉ chấp nhận actor `STAFF`.
- Login nhân viên bằng username/password; password hash scrypt, lockout sau 5 lần sai, access token ngắn hạn, refresh token opaque được hash/lưu DB, xoay vòng và phát hiện reuse; refresh token chỉ gửi qua HttpOnly cookie.
- Provisioning operator lần đầu qua seed command; catalogue quyền cố định trong repository, không nhận định nghĩa quyền từ client.
- API quản trị có scope cho branch, user, role/grant và audit; mọi mutation ghi audit event cùng transaction.
- `DELETE /api/v1/access/users/:userId` cho phép người có `users.manage` scope `ALL` xóa mềm tài khoản khác. Tài khoản được đánh dấu `deletedAt`, chuyển sang `DISABLED`, ẩn khỏi danh sách, mất hiệu lực mọi session; nếu đang quản lý chi nhánh thì liên kết quản lý bị gỡ và nhánh ACTIVE cùng hậu duệ chuyển INACTIVE. Bản ghi người dùng và role grants được giữ để bảo toàn lịch sử; username vẫn được giữ duy nhất.

## Tiêu chí hoàn tất

- Mỗi endpoint được bảo vệ kiểm tra permission và resource scope ở backend.
- Không thể tự nâng quyền hoặc cấp quyền ngoài tập được ủy quyền; role system được bảo vệ.
- Ghi thay đổi permission/role và audit trong cùng transaction; thu hồi quyền có hiệu lực theo consistency policy đã chọn.
- Có kiểm tra chéo scope chi nhánh, tài nguyên người khác, admin bị giới hạn, role escalation và IDOR.
- Giao diện ẩn chức năng không được xem là kiểm soát bảo mật.
- Chưa đạt tiêu chí nghiệm thu cho đến khi unit/integration/E2E security tests và migration được chạy trên PostgreSQL.

## Cấu hình còn cần

Nạp cây chi nhánh thật, role grants và danh sách permission có thể ủy quyền. Không dùng cấu hình giả định làm quyền production.

## API code đã thêm

- `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/password`, `GET /api/v1/auth/me`.
- Role `CUSTOMER` không còn là role nhân viên và không có luồng đăng nhập/mock token. Token truy cập chỉ chấp nhận actor `STAFF`; migration loại role/grant `CUSTOMER` khỏi dữ liệu.
- `/api/v1/access/permissions`, `/roles`, `/branches`, `/users`, `/role-grants`, `/audit-events` và các thao tác ghi tương ứng. Route không có permission metadata bị từ chối mặc định.
- Gán `MANAGE` chỉ qua `PUT /api/v1/access/branches/:branchId/manager`; API cấp grant thông thường từ chối `MANAGE`. Thao tác phân công yêu cầu `branches.manage` phạm vi `ALL`, tài khoản quản lý đang hoạt động và đủ điều kiện; chi nhánh cha phải hoạt động. Phân công tạo grant gắn đúng chi nhánh và kích hoạt chi nhánh.
- Sidebar và các route frontend yêu cầu quyền/scope khớp với API đích; ví dụ trang Vai trò và danh sách permission cần quyền tương ứng ở scope `ALL`. Việc ẩn menu không thay thế authorization phía API.
- Chi nhánh có thể tồn tại chưa có quản lý nhưng phải ở trạng thái `INACTIVE`. Chuyển sang `ACTIVE` yêu cầu người quản lý đang hoạt động và chi nhánh cha (nếu có) đang hoạt động. Một chi nhánh đang hoạt động không thể bị ngừng hoạt động thủ công khi còn chi nhánh con hoạt động.
- Thu hồi grant `MANAGE` có thể thực hiện qua API thu hồi grant bởi quản trị viên toàn hệ thống đủ quyền. Khi gỡ người quản lý hoặc vô hiệu hóa tài khoản đang quản lý, hệ thống bỏ liên kết quản lý, ngừng hoạt động chi nhánh và toàn bộ hậu duệ đang hoạt động trong cùng transaction; mỗi trạng thái thay đổi được ghi audit.
- Scope `BRANCH` kế thừa xuống hậu duệ bằng quan hệ parent-child. Các module nghiệp vụ phải gọi `assertResourceAccess` với owner/assignee/branch đã đọc từ DB; không dùng ID do request gửi lên làm bằng chứng quyền.

## Cấu hình/setup còn lại

- Đặt `AUTH_ACCESS_TOKEN_SECRET` riêng từng môi trường, tối thiểu 32 ký tự ngẫu nhiên; không dùng giá trị mẫu.
- Đặt `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_DISPLAY_NAME`, `BOOTSTRAP_ADMIN_PASSWORD` (tối thiểu 16 ký tự) chỉ trong secret store/.env cục bộ.
- Sau migration, chạy `npm run db:seed` để nạp permission catalog/system roles và bootstrap operator. Các role nghiệp vụ ngoài operator không được cấp quyền mặc định; operator cần cấu hình role permission theo ma trận đã duyệt trước khi mời người dùng.
- Login nhân viên hiện dùng username/password như mặc định kỹ thuật; OTP provider CUSTOMER chưa cấu hình và không được giả lập thành auth production.
- Login limiter hiện là bộ đếm theo IP trong từng process cộng lockout theo tài khoản; trước production nhiều replica cần cấu hình rate limit tại reverse proxy/gateway và trust-proxy theo topology thực tế.
- JWT HS256 ký/xác minh bằng `node:crypto` với algorithm cố định, issuer/audience/expiry; cần unit/security review riêng trước production. Cài `@nestjs/jwt` bị registry từ chối trong môi trường này nên không thêm dependency ngoài.
- Docker Compose chạy migration một lần trước API/worker. Seed operator không chạy tự động: sau khi cấu hình các giá trị bootstrap trong `.env`, chạy `docker compose --profile ops run --rm seed`. Thông tin bootstrap chỉ được truyền vào container seed một lần.
