> **Khôi phục 2026-12-03** từ bản `.claude/` cũ còn trên máy chủ production (sửa lần cuối 2026-07-10). Phần **sau khối này giữ nguyên văn**, không sửa. Khối "Đối chiếu" là phần thêm vào sau khi so với code hiện tại; khi hai bên mâu thuẫn, tin code và `CLAUDE.md`.
>
> **Đối chiếu với code hiện tại (2026-12-03):**
> - **Odoo 18 dùng `<list>`, không dùng `<tree>`.** Trong repo: 54 file XML dùng `<list>`, 0 file dùng `<tree>`. Ví dụ "Tree View" và `view_mode` `tree,form` bên dưới phải đọc là `list` / `list,form`.
> - Ở mục "Common Pitfalls", ví dụ 1 có nhánh SAI và ĐÚNG **giống hệt nhau** (lỗi sẵn có trong bản gốc), không dùng làm hướng dẫn.
> - Tên view, model và field trong ví dụ chỉ để minh họa.

---

# Rules: Views & XML

> Quy ước cho Odoo view/XML — được apply cho mọi addon.

---

## XML File Structure

### Manifest Declaration
```xml
<!-- __manifest__.py -->
'data': [
    'views/sale_order_view.xml',
    'views/sale_order_templates.xml',
],
```

### Load Order
```xml
<!-- views.xml -->
<?xml version="1.0" encoding="utf-8"?>
<odoo>
    <!-- 1. Menu items (for navigation) -->
    <menuitem id="menu_dac_root" name="DAC" sequence="10"/>

    <!-- 2. Views (form, tree, kanban, search) -->
    <record id="view_sale_order_form" model="ir.ui.view">
        <field name="name">sale.order.form</field>
        <field name="model">sale.order</field>
        <field name="arch" type="xml">
            <!-- ... -->
        </field>
    </record>

    <!-- 3. Actions (for buttons/menus) -->
    <record id="action_sale_order" model="ir.actions.act_window">
        <field name="name">Sale Orders</field>
        <field name="res_model">sale.order</field>
        <field name="view_mode">tree,form</field>
    </record>

    <!-- 4. View inheritance (xpath) -->
    <record id="view_sale_order_form_inherit" model="ir.ui.view">
        <field name="name">sale.order.form.inherit</field>
        <field name="model">sale.order</field>
        <field name="inherit_id" ref="sale.view_order_form"/>
        <field name="arch" type="xml">
            <!-- ... -->
        </field>
    </record>
</odoo>
```

---

## View Types

### Form View
```xml
<form string="Sale Order">
    <header>
        <!-- Status bar / workflow buttons -->
        <button name="action_confirm" string="Confirm" class="btn-primary"/>
        <button name="action_cancel" string="Cancel" special="cancel"/>
    </header>
    <sheet>
        <div class="oe_title">
            <h1>
                <field name="name" readonly="1"/>
            </h1>
        </div>
        <group>
            <group>
                <field name="partner_id"/>
                <field name="date_order"/>
            </group>
            <group>
                <field name="amount_total" readonly="1"/>
                <field name="state"/>
            </group>
        </group>
        <notebook>
            <page string="Order Lines" name="order_lines">
                <field name="order_line_ids">
                    <tree>
                        <field name="product_id"/>
                        <field name="product_uom_qty"/>
                        <field name="price_unit"/>
                        <field name="price_subtotal"/>
                    </tree>
                </field>
            </page>
        </notebook>
    </sheet>
</form>
```

### Tree View (List)
```xml
<tree
    string="Sale Orders"
    decoration-danger="state == 'cancel'"
    decoration-success="state == 'sale'"
    multi_edit="1"
    sample="1"
>
    <field name="name" readonly="1"/>
    <field name="partner_id"/>
    <field name="date_order"/>
    <field name="amount_total" sum="Total"/>
    <field name="state" widget="badge"
        decoration-danger="state == 'cancel'"
        decoration-success="state == 'sale'"
    />
</tree>
```

### Kanban View
```xml
<kanban
    default_group_by="state"
    records_click="form"
    sample="1"
>
    <field name="state"/>
    <templates>
        <t t-name="kanban-box">
            <div class="oe_kanban_global_click">
                <div class="oe_kanban_details">
                    <strong><field name="name"/></strong>
                    <div><field name="partner_id"/></div>
                </div>
            </div>
        </t>
    </templates>
</kanban>
```

