# Yêu cầu Finance CRM

**Phiên bản:** Tái cấu trúc theo tài liệu Giai đoạn 0  
**Ngày cập nhật:** 2026-12-31
**Nguồn:** các tài liệu Giai đoạn 0 đã được hợp nhất vào tài liệu này.  
**Tính chất:** tài liệu yêu cầu tổng hợp hiện hành. Khi tài liệu nguồn khác nhau, mục “quyết định hiện hành” có ưu tiên cao hơn mô tả lịch sử hoặc phương án đề xuất.

## 1. Mục tiêu

Xây dựng CRM nội bộ cho nhân viên tư vấn và quản lý chi nhánh, tập trung vào:

- quản lý hồ sơ khách hàng tiềm năng;
- phân công tư vấn viên;
- theo dõi chăm sóc, follow-up và công việc;
- theo dõi yêu cầu vay, sản phẩm vay và hợp đồng vay;
- kế hoạch, task, kết quả và KPI đã xác minh;
- nhập dữ liệu khách hàng hàng loạt;
- báo cáo, nhật ký, thông báo và quản trị quyền trong phạm vi được cấp.

Hệ thống phải thực thi phân quyền, phạm vi dữ liệu và audit ở backend. Giao diện ẩn nút hoặc route không thay thế authorization.

MVP không được tự động quyết định khả năng phê duyệt khoản vay, tính lịch trả nợ chính thức hay công bố kết quả eligibility nếu quy tắc tài chính chưa được chủ tín dụng và Compliance duyệt.

## 2. Đối tượng sử dụng

### 2.1. Tài khoản nhân viên

- `OPERATOR`: quản trị nền tảng trong quyền được cấp.
- `ADMIN`: quản lý cấu hình nghiệp vụ và người dùng trong phạm vi được cấp.
- `MANAGE`: quản lý chi nhánh và nhân viên trong nhánh được gán.
- `ADVISING`: xử lý khách hàng được phân công, chăm sóc và công việc được giao.

Hệ thống không cung cấp tài khoản hoặc luồng đăng nhập `CUSTOMER`. Khách hàng là bản ghi nghiệp vụ do nhân viên quản lý.

### 2.2. Phạm vi dữ liệu

- `OWN`: tài nguyên do người dùng hiện tại sở hữu.
- `ASSIGNED`: tài nguyên được phân công cho người dùng hiện tại.
- `BRANCH`: tài nguyên thuộc chi nhánh được cấp.
- `ALL`: tài nguyên toàn hệ thống, chỉ cấp rõ ràng.

Scope phải kế thừa theo cây chi nhánh tổng → chi nhánh con. Permission cấp cho người dùng phải thuộc grantable set của người thao tác.

## 3. Phạm vi trong MVP

### 3.1. Xác thực và phiên nhân viên

Yêu cầu bắt buộc:

- đăng nhập bằng username/password;
- password hash an toàn;
- khóa tài khoản sau 5 lần đăng nhập sai;
- access token ngắn hạn;
- refresh token opaque, được hash và lưu trong cơ chế session;
- refresh rotation và phát hiện reuse;
- refresh token gửi qua HttpOnly cookie;
- yêu cầu đổi mật khẩu lần đầu;
- thu hồi session khi vô hiệu hóa tài khoản;
- đăng xuất khi phiên hết hạn;
- không cho API mock hoặc role `CUSTOMER` trở thành auth production;
- môi trường production không dùng giả lập authentication nghiệp vụ.

### 3.2. Tổ chức và phân quyền

- có thể tạo và quản lý cây chi nhánh tổng → chi nhánh con;
- chi nhánh chưa có người quản lý phải ở trạng thái `INACTIVE`;
- chi nhánh chỉ kích hoạt khi có quản lý đang hoạt động và chi nhánh cha, nếu có, đang hoạt động;
- không ngừng hoạt động chi nhánh khi còn chi nhánh con đang hoạt động;
- `MANAGE` chỉ gán qua luồng phân công quản lý chi nhánh, không cấp bằng role grant thông thường;
- role hệ thống `MANAGE` không có quyền chức năng mặc định;
- role tùy chỉnh chỉ dùng permission trong permission catalog và trong phạm vi được ủy quyền;
- role `OPERATOR` là role hệ thống được bảo vệ;
- user không được tự nâng quyền;
- mọi mutation permission/role/grant phải ghi audit trong cùng transaction;
- thu hồi quyền phải có hiệu lực theo consistency policy đã chọn;
- API quản trị phải kiểm tra quyền `action + resource scope`;
- route/sidebar chỉ là UX và không thay thế kiểm tra tại API.

