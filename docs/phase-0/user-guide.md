# Hướng dẫn sử dụng CRM

Tài liệu này mô tả các luồng hiện có trong ứng dụng nội bộ. Quyền thao tác thực tế phụ thuộc vào quyền và phạm vi chi nhánh của tài khoản; việc ẩn nút trên giao diện không thay thế kiểm tra quyền ở API.

## Tài khoản nhân viên và vai trò

Nếu phiên đăng nhập hết hạn, hệ thống tự đăng xuất và chuyển về `/login`, hiển thị thông báo: “Phiên đăng nhập hết hạn, vui lòng đăng nhập lại”.

1. Mở **Người dùng** để xem tài khoản, vai trò, chi nhánh áp dụng và trạng thái.
2. Chọn **Tạo mới** để tạo tài khoản nhân viên. Tài khoản mới cần đổi mật khẩu khi đăng nhập lần đầu.
3. Dùng **Cấp thêm vai trò** trên dòng nhân viên để thêm vai trò trong phạm vi được ủy quyền. Chọn **Toàn hệ thống** chỉ khi tài khoản hiện tại có quyền cấp phạm vi đó.
4. Thu hồi vai trò bằng nút `×` cạnh vai trò. Một số vai trò có ràng buộc quản trị riêng; API có thể từ chối thao tác nếu tài khoản hiện tại không đủ quyền.
5. Dùng nút trạng thái để vô hiệu hóa hoặc kích hoạt tài khoản; thao tác yêu cầu lý do. Vô hiệu hóa sẽ thu hồi các phiên đăng nhập đang hoạt động.

### Cấp vai trò Quản lý chi nhánh

Vai trò `MANAGE` không được cấp như một role grant thông thường và không thể chọn làm vai trò ban đầu khi tạo tài khoản. Để phân công:

1. Tạo tài khoản nhân viên trước và bảo đảm tài khoản đang hoạt động.
2. Mở **Chi nhánh**, tìm chi nhánh cần quản lý và chọn **Gán quản lý** hoặc **Đổi quản lý**.
3. Chọn tài khoản đủ điều kiện. Tài khoản khách hàng, tài khoản vận hành hệ thống, tài khoản không hoạt động hoặc tài khoản tư vấn ở chi nhánh khác không được phân công.
4. Việc phân công tạo grant `MANAGE` cho đúng chi nhánh và kích hoạt chi nhánh. Với chi nhánh con, chi nhánh cha phải đang hoạt động.

Muốn thu hồi vai trò Quản lý, dùng nút `×` cạnh vai trò `MANAGE` trong danh sách nhân viên. Thao tác này chỉ dành cho quản trị viên toàn hệ thống. Khi quản lý bị gỡ hoặc tài khoản quản lý bị vô hiệu hóa, chi nhánh đó chuyển sang **Ngừng hoạt động**; các chi nhánh con đang hoạt động cũng chuyển sang ngừng hoạt động. Các thay đổi được ghi audit.

## Chi nhánh

- Chi nhánh có thể được tạo khi chưa có người quản lý, nhưng chưa thể hoạt động.
- Chỉ kích hoạt được chi nhánh khi đã có người quản lý đang hoạt động và chi nhánh cha (nếu có) cũng đang hoạt động.
- Không thể tự ngừng hoạt động một chi nhánh khi còn chi nhánh con đang hoạt động. Khi người quản lý bị gỡ, hệ thống tự ngừng hoạt động cả nhánh con đang hoạt động để giữ cây tổ chức nhất quán.
- Người có quyền toàn hệ thống có thể phân công hoặc đổi người quản lý. Người được chọn cần là tài khoản nhân viên đang hoạt động và không có vai trò không đủ điều kiện.

## Vai trò và quyền

Trang **Vai trò & quyền** dùng để xem hoặc cấu hình role tùy chỉnh và các permission/scope trong phạm vi được cấp. Với role `ADMIN`, có thể chọn/bỏ chọn toàn bộ quyền theo từng nhóm chức năng. `OPERATOR` là role hệ thống được bảo vệ, không chỉnh sửa ma trận tại trang này. Role hệ thống `MANAGE` không có quyền chức năng mặc định; để quản lý chi nhánh thấy và dùng một chức năng, cấp quyền cần thiết qua role tùy chỉnh cho tài khoản đó. Chỉ cấp quyền mà người thao tác có thẩm quyền ủy quyền; thay đổi role và grant được kiểm tra tại backend và ghi nhận audit.

