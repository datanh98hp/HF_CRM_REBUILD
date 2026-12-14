# Hướng dẫn sử dụng Finance CRM theo từng chức năng

Cập nhật: 14/12/2026

Mỗi mục dưới đây nêu tác dụng, luồng thao tác, giải thích trường nhập và lưu ý. Quyền thực tế phụ thuộc role, permission và scope tài khoản.

## Đăng nhập và đổi mật khẩu

**Tác dụng**

Cho phép nhân viên xác thực và mở phiên CRM.

**Luồng thao tác**

1. Mở trang đăng nhập.
2. Nhập tên đăng nhập và mật khẩu được cấp.
3. Đổi mật khẩu nếu hệ thống yêu cầu lần đầu.
4. Đăng xuất sau khi hoàn tất trên thiết bị dùng chung.

**Giải thích các trường thông tin nhập vào**

Tên đăng nhập: định danh tài khoản; Mật khẩu: thông tin bí mật do người dùng tự bảo vệ; Mật khẩu mới: nhập theo yêu cầu hiển thị.

**Lưu ý khi thao tác**

- Không chia sẻ tài khoản/mật khẩu.
- Phiên hết hạn cần đăng nhập lại; thao tác chưa lưu có thể phải nhập lại.

## Hồ sơ của tôi và quyền truy cập

**Tác dụng**

Giúp nhân viên xem tài khoản, vai trò, phạm vi và tùy chọn nhận thông báo.

**Luồng thao tác**

1. Mở menu Tài khoản → Hồ sơ của tôi.
2. Kiểm tra vai trò và chi nhánh được cấp.
3. Mở danh sách Quyền truy cập để xem permission/scope.
4. Bật hoặc tắt Thông báo thao tác rồi xác nhận trạng thái.

**Giải thích các trường thông tin nhập vào**

Không có biểu mẫu nghiệp vụ; công tắc thông báo bật/tắt lựa chọn nhận thông báo thao tác.

**Lưu ý khi thao tác**

- Quyền hiển thị chỉ để tham khảo; yêu cầu quản trị viên thay đổi khi thiếu quyền.
- Thông báo trình duyệt có thể cần người dùng cấp phép riêng.

## Tìm kiếm khách hàng

**Tác dụng**

Tìm đúng hồ sơ để xem lịch sử và xử lý nghiệp vụ.

**Luồng thao tác**

1. Mở Khách hàng.
2. Nhập tên, số điện thoại hoặc email.
3. Chọn bộ lọc trạng thái/chi nhánh nếu có.
4. Chuyển trang và mở đúng hồ sơ.

**Giải thích các trường thông tin nhập vào**

Ô tìm kiếm: từ khóa nhận diện; Trạng thái: lọc vòng đời; Chi nhánh: lọc đơn vị trong phạm vi được cấp.

**Lưu ý khi thao tác**

- Đối chiếu họ tên và số điện thoại trước khi sửa.
- Không tìm thấy có thể do bộ lọc hoặc scope dữ liệu.

## Tạo hoặc cập nhật hồ sơ khách hàng

**Tác dụng**

Lưu thông tin liên hệ và định danh cần thiết cho quá trình tư vấn.

**Luồng thao tác**

1. Chọn Thêm khách hàng hoặc mở hồ sơ cần sửa.
2. Nhập họ tên, số điện thoại và các thông tin đã xác nhận.
3. Chọn chi nhánh nếu biểu mẫu yêu cầu.
4. Lưu và kiểm tra lại hồ sơ.

**Giải thích các trường thông tin nhập vào**

Họ tên, Số điện thoại: bắt buộc; Email: phải đúng định dạng nếu nhập; Ngày sinh: ngày hợp lệ; CCCD: số giấy tờ; Địa chỉ/Quê quán/Nơi cấp/Giới tính: thông tin tùy chọn; Chi nhánh: đơn vị quản lý hồ sơ.

