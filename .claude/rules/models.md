> **Khôi phục 2026-12-03** từ bản `.claude/` cũ còn trên máy chủ production (sửa lần cuối 2026-07-10). Phần **sau khối này giữ nguyên văn**, không sửa. Khối "Đối chiếu" là phần thêm vào sau khi so với code hiện tại; khi hai bên mâu thuẫn, tin code và `CLAUDE.md`.
>
> **Đối chiếu với code hiện tại (2026-12-03):**
> - Mọi ví dụ (`sale.order`, `dac_custom_field`, `is_overdue`, `sale.order.tag`, `order_line_ids`...) chỉ để minh họa, **không phải tên thật**. Kiểm tra bằng `rg` trước khi dùng (xem mục Anti-Hallucination trong `CLAUDE.md`).
> - Trường mã ngoài có thật trong code: `conversation_fm_id`, `page_fm_id`, `message_fm_id`, `customer_fm_id`, `sender_fm_id`, `conv_fm_id`. **`pancake_fm_id` không tồn tại.**
> - Các quy tắc batch create/write, `sudo()` chỉ trong cron/webhook/wizard, và cờ `dac_skip_task_sync`/`dac_skip_order_sync` khớp với `CLAUDE.md`.

---

# Rules: Models & ORM

> Quy ước cho Odoo model/field/ORM — được apply cho mọi addon.

---

## Model Conventions

### Naming
- Model name: `snake_case` (Odoo convention)
- Class name: `PascalCase` kế thừa `models.Model`
- Filename: `snake_case.py`

### File Structure
```python
# addons/dac_erp/models/sale_order.py
from odoo import models, fields, api
from odoo.exceptions import ValidationError


class SaleOrder(models.Model):
    _name = 'sale.order'
    _inherit = ['sale.order']  # Hoặc ['mail.thread', 'mail.activity.mixin']

    # ── Fields ───────────────────────────────────────────────

    dac_custom_field = fields.Char(
        string='Custom Label',
        index=True,
    )

    # ── Computed ────────────────────────────────────────────

    @api.depends('state', 'amount_total')
    def _compute_is_overdue(self):
        for record in self:
            record.is_overdue = (
                record.state in ('sale', 'done')
                and record.amount_total > 0
            )

    # ── CRUD Overrides ──────────────────────────────────────

    def write(self, vals):
        # TODO: Implement
        return super().write(vals)
```

---

## Field Types & Usage

### Char / Text
```python
# Short text (< 64 chars)
name = fields.Char(string='Name', index=True)

# Long text
description = fields.Text(string='Description')

# HTML content
note = fields.Html(string='Notes', sanitize=False)  # Only when needed
```

### Numbers
```python
amount = fields.Float(
    string='Amount',
    digits=(12, 2),  # (total_digits, decimal_digits)
)
qty = fields.Integer(string='Quantity')
```

### Relational
```python
partner_id = fields.Many2one(
    'res.partner',
    string='Customer',
    index=True,
    ondelete='restrict',
)

line_ids = fields.One2many(
    'sale.order.line',
    'order_id',
    string='Order Lines',
)

tag_ids = fields.Many2many(
    'sale.order.tag',
    'sale_order_tag_rel',
    'order_id',
    'tag_id',
    string='Tags',
)
```

### Datetime
```python
date_start = fields.Datetime(string='Start Date', index=True)
date_end = fields.Date(string='End Date', index=True)

# Computed datetime field
def _compute_deadline(self):
    for record in self:
        record.deadline = fields.Datetime.add(
            record.date_start, hours=24
        )
```

---

## ORM Best Practices

### Batch Operations — **BẮT BUỘC**
```python
# ✅ ĐÚNG: Batch create
records = Model.create([
    {'field1': 'value1'},
    {'field1': 'value2'},
])

# ✅ ĐÚNG: Batch write
records.write({'state': 'done'})

# ❌ SAI: Loop create
for vals in values_list:
    Model.create(vals)
```

### Search / Read
```python
# Search with domain
records = self.env['sale.order'].search([
    ('state', '=', 'draft'),
    ('partner_id', '=', partner.id),
])

# Read specific fields (performance)
data = self.env['sale.order'].browse(ids).read(['name', 'state'])

# Filtered
drafts = records.filtered(lambda r: r.state == 'draft')
```

### Context Flags
```python
# Set flag when writing (bidirectional sync guard)
record.with_context(dac_skip_task_sync=True).write({'state': 'done'})

# Read flag in overrides
if not self.env.context.get('dac_skip_order_sync'):
    # Trigger sync
```

---

## sudo() Usage

### When to Use
- Cron jobs
- Webhook handlers
- Wizard buttons
- Background tasks

### How to Use
```python
def _sync_to_external(self):
    """Sync to external system — sudo() for background context."""
    # sudo() because this is called from cron without user context
    for record in self.sudo():
        external_api.create({
            'id': record.id,
            'name': record.name,
        })
```

### When NOT to Use
- In `create()` / `write()` / `unlink()` overrides
- When user context is needed for security

### Anti-patterns
```python
# ❌ SAI: sudo() in write override
def write(self, vals):
    self.sudo().write(vals)  # Security risk!
    return super().write(vals)

# ✅ ĐÚNG: sudo() only in specific methods, with comment
def _cron_sync(self):
    """Cron job — sudo() because external API doesn't have user context."""
    for record in self.sudo():
        record._sync_external()
```

---

## Validation

### Field Validation
```python
@api.constrains('amount', 'currency_id')
def _check_amount(self):
    for record in self:
        if record.amount < 0:
            raise ValidationError(_('Amount must be positive'))

        if record.currency_id == record.company_id.currency_id:
            if abs(record.amount) > 1_000_000:
                raise ValidationError(_('Amount exceeds limit'))
```

### Onchange Validation
```python
@api.onchange('partner_id')
def _onchange_partner(self):
    if self.partner_id and self.partner_id.blocked:
        return {
            'warning': {
                'title': _('Warning'),
                'message': _('This partner is blocked'),
            }
        }
```

---

## External IDs

### Pattern
- Field name: `*_fm_id` (e.g., `pancake_fm_id`, `page_fm_id`)
- Type: `Char` + `index=True`
- Purpose: Idempotency for external system integration

### Usage
```python
# Before creating, check if external ID exists
def _create_from_webhook(self, data):
    external_id = data.get('id')
    existing = self.search([('pancake_fm_id', '=', external_id)])
    if existing:
        return existing

    return self.create({
        'pancake_fm_id': external_id,
        'name': data.get('name'),
    })
```

---

## Related Files

- [security.md](security.md) — ACL, record rules
- [views.md](views.md) — View/XML conventions
- [integrations.md](integrations.md) — External API patterns
- [tests.md](tests.md) — Testing conventions