## Khách hàng và hồ sơ

Trang **Khách hàng** cung cấp các thao tác trong phạm vi được cấp quyền, bao gồm tìm kiếm và quản lý hồ sơ. Chỉ tài khoản nhân viên đăng nhập CRM; hồ sơ khách hàng được nhân viên xử lý theo quyền và phạm vi API.

Danh sách khách hàng có cột số hợp đồng thay vì ngày phân công. Trên mobile, chi tiết khách hàng/hợp đồng mở trong dialog và có nút `X` ở góc trên phải để đóng. Thông tin địa chỉ trong chi tiết khách hàng và lịch sử chăm sóc xuống dòng khi vượt khung hiển thị.

### Xóa mềm hồ sơ khách hàng

Chỉ tài khoản có role `ADMIN` phạm vi **Toàn hệ thống** mới thấy và sử dụng nút **Xóa mềm** trong hồ sơ khách hàng; `OPERATOR` hoặc tài khoản chỉ có quyền `customers.manage` không đủ quyền. Sau khi xác nhận, hồ sơ bị ẩn khỏi danh sách và không thể tiếp tục thao tác qua các endpoint hồ sơ khách hàng. Đây là xóa mềm, không xóa vật lý: hợp đồng, yêu cầu vay, phân công, lịch sử trạng thái và các liên kết dữ liệu liên quan vẫn được lưu trong hệ thống.

### Danh mục trạng thái khách hàng

Trang danh mục trạng thái cho phép xem, tạo, sửa và kích hoạt/ngừng trạng thái vòng đời khách hàng trong quyền được cấp. Màu trạng thái được cấu hình tập trung để danh sách khách hàng, chi tiết khách hàng và danh mục dùng cùng một giao diện màu. Phần **Sơ đồ chuyển đổi** cho phép thêm các nhánh `Từ → Đến`, đặt nhánh cần ghi chú và lưu cấu hình. Khi bật **Thực thi quy tắc**, API chỉ chấp nhận các nhánh đã lưu; trước khi bật, hành vi chuyển trạng thái hiện tại vẫn được giữ nguyên. Cấu hình không đổi trạng thái của hồ sơ đang có. Việc duyệt hợp đồng đủ điều kiện vẫn tự động chuyển khách hàng sang `CONVERTED` theo quy tắc nghiệp vụ hợp đồng.

### Trường hồ sơ và ngày sinh

Hồ sơ có các trường bắt buộc họ tên/số điện thoại; email và ngày sinh tùy chọn; CCCD, địa chỉ, quê quán, giới tính và nơi cấp cũng tùy chọn. Ngày sinh hiển thị `dd/MM/yyyy`; API tiếp tục dùng ISO. Khi import, các cột hồ sơ tùy chọn có thể để trống.

### Phân công hàng loạt

Chọn nhiều khách hàng bằng checkbox (giữ lựa chọn khi chuyển trang), chọn một tư vấn viên `ADVISING` đang hoạt động trong phạm vi, nhập lý do rồi gửi. Mỗi request áp dụng cùng một tư vấn viên cho tất cả khách đã chọn (tối đa 100); nếu có khách hoặc nhân viên ngoài phạm vi, toàn bộ request bị từ chối.

### Nhập khách hàng từ tệp

1. Mở **Nhập khách hàng** (`/customers/import`) từ trang Khách hàng.
2. Chọn chi nhánh trong phạm vi và tệp CSV/XLSX tối đa 20 MB, rồi tải lên.
3. Hệ thống tự quét bằng ClamAV và nhập nền; **không có bước preview hay xác nhận**. Dòng hợp lệ được ghi trong một giao dịch, dòng trùng và dòng lỗi bị bỏ qua và đếm riêng.
4. Theo dõi trạng thái batch và số liệu nhập/trùng/lỗi; chi tiết lỗi chỉ gồm số dòng và mã lỗi và chỉ còn trong 30 ngày.
5. Tệp tạm bị xóa sau khi xử lý. Nếu thiếu scanner, worker, queue hoặc schema chưa migrate, màn hình báo chặn và nút tải lên bị khóa (readiness `BLOCKED`).

## Sản phẩm vay và hợp đồng

