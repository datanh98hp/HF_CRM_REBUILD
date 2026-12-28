# API workspace guidance

- Đọc [hướng dẫn chung](../../AGENT.md), [yêu cầu sản phẩm](../../docs/REQUIRES.md) và [bản đồ mã nguồn](../../CODEMAP.md); chỉ nạp phần liên quan task.
- Giữ NestJS module boundaries. Thay đổi API thường cần kiểm tra controller, DTO, service, permission metadata, OpenAPI và test gọi trực tiếp.
- Dùng service/policy hiện có cho authorization; kiểm tra resource scope từ dữ liệu backend, không tin ID gửi từ client.
- Viết test cạnh module trong `src/**/*.spec.ts`; ưu tiên chạy file test liên quan trước.
- Nếu đổi Prisma model, cập nhật schema và migration mới; không sửa code trong `src/generated/`.
- Dùng lệnh validation theo [CODEMAP.md](../../CODEMAP.md). Không chạy migration hoặc seed lên production nếu chưa được cho phép.
