"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/hooks/api";
import { PageHeader } from "@/components/admin/table";
import { SpecForm, type FieldSpec } from "@/components/admin/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import type { ErpSettingsSnapshot } from "@/lib/admin/erp-settings";
import { isShiprocketActive } from "@/lib/shipping-settings";

const SHIPROCKET_ACTIVE = isShiprocketActive();

const TABS: { key: string; label: string; fields: FieldSpec[] }[] = [
  {
    key: "brand", label: "Brand & theme",
    fields: [
      { name: "storeName", label: "Store name", type: "text", required: true },
      { name: "legalName", label: "Legal name", type: "text" },
      { name: "tagline", label: "Tagline", type: "text", full: true },
      { name: "logo.light", label: "Logo (on ivory)", type: "image", hint: "Upload your final logo to /public or a CDN and paste the URL. A text wordmark is used until then." },
      { name: "logo.dark", label: "Logo (on olive)", type: "image" },
      { name: "logo.favicon", label: "Favicon", type: "image" },
      { name: "theme.ivory", label: "Background (ivory)", type: "color" },
      { name: "theme.olive", label: "Headings (olive)", type: "color" },
      { name: "theme.gold", label: "Accent (gold)", type: "color" },
      { name: "theme.maroon", label: "CTA (maroon)", type: "color" },
      { name: "theme.ink", label: "Body text", type: "color" },
      { name: "theme.muted", label: "Muted text", type: "color" },
      { name: "theme.line", label: "Borders", type: "color" },
    ],
  },
  {
    key: "contact", label: "Contact & social",
    fields: [
      { name: "whatsappNumber", label: "WhatsApp number (digits, with country code)", type: "text", placeholder: "919876543210", hint: "Used by the Customer Care tab WhatsApp button. Leave the placeholder value to hide the button." },
      { name: "contact.phone", label: "Phone", type: "text", hint: "Shown as a clickable call link in the Customer Care tab." },
      { name: "contact.email", label: "Email", type: "text", hint: "Shown as a mail link in the Customer Care tab and returns copy." },
      { name: "contact.hours", label: "Hours", type: "text" },
      { name: "contact.address", label: "Address", type: "textarea", hint: "Shown in the footer and on invoices." },
      { name: "contact.gstin", label: "GSTIN", type: "text", hint: "Printed on invoices. Leave blank if the business is not GST registered." },
      { name: "social.instagram", label: "Instagram URL", type: "text" },
      { name: "social.facebook", label: "Facebook URL", type: "text" },
      { name: "social.youtube", label: "YouTube URL", type: "text" },
      { name: "defaultStoreId", label: "Default store (RetailERP)", type: "select", hint: "Options are loaded from active RetailERP branches." },
    ],
  },
  {
    key: "commerce", label: "Commerce",
    fields: [
      { name: "commerce.freeShippingAbove", label: "Free shipping above ₹", type: "number" },
      { name: "commerce.shippingCharge", label: "Shipping charge ₹", type: "number" },
      { name: "commerce.lowStockThreshold", label: "Low-stock threshold", type: "number" },
      { name: "commerce.codEnabled", label: "Cash on delivery", type: "boolean" },
      { name: "commerce.processingDays", label: "Order processing (business days)", type: "number" },
      { name: "commerce.returnWindowDays", label: "Return window (days)", type: "number" },
      { name: "commerce.razorpayEnabled", label: "Online payments (Razorpay)", type: "boolean", hint: "Requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the server environment. Payments cannot be simulated." },
      { name: "commerce.serviceablePincodePrefixes", label: "Serviceable pincode prefixes", type: "tags", hint: "Blank = all India. e.g. 56, 57, 60" },
      { name: "supportedCurrencies", label: "Display currencies", type: "tags", hint: "INR, USD (display only; orders bill in INR)" },
    ],
  },
  {
    key: "shipping", label: SHIPROCKET_ACTIVE ? "Shipping & Shiprocket" : "Shipping (India Post)",
    fields: SHIPROCKET_ACTIVE
      ? [
          { name: "shipping.enabled", label: "Use live Shiprocket rates", type: "boolean", hint: "Turn off to always use the flat shipping charge above." },
          { name: "shipping.fallbackToFlatRate", label: "Fall back to flat rate", type: "boolean", hint: "Used only when Shiprocket is not configured or temporarily unavailable." },
          { name: "shipping.pickupLocation", label: "Shiprocket pickup location", type: "text", hint: "Must exactly match the pickup location nickname in Shiprocket." },
          { name: "shipping.pickupPincode", label: "Pickup pincode", type: "text", placeholder: "560001" },
          { name: "shipping.pickupName", label: "Pickup contact name", type: "text" },
          { name: "shipping.pickupPhone", label: "Pickup phone", type: "text" },
          { name: "shipping.pickupEmail", label: "Pickup email", type: "text" },
          { name: "shipping.pickupAddress", label: "Pickup address", type: "textarea" },
          { name: "shipping.pickupAddress2", label: "Pickup address line 2", type: "text" },
          { name: "shipping.pickupCity", label: "Pickup city", type: "text" },
          { name: "shipping.pickupState", label: "Pickup state", type: "text" },
          { name: "shipping.returnName", label: "Return contact name", type: "text" },
          { name: "shipping.returnPhone", label: "Return phone", type: "text" },
          { name: "shipping.returnEmail", label: "Return email", type: "text" },
          { name: "shipping.returnAddress", label: "Return address", type: "textarea" },
          { name: "shipping.returnAddress2", label: "Return address line 2", type: "text" },
          { name: "shipping.returnCity", label: "Return city", type: "text" },
          { name: "shipping.returnState", label: "Return state", type: "text" },
          { name: "shipping.returnPincode", label: "Return pincode", type: "text", placeholder: "560001" },
          { name: "shipping.defaultWeightKg", label: "Default package weight (kg)", type: "number" },
          { name: "shipping.defaultLengthCm", label: "Default box length (cm)", type: "number" },
          { name: "shipping.defaultBreadthCm", label: "Default box breadth (cm)", type: "number" },
          { name: "shipping.defaultHeightCm", label: "Default box height (cm)", type: "number" },
          { name: "shipping.rateMarkupPercent", label: "Rate markup %", type: "number", hint: "Added to the live courier rate before it is shown and charged." },
          { name: "shipping.codExtraCharge", label: "COD extra charge ₹", type: "number" },
          { name: "shipping.trackingCacheMinutes", label: "Tracking cache (minutes)", type: "number" },
          { name: "shipping.autoCreateShipments", label: "Auto-create shipments", type: "boolean", hint: "After a paid prepaid order or an accepted COD order." },
          { name: "shipping.autoAssignAwb", label: "Auto-assign AWB", type: "boolean" },
          { name: "shipping.autoRequestPickup", label: "Auto-request pickup", type: "boolean" },
        ]
      : [
          { name: "shipping.pickupName", label: "Sender / store name", type: "text" },
          { name: "shipping.pickupPincode", label: "Dispatch pincode", type: "text", placeholder: "560011" },
          { name: "shipping.pickupPhone", label: "Dispatch phone", type: "text" },
          { name: "shipping.pickupAddress", label: "Dispatch address", type: "textarea" },
          { name: "shipping.pickupCity", label: "Dispatch city", type: "text" },
          { name: "shipping.pickupState", label: "Dispatch state", type: "text" },
          { name: "shipping.defaultWeightKg", label: "Default parcel weight (kg)", type: "number" },
          { name: "shipping.defaultLengthCm", label: "Default box length (cm)", type: "number" },
          { name: "shipping.defaultBreadthCm", label: "Default box breadth (cm)", type: "number" },
          { name: "shipping.defaultHeightCm", label: "Default box height (cm)", type: "number" },
        ],
  },
  {
    key: "seo", label: "SEO & trust",
    fields: [
      { name: "seo.defaultTitle", label: "Default title", type: "text", full: true },
      { name: "seo.defaultDescription", label: "Default description", type: "textarea" },
      { name: "seo.ogImage", label: "Open Graph image", type: "image" },
      { name: "trustBadges", label: "Trust badges (JSON)", type: "json", hint: '[{"title":"Handloom certified","text":"…","icon":"award|truck|shield|return|star"}]' },
    ],
  },
  { key: "whatsapp", label: "WhatsApp", fields: [] },
];

