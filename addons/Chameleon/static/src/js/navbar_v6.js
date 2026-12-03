/** @odoo-module **/

import { patch } from "@web/core/utils/patch";
import { NavBar } from "@web/webclient/navbar/navbar";
import { BurgerMenu } from "@web/webclient/burger_menu/burger_menu";
import { useService } from "@web/core/utils/hooks";
import { user } from "@web/core/user";
import { onMounted, onPatched, onWillStart, onWillUnmount, useRef, useState } from "@odoo/owl";

const DAC_ROLE_LABELS = {
    manager: "Manager",
    sale_all: "Sale",
    sale: "Sale",
    design: "Thiết kế",
    production: "Sản xuất",
    design_production: "Thiết kế + Sản xuất",
    full_stack: "Full-stack",
};
const DAC_ACTIVE_SIDEBAR_MENU_STORAGE_KEY = "dac_v6_active_sidebar_xmlid";
const DAC_SYSTEM_APP_XMLID = "dac_erp.dac_system_settings_root";
const DAC_SETTINGS_APP_XMLID = "base.menu_administration";
const DAC_GENERAL_SETTINGS_GROUP_XMLID = "dac_sidebar.general_settings";
const DAC_USERS_COMPANIES_GROUP_XMLID = "dac_sidebar.users_companies";
const DAC_SYSTEM_UTILITY_PATHS = new Set(["/odoo/settings", "/odoo/users", "/odoo/companies"]);
const DAC_ATTENDANCE_APP_XMLID = "dac_attendance.menu_dac_attendance_root";
const ODOO_ATTENDANCE_APP_XMLID = "hr_attendance.menu_hr_attendance_root";
const DAC_ATTENDANCE_DASHBOARD_MENU_XMLID = "dac_attendance.menu_dac_attendance_employee_dashboard";
const DAC_ATTENDANCE_DASHBOARD_ACTION_XMLID = "dac_attendance.dac_attendance_employee_dashboard_action";
const DAC_ATTENDANCE_MANAGER_MENU_XMLID = "dac_attendance.menu_dac_attendance_manager_dashboard";
const DAC_ATTENDANCE_MANAGER_ACTION_XMLID = "dac_attendance.dac_attendance_manager_dashboard_action";
const DAC_EMPLOYEE_ATTENDANCE_MENU_XMLIDS = new Set([
    DAC_ATTENDANCE_APP_XMLID,
    DAC_ATTENDANCE_DASHBOARD_MENU_XMLID,
]);
const DAC_PRODUCTION_DASHBOARD_MENU_XMLID = "dac_report.menu_dashboards_manage_production";
const DAC_PRODUCTION_DASHBOARD_ACTION_XMLID = "dac_erp.dac_production_dashboard_action";
const DAC_DESIGN_DASHBOARD_MENU_XMLID = "dac_report.menu_dashboards_manage_design";
const DAC_DESIGN_DASHBOARD_ACTION_XMLID = "dac_erp.dac_design_dashboard_action";
const DAC_SALE_DASHBOARD_MENU_XMLID = "dac_report.dac_sale_dashboard_menu_root";
const DAC_SALE_DASHBOARD_ACTION_XMLID = "dac_report.dac_sale_dashboard_action";
const DAC_HOME_DASHBOARD_MENU_XMLID = "home_menu.home_dashboard_menu";
const DAC_HOME_DASHBOARD_ACTION_XMLID = "home_menu.home_menu_action";
const DAC_PRODUCTION_HIDDEN_APP_XMLIDS = new Set([
    "utm.menu_link_tracker_root",
]);
const DAC_DESIGN_HIDDEN_APP_XMLIDS = new Set([
    "utm.menu_link_tracker_root",
]);
const DAC_PRODUCTION_HIDDEN_MENU_XMLIDS = new Set([
    "dac_report.menu_dac_manage",
    "dac_report.dac_account_payment_menu",
]);
const DAC_DESIGN_HIDDEN_MENU_XMLIDS = new Set([
    "dac_report.menu_dac_manage",
    "dac_report.dac_account_payment_menu",
]);
const DAC_HIDDEN_APP_XMLIDS = new Set([
    "home_menu.home_root",
    "mail.menu_root_discuss",
    "sale.sale_menu_root",
    "dac_erp.dac_design_root_menu",
    "dac_erp.dac_production_root_menu",
    "spreadsheet_dashboard.spreadsheet_dashboard_menu_root",
    "account.menu_finance",
    "event.event_main_menu",
    "hr.menu_hr_root",
    "hr_attendance.menu_hr_attendance_root",
    "base.menu_administration",
]);
const DAC_HIDDEN_MENU_XMLIDS = new Set([
    "dac_erp.menu_dac_work_task",
    "dac_erp.menu_dac_openclaw_user_mapping",
    "CRM_DAC.menu_pancake_message_dashboard_main",
    "dac_attendance.menu_dac_attendance_config",
    "dac_attendance.menu_hr_employee_attendance_config",
]);

