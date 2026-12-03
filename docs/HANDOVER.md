# Tài liệu bàn giao — DAC / Duy An ERP-CRM (Odoo 18)

> **Lập ngày 2026-12-03** từ việc đọc source `VikaKhang286/crm-duyan-v6`, nhánh `main`, commit `d4c1c79`.
> Nhánh `chore/handover-cleanup` (chưa push, chưa gộp) đã xử lý một số vấn đề nêu dưới đây; chỗ nào đã xử lý có ghi **[đã sửa trên nhánh]**.
> Các số dòng, số route, số file mô tả **trạng thái của `main`** trừ khi ghi khác.
> **Chưa chạy thử.** Mọi nhận định bên dưới đến từ đọc code và cấu hình. Chưa dựng Odoo, chưa chạy test,
> chưa có database nào để đối chiếu. Phần nào chưa xác minh được sẽ ghi rõ là *chưa xác minh*.

---

## 1. Tóm tắt một trang

| Mục | Nội dung |
|---|---|
| Là gì | ERP/CRM tùy biến trên **Odoo 18.0** cho công ty in và thiết kế Duy An (DAC) |
| Nghiệp vụ chính | Đơn hàng đi qua: Báo giá → Thiết kế/Cọc → Sản xuất → Thi công/Lắp đặt → Giao hàng → Hoàn thành |
| Tích hợp | Pancake / pages.fm (chat + POS), Zalo, Meta Conversions, Google Sheets, OpenClaw AI agent, website duyan.vn, các nhà cung cấp AI (OpenAI-compatible, Gemini) |
| Quy mô | 17 module, khoảng 88 nghìn dòng Python (không tính test); `dac_erp` chiếm khoảng 44 nghìn dòng |
| Hạ tầng | Docker Compose: `odoo:18.0` + `postgres:15-alpine`; riêng Zalo có thêm một service Node.js |
| Lịch sử | 195 commit, gần như toàn bộ message là "update". Commit cuối 2026-12-03, tác giả "Khang" |
| Test | Có tồn tại (13 module có test, `dac_erp` có 46 file), **chưa chạy** nên chưa biết còn xanh hay không |

**Ba điều cần biết ngay trước khi sửa code:**

1. Mỗi module có **hai bản**: ở thư mục gốc repo và trong `addons/`. Đây là quy ước có chủ đích (mục 6). Sửa một bản mà quên bản kia là lỗi.
2. **Cài lên database trống sẽ không chạy trơn.** Một số module tham chiếu menu/action trước khi file XML định nghĩa chúng được nạp (mục 7).
3. **Tài liệu `docs/` mà `CLAUDE.md` nhắc tới không tồn tại** trong repo. Phải coi `CLAUDE.md` là tài liệu cũ (mục 9).

---

## 2. Bản đồ module

### 2.1 Danh sách

