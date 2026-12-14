from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.dml import MSO_THEME_COLOR
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / 'docs' / 'Huong_dan_su_dung_Finance_CRM_chi_tiet_2026-12-14.pptx'
OUT.parent.mkdir(parents=True, exist_ok=True)
prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
prs.core_properties.title = 'Hướng dẫn sử dụng Finance CRM'
prs.core_properties.subject = 'Hướng dẫn thao tác theo vai trò người dùng'
prs.core_properties.author = 'Finance CRM'
prs.core_properties.keywords = 'Finance CRM, hướng dẫn, người dùng, quy trình'

NAVY = '102A43'; BLUE = '176B87'; TEAL = '20B8A5'; GOLD = 'F2B84B'; INK = '203448'; MUTED = '62758A'; PALE = 'F3F7FA'; WHITE = 'FFFFFF'; LINE = 'DCE6ED'; RED = 'C65353'
FONT = 'Aptos'

def rgb(h): return RGBColor.from_string(h)
def bg(slide, color=WHITE):
    slide.background.fill.solid(); slide.background.fill.fore_color.rgb = rgb(color)
def rect(slide, x,y,w,h,color, radius=False, line=None):
    sh=slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    sh.fill.solid(); sh.fill.fore_color.rgb=rgb(color); sh.line.fill.background() if not line else None
    if line: sh.line.color.rgb=rgb(line)
    if radius:
        try: sh.adjustments[0]=0.08
        except: pass
    return sh
def textbox(slide,x,y,w,h,text,size=16,color=INK,bold=False,align=None,font=FONT,margin=0.04):
    sh=slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf=sh.text_frame; tf.clear(); tf.word_wrap=True
    tf.margin_left=tf.margin_right=Inches(margin); tf.margin_top=tf.margin_bottom=Inches(margin)
    for i,line in enumerate(text.split('\n')):
        p=tf.paragraphs[0] if i==0 else tf.add_paragraph(); p.text=line; p.font.name=font; p.font.size=Pt(size); p.font.bold=bold; p.font.color.rgb=rgb(color)
        if align is not None: p.alignment=align
        p.space_after=Pt(5)
    return sh
def richbox(slide,x,y,w,h,items,margin=0.06):
    sh=slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf=sh.text_frame; tf.clear(); tf.word_wrap=True
    tf.margin_left=tf.margin_right=Inches(margin); tf.margin_top=tf.margin_bottom=Inches(margin)
    for i,item in enumerate(items):
        p=tf.paragraphs[0] if i==0 else tf.add_paragraph(); p.space_after=Pt(item.get('after',9)); p.level=item.get('level',0)
        if item.get('bullet'): p.text='• '+item['text']
        else: p.text=item['text']
        p.font.name=FONT; p.font.size=Pt(item.get('size',15)); p.font.bold=item.get('bold',False); p.font.color.rgb=rgb(item.get('color',INK))
    return sh
def base(section, title, subtitle=None):
    s=prs.slides.add_slide(prs.slide_layouts[6]); bg(s)
    rect(s,0,0,0.16,7.5,TEAL)
    textbox(s,0.52,0.28,11.9,0.24,section.upper(),10,BLUE,True)
    textbox(s,0.52,0.64,12.1,0.57,title,26,NAVY,True)
    if subtitle: textbox(s,0.55,1.25,12.0,0.42,subtitle,12,MUTED)
    rect(s,0.55,7.05,12.15,0.012,LINE)
    textbox(s,0.56,7.11,8,0.19,'FINANCE CRM  •  TÀI LIỆU HƯỚNG DẪN NỘI BỘ',8,MUTED,True)
    textbox(s,12.0,7.08,0.65,0.23,f'{len(prs.slides):02d}',9,MUTED,True,PP_ALIGN.RIGHT)
    return s
def card(slide,x,y,w,h,title,body,accent=TEAL,body_size=14):
    rect(slide,x,y,w,h,PALE,True); rect(slide,x,y,0.07,h,accent)
    textbox(slide,x+0.2,y+0.16,w-0.36,0.38,title,16,NAVY,True)
    richbox(slide,x+0.2,y+0.64,w-0.38,h-0.78,[{'text':z,'bullet':True,'size':body_size,'after':6} for z in body])
def steps(slide,x,y,w,items,step_h=0.72):
    for i,(head,body) in enumerate(items):
        yy=y+i*step_h
        c=slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(yy+0.04), Inches(0.42), Inches(0.42)); c.fill.solid(); c.fill.fore_color.rgb=rgb(BLUE); c.line.fill.background()
        textbox(slide,x,yy+0.12,0.42,0.18,str(i+1),11,WHITE,True,PP_ALIGN.CENTER)
        textbox(slide,x+0.58,yy,w-0.6,0.28,head,14,NAVY,True)
        textbox(slide,x+0.58,yy+0.28,w-0.6,0.36,body,11,MUTED)
def role_tag(slide,x,y,label,color=BLUE):
    rect(slide,x,y,1.7,0.34,color,True); textbox(slide,x,y+0.055,1.7,0.21,label,10,WHITE,True,PP_ALIGN.CENTER)

# Cover
s=prs.slides.add_slide(prs.slide_layouts[6]); bg(s,NAVY)
rect(s,8.9,0,4.43,7.5,BLUE); rect(s,9.48,0,3.85,7.5,'135A74'); rect(s,10.15,0,3.18,7.5,'16465F')
for x,y,w,h,c in [(9.22,1.0,3.2,1.25,WHITE),(9.8,2.55,2.68,1.25,'DDF5F1'),(9.22,4.12,3.2,1.25,'E8F2F8')]: rect(s,x,y,w,h,c,True)
textbox(s,9.48,1.24,2.8,.55,'CRM',30,NAVY,True,PP_ALIGN.CENTER)
textbox(s,10.08,2.85,2.1,.45,'KHÁCH HÀNG',16,BLUE,True,PP_ALIGN.CENTER)
textbox(s,9.48,4.48,2.7,.4,'KẾ HOẠCH  •  KPI',14,NAVY,True,PP_ALIGN.CENTER)
rect(s,.72,.86,.78,.08,TEAL)
textbox(s,.72,1.28,7.6,1.42,'HƯỚNG DẪN SỬ DỤNG\nFINANCE CRM',31,WHITE,True)
textbox(s,.76,3.18,7.15,.72,'Cẩm nang thao tác theo vai trò người dùng',20,'B9D5E2')
textbox(s,.76,4.28,6.9,.9,'Khách hàng  ·  Khoản vay  ·  Kế hoạch & KPI\nQuản trị  ·  Báo cáo',14,WHITE)
textbox(s,.76,6.55,6.8,.3,'Tài liệu nội bộ  |  Cập nhật 14/12/2026',10,'B9D5E2')

# Orientation
s=base('Bắt đầu','Tài liệu này dành cho ai?','Chọn đúng phần theo công việc hằng ngày; tên menu có thể thay đổi theo quyền được cấp.')
card(s,.65,1.95,3.85,2.02,'01  Tư vấn viên / Nhân viên',['Quản lý hồ sơ khách hàng được giao','Ghi nhận chăm sóc, yêu cầu vay','Nộp kết quả công việc'],TEAL,13)
card(s,4.73,1.95,3.85,2.02,'02  Quản lý chi nhánh',['Theo dõi khách hàng trong phạm vi','Duyệt kế hoạch, kết quả và hợp đồng khi được cấp quyền','Giao việc, theo dõi KPI'],BLUE,13)
card(s,8.81,1.95,3.85,2.02,'03  Quản trị hệ thống',['Tài khoản, chi nhánh, vai trò và quyền','Sản phẩm vay, danh mục trạng thái','Nhật ký và báo cáo'],GOLD,13)
rect(s,.68,4.38,11.95,1.34,'EAF4F7',True)
textbox(s,.96,4.63,11.4,.33,'NGUYÊN TẮC QUYỀN TRUY CẬP',12,BLUE,True)
textbox(s,.96,5.03,11.2,.5,'Vai trò xác định chức năng; phạm vi OWN / ASSIGNED / BRANCH / ALL xác định dữ liệu được xem và xử lý. Menu hoặc nút không xuất hiện thường là do quyền hoặc phạm vi tài khoản.',13,INK)
textbox(s,.78,6.02,11.8,.3,'Đăng nhập bằng tài khoản nhân viên được cấp. Tài khoản mới cần đổi mật khẩu theo yêu cầu hệ thống.',11,MUTED)

# Contents
s=base('Lộ trình','Tra cứu nhanh theo vai trò','Các chương được thiết kế để dùng trong buổi đào tạo hoặc tra cứu thao tác.')
items=[('A','Bắt đầu & thao tác chung','Đăng nhập, đổi mật khẩu, tìm menu, hiểu phạm vi truy cập'),('B','Tư vấn viên / Nhân viên','Khách hàng, chăm sóc, hồ sơ vay, hợp đồng, công việc'),('C','Quản lý chi nhánh','Phân công, kế hoạch, duyệt kết quả, báo cáo'),('D','Quản trị viên','Tài khoản, chi nhánh, vai trò, danh mục và sản phẩm'),('E','Quy trình & xử lý tình huống','Trạng thái, lỗi thường gặp, bảo mật và hỗ trợ')]
for i,(n,h,b) in enumerate(items):
    yy=1.9+i*.91; rect(s,.8,yy,.6,.6,BLUE if i<3 else TEAL,True); textbox(s,.8,yy+.16,.6,.22,n,14,WHITE,True,PP_ALIGN.CENTER)
    textbox(s,1.68,yy+.02,3.4,.32,h,15,NAVY,True); textbox(s,5.0,yy+.02,7.3,.48,b,12,MUTED)