- **Sản phẩm vay** (`/loan-products`): xem catalog và chi tiết gói vay. ADMIN/OPERATOR cấu hình sản phẩm và phiên bản công thức bất biến (DSL số học an toàn, không dùng `eval`); nhân viên chỉ nhập đầu vào để tính, không nhận công thức để sửa. Sản phẩm hiển thị theo permission và scope nhân viên.
- **Hợp đồng** (`/loan-contracts`): tạo hợp đồng từ khách hàng/yêu cầu vay và sản phẩm; server kiểm tra điều kiện số tiền/kỳ hạn và tính lại kết quả khi bấm **Tính**, lưu snapshot sản phẩm/công thức cùng hợp đồng.
- Duyệt/từ chối: `ADMIN`/`OPERATOR` toàn hệ thống duyệt được cả hợp đồng do mình tạo; `MANAGE` chỉ có thể duyệt trong chi nhánh được gán nếu được cấp permission qua role tùy chỉnh, và không tự duyệt hợp đồng của mình. Hoàn tất hợp đồng: quản lý chi nhánh hoặc người có quyền toàn hệ thống chọn **Hoàn tất hợp đồng**, nhập lý do (lưu vào lịch sử/audit); trạng thái OTP cũ cũng có thể được hoàn tất theo luồng này.
- Tài liệu hợp đồng: DOCX/PDF/PNG/JPG tối đa 25 MB; nội dung được quét ClamAV trước khi lưu. File nhiễm bị từ chối, scanner lỗi thì upload không được tiếp tục. Tải xuống cần xác thực, thay thế giữ phiên bản cũ, xóa mềm và ghi lịch sử. File nhiễm không được lưu để duyệt/phát hành lại.
- Trạng thái hợp đồng hiển thị đồng nhất ở danh sách, chi tiết và phần hợp đồng trong hồ sơ khách hàng. Giá trị tiền tệ được chuẩn hóa theo định dạng Việt Nam; phần thập phân `,00` không còn hiển thị khi số tiền không có phần lẻ.

## Nhật ký, báo cáo và lịch công việc

- Trang **Nhật ký** hiển thị lịch sử thao tác và lịch sử chăm sóc trong phạm vi truy cập.
- Các trang báo cáo tổng hợp, khách hàng, kế hoạch và hợp đồng áp dụng bộ lọc chi nhánh/người dùng theo quyền.
- Trang **Lịch công việc** hiển thị task theo ngày/tháng; trên mobile, chọn task để xem chi tiết trong dialog thay vì thay đổi bố cục nền.

## Kế hoạch và chỉ tiêu

- Nếu không có chi nhánh đang hoạt động trong phạm vi được cấp, kiểm tra trang **Chi nhánh** (`/branches`): tạo chi nhánh nếu cần và gán quản lý có tài khoản đang hoạt động; thao tác gán sẽ kích hoạt chi nhánh. Chi nhánh con cần chi nhánh cha đang hoạt động. Nếu không có quyền quản lý, liên hệ quản trị viên.
1. Mở **Kế hoạch** để xem các kế hoạch trong phạm vi được cấp quyền.
2. Chọn một kế hoạch để xem chi nhánh, thời gian và các chỉ tiêu mục tiêu.
3. Người có quyền `plans.manage` có thể chọn **Tạo kế hoạch**, chọn chi nhánh đang hoạt động, khoảng thời gian và khai báo một hoặc nhiều chỉ tiêu với đơn vị/mục tiêu lấy từ danh mục KPI.
4. Người có quyền `plans.manage` có thể sửa ngày bắt đầu/kết thúc và chi nhánh áp dụng khi kế hoạch còn ở bản nháp hoặc bị từ chối; kế hoạch đang chờ duyệt không sửa được. Trạng thái kế hoạch không đổi trực tiếp mà đi qua luồng gửi duyệt/phê duyệt, riêng lưu trữ chỉ áp dụng cho kế hoạch đang thực hiện.
5. Tài khoản có role `ADMIN` hoặc `OPERATOR` toàn hệ thống mới được xóa kế hoạch. Hệ thống yêu cầu xác nhận; thao tác xóa là xóa mềm, ẩn kế hoạch khỏi danh sách nhưng giữ dữ liệu trong cơ sở dữ liệu.
6. Kế hoạch mới được lưu ở trạng thái **Bản nháp**. Bấm **Gửi duyệt** để chuyển sang **Chờ duyệt**, sau đó người có `plans.approve` duyệt thành **Đang thực hiện** hoặc từ chối kèm lý do (có thể sửa và gửi lại). Người tạo không tự duyệt được, trừ khi có grant `ADMIN`/`OPERATOR` toàn hệ thống; quản lý chi nhánh khác có thể duyệt. Chỉ kế hoạch **Đang thực hiện** mới tạo được task.