| Module | Tên hiển thị | Phiên bản | Số dòng Py | Vai trò |
|---|---|---|---:|---|
| `dac_erp` | DAC ERP | 8.0 | 43.625 | **Lõi.** Đơn hàng, workflow đa vai trò, task, hóa đơn/thanh toán, thiết kế/sản xuất, toàn bộ API MCP/OpenClaw |
| `CRM_DAC` | DAC Project Extension | 4.1 | 11.683 | Đồng bộ hội thoại + tin nhắn từ Pancake/pages.fm, KPI nhân viên |
| `dac_pancake_remind` | Pancake: nhắc khách chưa trả lời | 18.0.6.9.0 | 5.611 | Khách nhắn quá hạn chưa ai trả lời → bot gửi ảnh chụp + @tag vào nhóm Zalo; lịch hẹn, nhắc việc |
| `dac_chat_playbook` | Phân tích chat & quy tắc chatbot | 18.0.1.17.0 | 6.649 | AI đọc lại tin Pancake, thống kê cách nhân viên nhắn, đề xuất quy tắc cho chatbot chào khách (cần quản lý duyệt) |
| `dac_zalo_assistant` | Trợ lý DAC qua Zalo | 18.0.3.2.0 | 3.255 | Hội thoại/thông báo Zalo, nhóm nhận thông báo, AI. Nói chuyện với service `zalo-bridge` |
| `dac_attendance` | DAC Attendance | 4.2 | 3.546 | Chấm công, lịch nghỉ lễ, xin nghỉ phép, điều chỉnh công |
| `dac_gsheet_agent` | Google Sheet AI Agent (Xe đẩy) | 18.0.1.0.0 | 2.669 | Đối chiếu Google Sheet với đơn xe đẩy, trợ lý AI tự rút kinh nghiệm |
| `dac_meta_conversion` | Chuyển đổi Meta | 18.0.1.3.0 | 2.169 | Gửi sự kiện Purchase về Meta khi tạo đơn |
| `dac_openclaw` | DAC OpenClaw Integration | 1.0 | 1.910 | Lớp webhook **gửi ra** cho OpenClaw, các bộ quét tự động (đơn trùng, task quá hạn, chất lượng dữ liệu) |
| `dac_push` | Lead Website — Push DAC Odoo | 18.0.1.15.0 | 1.754 | Nhận lead đẩy từ duyan.vn, báo vào Zalo, nhắc lead quá hạn |
| `sale_ai_invoice_reader` | AI Invoice Reader | 1.3 | 1.523 | Đọc hóa đơn bằng Gemini ngay trong đơn bán hàng |
| `dac_report` | DAC ERP Dashboard Report | 3.0 | 1.450 | Báo cáo doanh thu, mục tiêu bán hàng |
| `dac_ai_core` | Kết nối AI dùng chung | 18.0.1.2.0 | 630 | Một nơi cấu hình API AI (9router/OpenAI-compatible, Gemini): thứ tự chính → dự phòng |
| `Chameleon` | Chameleon | 1.5 | 452 | Đổi màu theme |
| `dac_pancake_connector` | Kết nối Pancake | 18.0.1.0.0 | 433 | Cấu hình kết nối Pancake Chat/POS, nhật ký API dùng chung |
| `dac_short_link` | Link rút gọn | 18.0.1.1.0 | 248 | `/p/abc` (Pancake) và `/r/abcd` (nhắc việc) cho tin Zalo |
| `home_menu` | Home Menu | 3.0 | 67 | Màn hình menu trang chủ |

### 2.2 Quan hệ phụ thuộc (theo `depends` trong manifest)

```
tầng gốc (không phụ thuộc module DAC):
  home_menu · Chameleon · dac_ai_core · dac_short_link

dac_erp ── home_menu, Chameleon  (+ sale, sale_management, account, product, hr)
 ├─ CRM_DAC ── dac_erp, home_menu
 │   ├─ dac_pancake_connector ── CRM_DAC
 │   │   └─ dac_meta_conversion ── dac_pancake_connector
 │   ├─ dac_openclaw ── dac_erp, CRM_DAC
 │   ├─ dac_report ── dac_erp, CRM_DAC
 │   └─ sale_ai_invoice_reader ── dac_erp, CRM_DAC
 ├─ dac_zalo_assistant ── dac_ai_core, dac_erp
 │   ├─ dac_push ── dac_erp, dac_zalo_assistant, dac_short_link
 │   └─ dac_pancake_remind ── dac_erp, dac_zalo_assistant, dac_push, dac_short_link, sale
 │       └─ dac_chat_playbook ── dac_pancake_remind, dac_ai_core, dac_zalo_assistant
 ├─ dac_attendance ── dac_erp (+ hr_attendance, hr_work_entry_contract)
 └─ dac_gsheet_agent ── dac_erp
```

Hệ quả thực tế: sửa `dac_erp` có thể ảnh hưởng gần như mọi module khác. Chuỗi dài nhất là
`dac_erp → dac_zalo_assistant → dac_push → dac_pancake_remind → dac_chat_playbook`.

### 2.3 Model hay bị mở rộng từ lõi Odoo

`sale.order` bị mở rộng bởi **9 module** (`dac_erp`, `CRM_DAC`, `dac_meta_conversion`, `dac_openclaw`,
`dac_pancake_connector`, `dac_zalo_assistant`, `dac_gsheet_agent`, `dac_report`, `sale_ai_invoice_reader`).
Đây là điểm va chạm lớn nhất khi nhiều người cùng làm. Ngoài ra: `res.users`, `res.partner`,
`res.config.settings` (nhiều module thêm cấu hình), `account.move`, `hr.employee`.

---

## 3. Nghiệp vụ cốt lõi

### 3.1 Vòng đời đơn hàng

Trường `sale.order.order_state_custom` ([sale_order.py:92](../addons/dac_erp/models/sale_order.py)):

