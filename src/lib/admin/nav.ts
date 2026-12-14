
import type { Permission } from "@/models/web/commerce.models";

export interface NavItem {
  href: string;
  label: string;
  perm: Permission | Permission[];
  group: string;
}

export const ADMIN_NAV: NavItem[] = [
  // Overview
  { href: "/admin", label: "Dashboard", perm: "dashboard:read", group: "Overview" },
  { href: "/admin/assistant", label: "AI Assistant", perm: "dashboard:read", group: "Overview" },

  // Sales
  { href: "/admin/orders", label: "Orders", perm: "orders:read", group: "Sales" },
  { href: "/admin/customers", label: "Customers", perm: "customers:read", group: "Sales" },
  { href: "/admin/enquiries", label: "Enquiries", perm: "customers:read", group: "Sales" },
  { href: "/admin/reports", label: "Reports", perm: "reports:read", group: "Sales" },
    { href: "/admin/reviews", label: "Customer Feedback", perm: "reviews:moderate", group: "Sales" },


  // Catalogue
  { href: "/admin/products", label: "Products", perm: "products:read", group: "Catalogue" },
  { href: "/admin/inventory", label: "Inventory & sync", perm: "inventory:read", group: "Catalogue" },

  // Content
  { href: "/admin/banners", label: "Banners", perm: "marketing:write", group: "Content" },
  { href: "/admin/instagram", label: "Instagram", perm: "products:write", group: "Content" },

  // Settings
  { href: "/admin/staff", label: "Staff", perm: "users:write", group: "Settings" },
  { href: "/admin/settings", label: "Settings", perm: "settings:write", group: "Settings" },
  { href: "/admin/users", label: "Users", perm: "users:write", group: "Settings" },
  { href: "/admin/roles", label: "Roles & permissions", perm: "users:write", group: "Settings" },
  { href: "/admin/audit", label: "Audit log", perm: "audit:read", group: "Settings" },
];
