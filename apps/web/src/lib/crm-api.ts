const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001';
export const SESSION_EXPIRED_MESSAGE = 'Phiên đăng nhập hết hạn, vui lòng đăng nhập lại';
export const SESSION_EXPIRED_EVENT = 'crm:session-expired';
export const API_DATA_CHANGED_EVENT = 'crm:api-data-changed';

const API_ERROR_MESSAGES: Record<string, string> = {
  CUSTOMER_DUPLICATE_IDENTITY: 'Không thể tạo khách hàng: số điện thoại hoặc CCCD đã tồn tại trong hệ thống.',
  MANAGE_ASSIGNMENT_REQUIRES_BRANCH_MANAGER_ENDPOINT: 'Vai trò Quản lý phải được cấp bằng chức năng phân công quản lý tại Chi nhánh.',
  MANAGE_ROLE_REVOCATION_REQUIRES_GLOBAL_ADMIN: 'Chỉ quản trị viên toàn hệ thống mới có thể thu hồi vai trò Quản lý.',
  INELIGIBLE_BRANCH_MANAGER: 'Không thể gán tài khoản khách hàng hoặc vận hành hệ thống làm quản lý chi nhánh.',
  ACTIVE_BRANCH_REQUIRES_ACTIVE_MANAGER: 'Cần gán người quản lý đang hoạt động trước khi kích hoạt chi nhánh.',
  INVALID_PLAN_PERIOD: 'Ngày kết thúc phải sau ngày bắt đầu.',
  DUPLICATE_PLAN_METRIC: 'Mỗi hạng mục chỉ được chọn một lần trong cùng kế hoạch.',
  PLAN_BRANCH_INACTIVE: 'Chi nhánh đã ngừng hoạt động; hãy chọn chi nhánh khác.',
  BRANCH_NOT_FOUND: 'Không tìm thấy chi nhánh.',
  PLAN_NOT_FOUND: 'Không tìm thấy kế hoạch.',
  PLAN_REFERENCE_NOT_FOUND: 'Chi nhánh không còn khả dụng.',
  PLAN_METRIC_CATALOG_ITEM_UNAVAILABLE: 'Hạng mục KPI không còn hoạt động; hãy chọn hạng mục khác.',
  PLAN_METRIC_CATALOG_KEY_EXISTS: 'Mã hạng mục đã tồn tại.',
  PLAN_METRIC_CATALOG_ITEM_NOT_FOUND: 'Không tìm thấy hạng mục KPI.',
  PLAN_METRIC_CATALOG_UPDATE_EMPTY: 'Không có thay đổi để lưu.',
  PLAN_PENDING_APPROVAL_CANNOT_BE_EDITED: 'Kế hoạch đang chờ duyệt nên chưa thể chỉnh sửa.',
  PLAN_STATUS_REQUIRES_APPROVAL_FLOW: 'Trạng thái chỉ được thay đổi qua quy trình phê duyệt.',
  ONLY_ACTIVE_PLANS_CAN_BE_ARCHIVED: 'Chỉ kế hoạch đang thực hiện mới có thể lưu trữ.',
  PLAN_CANNOT_BE_SUBMITTED: 'Chỉ bản nháp hoặc kế hoạch bị từ chối mới có thể gửi duyệt.',
  PLAN_NOT_PENDING_APPROVAL: 'Kế hoạch không còn chờ phê duyệt.',
  PLAN_CREATOR_CANNOT_APPROVE: 'Người tạo kế hoạch không thể tự duyệt.',
  PLAN_REJECTION_REASON_REQUIRED: 'Cần nhập lý do khi từ chối kế hoạch.',
  PLAN_STATE_CHANGED: 'Kế hoạch vừa được cập nhật. Hãy tải lại trước khi tiếp tục.',
  PLAN_ALREADY_REVIEWED: 'Kế hoạch đã có quyết định phê duyệt.',
  PLAN_DELETE_REQUIRES_ADMIN_OR_OPERATOR: 'Chỉ Admin hoặc Operator toàn hệ thống mới được xóa kế hoạch.',
  PLAN_BRANCH_CANNOT_BE_ADDED_AND_REMOVED: 'Không thể thêm và xóa cùng một chi nhánh trong một lần cập nhật.',
  PLAN_BRANCH_NOT_ASSIGNED: 'Chi nhánh cần xóa không thuộc kế hoạch.',
  CONTRACT_NOT_EDITABLE: 'Chỉ hợp đồng chờ duyệt hoặc bị từ chối mới có thể cập nhật.',
  CONTRACT_VERSION_CONFLICT: 'Hợp đồng vừa được cập nhật. Hãy tải lại trước khi tiếp tục.',
  CONTRACT_NUMBER_EXISTS: 'Số hợp đồng đã tồn tại.',
  CONTRACT_DOCUMENT_ADMIN_REQUIRED: 'Chỉ quản trị viên toàn hệ thống mới có thể thay thế hoặc xóa tài liệu hợp đồng.',
  CATALOG_CONTRACT_NUMBER_IMMUTABLE: 'Số hợp đồng của sản phẩm trong hệ thống không thể chỉnh sửa.',
  CONTRACT_PACKAGE_DETAILS_REQUIRED: 'Vui lòng nhập tên gói vay và loại khoản vay.',
  CONTRACT_NUMBER_REQUIRED: 'Vui lòng nhập số hợp đồng.',
  LOAN_CONTRACT_PRODUCT_INPUT_REQUIRED: 'Hợp đồng sản phẩm cần có số tiền vay và kỳ hạn.',
  LOAN_PRODUCT_LIMITS_NOT_MET: 'Số tiền hoặc kỳ hạn không nằm trong giới hạn của sản phẩm vay.',
  LOAN_CONTRACT_FORMULA_SNAPSHOT_REQUIRED: 'Không thể cập nhật vì thiếu dữ liệu công thức của hợp đồng.',
  LOAN_FORMULA_NEGATIVE_RESULT: 'Công thức tính khoản vay trả về giá trị không hợp lệ.',
  TASK_PLAN_NOT_ACTIVE: 'Kế hoạch chưa được kích hoạt.',
  TASK_METRIC_NOT_IN_PLAN: 'Chỉ tiêu không thuộc kế hoạch đã chọn.',
  TASK_BRANCH_NOT_IN_PLAN: 'Chi nhánh không thuộc kế hoạch đã chọn.',
  TASK_BRANCH_INACTIVE: 'Chi nhánh đã ngừng hoạt động.',
  TASK_ASSIGNEE_NOT_FOUND: 'Không tìm thấy người nhận đang hoạt động.',
  TASK_NOT_FOUND: 'Không tìm thấy công việc.',
  TASK_DUE_DATE_OUTSIDE_PLAN_PERIOD: 'Hạn chót phải nằm trong kỳ của kế hoạch.',
  TASK_RESULT_OUTSIDE_PLAN_PERIOD: 'Ngày thực hiện phải nằm trong kỳ của kế hoạch.',
  TASK_RESULT_UNIT_MISMATCH: 'Đơn vị kết quả không khớp với chỉ tiêu.',
  TASK_EVIDENCE_FILE_UNAVAILABLE: 'Tệp minh chứng không sẵn sàng, đã hết hạn hoặc không thuộc phạm vi của công việc.',
  TASK_EVIDENCE_FILE_COUNT_INVALID: 'Chỉ được nộp tối đa 5 tệp minh chứng.',
  TASK_EVIDENCE_FILE_SIZE_INVALID: 'Mỗi tệp minh chứng phải lớn hơn 0 và không vượt quá 10 MB.',
  TASK_EVIDENCE_FILE_TYPE_INVALID: 'Chỉ chấp nhận tệp PDF, JPG/JPEG hoặc PNG đúng định dạng.',
  TASK_EVIDENCE_FILE_CONTENT_INVALID: 'Nội dung tệp không khớp với định dạng đã chọn.',
  TASK_EVIDENCE_TOTAL_SIZE_INVALID: 'Tổng dung lượng tệp minh chứng không được vượt quá 25 MB.',
  TASK_EVIDENCE_RETENTION_EXPIRED: 'Đã quá thời hạn lưu minh chứng của kỳ kế hoạch này.',
  TASK_EVIDENCE_FILE_NOT_FOUND: 'Không tìm thấy tệp minh chứng hoặc tệp đã hết hạn lưu trữ.',
  TASK_EVIDENCE_ADMIN_REQUIRED: 'Chỉ quản trị viên toàn hệ thống mới có thể xóa tệp minh chứng.',
  TASK_EVIDENCE_DELETE_FAILED: 'Không thể xóa tệp minh chứng khỏi bộ lưu trữ. Tệp đã bị khóa truy cập; hãy thử lại.',
  FILE_SCANNER_UNAVAILABLE: 'Bộ quét bảo mật hiện không khả dụng. Vui lòng thử lại sau.',
  FILE_MALWARE_DETECTED: 'Tệp bị từ chối vì không vượt qua kiểm tra bảo mật.',
  TASK_EVIDENCE_CLEANUP_FAILED: 'Không thể hoàn tất việc lưu minh chứng. Vui lòng liên hệ quản trị hệ thống.',
  TASK_ALREADY_COMPLETED: 'Công việc đã hoàn thành và không thể nộp thêm kết quả.',
  TASK_RESULT_AWAITING_VERIFICATION: 'Kết quả đang chờ xác minh; chưa thể nộp revision tiếp theo.',
  TASK_RESULT_CONCURRENT_SUBMISSION: 'Có kết quả mới vừa được nộp. Hãy tải lại công việc trước khi tiếp tục.',
  TASK_RESULT_NOT_FOUND: 'Không tìm thấy kết quả cần xác minh.',
  TASK_VERIFICATION_DECISION_REQUIRED: 'Hãy chọn một quyết định xác minh hợp lệ.',
  TASK_VERIFICATION_REASON_REQUIRED: 'Cần nhập lý do cho quyết định này.',
  TASK_RESULT_NOT_LATEST: 'Chỉ có thể xác minh revision mới nhất.',
  TASK_RESULT_ALREADY_REVIEWED: 'Revision này đã được xác minh.',
  TASK_RESULT_SELF_VERIFICATION: 'Bạn không thể tự xác minh kết quả do mình nộp.',
  KPI_REQUIRES_FULL_PLAN_BRANCH_SCOPE: 'Cần quyền xem KPI trên toàn bộ chi nhánh của kế hoạch.',
  LOAN_CONTRACT_DOCUMENT_REQUIRED: 'Hãy chọn một tài liệu hợp đồng.',
  LOAN_CONTRACT_DOCUMENT_SIZE_INVALID: 'Tài liệu không được vượt quá 25 MB.',
  LOAN_CONTRACT_DOCUMENT_TYPE_INVALID: 'Chỉ chấp nhận tệp DOCX, PDF, PNG hoặc JPG hợp lệ.',
  LOAN_CONTRACT_DOCUMENT_NAME_TOO_LONG: 'Tên tệp quá dài. Vui lòng rút ngắn tên tệp.',
  LOAN_CONTRACT_DOCUMENT_CONTENT_INVALID: 'Nội dung tệp không khớp với định dạng đã chọn.',
  LOAN_CONTRACT_DOCUMENT_NOT_FOUND: 'Không tìm thấy tài liệu hợp đồng.',
  LOAN_CONTRACT_DOCUMENT_FILE_MISSING: 'Không tìm thấy tệp lưu trữ trên máy chủ.',
  LOAN_CONTRACT_DOCUMENT_STORAGE_KEY_INVALID: 'Thông tin lưu trữ tài liệu không hợp lệ.',
  CONTRACT_NOT_COMPLETED: 'Chỉ hợp đồng đã hoàn tất mới được ghi nhận giải ngân.',
  CONTRACT_AMOUNT_REQUIRED: 'Hợp đồng chưa có số tiền vay hợp lệ.',
  DISBURSEMENT_DATE_IN_FUTURE: 'Ngày giải ngân không thể nằm trong tương lai.',
  DISBURSEMENT_BEFORE_APPROVAL: 'Ngày giải ngân phải từ ngày hợp đồng được duyệt trở đi.',
  DISBURSEMENT_BEFORE_CONTRACT_COMPLETION: 'Ngày giải ngân phải từ ngày hợp đồng hoàn tất trở đi.',
  DISBURSEMENT_EXCEEDS_CONTRACT_AMOUNT: 'Tổng số tiền giải ngân vượt quá số tiền hợp đồng còn lại.',
  CUSTOMER_IMPORT_NOT_READY: 'Kho nhập dữ liệu, ClamAV hoặc worker chưa sẵn sàng.',
  IMPORT_FILE_REQUIRED: 'Hãy chọn một tệp cần nhập.',
  FILE_SIZE_LIMIT_EXCEEDED: 'Tệp vượt quá giới hạn 20 MB.',
  IDEMPOTENCY_KEY_REQUIRED: 'Mã yêu cầu không hợp lệ hoặc bị thiếu.',
  IDEMPOTENCY_KEY_REUSED: 'Mã yêu cầu này đã được dùng với nội dung khác.',
  UNSUPPORTED_FILE_TYPE: 'Chỉ chấp nhận tệp CSV hoặc XLSX.',
  IMPORT_QUEUE_UNAVAILABLE: 'Không thể đưa tệp vào hàng đợi. Hãy thử lại sau.',
};

