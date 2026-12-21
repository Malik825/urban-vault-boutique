import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Download,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  ShoppingBag,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { adminListCustomers } from "@/lib/admin.functions";
import { formatPrice, STORE } from "@/lib/store-data";

type CustomerRecord = Awaited<ReturnType<typeof adminListCustomers>>[number];

export const Route = createFileRoute("/_authenticated/dashboard/customers")({
  head: () => ({
    meta: [
      { title: `Customers — ${STORE.name} Admin` },
      {
        name: "description",
        content: "Customer directory with contact details, order history, and spend.",
      },
    ],
  }),
  loader: async () => {
    try {
      return await adminListCustomers();
    } catch {
      return [];
    }
  },
  component: CustomersPage,
});

function formatPhoneForWhatsApp(phone: string) {
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.startsWith("0") && digits.length === 10) return `233${digits.slice(1)}`;
  return digits;
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "C";
}

function orderStatusLabel(status: string, customerReceived?: boolean) {
  if (status === "delivered" && customerReceived) return "Received";
  if (status === "processing") return "Accepted";
  return status;
}

function CustomersPage() {
  const customers = Route.useLoaderData() as CustomerRecord[];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "buyers" | "new">("all");
  const [selected, setSelected] = useState<CustomerRecord | null>(null);

  const buyersCount = useMemo(
    () => customers.filter((c) => c.ordersCount > 0).length,
    [customers],
  );
  const totalCustomerSpend = useMemo(
    () => customers.reduce((sum, c) => sum + c.totalSpend, 0),
    [customers],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter === "buyers" && c.ordersCount === 0) return false;
      if (filter === "new" && c.ordersCount > 0) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q) ||
        (c.city ?? "").toLowerCase().includes(q)
      );
    });
  }, [customers, query, filter]);

  function exportCsv() {
    if (filtered.length === 0) {
      toast.info("No customers to export");
      return;
    }
    const headers = ["Name", "Email", "Phone", "City", "Orders", "Total Spend (GHS)", "Joined"];
    const rows = filtered.map((c) => [
      `"${(c.full_name || "").replace(/"/g, '""')}"`,
      `"${(c.email || "").replace(/"/g, '""')}"`,
      `"${(c.phone || "").replace(/"/g, '""')}"`,
      `"${(c.city || "").replace(/"/g, '""')}"`,
      String(c.ordersCount),
      String(c.totalSpend),
      new Date(c.joined_at).toLocaleDateString("en-GH"),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "urban-vault-customers.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} customers`);
  }

  return (
    <DashboardShell
      title="Customers"
      subtitle={`${customers.length} registered shoppers`}
      actions={
        <Button variant="outline" size="sm" onClick={exportCsv}>
          <Download className="h-4 w-4" /> Export CSV
        </Button>
      }
    >
      {/* Summary KPIs */}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Total customers</span>
            <Users className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold">{customers.length}</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Active buyers</span>
            <ShoppingBag className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold">{buyersCount}</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Total spend</span>
            <Wallet className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold">
            {formatPrice(totalCustomerSpend)}
          </p>
        </div>
      </div>

      {/* Main Directory Card */}
      <div className="rounded-2xl border border-border bg-card shadow-card">
        {/* Toolbar */}
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <TabsList className="rounded-xl bg-surface-muted p-1">
              <TabsTrigger value="all" className="rounded-lg px-3 text-xs sm:text-sm">
                All ({customers.length})
              </TabsTrigger>
              <TabsTrigger value="buyers" className="rounded-lg px-3 text-xs sm:text-sm">
                Buyers ({buyersCount})
              </TabsTrigger>
              <TabsTrigger value="new" className="rounded-lg px-3 text-xs sm:text-sm">
                No orders ({customers.length - buyersCount})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, email, phone, city…"
              className="h-9 pl-9 text-sm"
            />
          </div>
        </div>

        {/* Table / Empty state */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <User className="h-10 w-10 text-muted-foreground mb-3" />
            <p className="font-display text-base font-bold">
              {customers.length === 0 ? "No customers yet" : "No matching customers"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {customers.length === 0
                ? "Customers will appear here when they sign up or place an order."
                : "Try a different search term or filter."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead className="text-center">Orders</TableHead>
                  <TableHead className="text-right">Total spend</TableHead>
                  <TableHead>Last order</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
                  <TableRow
                    key={c.id}
                    className="cursor-pointer transition-colors hover:bg-surface-muted"
                    onClick={() => setSelected(c)}
                  >
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar className="h-9 w-9 shrink-0">
                          {c.avatar_url && (
                            <AvatarImage src={c.avatar_url} alt={c.full_name} className="object-cover" />
                          )}
                          <AvatarFallback className="bg-primary-soft text-xs font-bold text-accent-foreground">
                            {getInitials(c.full_name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {c.full_name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {c.email || "No email"}
                          </p>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="text-xs">
                        <p className="font-medium text-foreground">{c.phone || "—"}</p>
                        {c.city && <p className="text-muted-foreground">{c.city}</p>}
                      </div>
                    </TableCell>

                    <TableCell className="text-center">
                      <Badge
                        variant={c.ordersCount > 0 ? "default" : "secondary"}
                        className={
                          c.ordersCount > 0
                            ? "border-transparent bg-primary-soft text-accent-foreground"
                            : ""
                        }
                      >
                        {c.ordersCount}
                      </Badge>
                    </TableCell>

                    <TableCell className="text-right text-sm font-semibold">
                      {c.totalSpend > 0 ? formatPrice(c.totalSpend) : "—"}
                    </TableCell>

                    <TableCell className="text-xs text-muted-foreground">
                      {c.lastOrderAt
                        ? new Date(c.lastOrderAt).toLocaleDateString("en-GH", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })
                        : "—"}
                    </TableCell>

                    <TableCell
                      className="text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        {c.phone && (
                          <Button
                            asChild
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`WhatsApp ${c.full_name}`}
                            title="Message on WhatsApp"
                          >
                            <a
                              href={`https://wa.me/${formatPhoneForWhatsApp(c.phone)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <MessageCircle className="h-4 w-4 text-emerald-600" />
                            </a>
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setSelected(c)}
                        >
                          View
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Customer Detail Dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <Avatar className="h-12 w-12 shrink-0">
                    {selected.avatar_url && (
                      <AvatarImage
                        src={selected.avatar_url}
                        alt={selected.full_name}
                        className="object-cover"
                      />
                    )}
                    <AvatarFallback className="bg-primary-soft text-sm font-bold text-accent-foreground">
                      {getInitials(selected.full_name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 text-left">
                    <DialogTitle className="truncate font-display text-lg font-extrabold">
                      {selected.full_name}
                    </DialogTitle>
                    <DialogDescription className="truncate text-xs">
                      Joined{" "}
                      {new Date(selected.joined_at).toLocaleDateString("en-GH", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              {/* Contact Info */}
              <div className="space-y-2 rounded-xl border border-border bg-surface-muted/50 p-3.5 text-xs">
                <div className="flex items-center gap-2 text-foreground">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{selected.email || "No email on record"}</span>
                </div>
                <div className="flex items-center gap-2 text-foreground">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span>{selected.phone || "No phone on record"}</span>
                </div>
                {selected.city && (
                  <div className="flex items-center gap-2 text-foreground">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span>{selected.city}</span>
                  </div>
                )}
              </div>

              {/* Quick Contact Actions */}
              <div className="flex flex-wrap gap-2">
                {selected.phone && (
                  <>
                    <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                      <a
                        href={`https://wa.me/${formatPhoneForWhatsApp(selected.phone)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> WhatsApp
                      </a>
                    </Button>
                    <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                      <a href={`tel:${selected.phone}`}>
                        <Phone className="h-3.5 w-3.5" /> Call
                      </a>
                    </Button>
                  </>
                )}
                {selected.email && (
                  <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                    <a href={`mailto:${selected.email}`}>
                      <Mail className="h-3.5 w-3.5" /> Email
                    </a>
                  </Button>
                )}
              </div>

              {/* Spend & Order Count */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border bg-card p-3">
                  <p className="text-[11px] text-muted-foreground">Orders</p>
                  <p className="mt-0.5 font-display text-xl font-extrabold">
                    {selected.ordersCount}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-3">
                  <p className="text-[11px] text-muted-foreground">Total spend</p>
                  <p className="mt-0.5 font-display text-xl font-extrabold text-primary">
                    {formatPrice(selected.totalSpend)}
                  </p>
                </div>
              </div>

              {/* Order History */}
              <div>
                <p className="mb-2 text-xs font-semibold text-muted-foreground">Recent orders</p>
                {selected.recentOrders.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                    No orders placed yet.
                  </p>
                ) : (
                  <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                    {selected.recentOrders.map((o) => (
                      <div
                        key={o.id}
                        className="flex items-center justify-between gap-3 bg-card px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-foreground">
                            {o.orderNumber}
                          </p>
                          <p className="text-muted-foreground">
                            {new Date(o.createdAt).toLocaleDateString("en-GH")} ·{" "}
                            {o.deliveryMethod === "pickup" ? "Pickup" : "Delivery"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <Badge variant="secondary" className="capitalize text-[10px]">
                            {orderStatusLabel(o.status, o.customerReceived)}
                          </Badge>
                          <span className="font-semibold text-foreground">
                            {formatPrice(o.total)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