## Công việc, kết quả và KPI

1. Mở **Công việc**. Trang cần `tasks.read` và `plans.read`; KPI tải thành công khi tài khoản có `kpi.read` trên toàn bộ chi nhánh của kế hoạch. Nếu thiếu phạm vi, trang báo lỗi KPI.
2. Chọn kế hoạch đang thực hiện. Hàng đợi mặc định chỉ hiển thị công việc chưa hoàn tất; có thể chuyển sang **Tất cả** hoặc lọc theo chi nhánh. Chọn task để xem người nhận, hạn chót và lịch sử revision.
3. Người có `tasks.manage` có thể chọn **Tạo task**, chỉ tiêu, chi nhánh và hạn chót. Nếu có `users.read` thì có thể chọn người nhận; nếu không, task được giao cho người tạo.
4. Người có `tasks.submit` nộp số thực đạt, ngày thực hiện và giải trình. Đơn vị được cố định theo chỉ tiêu. Mỗi lần nộp tạo revision mới và chờ xác minh; không thể nộp tiếp khi revision mới nhất đang chờ duyệt.
5. Người có `tasks.verify` có thể xác minh revision mới nhất, yêu cầu bổ sung hoặc từ chối. Hai quyết định sau bắt buộc có lý do; người nộp không thể tự xác minh. Khi cần bổ sung hoặc bị từ chối, người được phép nộp có thể tạo revision tiếp theo.
6. KPI chỉ cộng revision mới nhất đã xác minh. Revision đã xác minh vẫn có thể được nộp bản điều chỉnh mới; KPI cập nhật theo revision mới sau khi revision đó được xác minh.

Khi nộp kết quả, người có `tasks.submit` có thể đính kèm tối đa 5 tệp PDF/JPG/JPEG/PNG, tối đa 10 MB mỗi tệp và 25 MB tổng. Tệp được quét ClamAV trước khi lưu; tệp nhiễm bị từ chối và scanner không khả dụng thì không nhận tệp. Dùng MinIO/S3 khi cấu hình đủ `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` và `MINIO_BUCKET`; nếu không, API và worker dùng chung named volume riêng tư `task_evidence_data` trong Docker Compose. Giữ volume này khi cập nhật ứng dụng; không xóa bằng lệnh `down -v` nếu còn cần các tệp.

Người có `tasks.read` trong phạm vi assignment/chi nhánh có thể tải tệp đã quét, chưa hết hạn và chưa bị xóa. Minh chứng tự động hết hạn sau 31 ngày kể từ ngày kết thúc kỳ kế hoạch; worker dọn file đã hết hạn mỗi giờ. Legal hold được tôn trọng nếu được đặt trên metadata file. Giao diện người xác minh hiển thị ghi chú về thời hạn lưu. Không gửi thông tin nhạy cảm trong phần giải trình.

## Dữ liệu mẫu trong development/test

- Khi khởi động Docker Compose với `.env.dev` hoặc `.env.test`, migration chạy trước, sau đó seed chạy trước API/worker. Seed tạo dữ liệu mẫu tổng hợp cho các bảng nghiệp vụ phù hợp khi bảng đó chưa có dữ liệu; bảng đã có dữ liệu được giữ nguyên. Chạy lại seed không nhân đôi các fixture mẫu.
- Dữ liệu mẫu bao phủ khách hàng, phân công, lịch sử trạng thái, hồ sơ vay, kế hoạch, task, kết quả và xác minh. Nếu không có chi nhánh đang hoạt động hoặc kế hoạch mẫu hợp lệ, seed ghi rõ phần nào bị bỏ qua thay vì tạo liên kết nghiệp vụ không hợp lệ.
- Không tạo session/OTP giả lập, audit nghiệp vụ giả lập hoặc file evidence.
- Tên, số điện thoại, email, số liệu KPI và nội dung hợp đồng trong fixture đều là dữ liệu giả; không dùng như dữ liệu khách hàng hoặc điều khoản tài chính thực.
- Sample seed chỉ chạy với `NODE_ENV=development` hoặc `NODE_ENV=test`. Production không tự tạo dữ liệu mẫu.

## Lưu ý

- Nếu thao tác bị từ chối, đọc thông báo lỗi trên trang và kiểm tra quyền/phạm vi tài khoản; không thử cấp `MANAGE` qua endpoint cấp role thông thường.
- Các thay đổi vai trò, phân công quản lý, trạng thái chi nhánh và trạng thái tài khoản có thể được kiểm tra trong audit theo quyền `audit.read`.
- Hướng dẫn chỉ bao quát luồng đã có trong phiên bản hiện tại; các tính năng chưa triển khai không được mô tả là khả dụng.

