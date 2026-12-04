> **Khôi phục 2026-12-03** từ bản `.claude/` cũ còn trên máy chủ production (sửa lần cuối 2026-07-10). Phần **sau khối này giữ nguyên văn**, không sửa. Khối "Đối chiếu" là phần thêm vào sau khi so với code hiện tại; khi hai bên mâu thuẫn, tin code và `CLAUDE.md`.
>
> **Đối chiếu với code hiện tại (2026-12-03):**
> - Repo dùng `@tagged('post_install', '-at_install')` (60 lớp) và `@tagged('standard', 'at_install')` (4 lớp), **không** dùng mẫu `@tagged('dac_erp', ..., '-standard')` ở đây.
> - Lệnh chạy dùng container `odoo-local-web` và DB `demodata` của máy cũ. Hiện dùng `docker compose exec web odoo -d <DB> ...`; xem `.claude/skills/odoo-test/SKILL.md`.
> - `--test-tags /dac_erp/tests/test_x.py` **chưa xác minh** với Odoo 18; dạng chuẩn là `/module:TenLop`. `-i coverage --coverage-html` **không phải tùy chọn của Odoo**; muốn đo coverage dùng coverage.py bên ngoài.
> - Bảng "Coverage Targets" là mục tiêu mong muốn, không có số đo nào trong repo. Ví dụ `skip_write_flag` và `TestSaleOrderDANGERZONES` là minh họa; không có test nào gắn tag `danger_zone` hiện nay.
> - `dac_erp/tests/` có 46 file test.

---

# Rules: Testing

> Quy ước testing cho Odoo addons.

---

## Test Structure

### Directory Layout
```
addons/dac_erp/
├── tests/
│   ├── __init__.py
│   ├── test_sale_order.py        # Main model tests
│   ├── test_sale_order_workflow.py
│   └── test_integration/
│       ├── __init__.py
│       └── test_external_sync.py
└── models/
    └── sale_order.py
```

### Test File Template
```python
# -*- coding: utf-8 -*-
from odoo.tests import TransactionCase, tagged


@tagged('dac_erp', 'sale_order', '-standard')
class TestSaleOrder(TransactionCase):
    """Test SaleOrder model and workflows."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        # Setup test data
        cls.partner = cls.env['res.partner'].create({
            'name': 'Test Customer',
        })
        cls.order = cls.env['sale.order'].create({
            'partner_id': cls.partner.id,
        })

    def test_order_creation(self):
        """Test basic order creation."""
        self.assertTrue(self.order.exists())
        self.assertEqual(self.order.state, 'draft')

    def test_order_confirmation(self):
        """Test order state transition to sale."""
        self.order.action_confirm()
        self.assertEqual(self.order.state, 'sale')
```

---

## Test Markers

### Standard Markers
```python
@tagged('standard')      # Run in standard test suite
@tagged('-standard')     # Exclude from standard suite
@tagged('dac_erp')       # Module-specific tag
@tagged('integration')   # Integration tests
@tagged('slow')          # Tests that take longer
```

### Recommended Tag Pattern
```python
@tagged('dac_erp', 'sale_order', '-standard')
class TestSaleOrderWorkflow:
    pass

@tagged('dac_erp', 'integration', 'pancake')
class TestPancakeSync:
    pass
```

---

## Test Types

### Unit Tests
```python
def test_compute_field(self):
    """Test computed field logic."""
    self.order.line_ids = [(0, 0, {'product_id': self.product.id})]
    self.assertGreater(self.order.amount_total, 0)
```

### Workflow Tests
```python
def test_workflow_draft_to_sale(self):
    """Test order confirmation workflow."""
    self.order.action_confirm()
    self.assertEqual(self.order.state, 'sale')

    # Verify related records updated
    self.assertTrue(self.order.picking_ids)
```