Các permission và role được kiểm tra bởi:

- API;
- scope chi nhánh;
- tài nguyên khách hàng/hợp đồng/file/task/report;
- thao tác bulk và direct DTO;
- endpoint tìm kiếm, danh sách, chi tiết, cập nhật, xuất và tải file.

### 3.3. Hồ sơ khách hàng

Hồ sơ bắt buộc lưu:

- họ tên;
- số điện thoại;
- chi nhánh;
- provenance;
- trạng thái xác minh;
- lịch sử tạo/cập nhật.

Trường tùy chọn:

- email;
- ngày sinh;
- CCCD;
- địa chỉ;
- quê quán;
- giới tính;
- nơi cấp.

Quy tắc dữ liệu:

- CCCD lưu chuỗi để giữ số 0 đầu;
- giới tính chỉ nhận `Nam`, `Nữ`, `Khác`;
- ngày sinh hiển thị `dd/MM/yyyy`; API trao đổi ISO;
- không thu thập PII ngoài danh mục đã chấp thuận;
- phân biệt dữ liệu do khách hàng khai và dữ liệu đã xác minh;
- không đưa dữ liệu khách hàng thật vào fixture, log, test hoặc tài liệu.

Số điện thoại Việt Nam:

- chuẩn là 10 chữ số;
- bắt đầu bằng `0`;
- chữ số thứ hai thuộc `1–9`;
- bỏ khoảng trắng, dấu chấm, dấu gạch ngang và ngoặc;
- chuẩn hóa `+84`, `0084`, `84` thành dạng nội địa `0XXXXXXXXX`;
- số sai định dạng hoặc độ dài bị từ chối;
- không cần kiểm tra nhà mạng hoặc thuê bao đang hoạt động.

### 3.4. Trạng thái khách hàng

Catalog trạng thái vòng đời gồm:

- `NEW`;
- `ASSIGNED`;
- `CONTACTED`;
- `QUALIFIED`;
- `IN_PROGRESS`;
- `CONVERTED`;
- `CLOSED`.

Yêu cầu:

- cho phép chuyển linh hoạt theo sơ đồ workflow đã cấu hình;
- mỗi chuyển đổi bắt buộc có lý do theo yêu cầu của nhánh và audit;
- phân công khách hàng tự chuyển sang `ASSIGNED` khi trạng thái này đang hoạt động;
- không ghi lại chuyển đổi nếu hồ sơ đã ở `ASSIGNED`;
- `ASSIGNED` không được đổi tên, ngừng hoạt động hoặc xóa;
- `CONVERTED` không được ngừng hoạt động hoặc xóa;
- `CONVERTED` chỉ hợp lệ khi có hợp đồng vay đã tạo/liên kết trong CRM;
- cờ/hàng đợi rà soát trùng tách khỏi trạng thái vòng đời;
- cấu hình workflow không đổi trạng thái của hồ sơ đang có.

Hệ thống phải lưu lịch sử từ trạng thái cũ, trạng thái mới, actor, thời gian và lý do.

### 3.5. Phát hiện và rà soát trùng

Hệ thống cảnh báo khi:

- số điện thoại đã chuẩn hóa trùng;
- email đã chuẩn hóa trùng;
- họ tên chuẩn hóa và ngày sinh trùng, nếu cả hai dữ liệu đủ điều kiện.

Yêu cầu:

- không tự động gộp hồ sơ;
- người có quyền xác nhận thủ công kết quả trùng/không trùng;
- ghi lịch sử người xác minh, thời điểm và lý do;
- một quyết định có thể được cập nhật nhưng không xóa lịch sử trước đó;
- import không tạo candidate trùng mới;
- dòng trùng trong import bị bỏ qua và đếm.

### 3.6. Phân công khách hàng

