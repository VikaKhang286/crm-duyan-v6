# CLAUDE.md — Odoo Antigravity (DAC ERP/CRM)

## Dự án là gì
Custom Odoo **18.0** ERP/CRM cho công ty in/thiết kế DAC. Quản lý đơn hàng, workflow đa-vai-trò
(sale → design → production → delivery), hóa đơn/thanh toán, tích hợp Pancake/pages.fm, Zalo, Meta,
Google Sheet và OpenClaw AI agent. **17 addon** (lõi: `dac_erp`).

> **Trạng thái tài liệu (cập nhật 2026-12-03).** Bản trước của file này trỏ tới 41 tài liệu không có trong repo
> (`docs/ARCHITECTURE.md`, `docs/DANGER_ZONES.md`, `docs/MODULE_REGISTRY.md`, toàn bộ `.claude/rules|skills|agents`, ...).
> Các link đó đã được gỡ. `.claude/rules/` và `.claude/agents/` đã được khôi phục từ máy chủ production (2026-12-03, kèm khối "Đối chiếu" ghi chỗ đã lỗi thời); các tài liệu `docs/` còn lại vẫn thiếu.
> **Bắt đầu từ [`docs/HANDOVER.md`](docs/HANDOVER.md).**

---

## Đi đâu tìm gì (chỉ gồm tài liệu hiện có trong repo)

| Câu hỏi | File |
|---|---|
| Tổng quan, bản đồ module, phụ thuộc, route, cron, rủi ro | [`docs/HANDOVER.md`](docs/HANDOVER.md) |
| Quy trình làm việc song song, **quy ước hai bản addon**, cách triển khai | [`docs/PARALLEL_DEVELOPMENT.md`](docs/PARALLEL_DEVELOPMENT.md) |
| Production đang chạy đúng mã nào (mốc 2026-11-02) | [`docs/PRODUCTION_BASELINE_2026-11-02.md`](docs/PRODUCTION_BASELINE_2026-11-02.md) |
| Zalo: kiến trúc, production, kiểm thử, ý tưởng thông báo | [`docs/ZALO_ASSISTANT.md`](docs/ZALO_ASSISTANT.md) · [`ZALO_PRODUCTION_2026-11-02.md`](docs/ZALO_PRODUCTION_2026-11-02.md) · [`ZALO_VALIDATION.md`](docs/ZALO_VALIDATION.md) · [`ZALO_NOTIFICATION_IDEAS.md`](docs/ZALO_NOTIFICATION_IDEAS.md) |
| API MCP v1 (OpenClaw) | [`docs/skills/dac-erp/SKILL.md`](docs/skills/dac-erp/SKILL.md) · [`references/mcp-api-v1.md`](docs/skills/dac-erp/references/mcp-api-v1.md) |
| Báo cáo hệ thống tag AI v2 | [`docs/reports/ai-tag-system-v2-openclaw-integration-report-2026-06-09.md`](docs/reports/ai-tag-system-v2-openclaw-integration-report-2026-06-09.md) |
| Nâng cấp module + chạy test (skill `odoo-test`; bảng module phụ thuộc cần test) | [`.claude/skills/odoo-test/SKILL.md`](.claude/skills/odoo-test/SKILL.md) |
| Quy ước viết code (model/ORM, view XML, security/ACL, tích hợp, test). **Đọc khối "Đối chiếu" đầu mỗi file**: một số ví dụ đã sai với Odoo 18 hoặc với code hiện tại | [`.claude/rules/`](.claude/rules/) (`models.md`, `views.md`, `security.md`, `integrations.md`, `tests.md`) |
| Kiểm tra tác động trước khi sửa "Danger Zones" | [`.claude/agents/regression-checker.md`](.claude/agents/regression-checker.md) |
| Làm việc trong addon nhạy cảm | CLAUDE.md trong thư mục addon: `addons/dac_erp/`, `addons/CRM_DAC/`, `addons/dac_openclaw/`, `addons/sale_ai_invoice_reader/` |
| Tích hợp Meta / Pancake connector | README trong `addons/dac_meta_conversion/` và `addons/dac_pancake_connector/` |

