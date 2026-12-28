# Finance CRM — hướng dẫn cho AI agent

## Nguồn sự thật

- Làm theo yêu cầu rõ ràng của người dùng trong lượt hiện tại.
- [docs/REQUIRES.md](docs/REQUIRES.md) là nguồn yêu cầu/phạm vi sản phẩm hiện hành.
- Mã nguồn, Prisma schema/migrations và test phản ánh trạng thái triển khai thực tế; không suy ra đã triển khai chỉ từ tài liệu.
- [CODEMAP.md](CODEMAP.md) chỉ là bản đồ điều hướng, không phải đặc tả nghiệp vụ.
- File này chỉ đặt nguyên tắc chung. Khi phạm vi mâu thuẫn, theo yêu cầu đã duyệt trong `docs/REQUIRES.md`; khi mô tả hành vi thực tế, xác minh code và test.

## Phạm vi sản phẩm hiện hành

- CRM nội bộ, chỉ tài khoản nhân viên `OPERATOR`, `ADMIN`, `MANAGE`, `ADVISING`.
- Khách hàng là hồ sơ nghiệp vụ, không có CUSTOMER login, customer-facing API/PWA hoặc OTP completion.
- Chat realtime không thuộc phạm vi đang triển khai.
- Không tự đặt quy tắc pháp lý/tài chính, eligibility, lãi suất, phí hoặc lịch trả nợ chính thức.
- Chỉ mở rộng các phạm vi ngoài trên khi người dùng yêu cầu và tài liệu yêu cầu được cập nhật.

## Kiến trúc

- Backend: NestJS modular monolith, REST `/api/v1`.
- Web: Next.js + TypeScript; đọc `apps/web/AGENTS.md` và hướng dẫn Next.js cài trong workspace trước khi sửa giao diện.
- PostgreSQL/Prisma là nguồn dữ liệu nghiệp vụ; Redis dùng cho queue/cache, không là nguồn dữ liệu bền vững duy nhất.
- Giữ ranh giới module; dùng service/interface công khai thay vì truy cập repository chéo module.

## Cách làm việc

- Kiểm tra worktree trước khi sửa; giữ nguyên thay đổi có sẵn của người dùng.
- Tìm symbol và đọc phạm vi nhỏ: hàm cần sửa, call site trực tiếp, DTO/controller/module liên quan và test gần nhất. Không dump toàn repo hay file lớn nếu chưa cần.
- Ưu tiên code intelligence, symbol lookup và tìm kiếm theo thư mục hẹp; chỉ mở rộng khi trace phụ thuộc yêu cầu.
- Thay đổi nhỏ, đúng phạm vi; tái sử dụng pattern hiện có. Không thêm abstraction/dependency nếu chưa cần.
- Không bỏ qua lỗi, tạo fallback thành công giả, nới lỏng test hoặc che lỗi bằng catch rộng.
- Không đọc hoặc đưa `data/`, `backup/`, `.env*`, credentials hay dữ liệu khách hàng vào ngữ cảnh trừ khi task thực sự cần và được cho phép. Không gửi mã nguồn/secret tới dịch vụ bên thứ ba.

## Bảo mật và dữ liệu

- API phải kiểm tra permission và resource scope ở backend; ẩn route/nút trên UI không phải kiểm soát bảo mật.
- Dùng permission key trong `apps/api/prisma/permission-catalog.json`; không nhận permission tùy ý từ client hoặc cho actor tự nâng quyền.
- Xác định owner, assignee và branch từ dữ liệu đã đọc ở backend; không xem ID client gửi là bằng chứng quyền.
- Kiểm tra cả thao tác bulk, tìm kiếm, tải file và đường truy cập thay thế để ngăn IDOR.
- Thay đổi quyền và nghiệp vụ nhạy cảm cần audit an toàn, cùng transaction khi phù hợp. Không ghi secret hoặc PII không cần thiết vào log/test/fixture.
- File phải private, được kiểm tra kích thước/loại/chữ ký và quét trước khi dùng; fail-closed nếu scanner bắt buộc không sẵn sàng. Mỗi thao tác file cần authorization theo tài nguyên.
- Dùng decimal-safe arithmetic cho tiền. Không công bố phép tính như kết quả chính thức nếu quy tắc chưa được duyệt.

## API, database và frontend

- Validate DTO tại boundary; cập nhật OpenAPI khi đổi hợp đồng API.
- Giữ error code/HTTP semantics nhất quán; response không chứa ORM object, secret, stack trace hay dữ liệu ngoài allowlist.
- Mọi thay đổi schema cần Prisma migration, ràng buộc/index phù hợp và kiểm tra tương thích; không sửa migration đã áp dụng nếu chưa có kế hoạch phục hồi được duyệt.
- Migration/seed production chỉ chạy khi có phê duyệt rõ ràng; không chạy production để “kiểm tra”.
- Frontend phải xử lý loading/error/403/empty state và giữ permission gating; backend vẫn là ranh giới bảo mật.

## Kiểm thử và báo cáo

- Chạy test hẹp nhất bao phủ thay đổi, rồi typecheck/build khi phù hợp; lệnh chính xác nằm trong [CODEMAP.md](CODEMAP.md).
- Không tuyên bố test, migration, audit hay deploy thành công nếu chưa chạy và xem kết quả.
- Báo cáo bằng tiếng Việt: tóm tắt thay đổi, file đã sửa, lệnh/kết quả kiểm tra, điều chưa chạy và rủi ro còn lại.
- Với yêu cầu phụ thuộc cấu hình hoặc quyết định nghiệp vụ chưa có trong `docs/REQUIRES.md`, nêu rõ điểm chặn thay vì tự bịa giá trị.