**Lưu ý khi thao tác**

- Kiểm tra hồ sơ trùng trước khi tạo mới.
- Chỉ nhập dữ liệu có căn cứ và đúng khách hàng.
- Xóa mềm chỉ dành cho ADMIN toàn hệ thống.

## Phân công khách hàng

**Tác dụng**

Giao một hay nhiều hồ sơ cho một tư vấn viên phụ trách.

**Luồng thao tác**

1. Đánh dấu hồ sơ trên danh sách; lựa chọn giữ khi chuyển trang.
2. Chọn tư vấn viên ADVISING đang hoạt động.
3. Nhập lý do nếu quy trình yêu cầu.
4. Gửi và xác nhận người phụ trách trên hồ sơ.

**Giải thích các trường thông tin nhập vào**

Checkbox: hồ sơ được chọn; Tư vấn viên: người nhận phân công; Lý do: bối cảnh phân công, tối đa 100 khách mỗi lần.

**Lưu ý khi thao tác**

- Một yêu cầu áp dụng cùng một tư vấn viên cho toàn bộ hồ sơ đã chọn.
- Nếu có tài nguyên ngoài phạm vi, cả yêu cầu bị từ chối.

## Nhập khách hàng từ CSV/XLSX

**Tác dụng**

Tạo hồ sơ hàng loạt từ tệp dữ liệu đã chuẩn bị.

**Luồng thao tác**

1. Mở Nhập khách hàng → Hướng dẫn để xem cấu trúc.
2. Chọn chi nhánh và tệp CSV/XLSX.
3. Tải lên; hệ thống quét và xử lý nền.
4. Theo dõi số dòng thành công, trùng và lỗi.

**Giải thích các trường thông tin nhập vào**

Chi nhánh: đơn vị áp dụng cho cả lô; Tệp: CSV UTF-8 hoặc XLSX, tối đa 20 MB; Họ tên và Số điện thoại là cột bắt buộc; Email, Ngày sinh, CCCD, Địa chỉ, Quê quán, Giới tính, Nơi cấp là tùy chọn.

**Lưu ý khi thao tác**

- Không có preview/xác nhận sau khi tải lên.
- Tối đa 10.000 dòng, 10 sheet; XLSX không macro, công thức hoặc liên kết ngoài.
- Lỗi tệp/scanner có thể dừng toàn batch; lỗi dữ liệu từng dòng được thống kê riêng.

## Danh mục trạng thái khách hàng

**Tác dụng**

Quản lý mã, tên, màu và quy tắc chuyển đổi vòng đời khách hàng.

**Luồng thao tác**

1. Mở Quản lý trạng thái khách hàng.
2. Tạo/sửa trạng thái, thứ tự và màu nhãn.
3. Trong Sơ đồ chuyển đổi, chọn Từ → Đến và yêu cầu ghi chú nếu cần.
4. Lưu; chỉ bật Thực thi quy tắc sau khi rà soát nhánh.

**Giải thích các trường thông tin nhập vào**

Mã: định danh trạng thái; Tên: nhãn hiển thị; Màu: chọn swatch hoặc nhập HEX; Từ/Đến: trạng thái nguồn/đích; Cần ghi chú: bắt buộc lý do ở nhánh này; Thực thi quy tắc: bật kiểm tra chuyển đổi tại API.

**Lưu ý khi thao tác**

- Khi bật, chỉ các nhánh đã lưu được phép.
- Trạng thái đích phải đang hoạt động; không tạo nhánh tự chuyển về chính nó.
- Cấu hình không đổi trạng thái hồ sơ hiện hữu.

## Tạo yêu cầu vay

**Tác dụng**

Ghi nhận nhu cầu vay gắn với khách hàng để theo dõi xử lý.

**Luồng thao tác**

