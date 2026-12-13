# Kế hoạch triển khai P0

Các file dưới đây chia kế hoạch P0 thành từng giai đoạn triển khai độc lập. Thứ tự phụ thuộc: nền dữ liệu/worker → identity/RBAC → nghiệp vụ khách hàng → KPI → import → UI.

| Giai đoạn | Tên | Phụ thuộc chính | Tài liệu |
|---|---|---|---|
| P0-0 | Nền dữ liệu và worker | — | [Nền dữ liệu và worker](p0-0-data-foundation.md) |
| P0-1 | Tổ chức, auth, RBAC và audit | P0-0 | [Tổ chức, auth, RBAC và audit](p0-1-access-control.md) |
| P0-2 | Khách hàng, yêu cầu vay, hợp đồng và phân công | P0-0, P0-1 | [Khách hàng và nghiệp vụ vay](p0-2-customer-loan-workflow.md) |
| P0-3 | Kế hoạch, task, xác minh và KPI | P0-0, P0-1, P0-2 | [Kế hoạch, task và KPI](p0-3-plans-tasks-kpi.md) |
| P0-4 | Import khách hàng chạy nền (atomic theo lô dòng hợp lệ) | P0-0, P0-1, P0-2 | [Import nền](p0-4-background-import.md) |
| P0-6 | Web nội bộ và mobile web | API/nghiệp vụ P0 cần thiết; CUSTOMER PWA ngoài phạm vi hiện tại | [Web và PWA](p0-6-web-pwa.md) |

P0-0/P0-1 đã có nền mã nguồn và đã chạy trong stack Compose dev/test. Backend P0-2 đã hoàn thành code và đạt migration/seed/test trên PostgreSQL Docker test. P0-3 có API kế hoạch/task/kết quả/xác minh/KPI, UI `/plans`, `/plans/catalog`, `/tasks`, `/tasks/calendar` và evidence upload/download; ADMIN toàn cục có thể xóa attachment kèm audit. Luồng API/PostgreSQL đạt 19 assertion. P0-4 đã có pipeline import và partial-row. P0-6 đang triển khai từng lát cắt; tính đến 04/12/2026 có 21 route staff, sidebar/route lọc theo permission và scope. Còn mở: kiểm thử UI end-to-end đầy đủ, xác nhận storage/ClamAV/MinIO trên production và dashboard tổng quan. CUSTOMER PWA ngoài phạm vi; P0-5 bị bỏ khỏi kế hoạch theo quyết định 2026-11-23. Role hệ thống `MANAGE` không có quyền chức năng mặc định; database dev được xác nhận đã áp dụng 30/30 migration qua `.env.dev`, production chưa kiểm tra. CI pipeline được loại khỏi phạm vi theo yêu cầu hiện tại. Trạng thái chuẩn: [trạng thái code](../implementation-status.md); bối cảnh: [kế hoạch tổng](../p0-implementation-plan.md), [phạm vi MVP](../mvp-scope.md), [sổ quyết định](../decision-log.md).

P0-4 đã có đủ code: schema/RBAC, local temp storage, ClamAV nội bộ, upload/history/readiness API, parser CSV/XLSX, worker `customer-import.process`, import atomic kèm dò trùng và UI `/customers/import`; pipeline đã được nghiệm thu trên stack test cô lập. Bản mở rộng partial-row có 2 migration (`20261120121200`, `20261120161000`) và migration hồ sơ (`20261121170000`) đã áp dụng/kiểm chứng trên DB test ngày 2026-11-23; integration mixed-row đạt. Xem [trạng thái import nền](p0-4-background-import.md).