# General usage
s=base('A  •  Bắt đầu','Đăng nhập và làm quen giao diện','Giao diện tập trung các nhóm chức năng; thanh điều hướng chỉ hiện mục mà tài khoản có quyền đọc.')
steps(s,.78,1.88,5.7,[('Đăng nhập','Nhập tên đăng nhập và mật khẩu do quản trị viên cấp.'),('Đổi mật khẩu lần đầu','Làm theo yêu cầu trên màn hình; không chia sẻ mật khẩu.'),('Mở nhóm chức năng','Dùng menu bên trái: khách hàng, khoản vay, công việc, báo cáo, quản trị.'),('Kiểm tra tài khoản','Mở Hồ sơ của tôi để xem thông tin và cập nhật mật khẩu.')],.93)
card(s,7.0,1.98,5.35,2.05,'Nếu phiên đăng nhập hết hạn',['Hệ thống đưa về màn hình đăng nhập.','Đăng nhập lại để tiếp tục; nội dung chưa lưu có thể cần nhập lại.'],BLUE,13)
card(s,7.0,4.3,5.35,1.73,'Nếu thiếu menu hoặc nút',['Kiểm tra đúng tài khoản và chi nhánh.','Liên hệ quản trị viên để xác nhận quyền và phạm vi.'],GOLD,13)

# Adviser - customer
s=base('B  •  Tư vấn viên / Nhân viên','Khách hàng: tìm, xem và cập nhật hồ sơ','Chỉ xử lý dữ liệu thuộc phạm vi được cấp; trường bắt buộc và thao tác thay đổi phụ thuộc quyền tài khoản.')
steps(s,.76,1.88,6.0,[('Mở Khách hàng','Tìm theo thông tin hồ sơ; dùng bộ lọc để thu hẹp danh sách.'),('Mở hồ sơ','Chọn khách hàng để xem thông tin, trạng thái, lịch sử chăm sóc và hợp đồng.'),('Tạo hoặc cập nhật','Nhập họ tên, số điện thoại; email, ngày sinh và thông tin khác tùy chọn.'),('Lưu và kiểm tra','Đọc thông báo kết quả; xác nhận dữ liệu mới hiển thị trong hồ sơ.')],.91)
card(s,7.25,1.94,5.1,1.86,'Phân công khách hàng',['Có quyền customers.assign mới thực hiện.','Có thể chọn nhiều hồ sơ (tối đa 100), một tư vấn viên đủ điều kiện và nhập lý do.'],TEAL,12)
card(s,7.25,4.04,5.1,1.85,'Nhập danh sách từ tệp',['Tải CSV/XLSX tối đa 20 MB, chọn chi nhánh rồi tải lên.','Hệ thống nhập nền; theo dõi số dòng thành công, trùng và lỗi.'],BLUE,12)
textbox(s,.84,6.25,11.5,.35,'Lưu ý: nhập tệp không có bước xem trước/xác nhận. Kiểm tra tệp nguồn và chi nhánh trước khi tải lên.',11,RED,True)

# Customer status workflow and custom colors (latest feature)
s=base('B  •  Tư vấn viên / Nhân viên','Chuyển trạng thái khách hàng theo quy tắc','Quy tắc chỉ chặn chuyển trạng thái khi quản trị viên bật chế độ thực thi.')
steps(s,.78,1.92,6.2,[('Mở hồ sơ khách hàng','Chọn trạng thái đích trong phần thông tin hồ sơ.'),('Kiểm tra nhánh cho phép','Khi quy tắc được bật, chỉ trạng thái đích đã cấu hình mới được chấp nhận.'),('Ghi chú chuyển trạng thái','Nhập ghi chú nếu nhánh yêu cầu; nội dung được lưu cùng lịch sử.'),('Lưu và xem lịch sử','Hệ thống giữ trạng thái trước/sau và ghi chú để tra cứu.')],.91)
card(s,7.35,1.98,4.95,1.82,'Khi chuyển bị từ chối',['Có thể không tồn tại nhánh hợp lệ từ trạng thái hiện tại.','Liên hệ quản trị viên hoặc người quản lý để kiểm tra quy trình.'],BLUE,12)
card(s,7.35,4.05,4.95,1.8,'Ngoại lệ nghiệp vụ',['Duyệt hợp đồng đủ điều kiện vẫn tự chuyển khách hàng sang Đã chuyển đổi theo quy tắc hợp đồng.'],GOLD,12)

# Loan request status update
s=base('B  •  Tư vấn viên / Nhân viên','Theo dõi và đóng yêu cầu vay','Người có quyền quản lý yêu cầu vay có thể cập nhật trạng thái ngay trên danh sách.')
steps(s,.82,1.93,6.25,[('Mở Yêu cầu vay','Tìm đúng yêu cầu theo khách hàng, nội dung, số tiền hoặc trạng thái.'),('Kiểm tra thông tin','Đọc nhu cầu, ghi chú, kỳ hạn, nguồn và ngày tạo.'),('Chọn trạng thái','Tại thẻ/dòng yêu cầu, chọn Đang mở, Đã đóng hoặc Đã hủy.'),('Xác nhận kết quả','Đọc thông báo lưu; kiểm tra trạng thái mới trên danh sách.')],.92)
card(s,7.42,2.02,4.85,1.78,'Chỉ đổi khi được cấp quyền',['Bộ chọn trạng thái chỉ xuất hiện cho yêu cầu nằm trong phạm vi được phép quản lý.'],TEAL,12)
card(s,7.42,4.08,4.85,1.78,'Trước khi đóng hoặc hủy',['Đảm bảo thông tin đã được cập nhật và nhóm liên quan biết yêu cầu không còn mở.'],GOLD,12)

# Adviser - loans
s=base('B  •  Tư vấn viên / Nhân viên','Yêu cầu vay, sản phẩm và hợp đồng','Luồng nghiệp vụ phổ biến: ghi nhận nhu cầu → chọn sản phẩm phù hợp → lập hợp đồng → theo dõi trạng thái.')
card(s,.73,1.95,3.83,2.45,'01  Yêu cầu vay',['Mở hồ sơ khách hàng hoặc Yêu cầu vay.','Tạo/cập nhật thông tin đề nghị theo dữ liệu khách cung cấp.','Theo dõi phân công và trạng thái xử lý.'],TEAL,13)
card(s,4.75,1.95,3.83,2.45,'02  Sản phẩm vay',['Xem sản phẩm đang hiển thị cho tài khoản.','Nhập số tiền/kỳ hạn để tính khoản vay nếu có chức năng.','Kết quả tính là theo quy tắc sản phẩm hiện hành.'],BLUE,13)
card(s,8.77,1.95,3.83,2.45,'03  Hợp đồng',['Tạo từ khách hàng/yêu cầu vay và sản phẩm.','Bấm Tính; hệ thống kiểm tra giới hạn và tính lại.','Lưu, đính kèm hồ sơ và theo dõi duyệt.'],GOLD,13)
rect(s,.78,4.85,11.8,.92,'EAF4F7',True)
textbox(s,1.02,5.06,11.3,.42,'Tài liệu hợp đồng hỗ trợ DOCX/PDF/PNG/JPG, tối đa 25 MB. Tệp được quét trước khi lưu; tải xuống cần xác thực.',12,INK)
textbox(s,.84,6.08,11.6,.52,'Không cam kết duyệt khoản vay dựa trên kết quả ước tính. Quyết định và điều kiện cuối cùng theo quy trình nghiệp vụ được phê duyệt.',11,RED,True)

# Adviser - tasks
s=base('B  •  Tư vấn viên / Nhân viên','Công việc, lịch và KPI cá nhân','KPI chỉ ghi nhận kết quả mới nhất đã được người có thẩm quyền xác minh.')
steps(s,.78,1.9,6.3,[('Mở Công việc hoặc Lịch công việc','Chọn kế hoạch đang thực hiện; lọc theo chi nhánh/trạng thái nếu cần.'),('Xem task được giao','Đọc chỉ tiêu, đơn vị, hạn chót và lịch sử cập nhật.'),('Nộp kết quả','Nhập số thực đạt, ngày thực hiện và giải trình; đính kèm minh chứng nếu cần.'),('Theo dõi phản hồi','Chờ xác minh; bổ sung hoặc nộp bản điều chỉnh nếu được yêu cầu.')],.94)
card(s,7.65,1.97,4.72,2.02,'Tệp minh chứng',['Tối đa 5 tệp PDF/JPG/JPEG/PNG.','Tối đa 10 MB mỗi tệp, 25 MB tổng.','Tệp hết hạn theo quy định lưu trữ của hệ thống.'],TEAL,12)
card(s,7.65,4.23,4.72,1.88,'KPI được tính thế nào?',['Chỉ revision mới nhất đã xác minh được cộng.','Nếu kết quả đang chờ xác minh, KPI chưa cập nhật.'],BLUE,12)