`quotation` Báo giá → `deposit` Thiết kế/Cọc → `production` Sản xuất → `installation` Thi công–lắp đặt →
`delivery` Giao hàng → `completed` Hoàn thành; nhánh phụ `cancel` Hủy.

Các wizard xác nhận chuyển bước nằm trong `dac_erp/models/`: `deposit_confirm_wizard`,
`no_deposit_confirm_wizard`, `final_payment_confirm_wizard`, `production_deadline_wizard`,
`delivery_address_wizard`, `design_handover_wizard`. Logic workflow nằm ở `sale_order_workflow.py`,
`sale_order_task.py`, `sale_order_deposit_sync.py`, `account_move.py` (cọc/thanh toán xong thì đơn tự tiến bước).

### 3.2 Vai trò người dùng

Trường `res.users.dac_role` (tính toán, không lưu) ánh xạ vào 7 nhóm bảo mật trong `dac_erp`:

| `dac_role` | Nhóm | Ghi chú |
|---|---|---|
| `manager` | `group_dac_erp_manager` | Quản lý |
| `sale` | `group_dac_erp_sale` | Chỉ thấy đơn của mình |
| `sale_all` | `group_dac_erp_sale_all` | Thấy tất cả đơn (kế thừa `sale`) |
| `design` | `group_dac_erp_design` | |
| `production` | `group_dac_erp_production` | |
| `design_production` | `group_dac_erp_design_production` | Gộp design + production |
| `full_stack` | `group_dac_erp_full_stack` | Sale + Design + Production |

Mỗi vai trò có màn hình đích riêng sau khi đăng nhập (xem `debug_guard.py`). Người không phải admin bị chặn bật chế độ debug.
Có cờ `dac_is_shared_account` cho tài khoản nhiều người dùng chung.

### 3.3 Luồng dữ liệu từ bên ngoài vào

```
Pancake / pages.fm ──webhook──▶ /dac_erp/pancake_webhook ─┐
        └──cron đồng bộ──────▶ CRM_DAC (page.fm.conversation / message / customer)
duyan.vn (plugin Push DAC Odoo) ──HMAC──▶ /dac_push/v1/events ─▶ dac.web.lead ─▶ Zalo
Zalo (service Node zalo-bridge) ──Bearer──▶ /dac_zalo/bridge/events ─▶ dac_zalo_assistant
OpenClaw AI agent ──X-MCP-API-KEY──▶ /dac_erp/mcp/v1/* và /v2/*  (đọc/ghi đơn, task, hội thoại)
Odoo ──outbound webhook──▶ OpenClaw   (dac_openclaw: cron dispatch mỗi phút)
Odoo ──Purchase event──▶ Meta Conversions API   (dac_meta_conversion)
```

---

## 4. Bề mặt API và bảo mật

### 4.1 Route công khai và cách xác thực

Có **134 route**, trong đó **127 là `auth='public'` hoặc `'none'`**. Phần lớn (119 route) nằm trong `dac_erp`.
Chúng không dựa vào đăng nhập Odoo mà tự kiểm tra khóa. Đã đọc code kiểm tra, kết quả:

| Nhóm route | Cách xác thực | Khi chưa cấu hình |
|---|---|---|
| `/dac_erp/mcp/v1/*` (65 route), `/dac_erp/mcp/v2/*` (23 route) | Header `X-MCP-API-KEY`, tách khóa đọc/ghi (`MCP_READ_KEY_PARAM`, `MCP_WRITE_KEY_PARAM`) | Từ chối 401 |
| `/dac_erp/api/export/*` (8), `/api/debug/*` (2), `/api/conversation/*` (3) | Header `X-API-KEY` so với `dac_erp.export_api_key` (đã xác minh cho các route export; **chưa kiểm tra riêng** 3 route `/api/conversation/*`) | **503, từ chối** |
| `/dac_erp/api/v2/*` (5), `/dac_erp/api/v3/*` (7) | **Chưa xác minh** cơ chế xác thực | — |
| `/dac_erp/mcp/v1/staff*`, `/personal-reminders*`, `/openclaw/*` | **Chưa xác minh** từng route có gọi hàm kiểm tra khóa hay không | — |
| `/dac_erp/pancake_webhook` | Chế độ `disabled` / `api_key` / `hmac` qua ICP | **Mặc định `disabled` = không xác thực** (xem 4.2) |
| `/dac_push/v1/events` | HMAC-SHA256 trên `"<timestamp>.<body>"`, lệch tối đa 300 giây | 503 |
| `/dac_zalo/bridge/*` | `Authorization: Bearer <bridge_token>`, so sánh `hmac.compare_digest` | Từ chối |
| `/p/<code>`, `/r/<code>`, `/hen/<token>`, `/lead/<token>` | Mã/token trong URL (link gửi khách) | — |