## Hướng dẫn thao tác theo từng chức năng

Các bước dưới đây mô tả luồng trên giao diện hiện tại. Tên nút/menu có thể bị ẩn khi tài khoản không có quyền tương ứng. Trước khi lưu, luôn kiểm tra đúng khách hàng, chi nhánh và kỳ nghiệp vụ.

### 1. Đăng nhập, đổi mật khẩu và xem quyền

1. Mở trang đăng nhập, nhập tên đăng nhập và mật khẩu do quản trị viên cấp.
2. Nếu hệ thống yêu cầu đổi mật khẩu lần đầu, nhập mật khẩu mới theo quy tắc hiển thị rồi lưu để tiếp tục.
3. Mở **Hồ sơ của tôi** để kiểm tra tên tài khoản, vai trò, chi nhánh/phạm vi và danh sách quyền hiệu lực.
4. Tại cùng trang, bật hoặc tắt **Thông báo thao tác**. Nếu bật lần đầu, cho phép thông báo trên trình duyệt khi được hỏi.
5. Khi dùng xong thiết bị chung, đăng xuất. Phiên hết hạn sẽ tự đưa về màn hình đăng nhập.

### 2. Tìm kiếm khách hàng

1. Mở **Khách hàng**; danh sách đã giới hạn theo quyền và scope của tài khoản.
2. Nhập tên, số điện thoại hoặc email vào ô tìm kiếm; dùng bộ lọc trạng thái/chi nhánh nếu được hiển thị.
3. Chuyển trang bằng điều hướng bên dưới danh sách. Đối chiếu họ tên và số điện thoại trước khi mở hồ sơ.
4. Chọn khách hàng để xem thông tin, sơ đồ vòng đời, lịch sử chăm sóc, yêu cầu vay và hợp đồng.

### 3. Tạo hoặc cập nhật hồ sơ khách hàng

1. Tại trang **Khách hàng**, chọn **Thêm khách hàng**.
2. Nhập họ tên và số điện thoại (bắt buộc). Email, ngày sinh, CCCD, địa chỉ, quê quán, giới tính và nơi cấp là tùy chọn.
3. Lưu hồ sơ; đọc thông báo kết quả và tìm lại hồ sơ để kiểm tra dữ liệu.
4. Khi sửa hồ sơ, chỉ cập nhật thông tin đã được xác nhận. Tránh tạo bản ghi mới nếu khách hàng đã có hồ sơ.
5. Chỉ ADMIN phạm vi **Toàn hệ thống** có thể xóa mềm khách hàng. Xác nhận đúng hồ sơ trước khi xóa; dữ liệu liên kết vẫn được lưu nhưng hồ sơ bị ẩn khỏi các thao tác khách hàng.

### 4. Ghi nhận chăm sóc và đổi trạng thái khách hàng

1. Mở hồ sơ khách hàng, kiểm tra trạng thái hiện tại và lịch sử để không ghi trùng.
2. Chọn trạng thái đích trong phần vòng đời. Nếu quy tắc chuyển đổi đang được thực thi, giao diện chỉ cho chuyển theo nhánh đã cấu hình.
3. Nhập ghi chú nếu nhánh đó yêu cầu. Ghi rõ kết quả liên hệ và thông tin cần theo dõi, không đưa dữ liệu nhạy cảm không cần thiết vào ghi chú.
4. Lưu và xác nhận trạng thái mới cùng ghi chú xuất hiện trong lịch sử.
5. Nếu chuyển đổi bị từ chối, báo quản trị viên kiểm tra cấu hình. Duyệt hợp đồng đủ điều kiện vẫn có thể tự chuyển khách hàng sang **Đã chuyển đổi** theo quy tắc hợp đồng.

### 5. Phân công khách hàng

1. Trên danh sách khách hàng, đánh dấu từng hồ sơ hoặc chọn các hồ sơ trên trang; lựa chọn được giữ khi chuyển trang.
2. Chọn một tư vấn viên `ADVISING` đang hoạt động trong phạm vi và nhập lý do phân công khi cần.
3. Gửi yêu cầu (tối đa 100 hồ sơ một lần) và kiểm tra người phụ trách trên hồ sơ.
4. Nếu có một khách hàng hoặc nhân viên ngoài phạm vi, toàn bộ thao tác bị từ chối; thu hẹp lựa chọn rồi thử lại.
5. Khi phân công, hệ thống tự chuyển khách hàng sang trạng thái **Phân công** và ghi lại lịch sử. Nhân viên chỉ xem được khách hàng đang được phân công cho mình; quản trị viên và quản lý vẫn xem theo phạm vi quyền.

