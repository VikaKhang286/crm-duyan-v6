> **Khôi phục 2026-12-03** từ bản `.claude/` cũ còn trên máy chủ production (sửa lần cuối 2026-07-10). Phần **sau khối này giữ nguyên văn**, không sửa. Khối "Đối chiếu" là phần thêm vào sau khi so với code hiện tại; khi hai bên mâu thuẫn, tin code và `CLAUDE.md`.
>
> **Đối chiếu với code hiện tại (2026-12-03):**
> - `pancake_fm_id`, `sync.failure.log`, `_cron_sync_external_orders`, `external_fm_id` **không có trong code** (ví dụ giả).
> - Ví dụ "Cron Job Patterns / Error Handling" ghi đè `code` của `ir.cron` — **đừng làm theo**. Quy tắc của dự án (`CLAUDE.md`): cron không raise, đặt `state='failed'` + `error_message` trên chính bản ghi đang xử lý.
> - `docs/PANCAKE_TOKEN_FLOW.md` không có trong repo. Webhook Pancake hiện mặc định chế độ `disabled` (xem `docs/HANDOVER.md` §4.2); đoạn mã webhook ở đây là minh họa, không phải mã đang chạy.
> - Timeout `(10, 30)`, bắt `RequestException`, tìm theo ID ngoài trước khi tạo: khớp với `CLAUDE.md`.

---

# Rules: External Integrations

> Quy ước tích hợp Pancake CRM, Page.fm, OpenClaw, và các external APIs.

---

## General Integration Patterns

### HTTP Client Setup
```python
import requests

class ExternalAPIClient:
    """Base class for external API clients."""

    TIMEOUT = (10, 30)  # (connect, read) seconds

    def _request(self, method, url, **kwargs):
        """Make HTTP request with standard error handling."""
        kwargs.setdefault('timeout', self.TIMEOUT)
        try:
            response = requests.request(method, url, **kwargs)
            response.raise_for_status()
            return response.json()
        except requests.exceptions.RequestException as e:
            _logger.error(f"API request failed: {e}")
            raise
```

### Idempotency Pattern
```python
def _create_or_update_from_external(self, data):
    """Create or update record based on external ID."""
    external_id = data.get('id')
    if not external_id:
        return None

    # Search by external ID (idempotency)
    existing = self.search([('external_fm_id', '=', external_id)])
    if existing:
        existing._update_from_external(data)
        return existing

    return self._create_from_external(data)
```

---

## Pancake CRM Integration

### Authentication Flow
- Token-based authentication via `/api/v1/auth/token`
- Refresh token handling
- See: `docs/PANCAKE_TOKEN_FLOW.md`

### Webhook Handling
```python
# Route: /dac_erp/pancake_webhook (auth DISABLED by design)
@http.route('/dac_erp/pancake_webhook', type='json', auth='none', csrf=False)
def pancake_webhook(self):
    """Receive Pancake webhook — auth disabled by design."""
    data = request.jsonrequest
    event_type = data.get('event')

    if event_type == 'order.created':
        self._handle_order_created(data)
    elif event_type == 'order.updated':
        self._handle_order_updated(data)

    return {'status': 'ok'}
```

### Idempotency
- Use `pancake_fm_id` field for order matching
- Check existence before create

---

## Page.fm Messenger Integration

### Message Sync
```python
def _sync_messages(self, conversation_id):
    """Sync messages from Page.fm API."""
    # Check external ID for idempotency
    existing = self.env['page.fm.message'].search([
        ('page_fm_id', '=', remote_message_id)
    ])
    if existing:
        return existing

    # Create new message
    return self.env['page.fm.message'].create({
        'page_fm_id': remote_message_id,
        'conversation_id': conversation_id,
        'body': message_data.get('text'),
    })
```

### Webhook Events
- `message.received` — New incoming message
- `message.sent` — Message delivery confirmation
- `conversation.updated` — Conversation metadata changed

---

## OpenClaw MCP Integration

### Task Sync
```python
def _sync_task_to_openclaw(self):
    """Sync task to OpenClaw via MCP."""
    # Use idempotency key
    task_data = {
        'external_id': f'sale_order_{self.id}',
        'name': self.name,
        'state': self.state,
    }

    # MCP call with timeout
    result = self._call_openclaw_mcp('task.create', task_data)
    self.write({'openclaw_task_id': result.get('id')})
```

### Event Types
- `task.created` — Task created in OpenClaw
- `task.completed` — Task marked complete
- `task.assigned` — Task assigned to user

### Context Flags (DO NOT DELETE)
```python
# These flags prevent infinite loops in bidirectional sync
'dac_skip_task_sync'   # Guard: sale.order → dac.work.task
'dac_skip_order_sync'  # Guard: dac.work.task → sale.order
```

---

## Cron Job Patterns

### Error Handling
```python
@api.model
def _cron_sync_external_orders(self):
    """Cron job to sync orders — MUST NOT raise."""
    try:
        self._sync_external_orders()
    except Exception as e:
        _logger.error(f"Sync failed: {e}")
        # Set failure state instead of raising
        self.env['ir.cron'].search([
            ('model', '=', 'sale.order'),
            ('function', '=', '_cron_sync_external_orders'),
        ]).write({
            'state': 'code',
            'code': '''
import logging
_logger = logging.getLogger(__name__)
try:
    self._sync_external_orders()
except Exception as e:
    _logger.error(f"Sync failed: {e}")
''',
        })
        # Alternative: create failure log
        self.env['sync.failure.log'].create({
            'model': 'sale.order',
            'function': '_cron_sync_external_orders',
            'error_message': str(e),
        })
```

### Idempotency in Cron
```python
def _sync_external_orders(self):
    """Sync orders with idempotency."""
    last_sync = self.env['ir.config_parameter'].sudo().get_param(
        'last_external_sync'
    )

    orders = external_api.get_orders(updated_after=last_sync)
    for order_data in orders:
        self._create_or_update_from_external(order_data)

    # Update last sync time
    self.env['ir.config_parameter'].sudo().set_param(
        'last_external_sync',
        fields.Datetime.now()
    )
```

---

## Outbound HTTP

### Standard Pattern
```python
import requests
from requests.exceptions import RequestException

def _notify_external(self, event, data):
    """Send notification to external system."""
    url = self.env['ir.config_parameter'].sudo().get_param(
        'dac_erp.external_webhook_url'
    )
    if not url:
        return

    payload = {
        'event': event,
        'data': data,
        'timestamp': fields.Datetime.now().isoformat(),
    }

    try:
        response = requests.post(
            url,
            json=payload,
            headers={'Content-Type': 'application/json'},
            timeout=(10, 30),
        )
        response.raise_for_status()
    except RequestException as e:
        _logger.warning(f"Webhook notification failed: {e}")
        # Don't raise — log and continue
```

---

## Testing Integrations

### Mock External API
```python
import responses

@responses.activate
def test_sync_from_pancake(self):
    """Test order sync from Pancake webhook."""
    # Mock external API
    responses.add(
        responses.GET,
        'https://api.pancake.vn/orders/123',
        json={'id': '123', 'name': 'Test Order'},
        status=200,
    )

    # Call handler
    result = self.env['sale.order']._create_from_webhook({
        'id': '123',
        'name': 'Test Order',
    })

    # Verify
    self.assertTrue(result.exists())
    self.assertEqual(result.pancake_fm_id, '123')
```

---

## Related Files

- [models.md](models.md) — ORM patterns
- [security.md](security.md) — Webhook security
- [tests.md](tests.md) — Testing patterns