Các khóa nằm trong **`ir.config_parameter`** (cấu hình hệ thống), không nằm trong git. Có 8 route `/dac_erp/api/export/*`
trả dữ liệu rất nhạy cảm (khách hàng, hóa đơn, thanh toán, nhân viên, tin nhắn). Chúng được bảo vệ chỉ bằng một khóa chung.

### 4.2 Phát hiện cần xử lý

| # | Mức | Phát hiện | Chi tiết |
|---|---|---|---|
| 1 | **Cao** | Webhook Pancake mặc định **không xác thực** | `pancake_webhook_controller.py:35` đặt mặc định `disabled`; chỉ ghi cảnh báo log. Đây là **chủ ý ghi trong CLAUDE.md** ("không tự fix") vì cần phối hợp với phía Pancake. Cần xác nhận production đang để chế độ nào |
| 2 | **Trung bình** | **[đã sửa trên nhánh]** Route `/pancake/dashboard` hỏng | `CRM_DAC/controllers/main.py:13` gọi `request.env['pancake.order']`, nhưng **không có model `pancake.order` nào trong repo** (grep toàn bộ). Gọi vào sẽ lỗi 500. Route lại để `auth='public'`. Cũng gọi `action_sync_pancake_all_orders()` ở dòng 51 trên model không tồn tại. Template QWeb `pancake_dashboard_template` cũng không tồn tại. Đã xóa cả hai route cùng package `controllers/` |
| 3 | Trung bình | **[đã sửa trên nhánh]** Route debug còn nằm trên production | `/dac_erp/api/debug/simple`, `/api/debug/link_order_conversation` vẫn đăng ký; có khóa bảo vệ nhưng không nên có route debug trên production. Route thứ hai còn **ghi** `order.conversation_id` qua `sudo()`. Không có nơi nào trong repo gọi tới chúng; nếu có script bên ngoài còn gọi thì khôi phục từ commit cha |
| 4 | Trung bình | Mật khẩu DB nằm trong `docker-compose.yml` | Mật khẩu Postgres được ghi thẳng trong file (không nhắc lại ở đây). Cổng chỉ bind `127.0.0.1` nên rủi ro thấp, nhưng nó đã nằm trong git của repo công khai. Nên chuyển sang biến môi trường/`.env` (đã gitignore) và đổi mật khẩu nếu từng dùng ngoài máy local |
| 5 | Thấp | Ghi đè `/web` và `/odoo` với `auth='none'` | `debug_guard.py` ghi đè controller trang chủ để chặn debug mode. Hợp lý về mục đích nhưng đụng vào luồng đăng nhập lõi, dễ vỡ khi nâng cấp Odoo |
| 6 | Thấp | Thiếu ACL | Theo CLAUDE.md, `page.fm.conversation` / `page.fm.message` là "known gap" (không có file `OPEN_QUESTIONS.md` để xem chi tiết) |

Không tìm thấy secret nào bị commit (đã grep các mẫu `api_key/secret/token/password` có giá trị dài, và tên file `.env/.pem/.key/.sql`).

---

## 5. Tác vụ nền (cron)

Có **39 cron**. Danh sách dưới đây là *giá trị khai báo trong XML*; trạng thái thật trên production có thể khác
(người dùng có thể bật/tắt trong giao diện). **Chưa xác minh.**

**Đang tắt theo mặc định (`active=False`), 6 cron:** 3 cron đồng bộ liên tục Pancake và `Retired Legacy Full Sync`
trong `CRM_DAC` (thay bằng job đồng bộ thủ công), `OpenClaw MCP Customer Care Auto-run`, `Nhắc đơn hàng chưa có tiền cọc`.

**Tần suất đáng chú ý (gây tải):**

