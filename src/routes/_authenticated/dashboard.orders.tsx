import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, CheckCircle2, Download, FileText, Truck, ChevronDown } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { formatPrice } from "@/lib/store-data";
import { adminListOrders, adminUpdateOrderStatus } from "@/lib/admin.functions";

type Order = Awaited<ReturnType<typeof adminListOrders>>[number];

interface OrderShippingAddress {
  orderNumber?: string;
  customerName?: string;
  phone?: string;
  email?: string;
  items?: any[];
  paymentStatus?: string;
  paymentReference?: string;
  paymentMethod?: string;
  city?: string;
  region?: string;
  address?: string;
  acceptedAt?: string;
  deliveredAt?: string;
  customerReceived?: boolean;
  customerReceivedAt?: string;
}

const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"] as const;

export const Route = createFileRoute("/_authenticated/dashboard/orders")({
  head: () => ({
    meta: [
      { title: "Orders — Urban Vault Admin" },
      {
        name: "description",
        content: "Track order status, invoices, payments and shipping for every customer purchase.",
      },
      { property: "og:title", content: "Orders — Urban Vault Admin" },
      { property: "og:description", content: "Status timeline, invoices, payments and shipping." },
    ],
  }),
  loader: async () => {
    try {
      return await adminListOrders();
    } catch {
      return [];
    }
  },
  component: Orders,
});

function statusLabel(status: string, customerReceived?: boolean) {
  if (status === "delivered" && customerReceived) return "Received";
  if (status === "processing") return "Accepted";
  if (status === "pending") return "Pending";
  if (status === "shipped") return "Shipped";
  if (status === "delivered") return "Delivered";
  if (status === "cancelled") return "Cancelled";
  return status;
}

function statusColor(status: string, customerReceived?: boolean) {
  if (status === "delivered" && customerReceived) {
    return "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";
  }
  if (status === "delivered") return "border-transparent bg-primary-soft text-accent-foreground";
  if (status === "processing") return "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400";
  if (status === "cancelled") return "border-transparent bg-destructive/10 text-destructive";
  if (status === "shipped") return "border-transparent bg-blue-500/10 text-blue-600";
  return "";
}

function Orders() {
  const initialOrders = Route.useLoaderData() as Order[];
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [busyId, setBusyId] = useState<string | null>(null);
  const pending = orders.filter((o) => o.status === "pending" || o.status === "processing");

  async function updateStatus(id: string, status: string) {
    setBusyId(id);
    try {
      await adminUpdateOrderStatus({ data: { id, status } });
      setOrders((prev) =>
        prev.map((o) => (o.id === id ? { ...o, status } : o)),
      );
      toast.success(
        status === "processing"
          ? "Order accepted — customer notified"
          : status === "delivered"
            ? "Order marked as delivered — customer notified"
            : `Order marked as ${status}`,
      );
    } catch {
      toast.error("Failed to update order status");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardShell
      title="Orders"
      subtitle={`${orders.length} orders total · ${pending.length} awaiting dispatch`}
      actions={
        <Button variant="outline" size="sm">
          <Download className="h-4 w-4" /> Export
        </Button>
      }
    >
      {orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center rounded-2xl border border-border bg-card">
          <FileText className="h-10 w-10 text-muted-foreground mb-4" />
          <p className="font-display text-base font-bold">No orders yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Orders placed on the storefront will appear here.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Payment &amp; Status</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Shipping</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => {
                const addr = o.shipping_address as OrderShippingAddress | null;
                const orderNumber = addr?.orderNumber || `#${String(o.id).slice(0, 8).toUpperCase()}`;
                const itemCount = Array.isArray(addr?.items) ? addr.items.length : 1;
                const isPaystackPaid = addr?.paymentStatus === "paid" || addr?.paymentReference;

                return (
                  <TableRow key={o.id} className="transition-colors hover:bg-surface-muted">
                    <TableCell className="font-semibold text-xs font-mono">
                      {orderNumber}
                      <span className="text-[10px] text-muted-foreground block font-sans">
                        {itemCount} item{itemCount === 1 ? "" : "s"}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm">
                      <p className="font-medium text-foreground">{addr?.customerName || "Customer"}</p>
                      <p className="text-xs text-muted-foreground">{addr?.phone || "—"}</p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1 items-start">
                        <Badge
                          variant="secondary"
                          className={statusColor(o.status ?? "", addr?.customerReceived)}
                        >
                          {statusLabel(o.status ?? "", addr?.customerReceived)}
                        </Badge>
                        {o.status === "delivered" && addr?.customerReceived && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" /> Confirmed by customer
                          </span>
                        )}
                        {o.status === "delivered" && !addr?.customerReceived && (
                          <span className="text-[10px] text-muted-foreground">
                            Awaiting customer confirmation
                          </span>
                        )}
                        {addr?.paymentMethod && (
                          <span className="text-[10px] text-muted-foreground">
                            {addr.paymentMethod}
                          </span>
                        )}
                        {isPaystackPaid && addr?.paymentReference && (
                          <span className="text-[10px] font-mono text-primary font-semibold">
                            Ref: {addr.paymentReference}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {new Date(o.created_at).toLocaleDateString("en-GH")}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {addr ? `${addr.city ?? ""}, ${addr.region ?? ""}`.replace(/^, |, $/, "") : "—"}
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatPrice(o.total ?? 0)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1.5">
                        {o.status === "pending" && (
                          <Button
                            size="sm"
                            variant="default"
                            className="h-7 gap-1 px-2.5 text-xs"
                            disabled={busyId === o.id}
                            onClick={() => void updateStatus(o.id, "processing")}
                          >
                            <Check className="h-3.5 w-3.5" /> Accept
                          </Button>
                        )}
                        {(o.status === "processing" || o.status === "shipped") && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2.5 text-xs"
                            disabled={busyId === o.id}
                            onClick={() => void updateStatus(o.id, "delivered")}
                          >
                            <Truck className="h-3.5 w-3.5" /> Mark Delivered
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label="Change status">
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {ORDER_STATUSES.map((s) => (
                              <DropdownMenuItem key={s} onClick={() => void updateStatus(o.id, s)} className="capitalize">
                                {s === "processing" ? "Accepted" : s}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </DashboardShell>
  );
}

function Info({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof FileText;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-surface-muted p-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-semibold">{value}</p>
      </div>
    </div>
  );
}