function isLocalHostname(hostname: string) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (normalized === 'localhost' || normalized.endsWith('.localhost') || normalized === '::1') {
    return true;
  }

  const octets = normalized.split('.').map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return false;
  }
  const [first, second] = octets;
  return first === 10
    || first === 127
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 169 && second === 254);
}

export function apiBaseUrl() {
  const configured = new URL(API_BASE_URL);
  if (typeof window !== 'undefined' && isLocalHostname(configured.hostname) && isLocalHostname(window.location.hostname)) {
    configured.hostname = window.location.hostname;
    if (window.location.protocol === 'https:') {
      configured.protocol = 'https:';
      configured.port = window.location.port;
    }
  }
  return configured.origin + configured.pathname.replace(/\/$/, '');
}

function sessionExpiredError() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  return new Error(SESSION_EXPIRED_MESSAGE);
}

export async function request<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string,
): Promise<T> {
  const send = (token?: string) => {
    const headers = new Headers(options.headers);
    if (options.body && !(typeof FormData !== 'undefined' && options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${apiBaseUrl()}/api/v1${path}`, {
      ...options,
      headers,
      credentials: 'include',
      cache: 'no-store',
    });
  };

  let response = await send(accessToken);
  if (response.status === 401 && accessToken && path !== '/auth/logout') {
    try {
      const refreshed = await request<{ accessToken: string }>('/auth/refresh', { method: 'POST' });
      response = await send(refreshed.accessToken);
    } catch {
      throw sessionExpiredError();
    }
  }

  if (response.status === 401 && accessToken && path !== '/auth/logout') {
    throw sessionExpiredError();
  }

  const payload = await response.json().catch(() => null) as { code?: string; message?: string | string[] } | null;
  if (!response.ok) {
    const codeMessage = payload?.code ? API_ERROR_MESSAGES[payload.code] : undefined;
    const message = Array.isArray(payload?.message) ? payload.message.join('. ') : payload?.message;
    throw new Error(codeMessage || message || (
      response.status === 401
        ? 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'
        : 'Không thể xử lý yêu cầu. Vui lòng thử lại.'
    ));
  }
  const method = (options.method ?? 'GET').toUpperCase();
  const isReadOnlyAction = path.endsWith('/calculate');
  if (typeof window !== 'undefined' && !['GET', 'HEAD', 'OPTIONS'].includes(method) && !path.startsWith('/auth/') && !isReadOnlyAction) {
    window.dispatchEvent(new CustomEvent(API_DATA_CHANGED_EVENT, { detail: { path, method } }));
  }
  return payload as T;
}

export async function downloadFile(path: string, accessToken?: string): Promise<Blob> {
  const send = (token?: string) => fetch(`${apiBaseUrl()}/api/v1${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    credentials: 'include',
    cache: 'no-store',
  });

  let response = await send(accessToken);
  if (response.status === 401 && accessToken) {
    try {
      const refreshed = await request<{ accessToken: string }>('/auth/refresh', { method: 'POST' });
      response = await send(refreshed.accessToken);
    } catch {
      throw sessionExpiredError();
    }
  }
  if (!response.ok) {
    if (response.status === 401 && accessToken) {
      throw sessionExpiredError();
    }
    const payload = await response.json().catch(() => null) as { code?: string; message?: string | string[] } | null;
    const codeMessage = payload?.code ? API_ERROR_MESSAGES[payload.code] : undefined;
    const message = Array.isArray(payload?.message) ? payload.message.join('. ') : payload?.message;
    throw new Error(codeMessage || message || 'Không thể tải tệp.');
  }
  const blob = await response.blob();
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
  if (contentType.includes('application/json') || contentType.startsWith('text/')) {
    throw new Error('Máy chủ không trả về tệp nhị phân hợp lệ. Vui lòng thử lại hoặc liên hệ quản trị hệ thống.');
  }
  return blob;
}