> Các file CLAUDE.md cấp addon ở trên **chưa được rà soát** trong đợt cập nhật này; chúng có thể còn link và số dòng cũ.

---

## Cấu trúc repo: hai bản addon

Mỗi addon tồn tại ở **gốc repo** (`dac_erp/`) và **`addons/dac_erp/`**. Docker local mount `./addons`; production chạy bản ở gốc.
**Mọi thay đổi phải áp dụng cho cả hai bản trong cùng một commit** (sửa `addons/` trước, chép sang gốc). Kiểm tra trước khi push:
```bash
diff -qr -x __pycache__ -x '*.pyc' dac_erp addons/dac_erp   # lặp lại cho từng addon đã sửa
```
Script kiểm tra: `python3 -I scripts/check_addon_sync.py` (thêm `--staged` để so nội dung đã `git add`).
Tự động chặn commit khi lệch: bật git hook một lần cho mỗi bản clone bằng `git config core.hooksPath .githooks`;
hook của Claude Code (`.claude/settings.json`) cũng chặn lệnh `git commit` do Claude chạy. Bỏ qua có chủ ý: `git commit --no-verify`.
Chi tiết: [`docs/PARALLEL_DEVELOPMENT.md`](docs/PARALLEL_DEVELOPMENT.md).

---

## Dev Commands
```bash
# Start / stop (cần config/odoo.conf — bị .gitignore, xem docs/HANDOVER.md §7)
docker compose up -d
docker compose down

# Upgrade module (PHẢI chạy sau mọi thay đổi Python/XML/CSV). <DB> = tên database thử nghiệm của bạn
docker compose exec web odoo -d <DB> -u MODULE --stop-after-init

# Test toàn bộ module
docker compose exec web odoo -d <DB> --stop-after-init --test-enable --test-tags /MODULE

# Test file cụ thể
docker compose exec web odoo -d <DB> --stop-after-init \
  --test-enable --test-tags /MODULE/tests/test_file_name

# Tail logs
docker compose logs -f web
```
**Databases:** dùng database thử nghiệm riêng (máy cũ dùng tên `demodata`). `production_crm` là production — **KHÔNG BAO GIỜ sửa trực tiếp**.

---

## Luật bất di bất dịch

**An toàn dữ liệu**
- Không sửa `production_crm`.
- Route inbound mới **phải** xác thực secret/HMAC — `/dac_erp/pancake_webhook` đang tắt auth là ngoại lệ có chủ đích, không được làm theo.
- Public export route: `sudo()` theo thiết kế — không mở rộng scope field.

**ORM & Model**
- Batch: `Model.create([...])` và `records.write({})` — không bao giờ loop-create.
- `sudo()` chỉ trong cron/webhook/wizard — luôn comment lý do.
- Không `sudo()` trong `create/write/unlink` override.
- Model mới: `models/__init__.py` + `__manifest__.py` data + ACL CSV + `sudo()` comment nếu dùng.

**Security**
- Mọi model mới: ACL cho ít nhất Manager + `base.group_system`.
- Role mới (sale/design/production): cần record rule domain-limited, không dùng ACL đơn thuần.
- Multi-company không dùng — không thêm `company_id` suy đoán.

**Tích hợp**
- Idempotency: search `_fm_id` trước mọi inbound create.
- Outbound HTTP: `timeout=(10, 30)`, catch `requests.exceptions.RequestException`.
- Cron: không raise — set `state='failed'` + error_message.
- External ID: `Char` + `index=True`, pattern `*_fm_id`.

**Trước khi sửa các điểm trong bảng "Danger Zones" bên dưới**
→ Chạy test của các module bị ảnh hưởng (cột "Test bắt buộc") trên database thử nghiệm riêng, trước và sau khi sửa.
→ Quy trình kiểm tra tác động: [`.claude/agents/regression-checker.md`](.claude/agents/regression-checker.md). Các skill `odoo-*` khác mà bản trước nhắc tới (ví dụ `odoo-extend-model`) vẫn không có trong repo; chỉ có `odoo-test`.

---