# Manager
s=base('C  •  Quản lý chi nhánh','Điều hành khách hàng, kế hoạch và công việc','Các chức năng quản lý chỉ khả dụng khi được cấp permission và phạm vi chi nhánh tương ứng.')
card(s,.74,1.9,3.85,2.08,'Khách hàng & phân công',['Theo dõi hồ sơ trong chi nhánh được giao.','Phân công tư vấn viên khi có customers.assign.','Theo dõi lịch sử chăm sóc và trạng thái.'],TEAL,12)
card(s,4.75,1.9,3.85,2.08,'Kế hoạch & KPI',['Tạo kế hoạch cho chi nhánh đang hoạt động.','Chọn kỳ, chỉ tiêu và mục tiêu từ danh mục KPI.','Gửi duyệt; không tự duyệt kế hoạch do mình tạo.'],BLUE,12)
card(s,8.76,1.9,3.85,2.08,'Công việc & xác minh',['Tạo task từ kế hoạch đã được duyệt.','Giao người nhận, hạn chót và chỉ tiêu.','Xác minh kết quả hoặc yêu cầu bổ sung kèm lý do.'],GOLD,12)
rect(s,.77,4.36,11.8,1.2,'EAF4F7',True)
textbox(s,1.0,4.61,11.25,.35,'Luồng kế hoạch: Bản nháp  →  Chờ duyệt  →  Đang thực hiện  →  Lưu trữ',16,NAVY,True,PP_ALIGN.CENTER)
textbox(s,1.03,5.06,11.2,.28,'Chỉ kế hoạch đang thực hiện mới cho phép tạo công việc.',11,MUTED,False,PP_ALIGN.CENTER)
textbox(s,.88,6.0,11.5,.48,'Khi duyệt/từ chối task hoặc kế hoạch, ghi lý do rõ ràng để người tạo biết cần điều chỉnh gì.',11,RED,True)

# Manager approvals and reports
s=base('C  •  Quản lý chi nhánh','Duyệt kết quả và theo dõi hoạt động','Thực hiện kiểm tra chéo dữ liệu, minh chứng và đúng phạm vi trước khi ra quyết định.')
steps(s,.8,1.95,6.1,[('Mở task đang chờ xác minh','Kiểm tra chỉ tiêu, kỳ kế hoạch, người nộp và revision mới nhất.'),('Đối chiếu kết quả','So sánh số liệu, ngày thực hiện, giải trình và minh chứng.'),('Ra quyết định','Xác minh; hoặc yêu cầu bổ sung/từ chối kèm lý do.'),('Theo dõi báo cáo','Dùng bộ lọc chi nhánh/người dùng; KPI thay đổi sau khi xác minh.')],.91)
card(s,7.3,2.0,5.0,1.83,'Duyệt hợp đồng',['Cần loan-contracts.review.','Quản lý không tự duyệt hợp đồng do mình tạo.','Hoàn tất hợp đồng có thể yêu cầu nhập lý do.'],BLUE,12)
card(s,7.3,4.08,5.0,1.8,'Báo cáo & nhật ký',['Báo cáo khách hàng, kế hoạch, tổng hợp, hợp đồng.','Nhật ký hiển thị thao tác trong phạm vi audit.read.'],TEAL,12)

# Admin users
s=base('D  •  Quản trị viên','Quản lý người dùng và chi nhánh','Thay đổi tài khoản, phân công quản lý và quyền truy cập cần đúng thẩm quyền; các thao tác được ghi nhận nhật ký.')
steps(s,.8,1.85,6.2,[('Tạo tài khoản nhân viên','Vào Nhân viên → Tạo mới; nhập thông tin và cấp thông tin đăng nhập an toàn.'),('Gán vai trò nghiệp vụ','Chọn vai trò và phạm vi được phép; nhân viên mới cần đổi mật khẩu lần đầu.'),('Tạo hoặc mở chi nhánh','Chi nhánh chưa có quản lý vẫn ở trạng thái chưa hoạt động.'),('Gán quản lý chi nhánh','Chọn tài khoản nhân viên hoạt động đủ điều kiện; chi nhánh được kích hoạt.')],.94)
card(s,7.35,1.93,4.95,1.9,'Vô hiệu hóa tài khoản',['Nhập lý do theo yêu cầu.','Phiên đăng nhập hiện tại bị thu hồi.','Nếu là quản lý chi nhánh, trạng thái chi nhánh và nhánh con có thể bị ảnh hưởng.'],GOLD,12)
card(s,7.35,4.1,4.95,1.74,'Quy tắc chi nhánh',['Chi nhánh con chỉ hoạt động khi cha đang hoạt động.','Không ngừng hoạt động chi nhánh cha khi nhánh con vẫn hoạt động.'],BLUE,12)

# Admin permissions
s=base('D  •  Quản trị viên','Vai trò, quyền và phạm vi dữ liệu','Dùng Vai trò & quyền để xem hoặc cấu hình các quyền được ủy quyền cho tài khoản/role.')
labels=[('OWN','Dữ liệu của chính người dùng'),('ASSIGNED','Dữ liệu được phân công'),('BRANCH','Chi nhánh được giao và nhánh con theo cấu hình'),('ALL','Toàn hệ thống; chỉ cấp khi được ủy quyền rõ ràng')]
for i,(k,v) in enumerate(labels):
    yy=1.92+i*.79; rect(s,.88,yy,1.48,.45,[TEAL,BLUE,'327C95',NAVY][i],True); textbox(s,.88,yy+.1,1.48,.22,k,12,WHITE,True,PP_ALIGN.CENTER); textbox(s,2.68,yy+.08,9.5,.3,v,14,INK)
rect(s,.86,5.35,11.5,.68,'FFF5DE',True)
textbox(s,1.08,5.54,11.0,.28,'Vai trò MANAGE định danh quản lý chi nhánh nhưng không tự có toàn bộ quyền chức năng; cấp quyền cần thiết qua role tùy chỉnh.',12,INK)
textbox(s,.91,6.24,11.4,.35,'Không cấp quyền vượt thẩm quyền ủy quyền. OPERATOR là role hệ thống được bảo vệ; không chỉnh sửa ma trận tại trang vai trò.',11,RED,True)

# Status catalog administration latest
s=base('D  •  Quản trị viên','Danh mục trạng thái: màu và sơ đồ chuyển đổi','Cấu hình quy tắc trước, kiểm tra trên môi trường phù hợp rồi mới bật thực thi cho người dùng.')
steps(s,.8,1.88,6.25,[('Mở Quản lý trạng thái khách hàng','Tạo/sửa trạng thái, tên, mã, màu và thứ tự hiển thị.'),('Chọn màu nhãn','Dùng bảng màu, nhập mã HEX hoặc chọn màu đã lưu.'),('Tạo nhánh chuyển đổi','Chọn trạng thái Từ → Đến; bật yêu cầu ghi chú nếu cần.'),('Lưu và kiểm tra cấu hình','Lưu sơ đồ; xác nhận các trạng thái đích đang hoạt động.')],.94)
card(s,7.42,1.97,4.85,1.85,'Bật Thực thi quy tắc',['API chỉ chấp nhận các nhánh đã lưu. Cần có ít nhất một nhánh.','Tắt chế độ này để tiếp tục hành vi chuyển trạng thái hiện tại.'],TEAL,12)
card(s,7.42,4.09,4.85,1.85,'Tác động & lưu ý',['Cấu hình không đổi trạng thái hồ sơ đang có.','Đổi màu chỉ ảnh hưởng cách hiển thị; không đổi mã trạng thái.','Thay đổi được ghi nhật ký quản trị.'],BLUE,12)

# Admin products/catalog
s=base('D  •  Quản trị viên','Cấu hình danh mục, sản phẩm và trạng thái','Cấu hình dùng chung ảnh hưởng đến quy trình nghiệp vụ; chỉ người được ủy quyền mới chỉnh sửa.')
card(s,.76,1.95,3.86,2.27,'Sản phẩm vay',['Tạo/cập nhật thông tin sản phẩm.','Cấu hình phiên bản công thức; phiên bản đã phát hành được lưu cùng hợp đồng.','Công bố hoặc ngừng cung cấp theo quyền.'],TEAL,12)
card(s,4.75,1.95,3.86,2.27,'Danh mục KPI',['Quản lý chỉ tiêu và đơn vị đo dùng chung.','Đảm bảo tên, đơn vị và cách đo nhất quán trước khi tạo kế hoạch.'],BLUE,12)
card(s,8.74,1.95,3.86,2.27,'Trạng thái khách hàng',['Tạo/sửa và bật/tắt trạng thái vòng đời.','Màu trạng thái hiển thị thống nhất ở danh sách và hồ sơ.'],GOLD,12)
rect(s,.8,4.67,11.75,1.02,'EAF4F7',True)
textbox(s,1.04,4.91,11.25,.44,'Thay đổi danh mục/công thức cần được kiểm tra nghiệp vụ và thông báo cho người dùng trước khi áp dụng.',14,NAVY,True,PP_ALIGN.CENTER)
textbox(s,.92,6.04,11.4,.43,'Không dùng dữ liệu khách hàng thật trong môi trường mẫu/đào tạo. Không tự suy diễn điều kiện hoặc cam kết tài chính.',11,RED,True)

# workflows
s=base('E  •  Quy trình tham chiếu','Vòng đời hồ sơ và hợp đồng','Tên trạng thái có thể khác theo quy trình tổ chức; luôn dùng trạng thái hiển thị trên hồ sơ.')
flow=[('Tiếp nhận','Tạo hồ sơ'),('Chăm sóc','Cập nhật lịch sử'),('Nhu cầu vay','Tạo yêu cầu'),('Lập hợp đồng','Tính & lưu'),('Rà soát','Duyệt / bổ sung'),('Hoàn tất','Theo dõi kết quả')]
for i,(a,b) in enumerate(flow):
    x=.65+i*2.1; rect(s,x,2.34,1.78,1.15,[NAVY,BLUE,'25859A',TEAL,'25859A',NAVY][i],True)
    textbox(s,x+.07,2.55,1.64,.28,a,13,WHITE,True,PP_ALIGN.CENTER)
    textbox(s,x+.07,2.93,1.64,.25,b,10,'DCEAF0',False,PP_ALIGN.CENTER)
    if i<5: textbox(s,x+1.81,2.69,.27,.28,'›',22,MUTED,True,PP_ALIGN.CENTER)