- một khách hàng chỉ có một tư vấn viên phụ trách chính tại một thời điểm;
- phân công phải lưu lịch sử adviser cũ/mới, actor, thời gian và lý do;
- hỗ trợ phân công hàng loạt nhiều khách hàng cho một tư vấn viên;
- quản lý chi nhánh thấy tư vấn viên thuộc chi nhánh mình quản lý và các chi nhánh con, cùng tài khoản của mình nếu đang là tư vấn viên hoạt động;
- tối đa 100 khách hàng trong mỗi request phân công hàng loạt;
- toàn bộ request phải hợp lệ trước khi ghi;
- khách hàng hoặc tư vấn viên ngoài scope làm từ chối toàn bộ request;
- PostgreSQL phải ngăn nhiều tư vấn viên chính còn hiệu lực trên cùng khách hàng;
- phân công tự cập nhật trạng thái khách hàng sang `ASSIGNED`.

### 3.7. Chăm sóc và task

Chăm sóc khách hàng lưu tối thiểu:

- thời gian;
- kênh;
- nội dung;
- kết quả;
- tư vấn viên;
- bước tiếp theo.

Task hỗ trợ:

- trạng thái `OPEN`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`;
- loại gọi, nhắn tin, bổ sung hồ sơ và khác;
- người phụ trách;
- hạn xử lý;
- quá hạn tính theo due date, không lưu thành trạng thái riêng;
- lịch sử thay đổi, audit và thông báo.

### 3.8. Yêu cầu vay và hợp đồng

`LoanRequest` dùng cho intake/tracking:

- nhân viên ghi nhận theo yêu cầu khách hàng;
- lưu khách hàng, chi nhánh, sản phẩm tùy chọn, số tiền mong muốn, kỳ hạn và ghi chú;
- không tự tạo hợp đồng;
- không được coi là phê duyệt hoặc eligibility.

`LoanContract` là hồ sơ riêng:

- liên kết customer, yêu cầu vay và sản phẩm;
- lưu số hợp đồng, số tiền, kỳ hạn, khoản trả nếu công thức đã được duyệt, snapshot sản phẩm/công thức và trạng thái;
- không sửa hợp đồng cũ khi danh mục sản phẩm thay đổi;
- tạo hợp đồng phải kiểm tra điều kiện số tiền/kỳ hạn ở backend;
- nhân viên tạo hợp đồng phải qua người quản lý chi nhánh hoặc người có quyền toàn hệ thống duyệt;
- `ADMIN`/`OPERATOR` toàn hệ thống có thể duyệt hợp đồng do mình tạo;
- `MANAGE` chỉ duyệt trong chi nhánh được gán và không tự duyệt hợp đồng do mình tạo;
- duyệt hợp đồng hợp lệ tự chuyển khách hàng sang `CONVERTED`;
- người quản lý chi nhánh hoặc người có quyền toàn hệ thống hoàn tất hợp đồng đã duyệt;
- hoàn tất hợp đồng bắt buộc nhập lý do, lưu lịch sử và audit;
- không tạo chuyển trạng thái khách hàng mới nếu khách hàng đã là `CONVERTED`;
- dữ liệu OTP/challenge và trạng thái chờ xác nhận cũ chỉ được giữ để đọc lịch sử.

Không triển khai CUSTOMER role, mock CUSTOMER auth, CUSTOMER API, PWA hoặc OTP completion mới.

### 3.9. Sản phẩm vay

- sản phẩm có tên, mã viết tắt tùy chọn, loại gói, nguồn, mô tả, URL nguồn, kỳ hạn và giới hạn số tiền;
- sản phẩm có trạng thái `DRAFT`, `ACTIVE`, `INACTIVE`;
- công thức/version bất biến;
- không thực thi SQL/JavaScript hoặc biểu thức tùy ý do người dùng nhập;
- dùng decimal-safe arithmetic cho tiền;
- không công bố lãi suất, khoản trả hoặc điều kiện tài chính nếu chưa được chủ sở hữu có thẩm quyền duyệt;
- snapshot và formula version phải được giữ để tái tạo kết quả hợp đồng cũ;
- hiển thị sản phẩm theo permission/scope.

### 3.10. Kế hoạch, task, xác minh và KPI

Kế hoạch:

- có hạng mục, đơn vị đo, chỉ tiêu, chi nhánh và khoảng thời gian;
- tạo ở trạng thái `DRAFT`;
- gửi duyệt sang `PENDING_APPROVAL`;
- duyệt thành `ACTIVE` hoặc từ chối kèm lý do;
- người tạo không tự duyệt trừ khi có quyền hệ thống được cấp;
- chỉ kế hoạch đang hoạt động mới tạo task;
- sửa kế hoạch theo trạng thái và quyền được cấp;
- lưu trữ kế hoạch đang hoạt động theo luồng riêng.

Task:

- chọn một kế hoạch phù hợp;
- hỗ trợ giao một nội dung cho tối đa 100 nhân viên trong cùng chi nhánh;
- assignment, target, trạng thái và kết quả có thể khác nhau theo từng nhân viên;
- nhân viên nộp số thực đạt dạng số, unit, narrative và evidence;
- không nộp tiếp khi revision mới nhất đang chờ xác minh.

Trạng thái xác minh:

- `PENDING_VERIFICATION`;
- `VERIFIED`;
- `NEEDS_INFO`;
- `REJECTED`.

Yêu cầu:

- người nộp không tự xác minh;
- `NEEDS_INFO` và `REJECTED` bắt buộc lý do;
- lưu người xác minh, thời điểm, kết luận và lý do;
- thay đổi sau xác minh tạo revision điều chỉnh và audit;
- chỉ revision mới nhất đã `VERIFIED` được tính KPI;
- target/total/kết quả dùng kiểu số chính xác;
- task, kết quả, hạng mục, đơn vị và kỳ phải tương thích với plan;
- unit mismatch bị backend từ chối.

KPI:

- hỗ trợ tổng hợp theo toàn plan, tháng, quý hoặc năm;
- nhân viên scope `ASSIGNED` chỉ xem mục tiêu/kết quả của mình;
- dashboard và report phải dùng cùng scope và công thức với dữ liệu nguồn;
- timestamp lưu UTC và hiển thị `Asia/Ho_Chi_Minh`.

### 3.11. Import khách hàng nền

- route staff `/customers/import`;
- permission `customers.import`;
- chỉ nhận CSV/XLSX ≤20 MB;
- không nhận XLS/XLSM;
- chi nhánh bắt buộc trong scope;
- không có preview, mapping thủ công hoặc xác nhận toàn batch;
- quét ClamAV trước khi parse;
- nếu scanner không sẵn sàng, kết nối lỗi hoặc kết quả không hợp lệ thì fail-closed;
- upload được enqueue qua BullMQ và xử lý worker riêng;
- CSV giới hạn UTF-8, dấu phẩy và quoting chuẩn;
- XLSX không mã hóa, không macro, không external links và không đánh giá formula;
- parser giới hạn 10.000 dòng dữ liệu, 10 sheet, 100 MB sau giải nén, 1.000 ZIP entries;
- parse/validate tối đa 10.000 dòng trong bộ nhớ;
- các dòng hợp lệ ghi trong transaction `Serializable` atomic;
- transaction rollback toàn bộ dòng hợp lệ khi commit thất bại;
- dòng trùng hoặc lỗi validation bị bỏ qua và đếm riêng;
- lỗi tệp hoặc scanner dừng toàn batch;
- retry ở trạng thái `COMMITTING` chỉ cleanup/finalization, không import lại;
- batch state:
  `QUEUED → SCANNING → PROCESSING → COMMITTING → COMPLETED`;
- terminal ngoại lệ: `FAILED`, `CANCELLED`, `EXPIRED`;
- chi tiết lỗi chỉ giữ số dòng và mã lỗi whitelist tối đa 30 ngày;
- không lưu giá trị ô, PII, tên file, storage key hoặc hash sau khi terminal;
- audit chỉ lưu counts tổng hợp;
- tệp staging xóa sau xử lý thành công hoặc lỗi.

Các trường import dùng cùng validation, normalization và duplicate rules của P0-2.

### 3.12. File và lưu trữ

- lưu metadata, tài nguyên liên kết và quyền trong PostgreSQL;
- storage thực tế dùng local private hoặc S3-compatible qua abstraction;
- không dùng tên file do người dùng nhập để tạo storage path;
- file asset dùng ID do hệ thống tạo;
- tách thư mục cho task evidence, tài liệu hợp đồng và import;
- validate size, extension, MIME, chữ ký nội dung và quyền;
- quét malware trước khi lưu hoặc phát hành;
- file nhiễm bị loại bỏ, không giữ quarantine để duyệt/phát hành lại;
- scanner lỗi hoặc không sẵn sàng phải từ chối upload;
- tải xuống yêu cầu authentication, permission và resource scope;
- thay thế tài liệu giữ phiên bản cũ;
- xóa tài liệu là xóa mềm và ghi lịch sử;
- có thể cấu hình retention và cleanup;
- `legal hold` được tôn trọng;
- không dùng production data trong test.

Giới hạn hiện hành:

- task evidence: PDF/JPG/JPEG/PNG, tối đa 10 MB/file, tối đa 5 file và 25 MB/tổng trong một lần nộp;
- tài liệu hợp đồng: DOCX/PDF/PNG/JPG, tối đa 25 MB;
- customer import: CSV/XLSX, tối đa 20 MB;
- evidence có retention 31 ngày theo chính sách kế hoạch và worker cleanup mỗi giờ.

### 3.13. Web nội bộ

Giao diện staff Next.js cung cấp:

- đăng nhập và đổi mật khẩu;
- hồ sơ của tôi;
- quản trị nhân viên;
- quản trị chi nhánh;
- vai trò và permission;
- danh sách/chi tiết khách hàng;
- danh mục và workflow trạng thái khách hàng;
- import khách hàng;
- sản phẩm vay;
- yêu cầu vay;
- hợp đồng vay;
- kế hoạch và danh mục KPI;
- task, kết quả, xác minh và lịch công việc;
- nhật ký/audit;
- báo cáo;
- thông báo in-app/SSE.

Yêu cầu UI:

- responsive desktop/mobile;
- loading, empty, error, 403 và blocked state;
- tên route/menu phụ thuộc effective permission và scope;
- không hiển thị resource ngoài scope;
- dialog mobile dùng nút đóng rõ ràng;
- bộ chọn khách hàng không mất lựa chọn khi chuyển trang;
- tài liệu, KPI và trạng thái đồng bộ giữa các màn.

### 3.14. Thông báo

- thông báo thao tác lưu trong PostgreSQL;
- SSE/in-app notification;
- mọi thao tác staff có audit tạo thông báo cùng transaction;
- recipient bao gồm người quản lý chi nhánh có quyền `roles.manage` và quản lý cấp cha;
- fallback recipient là `Branch.managerUserId`;
- người nhận có thể bật/tắt thông báo;
- chuông hiển thị tối đa 10 thông báo chưa đọc mới nhất;
- badge đếm toàn bộ thông báo chưa đọc;
- notification mở đúng hồ sơ/hợp đồng/task liên quan.

### 3.15. API và kiến trúc

- REST NestJS modular monolith;
- prefix `/api/v1`;
- PostgreSQL + Prisma là nguồn dữ liệu nghiệp vụ;
- Redis chỉ dùng queue/cache/transport, không là nguồn dữ liệu duy nhất;
- OpenAPI cập nhật theo API;
- validation DTO tại boundary;
- phân trang cursor hoặc offset theo hợp đồng module;
- request/correlation ID;
- stable error codes;
- xử lý 401/403/404/409/422/5xx nhất quán;
- không trả stack trace, secret, password hash hoặc ORM object;
- bảo vệ search/list/export khỏi scope bypass và resource exhaustion;
- idempotency cho operation tạo có thể retry;
- migration chạy một lần trong controlled job, không chạy cùng lúc trong mọi API replica;
- `/health` và `/ready` không lộ thông tin kết nối;
- worker dùng retry/backoff và graceful shutdown.

## 4. Ngoài phạm vi MVP hiện tại

- chat realtime/gateway/socket;
- CUSTOMER PWA hoặc mobile app;
- CUSTOMER login/API/mock auth;
- OTP xác nhận CUSTOMER;
- máy tính lịch trả nợ chính thức;
- tự động approval/rejection khoản vay;
- credit check/thẩm định tự động;
- CRM ngoài và webhook công khai;
- transactional outbox và replay tích hợp ngoài;
- báo cáo tùy biến;
- data warehouse;
- phân tích dự báo;
- HA/multi-region;
- cam kết RPO/RTO khi chưa được duyệt;
- native mobile app;
- export dữ liệu hàng loạt tới khi chủ dữ liệu xác nhận quyền/trường/mục đích.

## 5. Tiêu chí nghiệm thu

MVP được xem là hoàn tất khi:

- RBAC và data scope hoạt động ở backend cho mọi API chính;
- không tồn tại privilege escalation hoặc IDOR giữa customer, contract, file, task, plan và report;
- role và grant mutation cùng audit trong transaction;
- customer lifecycle, duplicate review, assignment và contract state có lịch sử;
- `CONVERTED` không thể đạt nếu không có hợp đồng liên kết;
- phân công hàng loạt có kiểm tra all-or-nothing;
- kế hoạch/task/KPI chỉ tính revision `VERIFIED`;
- import CSV/XLSX chạy nền, atomic và không nhập dòng trùng/lỗi;
- file evidence/import/contract được quét và lưu theo quyền;
- API, web và database migration có kiểm thử tương ứng;
- dashboard và report reconciled với dữ liệu nguồn;
- email/số điện thoại/tên/ngày sinh được chuẩn hóa nhất quán;
- không dùng dữ liệu thật trong fixture/test/log;
- production cổng dữ liệu thật chưa mở cho tới khi cấu hình/quyền/retention được duyệt;
- migration/seed không được chạy trên production nếu chưa được xác nhận.

## 6. Cấu hình và quyết định còn mở

Trước khi bật tính năng tương ứng, các chủ sở hữu phải cung cấp:

- cây chi nhánh production và role grants thực tế;
- danh mục KPI/hạng mục/đơn vị/chỉ tiêu và công thức;
- kỳ báo cáo, timezone và quyền xem/xuất;
- SLA, khoảng reminder và notification policy;
- policy retention của audit và từng loại file;
- người được quyền xóa file và quy trình legal hold;
- scanner production, ClamAV capacity và quy trình vận hành;
- MinIO/S3/volume production bền vững và quy trình restore;
- quy tắc tài chính, lãi suất, phí, kỳ hạn và amortization;
- nơi lưu dữ liệu, residency, chuẩn tuân hợp và retention;
- topology production, replica, ngân sách, RPO/RTO và monitoring;
- owner incident và backup/restore drill;
- danh mục kênh chăm sóc và trường nội dung cần lưu;
- quy trình sửa kết quả sau xác minh.

Các giá trị trên không được suy ra hoặc mặc định thành dữ liệu tài chính/tuân thủ production.

## 7. Tình trạng triển khai được ghi nhận trong nguồn

Thông tin triển khai bên dưới được rà lại theo mã nguồn ngày 2026-12-31. Đây không phải xác nhận trạng thái database, cấu hình hoặc runtime.
- P0-0/P0-1/P0-2/P0-3/P0-4 có mã nguồn và mức kiểm chứng đã ghi nhận;
- P0-5 bị loại khỏi kế hoạch hiện tại;
- Web staff có 24 route page gồm dashboard, khách hàng, import, sản phẩm/hợp đồng vay, kế hoạch/task, báo cáo và quản trị. Dashboard page tồn tại; kiểm thử end-to-end/runtime vẫn cần xác minh riêng;
- CUSTOMER PWA, mock auth và OTP completion đã bị loại khỏi phạm vi;
- production chưa chạy migration/seed/grants xác nhận;
- backup/restore đã chạy trên DB dev/test cô lập, chưa nghiệm thu production;
- file evidence, contract document và import đã có cơ chế quét ở code, còn cần xác nhận production storage/scanner;
- hệ thống chưa được xem là production-ready cho tới khi các cổng còn mở được nghiệm thu.

## 8. Nguồn và phạm vi tài liệu

Yêu cầu này được tổng hợp từ phạm vi MVP, sổ quyết định, hướng dẫn sử dụng, kế hoạch P0 và các tài liệu P0-0 đến P0-6 của Giai đoạn 0. Các tài liệu chi tiết đó đã được hợp nhất vào file này; chúng không còn là phụ thuộc để đọc yêu cầu hiện hành.