## After Changes Checklist
| Loại thay đổi | Hành động bắt buộc |
|---|---|
| Python model/logic | `-u MODULE` |
| XML view / security / data | `-u MODULE` |
| Model mới | `__init__.py` + ACL CSV + manifest + `-u MODULE` |
| Cron mới | Upgrade + kiểm tra active trong Technical → Scheduled Actions |
| Route mới | Kiểm tra auth; kiểm tra `sudo()` scope |

---

## Compaction Guidance
Khi tóm tắt phiên dài, giữ lại:
- Tất cả file đã thay đổi và mục đích
- Root cause của bug đã điều tra
- Command đã chạy và kết quả
- Mọi `sudo()` thêm vào với lý do
- Rủi ro chưa giải quyết / câu hỏi mở

---

## Danger Zones — Quick Reference

> Sửa các dòng này → chạy test "bắt buộc" trước và sau. Số dòng **kiểm tra lại 2026-12-03** — cập nhật bảng khi refactor.

| File:line | Method | Vỡ ở đâu nếu sai | Test bắt buộc |
|---|---|---|---|
| `dac_erp/models/sale_order.py:795` | `sale.order.create()` | OpenClaw hook `dac_openclaw/models/sale_order_hooks.py` mất event `order.created` | `/dac_erp` + `/dac_openclaw` |
| `dac_erp/models/sale_order.py:597` | `sale.order.write()` | Vòng lặp write↔task nếu mất flag `dac_skip_task_sync`; mất event `stage_changed` | `/dac_erp` (idempotency) |
| `dac_erp/models/sale_order.py:570` | `sale.order.read()` | Phân quyền theo vai trò | `/dac_erp` |
| `dac_erp/models/dac_work_task.py:339/347/395` | `dac.work.task.create/write/unlink()` | Mất notification `task_assigned/completed`; vòng lặp sync ngược order | `/dac_erp` |
| `dac_erp/models/account_move.py:203` | `account.move.write()` | Sai trigger cọc/hoàn tất khi `payment_state='paid'` | `/dac_erp` (workflow + payment) |
| `dac_erp/models/account_move.py:13/51` | `account.move.read/unlink` | Lộ hóa đơn cho Design/Production hoặc chặn nhầm | test security |
| `CRM_DAC/models/page_fm_conversation_models.py:2233/2245` | `page.fm.conversation.create/write()` | Mất event `conversation.assigned/status_changed` sang OpenClaw | `/CRM_DAC` + `/dac_openclaw` |

**Context flags không được xóa:**
- `dac_skip_task_sync` — guard vòng lặp `sale.order ↔ dac.work.task`
- `dac_skip_order_sync` — guard chiều ngược lại
- Pancake webhook auth tắt tại `/dac_erp/pancake_webhook` là **có chủ đích** — không "fix"

---

## Anti-Hallucination Rules

**Trước khi thêm/sửa field:**
```bash
# Xác minh model định nghĩa ở đâu
rg "_name\s*=\s*'sale.order'" addons/ --type py -n
# Kiểm tra field đã tồn tại chưa (kể cả ở parent model qua _inherit)
rg "field_name\s*=" addons/ --type py -n
# Tìm tất cả _fm_id đã có để tránh đặt trùng tên
rg "_fm_id" addons/ --type py -l
```

**Trước khi thêm route:**
```bash
# Kiểm tra route tồn tại chưa (thay /dac_erp/mcp bằng path thực tế)
rg "@http.route" addons/ --type py -n | rg "/dac_erp/mcp"
# Đọc docs/DAC_ERP_CURRENT_API_REFERENCE.md trước khi tạo route mới
```

**Trước khi dùng group/ACL:**
```bash
# Xác minh group tồn tại — không assume
rg "group_dac_erp_" addons/dac_erp/security/ -n
# Kiểm tra ACL CSV thực tế
cat addons/MODULE/security/ir.model.access.csv
```

**Quy tắc không được đoán:**
- Không thêm `company_id` — multi-company **không dùng** trong dự án này
- Không tự "fix" Pancake webhook auth — tắt là có chủ đích
- Không xóa context flags `dac_skip_*_sync` — đây là bidirectional sync guard
- `mcp_*_log` models: Manager **chỉ có Read** là có chủ đích — không mở rộng ACL
- Thiếu ACL `page.fm.conversation` / `page.fm.message` là known gap — xem `docs/HANDOVER.md` §4.2