card(s,.85,4.15,5.55,1.55,'Luôn cập nhật hồ sơ',['Ghi lịch sử chăm sóc đầy đủ, khách quan.','Lưu dữ liệu đúng khách hàng và chi nhánh.'],TEAL,12)
card(s,6.75,4.15,5.55,1.55,'Luôn để lại dấu vết',['Giải trình, lý do duyệt/từ chối và minh chứng.','Kiểm tra lịch sử/audit khi cần truy vết.'],BLUE,12)

# Troubleshooting
s=base('E  •  Xử lý tình huống','Khi không thao tác được','Đọc thông báo của hệ thống trước; tránh thử lặp lại với dữ liệu không chắc chắn.')
rows=[('Không thấy menu/nút','Thiếu permission hoặc scope; xác nhận tài khoản, chi nhánh và vai trò.'),('Bị từ chối khi lưu','Kiểm tra trường bắt buộc, trạng thái hồ sơ và quyền thao tác.'),('Không tìm thấy khách hàng','Kiểm tra bộ lọc và phạm vi dữ liệu; hỏi người phụ trách phân công.'),('Tệp tải lên bị chặn','Kiểm tra định dạng/dung lượng; scanner hoặc dịch vụ nền có thể chưa sẵn sàng.'),('KPI chưa đổi','Kết quả mới có thể đang chờ xác minh; chỉ kết quả đã xác minh được tính.'),('Phiên hết hạn','Đăng nhập lại; nếu lỗi tiếp diễn, cung cấp thời điểm và nội dung thông báo cho hỗ trợ.')]
for i,(a,b) in enumerate(rows):
    yy=1.75+i*.72
    if i%2==0: rect(s,.78,yy,11.75,.62,PALE,True)
    textbox(s,1.0,yy+.13,2.65,.29,a,12,NAVY,True)
    textbox(s,3.78,yy+.1,8.45,.39,b,11,INK)

# Safety and closing
s=base('E  •  An toàn dữ liệu','Checklist trước khi hoàn tất thao tác','Dành một nhịp kiểm tra để giảm nhầm hồ sơ, sai chi nhánh và quyết định thiếu căn cứ.')
checks=[('ĐÚNG HỒ SƠ','Họ tên/số điện thoại/định danh khớp người cần xử lý.'),('ĐÚNG PHẠM VI','Khách hàng, hợp đồng, kế hoạch thuộc đúng chi nhánh.'),('ĐỦ CĂN CỨ','Thông tin tài chính và minh chứng có nguồn, còn hiệu lực.'),('CÓ LÝ DO','Duyệt, từ chối, bổ sung, phân công có ghi nhận lý do khi cần.'),('BẢO MẬT','Không gửi mật khẩu/CCCD/tài liệu nhạy cảm qua kênh không được duyệt.')]
for i,(a,b) in enumerate(checks):
    yy=1.85+i*.82; c=s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(.95), Inches(yy+.03), Inches(.4), Inches(.4)); c.fill.solid(); c.fill.fore_color.rgb=rgb(TEAL); c.line.fill.background()
    textbox(s,.95,yy+.115,.4,.18,'✓',13,WHITE,True,PP_ALIGN.CENTER)
    textbox(s,1.65,yy,2.2,.3,a,12,BLUE,True); textbox(s,3.8,yy,8.2,.43,b,12,INK)
rect(s,.82,6.16,11.7,.55,NAVY,True)
textbox(s,1.05,6.30,11.2,.23,'Cảm ơn bạn đã sử dụng Finance CRM  •  Liên hệ quản trị viên khi cần hỗ trợ quyền hoặc truy cập.',12,WHITE,True,PP_ALIGN.CENTER)

# Function-by-function operational playbook
s=base('Hướng dẫn theo chức năng','Khách hàng: tìm kiếm và lọc hồ sơ','Dùng chức năng lọc trước khi mở hoặc cập nhật hồ sơ để làm đúng khách hàng.')
steps(s,.8,1.9,6.25,[('Mở Khách hàng','Chọn menu Khách hàng & tư vấn → Khách hàng.'),('Tìm hồ sơ','Nhập tên, số điện thoại hoặc email vào ô tìm kiếm.'),('Thu hẹp kết quả','Chọn trạng thái/chi nhánh nếu bộ lọc được cấp; chuyển trang nếu cần.'),('Mở chi tiết','Chọn dòng khách hàng; kiểm tra thông tin nhận diện trước thao tác.')],.94)
card(s,7.42,2.0,4.85,1.8,'Trên danh sách',['Có thể thấy trạng thái và số hợp đồng.','Phạm vi kết quả phụ thuộc quyền của tài khoản.'],TEAL,12)
card(s,7.42,4.08,4.85,1.8,'Trước khi sửa',['Đối chiếu tối thiểu họ tên và số điện thoại.','Không tạo hồ sơ mới nếu hồ sơ đúng đã tồn tại.'],GOLD,12)

s=base('Hướng dẫn theo chức năng','Khách hàng: tạo hồ sơ và ghi nhận chăm sóc','Hồ sơ mới yêu cầu họ tên và số điện thoại; thông tin tùy chọn giúp hoàn thiện dữ liệu.')
steps(s,.8,1.85,6.4,[('Chọn Thêm khách hàng','Nhập họ tên, số điện thoại; bổ sung email, ngày sinh, CCCD/địa chỉ nếu có.'),('Lưu hồ sơ','Đọc xác nhận lưu và mở lại hồ sơ để rà dữ liệu.'),('Ghi nhận lần chăm sóc','Tại hồ sơ, cập nhật trạng thái, kết quả và ghi chú theo thông tin thực tế.'),('Kiểm tra lịch sử','Xem lịch sử trạng thái/chăm sóc để tránh ghi trùng hoặc sai khách.')],.95)
card(s,7.45,1.98,4.8,1.92,'Ngày sinh và thông tin tùy chọn',['Ngày sinh hiển thị ngày/tháng/năm.','Không nhập dữ liệu chưa xác minh như dữ kiện chắc chắn.'],BLUE,12)
card(s,7.45,4.18,4.8,1.7,'Xóa mềm hồ sơ',['Chỉ ADMIN toàn hệ thống được phép.','Xác nhận cẩn thận: hồ sơ bị ẩn khỏi thao tác nghiệp vụ.'],RED,12)

s=base('Hướng dẫn theo chức năng','Khách hàng: phân công một hoặc nhiều hồ sơ','Phân công hàng loạt dùng chung một tư vấn viên cho tất cả hồ sơ đang chọn.')
steps(s,.8,1.9,6.25,[('Chọn hồ sơ','Đánh dấu checkbox từng khách hoặc chọn các dòng trên trang.'),('Chọn tư vấn viên','Chọn tài khoản ADVISING đang hoạt động trong phạm vi.'),('Nhập lý do','Ghi lý do phân công/điều chỉnh theo quy trình của đơn vị.'),('Gửi và kiểm tra','Gửi một lần; tối đa 100 khách. Mở hồ sơ để xác nhận người phụ trách.')],.94)
card(s,7.42,2.02,4.85,1.8,'Lưu ý khi chọn nhiều',['Lựa chọn được giữ khi chuyển trang.','Nếu một khách hoặc nhân viên ngoài phạm vi, toàn bộ yêu cầu bị từ chối.'],GOLD,12)

s=base('Hướng dẫn theo chức năng','Nhập khách hàng từ CSV/XLSX','Chức năng nhập chạy nền và không có bước xem trước, vì vậy kiểm tra tệp trước khi tải lên.')
steps(s,.8,1.85,6.3,[('Chuẩn bị tệp','Dùng CSV hoặc XLSX; so cột theo mẫu hướng dẫn và kiểm tra số điện thoại.'),('Chọn chi nhánh','Mở Nhập khách hàng, chọn chi nhánh thuộc phạm vi của bạn.'),('Tải tệp lên','Chọn tệp tối đa 20 MB và xác nhận tải lên để bắt đầu xử lý.'),('Theo dõi kết quả','Xem trạng thái batch và số nhập thành công, trùng, lỗi; mở chi tiết lỗi nếu cần.')],.95)
card(s,7.43,1.98,4.8,1.86,'Cách xử lý kết quả',['Dòng hợp lệ được ghi nhận.','Dòng trùng/lỗi được bỏ qua và đếm riêng.','Chi tiết lỗi hiển thị số dòng và mã lỗi.'],TEAL,12)
card(s,7.43,4.12,4.8,1.78,'Nếu nút tải lên bị khóa',['Dịch vụ quét tệp, worker/queue hoặc schema có thể chưa sẵn sàng.','Báo quản trị viên; không lặp tải tệp liên tục.'],RED,12)

s=base('Hướng dẫn theo chức năng','Yêu cầu vay: tạo, tìm và đổi trạng thái','Yêu cầu vay ghi nhận nhu cầu; đây chưa phải quyết định phê duyệt khoản vay.')
steps(s,.8,1.9,6.25,[('Tạo từ hồ sơ khách hàng','Mở khách hàng → Tạo yêu cầu vay.'),('Nhập nhu cầu','Chọn sản phẩm nếu phù hợp; nếu không, mô tả chủ đề vay. Có thể thêm ghi chú.'),('Tìm yêu cầu','Tại trang Yêu cầu vay, tìm theo tên, nội dung hoặc điện thoại.'),('Đổi trạng thái','Người có quyền chọn Đang mở, Đã đóng hoặc Đã hủy ngay trên thẻ yêu cầu.')],.94)
card(s,7.42,2.02,4.85,1.83,'Khi đổi trạng thái',['Xác nhận đúng yêu cầu trước khi đóng/hủy.','Nếu không thấy bộ chọn trạng thái, kiểm tra quyền quản lý và phạm vi.'],GOLD,12)

