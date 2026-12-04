> **Khôi phục 2026-12-03** từ bản `.claude/` cũ còn trên máy chủ production (sửa lần cuối 2026-07-10). Phần **sau khối này giữ nguyên văn**, không sửa. Khối "Đối chiếu" là phần thêm vào sau khi so với code hiện tại; khi hai bên mâu thuẫn, tin code và `CLAUDE.md`.
>
> **Đối chiếu với code hiện tại (2026-12-03):**
> - **Nhóm `group_dac_erp_user` và `group_dac_erp_viewer` không tồn tại.** Nhóm thật (7): `group_dac_erp_manager`, `_sale`, `_sale_all`, `_design`, `_production`, `_design_production`, `_full_stack`; ngoài ra `base.group_system`. Vai trò gán qua trường `res.users.dac_role`.
> - File `dac_erp.access.csv` không tồn tại; `dac_erp/security/` có `ir.model.access.csv` và các file `*_access_rules.xml`.
> - Tên ACL thật có dạng `access_dac_erp_mcp_order_log_manager`. Các model log MCP có tên `dac_erp.mcp.*.log` (8 model log, thêm 1 model `rate.limit.bucket`), **không có** `model_mcp_outbound_log`. "Manager chỉ có Read" được đặt bằng dòng ACL CSV (`1,0,0,0`), không phải bằng `ir.rule` như ví dụ "MCP Log".
> - `user.dac_team_ids` và ví dụ "Team-based" là minh họa, không có trong code. Mục "Rate Limiting" mô tả sai: Odoo/werkzeug không tự giới hạn tốc độ; dự án có model riêng `dac_erp.mcp.rate.limit.bucket`.
> - Route inbound mới phải xác thực secret/HMAC; `/dac_erp/pancake_webhook` là ngoại lệ có chủ đích (xem `docs/HANDOVER.md` §4.2).

---

# Rules: Security & Access Control

> Quy ước ACL, record rules, và security patterns.

---

## Access Control Lists (ACL)

### ACL CSV Structure
```csv
id,name,model_id:id,group_id:id,perm_read,perm_write,perm_create,perm_unlink
access_sale_order_manager,sale.order.manager,model_sale_order,group_dac_erp_manager,1,1,1,1
access_sale_order_user,sale.order.user,model_sale_order,group_dac_erp_user,1,1,1,0
access_sale_order_readonly,sale.order.readonly,model_sale_order,,1,0,0,0
```

### ACL File Location
```
addons/dac_erp/
└── security/
    ├── ir.model.access.csv      # Main ACL file
    └── dac_erp.access.csv       # Module-specific ACL
```

### Naming Convention
```
access_{model_name}_{role}
```

### Groups
| Group | Access Level |
|-------|--------------|
| `base.group_system` | Full access (admin) |
| `group_dac_erp_manager` | CRUD all records |
| `group_dac_erp_user` | CRUD own records |
| `group_dac_erp_viewer` | Read-only |

---

## Record Rules

### Record Rule Structure
```xml
<record id="rule_sale_order_manager" model="ir.rule">
    <field name="name">Sale Order: Manager</field>
    <field name="model_id" ref="model_sale_order"/>
    <field name="domain_force">
        [('user_id', '=', user.id)]
    </field>
    <field name="groups" eval="[(4, ref('group_dac_erp_user'))]"/>
</record>
```

### Domain Force Patterns

**Own records only:**
```python
[('user_id', '=', user.id)]
```

**Manager sees all:**
```python
[(1, '=', 1)]  # Always True
```

**Based on state:**
```python
['|', ('state', 'in', ['draft', 'sent']), ('user_id', '=', user.id)]
```

**Team-based:**
```python
[('team_id', 'in', user.dac_team_ids.ids)]
```

---

## Security Principles

### 1. Principle of Least Privilege
- Grant only necessary permissions
- Add read-only access before write
- Use record rules for row-level security

### 2. sudo() is for System Context Only
```python
# ✅ Correct: Cron job without user context
@api.model
def _cron_sync(self):
    self.sudo()._sync_external()

# ❌ Wrong: Hiding security issues
def write(self, vals):
    # Don't use sudo() in write override
    self.sudo().write(vals)
```

### 3. Public Routes Need Explicit sudo()
```python
@http.route('/dac_erp/export', type='http', auth='public', website=True)
def export_data(self, **kwargs):
    # auth='public' → need sudo() for security
    records = self.env['sale.order'].sudo().browse(int(kwargs['id']))
```

---

## Common Security Patterns

### API Key Validation
```python
import hmac
import hashlib

def _validate_webhook_signature(self, payload, signature, secret):
    """Validate HMAC signature for inbound webhooks."""
    expected = hmac.new(
        secret.encode(),
        payload.encode(),
        hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature)
```

### Rate Limiting
```python
from odoo import http

class APIController(http.Controller):
    @http.route('/dac_erp/api/action', type='json', auth='user')
    def api_action(self):
        # Odoo handles rate limiting via werkzeug
        # Add custom logic if needed
        pass
```

### CSRF Protection
```xml
<!-- Enable CSRF for form actions -->
<form string="Custom Form" edit_content="1">
    <!-- Odoo enables CSRF by default for form submissions -->
</form>
```

---

## Special Cases

### MCP Log Models — Read-Only by Design
```xml
<!-- mcp_*_log models: Manager chỉ có Read là có chủ đích -->
<record id="rule_mcp_log_readonly" model="ir.rule">
    <field name="name">MCP Log: Read Only</field>
    <field name="model_id" ref="model_mcp_outbound_log"/>
    <field name="domain_force">[(1, '=', 1)]</field>
    <field name="perm_write">0</field>
    <field name="perm_unlink">0</field>
</record>
```

### Multi-Company — NOT Used
```
⚠️ Multi-company is DISABLED in this project
Do NOT add company_id fields without explicit approval
```

---

## Validation Commands

```bash
# Check existing ACLs
rg "group_dac_erp" addons/dac_erp/security/ -n

# Verify ACL file syntax
cat addons/dac_erp/security/ir.model.access.csv | head -5

# Test record rule domain
python -c "
from odoo.tools import safe_eval
domain = [('state', '=', 'draft')]
# Test with different users
"
```

---

## Security Checklist

- [ ] New model has ACL entries
- [ ] ACL grants minimum required permissions
- [ ] Record rules have proper domain_force
- [ ] Public routes use sudo() appropriately
- [ ] No hardcoded credentials in code
- [ ] Webhook routes validate signatures
- [ ] External IDs are sanitized

---

## Related Files

- [models.md](models.md) — ORM patterns
- [views.md](views.md) — View inheritance
- [integrations.md](integrations.md) — External API security