### Security Tests
```python
def test_acl_manager_access(self):
    """Test manager has full access."""
    manager = self.env.ref('base.user_admin')
    order = self.order.with_user(manager)
    self.assertTrue(order.write({'client_order_ref': 'REF123'}))

def test_acl_no_access_forbidden(self):
    """Test user cannot access restricted records."""
    user = self.env['res.users'].create({...})
    order = self.order.with_user(user)
    with self.assertRaises(AccessError):
        order.read()
```

### Integration Tests
```python
@tagged('integration', 'external')
class TestExternalSync(TransactionCase):
    """Test external system sync."""

    def test_pancake_webhook_creates_order(self):
        """Test Pancake webhook creates order."""
        result = self.env['sale.order']._create_from_webhook({
            'id': 'EXT-123',
            'name': 'External Order',
        })
        self.assertTrue(result.exists())
        self.assertEqual(result.pancake_fm_id, 'EXT-123')
```

---

## Running Tests

### Docker Commands
```bash
# Test entire module
docker exec odoo-local-web odoo -d demodata --stop-after-init \
  --test-enable --test-tags /dac_erp

# Test specific file
docker exec odoo-local-web odoo -d demodata --stop-after-init \
  --test-enable --test-tags /dac_erp/tests/test_sale_order.py

# Test by marker
docker exec odoo-local-web odoo -d demodata --stop-after-init \
  --test-enable --test-tags dac_erp
```

### Local Testing (if available)
```bash
# Using odoo-bin directly
./odoo-bin -d demodata --test-enable --test-tags /dac_erp
```

---

## Test Best Practices

### Setup Best Practices
```python
@classmethod
def setUpClass(cls):
    super().setUpClass()
    # Use records created in setUpClass for efficiency
    cls.partner = cls.env['res.partner'].create({
        'name': 'Test Partner',
    })

def setUp(self):
    super().setUp()
    # Per-test setup if needed
```

### Assertion Best Practices
```python
# ✅ Good: Descriptive assertion
self.assertEqual(record.state, 'draft',
    "Order should start in draft state")

# ✅ Good: Use assertTrue/assertFalse for booleans
self.assertTrue(record.is_valid)
self.assertFalse(record.is_cancelled)

# ✅ Good: Check for exceptions
with self.assertRaises(ValidationError):
    record.write({'amount': -100})
```

### Mocking External Services
```python
import responses

@responses.activate
def test_external_api_call(self):
    """Test call to external API with mocked response."""
    responses.add(
        responses.POST,
        'https://api.example.com/orders',
        json={'id': 1, 'status': 'created'},
        status=201,
    )

    result = self.env['sale.order']._notify_external(...)
    self.assertTrue(result)
```

---

## DANGER_ZONES Testing

> Tests for critical code paths MUST be created when modifying DANGER_ZONES.

### Required Tests
```python
@tagged('danger_zone', 'sale_order')
class TestSaleOrderDANGERZONES(TransactionCase):
    """Regression tests for DANGER_ZONES in sale_order.py."""

    def test_create_does_not_trigger_write_logic(self):
        """Regression: sale.order.create() should not trigger write logic."""
        order = self.env['sale.order'].create({
            'partner_id': self.partner.id,
        })
        # Verify write hooks not called unexpectedly
        self.assertFalse(order.skip_write_flag)

    def test_skip_task_sync_flag_prevents_loop(self):
        """Regression: dac_skip_task_sync prevents infinite loop."""
        order = self.env['sale.order'].create({
            'partner_id': self.partner.id,
        })
        # Simulate write with flag
        order.with_context(dac_skip_task_sync=True).write({'state': 'sale'})
        # Verify no recursive calls
```

---

## Test Coverage

### Coverage Targets
| Component | Target Coverage |
|------------|-----------------|
| dac_erp models | >60% |
| Workflow logic | >80% |
| External integrations | >70% |
| Security/ACL | 100% |

### Running with Coverage
```bash
docker exec odoo-local-web odoo -d demodata --test-enable \
  --test-tags /dac_erp \
  -i coverage \
  --coverage-html /tmp/coverage
```

---

## Related Files

- [models.md](models.md) — ORM patterns
- [integrations.md](integrations.md) — External API patterns
- [security.md](security.md) — ACL patterns