s=base('Hướng dẫn theo chức năng','Sản phẩm vay: tra cứu và tính khoản vay','Nhân viên dùng sản phẩm khả dụng để tư vấn; việc cấu hình sản phẩm/công thức thuộc người được ủy quyền.')
steps(s,.8,1.9,6.25,[('Mở Sản phẩm vay','Tìm theo tên/mã và dùng bộ lọc loại hoặc nguồn.'),('Mở chi tiết sản phẩm','Đọc điều kiện, giới hạn, kỳ hạn và trạng thái công bố.'),('Nhập thông số tính','Nhập số tiền/kỳ hạn theo biểu mẫu sản phẩm; kiểm tra giới hạn trước khi tính.'),('Dùng kết quả đúng cách','Trình bày là kết quả theo công thức sản phẩm; không coi là phê duyệt tín dụng.')],.94)
card(s,7.42,2.0,4.85,1.84,'Quản trị sản phẩm',['Người có quyền có thể tạo/sửa sản phẩm, cập nhật công thức phiên bản và công bố/ngừng cung cấp.','Chỉ dùng công thức đã được phê duyệt.'],BLUE,12)

s=base('Hướng dẫn theo chức năng','Hợp đồng: lập, rà soát và xử lý','Hợp đồng lưu snapshot sản phẩm/công thức để bảo toàn điều kiện tại thời điểm lập.')
steps(s,.8,1.83,6.3,[('Tạo hợp đồng','Từ hồ sơ khách hàng chọn Tạo hợp đồng; liên kết yêu cầu vay nếu có.'),('Chọn sản phẩm và nhập thông tin','Chọn gói vay, số tiền/kỳ hạn và thông tin bắt buộc.'),('Bấm Tính rồi kiểm tra','Hệ thống tính lại và kiểm tra điều kiện; rà kết quả trước khi lưu.'),('Đính kèm và gửi xử lý','Tải DOCX/PDF/PNG/JPG tối đa 25 MB; mở hợp đồng để theo dõi.')],.95)
card(s,7.42,1.95,4.85,1.86,'Người duyệt',['Duyệt/từ chối cần loan-contracts.review.','Từ chối và hoàn tất hợp đồng yêu cầu lý do được lưu vào lịch sử.'],TEAL,12)
card(s,7.42,4.1,4.85,1.78,'Quản lý tài liệu',['Tải xuống cần xác thực. Thay thế giữ phiên bản cũ; xóa là xóa mềm.','Tệp được quét bảo mật trước khi lưu.'],BLUE,12)

s=base('Hướng dẫn theo chức năng','Kế hoạch: tạo chỉ tiêu và gửi duyệt','Chỉ kế hoạch đang thực hiện mới dùng để tạo công việc.')
steps(s,.8,1.86,6.25,[('Mở Kế hoạch → Tạo kế hoạch','Nhập tên, khoảng ngày và chọn chi nhánh đang hoạt động.'),('Thêm chỉ tiêu','Chọn hạng mục KPI từ danh mục, nhập mục tiêu; thêm dòng nếu cần.'),('Lưu bản nháp','Rà chi nhánh, kỳ kế hoạch và mục tiêu trước khi lưu.'),('Gửi duyệt','Chuyển sang Chờ duyệt; theo dõi kết quả duyệt hoặc lý do từ chối.')],.95)
card(s,7.42,1.98,4.85,1.87,'Sau khi gửi',['Kế hoạch đang chờ duyệt không sửa được.','Nếu bị từ chối, chỉnh sửa và gửi lại.','Người tạo không tự duyệt, trừ thẩm quyền toàn hệ thống được quy định.'],GOLD,12)

s=base('Hướng dẫn theo chức năng','Danh mục KPI: quản lý hạng mục đo','Danh mục KPI cung cấp tên và đơn vị thống nhất để lập kế hoạch.')
steps(s,.8,1.93,6.15,[('Mở Danh mục KPI','Xem các hạng mục và đơn vị hiện có.'),('Tạo hạng mục khi cần','Nhập tên và đơn vị rõ ràng, tránh trùng nghĩa.'),('Rà soát trước khi dùng','Thống nhất với đơn vị nghiệp vụ cách ghi nhận chỉ tiêu.'),('Dùng trong kế hoạch','Chọn hạng mục và nhập mục tiêu cho kỳ/chi nhánh.')],.93)
card(s,7.32,2.02,4.95,1.8,'Quyền quản lý',['Chỉ người có plans.catalog.manage và thẩm quyền phù hợp mới sửa danh mục.','Tên/đơn vị thay đổi có thể ảnh hưởng cách hiểu báo cáo.'],BLUE,12)

s=base('Hướng dẫn theo chức năng','Công việc: nhận việc và nộp kết quả','Mỗi lần nộp tạo một revision; chỉ revision mới nhất đã xác minh được tính vào KPI.')
steps(s,.8,1.82,6.3,[('Mở Công việc','Chọn kế hoạch đang thực hiện; lọc hàng đợi chưa hoàn tất hoặc Tất cả.'),('Mở task','Đọc chỉ tiêu, đơn vị, người giao, hạn và mô tả.'),('Nộp kết quả','Nhập số đạt, ngày thực hiện và giải trình ngắn gọn.'),('Theo dõi xác minh','Chờ người duyệt; nếu cần bổ sung/từ chối, cập nhật và nộp revision mới.')],.94)
card(s,7.42,1.95,4.85,1.9,'Tệp minh chứng',['Tối đa 5 PDF/JPG/JPEG/PNG.','10 MB mỗi tệp, tổng tối đa 25 MB.','Không gửi dữ liệu nhạy cảm trong giải trình.'],TEAL,12)
card(s,7.42,4.13,4.85,1.75,'Trạng thái kết quả',['Chờ xác minh: chưa cộng KPI.','Cần bổ sung/từ chối: đọc lý do.','Đã xác minh: được tính vào KPI.'],BLUE,12)

s=base('Hướng dẫn theo chức năng','Công việc: tạo task và xác minh kết quả','Người tạo task và người xác minh cần quyền riêng; người nộp không thể tự xác minh.')
steps(s,.8,1.88,6.3,[('Tạo task từ kế hoạch ACTIVE','Chọn chỉ tiêu, chi nhánh áp dụng và hạn chót.'),('Chọn người nhận','Nếu được cấp quyền xem nhân viên, chọn người phụ trách; nếu không, task giao người tạo.'),('Mở kết quả mới nhất','Đối chiếu số liệu, ngày thực hiện, giải trình và tệp minh chứng.'),('Ra quyết định','Xác minh hoặc yêu cầu bổ sung/từ chối; hai quyết định sau cần lý do.')],.94)
card(s,7.42,2.0,4.85,1.83,'Vòng đời task',['Nộp kết quả tạo revision mới.','Không nộp tiếp khi revision mới nhất đang chờ xác minh.','Bản điều chỉnh cũng cần được xác minh lại.'],GOLD,12)

s=base('Hướng dẫn theo chức năng','Lịch công việc: xem hạn theo ngày/tháng','Lịch giúp nhận biết hạn gần đến; xử lý chi tiết trong task tương ứng.')
steps(s,.8,1.95,6.15,[('Mở Lịch công việc','Chọn chế độ ngày/tháng nếu có trên màn hình.'),('Di chuyển thời gian','Dùng điều hướng lịch để xem kỳ trước/kế tiếp.'),('Chọn một task','Mở chi tiết để đọc người nhận, hạn và trạng thái.'),('Cập nhật tại Công việc','Nộp kết quả hoặc xác minh trong trang Công việc theo quyền.')],.93)
card(s,7.32,2.02,4.95,1.82,'Mốc cần chú ý',['Quá hạn và việc đến hạn hôm nay cần được ưu tiên.','Lịch chỉ hiển thị task thuộc phạm vi truy cập.'],TEAL,12)

s=base('Hướng dẫn theo chức năng','Báo cáo: chọn kỳ và đọc số liệu','Bốn loại báo cáo dùng chung bộ lọc kỳ; quyền quyết định dữ liệu chi nhánh/nhân viên có thể xem.')
steps(s,.8,1.8,6.15,[('Mở nhóm Báo cáo','Chọn Khách hàng, Kế hoạch, Tổng hợp hoặc Hợp đồng vay & sản phẩm.'),('Chọn kỳ','Ngày/tuần/tháng/quý/năm; dùng mũi tên để chuyển kỳ.'),('Áp dụng bộ lọc','Chọn chi nhánh/nhân viên khi được cấp; phạm vi tự giới hạn theo quyền.'),('Đọc thẻ, biểu đồ, bảng','Kiểm tra kỳ và đơn vị; cuộn bảng ngang nếu xem trên màn hình nhỏ.')],.93)
card(s,7.32,1.94,4.95,1.94,'Bốn báo cáo',['Khách hàng: khách mới, trạng thái, phân bổ.','Kế hoạch: tiến độ và trạng thái.','Tổng hợp: khách hàng, khoản vay, giải ngân.','Khoản vay: duyệt, giải ngân, sản phẩm.'],BLUE,11)

s=base('Hướng dẫn theo chức năng','Nhân viên: tạo tài khoản và quản lý trạng thái','Cấp tài khoản theo vai trò tối thiểu cần thiết; tài khoản mới phải đổi mật khẩu lần đầu.')
steps(s,.8,1.85,6.25,[('Mở Nhân viên → Tạo mới','Nhập tên đăng nhập, tên hiển thị, mật khẩu tạm và vai trò nghiệp vụ.'),('Chọn chi nhánh nếu cần','Chỉ chọn phạm vi được phép cấp; rà lại role trước khi lưu.'),('Gửi thông tin đăng nhập an toàn','Không gửi mật khẩu qua kênh không được duyệt; yêu cầu đổi khi đăng nhập.'),('Quản lý hoạt động','Kích hoạt/vô hiệu hóa cần lý do; vô hiệu hóa thu hồi phiên đang hoạt động.')],.95)
card(s,7.42,1.97,4.85,1.86,'Cấp/thu hồi vai trò',['Cấp thêm hoặc gỡ vai trò từ dòng nhân viên trong phạm vi ủy quyền.','MANAGE được gán từ trang Chi nhánh.'],TEAL,12)
card(s,7.42,4.1,4.85,1.75,'Xóa mềm',['Chỉ tài khoản đủ quyền toàn hệ thống.','Bản ghi/lịch sử liên quan được giữ; thao tác yêu cầu lý do.'],RED,12)