### 6. Nhập khách hàng từ tệp

1. Từ **Khách hàng**, mở **Nhập khách hàng**. Xem hướng dẫn định dạng cột trên màn hình và chuẩn bị CSV/XLSX không quá 20 MB.
2. Chọn chi nhánh thuộc phạm vi, chọn tệp và tải lên. Đây là bước bắt đầu nhập nền, không có preview hay xác nhận sau tải.
3. Theo dõi batch trong phần kết quả nhập gần đây; xem riêng số dòng thành công, trùng và lỗi.
4. Khi cần sửa dữ liệu, dùng số dòng và mã lỗi để chỉnh tệp nguồn rồi nộp batch mới.
5. Nếu readiness báo chặn hoặc nút tải lên bị khóa, yêu cầu quản trị viên kiểm tra scanner, worker, queue và migration; không tải lặp cùng tệp.

### 7. Tạo và cập nhật yêu cầu vay

1. Mở hồ sơ khách hàng và chọn **Tạo yêu cầu vay**.
2. Chọn sản phẩm nếu đã xác định; nếu chưa, mô tả nhu cầu vay. Có thể bổ sung ghi chú.
3. Lưu và kiểm tra yêu cầu xuất hiện trong hồ sơ.
4. Tại menu **Yêu cầu vay**, tìm theo tên khách hàng, nội dung hoặc số điện thoại. Đọc kỳ hạn, nguồn và số tiền cùng ghi chú.
5. Người có quyền quản lý chọn trạng thái **Đang mở**, **Đã đóng** hoặc **Đã hủy** trên danh sách. Xác nhận đúng yêu cầu trước khi đóng/hủy.

### 8. Tra cứu và tính sản phẩm vay

1. Mở **Sản phẩm vay**, tìm theo tên/mã và lọc theo loại hoặc nguồn nếu cần.
2. Mở chi tiết, đọc điều kiện sản phẩm, giới hạn tiền/kỳ hạn và trạng thái công bố.
3. Nếu có quyền tính, nhập thông số theo biểu mẫu và chạy tính toán. Hệ thống áp dụng công thức sản phẩm hiện hành.
4. Chỉ dùng kết quả làm thông tin tham khảo theo sản phẩm; không diễn giải kết quả tính là quyết định duyệt vay.
5. Người được ủy quyền toàn hệ thống quản lý sản phẩm/công thức. Phiên bản công thức đã dùng được lưu theo snapshot trên hợp đồng.

### 9. Lập và quản lý hợp đồng

1. Từ hồ sơ khách hàng, chọn **Tạo hợp đồng**; liên kết yêu cầu vay nếu có.
2. Chọn sản phẩm, nhập số tiền/kỳ hạn và trường bắt buộc. Bấm **Tính**, kiểm tra điều kiện và kết quả trước khi lưu.
3. Đính kèm tài liệu DOCX/PDF/PNG/JPG tối đa 25 MB. Tệp được quét trước khi lưu; nếu scanner lỗi hoặc tệp bị phát hiện nhiễm, tải lên bị chặn.
4. Mở menu **Quản lý Hợp đồng** để tìm theo mã hồ sơ, họ tên, CCCD hoặc điện thoại; mở hợp đồng để xem trạng thái, lịch sử và tài liệu.
5. Người có quyền `loan-contracts.review` chọn duyệt hoặc từ chối. Từ chối cần lý do. Quản lý chi nhánh hoặc người có quyền toàn hệ thống hoàn tất hợp đồng và ghi lý do.
6. Tải tài liệu cần xác thực; thay thế giữ phiên bản cũ. Xóa tài liệu là xóa mềm và có lịch sử.

### 10. Quản lý danh mục trạng thái khách hàng