export default function SettingsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState(TABS[0].key);
  const [erp, setErp] = useState<any>(null);
  const { data } = useQuery({ queryKey: ["admin", "settings"], queryFn: async () => (await api<any>("/api/v1/admin/settings")).data });
  const erpSettings = useQuery({
    queryKey: ["admin", "erp", "settings"],
    queryFn: async () => (await api<ErpSettingsSnapshot>("/api/v1/admin/erp/settings")).data,
    refetchInterval: 60_000,
  });
  const [msg, setMsg] = useState<string | null>(null);
  const save = useMutation({ mutationFn: (v: any) => api("/api/v1/admin/settings", { method: "PATCH", json: pick(v, TABS.find((t) => t.key === tab)!.fields) }), onSuccess: () => { setMsg("Saved — storefront updates on next request."); qc.invalidateQueries({ queryKey: ["admin", "settings"] }); }, onError: (e) => setMsg((e as Error).message) });
  const test = useMutation({ mutationFn: async () => (await api<any>("/api/v1/admin/erp/test", { method: "POST" })).data, onSuccess: setErp });
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  const cur = TABS.find((t) => t.key === tab)!;
  const fields: FieldSpec[] = cur.fields.map((field) => field.name === "defaultStoreId"
    ? (() => {
        const branches = erpSettings.data?.branches ?? [];
        const options = branches.map((branch) => ({
          value: branch.id,
          label: `${branch.name}${branch.code ? ` · ${branch.code}` : ""}`,
        }));
        if (data.defaultStoreId && !branches.some((branch) => branch.id === data.defaultStoreId)) {
          options.push({ value: data.defaultStoreId, label: `Saved value (${data.defaultStoreId})` });
        }
        return {
        ...field,
        options,
        };
      })()
    : field);
  return (
    <div>
      <PageHeader title="Settings">
        <Button variant="outline" size="sm" loading={test.isPending} onClick={() => test.mutate()}>Test RetailERP connection</Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => <button key={t.key} onClick={() => { setTab(t.key); setMsg(null); }} className={`px-4 py-2 text-xs uppercase tracking-widest ${tab === t.key ? "border-b-2 border-olive text-olive" : "text-muted"}`}>{t.label}</button>)}
      </div>
      <div className="max-w-3xl">
        {tab === "whatsapp" ? (
          <WhatsAppPanel data={data.whatsapp} onRefresh={() => qc.invalidateQueries({ queryKey: ["admin", "settings"] })} />
        ) : (
          <>
            {tab === "shipping" && !SHIPROCKET_ACTIVE && (
              <p className="mb-4 rounded-sm border border-line bg-ivory px-3 py-2 text-xs text-ink/80">
                India Post shipping is active everywhere: <b>₹50</b> inside Bengaluru (560xxx), <b>₹80</b> in Karnataka (561–591xxx), <b>₹100</b> outside Karnataka. Manage free shipping threshold and serviceable pincodes under the <b>Commerce</b> tab.
              </p>
            )}
            <SpecForm key={tab + JSON.stringify(data.updatedAt)} mode="edit" fields={fields} initial={data} onSubmit={(v) => save.mutate(v)} busy={save.isPending} error={null} />
          </>
        )}
        {msg && <p className="mt-3 text-xs text-olive">{msg}</p>}
      </div>
      <Drawer open={!!erp} onClose={() => setErp(null)} title="Connection test">
        <pre className="overflow-auto p-5 text-xs">{JSON.stringify(erp, null, 2)}</pre>
      </Drawer>
    </div>
  );
}