1. Mở hồ sơ khách hàng → Tạo yêu cầu vay.
2. Chọn sản phẩm nếu đã xác định; nếu chưa, mô tả nhu cầu.
3. Nhập số tiền/kỳ hạn mong muốn nếu có.
4. Ghi nhận và kiểm tra yêu cầu trong hồ sơ hoặc danh sách.

**Giải thích các trường thông tin nhập vào**

Sản phẩm gói vay: tùy chọn; Số tiền mong muốn: trong giới hạn sản phẩm nếu đã chọn; Kỳ hạn mong muốn: tháng và theo giới hạn sản phẩm; Nội dung yêu cầu: bắt buộc nếu chưa chọn sản phẩm; Ghi chú: bổ sung bối cảnh, tùy chọn.

**Lưu ý khi thao tác**

- Yêu cầu vay ghi nhận nhu cầu, không phải quyết định duyệt.
- Rà thông tin khách hàng và giới hạn sản phẩm trước khi lưu.

## Danh sách và trạng thái yêu cầu vay

**Tác dụng**

Tra cứu yêu cầu theo khách hàng và quản lý trạng thái xử lý.

**Luồng thao tác**

1. Mở Yêu cầu vay.
2. Tìm theo tên, nội dung hoặc số điện thoại.
3. Đọc số tiền, kỳ hạn, nguồn và ghi chú.
4. Người có quyền chọn Đang mở/Đã đóng/Đã hủy.

**Giải thích các trường thông tin nhập vào**

Từ khóa: tìm khách/nội dung/SĐT; Trạng thái: trạng thái xử lý; các thông tin tiền, kỳ hạn, nguồn, ngày tạo là dữ liệu đọc.

**Lưu ý khi thao tác**

- Chỉ đổi trạng thái trong phạm vi được cấp.
- Xác nhận đúng yêu cầu trước khi đóng hoặc hủy.

## Tra cứu và tính sản phẩm vay

**Tác dụng**

Xem điều kiện gói và tính khoản vay theo cấu hình hiện hành.

**Luồng thao tác**

1. Mở Sản phẩm vay.
2. Tìm tên/mã và lọc loại hoặc nguồn.
3. Mở chi tiết để đọc điều kiện và giới hạn.
4. Nhập đầu vào tính toán nếu chức năng có sẵn rồi xem kết quả.

**Giải thích các trường thông tin nhập vào**

Tìm kiếm: tên/mã sản phẩm; Loại/Nguồn: bộ lọc; Số tiền/Kỳ hạn: đầu vào tính toán, phải nằm trong giới hạn hiển thị.

**Lưu ý khi thao tác**

- Nhân viên không sửa công thức.
- Kết quả tính không thay thế quyết định duyệt tín dụng.

## Cấu hình sản phẩm vay

**Tác dụng**

Quản lý sản phẩm, giới hạn và công thức tính theo thẩm quyền.

**Luồng thao tác**

1. Chọn Thêm sản phẩm hoặc mở sản phẩm để sửa.
2. Nhập tên, loại, chi nhánh/phạm vi và điều kiện.
3. Nhập giới hạn tiền/kỳ hạn; cấu hình công thức theo đặc tả được duyệt.
4. Lưu, kiểm tra rồi công bố hoặc ngừng cung cấp.

**Giải thích các trường thông tin nhập vào**

Tên sản phẩm: bắt buộc; Mã viết tắt: có thể để hệ thống tạo; Loại gói: phân loại; Chi nhánh: áp dụng cục bộ hoặc toàn hệ thống; Kỳ hạn tối thiểu/tối đa: tháng; Số tiền tối thiểu/tối đa: tùy chọn, đơn vị đồng; Link nguồn/Thumbnail: liên kết tham khảo/ảnh; Công thức lãi và khoản trả: biểu thức đã phê duyệt.

**Lưu ý khi thao tác**

- Chỉ role/quyền phù hợp mới được cấu hình.
- Công thức có thể tạo phiên bản bất biến; không dùng biểu thức chưa kiểm định.
- Hợp đồng lưu snapshot công thức đã dùng.