1. Người có quyền `customer-statuses.manage` toàn hệ thống mở **Quản lý trạng thái khách hàng**.
2. Tạo/sửa mã, tên, trạng thái hoạt động, thứ tự và màu. Bộ chọn màu hỗ trợ bảng màu, mã HEX và màu đã lưu.
3. Tại **Sơ đồ chuyển đổi**, chọn trạng thái **Từ** và **Đến**, thêm nhánh; bật tùy chọn ghi chú bắt buộc cho nhánh cần giải trình.
4. Lưu sơ đồ và rà lại các trạng thái đích đều đang hoạt động.
5. Chỉ bật **Thực thi quy tắc** sau khi rà soát xong: API sẽ chỉ chấp nhận nhánh đã cấu hình. Khi tắt, cấu hình được lưu nhưng cách chuyển trạng thái trước đây vẫn áp dụng. Cấu hình không đổi trạng thái hồ sơ hiện có.

### 11. Tạo, gửi duyệt và duyệt kế hoạch

1. Mở **Kế hoạch**, chọn **Tạo kế hoạch**. Nhập tên/khoảng thời gian, chọn chi nhánh đang hoạt động.
2. Thêm một hoặc nhiều chỉ tiêu từ danh mục KPI; nhập mục tiêu cho từng chỉ tiêu rồi lưu bản nháp.
3. Rà tên, kỳ, chi nhánh, chỉ tiêu và mục tiêu. Chọn **Gửi duyệt** để chuyển sang **Chờ duyệt**.
4. Người có `plans.approve` trong phạm vi mở kế hoạch, chọn **Duyệt** hoặc **Từ chối**. Từ chối cần lý do; người tạo không tự duyệt, trừ quyền toàn hệ thống được quy định.
5. Nếu bị từ chối, sửa bản kế hoạch rồi gửi duyệt lại. Chỉ kế hoạch **Đang thực hiện** được tạo task; lưu trữ chỉ áp dụng với kế hoạch đang thực hiện.

### 12. Quản lý danh mục KPI

1. Mở **Danh mục KPI** để tra cứu tên chỉ tiêu và đơn vị đo.
2. Người có `plans.catalog.manage` và thẩm quyền phù hợp có thể thêm hoặc cập nhật danh mục.
3. Dùng tên/đơn vị thống nhất, không tạo các chỉ tiêu trùng nghĩa. Chọn chỉ tiêu từ danh mục khi lập kế hoạch để mục tiêu và kết quả dùng cùng đơn vị.

### 13. Tạo task, nộp kết quả và xác minh

1. Mở **Công việc**, chọn kế hoạch đang thực hiện. Chế độ mặc định tập trung task chưa hoàn tất; có thể chuyển **Tất cả** hoặc lọc chi nhánh.
2. Người có `tasks.manage` chọn **Tạo task**, chọn chỉ tiêu, chi nhánh, hạn chót và người nhận nếu có quyền xem nhân viên.
3. Người có `tasks.submit` mở task, nhập số thực đạt, ngày thực hiện và giải trình; đơn vị được cố định theo chỉ tiêu.
4. Có thể đính kèm tối đa 5 PDF/JPG/JPEG/PNG, 10 MB mỗi tệp và tổng 25 MB. Không gửi thông tin nhạy cảm trong giải trình.
5. Người có `tasks.verify` mở revision mới nhất, đối chiếu số liệu và minh chứng rồi xác minh. Yêu cầu bổ sung/từ chối cần lý do; người nộp không tự xác minh.
6. Nếu cần bổ sung hoặc bị từ chối, người có quyền nộp tạo revision kế tiếp. Không thể nộp thêm khi revision mới nhất đang chờ xác minh.
7. KPI chỉ cộng revision mới nhất đã xác minh; minh chứng có thời hạn lưu trữ theo chính sách hiển thị trên task.

### 14. Xem lịch công việc

1. Mở **Lịch công việc**, di chuyển ngày/tháng để xem task theo hạn.
2. Chọn task để mở chi tiết, đọc người nhận, hạn và trạng thái.
3. Dùng trang **Công việc** để nộp kết quả hoặc xác minh; lịch là nơi xem lịch trình, không thay thế bước xử lý task.

### 15. Xem các báo cáo

1. Mở nhóm **Báo cáo**, chọn **Khách hàng**, **Kế hoạch**, **Công việc**, **Báo cáo tổng hợp** hoặc **Hợp đồng vay & sản phẩm vay**.
2. Chọn kỳ ngày/tuần/tháng/quý/năm và chuyển kỳ bằng nút kỳ trước/kế tiếp.
3. Lọc chi nhánh hoặc nhân viên nếu tùy chọn có sẵn; bộ lọc tự giới hạn theo scope của tài khoản.
4. Đọc chỉ số, biểu đồ xu hướng, phân bố trạng thái và bảng chi tiết. Trên màn hình nhỏ có thể cuộn bảng ngang.
5. Biểu đồ kế hoạch và công việc thể hiện số lũy kế đến từng mốc (bao gồm dữ liệu trước kỳ); số tạo mới vẫn là số riêng của từng mốc. Báo cáo công việc tính mục chờ xác nhận theo kết quả mới nhất của từng phân công.
6. Trước khi so sánh, xác nhận kỳ báo cáo và đơn vị tiền/số lượng.