/** Read-only WhatsApp status. Credentials stay in the server environment. */
function WhatsAppPanel({ data, onRefresh }: { data: any; onRefresh: () => void }) {
  const config = data?.config;
  const orderCounts = data?.orderCounts ?? {};
  const otpCounts = data?.otpCounts ?? {};
  const statusTone = (status: string) => status === "SENT" ? "green" : status === "FAILED" ? "red" : status === "PENDING" ? "amber" : "muted";
  const ready = (value: boolean) => <Badge tone={value ? "green" : "red"}>{value ? "Ready" : "Not configured"}</Badge>;

  return (
    <div className="space-y-5">
      <div className="rounded-sm border border-line p-4 text-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[10px] uppercase tracking-widest text-muted">WhatsApp Cloud API</p>
          <Button variant="outline" size="sm" onClick={onRefresh}>Refresh status</Button>
        </div>
        <dl className="grid gap-2 text-xs sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-sm bg-ivory px-3 py-2"><dt>API credentials</dt><dd>{ready(Boolean(config?.credentials))}</dd></div>
          <div className="flex items-center justify-between gap-3 rounded-sm bg-ivory px-3 py-2"><dt>OTP template</dt><dd>{ready(Boolean(config?.otpReady))}</dd></div>
          <div className="flex items-center justify-between gap-3 rounded-sm bg-ivory px-3 py-2"><dt>Order template</dt><dd>{ready(Boolean(config?.orderReady))}</dd></div>
          <div className="flex items-center justify-between gap-3 rounded-sm bg-ivory px-3 py-2"><dt>Global switch</dt><dd><Badge tone={config?.enabled ? "green" : "muted"}>{config?.enabled ? "Enabled" : "Disabled"}</Badge></dd></div>
        </dl>
        <dl className="mt-3 space-y-1 text-xs text-ink/80">
          <div className="flex justify-between gap-3"><dt className="text-muted">API version</dt><dd className="font-mono">{config?.apiVersion ?? "—"}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted">OTP template / language</dt><dd className="font-mono">{config?.otpTemplate ?? "—"} · {config?.otpTemplateLang ?? "—"}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted">Order template / language</dt><dd className="font-mono">{config?.orderTemplate ?? "—"} · {config?.orderTemplateLang ?? "—"}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted">Order template parameters</dt><dd className="max-w-[60%] break-words text-right font-mono">{(config?.orderTemplateParams ?? []).join(", ") || "—"}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted">OTP validity / resend cooldown</dt><dd>{config?.otpTtlSec ?? "—"}s / {config?.otpResendCooldownSec ?? "—"}s</dd></div>
        </dl>
        <p className="mt-3 rounded-sm bg-amber-50 p-2 text-xs text-amber-900">
          Credentials and template names are server environment variables and are never shown here. Templates must be approved in Meta WhatsApp Manager before messages can be delivered.
        </p>
      </div>

      <div className="rounded-sm border border-line p-4 text-sm">
        <p className="mb-3 text-[10px] uppercase tracking-widest text-muted">Delivery status</p>
        <div className="grid gap-2 text-xs sm:grid-cols-2">
          <div className="rounded-sm bg-ivory px-3 py-2">
            <p className="mb-1 font-medium">Order payment messages</p>
            <p className="text-muted">Sent {orderCounts.SENT ?? 0} · Failed {orderCounts.FAILED ?? 0} · Pending {orderCounts.PENDING ?? 0}</p>
          </div>
          <div className="rounded-sm bg-ivory px-3 py-2">
            <p className="mb-1 font-medium">Login OTP messages (24h)</p>
            <p className="text-muted">Sent {otpCounts.SENT ?? 0} · Failed {otpCounts.FAILED ?? 0} · Pending {otpCounts.PENDING ?? 0}</p>
          </div>
        </div>
      </div>

      <div className="rounded-sm border border-line p-4 text-sm">
        <p className="mb-3 text-[10px] uppercase tracking-widest text-muted">Recent order notifications</p>
        {data?.recentOrders?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-[10px] uppercase tracking-widest text-muted"><tr><th className="py-1">Order</th><th>Status</th><th>Number</th><th>Sent</th><th>Reason</th></tr></thead>
              <tbody className="divide-y divide-line">
                {data.recentOrders.map((row: any) => (
                  <tr key={row.id ?? row.providerMessageId}>
                    <td className="py-2 font-mono">{row.orderNo ?? "—"}</td>
                    <td><Badge tone={statusTone(row.status)}>{row.status}</Badge></td>
                    <td className="font-mono">{row.mobileMasked ?? "—"}</td>
                    <td>{row.sentAt ? new Date(row.sentAt).toLocaleString("en-IN") : "—"}</td>
                    <td className="max-w-[220px] break-words text-red-700">{row.failureReason ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-xs text-muted">No order notifications yet.</p>}
      </div>

      <div className="rounded-sm border border-line p-4 text-sm">
        <p className="mb-3 text-[10px] uppercase tracking-widest text-muted">Recent OTP deliveries</p>
        {data?.recentOtp?.length ? (
          <ul className="space-y-2 text-xs">
            {data.recentOtp.map((row: any) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 last:border-0 last:pb-0">
                <span className="font-mono">{row.mobileMasked ?? "—"}</span>
                <span className="flex items-center gap-2"><Badge tone={statusTone(row.status)}>{row.status}</Badge><span className="text-muted">{row.sentAt ? new Date(row.sentAt).toLocaleString("en-IN") : "—"}</span></span>
                {row.failureReason && <span className="w-full text-red-700">{row.failureReason}</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-xs text-muted">No OTP deliveries recorded yet.</p>}
      </div>
    </div>
  );
}


function pick(v: any, fields: FieldSpec[]) {
  const out: any = {};
  for (const f of fields) {
    const [a, b] = f.name.split(".");
    const val = b ? v?.[a]?.[b] : v?.[a];
    if (val === undefined) continue;
    if (b) (out[a] ??= {})[b] = val;
    else out[a] = val;
  }
  return out;
}