## Tạo và theo dõi hợp đồng

**Tác dụng**

Lập hồ sơ hợp đồng vay, tính điều kiện và theo dõi trạng thái duyệt.

**Luồng thao tác**

1. Từ hồ sơ khách hàng chọn Tạo hợp đồng.
2. Liên kết yêu cầu vay nếu có; chọn sản phẩm/loại khoản vay.
3. Nhập số tiền và kỳ hạn; bấm Tính để kiểm tra.
4. Đính kèm tài liệu, tạo hợp đồng chờ duyệt và theo dõi trong danh sách.

**Giải thích các trường thông tin nhập vào**

Tạo từ yêu cầu vay: liên kết nguồn; Sản phẩm/Loại khoản vay: điều khoản áp dụng; Số tiền khách vay: đồng; Kỳ hạn: tháng; Mã hợp đồng: định danh hồ sơ; Tài liệu: DOCX/PDF/PNG/JPG, tối đa 25 MB.

**Lưu ý khi thao tác**

- Máy chủ tính lại và kiểm tra giới hạn.
- Từ chối/hoàn tất cần lý do; quản lý không tự duyệt hợp đồng do mình tạo.
- Tệp được quét; tải xuống yêu cầu xác thực.

## Duyệt hợp đồng

**Tác dụng**

Ra quyết định duyệt/từ chối trong phạm vi được cấp.

**Luồng thao tác**

1. Mở Quản lý Hợp đồng và tìm hồ sơ.
2. Mở chi tiết, đối chiếu khách hàng, điều khoản và tài liệu.
3. Chọn Duyệt hoặc Từ chối.
4. Nếu từ chối, nhập lý do; kiểm tra lịch sử sau khi lưu.

**Giải thích các trường thông tin nhập vào**

Từ khóa tìm kiếm: mã hồ sơ/họ tên/CCCD/điện thoại; Lý do từ chối: bắt buộc; Lý do hoàn tất: bắt buộc khi hoàn tất.

**Lưu ý khi thao tác**

- Cần loan-contracts.review hoặc quyền trạng thái tương ứng.
- Quản lý chi nhánh không được tự duyệt hợp đồng mình tạo.
- Duyệt hợp đồng đủ điều kiện có thể chuyển khách hàng sang trạng thái Đã chuyển đổi.

## Tạo và gửi duyệt kế hoạch

**Tác dụng**

Thiết lập mục tiêu theo kỳ và chi nhánh rồi đưa vào quy trình phê duyệt.

**Luồng thao tác**

1. Mở Kế hoạch → Tạo kế hoạch nháp.
2. Nhập tên, kỳ, chi nhánh đang hoạt động.
3. Thêm chỉ tiêu từ danh mục và nhập mục tiêu.
4. Lưu nháp, rà lại rồi Gửi duyệt.

**Giải thích các trường thông tin nhập vào**

Tên kế hoạch: nhận diện; Mô tả: bối cảnh; Chi nhánh: đơn vị thực hiện; Từ ngày/Đến ngày: kỳ kế hoạch; Hạng mục: chỉ tiêu từ catalog; Mục tiêu: số cần đạt theo đơn vị chỉ tiêu.

**Lưu ý khi thao tác**

- Chỉ ACTIVE plan tạo được task.
- Không sửa khi đang chờ duyệt; kế hoạch bị từ chối có thể chỉnh sửa và gửi lại.
- Người tạo không tự duyệt theo quy tắc phân quyền.

## Danh mục KPI

**Tác dụng**

Chuẩn hóa tên chỉ tiêu và đơn vị đo dùng khi lập kế hoạch.

**Luồng thao tác**

1. Mở Danh mục KPI.
2. Tra cứu tên/đơn vị đang có.
3. Người có quyền tạo hoặc sửa hạng mục.
4. Chọn hạng mục trong kế hoạch và nhập mục tiêu.