| Chu kỳ | Cron |
|---|---|
| **Mỗi 1 phút** | 3 cron chấm công, 4 cron Zalo, gửi Meta, dispatch webhook OpenClaw, job đồng bộ Pancake thủ công |
| Mỗi 2 phút | Chatbot chào khách mới, xử lý lại / nhắc lead website |
| Mỗi 5 phút | Lấy toàn bộ tin cũ Pancake, phản hồi nhân viên trong nhóm Zalo |
| Mỗi 10 phút | Nhắc khách chưa trả lời, lịch hẹn, phân tích chat, kiểm tra Google Sheet |
| 15–30 phút | Quét hội thoại chưa gán, task quá hạn, nhắc hạn OpenClaw |
| Mỗi 1–12 giờ | Kiểm tra cọc/hoàn thành đơn, đơn trùng, digest quản lý |
| Hằng ngày / tuần | KPI, digest, dọn log, chất lượng dữ liệu, đợt phân tích chat tuần |

Quy ước trong CLAUDE.md: cron **không được raise lỗi**, phải ghi `state='failed'` + `error_message`.

---

## 6. Cấu trúc repo và vấn đề hai bản addon

### 6.1 Quy ước hiện hành (theo `docs/PARALLEL_DEVELOPMENT.md`)

- Cùng một addon tồn tại ở **gốc repo** (`dac_erp/`) và **`addons/dac_erp/`**.
- Docker local mount `./addons`. **Production chạy các addon ở thư mục gốc** của thư mục triển khai
  (đã đối chiếu SHA-256 cho 8 addon ngày 2026-11-02, xem `PRODUCTION_BASELINE_2026-11-02.md`).
- Quy tắc: *sửa ở `addons/<module>/` trước, rồi chép đúng file đã đổi sang `<module>/`, kiểm tra trước khi push*:

```sh
diff -qr -x __pycache__ -x '*.pyc' dac_erp addons/dac_erp
git diff --check
git status --short
```

### 6.2 Hiện trạng thực tế (đã kiểm tra)

| Vấn đề | Chi tiết |
|---|---|
| **Đang lệch nhau 1 file** **[đã sửa trên nhánh]** | `dac_attendance/static/src/scss/attendance_systray.scss`. Bản trong `addons/` có thêm khoảng 35 dòng CSS cho thanh bên trên điện thoại (`dac-v6-mobile-sidebar-open`). Nghĩa là thay đổi đó **chưa lên production**. Lịch sử git cho thấy commit `f779c46` chỉ thêm khối này vào `addons/`; bản gốc bị bỏ sót. Đã chép sang bản gốc trên nhánh (chỉ CSS) |
| **Rác ở thư mục gốc** **[đã sửa trên nhánh]** | `__manifest__.py`, `__init__.py`, `models/`, `views/`, `security/`, `static/`, `tests/`, `data/`, `migrations/` nằm rời ở gốc. Đây là một **bản cũ của `dac_chat_playbook`** (manifest ghi `18.0.1.7.0`, trong khi module thật là `18.0.1.17.0`; thiếu `chat_greeting.py`, `chat_gender.py`). Không file nào chỉ có ở đây, không nơi nào tham chiếu. Đã xóa 35 file trên nhánh. **Chưa xác minh được** có cấu hình triển khai nào thêm chính thư mục gốc repo vào `addons_path` hay không; nếu có sự cố, `git revert` commit đó |
| 5 module không có trong baseline | Baseline production 2026-11-02 chỉ đối chiếu 8 addon. Các module Zalo/Push/Remind/Playbook/AI/Meta/GSheet/Short-link/Pancake-connector **chưa được đối chiếu** với production |

### 6.3 Nhánh Git

| Nhánh | Trạng thái so với `main` | Ghi chú |
|---|---|---|
| `main` | — | Nhánh chính, commit cuối 2026-12-03 |
| `feat/zalo-channels-push-odoo` | **21 commit chưa vào main**, cách main 40 commit | Cuối cập nhật 2026-11-12. Cần hỏi chủ repo giữ hay bỏ |
| `codex/sync-production-20261102`, `codex/zalo-assistant`, `codex/zalo-ui-redesign`, `feat/ui-mockup-workflow` | 0 commit chưa vào main | Đã gộp hoặc lỗi thời; có thể dọn |

`.github/workflows/mockup-preview.yml` chạy cho thư mục `mockup/`, thư mục này **không có trên `main`** (chỉ ở nhánh
`feat/ui-mockup-workflow`). Workflow vì thế không có tác dụng trên `main`.

---

## 7. Dựng môi trường chạy thử

### 7.1 Những gì repo cung cấp

