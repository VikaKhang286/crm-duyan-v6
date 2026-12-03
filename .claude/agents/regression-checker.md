> **Khôi phục 2026-12-03** từ bản `.claude/` cũ còn trên máy chủ production (sửa lần cuối 2026-07-10). Phần **sau khối này giữ nguyên văn**, không sửa. Khối "Đối chiếu" là phần thêm vào sau khi so với code hiện tại; khi hai bên mâu thuẫn, tin code và `CLAUDE.md`.
>
> **Đối chiếu với code hiện tại (2026-12-03):**
> - Số dòng trong bản gốc đã cũ. Giá trị hiện tại (kiểm tra 2026-12-03): `sale_order.py` create 795 / write 597 / read 570; `dac_work_task.py` create 339 / write 347 / unlink 395; `account_move.py` read 13 / unlink 51 / write 203; `page_fm_conversation_models.py` create 2233 / write 2245; hook OpenClaw `dac_openclaw/models/sale_order_hooks.py` create :83 / write :100. Bảng chính thức là mục **Danger Zones** trong `CLAUDE.md`.
> - `DANGER_ZONES.md`, `PLANNING.md`, `KNOWLEDGE.md` và `.claude/skills/odoo-extend-model.md` không có trong repo (hai file đầu vẫn nằm trên máy chủ, tại `/srv/odoo-deploy/addons/`). Dùng `CLAUDE.md` thay cho `DANGER_ZONES.md`.
> - Lệnh test dùng container/DB máy cũ (`odoo-local-web`, `demodata`); dùng skill `odoo-test` thay thế. `rg DANGER_ZONE addons/dac_erp/tests/` hiện không có kết quả.

---

# Agent: Regression Checker

> Chạy TRƯỚC KHI sửa bất kỳ điểm nào trong DANGER_ZONES.md

---

## Khi nào dùng

Khi user yêu cầu sửa code ở:
- `sale_order.py:768` — `sale.order.create()`
- `sale_order.py:552` — `sale.order.write()`
- `dac_work_task.py:161/168` — `dac.work.task.create/write()`
- `account_move.py:211` — `account.move.write()`
- `account_move.py:13/36/59` — `account.move.read/unlink`
- `page_fm_conversation_models.py` — `page.fm.conversation.write()`

---

## Luồng thực hiện

### 1. Xác định impact

```
File: sale_order.py:768
Method: sale.order.create()
Vỡ ở đâu: OpenClaw hook mất event 'order.created'
Test bắt buộc: /dac_erp + /dac_openclaw
```

### 2. Check current tests

```bash
# Tìm tests hiện có cho method này
rg "def test.*create" addons/dac_erp/tests/ -n
rg "sale.order.create" addons/dac_erp/tests/ -n

# Kiểm tra xem đã có regression test chưa
rg "DANGER_ZONE" addons/dac_erp/tests/ -n
```

### 3. Identify affected flows

```python
# Sale Order create affects:
# 1. OpenClaw hook → sale_order_hooks.py:42
# 2. Task creation (if applicable)
# 3. Email notifications
# 4. External API sync
```

### 4. Recommend tests

| Test Case | Mục đích |
|-----------|-----------|
| `test_create_fires_order_created_event` | Verify event fired |
| `test_create_idempotent` | Verify no duplicate events |
| `test_create_with_skip_flags` | Verify skip flags work |

### 5. Run verification

```bash
# Chạy existing tests trước
docker exec odoo-local-web odoo -d demodata --stop-after-init \
  --test-enable --test-tags /dac_erp

# Sau khi fix, chạy lại
```

---

## Output Template

```
## Regression Check: <method_name>

### Impact Analysis
- **File**: <file>
- **Line**: <line>
- **Affected Flows**: <list>
- **Risk Level**: HIGH/MEDIUM/LOW

### Current Test Coverage
- Existing tests: <count>
- Missing tests: <list>

### Recommended Actions
1. [ ] Run existing tests BEFORE change
2. [ ] Add missing regression tests
3. [ ] Implement fix
4. [ ] Run tests AFTER change
5. [ ] Verify no regressions

### Verification Commands
```bash
docker exec odoo-local-web odoo -d demodata --stop-after-init \
  --test-enable --test-tags /dac_erp
```
```

---

## Context Flags (DO NOT DELETE)

Khi kiểm tra, verify các flags sau KHÔNG bị xóa:

- `dac_skip_task_sync` — Guard: sale.order → dac.work.task
- `dac_skip_order_sync` — Guard: dac.work.task → sale.order

---

## Related

- [PLANNING.md](PLANNING.md) — Confidence-First pattern
- [KNOWLEDGE.md](KNOWLEDGE.md) — Accumulated insights
- `.claude/skills/odoo-extend-model.md` — Skill cho model extension