**Giải thích các trường thông tin nhập vào**

Tên hạng mục: mô tả chỉ tiêu; Đơn vị: cách đo kết quả (ví dụ số lượng hoặc đồng); Trạng thái hoạt động: khả dụng khi lập kế hoạch.

**Lưu ý khi thao tác**

- Tránh tạo chỉ tiêu trùng nghĩa hoặc khác đơn vị cho cùng một phép đo.
- Thay đổi danh mục cần thống nhất với người lập kế hoạch/báo cáo.

## Tạo task và giao việc

**Tác dụng**

Chuyển chỉ tiêu trong kế hoạch đang chạy thành việc có người phụ trách và hạn.

**Luồng thao tác**

1. Trong Công việc chọn kế hoạch đang thực hiện.
2. Chọn Tạo task, chỉ tiêu và chi nhánh.
3. Nhập hạn chót, nội dung; chọn người nhận nếu có quyền.
4. Lưu và kiểm tra task trong hàng đợi/lịch.

**Giải thích các trường thông tin nhập vào**

Kế hoạch: nguồn mục tiêu; Chỉ tiêu: kết quả cần đạt và đơn vị cố định; Chi nhánh: nơi thực hiện; Hạn chót: phải nằm trong kỳ kế hoạch; Người nhận: nhân viên chịu trách nhiệm; Mô tả: hướng dẫn thực hiện.

**Lưu ý khi thao tác**

- Cần tasks.manage.
- Khi không có users.read, task mặc định giao người tạo.
- Chỉ tạo từ kế hoạch ACTIVE.

## Nộp kết quả task

**Tác dụng**

Ghi nhận số thực đạt và minh chứng cho công việc được giao.

**Luồng thao tác**

1. Mở task được giao.
2. Nhập số kết quả và ngày thực hiện.
3. Viết giải trình và đính kèm minh chứng nếu cần.
4. Gửi và theo dõi trạng thái xác minh.

**Giải thích các trường thông tin nhập vào**

Kết quả thực đạt: số theo đơn vị chỉ tiêu; Ngày thực hiện: ngày phát sinh; Giải trình: bắt buộc, tối đa 4.000 ký tự; Minh chứng: tối đa 5 PDF/JPG/JPEG/PNG, 10 MB mỗi tệp, 25 MB tổng.

**Lưu ý khi thao tác**

- Mỗi lần gửi tạo revision mới.
- Không gửi tiếp khi revision gần nhất đang chờ xác minh.
- Tệp được quét; chỉ tệp khả dụng và chưa hết hạn mới tải xuống được.

## Xác minh kết quả và cập nhật KPI

**Tác dụng**

Kiểm tra kết quả nộp và quyết định ghi nhận KPI.

**Luồng thao tác**

1. Mở task có kết quả chờ xác minh.
2. Đối chiếu chỉ tiêu, ngày, số liệu, giải trình và minh chứng.
3. Chọn Xác minh, Cần bổ sung hoặc Từ chối.
4. Nhập lý do cho bổ sung/từ chối và lưu quyết định.

**Giải thích các trường thông tin nhập vào**

Quyết định: VERIFIED/NEEDS_INFO/REJECTED; Lý do: bắt buộc khi cần bổ sung hoặc từ chối; Nội dung revision và minh chứng là dữ liệu người nộp gửi.

**Lưu ý khi thao tác**

- Người nộp không thể tự xác minh.
- KPI cộng revision mới nhất đã xác minh; bản sửa sau đó chờ xác minh lại.

## Lịch công việc

**Tác dụng**

Xem phân bố task theo thời gian và nhận biết hạn gần đến.

**Luồng thao tác**

1. Mở Lịch công việc.
2. Chọn ngày/tháng và chuyển kỳ cần xem.
3. Chọn task để xem chi tiết.
4. Đi sang Công việc để nộp/xác minh.