patch(BurgerMenu.prototype, {
    setup() {
        super.setup(...arguments);
        const orm = useService("orm");
        this.dacIdentity = useState({ roleLabel: "" });
        onWillStart(async () => {
            try {
                const [currentUser] = await orm.read(
                    "res.users",
                    [this.user.userId],
                    ["dac_role"]
                );
                this.dacIdentity.roleLabel = DAC_ROLE_LABELS[currentUser?.dac_role] || "";
            } catch {
                this.dacIdentity.roleLabel = "";
            }
        });
    },
});

patch(NavBar.prototype, {
    setup() {
        super.setup(...arguments);
        this.dacSearchOrm = useService("orm");
        this.dacSearchAction = useService("action");
        this.dacMenuService = useService("menu");
        this.dacSearchInput = useRef("dacSearchInput");
        this.dacSearchState = useState({
            open: false,
            query: "",
            category: "all",
            results: [],
            loading: false,
            activeIndex: 0,
        });
        this.dacActivityState = useState({ open: false, loading: false, items: [] });
        let activeMenuXmlid = null;
        try {
            activeMenuXmlid = window.localStorage.getItem(DAC_ACTIVE_SIDEBAR_MENU_STORAGE_KEY);
        } catch {
            // The sidebar still works when browser storage is unavailable.
        }
        this.dacSidebarState = useState({
            collapsedGroups: {},
            activeMenuXmlid,
            userSelectedMenu: false,
            collapsed: document.body.classList.contains("dac-v6-sidebar-collapsed"),
        });
        this.dacMobileSidebarState = useState({
            open: document.body.classList.contains("dac-v6-mobile-sidebar-open"),
        });
        this.dacRole = null;
        this.dacAttendanceAdmin = Boolean(user.isAdmin || user.isSystem);
        this._dacAttendanceRedirecting = false;
        onWillStart(async () => {
            const [roleResult, attendanceResult] = await Promise.allSettled([
                this.dacSearchOrm.read("res.users", [user.userId], ["dac_role"]),
                user.hasGroup("hr_attendance.group_hr_attendance_manager"),
            ]);
            if (roleResult.status === "fulfilled") {
                const [currentUser] = roleResult.value;
                this.dacRole = currentUser?.dac_role || null;
            } else {
                this.dacRole = null;
            }
            if (attendanceResult.status === "fulfilled") {
                this.dacAttendanceAdmin = this.dacAttendanceAdmin || attendanceResult.value;
            }
        });
        this.toggleDacMenuGroup = this.toggleDacMenuGroup.bind(this);
        this.onDacSidebarMenuSelection = this.onDacSidebarMenuSelection.bind(this);
        this._dacSearchTimer = null;
        this._dacSearchRequest = 0;
        this._dacSearchKeydown = (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "k") {
                event.preventDefault();
                event.stopImmediatePropagation();
                this.openDacGlobalSearch();
            } else if (event.key === "Escape" && (this.dacSearchState.open || this.dacActivityState.open)) {
                event.preventDefault();
                this.closeDacGlobalSearch();
                this.closeDacActivities();
            }
        };
        onMounted(() => document.addEventListener("keydown", this._dacSearchKeydown, true));
        onMounted(() => {
            this._syncDacSidebarMenu(true);
            this._redirectEmployeeFromManagerAttendance();
            this._dacSidebarRouteChange = () => {
                this._syncDacSidebarMenu();
                this._redirectEmployeeFromManagerAttendance();
            };
            window.addEventListener("hashchange", this._dacSidebarRouteChange);
            window.addEventListener("popstate", this._dacSidebarRouteChange);
        });
        onPatched(() => this._redirectEmployeeFromManagerAttendance());
        onWillUnmount(() => {
            document.removeEventListener("keydown", this._dacSearchKeydown, true);
            window.removeEventListener("hashchange", this._dacSidebarRouteChange);
            window.removeEventListener("popstate", this._dacSidebarRouteChange);
            clearTimeout(this._dacSearchTimer);
        });
    },

    get dacSearchCategories() {
        return [
            ["all", "Tất cả"],
            ["order", "Đơn hàng"],
            ["customer", "Khách hàng"],
            ["conversation", "Hội thoại"],
            ["task", "Công việc"],
            ["action", "Hành động"],
        ];
    },

    isDacMenuVisible(menu) {
        // Settings is rendered inside Hệ Thống as "Cài đặt chung" and must
        // never appear as a separate app, including for Manager/System users.
        if (menu.xmlid === DAC_SETTINGS_APP_XMLID) return false;
        // Attendance employees only need their dashboard.  Manager dashboard,
        // configuration and reports remain available exclusively to members
        // of the Attendance Administrator group.
        if (!this.dacAttendanceAdmin
            && menu.xmlid?.startsWith("dac_attendance.")
            && !DAC_EMPLOYEE_ATTENDANCE_MENU_XMLIDS.has(menu.xmlid)) {
            return false;
        }
        // DAC Manager uses the consolidated DAC Attendance app below.  Keep
        // Odoo's attendance root out of the app rail so it is not displayed
        // as a second, separate application.
        if (this.dacAttendanceAdmin && menu.xmlid === ODOO_ATTENDANCE_APP_XMLID) {
            return false;
        }
        if (!this.dacRole || this.dacRole === "manager") return true;
        if (this.dacRole === "production" && DAC_PRODUCTION_HIDDEN_APP_XMLIDS.has(menu.xmlid)) {
            return false;
        }
        if (this.dacRole === "design" && DAC_DESIGN_HIDDEN_APP_XMLIDS.has(menu.xmlid)) {
            return false;
        }
        if (this.dacRole === "production" && ["Trình theo dõi Liên kết", "Link Tracker"].includes(menu.name)) {
            return false;
        }
        if (this.dacRole === "design" && ["Trình theo dõi Liên kết", "Link Tracker"].includes(menu.name)) {
            return false;
        }
        if (this.dacRole === "production" && DAC_PRODUCTION_HIDDEN_MENU_XMLIDS.has(menu.xmlid)) {
            return false;
        }
        if (this.dacRole === "design" && DAC_DESIGN_HIDDEN_MENU_XMLIDS.has(menu.xmlid)) {
            return false;
        }
        if (this.dacRole === "production" && ["Báo cáo cũ", "Phiếu thu cũ"].includes(menu.name)) {
            return false;
        }
        if (this.dacRole === "design" && ["Báo cáo cũ", "Phiếu thu cũ"].includes(menu.name)) {
            return false;
        }
        if (DAC_HIDDEN_APP_XMLIDS.has(menu.xmlid)) return false;
        if (DAC_HIDDEN_MENU_XMLIDS.has(menu.xmlid)) return false;
        if (menu.xmlid === "base.menu_management") return false;
        return true;
    },

    dacMenuName(menu) {
        if (menu.xmlid === DAC_SYSTEM_APP_XMLID) return "Hệ Thống & Cài Đặt";
        if (this.dacRole !== "manager") {
            if (menu.xmlid === DAC_ATTENDANCE_APP_XMLID) return "Chấm công";
            if (menu.xmlid === "dac_attendance.menu_dac_attendance_amendment_admin") return "Đơn điều chỉnh";
        }
        return menu.name;
    },

    get dacVisibleApps() {
        const apps = this.dacMenuService.getApps();
        if (!this.dacRole) {
            return apps.filter((app) => app.xmlid === DAC_ATTENDANCE_APP_XMLID);
        }
        const visibleApps = apps.filter((app) => this.isDacMenuVisible(app));
        const systemApp = visibleApps.find((app) => app.xmlid === DAC_SYSTEM_APP_XMLID);
        const regularApps = visibleApps.filter(
            (app) => app !== systemApp
        );

        // Cài đặt is folded into Hệ Thống below, so Hệ Thống is the final app.
        return [...regularApps, ...(systemApp ? [systemApp] : [])];
    },

    get dacMessagesVisible() {
        return !this.dacRole || this.dacRole === "manager";
    },

    get dacRoleLabel() {
        return DAC_ROLE_LABELS[this.dacRole] || "";
    },

    get dacSidebarCurrentApp() {
        if (DAC_SYSTEM_UTILITY_PATHS.has(window.location.pathname)
            || this.currentApp?.xmlid === DAC_SETTINGS_APP_XMLID) {
            return this.dacMenuByXmlid(DAC_SYSTEM_APP_XMLID) || this.currentApp;
        }
        if (this.dacAttendanceAdmin && this.currentApp?.xmlid === ODOO_ATTENDANCE_APP_XMLID) {
            return this.dacMenuByXmlid(DAC_ATTENDANCE_APP_XMLID) || this.currentApp;
        }
        return this.currentApp;
    },

    get dacVisibleCurrentAppSections() {
        const sidebarApp = this.dacSidebarCurrentApp;
        if (sidebarApp?.xmlid === DAC_SYSTEM_APP_XMLID) {
            const rawSystemSections = this.currentApp?.xmlid === DAC_SYSTEM_APP_XMLID
                ? this.currentAppSections
                : (this.dacMenuService.getMenuAsTree(sidebarApp.id).childrenTree || []);
            const systemSections = rawSystemSections
                .filter((menu) => this.isDacMenuVisible(menu));
            systemSections.push({
                id: DAC_GENERAL_SETTINGS_GROUP_XMLID,
                xmlid: DAC_GENERAL_SETTINGS_GROUP_XMLID,
                name: "Cài đặt chung",
                childrenTree: [
                    {
                        id: `${DAC_GENERAL_SETTINGS_GROUP_XMLID}.general`,
                        xmlid: `${DAC_GENERAL_SETTINGS_GROUP_XMLID}.general`,
                        name: "Thiết lập chung",
                        dacActionXmlid: "base_setup.action_general_configuration",
                        childrenTree: [],
                    },
                    {
                        id: DAC_USERS_COMPANIES_GROUP_XMLID,
                        xmlid: DAC_USERS_COMPANIES_GROUP_XMLID,
                        name: "Người dùng & Công ty",
                        childrenTree: [
                            {
                                id: `${DAC_USERS_COMPANIES_GROUP_XMLID}.users`,
                                xmlid: `${DAC_USERS_COMPANIES_GROUP_XMLID}.users`,
                                name: "Người dùng",
                                dacActionXmlid: "base.action_res_users",
                                childrenTree: [],
                            },
                            {
                                id: `${DAC_USERS_COMPANIES_GROUP_XMLID}.companies`,
                                xmlid: `${DAC_USERS_COMPANIES_GROUP_XMLID}.companies`,
                                name: "Công ty",
                                dacActionXmlid: "base.action_res_company_form",
                                childrenTree: [],
                            },
                        ],
                    },
                ],
            });
            return systemSections;
        }
        const isConsolidatedAttendance = this.dacAttendanceAdmin
            && [DAC_ATTENDANCE_APP_XMLID, ODOO_ATTENDANCE_APP_XMLID].includes(this.currentApp?.xmlid);
        if (!isConsolidatedAttendance) {
            return this.currentAppSections.filter((menu) => this.isDacMenuVisible(menu));
        }

        const dacAttendanceApp = this.dacMenuByXmlid(DAC_ATTENDANCE_APP_XMLID);
        const sections = (this.currentApp?.xmlid === DAC_ATTENDANCE_APP_XMLID
            ? this.currentAppSections
            : (dacAttendanceApp?.childrenTree || []))
            .filter((menu) => this.isDacMenuVisible(menu));
        // DAC already provides the attendance menus it needs. Do not append
        // Odoo's original menu tree, which duplicates those entries below.
        return sections;
    },

    get dacDesignWorkspaceItems() {
        if (this.dacRole !== "design") return [];
        const items = [
            [DAC_DESIGN_DASHBOARD_MENU_XMLID, "Tổng quan", "fa-bar-chart"],
            ["dac_erp.menu_dac_task_calendar_design", "Lịch thiết kế", "fa-calendar-o"],
            ["dac_erp.dac_sale_order_menu_design_only", "Đơn hàng được giao", "fa-shopping-cart"],
            [DAC_ATTENDANCE_DASHBOARD_MENU_XMLID, "Chấm công", "fa-clock-o"],
        ];
        return items
            .map(([xmlid, label, icon]) => ({ menu: this.dacMenuByXmlid(xmlid), label, icon }))
            .filter(({ menu }) => menu && this.isDacMenuVisible(menu));
    },

    dacVisibleMenuChildren(menu) {
        return (menu.childrenTree || []).filter((child) => this.isDacMenuVisible(child));
    },

    dacMenuByXmlid(xmlid) {
        const findMenu = (menus) => {
            for (const menu of menus) {
                if (menu.xmlid === xmlid) return menu;
                const child = findMenu(menu.childrenTree || []);
                if (child) return child;
            }
            return null;
        };
        const appTrees = this.dacMenuService.getApps()
            .map((app) => this.dacMenuService.getMenuAsTree(app.id));
        return findMenu(appTrees);
    },

    dacRouteMatchesMenu(routeAction, menuXmlid, actionXmlid) {
        if (!routeAction) return false;
        if (routeAction === actionXmlid) return true;
        const menu = this.dacMenuByXmlid(menuXmlid);
        return Boolean(menu?.actionID) && String(menu.actionID) === String(routeAction);
    },

    _redirectEmployeeFromManagerAttendance() {
        if (this.dacAttendanceAdmin || this._dacAttendanceRedirecting) return;
        const currentAction = this.dacSearchAction.currentController?.action;
        if (currentAction?.tag === "dac_attendance_manager_dashboard") {
            this._openEmployeeAttendanceDashboard();
            return;
        }
        // At the bare /odoo/ URL, Odoo resolves the user's stored Home Action
        // internally, so the numeric action is absent from the URL.  A user
        // without a DAC role must always land on the employee dashboard.
        if (!this.dacRole && ["/odoo", "/odoo/"].includes(window.location.pathname)) {
            this._openEmployeeAttendanceDashboard();
            return;
        }
        const params = new URLSearchParams(window.location.hash.slice(1));
        const routeAction = window.location.pathname.match(/\/action-(\d+)/)?.[1]
            || params.get("action");
        if (this.dacRouteMatchesMenu(
            routeAction,
            DAC_ATTENDANCE_MANAGER_MENU_XMLID,
            DAC_ATTENDANCE_MANAGER_ACTION_XMLID
        )) {
            this._openEmployeeAttendanceDashboard();
        }
    },

    _openEmployeeAttendanceDashboard() {
        this._dacAttendanceRedirecting = true;
        Promise.resolve(this.dacSearchAction.doAction(DAC_ATTENDANCE_DASHBOARD_ACTION_XMLID, {
            clearBreadcrumbs: true,
        })).finally(() => {
            this._dacAttendanceRedirecting = false;
        });
    },

    isDacAppActive(app) {
        if (DAC_SYSTEM_UTILITY_PATHS.has(window.location.pathname)) {
            return app.xmlid === DAC_SYSTEM_APP_XMLID;
        }
        if (this.dacAttendanceAdmin
            && app.xmlid === DAC_ATTENDANCE_APP_XMLID
            && this.currentApp?.xmlid === ODOO_ATTENDANCE_APP_XMLID) {
            return true;
        }
        const params = new URLSearchParams(window.location.hash.slice(1));
        const routeAction = window.location.pathname.match(/\/action-(\d+)/)?.[1]
            || params.get("action");
        if (!this.dacSidebarState.userSelectedMenu) {
            if (this.dacRouteMatchesMenu(
                routeAction,
                DAC_PRODUCTION_DASHBOARD_MENU_XMLID,
                DAC_PRODUCTION_DASHBOARD_ACTION_XMLID
            )) {
                return app.xmlid === "dac_erp.dac_operations_root";
            }
            if (this.dacRouteMatchesMenu(
                routeAction,
                DAC_ATTENDANCE_DASHBOARD_MENU_XMLID,
                DAC_ATTENDANCE_DASHBOARD_ACTION_XMLID
            )) {
                return app.xmlid === DAC_ATTENDANCE_APP_XMLID;
            }
        }
        const activeXmlid = this.getDacSidebarActiveMenuXmlid();
        const containsActiveMenu = (menu) => menu.xmlid === activeXmlid
            || (menu.childrenTree || []).some(containsActiveMenu);
        if (activeXmlid) {
            const activeApp = this.dacMenuService.getApps().find(containsActiveMenu);
            if (activeApp) {
                if (activeApp.xmlid === DAC_SETTINGS_APP_XMLID) {
                    return app.xmlid === DAC_SYSTEM_APP_XMLID;
                }
                return activeApp.id === app.id;
            }
        }
        if (this.currentApp?.xmlid === DAC_SETTINGS_APP_XMLID) {
            return app.xmlid === DAC_SYSTEM_APP_XMLID;
        }
        return this.currentApp?.id === app.id;
    },

    get dacSearchActions() {
        const actions = [
            { key: "action-new-order", kind: "action", icon: "+", title: "Tạo đơn mới", subtitle: "Tạo nhanh đơn bán hàng / xe đẩy", typeLabel: "Hành động", actionKey: "new_order" },
            { key: "action-orders", kind: "action", icon: "ĐH", title: "Mở danh sách đơn hàng", subtitle: "Xem và quản lý tất cả đơn hàng", typeLabel: "Hành động", actionKey: "orders" },
            { key: "action-customers", kind: "action", icon: "KH", title: "Mở danh sách khách hàng", subtitle: "Tra cứu hồ sơ khách hàng", typeLabel: "Hành động", actionKey: "customers" },
            { key: "action-conversations", kind: "action", icon: "HT", title: "Mở danh sách hội thoại", subtitle: "Theo dõi hội thoại khách hàng", typeLabel: "Hành động", actionKey: "conversations" },
            { key: "action-tasks", kind: "action", icon: "CV", title: "Mở danh sách công việc", subtitle: "Theo dõi công việc đang xử lý", typeLabel: "Hành động", actionKey: "tasks" },
        ];
        const query = this.dacSearchState.query.trim().toLocaleLowerCase();
        if (!query) return actions;
        return actions.filter((item) => `${item.title} ${item.subtitle}`.toLocaleLowerCase().includes(query));
    },

    get dacSearchItems() {
        const category = this.dacSearchState.category;
        if (category === "action") return this.dacSearchActions;
        if (category === "all") return [...this.dacSearchState.results, ...this.dacSearchActions].slice(0, 24);
        return this.dacSearchState.results;
    },

    openDacGlobalSearch() {
        this.dacSearchState.open = true;
        this.dacSearchState.activeIndex = 0;
        requestAnimationFrame(() => this.dacSearchInput.el?.focus());
        this.loadDacGlobalSearch();
    },

    closeDacGlobalSearch() {
        this.dacSearchState.open = false;
    },

    closeDacSearchFromBackdrop(event) {
        if (event.target === event.currentTarget) this.closeDacGlobalSearch();
    },

    onDacSearchInput(event) {
        this.dacSearchState.query = event.target.value;
        this.dacSearchState.activeIndex = 0;
        clearTimeout(this._dacSearchTimer);
        this._dacSearchTimer = setTimeout(() => this.loadDacGlobalSearch(), 180);
    },

    selectDacSearchCategory(category) {
        this.dacSearchState.category = category;
        this.dacSearchState.activeIndex = 0;
        this.loadDacGlobalSearch();
        requestAnimationFrame(() => this.dacSearchInput.el?.focus());
    },

    async loadDacGlobalSearch() {
        if (!this.dacSearchState.open || this.dacSearchState.category === "action") {
            this.dacSearchState.results = [];
            return;
        }
        const request = ++this._dacSearchRequest;
        this.dacSearchState.loading = true;
        try {
            const results = await this.dacSearchOrm.call("res.users", "dac_global_search", [
                this.dacSearchState.query,
                this.dacSearchState.category,
                6,
            ]);
            if (request === this._dacSearchRequest) this.dacSearchState.results = results;
        } catch (error) {
            console.warn("DAC global search failed", error);
            if (request === this._dacSearchRequest) this.dacSearchState.results = [];
        } finally {
            if (request === this._dacSearchRequest) this.dacSearchState.loading = false;
        }
    },

    onDacSearchKeydown(event) {
        const items = this.dacSearchItems;
        if (event.key === "ArrowDown") {
            event.preventDefault();
            this.dacSearchState.activeIndex = items.length ? (this.dacSearchState.activeIndex + 1) % items.length : 0;
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            this.dacSearchState.activeIndex = items.length ? (this.dacSearchState.activeIndex - 1 + items.length) % items.length : 0;
        } else if (event.key === "Enter" && items.length) {
            event.preventDefault();
            this.openDacSearchItem(items[this.dacSearchState.activeIndex] || items[0]);
        }
    },

    async openDacSearchItem(item) {
        this.closeDacGlobalSearch();
        if (item.actionKey === "orders") {
            return this.dacSearchAction.doAction("dac_erp.dac_sale_order_cart_action");
        }
        if (item.resId) {
            return this.dacSearchAction.doAction({
                type: "ir.actions.act_window",
                res_model: item.model,
                res_id: item.resId,
                views: [[false, "form"]],
                target: "current",
            });
        }
        const actionMap = {
            new_order: { res_model: "sale.order", views: [[false, "form"]] },
            customers: { res_model: "res.partner", views: [[false, "kanban"], [false, "list"], [false, "form"]] },
            conversations: { res_model: "page.fm.conversation", views: [[false, "list"], [false, "form"]] },
            tasks: { res_model: "dac.work.task", views: [[false, "kanban"], [false, "list"], [false, "form"]] },
        };
        const config = actionMap[item.actionKey];
        if (config) return this.dacSearchAction.doAction({ type: "ir.actions.act_window", target: "current", ...config });
    },

    toggleDacSidebar() {
        if (window.matchMedia("(max-width: 991.98px)").matches) {
            this.dacMobileSidebarState.open = !this.dacMobileSidebarState.open;
            document.body.classList.toggle(
                "dac-v6-mobile-sidebar-open",
                this.dacMobileSidebarState.open
            );
            return;
        }
        const isCollapsed = document.body.classList.toggle("dac-v6-sidebar-collapsed");
        this.dacSidebarState.collapsed = isCollapsed;
    },

    isDacMenuGroupCollapsed(menu) {
        return Boolean(this.dacSidebarState.collapsedGroups[menu.id]);
    },

    toggleDacMenuGroup(menu, event) {
        event.preventDefault();
        this.dacSidebarState.collapsedGroups[menu.id] = !this.isDacMenuGroupCollapsed(menu);
    },

    isDacSidebarMenuActive(menu) {
        return this.getDacSidebarActiveMenuXmlid() === menu.xmlid;
    },

    getDacSidebarActiveMenuXmlid() {
        if (this.dacSidebarState.userSelectedMenu && this.dacSidebarState.activeMenuXmlid) {
            return this.dacSidebarState.activeMenuXmlid;
        }
        const params = new URLSearchParams(window.location.hash.slice(1));
        const action = window.location.pathname.match(/\/action-(\d+)/)?.[1]
            || params.get("action");
        if (this.dacRouteMatchesMenu(
            action,
            DAC_PRODUCTION_DASHBOARD_MENU_XMLID,
            DAC_PRODUCTION_DASHBOARD_ACTION_XMLID
        )) {
            return DAC_PRODUCTION_DASHBOARD_MENU_XMLID;
        }
        const landingMenus = [
            [DAC_SALE_DASHBOARD_MENU_XMLID, DAC_SALE_DASHBOARD_ACTION_XMLID],
            [DAC_DESIGN_DASHBOARD_MENU_XMLID, DAC_DESIGN_DASHBOARD_ACTION_XMLID],
            [DAC_HOME_DASHBOARD_MENU_XMLID, DAC_HOME_DASHBOARD_ACTION_XMLID],
        ];
        // A recognized route identifies the active landing menu. For all
        // other menu actions, keep the XML ID selected by the sidebar click.
        const activeLandingMenu = landingMenus.find(([menuXmlid, actionXmlid]) =>
            this.dacRouteMatchesMenu(action, menuXmlid, actionXmlid)
        );
        return activeLandingMenu?.[0] || this.dacSidebarState.activeMenuXmlid || null;
    },

    async _syncDacSidebarMenu(initialLoad = false) {
        // Only derive a menu from the route when loading/navigating into a
        // known dashboard. Other actions retain the menu explicitly selected.
        const roleXmlids = {
            manager: "home_menu.home_dashboard_menu",
            sale: "dac_report.dac_sale_dashboard_menu_root",
            sale_all: "dac_report.dac_sale_dashboard_menu_root",
            design: "dac_report.menu_dashboards_manage_design",
            production: "dac_report.menu_dashboards_manage_production",
            design_production: "dac_report.menu_dashboards_manage_production",
            full_stack: "dac_report.dac_sale_dashboard_menu_root",
        };
        const roleXmlid = this.dacRole
            ? roleXmlids[this.dacRole]
            : DAC_ATTENDANCE_DASHBOARD_MENU_XMLID;
        const params = new URLSearchParams(window.location.hash.slice(1));
        const routeAction = window.location.pathname.match(/\/action-(\d+)/)?.[1]
            || params.get("action");
        const isProductionLanding = ["production", "design_production"].includes(this.dacRole)
            && this.dacRouteMatchesMenu(
                routeAction,
                DAC_PRODUCTION_DASHBOARD_MENU_XMLID,
                DAC_PRODUCTION_DASHBOARD_ACTION_XMLID
            );
        const landingRoutes = {
            manager: [DAC_HOME_DASHBOARD_MENU_XMLID, DAC_HOME_DASHBOARD_ACTION_XMLID],
            sale: [DAC_SALE_DASHBOARD_MENU_XMLID, DAC_SALE_DASHBOARD_ACTION_XMLID],
            sale_all: [DAC_SALE_DASHBOARD_MENU_XMLID, DAC_SALE_DASHBOARD_ACTION_XMLID],
            design: [DAC_DESIGN_DASHBOARD_MENU_XMLID, DAC_DESIGN_DASHBOARD_ACTION_XMLID],
            full_stack: [DAC_SALE_DASHBOARD_MENU_XMLID, DAC_SALE_DASHBOARD_ACTION_XMLID],
        };
        const landingRoute = landingRoutes[this.dacRole];
        const isRoleLanding = this.dacRole
            ? isProductionLanding || Boolean(landingRoute && this.dacRouteMatchesMenu(
                routeAction,
                landingRoute[0],
                landingRoute[1]
            ))
            : true;
        if (initialLoad && isRoleLanding) {
            this.dacSidebarState.userSelectedMenu = false;
        }
        const routeXmlid = isRoleLanding ? roleXmlid : this.getDacSidebarActiveMenuXmlid();
        const xmlid = routeXmlid ||
            (window.location.pathname === "/odoo/" ? roleXmlid : null);
        if (!xmlid) return;
        const allMenus = [];
        const visit = (items) => items.forEach((item) => { allMenus.push(item); visit(item.childrenTree || []); });
        visit(this.dacMenuService.getApps());
        const menu = allMenus.find((item) => item.xmlid === xmlid);
        if (menu) {
            this.dacSidebarState.activeMenuXmlid = menu.xmlid;
            try { window.localStorage.setItem(DAC_ACTIVE_SIDEBAR_MENU_STORAGE_KEY, menu.xmlid); } catch {}
        }
    },

    onDacSidebarMenuSelection(menu) {
        this.dacSidebarState.activeMenuXmlid = menu.xmlid;
        this.dacSidebarState.userSelectedMenu = true;
        try {
            window.localStorage.setItem(DAC_ACTIVE_SIDEBAR_MENU_STORAGE_KEY, menu.xmlid);
        } catch {
            // Keeping the active state in memory is sufficient as a fallback.
        }
        if (menu.dacActionXmlid) {
            return this.dacSearchAction.doAction(menu.dacActionXmlid, {
                clearBreadcrumbs: true,
            });
        }
        return this.onNavBarDropdownItemSelection(menu);
    },

    dacSidebarMenuIcon(menu) {
        const icons = {
           "home_menu.home_dashboard_menu": "fa-home",
           "dac_erp.menu_dac_my_tasks": "fa-clock-o",
            "dac_report.dac_sale_dashboard_menu_root": "fa-bar-chart",
            "CRM_DAC.menu_pancake_message_dashboard_main": "fa-comments",
            "dac_report.dac_sale_conversation_queue_menu": "fa-commenting",
            "dac_report.dac_sale_orders_menu_root": "fa-list",
            "dac_report.dac_task_calendar_menu_sale": "fa-calendar",
            "dac_report.dac_res_partner_customer_menu_sale": "fa-users",
            "dac_report.dac_manager_dashboard_menu": "fa-tachometer",
            "dac_report.menu_dashboards_manage_design": "fa-pencil-square-o",
            "dac_report.menu_dashboards_manage_production": "fa-industry",
            "dac_erp.menu_dac_task_calendar_design": "fa-calendar-o",
            "dac_erp.menu_dac_task_calendar_production": "fa-calendar-check-o",
            "dac_report.dac_finance_dashboard_menu": "fa-line-chart",
            "dac_report.dac_account_move_sale_menu": "fa-file-text-o",
            "dac_report.dac_account_payment_sale_menu": "fa-credit-card",
            "dac_erp.dac_sale_manage_users_menu_root": "fa-user-circle-o",
            "dac_erp.menu_sale_order_line_import": "fa-upload",
        };
        if (icons[menu.xmlid]) {
            return icons[menu.xmlid];
        }
        const name = (menu.name || "").toLocaleLowerCase();
        if (name.includes("đơn hàng")) return "fa-shopping-cart";
        if (name.includes("khách hàng")) return "fa-users";
        if (name.includes("hội thoại") || name.includes("tin nhắn")) return "fa-comments";
        if (name.includes("lịch")) return "fa-calendar";
        if (name.includes("báo cáo") || name.includes("dashboard")) return "fa-bar-chart";
        if (name.includes("công nợ") || name.includes("thanh toán")) return "fa-credit-card";
        if (name.includes("cấu hình") || name.includes("quản trị") || name.includes("loại nhân viên") || name.includes("ngày nghỉ lễ")) return "fa-cog";
        return "fa-bookmark-o";
    },

    dacMenuFaIcon(menu) {
        return this.dacSidebarMenuIcon(menu);
    },

    // Kept as a compatibility alias for cached QWeb templates generated by
    // earlier Chameleon versions.  Those templates call dacMenuFaIcon while
    // the current sidebar uses dacSidebarMenuIcon.
    

    dacAppIcon(app) {
        const icons = {
            "home_menu.home_root": "fa-home",
            "dac_erp.dac_sale_crm_root": "fa-bar-chart",
            "dac_erp.dac_operations_root": "fa-cube",
            "dac_erp.dac_finance_root": "fa-plus-square-o",
            "dac_attendance.menu_dac_attendance_root": "fa-user-o",
            "dac_erp.dac_system_settings_root": "fa-cog",
        };
        if (icons[app.xmlid]) return icons[app.xmlid];
        const name = (app.name || "").toLocaleLowerCase();
        if (name.includes("home")) return "fa-home";
        if (name.includes("bán hàng") || name.includes("crm")) return "fa-bar-chart";
        if (name.includes("vận hành") || name.includes("sản xuất")) return "fa-cube";
        if (name.includes("tài chính") || name.includes("công nợ")) return "fa-plus-square-o";
        if (name.includes("chấm công")) return "fa-user-o";
        if (name.includes("hệ thống") || name.includes("cấu hình") || name.includes("cài đặt")) return "fa-cog";
        if (name.includes("trợ giúp") || name.includes("help")) return "fa-question";
        if (name.includes("ứng dụng")) return "fa-th-large";
        return "fa-bookmark-o";
    },

    refreshDacPage() {
        window.location.reload();
    },

    filterDacMenu(event) {
        const query = event.target.value.trim().toLocaleLowerCase();
        const shell = event.target.closest(".dac_v6_shell");
        for (const item of shell?.querySelectorAll(".dac_v6_section_item") || []) {
            item.hidden = Boolean(query) && !item.textContent.toLocaleLowerCase().includes(query);
        }
        for (const group of shell?.querySelectorAll(".dac_v6_section_group") || []) {
            const children = [...group.querySelectorAll(".dac_v6_section_item")];
            group.hidden = Boolean(query) && children.length > 0 && children.every((item) => item.hidden);
        }
    },

    openDacMessages(event) {
        const shell = event.currentTarget.closest(".dac_v6_shell");
        const messageIcon = shell?.querySelector(".o_menu_systray .fa-comments");
        messageIcon?.closest("button, .dropdown-toggle")?.click();
    },

    async openDacActivities() {
        this.dacActivityState.open = true;
        this.dacActivityState.loading = true;
        try {
            this.dacActivityState.items = await this.dacSearchOrm.call("res.users", "dac_activity_summary", []);
        } catch (error) {
            console.warn("DAC activity summary failed", error);
            this.dacActivityState.items = [];
        } finally {
            this.dacActivityState.loading = false;
        }
    },

    closeDacActivities() {
        this.dacActivityState.open = false;
    },

    closeDacActivitiesFromBackdrop(event) {
        if (event.target === event.currentTarget) this.closeDacActivities();
    },

    openDacActivityItem(item) {
        this.closeDacActivities();
        const actionXmlids = {
            production: DAC_PRODUCTION_DASHBOARD_ACTION_XMLID,
            delivery: "dac_erp.dac_sale_order_cart_action",
            design: DAC_DESIGN_DASHBOARD_ACTION_XMLID,
        };
        const actionXmlid = actionXmlids[item.key];
        if (actionXmlid) return this.dacSearchAction.doAction(actionXmlid);
    },
});