### 16. Tạo và quản lý tài khoản nhân viên

1. Người có `users.manage` mở **Nhân viên** → **Tạo mới**; nhập username, tên hiển thị, mật khẩu tạm, vai trò ban đầu và chi nhánh nếu phù hợp.
2. Không chọn `MANAGE` lúc tạo tài khoản; vai trò quản lý được gán qua trang Chi nhánh. Tài khoản mới phải đổi mật khẩu lần đầu.
3. Dùng **Cấp thêm vai trò** để cấp role/scope trong thẩm quyền ủy quyền; dùng nút thu hồi khi cần.
4. Kích hoạt/vô hiệu hóa bằng nút trạng thái và nhập lý do. Vô hiệu hóa thu hồi phiên đang hoạt động.
5. Xóa mềm chỉ dành cho người có quyền toàn hệ thống; nhập lý do và xác nhận tài khoản. Bản ghi/lịch sử được giữ để truy vết.

### 17. Quản lý chi nhánh và người quản lý

1. Mở **Chi nhánh** → **Tạo mới**; nhập mã, tên và chọn chi nhánh cha nếu đây là nhánh con.
2. Chọn **Gán quản lý** hoặc **Đổi quản lý**; chỉ chọn nhân viên đang hoạt động và đủ điều kiện.
3. Gán quản lý kích hoạt chi nhánh. Chi nhánh con chỉ hoạt động khi chi nhánh cha hoạt động.
4. Thay đổi trạng thái chi nhánh cần lý do. Không thể tự ngừng hoạt động chi nhánh cha khi còn nhánh con hoạt động.
5. Gỡ quản lý có thể làm chi nhánh và nhánh con chuyển ngừng hoạt động; kiểm tra cây tổ chức sau thao tác.

### 18. Cấu hình vai trò và quyền

1. Mở **Vai trò & quyền**, chọn role cần xem hoặc tạo role tùy chỉnh theo thẩm quyền.
2. Chọn permission cần thiết theo nhóm chức năng và phạm vi `OWN`, `ASSIGNED`, `BRANCH` hoặc `ALL`.
3. Chỉ cấp quyền nằm trong phạm vi được ủy quyền. Role `OPERATOR` được bảo vệ; `MANAGE` không tự có quyền chức năng mặc định.
4. Lưu thay đổi, kiểm tra người dùng/role nhận quyền và xác nhận menu chức năng xuất hiện theo scope dự kiến.

### 19. Tra cứu nhật ký và lịch sử chăm sóc

1. Mở **Nhật ký hệ thống**, chọn tab nhật ký thao tác hoặc lịch sử chăm sóc.
2. Đặt khoảng ngày; lọc theo hành động/người thao tác hoặc tư vấn viên/kết quả và từ khóa.
3. Chuyển trang, mở sự kiện để xem đối tượng, thời điểm, người thực hiện và thông tin trước/sau được lưu.
4. Chỉ dữ liệu thuộc quyền `audit.read` và phạm vi tài khoản mới hiển thị.

### 20. Xử lý lỗi thường gặp

- **Không thấy menu/nút:** kiểm tra tài khoản, vai trò, permission và chi nhánh; gửi yêu cầu cấp quyền nếu cần.
- **Không thể đổi trạng thái khách hàng:** xác nhận nhánh chuyển đổi được cho phép và ghi chú đã nhập nếu bắt buộc.
- **Nhập tệp bị chặn:** kiểm tra loại/dung lượng tệp; yêu cầu quản trị viên xác nhận scanner và worker sẵn sàng.
- **KPI chưa cập nhật:** kiểm tra revision kết quả đã được xác minh chưa.
- **Không tìm thấy dữ liệu:** xóa bộ lọc không cần thiết nhưng lưu ý phạm vi quyền không thể tự mở rộng.
- **Không rõ thao tác đã lưu chưa:** tải lại danh sách/hồ sơ và kiểm tra lịch sử trước khi gửi lặp thao tác.