s=base('Hướng dẫn theo chức năng','Chi nhánh: tạo, gán quản lý và kích hoạt','Chi nhánh cần quản lý đang hoạt động; chi nhánh con cần chi nhánh cha hoạt động.')
steps(s,.8,1.87,6.3,[('Tạo chi nhánh','Nhập mã, tên; chọn cha nếu tạo chi nhánh con.'),('Gán quản lý','Dùng Gán quản lý/Đổi quản lý; chọn nhân viên hoạt động đủ điều kiện.'),('Kích hoạt','Gán quản lý có thể kích hoạt chi nhánh; nếu thao tác riêng, nhập lý do.'),('Kiểm tra cây tổ chức','Xác nhận đúng cha-con và trạng thái; dùng nhật ký để tra thay đổi.')],.95)
card(s,7.42,1.98,4.85,1.87,'Điều kiện quan trọng',['Quản lý không phải tài khoản OPERATOR/CUSTOMER và phải hoạt động.','Không thể dừng chi nhánh cha khi còn nhánh con hoạt động.'],GOLD,12)

s=base('Hướng dẫn theo chức năng','Vai trò & quyền: cấu hình theo nguyên tắc tối thiểu','Quyền bao gồm hành động được phép và phạm vi dữ liệu áp dụng.')
steps(s,.8,1.88,6.3,[('Mở Vai trò & quyền','Chọn role cần xem; tạo role tùy chỉnh nếu được cấp quyền.'),('Chọn nhóm quyền','Rà permission theo chức năng: khách hàng, vay, kế hoạch, báo cáo…'),('Chọn phạm vi','OWN, ASSIGNED, BRANCH hoặc ALL theo nhiệm vụ cần thực hiện.'),('Lưu và xác nhận','Không cấp quyền ngoài tập được ủy quyền; kiểm tra nhật ký sau thay đổi.')],.95)
card(s,7.42,1.98,4.85,1.9,'Vai trò hệ thống',['OPERATOR được bảo vệ.','MANAGE không tự có quyền chức năng mặc định.','Dùng role tùy chỉnh để cấp chức năng cần thiết.'],BLUE,12)

s=base('Hướng dẫn theo chức năng','Nhật ký hệ thống và lịch sử chăm sóc','Nhật ký giúp truy vết thao tác quản trị; lịch sử chăm sóc giúp theo dõi tương tác khách hàng.')
steps(s,.8,1.86,6.3,[('Mở Nhật ký hệ thống','Chọn tab Nhật ký thao tác hoặc Lịch sử chăm sóc.'),('Đặt bộ lọc','Chọn khoảng ngày; lọc hành động/người dùng hoặc tư vấn viên/kết quả.'),('Tìm kiếm và phân trang','Thu hẹp dữ liệu, chuyển trang; mở sự kiện để đọc chi tiết.'),('Đối chiếu bối cảnh','Dùng thời điểm, người thao tác, đối tượng và lý do để tra cứu.')],.95)
card(s,7.42,1.98,4.85,1.86,'Phạm vi hiển thị',['Dữ liệu được giới hạn theo audit.read và quyền chi nhánh.','Chỉ người có quyền phù hợp mới xem được lịch sử của người khác.'],TEAL,12)

s=base('Hướng dẫn theo chức năng','Hồ sơ của tôi: quyền, thông báo và mật khẩu','Dùng trang tài khoản để kiểm tra vai trò/phạm vi và tùy chọn nhận thông báo.')
steps(s,.8,1.88,6.25,[('Mở Hồ sơ của tôi','Kiểm tra tên tài khoản và trạng thái hoạt động.'),('Xem quyền truy cập','Mở phần quyền để xem permission và scope hiệu lực.'),('Cài đặt thông báo','Bật/tắt thông báo thao tác; cho phép thông báo trên trình duyệt nếu được hỏi.'),('Đổi mật khẩu/đăng xuất','Dùng menu tài khoản; đăng xuất khi dùng xong thiết bị chung.')],.95)
card(s,7.42,1.98,4.85,1.86,'Nếu thiếu quyền',['Ghi lại chức năng, dữ liệu cần truy cập và chi nhánh liên quan.','Gửi yêu cầu cho quản trị viên; không dùng chung tài khoản.'],GOLD,12)

def function_detail(title, purpose, flow, fields, notes):
    s=base('Chi tiết chức năng',title,'Mỗi chức năng được trình bày theo cùng cấu trúc: tác dụng, luồng thao tác, trường thông tin và lưu ý.')
    sections=[('TÁC DỤNG',purpose,.72,TEAL),('LUỒNG THAO TÁC','\n'.join(f'{i+1}. {x}' for i,x in enumerate(flow)),1.28,BLUE),('GIẢI THÍCH TRƯỜNG NHẬP',fields,1.25,GOLD),('LƯU Ý KHI THAO TÁC','\n'.join('• '+x for x in notes),1.04,RED)]
    y=1.78
    for label,body,h,color in sections:
        rect(s,.72,y,2.35,h, color, True)
        textbox(s,.88,y+.12,2.03,h-.2,label,12,WHITE,True)
        rect(s,3.24,y,9.35,h,PALE,True)
        fs=12 if h>1 else 11
        textbox(s,3.43,y+.1,8.95,h-.16,body,fs,INK)
        y+=h+.12