- `docker-compose.yml`: Postgres 15 (cổng host **5434**) + Odoo 18 (cổng host **8070**, gevent **8073**), chỉ bind `127.0.0.1`.
- `compose.zalo.yml`: service `zalo-bridge` (Node.js, thư mục `services/zalo-bridge/`). Phải chạy **kèm** file compose chính
  (`docker compose -f docker-compose.yml -f compose.zalo.yml up -d`) vì nó gọi `http://web:8069`. Bắt buộc biến `ZALO_BRIDGE_TOKEN` (≥ 32 ký tự).
- Không có `Dockerfile` cho Odoo, không có `requirements.txt`. Dùng thẳng image `odoo:18.0`. Thư viện ngoài mà code import là
  `requests` và `PIL` (Pillow), cả hai đã có sẵn trong image Odoo chính thức.

### 7.2 Những gì **thiếu** để chạy được

| Thiếu | Hậu quả | Cách xử lý |
|---|---|---|
| `config/odoo.conf` (bị `.gitignore`) | Compose mount file này. Nếu không có, Docker tạo **thư mục** trùng tên và Odoo không khởi động | Tạo file (xem 7.3) hoặc xin bản từ chủ repo |
| Database | Không có dump, không có dữ liệu mẫu | Xin bản backup từ chủ repo (không dùng DB production trực tiếp) |
| Thư mục `backups/`, `logs/` | Compose mount chúng (đã gitignore) | `mkdir backups logs` |
| Cài trên DB trống | `scripts/zalo_test_bootstrap.py` ghi rõ: *"các module DAC tham chiếu menu/client action trước khi file XML nạp; production đã có sẵn các ID này"*. Script này tạo trước các bản ghi đó, **chỉ cho DB tên `dac_zalo_test`** | Dùng DB phục hồi từ backup, hoặc dùng bootstrap script cho DB thử |

### 7.3 Mẫu `config/odoo.conf` (gợi ý, chưa kiểm chứng)

```ini
[options]
db_host = db
db_port = 5432
db_user = odoo
db_password = <lấy từ biến POSTGRES_PASSWORD, đặt mật khẩu của bạn>
addons_path = /mnt/extra-addons
admin_passwd = <tự đặt mật khẩu quản trị Odoo>
```

### 7.4 Lệnh thường dùng (từ CLAUDE.md, đã chỉnh cho đúng)

Tên container trong CLAUDE.md (`odoo-antigravity-web-1`) và DB (`demodata`) là của **máy cũ**. Trên máy bạn tên container
phụ thuộc tên thư mục dự án (dự kiến `crm-duyan-v6-web-1`; xem `docker compose ps`).

```sh
docker compose up -d
docker compose exec web odoo -d <TEN_DB> -u <MODULE> --stop-after-init           # nâng cấp module
docker compose exec web odoo -d <TEN_DB> --stop-after-init --test-enable --test-tags /<MODULE>   # test
docker compose logs -f web
```

Quy tắc của dự án: sau **mọi** thay đổi Python/XML/CSV phải chạy `-u MODULE`.

---

## 8. Quy ước và "luật" của dự án

Trích từ `CLAUDE.md` (phần này vẫn hợp lý, nhưng xem mục 9 về độ tin cậy):

- **Không sửa trực tiếp** database `production_crm`.
- Route nhận dữ liệu từ ngoài **phải** xác thực secret/HMAC (trừ webhook Pancake, ngoại lệ có chủ ý).
- Tạo hàng loạt bằng `Model.create([...])`, không tạo trong vòng lặp. Không dùng `sudo()` trong `create/write/unlink`; `sudo()` chỉ trong cron/webhook/wizard và phải ghi chú lý do.
- Model mới: thêm vào `models/__init__.py`, manifest, file ACL CSV (tối thiểu Manager + `base.group_system`).
- Vai trò mới cần record rule giới hạn domain, không chỉ ACL.
- **Không dùng multi-company**, đừng tự thêm `company_id`.
- Tích hợp: kiểm tra trùng bằng `*_fm_id` trước khi tạo bản ghi nhận vào; HTTP ra ngoài dùng `timeout=(10, 30)` và bắt `requests.exceptions.RequestException`; mã ngoài lưu `Char` + `index=True`.
- **Không xóa** cờ context `dac_skip_task_sync` và `dac_skip_order_sync` (chống lặp vô hạn giữa `sale.order` ↔ `dac.work.task`; xác nhận có 12 chỗ dùng trong 4 file).
- Log `mcp_*_log`: Manager chỉ có quyền **đọc**, có chủ ý.

