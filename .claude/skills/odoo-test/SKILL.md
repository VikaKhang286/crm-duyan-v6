---
name: odoo-test
description: Nâng cấp module Odoo và chạy test trên database THỬ NGHIỆM của dự án DAC (docker compose). Dùng sau khi sửa Python/XML/CSV trong một addon, trước khi commit hoặc deploy, hoặc khi người dùng nói "chạy test", "test module", "nâng cấp module". Tự xác định cần test những module nào (kể cả module phụ thuộc), kiểm tra hai cây addon khớp nhau, từ chối chạy trên database production, rồi báo kết quả.
---

# odoo-test — nâng cấp và chạy test module Odoo (DAC)

Quy tắc của dự án: **sau mọi thay đổi Python/XML/CSV phải chạy `-u MODULE`**, và phải test cả những module phụ thuộc vào nó.

> **Chưa kiểm chứng.** Skill này viết khi máy chưa có Docker nên các lệnh bên dưới **chưa từng được chạy** trên repo này.
> Lần chạy đầu tiên, hãy coi mọi lỗi lạ là lỗi của skill trước khi nghi code, và sửa skill cho đúng.

## Bước 0 — Điều kiện cần (dừng và báo người dùng nếu thiếu, đừng tự cài hay tự tạo)

1. `docker` chạy được: `docker info` không lỗi.
2. File `config/odoo.conf` tồn tại (bị `.gitignore`, repo không có). Nếu thiếu, Docker sẽ tạo **thư mục** trùng tên và Odoo không lên. Xem `docs/HANDOVER.md` mục 7.
3. Có một database thử nghiệm. Nếu chưa có thì hỏi người dùng muốn dùng tên gì và lấy dữ liệu từ đâu (bản backup đã ẩn dữ liệu khách). **Không tự tạo DB từ dữ liệu production.**
4. Dịch vụ đang chạy: `docker compose ps` thấy `web` và `db`. Nếu chưa: `docker compose up -d` (hỏi người dùng trước nếu chưa từng chạy).

## Bước 1 — Hai cây addon phải khớp

```bash
python3 -I scripts/check_addon_sync.py
```
Lệch thì dừng, chép file sang bản còn lại (sửa `addons/` trước, chép sang gốc) rồi chạy lại. Docker chạy bản trong `addons/`, production chạy bản ở gốc, nên test bản `addons/` mà bản gốc lệch là **không chứng minh gì cho production**.

## Bước 2 — Xác định module cần test

Từ `git status` / `git diff --name-only`, lấy tên module (thư mục cấp 1 hoặc dưới `addons/`). Rồi test **module đó cộng các module phụ thuộc** (tính từ `depends` trong manifest, kiểm tra 2026-12-03):

| Sửa module | Phải test thêm các module phụ thuộc |
|---|---|
| `Chameleon`, `home_menu` | `CRM_DAC`, `dac_attendance`, `dac_chat_playbook`, `dac_erp`, `dac_gsheet_agent`, `dac_meta_conversion`, `dac_openclaw`, `dac_pancake_connector`, `dac_pancake_remind`, `dac_push`, `dac_report`, `dac_zalo_assistant`, `sale_ai_invoice_reader` |
| `dac_erp` | `CRM_DAC`, `dac_attendance`, `dac_chat_playbook`, `dac_gsheet_agent`, `dac_meta_conversion`, `dac_openclaw`, `dac_pancake_connector`, `dac_pancake_remind`, `dac_push`, `dac_report`, `dac_zalo_assistant`, `sale_ai_invoice_reader` |
| `CRM_DAC` | `dac_meta_conversion`, `dac_openclaw`, `dac_pancake_connector`, `dac_report`, `sale_ai_invoice_reader` |
| `dac_ai_core` | `dac_chat_playbook`, `dac_pancake_remind`, `dac_push`, `dac_zalo_assistant` |
| `dac_short_link`, `dac_zalo_assistant` | `dac_chat_playbook`, `dac_pancake_remind`, `dac_push` |
| `dac_push` | `dac_chat_playbook`, `dac_pancake_remind` |
| `dac_pancake_connector` | `dac_meta_conversion` |
| `dac_pancake_remind` | `dac_chat_playbook` |
| `dac_attendance`, `dac_chat_playbook`, `dac_gsheet_agent`, `dac_meta_conversion`, `dac_openclaw`, `dac_report`, `sale_ai_invoice_reader` | không có |