**Giải thích các trường thông tin nhập vào**

Bộ chọn ngày/tháng và điều hướng kỳ là bộ lọc thời gian; không nhập dữ liệu nghiệp vụ tại lịch.

**Lưu ý khi thao tác**

- Lịch chỉ hiện task thuộc phạm vi.
- Kiểm tra múi giờ/ngày hiển thị khi đối chiếu deadline.

## Báo cáo khách hàng

**Tác dụng**

Theo dõi khách mới, trạng thái chăm sóc và phân bổ khách hàng.

**Luồng thao tác**

1. Mở Báo cáo → Khách hàng.
2. Chọn ngày/tuần/tháng/quý/năm.
3. Lọc chi nhánh/nhân viên nếu được cấp.
4. Đọc chỉ số, biểu đồ trạng thái và bảng chi tiết.

**Giải thích các trường thông tin nhập vào**

Kỳ: khoảng thống kê; Chi nhánh: đơn vị lọc; Nhân viên: tư vấn viên lọc; các lựa chọn chỉ hiện theo scope.

**Lưu ý khi thao tác**

- Xác nhận kỳ trước khi so sánh.
- Số liệu chỉ gồm dữ liệu trong phạm vi quyền.

## Báo cáo kế hoạch

**Tác dụng**

Theo dõi tình trạng kế hoạch theo kỳ và đơn vị.

**Luồng thao tác**

1. Mở Báo cáo → Kế hoạch.
2. Chọn kỳ báo cáo.
3. Lọc chi nhánh/nhân viên khi có quyền.
4. Đối chiếu bảng và phân bố trạng thái.

**Giải thích các trường thông tin nhập vào**

Kỳ/Chi nhánh/Nhân viên: bộ lọc dữ liệu; biểu đồ và bảng là trường kết quả chỉ đọc.

**Lưu ý khi thao tác**

- Không suy diễn tiến độ KPI từ kế hoạch chưa ACTIVE.
- Phạm vi dữ liệu phụ thuộc permission/scope.

## Báo cáo tổng hợp

**Tác dụng**

Xem bức tranh tổng quan khách hàng, khoản vay và giải ngân.

**Luồng thao tác**

1. Mở Báo cáo tổng hợp.
2. Chọn kỳ và phạm vi chi nhánh/nhân viên.
3. Đọc các chỉ số và xu hướng.
4. Đối chiếu với báo cáo chi tiết nếu cần truy nguyên.

**Giải thích các trường thông tin nhập vào**

Kỳ: thời gian tổng hợp; Chi nhánh/nhân viên: lọc khi được phép; số liệu tiền hiển thị theo đồng hoặc đơn vị rút gọn trên biểu đồ.

**Lưu ý khi thao tác**

- Xem nhãn đơn vị và kỳ trước khi trình bày số.
- Báo cáo tổng hợp không thay thế hồ sơ giao dịch.

## Báo cáo hợp đồng vay và sản phẩm

**Tác dụng**

Phân tích duyệt, giải ngân và số liệu theo sản phẩm vay.

**Luồng thao tác**

1. Mở Báo cáo → Hợp đồng vay & sản phẩm vay.
2. Chọn kỳ.
3. Lọc chi nhánh/nhân viên nếu được phép.
4. Đọc tỷ lệ giải ngân, kết quả xét duyệt và bảng sản phẩm.

**Giải thích các trường thông tin nhập vào**

Kỳ/Chi nhánh/nhân viên: bộ lọc; chỉ số tiền, tỷ lệ và số lượng là dữ liệu kết quả.

**Lưu ý khi thao tác**

- Kiểm tra định nghĩa chỉ số và kỳ thống kê.
- Dùng chi tiết hợp đồng để xác minh trường hợp cụ thể.

## Quản lý nhân viên

**Tác dụng**