function_guides=[
('Đăng nhập và đổi mật khẩu','Cho phép nhân viên xác thực và mở phiên CRM.',['Mở trang đăng nhập.','Nhập tên đăng nhập và mật khẩu được cấp.','Đổi mật khẩu nếu hệ thống yêu cầu lần đầu.','Đăng xuất sau khi hoàn tất trên thiết bị dùng chung.'],'Tên đăng nhập: định danh tài khoản; Mật khẩu: thông tin bí mật do người dùng tự bảo vệ; Mật khẩu mới: nhập theo yêu cầu hiển thị.',['Không chia sẻ tài khoản/mật khẩu.','Phiên hết hạn cần đăng nhập lại; thao tác chưa lưu có thể phải nhập lại.']),
('Hồ sơ của tôi và quyền truy cập','Giúp nhân viên xem tài khoản, vai trò, phạm vi và tùy chọn nhận thông báo.',['Mở menu Tài khoản → Hồ sơ của tôi.','Kiểm tra vai trò và chi nhánh được cấp.','Mở danh sách Quyền truy cập để xem permission/scope.','Bật hoặc tắt Thông báo thao tác rồi xác nhận trạng thái.'],'Không có biểu mẫu nghiệp vụ; công tắc thông báo bật/tắt lựa chọn nhận thông báo thao tác.',['Quyền hiển thị chỉ để tham khảo; yêu cầu quản trị viên thay đổi khi thiếu quyền.','Thông báo trình duyệt có thể cần người dùng cấp phép riêng.']),
('Tìm kiếm khách hàng','Tìm đúng hồ sơ để xem lịch sử và xử lý nghiệp vụ.',['Mở Khách hàng.','Nhập tên, số điện thoại hoặc email.','Chọn bộ lọc trạng thái/chi nhánh nếu có.','Chuyển trang và mở đúng hồ sơ.'],'Ô tìm kiếm: từ khóa nhận diện; Trạng thái: lọc vòng đời; Chi nhánh: lọc đơn vị trong phạm vi được cấp.',['Đối chiếu họ tên và số điện thoại trước khi sửa.','Không tìm thấy có thể do bộ lọc hoặc scope dữ liệu.']),
('Tạo hoặc cập nhật hồ sơ khách hàng','Lưu thông tin liên hệ và định danh cần thiết cho quá trình tư vấn.',['Chọn Thêm khách hàng hoặc mở hồ sơ cần sửa.','Nhập họ tên, số điện thoại và các thông tin đã xác nhận.','Chọn chi nhánh nếu biểu mẫu yêu cầu.','Lưu và kiểm tra lại hồ sơ.'],'Họ tên, Số điện thoại: bắt buộc; Email: phải đúng định dạng nếu nhập; Ngày sinh: ngày hợp lệ; CCCD: số giấy tờ; Địa chỉ/Quê quán/Nơi cấp/Giới tính: thông tin tùy chọn; Chi nhánh: đơn vị quản lý hồ sơ.',['Kiểm tra hồ sơ trùng trước khi tạo mới.','Chỉ nhập dữ liệu có căn cứ và đúng khách hàng.','Xóa mềm chỉ dành cho ADMIN toàn hệ thống.']),
('Phân công khách hàng','Giao một hay nhiều hồ sơ cho một tư vấn viên phụ trách.',['Đánh dấu hồ sơ trên danh sách; lựa chọn giữ khi chuyển trang.','Chọn tư vấn viên ADVISING đang hoạt động.','Nhập lý do nếu quy trình yêu cầu.','Gửi và xác nhận người phụ trách trên hồ sơ.'],'Checkbox: hồ sơ được chọn; Tư vấn viên: người nhận phân công; Lý do: bối cảnh phân công, tối đa 100 khách mỗi lần.',['Một yêu cầu áp dụng cùng một tư vấn viên cho toàn bộ hồ sơ đã chọn.','Nếu có tài nguyên ngoài phạm vi, cả yêu cầu bị từ chối.']),
('Nhập khách hàng từ CSV/XLSX','Tạo hồ sơ hàng loạt từ tệp dữ liệu đã chuẩn bị.',['Mở Nhập khách hàng → Hướng dẫn để xem cấu trúc.','Chọn chi nhánh và tệp CSV/XLSX.','Tải lên; hệ thống quét và xử lý nền.','Theo dõi số dòng thành công, trùng và lỗi.'],'Chi nhánh: đơn vị áp dụng cho cả lô; Tệp: CSV UTF-8 hoặc XLSX, tối đa 20 MB; Họ tên và Số điện thoại là cột bắt buộc; Email, Ngày sinh, CCCD, Địa chỉ, Quê quán, Giới tính, Nơi cấp là tùy chọn.',['Không có preview/xác nhận sau khi tải lên.','Tối đa 10.000 dòng, 10 sheet; XLSX không macro, công thức hoặc liên kết ngoài.','Lỗi tệp/scanner có thể dừng toàn batch; lỗi dữ liệu từng dòng được thống kê riêng.']),
('Danh mục trạng thái khách hàng','Quản lý mã, tên, màu và quy tắc chuyển đổi vòng đời khách hàng.',['Mở Quản lý trạng thái khách hàng.','Tạo/sửa trạng thái, thứ tự và màu nhãn.','Trong Sơ đồ chuyển đổi, chọn Từ → Đến và yêu cầu ghi chú nếu cần.','Lưu; chỉ bật Thực thi quy tắc sau khi rà soát nhánh.'],'Mã: định danh trạng thái; Tên: nhãn hiển thị; Màu: chọn swatch hoặc nhập HEX; Từ/Đến: trạng thái nguồn/đích; Cần ghi chú: bắt buộc lý do ở nhánh này; Thực thi quy tắc: bật kiểm tra chuyển đổi tại API.',['Khi bật, chỉ các nhánh đã lưu được phép.','Trạng thái đích phải đang hoạt động; không tạo nhánh tự chuyển về chính nó.','Cấu hình không đổi trạng thái hồ sơ hiện hữu.']),
('Tạo yêu cầu vay','Ghi nhận nhu cầu vay gắn với khách hàng để theo dõi xử lý.',['Mở hồ sơ khách hàng → Tạo yêu cầu vay.','Chọn sản phẩm nếu đã xác định; nếu chưa, mô tả nhu cầu.','Nhập số tiền/kỳ hạn mong muốn nếu có.','Ghi nhận và kiểm tra yêu cầu trong hồ sơ hoặc danh sách.'],'Sản phẩm gói vay: tùy chọn; Số tiền mong muốn: trong giới hạn sản phẩm nếu đã chọn; Kỳ hạn mong muốn: tháng và theo giới hạn sản phẩm; Nội dung yêu cầu: bắt buộc nếu chưa chọn sản phẩm; Ghi chú: bổ sung bối cảnh, tùy chọn.',['Yêu cầu vay ghi nhận nhu cầu, không phải quyết định duyệt.','Rà thông tin khách hàng và giới hạn sản phẩm trước khi lưu.']),
('Danh sách và trạng thái yêu cầu vay','Tra cứu yêu cầu theo khách hàng và quản lý trạng thái xử lý.',['Mở Yêu cầu vay.','Tìm theo tên, nội dung hoặc số điện thoại.','Đọc số tiền, kỳ hạn, nguồn và ghi chú.','Người có quyền chọn Đang mở/Đã đóng/Đã hủy.'],'Từ khóa: tìm khách/nội dung/SĐT; Trạng thái: trạng thái xử lý; các thông tin tiền, kỳ hạn, nguồn, ngày tạo là dữ liệu đọc.',['Chỉ đổi trạng thái trong phạm vi được cấp.','Xác nhận đúng yêu cầu trước khi đóng hoặc hủy.']),
('Tra cứu và tính sản phẩm vay','Xem điều kiện gói và tính khoản vay theo cấu hình hiện hành.',['Mở Sản phẩm vay.','Tìm tên/mã và lọc loại hoặc nguồn.','Mở chi tiết để đọc điều kiện và giới hạn.','Nhập đầu vào tính toán nếu chức năng có sẵn rồi xem kết quả.'],'Tìm kiếm: tên/mã sản phẩm; Loại/Nguồn: bộ lọc; Số tiền/Kỳ hạn: đầu vào tính toán, phải nằm trong giới hạn hiển thị.',['Nhân viên không sửa công thức.','Kết quả tính không thay thế quyết định duyệt tín dụng.']),
('Cấu hình sản phẩm vay','Quản lý sản phẩm, giới hạn và công thức tính theo thẩm quyền.',['Chọn Thêm sản phẩm hoặc mở sản phẩm để sửa.','Nhập tên, loại, chi nhánh/phạm vi và điều kiện.','Nhập giới hạn tiền/kỳ hạn; cấu hình công thức theo đặc tả được duyệt.','Lưu, kiểm tra rồi công bố hoặc ngừng cung cấp.'],'Tên sản phẩm: bắt buộc; Mã viết tắt: có thể để hệ thống tạo; Loại gói: phân loại; Chi nhánh: áp dụng cục bộ hoặc toàn hệ thống; Kỳ hạn tối thiểu/tối đa: tháng; Số tiền tối thiểu/tối đa: tùy chọn, đơn vị đồng; Link nguồn/Thumbnail: liên kết tham khảo/ảnh; Công thức lãi và khoản trả: biểu thức đã phê duyệt.',['Chỉ role/quyền phù hợp mới được cấu hình.','Công thức có thể tạo phiên bản bất biến; không dùng biểu thức chưa kiểm định.','Hợp đồng lưu snapshot công thức đã dùng.']),
('Tạo và theo dõi hợp đồng','Lập hồ sơ hợp đồng vay, tính điều kiện và theo dõi trạng thái duyệt.',['Từ hồ sơ khách hàng chọn Tạo hợp đồng.','Liên kết yêu cầu vay nếu có; chọn sản phẩm/loại khoản vay.','Nhập số tiền và kỳ hạn; bấm Tính để kiểm tra.','Đính kèm tài liệu, tạo hợp đồng chờ duyệt và theo dõi trong danh sách.'],'Tạo từ yêu cầu vay: liên kết nguồn; Sản phẩm/Loại khoản vay: điều khoản áp dụng; Số tiền khách vay: đồng; Kỳ hạn: tháng; Mã hợp đồng: định danh hồ sơ; Tài liệu: DOCX/PDF/PNG/JPG, tối đa 25 MB.',['Máy chủ tính lại và kiểm tra giới hạn.','Từ chối/hoàn tất cần lý do; quản lý không tự duyệt hợp đồng do mình tạo.','Tệp được quét; tải xuống yêu cầu xác thực.']),
('Duyệt hợp đồng','Ra quyết định duyệt/từ chối trong phạm vi được cấp.',['Mở Quản lý Hợp đồng và tìm hồ sơ.','Mở chi tiết, đối chiếu khách hàng, điều khoản và tài liệu.','Chọn Duyệt hoặc Từ chối.','Nếu từ chối, nhập lý do; kiểm tra lịch sử sau khi lưu.'],'Từ khóa tìm kiếm: mã hồ sơ/họ tên/CCCD/điện thoại; Lý do từ chối: bắt buộc; Lý do hoàn tất: bắt buộc khi hoàn tất.',['Cần loan-contracts.review hoặc quyền trạng thái tương ứng.','Quản lý chi nhánh không được tự duyệt hợp đồng mình tạo.','Duyệt hợp đồng đủ điều kiện có thể chuyển khách hàng sang trạng thái Đã chuyển đổi.']),
('Tạo và gửi duyệt kế hoạch','Thiết lập mục tiêu theo kỳ và chi nhánh rồi đưa vào quy trình phê duyệt.',['Mở Kế hoạch → Tạo kế hoạch nháp.','Nhập tên, kỳ, chi nhánh đang hoạt động.','Thêm chỉ tiêu từ danh mục và nhập mục tiêu.','Lưu nháp, rà lại rồi Gửi duyệt.'],'Tên kế hoạch: nhận diện; Mô tả: bối cảnh; Chi nhánh: đơn vị thực hiện; Từ ngày/Đến ngày: kỳ kế hoạch; Hạng mục: chỉ tiêu từ catalog; Mục tiêu: số cần đạt theo đơn vị chỉ tiêu.',['Chỉ ACTIVE plan tạo được task.','Không sửa khi đang chờ duyệt; kế hoạch bị từ chối có thể chỉnh sửa và gửi lại.','Người tạo không tự duyệt theo quy tắc phân quyền.']),
('Danh mục KPI','Chuẩn hóa tên chỉ tiêu và đơn vị đo dùng khi lập kế hoạch.',['Mở Danh mục KPI.','Tra cứu tên/đơn vị đang có.','Người có quyền tạo hoặc sửa hạng mục.','Chọn hạng mục trong kế hoạch và nhập mục tiêu.'],'Tên hạng mục: mô tả chỉ tiêu; Đơn vị: cách đo kết quả (ví dụ số lượng hoặc đồng); Trạng thái hoạt động: khả dụng khi lập kế hoạch.',['Tránh tạo chỉ tiêu trùng nghĩa hoặc khác đơn vị cho cùng một phép đo.','Thay đổi danh mục cần thống nhất với người lập kế hoạch/báo cáo.']),
('Tạo task và giao việc','Chuyển chỉ tiêu trong kế hoạch đang chạy thành việc có người phụ trách và hạn.',['Trong Công việc chọn kế hoạch đang thực hiện.','Chọn Tạo task, chỉ tiêu và chi nhánh.','Nhập hạn chót, nội dung; chọn người nhận nếu có quyền.','Lưu và kiểm tra task trong hàng đợi/lịch.'],'Kế hoạch: nguồn mục tiêu; Chỉ tiêu: kết quả cần đạt và đơn vị cố định; Chi nhánh: nơi thực hiện; Hạn chót: phải nằm trong kỳ kế hoạch; Người nhận: nhân viên chịu trách nhiệm; Mô tả: hướng dẫn thực hiện.',['Cần tasks.manage.','Khi không có users.read, task mặc định giao người tạo.','Chỉ tạo từ kế hoạch ACTIVE.']),
('Nộp kết quả task','Ghi nhận số thực đạt và minh chứng cho công việc được giao.',['Mở task được giao.','Nhập số kết quả và ngày thực hiện.','Viết giải trình và đính kèm minh chứng nếu cần.','Gửi và theo dõi trạng thái xác minh.'],'Kết quả thực đạt: số theo đơn vị chỉ tiêu; Ngày thực hiện: ngày phát sinh; Giải trình: bắt buộc, tối đa 4.000 ký tự; Minh chứng: tối đa 5 PDF/JPG/JPEG/PNG, 10 MB mỗi tệp, 25 MB tổng.',['Mỗi lần gửi tạo revision mới.','Không gửi tiếp khi revision gần nhất đang chờ xác minh.','Tệp được quét; chỉ tệp khả dụng và chưa hết hạn mới tải xuống được.']),
('Xác minh kết quả và cập nhật KPI','Kiểm tra kết quả nộp và quyết định ghi nhận KPI.',['Mở task có kết quả chờ xác minh.','Đối chiếu chỉ tiêu, ngày, số liệu, giải trình và minh chứng.','Chọn Xác minh, Cần bổ sung hoặc Từ chối.','Nhập lý do cho bổ sung/từ chối và lưu quyết định.'],'Quyết định: VERIFIED/NEEDS_INFO/REJECTED; Lý do: bắt buộc khi cần bổ sung hoặc từ chối; Nội dung revision và minh chứng là dữ liệu người nộp gửi.',['Người nộp không thể tự xác minh.','KPI cộng revision mới nhất đã xác minh; bản sửa sau đó chờ xác minh lại.']),
('Lịch công việc','Xem phân bố task theo thời gian và nhận biết hạn gần đến.',['Mở Lịch công việc.','Chọn ngày/tháng và chuyển kỳ cần xem.','Chọn task để xem chi tiết.','Đi sang Công việc để nộp/xác minh.'],'Bộ chọn ngày/tháng và điều hướng kỳ là bộ lọc thời gian; không nhập dữ liệu nghiệp vụ tại lịch.',['Lịch chỉ hiện task thuộc phạm vi.','Kiểm tra múi giờ/ngày hiển thị khi đối chiếu deadline.']),
('Báo cáo khách hàng','Theo dõi khách mới, trạng thái chăm sóc và phân bổ khách hàng.',['Mở Báo cáo → Khách hàng.','Chọn ngày/tuần/tháng/quý/năm.','Lọc chi nhánh/nhân viên nếu được cấp.','Đọc chỉ số, biểu đồ trạng thái và bảng chi tiết.'],'Kỳ: khoảng thống kê; Chi nhánh: đơn vị lọc; Nhân viên: tư vấn viên lọc; các lựa chọn chỉ hiện theo scope.',['Xác nhận kỳ trước khi so sánh.','Số liệu chỉ gồm dữ liệu trong phạm vi quyền.']),
('Báo cáo kế hoạch','Theo dõi tình trạng kế hoạch theo kỳ và đơn vị.',['Mở Báo cáo → Kế hoạch.','Chọn kỳ báo cáo.','Lọc chi nhánh/nhân viên khi có quyền.','Đối chiếu bảng và phân bố trạng thái.'],'Kỳ/Chi nhánh/Nhân viên: bộ lọc dữ liệu; biểu đồ và bảng là trường kết quả chỉ đọc.',['Không suy diễn tiến độ KPI từ kế hoạch chưa ACTIVE.','Phạm vi dữ liệu phụ thuộc permission/scope.']),
('Báo cáo tổng hợp','Xem bức tranh tổng quan khách hàng, khoản vay và giải ngân.',['Mở Báo cáo tổng hợp.','Chọn kỳ và phạm vi chi nhánh/nhân viên.','Đọc các chỉ số và xu hướng.','Đối chiếu với báo cáo chi tiết nếu cần truy nguyên.'],'Kỳ: thời gian tổng hợp; Chi nhánh/nhân viên: lọc khi được phép; số liệu tiền hiển thị theo đồng hoặc đơn vị rút gọn trên biểu đồ.',['Xem nhãn đơn vị và kỳ trước khi trình bày số.','Báo cáo tổng hợp không thay thế hồ sơ giao dịch.']),
('Báo cáo hợp đồng vay và sản phẩm','Phân tích duyệt, giải ngân và số liệu theo sản phẩm vay.',['Mở Báo cáo → Hợp đồng vay & sản phẩm vay.','Chọn kỳ.','Lọc chi nhánh/nhân viên nếu được phép.','Đọc tỷ lệ giải ngân, kết quả xét duyệt và bảng sản phẩm.'],'Kỳ/Chi nhánh/nhân viên: bộ lọc; chỉ số tiền, tỷ lệ và số lượng là dữ liệu kết quả.',['Kiểm tra định nghĩa chỉ số và kỳ thống kê.','Dùng chi tiết hợp đồng để xác minh trường hợp cụ thể.']),
('Quản lý nhân viên','Tạo tài khoản, gán/thu hồi role và quản lý trạng thái người dùng.',['Mở Nhân viên → Tạo mới.','Nhập username, tên hiển thị, mật khẩu tạm, role và chi nhánh phù hợp.','Dùng Cấp thêm vai trò để bổ sung scope trong thẩm quyền.','Dùng nút trạng thái để kích hoạt/vô hiệu hóa kèm lý do.'],'Tên đăng nhập: duy nhất; Tên hiển thị: tên nhân viên; Mật khẩu tạm: dùng lần đầu; Vai trò: chức năng ban đầu, không chọn MANAGE; Chi nhánh: scope áp dụng.',['Yêu cầu đổi mật khẩu khi đăng nhập lần đầu.','Vô hiệu hóa thu hồi phiên đang hoạt động.','Xóa mềm chỉ cho quyền users.manage toàn hệ thống và cần lý do.']),
('Quản lý chi nhánh','Tổ chức cây đơn vị và phân công người quản lý chi nhánh.',['Mở Chi nhánh → Tạo mới.','Nhập mã/tên và chọn cha nếu là nhánh con.','Chọn Gán quản lý/Đổi quản lý và chọn nhân viên đủ điều kiện.','Kiểm tra trạng thái và cây đơn vị sau thao tác.'],'Mã chi nhánh: mã định danh; Tên chi nhánh: tên hiển thị; Chi nhánh cha: nút cha trong cây; Quản lý: nhân viên đang hoạt động được chọn.',['Chi nhánh chưa có quản lý chưa thể hoạt động.','Chi nhánh con cần cha hoạt động.','Ngừng quản lý có thể kéo theo ngừng hoạt động các nhánh con.']),
('Vai trò và quyền','Cấp quyền chức năng và phạm vi dữ liệu cho nhóm người dùng.',['Mở Vai trò & quyền và chọn role.','Tạo role tùy chỉnh nếu cần và được phép.','Chọn permission và scope tối thiểu đáp ứng nhiệm vụ.','Lưu; kiểm tra lại quyền hiệu lực ở hồ sơ người dùng.'],'Tên/mã role: định danh; Permission: hành động được phép; Scope OWN/ASSIGNED/BRANCH/ALL: đối tượng dữ liệu; tổ chức: node chi nhánh áp dụng.',['Chỉ cấp quyền thuộc tập được ủy quyền.','OPERATOR được bảo vệ; MANAGE không tự có quyền chức năng mặc định.','Menu ẩn không phải bằng chứng duy nhất về quyền API.']),
('Nhật ký thao tác và lịch sử chăm sóc','Tra cứu ai đã làm gì và quá trình liên hệ khách hàng.',['Mở Nhật ký hệ thống.','Chọn tab Nhật ký hoặc Lịch sử chăm sóc.','Lọc khoảng ngày, người dùng/tư vấn viên, hành động/kết quả hoặc từ khóa.','Mở bản ghi và chuyển trang để đối chiếu lịch sử.'],'Từ ngày/Đến ngày: khoảng tra cứu; Hành động/Người thao tác: lọc audit; Tư vấn viên/Kết quả/Từ khóa: lọc chăm sóc.',['Chỉ xem được dữ liệu trong audit.read và scope được cấp.','Dùng audit để truy vết; không sửa sự kiện đã ghi.']),
]

for item in function_guides:
    function_detail(*item)

guide_path = OUT.parent / 'Huong_dan_su_dung_Finance_CRM_theo_chuc_nang.md'
md=['# Hướng dẫn sử dụng Finance CRM theo từng chức năng','', 'Cập nhật: 14/12/2026', '', 'Mỗi mục dưới đây nêu tác dụng, luồng thao tác, giải thích trường nhập và lưu ý. Quyền thực tế phụ thuộc role, permission và scope tài khoản.', '']
for title,purpose,flow,fields,notes in function_guides:
    md += [f'## {title}', '', '**Tác dụng**', '', purpose, '', '**Luồng thao tác**', '']
    md += [f'{i+1}. {step}' for i,step in enumerate(flow)]
    md += ['', '**Giải thích các trường thông tin nhập vào**', '', fields, '', '**Lưu ý khi thao tác**', '']
    md += [f'- {note}' for note in notes]
    md += ['']
guide_path.write_text('\n'.join(md),encoding='utf-8')

prs.save(OUT)
print(f'Created {OUT} ({len(prs.slides)} slides) and {guide_path}')