Số file test hiện có: `dac_erp` 46, `CRM_DAC` 4, `dac_meta_conversion` 4, `dac_pancake_remind` 4, `dac_attendance` 3, `dac_openclaw` 3, `dac_zalo_assistant` 3, các module khác 1.
**Không có test:** `Chameleon`, `home_menu`, `dac_report`, `dac_pancake_connector`. Với chúng, `-u` thành công (module nạp được, XML hợp lệ) là toàn bộ bằng chứng có được; nói rõ điều này khi báo cáo, đừng nói "đã test".

Nếu sửa một trong các "điểm dễ vỡ" (`sale.order` create/write/read, `dac.work.task`, `account.move`, `page.fm.conversation`; danh sách và số dòng ở `CLAUDE.md`), **luôn** chạy `dac_erp` và `dac_openclaw`, và `CRM_DAC` nếu đụng hội thoại.

## Bước 3 — Rào an toàn trước khi chạy

- Tên database **không được** là `production_crm` và không được chứa `prod`. Nếu có, **dừng**, không chạy, giải thích.
- Chỉ chạy lên container của máy này. Không chạy `ssh` tới máy chủ trong skill này.
- Không chạy khi người dùng chưa xác nhận tên DB (lần đầu trong phiên).

## Bước 4 — Chạy

Thay `<DB>` và `<MODULES>` (danh sách cách nhau bằng dấu phẩy, không dấu cách):

```bash
# Nâng cấp + chạy test của các module (một lần chạy)
docker compose exec web odoo -d <DB> -u <MODULES> --stop-after-init --test-enable --test-tags "/dac_erp,/dac_openclaw" 2>&1 | tee test-run.log

# Chỉ nâng cấp, không test (nhanh; dùng cho module không có test)
docker compose exec web odoo -d <DB> -u <MODULES> --stop-after-init 2>&1 | tee upgrade-run.log

# Thu hẹp: một lớp test (cú pháp tag của Odoo là /module:TenLop)
docker compose exec web odoo -d <DB> -u dac_erp --stop-after-init --test-enable --test-tags "/dac_erp:TestPaymentWorkflow"
```

Ghi chú, **chưa xác minh trên repo này**:
- `CLAUDE.md` cũ ghi dạng `--test-tags /MODULE/tests/test_file_name` để chạy một file test. Tôi không chắc cú pháp đó đúng với Odoo 18; nếu lỗi, dùng `/module:TenLop` hoặc chạy cả module.
- Nếu báo cổng 8069 đã bị chiếm (container `web` đang chạy sẵn), thêm `--http-port=8079` vào lệnh.
- `dac_erp` có 46 file test, có thể chạy lâu; nếu phải chạy cả module, hãy báo trước cho người dùng là sẽ mất thời gian.
- Lưu log vào file ngoài thư mục git (hoặc thêm vào `.gitignore`); đừng để `*.log` lọt vào commit (`.gitignore` hiện đã bỏ qua `*.log`).

## Bước 5 — Đọc kết quả

Odoo in dòng tổng kết dạng `N failed, M error(s) of K tests when loading database '<DB>'`. Tìm:

```bash
grep -nE "failed, .* error\(s\) of .* tests" test-run.log
grep -nE "^\S+ \S+ (ERROR|CRITICAL)|FAIL:|ERROR:|Traceback" test-run.log | head -40
grep -nE "Some modules have inconsistent states|Failed to load registry|ParseError|ValueError.*view" test-run.log | head
```

**Thành công** khi: dòng tổng kết có `0 failed, 0 error(s)`, **và** không có `Traceback`/`ParseError`/`Failed to load registry`, **và** lệnh thoát với mã 0. Thiếu dòng tổng kết nghĩa là test **không chạy** (ví dụ gõ sai tag), không phải "đạt".

## Bước 6 — Báo cáo cho người dùng

Ngắn, theo mẫu:
- Module đã nâng cấp / đã test (kèm lý do thêm module phụ thuộc).
- Kết quả: `K tests, X failed, Y error`. Nếu có lỗi: tên test, file:dòng, 3–5 dòng traceback quan trọng nhất.
- Module nào **không có test** nên chỉ được kiểm tra nạp.
- Điều chưa kiểm chứng (ví dụ test giao diện, cron, tích hợp ngoài như Pancake/Zalo/Meta không chạy trong test).
- Đề xuất bước tiếp, nhưng **không tự commit/deploy**.

## Không làm

- Không chạy trên DB production, không `-u` trên container production.
- Không sửa test cho "xanh" khi chưa hiểu vì sao đỏ; không xóa test.
- Không xóa cờ `dac_skip_task_sync` / `dac_skip_order_sync` để cho test qua.
- Không gọi dịch vụ ngoài thật (Pancake, Zalo, Meta, AI) từ môi trường test; nếu test cần, báo người dùng.