Tạo tài khoản, gán/thu hồi role và quản lý trạng thái người dùng.

**Luồng thao tác**

1. Mở Nhân viên → Tạo mới.
2. Nhập username, tên hiển thị, mật khẩu tạm, role và chi nhánh phù hợp.
3. Dùng Cấp thêm vai trò để bổ sung scope trong thẩm quyền.
4. Dùng nút trạng thái để kích hoạt/vô hiệu hóa kèm lý do.

**Giải thích các trường thông tin nhập vào**

Tên đăng nhập: duy nhất; Tên hiển thị: tên nhân viên; Mật khẩu tạm: dùng lần đầu; Vai trò: chức năng ban đầu, không chọn MANAGE; Chi nhánh: scope áp dụng.

**Lưu ý khi thao tác**

- Yêu cầu đổi mật khẩu khi đăng nhập lần đầu.
- Vô hiệu hóa thu hồi phiên đang hoạt động.
- Xóa mềm chỉ cho quyền users.manage toàn hệ thống và cần lý do.

## Quản lý chi nhánh

**Tác dụng**

Tổ chức cây đơn vị và phân công người quản lý chi nhánh.

**Luồng thao tác**

1. Mở Chi nhánh → Tạo mới.
2. Nhập mã/tên và chọn cha nếu là nhánh con.
3. Chọn Gán quản lý/Đổi quản lý và chọn nhân viên đủ điều kiện.
4. Kiểm tra trạng thái và cây đơn vị sau thao tác.

**Giải thích các trường thông tin nhập vào**

Mã chi nhánh: mã định danh; Tên chi nhánh: tên hiển thị; Chi nhánh cha: nút cha trong cây; Quản lý: nhân viên đang hoạt động được chọn.

**Lưu ý khi thao tác**

- Chi nhánh chưa có quản lý chưa thể hoạt động.
- Chi nhánh con cần cha hoạt động.
- Ngừng quản lý có thể kéo theo ngừng hoạt động các nhánh con.

## Vai trò và quyền

**Tác dụng**

Cấp quyền chức năng và phạm vi dữ liệu cho nhóm người dùng.

**Luồng thao tác**

1. Mở Vai trò & quyền và chọn role.
2. Tạo role tùy chỉnh nếu cần và được phép.
3. Chọn permission và scope tối thiểu đáp ứng nhiệm vụ.
4. Lưu; kiểm tra lại quyền hiệu lực ở hồ sơ người dùng.

**Giải thích các trường thông tin nhập vào**

Tên/mã role: định danh; Permission: hành động được phép; Scope OWN/ASSIGNED/BRANCH/ALL: đối tượng dữ liệu; tổ chức: node chi nhánh áp dụng.

**Lưu ý khi thao tác**

- Chỉ cấp quyền thuộc tập được ủy quyền.
- OPERATOR được bảo vệ; MANAGE không tự có quyền chức năng mặc định.
- Menu ẩn không phải bằng chứng duy nhất về quyền API.

## Nhật ký thao tác và lịch sử chăm sóc

**Tác dụng**

Tra cứu ai đã làm gì và quá trình liên hệ khách hàng.

**Luồng thao tác**

1. Mở Nhật ký hệ thống.
2. Chọn tab Nhật ký hoặc Lịch sử chăm sóc.
3. Lọc khoảng ngày, người dùng/tư vấn viên, hành động/kết quả hoặc từ khóa.
4. Mở bản ghi và chuyển trang để đối chiếu lịch sử.

**Giải thích các trường thông tin nhập vào**

Từ ngày/Đến ngày: khoảng tra cứu; Hành động/Người thao tác: lọc audit; Tư vấn viên/Kết quả/Từ khóa: lọc chăm sóc.

**Lưu ý khi thao tác**

- Chỉ xem được dữ liệu trong audit.read và scope được cấp.
- Dùng audit để truy vết; không sửa sự kiện đã ghi.
