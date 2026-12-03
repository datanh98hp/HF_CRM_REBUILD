# P0-6 — Web nội bộ và mobile web/PWA

**Trạng thái (cập nhật 2026-12-03):** Đang triển khai; đã có 21 route `page.tsx`, gồm xác thực/hồ sơ, khách hàng/danh mục trạng thái/import, sản phẩm/hợp đồng, kế hoạch/catalog, công việc/lịch, nhật ký, báo cáo, nhân viên/chi nhánh/vai trò. Các lát cắt mới bao gồm dialog chi tiết khách hàng/kế hoạch/task trên mobile, danh sách chi nhánh/người dùng theo phạm vi, địa chỉ xuống dòng, trạng thái hợp đồng dùng chung và formatter tiền tệ bỏ `,00`. Đã có thông báo thao tác persist và SSE polling từ PostgreSQL cho nhân viên quản lý cấp trên, đánh dấu đã đọc và setting bật/tắt. Hệ thống không còn role, mock login hay customer-facing PWA cho CUSTOMER. Chưa có dashboard tổng quan hoàn chỉnh. P0-5 chat realtime đã bị bỏ khỏi phạm vi.

## Mục tiêu

Đưa các luồng API đã có vào giao diện web nội bộ; customer-facing web/PWA và native app không thuộc phạm vi hiện tại.

## Phạm vi

- Staff web: customer list/detail, tìm kiếm, phân công, loan request, plan/task, xác minh, import progress, dashboard theo scope.
- CUSTOMER role login, mobile web/PWA và customer-facing API đã bị loại khỏi phạm vi.
- UI role-aware lấy effective permissions từ API; mọi endpoint vẫn kiểm tra quyền độc lập.
- Responsive layout, keyboard access, trạng thái loading/error/403 và progress background jobs.

Lát cắt customer/loan staff hiện dùng bố cục danh sách cạnh chi tiết: tạo hồ sơ với chi nhánh trong phạm vi, đổi trạng thái có lý do, phân công ADVISING và xem lịch sử, rà soát ứng viên trùng không tự gộp, theo dõi yêu cầu vay và duyệt/từ chối hợp đồng. Quản lý chi nhánh hoặc người có quyền toàn cục hoàn tất hợp đồng tại màn `/loan-contracts`, nhập lý do để ghi lịch sử/audit; trạng thái OTP cũ cũng được hỗ trợ.

Giao diện quản trị truy cập hiện có các route riêng cho nhân viên, chi nhánh và vai trò/quyền; form tạo tài khoản/chi nhánh/vai trò mở trong modal. Trang nhân viên hiển thị chi tiết role và chi nhánh; cấp `MANAGE` từ danh sách nhân viên được chuyển qua luồng phân công quản lý chi nhánh, không dùng cấp grant thông thường. Ma trận role `ADMIN` hỗ trợ chọn/bỏ chọn toàn bộ quyền theo nhóm; `OPERATOR` được khóa. Trạng thái quy tắc quản lý chi nhánh được mô tả tại [P0-1](p0-1-access-control.md); hướng dẫn thao tác ở [Hướng dẫn sử dụng CRM](../user-guide.md).

## Tiêu chí hoàn tất

- Không hiển thị customer/contract từ API nếu user không có scope; kiểm thử trực tiếp endpoint khi bỏ qua UI.
- Import UI hiển thị trạng thái job, counts thành công/trùng/lỗi, lỗi theo dòng trong thời hạn lưu, và trạng thái blocked/loading/cleanup; không có preview hay bước xác nhận vì pipeline là auto-import.
- KPI chỉ hiển thị kết quả verified; filter và aggregates cùng scope với record gốc.
- Role và API mock `CUSTOMER` không còn tồn tại; luồng OTP CUSTOMER/PWA đã bị loại khỏi phạm vi hiện tại.
- Trang khởi tạo phản ánh đúng phạm vi: P0-5 chat realtime không thuộc MVP hiện tại, CRM ngoài để sau.

## Hướng dẫn triển khai Next.js

Trước khi sửa giao diện, đọc hướng dẫn Next.js hiện hành trong `node_modules/next/dist/docs/` như yêu cầu `apps/web/AGENTS.md`.
