"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import type { Customer, Order } from "@/domain/types";
import { api } from "@/hooks/api";
import { formatINR } from "@/lib/utils";
import { Pager, Table, type SortDir } from "@/components/admin/table";
import { orderTone } from "@/components/account/order-status";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { OrderSubtotal } from "@/components/account/order-subtotal";
import { OrderItemImage } from "@/components/ui/order-item-image";
import { parseOrderSort, type OrderSortKey } from "@/lib/order-sort";
import { orderUrlSlug } from "@/lib/order-ref";
import type { OrderSummary } from "@/lib/order-summary";
import { cleanOrderHistoryNote } from "@/lib/india-post";
import { isShiprocketActive } from "@/lib/shipping-settings";
import { IndiaPostBox } from "@/components/admin/india-post-box";

type OrderDetail = Order & { customer: Customer | null; staffLinks?: Record<string, string>; summary?: OrderSummary; isWebsite?: boolean };
type OrderRow = Order & { _id: string; summary?: OrderSummary };
type OrderFilter = { label: string; status?: string; paymentStatus?: string; countKey?: string };

const ORDER_FILTERS: OrderFilter[] = [
  { label: "All", countKey: "all" },
  { label: "Awaiting payment", paymentStatus: "Pending", countKey: "awaitingPayment" },
  { label: "Placed", status: "Placed", countKey: "Placed" },
  { label: "To pack", status: "Confirmed", countKey: "Confirmed" },
  { label: "Packed", status: "Packed", countKey: "Packed" },
  { label: "Shipped", status: "Shipped", countKey: "Shipped" },
  { label: "Out for delivery", status: "Out for delivery", countKey: "Out for delivery" },
  { label: "Delivered", status: "Delivered", countKey: "Delivered" },
  { label: "Cancelled", status: "Cancelled", countKey: "Cancelled" },
  { label: "Returned", status: "Returned", countKey: "Returned" },
];

const STOCK_TONE: Record<string, BadgeTone> = {
  Pending: "muted",
  Reserved: "amber",
  Deducted: "green",
  Restored: "blue",
  Failed: "red",
};

const SHIPPING_FILTERS = isShiprocketActive()
  ? [
      { value: "india_post", label: "India Post (manual)" },
      { value: "not_created", label: "Not shipped" },
      { value: "created", label: "Shipment created" },
      { value: "awb_assigned", label: "AWB assigned" },
      { value: "pickup_scheduled", label: "Pickup scheduled" },
      { value: "in_transit", label: "In transit" },
      { value: "out_for_delivery", label: "Out for delivery" },
      { value: "delivered", label: "Delivered" },
      { value: "undelivered", label: "NDR / undelivered" },
      { value: "rto_initiated", label: "RTO" },
      { value: "returned", label: "Returned" },
      { value: "failed", label: "Shipment failed" },
    ]
  : [
      { value: "india_post", label: "India Post" },
      { value: "not_created", label: "Not shipped" },
      { value: "in_transit", label: "In transit" },
      { value: "out_for_delivery", label: "Out for delivery" },
      { value: "delivered", label: "Delivered" },
      { value: "returned", label: "Returned" },
    ];

export default function OrdersPage() {
  return <Suspense><OrdersInner /></Suspense>;
}

function OrdersInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [manageOrderNo, setManageOrderNo] = useState<string | null>(null);
  const status = sp.get("status") ?? "";
  const paymentStatus = sp.get("paymentStatus") ?? "";
  const shippingStatus = sp.get("shippingStatus") ?? "";
  const { sortBy, sortDir } = parseOrderSort(sp.get("sortBy"), sp.get("sortDir"));
  const qs = new URLSearchParams({
    q,
    page: String(page),
    sortBy,
    sortDir,
    ...(status ? { status } : {}),
    ...(paymentStatus ? { paymentStatus } : {}),
    ...(shippingStatus ? { shippingStatus } : {}),
  }).toString();
  const list = useQuery({ queryKey: ["admin", "orders", qs], queryFn: () => api<Order[]>(`/api/v1/admin/orders?${qs}`) });
  const meta = list.data?.meta as { pages?: number; total?: number; counts?: Record<string, number> } | undefined;
  const activeFilter = ORDER_FILTERS.find((filter) => filter.status === status && filter.paymentStatus === paymentStatus) ?? ORDER_FILTERS[0];

  function selectFilter(filter: OrderFilter) {
    const params = new URLSearchParams();
    if (filter.status) params.set("status", filter.status);
    if (filter.paymentStatus) params.set("paymentStatus", filter.paymentStatus);
    if (sortBy !== "createdAt" || sortDir !== "desc") {
      params.set("sortBy", sortBy);
      params.set("sortDir", sortDir);
    }
    router.push(`/admin/orders${params.size ? `?${params.toString()}` : ""}`);
    setPage(1);
  }

  function toggleSort(key: string) {
    const nextKey = key as OrderSortKey;
    const defaultDesc = nextKey === "createdAt" || nextKey === "qty" || nextKey === "subTotal" || nextKey === "shippingCharge" || nextKey === "netAmount";
    const nextDir: SortDir = sortBy === nextKey ? (sortDir === "asc" ? "desc" : "asc") : defaultDesc ? "desc" : "asc";
    const params = new URLSearchParams(sp.toString());
    params.set("sortBy", nextKey);
    params.set("sortDir", nextDir);
    router.push(`/admin/orders?${params.toString()}`);
    setPage(1);
  }

  return (
    <div>
      {meta && <p className="mb-4 text-sm text-muted">{meta.total} orders</p>}
      <nav aria-label="Filter orders by status" className="mb-4 overflow-x-auto rounded-lg border border-[#e8ddc9] bg-[#f4eee2] p-1">
        <div className="flex min-w-max items-center gap-1" role="tablist">
          {ORDER_FILTERS.map((filter) => {
            const selected = activeFilter === filter;
            const count = filter.countKey ? meta?.counts?.[filter.countKey] : undefined;
            return (
              <button
                key={filter.label}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectFilter(filter)}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs transition-colors ${selected ? "bg-white text-maroon shadow-sm ring-1 ring-[#e4d3bf]" : "text-muted hover:bg-white/60 hover:text-ink"}`}
              >
                {filter.label}
                {count !== undefined && count > 0 && <span className="rounded-full bg-maroon px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">{count}</span>}
              </button>
            );
          })}
        </div>
      </nav>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input placeholder="Order no / phone / name / tracking no…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="max-w-xs" />
        <Select
          aria-label="Filter by shipping status"
          value={shippingStatus}
          onChange={(event) => {
            const params = new URLSearchParams(sp.toString());
            if (event.target.value) params.set("shippingStatus", event.target.value);
            else params.delete("shippingStatus");
            router.push(`/admin/orders${params.size ? `?${params.toString()}` : ""}`);
            setPage(1);
          }}
          className="w-auto max-w-[14rem]"
        >
          <option value="">Shipping: all</option>
          {SHIPPING_FILTERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select>
      </div>
      {list.isError && (
        <p role="alert" className="mb-3 rounded-sm border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          Could not load orders: {(list.error as Error).message}
        </p>
      )}
      <Table<OrderRow>
        rows={(list.data?.data ?? []).map((o) => ({ ...o, _id: o.id }))}
        loading={list.isLoading}
        sortBy={sortBy}
        sortDir={sortDir}
        onSort={toggleSort}
        onRowClick={(o) => router.push(`/admin/orders/${orderUrlSlug(o)}`)}
        columns={[
          {
            key: "orderNo",
            label: "Order",
            sortable: true,
            render: (o) =>
              o.erpInvoiceNo ? (
                <span className="font-medium whitespace-nowrap">{o.erpInvoiceNo}</span>
              ) : (
                <span className="whitespace-nowrap text-xs text-muted">Not billed</span>
              ),
          },
          {
            key: "createdAt",
            label: "Date",
            sortable: true,
            render: (o) => {
              if (!o.createdAt) return <span className="text-xs text-muted">—</span>;
              const dt = new Date(o.createdAt);
              return (
                <>
                  <span className="block whitespace-nowrap">{dt.toLocaleDateString("en-IN")}</span>
                  <span className="block whitespace-nowrap text-xs text-muted">{dt.toLocaleTimeString("en-IN")}</span>
                </>
              );
            },
          },
          {
            key: "image",
            label: "Image",
            render: (o) => {
              if (!o.items.length) return <span className="text-xs text-muted">—</span>;
              const visible = o.items.slice(0, 2);
              const extra = o.items.length - visible.length;
              return (
                <div
                  className="flex items-center gap-1"
                  title={o.items.map((it) => `${it.name || it.sku} (${it.sku})`).join(", ")}
                >
                  {visible.map((it, idx) => {
                    const showMore = idx === 1 && extra > 0;
                    return (
                      <span
                        key={`${it.sku}-${idx}`}
                        className="relative h-10 w-10 shrink-0 overflow-hidden rounded-sm border border-line bg-ivory"
                      >
                        <OrderItemImage
                          src={it.image}
                          sku={it.sku}
                          alt={it.name || `Code ${it.sku}`}
                          sizes="40px"
                          compact
                        />
                        {showMore && (
                          <span className="absolute inset-0 flex items-center justify-center bg-ink/65 text-[11px] font-semibold text-white">
                            +{extra}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              );
            },
          },
          {
            key: "customer",
            label: "Customer",
            sortable: true,
            render: (o) => (
              <>
                {o.shippingAddress.name}
                <span className="block text-xs text-muted">
                  {o.shippingAddress.phone} · {o.shippingAddress.city}
                </span>
              </>
            ),
          },
          {
            key: "qty",
            label: "Qty",
            sortable: true,
            render: (o) => o.summary?.itemCount ?? o.items.reduce((n, i) => n + i.qty, 0),
          },
          {
            key: "subTotal",
            label: "RSP",
            sortable: true,
            render: (o) => <span className="whitespace-nowrap">{formatINR(o.summary?.subTotal ?? o.subTotal)}</span>,
          },
          {
            key: "shippingCharge",
            label: "Shipping Amt",
            sortable: true,
            render: (o) => <span className="whitespace-nowrap">{formatINR(o.summary?.shippingCharge ?? o.shippingCharge ?? 0)}</span>,
          },
          {
            key: "netAmount",
            label: "Total",
            sortable: true,
            render: (o) => {
              const discount = o.summary?.discountTotal ?? o.discountTotal ?? 0;
              return (
                <>
                  <span className="whitespace-nowrap font-medium">{formatINR(o.summary?.netAmount ?? o.netAmount)}</span>
                  {discount > 0 && (
                    <span className="block whitespace-nowrap text-[11px] text-emerald-700">
                      − {formatINR(discount)} disc
                    </span>
                  )}
                </>
              );
            },
          },
          {
            key: "payment",
            label: "Payment",
            sortable: true,
            render: (o) => (
              <>
                {o.paymentMode}
                <span className="block text-xs text-muted">{o.paymentStatus}</span>
              </>
            ),
          },
          {
            key: "orderStatus",
            label: "Status",
            sortable: true,
            render: (o) => (
              <>
                <Badge tone={orderTone(o.orderStatus)}>{o.orderStatus}</Badge>
                {o.shipping?.provider === "india_post" && o.shipping.manual?.trackingNo && (
                  <>
                    <span className="mt-1 block whitespace-nowrap text-[11px] text-muted">India Post</span>
                    <span className="block whitespace-nowrap font-mono text-[11px] text-muted">{o.shipping.manual.trackingNo}</span>
                  </>
                )}
              </>
            ),
          },
          {
            key: "inventory",
            label: "Stock",
            sortable: true,
            render: (o) => <Badge tone={STOCK_TONE[o.inventory?.status ?? "Pending"] ?? "muted"}>{o.inventory?.status ?? "Pending"}</Badge>,
          },
          { key: "manage", label: "", render: (o) => <Button type="button" size="sm" variant="outline" onClick={(event) => { event.stopPropagation(); setManageOrderNo(o.orderNo); }}>Manage</Button> },
        ]}
      />
      <Pager page={page} pages={meta?.pages ?? 1} onChange={setPage} />
      {manageOrderNo && <OrderManageModal orderNo={manageOrderNo} onClose={() => setManageOrderNo(null)} />}
    </div>
  );
}

function OrderManageModal({ orderNo, onClose }: { orderNo: string; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ["admin", "order", orderNo],
    queryFn: async () => (await api<OrderDetail>(`/api/v1/admin/orders/${encodeURIComponent(orderNo)}`)).data,
  });
  const order = detail.data;
  const address = order?.shippingAddress;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="manage-order-title" className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 id="manage-order-title" className="font-heading text-xl">{order?.erpInvoiceNo ? `Order ${order.erpInvoiceNo}` : `Order ${order?.orderNo ?? orderNo}`}</h2>
            {order?.erpInvoiceNo && <p className="text-xs text-muted">Ref {order.orderNo}</p>}
            {order && <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
              <Badge tone={orderTone(order.orderStatus)}>{order.orderStatus}</Badge>
              <span>{order.paymentMode} · {order.paymentStatus}</span>
              {order.createdAt && <span>· {new Date(order.createdAt).toLocaleString("en-IN")}</span>}
            </div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close order details" className="rounded-sm px-2 py-1 text-sm text-muted hover:bg-ivory hover:text-ink">Close</button>
        </header>

        <div className="overflow-y-auto px-5 py-4 sm:px-6">
          {detail.isLoading && <p className="py-8 text-center text-sm text-muted">Loading order details…</p>}
          {detail.error && <p role="alert" className="py-8 text-center text-sm text-red-700">{(detail.error as Error).message}</p>}
          {order && address && (
            <div className="space-y-6">
              <div>
                <p className="mb-2 text-[10px] uppercase tracking-[0.18em] text-muted">Items</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="border-b border-line text-left text-[10px] uppercase tracking-widest text-muted">
                      <tr><th className="py-2">Product</th><th>Qty</th><th>Unit</th><th className="text-right">Line total</th></tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {order.items.map((item, index) => <tr key={`${item.sku}-${index}`}>
                        <td className="py-2">
                          <div className="flex items-center gap-3">
                            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-sm border border-line bg-ivory">
                              <OrderItemImage src={item.image} sku={item.sku} alt={item.name || `Code ${item.sku}`} sizes="44px" compact />
                            </span>
                            <div className="min-w-0">
                              <span>{item.name || item.sku}</span>
                              <span className="block font-mono text-xs text-muted">{item.sku}</span>
                            </div>
                          </div>
                        </td>
                        <td className="align-middle">{item.qty}</td><td className="align-middle">{formatINR(item.rate)}</td><td className="align-middle text-right">{formatINR(item.amount)}</td>
                      </tr>)}
                    </tbody>
                    <tfoot className="text-sm">
                      <OrderSubtotal layout="table" subtotal={order.summary?.subTotal ?? order.subTotal} gstTotal={order.summary?.gstTotal ?? order.gstTotal} />
                      {(order.summary?.discountTotal ?? order.discountTotal) > 0 && <tr><td colSpan={3} className="text-right text-muted">Discount</td><td className="text-right">− {formatINR(order.summary?.discountTotal ?? order.discountTotal)}</td></tr>}
                      <tr><td colSpan={3} className="text-right text-muted">Shipping</td><td className="text-right">{formatINR(order.summary?.shippingCharge ?? order.shippingCharge)}</td></tr>
                      <tr className="border-t border-line font-medium"><td colSpan={3} className="pt-2 text-right">Total</td><td className="pt-2 text-right text-maroon">{formatINR(order.summary?.netAmount ?? order.netAmount)}</td></tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-[10px] uppercase tracking-[0.18em] text-muted">Deliver to</p>
                  <p className="text-sm font-medium">{order.customer?.name ?? address.name ?? "Customer"}</p>
                  <p className="mt-1 text-sm text-muted">{address.line1}{address.line2 ? `, ${address.line2}` : ""}<br />{address.city}, {address.state}, {address.pincode}<br />{address.phone}</p>
                  {order.awbNo && order.shipping?.provider !== "india_post" && <p className="mt-2 text-xs text-muted">AWB: {order.awbNo}</p>}
                </div>
                <div>
                  <p className="mb-2 text-[10px] uppercase tracking-[0.18em] text-muted">Order history</p>
                  {(order.statusHistory?.length ?? 0) > 0 ? (
                    <ol className="space-y-3 border-l border-line pl-4">
                      {[...(order.statusHistory ?? [])].map((entry, index) => {
                        const staffId = entry.by ? order.staffLinks?.[entry.by.toLowerCase()] : undefined;
                        const displayNote = cleanOrderHistoryNote(entry.note, {
                          isIndiaPost: order.shipping?.provider === "india_post",
                          shiprocketActive: isShiprocketActive(),
                        });
                        return <li key={`${entry.at ?? entry.status}-${index}`} className="relative text-sm">
                          <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-gold ring-1 ring-gold/40" />
                          <p className="font-medium">{entry.status}</p>
                          <p className="text-xs text-muted">{entry.at ? new Date(entry.at).toLocaleString("en-IN") : "Time unavailable"}{entry.by ? <> · by {staffId ? <Link href={`/admin/staff/${staffId}`} className="text-olive underline underline-offset-2">{entry.by}</Link> : entry.by}</> : null}</p>
                          {displayNote && <p className="mt-1 text-xs italic text-muted">{displayNote}</p>}
                        </li>;
                      })}
                    </ol>
                  ) : <p className="text-sm text-muted">No order history recorded.</p>}
                </div>
              </div>

              <IndiaPostBox key={`${order.orderNo}-${order.shipping?.manual?.at ?? ""}`} order={order} />
            </div>
          )}
        </div>
        <footer className="flex justify-end gap-2 border-t border-line px-5 py-3 sm:px-6">
          <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          <Button type="button" onClick={() => { window.location.href = `/admin/orders/${encodeURIComponent(orderNo)}`; }}>Manage order</Button>
        </footer>
      </section>
    </div>
  );
}