---

## 9. Độ tin cậy của tài liệu hiện có

| Tài liệu | Tình trạng |
|---|---|
| `CLAUDE.md` | **[đã sửa trên nhánh]** Bản trên `main` **đã lỗi thời.** Nói có 9 addon (thực tế 17). Tham chiếu **11 file `docs/` không tồn tại** (`MODULE_REGISTRY`, `ARCHITECTURE`, `DANGER_ZONES`, `OPEN_QUESTIONS`, `GOALS`, `WARNINGS`, `SPRINT_BACKLOG`, `VIBECODE_GUIDE`, `MCP_V2_API`, `OPENCLAW_MCP_API_QUICKREF`, `DAC_ERP_CURRENT_API_REFERENCE`; không từng có trong lịch sử git). Tham chiếu thư mục `.claude/` (rules, skills, agents) nằm trong `.gitignore` nên không có trong repo (**sau đó tìm thấy bản cũ trên máy chủ production và khôi phục `rules/` + `agents/` trên nhánh**; `skills/deploy.md` cũ mô tả máy chủ khác nên không khôi phục). Tổng cộng **41 link, không link nào dẫn tới file tồn tại**. Trên nhánh: đã thay bằng bảng trỏ vào tài liệu thật, sửa lệnh Docker, sửa số dòng. Các CLAUDE.md cấp addon chưa rà soát |
| Số dòng "Danger Zones" trong `CLAUDE.md` trên `main` | **Đã lệch.** Bảng dưới là vị trí hiện tại, đã kiểm tra; nhánh đã cập nhật bảng trong `CLAUDE.md` |
| `addons/README.md` | Cũ: chỉ mô tả 5 module |
| `docs/PARALLEL_DEVELOPMENT.md`, `PRODUCTION_BASELINE_2026-11-02.md` | **Đáng tin**, cụ thể và nhất quán với code |
| `docs/ZALO_*.md`, `docs/skills/dac-erp/`, `docs/reports/` | Chưa đọc kỹ (xem mục 11) |

### Điểm dễ vỡ, vị trí cập nhật (kiểm tra 2026-12-03)

Nguồn ý nghĩa: `CLAUDE.md`. Số dòng: đã kiểm tra lại trong code. Sửa các hàm này cần chạy test `dac_erp` và `dac_openclaw`.

| Vị trí hiện tại | Hàm | Vì sao dễ vỡ | CLAUDE.md ghi |
|---|---|---|---|
| `dac_erp/models/sale_order.py:795` | `create()` | OpenClaw hook (`dac_openclaw/models/sale_order_hooks.py`) mất sự kiện `order.created` | :768 |
| `dac_erp/models/sale_order.py:597` | `write()` | Vòng lặp write↔task nếu mất cờ `dac_skip_task_sync`; mất sự kiện `stage_changed` | :552 |
| `dac_erp/models/sale_order.py:570` | `read()` | Phân quyền theo vai trò | (không ghi) |
| `dac_erp/models/dac_work_task.py:339 / 347 / 395` | `create / write / unlink` | Mất thông báo `task_assigned/completed`; vòng lặp đồng bộ ngược sang đơn | :161/168 |
| `dac_erp/models/account_move.py:203` | `write()` | Sai thời điểm kích hoạt cọc/hoàn tất khi `payment_state='paid'` | :211 |
| `dac_erp/models/account_move.py:13 / 51` | `read / unlink` | Lộ hóa đơn cho Design/Production hoặc chặn nhầm | :13/36/59 |
| `CRM_DAC/models/page_fm_conversation_models.py:2233 / 2245` | `create / write` | Mất sự kiện `conversation.assigned/status_changed` gửi sang OpenClaw. File dài hơn 2.200 dòng | (không ghi số) |

---

## 10. Rủi ro và nợ kỹ thuật (tổng hợp)