### Search View
```xml
<search string="Search Orders">
    <field name="name" string="Order"
        filter_domain="['|', ('name', 'ilike', self), ('partner_id.name', 'ilike', self)]"
    />
    <field name="partner_id"/>
    <filter string="Confirmed" name="confirmed" domain="[('state', '=', 'sale')]"/>
    <filter string="Draft" name="draft" domain="[('state', '=', 'draft')]"/>
    <group expand="0" string="Group By">
        <filter string="Customer" name="partner" context="{'group_by': 'partner_id'}"/>
        <filter string="Date" name="group_date" context="{'group_by': 'date_order:month'}"/>
    </group>
</search>
```

---

## Inheriting Views

### Adding Fields
```xml
<record id="sale.view_order_form" model="ir.ui.view">
    <field name="inherit_id" ref="sale.view_order_form"/>
    <field name="arch" type="xml">
        <!-- Thêm vào sheet, trước notebook -->
        <xpath expr="//sheet/notebook" position="before">
            <group string="Custom Info">
                <field name="dac_custom_field"/>
            </group>
        </xpath>

        <!-- Hoặc thêm vào group cụ thể -->
        <xpath expr="//group[@name='sale_header']/field[@name='partner_id']" position="after">
            <field name="dac_field"/>
        </xpath>
    </field>
</record>
```

### Replacing Elements
```xml
<xpath expr="//button[@name='action_confirm']" position="replace">
    <button name="action_confirm" string="DAC Confirm" class="btn-success"/>
</xpath>
```

### Adding Buttons
```xml
<xpath expr="//header/button[@name='action_confirm']" position="before">
    <button name="action_dac_special" string="Special Action" type="object" class="btn-primary"/>
</xpath>
```

---

## Widgets

### Common Widgets
```xml
<!-- Badge (status) -->
<field name="state" widget="badge"
    decoration-danger="state == 'cancel'"
    decoration-success="state == 'sale'"
/>

<!-- Priority -->
<field name="priority" widget="priority"/>

<!-- Boolean Toggle -->
<field name="is_done" widget="boolean_toggle_button"/>

<!-- Monetary -->
<field name="amount" widget="monetary"
    options="{'currency_field': 'currency_id'}"/>

<!-- Date -->
<field name="date" widget="daterange" options="{'end_date_field': 'date_end'}"/>

<!-- Many2one Avatar -->
<field name="user_id" widget="many2one_avatar_user"/>

<!-- Progressbar -->
<field name="progress" widget="progressbar"/>
```

---

## QWeb Templates (Reports, Web)

### Basic Template
```xml
<template id="report_saleorder_custom">
    <t t-call="web.report_layout">
        <t t-set="o" t-value="o.with_context(lang=lang)"/>
        <div class="page">
            <h2>Order: <span t-field="o.name"/></h2>
            <p>Customer: <span t-field="o.partner_id.name"/></p>
        </div>
    </t>
</template>
```

---

## Action Patterns

### Window Action
```xml
<record id="action_dac_orders" model="ir.actions.act_window">
    <field name="name">DAC Orders</field>
    <field name="res_model">sale.order</field>
    <field name="view_mode">tree,form,kanban,pivot,graph</field>
    <field name="context">{'search_default_draft': 1}</field>
    <field name="domain">[('dac_type', '=', 'internal')]</field>
    <field name="help">
        <p>No orders yet. Create your first!</p>
    </field>
</record>
```

### Server Action
```xml
<record id="action_batch_confirm" model="ir.actions.server">
    <field name="name">Batch Confirm</field>
    <field name="model_id" ref="model_sale_order"/>
    <field name="state">code</field>
    <field name="code">
        records = records.filtered(lambda r: r.state == 'draft')
        records.action_confirm()
    </field>
</record>
```

---

## Common Pitfalls

### 1. Wrong XPath Expression
```xml
<!-- ❌ SAI: Dynamic field không dùng được trong xpath -->
<xpath expr="//field[@name='partner_id']" position="after">
    <field name="dac_field"/>
</xpath>

<!-- ✅ ĐÚNG: Dùng static name -->
<xpath expr="//field[@name='partner_id']" position="after">
    <field name="dac_field"/>
</xpath>
```

### 2. Missing Model
```xml
<!-- ❌ SAI: Không khai báo model -->
<record id="view_form" model="ir.ui.view">

<!-- ✅ ĐÚNG -->
<record id="view_form" model="ir.ui.view">
    <field name="model">sale.order</field>
```

### 3. Non-unique External ID
```xml
<!-- ❌ SAI: Trùng ID với addon khác -->
<record id="view_form" model="ir.ui.view">

<!-- ✅ ĐÚNG: Prefix với module name -->
<record id="dac_erp.view_order_form" model="ir.ui.view">
```

---

## Related Files

- [models.md](models.md) — ORM conventions
- [security.md](security.md) — ACL patterns
- [integrations.md](integrations.md) — External API patterns