1. **Hai bản addon** dễ lệch (đã có 1 file lệch). Cách bền vững: chọn một thư mục duy nhất và đổi cấu hình triển khai. Cần thống nhất với người quản lý production.
2. **Quy mô file quá lớn:** `mcp.py` 344 KB, `data_export_controller.py` 98 KB, `api_v2_controller.py` 87 KB, `page_fm_conversation_models.py` hơn 2.200 dòng. Khó review, dễ vỡ.
3. **Lịch sử git không có thông tin** (message "update"). Không truy được vì sao một thay đổi được làm. Nên bắt đầu viết commit message có nội dung từ giờ.
4. **Nhiều phiên bản API song song:** MCP v1, MCP v2 (wrapper), `api/v2`, `api/v3`, và nhiều file `*_extension` / `*_dispatchers`. Chưa rõ phiên bản nào còn dùng. Nên xin danh sách client đang gọi.
5. **Cài DB trống không sạch** (mục 7.2). Cản trở việc dựng môi trường mới và test tự động.
6. **Phụ thuộc nhiều dịch vụ ngoài** (Pancake, pages.fm, Zalo, Meta, Gemini, OpenAI-compatible, Google). Khi một bên đổi API sẽ vỡ ở cron nền mà không ai thấy ngay. Có 39 cron, nhiều cái chạy mỗi phút.
7. **Dữ liệu cá nhân khách hàng** đi qua nhiều chỗ (tin nhắn, SĐT, hóa đơn, export API). Cần chú ý khi tạo bản sao dữ liệu cho môi trường thử.

---

## 11. Việc cần làm / câu hỏi cho chủ repo (Khang)

**Cần xin (không có trong git):**
- [ ] `config/odoo.conf` thật (bỏ secret) hoặc cấu hình tối thiểu đang dùng
- [ ] Bản backup database đã ẩn dữ liệu khách để chạy thử
- [x] ~~Thư mục `.claude/` (rules/skills/agents)~~ — tìm thấy bản trên máy chủ production, đã khôi phục rules + agent (2026-12-03). Còn thiếu: 11 file `docs/` mà `CLAUDE.md` nhắc (máy chủ còn `KNOWLEDGE.md`, `PLANNING.md`, `TASK.md` và thư mục `docs/` ở `/srv/odoo-deploy/addons/`, chưa tải về)
- [ ] Danh sách **giá trị ICP cần có** (tên khóa, không cần giá trị): `dac_erp.export_api_key`, khóa MCP đọc/ghi, `dac_erp.pancake_webhook_secret`, `dac_erp.pancake_auth_mode`, token pages.fm, cấu hình AI (`dac_ai_core`)

**Cần xác nhận:**
- [ ] Production đang để webhook Pancake ở chế độ nào (`disabled` / `api_key` / `hmac`)?
- [ ] Thay đổi mobile của `attendance_systray.scss` đã lên production chưa?
- [ ] `feat/zalo-channels-push-odoo` (21 commit) giữ hay bỏ?
- [ ] Các module ngoài baseline 2026-11-02 đã được đối chiếu với production chưa?
- [ ] Cron nào đang bật thật trên production?
- [ ] MCP v1 / v2 / api v2 / api v3: client nào còn dùng?

**Dọn dẹp, đã làm trên nhánh `chore/handover-cleanup` (chưa push, chờ duyệt, chưa chạy test):**
- [x] Xóa route `/pancake/dashboard` và `/pancake/trigger_sync_all` (gọi model không tồn tại)
- [x] Xóa bản cũ `dac_chat_playbook` nằm rời ở thư mục gốc
- [x] Đồng bộ lại `attendance_systray.scss`
- [x] Cập nhật `CLAUDE.md` cho đúng thực tế
- [x] Gỡ các route `/api/debug/*`
- [ ] Rà soát các `CLAUDE.md` cấp addon (`dac_erp`, `CRM_DAC`, `dac_openclaw`, `sale_ai_invoice_reader`): có thể còn link chết và số dòng cũ

---

## 12. Phụ lục: cách tài liệu này được tạo

Dữ liệu lấy bằng script đọc `__manifest__.py`, quét `_name`/`_inherit`, `@http.route`, bản ghi `ir.cron`, nhóm bảo mật, và đọc
trực tiếp các controller xác thực. Con số có thể lệch nhẹ nếu code dùng cách khai báo không chuẩn (ví dụ `_name` tạo động).
Chưa đọc kỹ: `docs/ZALO_*.md`, `docs/skills/dac-erp/`, `docs/reports/`, `services/zalo-bridge/`, mã JS/OWL phía giao diện,
và logic nghiệp vụ chi tiết bên trong `dac_erp` (chỉ đọc cấu trúc, trạng thái đơn và các điểm vào).
